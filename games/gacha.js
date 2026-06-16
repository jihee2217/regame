/* ── 문방구 뽑기 (GachaGame) ─────────────
   Capsule vending machine. Click the dial
   to turn it. A capsule rolls down the chute.
   Click the capsule to open it and reveal prize!
   ─────────────────────────────────────────── */
const GachaGame = {
  engine: null, render: null, runner: null,
  plays: 0, maxPlays: 3,
  waiting: true,
  waitingForCapsuleClick: false,
  currentDispensed: null,
  lastPrize: null,
  dialAngle: 0,
  targetDialAngle: 0,
  capsules: [],
  dispensedBalls: [],
  metrics: {},
  _handlers: {}, _afterFn: null, _engineTick: null,

  PRIZES: [
    { name: '딱지', emoji: '🃏', color: '#e53935', rarity: '보통' },
    { name: '구슬',  emoji: '🔵', color: '#42a5f5', rarity: '보통' },
    { name: '스티커', emoji: '⭐', color: '#ffa726', rarity: '희귀' },
    { name: '불량식품', emoji: '🍬', color: '#66bb6a', rarity: '보통' },
    { name: '요요', emoji: '🪀', color: '#ab47bc', rarity: '희귀' },
  ],

  config: {
    title: '문방구 뽑기',
    instruction: '손잡이를 돌려 캡슐을 뽑은 뒤, 떨어진 캡슐을 클릭해 열어보세요!',
  },

  init(canvas) {
    const { Engine, Render, Runner } = Matter;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth  || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.W = W; this.H = H;

    this.engine = Engine.create({ gravity: { x: 0, y: 1.5 } });
    this.render = Render.create({
      canvas, engine: this.engine,
      options: { width: W, height: H, wireframes: false, background: '#f0e4cc' }
    });
    this.runner = Runner.create();
    Matter.Runner.run(this.runner, this.engine);
    Matter.Render.run(this.render);

    this.plays = 0; this.lastPrize = null; this.waiting = true;
    this.waitingForCapsuleClick = false; this.currentDispensed = null;
    this.dialAngle = 0; this.targetDialAngle = 0;
    this.capsules = []; this.dispensedBalls = [];
    
    this._buildWorld();
    this._bindEvents(canvas);
    this._registerAfterRender();
    this._updateDisplay();
  },

  _buildWorld() {
    const { Bodies, Composite } = Matter;
    Composite.clear(this.engine.world, false);
    const W = this.W || 1200, H = this.H || 700;
    const cx = W / 2;
    const gy = Math.round(H * 0.35);
    const gr = Math.round(Math.min(W, H) * 0.22);
    const bodyY = gy + gr - 10;
    const trayY = Math.round(H * 0.85);
    const dialX = cx - 75;
    const dialY = bodyY + 70;
    const trayCX = cx + 45;
    
    this.metrics = { cx, gy, gr, bodyY, trayY, dialX, dialY, trayCX };

    const walls = [];

    // Globe Walls
    walls.push(Bodies.rectangle(cx - gr - 10, gy, 20, gr * 2, { isStatic: true, render: {visible: false} }));
    walls.push(Bodies.rectangle(cx + gr + 10, gy, 20, gr * 2, { isStatic: true, render: {visible: false} }));
    walls.push(Bodies.rectangle(cx - gr*0.6, gy + gr*0.8, gr*1.2, 20, { isStatic: true, angle: Math.PI/4, render: {visible: false} }));
    walls.push(Bodies.rectangle(cx + gr*0.6, gy + gr*0.8, gr*1.2, 20, { isStatic: true, angle: -Math.PI/4, render: {visible: false} }));
    walls.push(Bodies.rectangle(cx, gy + gr + 10, gr, 20, { isStatic: true, render: {visible: false} })); // Stopper

    // Tray
    walls.push(Bodies.rectangle(trayCX, trayY, 120, 20, { isStatic: true, render: {visible: false} })); // Floor
    walls.push(Bodies.rectangle(trayCX - 60, trayY - 25, 10, 70, { isStatic: true, render: {visible: false} })); // Left
    walls.push(Bodies.rectangle(trayCX + 60, trayY - 25, 10, 70, { isStatic: true, render: {visible: false} })); // Right
    
    // Chute
    walls.push(Bodies.rectangle(trayCX - 60, (bodyY + trayY)/2, 10, trayY - bodyY, { isStatic: true, render: {visible: false} }));
    walls.push(Bodies.rectangle(trayCX + 60, (bodyY + trayY)/2, 10, trayY - bodyY, { isStatic: true, render: {visible: false} }));

    Composite.add(this.engine.world, walls);

    // Fill globe with capsules
    const colors = ['#e53935', '#42a5f5', '#66bb6a', '#ffa726', '#ab47bc', '#ffeb3b'];
    for(let i=0; i<35; i++) {
        const x = cx + (Math.random() - 0.5) * (gr - 40);
        const y = gy - gr/2 + (Math.random() - 0.5) * gr;
        const c = Bodies.circle(x, y, 20, {
            restitution: 0.3, friction: 0.1, density: 0.005,
            render: { visible: false, fillStyle: colors[i % colors.length] }
        });
        this.capsules.push(c);
    }
    Composite.add(this.engine.world, this.capsules);
  },

  _turnDial() {
    this.waiting = false;
    this.targetDialAngle += Math.PI;
    this._playRatchet();
  },

  _dispenseCapsule() {
    this.plays++;
    
    let droppedColor = '#ffb74d';
    if (this.capsules.length > 0) {
      const idx = Math.floor(Math.random() * this.capsules.length);
      droppedColor = this.capsules[idx].render.fillStyle;
      Matter.Composite.remove(this.engine.world, this.capsules[idx]);
      this.capsules.splice(idx, 1);
    }

    const { trayCX, bodyY, trayY } = this.metrics;
    const newBall = Matter.Bodies.circle(trayCX, bodyY + 45, 20, {
      restitution: 0.5, friction: 0.05, density: 0.005,
      render: { visible: false, fillStyle: droppedColor } 
    });
    Matter.Composite.add(this.engine.world, newBall);
    this.dispensedBalls.push(newBall);

    const checkInterval = setInterval(() => {
      if (!newBall || !this.engine) { clearInterval(checkInterval); return; }
      if (Math.abs(newBall.velocity.y) < 0.1 && Math.abs(newBall.velocity.x) < 0.1 && newBall.position.y > trayY - 40) {
        clearInterval(checkInterval);
        this.currentDispensed = newBall;
        this.waitingForCapsuleClick = true;
        this._playThunk();
        this._updateDisplay();
      }
    }, 200);
  },

  _determinePrize() {
    const isRare = Math.random() > 0.85;
    const rarePrizes = this.PRIZES.filter(p => p.rarity === '희귀');
    const commonPrizes = this.PRIZES.filter(p => p.rarity === '보통');
    if (isRare && rarePrizes.length > 0) {
      this.lastPrize = rarePrizes[Math.floor(Math.random() * rarePrizes.length)];
    } else {
      this.lastPrize = commonPrizes[Math.floor(Math.random() * commonPrizes.length)];
    }
  },

  _bindEvents(canvas) {
    this._handlers.click = (e) => {
      const r = canvas.getBoundingClientRect();
      const sx = canvas.width / r.width;
      const sy = canvas.height / r.height;
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;

      if (this.lastPrize) {
        this.lastPrize = null;
        this._updateDisplay();
        return;
      }

      if (this.waitingForCapsuleClick && this.currentDispensed) {
        if (Math.hypot(mx - this.currentDispensed.position.x, my - this.currentDispensed.position.y) < 50) {
           this.waitingForCapsuleClick = false;
           Matter.Composite.remove(this.engine.world, this.currentDispensed);
           const pIdx = this.dispensedBalls.indexOf(this.currentDispensed);
           if (pIdx > -1) this.dispensedBalls.splice(pIdx, 1);
           this.currentDispensed = null;
           this._determinePrize();
           this._playJingle();
           this.waiting = true;
           this._updateDisplay();
        }
        return;
      }

      if (!this.waiting || this.plays >= this.maxPlays) return;
      
      const { dialX, dialY } = this.metrics;
      if (Math.hypot(mx - dialX, my - dialY) < 60) {
        this._turnDial();
      }
    };
    canvas.addEventListener('click', this._handlers.click);

    this._engineTick = () => {
      if (this.dialAngle < this.targetDialAngle) {
        this.dialAngle += 0.12;
        if (this.dialAngle >= this.targetDialAngle) {
          this.dialAngle = this.targetDialAngle;
          this._dispenseCapsule();
        }
        if (this.capsules.length > 0) {
            this.capsules.forEach(c => {
                if(Math.random() < 0.12) {
                   Matter.Body.applyForce(c, c.position, {
                       x: (Math.random()-0.5)*0.06, 
                       y: -0.05
                   });
                }
            });
        }
      }
    };
    Matter.Events.on(this.engine, 'afterUpdate', this._engineTick);
  },

  _updateDisplay() {
    const el = document.getElementById('score-display');
    if (!el) return;
    if (this.waitingForCapsuleClick) {
      el.textContent = '아래에 떨어진 캡슐을 터치해 열어보세요!';
    } else if (this.lastPrize) {
      el.textContent = `${this.lastPrize.emoji} ${this.lastPrize.name} 당첨!  |  남은 기회: ${this.maxPlays - this.plays}회`;
    } else if (this.plays >= this.maxPlays) {
      el.textContent = `게임 종료! '다시 하기'로 또 뽑아보세요`;
    } else {
      el.textContent = `남은 기회: ${this.maxPlays - this.plays}회`;
    }
  },

  /* ════════════════════════════════════════
     고품질 그래픽 렌더링
     ════════════════════════════════════════ */
  _registerAfterRender() {
    // ── 헬퍼: hex → 밝기 보정 ──
    const lighten = (hex, amt) => {
      const n = parseInt((hex || '#888888').replace('#',''), 16);
      const r = Math.min(255, (n>>16) + Math.round(255*amt));
      const g = Math.min(255, ((n>>8)&0xff) + Math.round(255*amt));
      const b = Math.min(255, (n&0xff) + Math.round(255*amt));
      return `rgb(${r},${g},${b})`;
    };
    // ── 헬퍼: 별 그리기 ──
    const drawStar = (ctx, cx, cy, spikes, outerR, innerR, fill, stroke) => {
      let rot = (Math.PI / 2) * 3;
      const step = Math.PI / spikes;
      ctx.beginPath();
      ctx.moveTo(cx, cy - outerR);
      for (let i = 0; i < spikes; i++) {
        ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
        rot += step;
        ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
        rot += step;
      }
      ctx.closePath();
      ctx.fillStyle = fill; ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
    };

    this._afterFn = () => {
      const ctx = this.render.context;
      const W = this.W, H = this.H;
      const { cx, gy, gr, bodyY, trayY, dialX, dialY, trayCX } = this.metrics;
      const bodyW = gr * 2.8;
      const bodyH = trayY - bodyY + 60;
      const t = Date.now();
      ctx.save();

      /* ── 1. 머신 드롭 그림자 ── */
      ctx.shadowColor = 'rgba(100,40,15,0.3)';
      ctx.shadowBlur = 40;
      ctx.shadowOffsetX = 8;
      ctx.shadowOffsetY = 20;
      ctx.fillStyle = '#7f0000';
      ctx.beginPath();
      ctx.roundRect(cx - bodyW/2 - 4, bodyY + 4, bodyW + 8, bodyH, 18);
      ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetX = 0; ctx.shadowOffsetY = 0;

      /* ── 2. 머신 본체 (입체 레드 그라디언트) ── */
      const bodyGrad = ctx.createLinearGradient(cx - bodyW/2, 0, cx + bodyW/2, 0);
      bodyGrad.addColorStop(0,    '#b71c1c');
      bodyGrad.addColorStop(0.1,  '#d32f2f');
      bodyGrad.addColorStop(0.32, '#f44336');
      bodyGrad.addColorStop(0.5,  '#ff5252');
      bodyGrad.addColorStop(0.68, '#f44336');
      bodyGrad.addColorStop(0.9,  '#d32f2f');
      bodyGrad.addColorStop(1,    '#b71c1c');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.roundRect(cx - bodyW/2, bodyY, bodyW, bodyH, 16);
      ctx.fill();

      // 골드 테두리
      const goldGrad = ctx.createLinearGradient(cx - bodyW/2, bodyY, cx + bodyW/2, bodyY + bodyH);
      goldGrad.addColorStop(0,   '#ffe082');
      goldGrad.addColorStop(0.38,'#ffd54f');
      goldGrad.addColorStop(0.62,'#ffca28');
      goldGrad.addColorStop(1,   '#ff8f00');
      ctx.strokeStyle = goldGrad;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(cx - bodyW/2, bodyY, bodyW, bodyH, 16);
      ctx.stroke();

      /* ── 3. 전면 메탈릭 패널 ── */
      const px = cx - bodyW/2 + 18, py = bodyY + 18;
      const pw = bodyW - 36, ph = bodyH - 36;
      const panelGrad = ctx.createLinearGradient(px, py, px + pw, py + ph);
      panelGrad.addColorStop(0,   '#eceff1');
      panelGrad.addColorStop(0.28, '#cfd8dc');
      panelGrad.addColorStop(0.62, '#b0bec5');
      panelGrad.addColorStop(1,   '#90a4ae');
      ctx.fillStyle = panelGrad;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 10);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      /* ── 4. 상품 미리보기 패널 ── */
      const pvX = px + 10, pvY = py + 10, pvW = pw - 20, pvH = 46;
      const pvGrad = ctx.createLinearGradient(pvX, pvY, pvX, pvY + pvH);
      pvGrad.addColorStop(0, '#fff9e6');
      pvGrad.addColorStop(1, '#fff0c0');
      ctx.fillStyle = pvGrad;
      ctx.shadowColor = 'rgba(0,0,0,0.14)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
      ctx.beginPath(); ctx.roundRect(pvX, pvY, pvW, pvH, 8); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = '#f0a93c'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(pvX, pvY, pvW, pvH, 8); ctx.stroke();
      // 상품 이모지
      const emojis = ['🃏','🔵','⭐','🍬','🪀'];
      ctx.font = `${Math.round(pvH * 0.56)}px sans-serif`;
      ctx.textBaseline = 'middle';
      const sp = pvW / (emojis.length + 1);
      emojis.forEach((em, i) => {
        ctx.textAlign = 'center';
        ctx.fillText(em, pvX + sp * (i + 1), pvY + pvH / 2);
      });
      // 라벨
      ctx.font = '700 13px OngleipKonkon, sans-serif';
      ctx.fillStyle = '#8d6e63';
      ctx.textAlign = 'center';
      ctx.fillText('✦ 당첨 상품 ✦', pvX + pvW / 2, pvY - 10);

      /* ── 5. 트레이 (3D) ── */
      const tL = trayCX - 58, tR = trayCX + 58;
      const tTop = trayY - 56, tBot = trayY + 14;
      ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 4;
      const trayGrad = ctx.createLinearGradient(tL, tTop, tL, tBot);
      trayGrad.addColorStop(0, '#546e7a');
      trayGrad.addColorStop(1, '#263238');
      ctx.fillStyle = trayGrad;
      ctx.beginPath(); ctx.roundRect(tL, tTop, tR-tL, tBot-tTop, 10); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      const tInner = ctx.createRadialGradient(trayCX, tTop+18, 4, trayCX, tTop+18, 56);
      tInner.addColorStop(0, '#455a64');
      tInner.addColorStop(1, '#1a252a');
      ctx.fillStyle = tInner;
      ctx.beginPath(); ctx.roundRect(tL+5, tTop+5, tR-tL-10, tBot-tTop-10, 7); ctx.fill();
      // 트레이 광택
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath(); ctx.roundRect(tL+9, tTop+7, (tR-tL-18)*0.6, 9, 4); ctx.fill();

      /* ── 6. 캡슐 렌더링 ── */
      const drawCapsule = (b) => {
        if (!b) return;
        const { x, y } = b.position;
        const r = 20;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(b.angle);
        // 아래 절반 — 색상 라디얼 그라디언트
        const cg = ctx.createRadialGradient(-r*0.3, -r*0.3, 1, 0, 0, r);
        cg.addColorStop(0, lighten(b.render.fillStyle, 0.35));
        cg.addColorStop(1, b.render.fillStyle);
        ctx.fillStyle = cg;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI); ctx.fill();
        // 위 절반 — 흰 반투명 그라디언트
        const wg = ctx.createRadialGradient(-r*0.38, -r*0.42, 1, 0, 0, r);
        wg.addColorStop(0, 'rgba(255,255,255,0.96)');
        wg.addColorStop(0.65, 'rgba(235,245,255,0.84)');
        wg.addColorStop(1, 'rgba(200,220,250,0.72)');
        ctx.fillStyle = wg;
        ctx.beginPath(); ctx.arc(0, 0, r, Math.PI, Math.PI*2); ctx.fill();
        // 분리선
        ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-r, 0); ctx.lineTo(r, 0); ctx.stroke();
        // 외곽선
        ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI*2); ctx.stroke();
        // 광택 하이라이트 (왼쪽 상단 타원)
        ctx.fillStyle = 'rgba(255,255,255,0.52)';
        ctx.beginPath();
        ctx.ellipse(-r*0.28, -r*0.52, r*0.28, r*0.13, -0.4, 0, Math.PI*2);
        ctx.fill();
        ctx.restore();
      };
      this.capsules.forEach(drawCapsule);
      this.dispensedBalls.forEach(drawCapsule);

      /* ── 7. 유리 구체 (Globe) — 클리핑 후 반사 ── */
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, gy, gr, Math.PI, 0);
      ctx.lineTo(cx + gr - 14, bodyY);
      ctx.lineTo(cx - gr + 14, bodyY);
      ctx.closePath();
      ctx.clip();
      // 유리 내부 그라디언트
      const glassGrad = ctx.createRadialGradient(cx - gr*0.25, gy - gr*0.28, gr*0.04, cx, gy, gr);
      glassGrad.addColorStop(0,    'rgba(220,240,255,0.24)');
      glassGrad.addColorStop(0.45, 'rgba(180,220,255,0.10)');
      glassGrad.addColorStop(1,    'rgba(120,180,255,0.04)');
      ctx.fillStyle = glassGrad;
      ctx.fillRect(cx - gr - 20, gy - gr - 20, gr*2 + 40, gr*2 + 60);
      // 왼쪽 상단 반사 하이라이트
      const shineGrad = ctx.createLinearGradient(cx - gr*0.8, gy - gr*0.82, cx - gr*0.05, gy - gr*0.08);
      shineGrad.addColorStop(0, 'rgba(255,255,255,0.4)');
      shineGrad.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shineGrad;
      ctx.beginPath();
      ctx.ellipse(cx - gr*0.44, gy - gr*0.4, gr*0.4, gr*0.22, -0.5, 0, Math.PI*2);
      ctx.fill();
      // 오른쪽 하단 약한 반사
      const shine2 = ctx.createLinearGradient(cx + gr*0.35, gy + gr*0.35, cx + gr*0.72, gy + gr*0.72);
      shine2.addColorStop(0, 'rgba(255,255,255,0.1)');
      shine2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = shine2;
      ctx.beginPath();
      ctx.ellipse(cx + gr*0.5, gy + gr*0.5, gr*0.22, gr*0.12, 0.8, 0, Math.PI*2);
      ctx.fill();
      ctx.restore();

      // 구체 크롬 림
      const rimGrad = ctx.createLinearGradient(cx - gr, gy, cx + gr, gy);
      rimGrad.addColorStop(0,   '#b0bec5');
      rimGrad.addColorStop(0.28, '#eceff1');
      rimGrad.addColorStop(0.72, '#eceff1');
      rimGrad.addColorStop(1,   '#b0bec5');
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 5.5;
      ctx.shadowColor = 'rgba(0,0,0,0.2)'; ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(cx, gy, gr, Math.PI, 0);
      ctx.lineTo(cx + gr - 14, bodyY);
      ctx.lineTo(cx - gr + 14, bodyY);
      ctx.closePath();
      ctx.stroke();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;

      /* ── 8. 머신 상단 캡 ── */
      const topCapGrad = ctx.createLinearGradient(cx - gr, 0, cx + gr, 0);
      topCapGrad.addColorStop(0,   '#b71c1c');
      topCapGrad.addColorStop(0.35, '#ef5350');
      topCapGrad.addColorStop(0.55, '#ff7043');
      topCapGrad.addColorStop(1,   '#b71c1c');
      ctx.fillStyle = topCapGrad;
      ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
      ctx.beginPath();
      ctx.roundRect(cx - gr - 4, gy - gr - 23, gr*2 + 8, 28, 14);
      ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = goldGrad; ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(cx - gr - 4, gy - gr - 23, gr*2 + 8, 28, 14);
      ctx.stroke();
      // 캡 광택
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.roundRect(cx - gr + 6, gy - gr - 19, gr*1.15, 9, 4);
      ctx.fill();

      /* ── 9. 뽑기! 타이틀 텍스트 ── */
      const titleY = py + pvH + 62;
      ctx.save();
      ctx.font = '900 32px OngleipKonkon, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      // 드롭 쉐도우
      ctx.fillStyle = 'rgba(140,20,20,0.38)';
      ctx.fillText('뽑기!', cx + 30, titleY + 3);
      // 골드 그라디언트 텍스트
      const textGrad = ctx.createLinearGradient(cx, titleY - 14, cx, titleY + 14);
      textGrad.addColorStop(0, '#fff9c4');
      textGrad.addColorStop(0.4, '#ffd54f');
      textGrad.addColorStop(1, '#f57f17');
      ctx.fillStyle = textGrad;
      ctx.fillText('뽑기!', cx + 29, titleY);
      ctx.restore();

      /* ── 10. 100원 별 스티커 ── */
      ctx.save();
      ctx.translate(cx + pw * 0.38, titleY + 36);
      drawStar(ctx, 0, 0, 8, 26, 16, '#ffee58', '#f9a825');
      ctx.font = '700 14px OngleipKonkon, sans-serif';
      ctx.fillStyle = '#5d4037';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('100원', 0, 1);
      ctx.restore();

      /* ── 11. 코인 슬롯 ── */
      const sX = dialX - 57, sY = dialY - 24;
      const slotGrad = ctx.createLinearGradient(sX, 0, sX + 14, 0);
      slotGrad.addColorStop(0, '#9e9e9e');
      slotGrad.addColorStop(0.5, '#eeeeee');
      slotGrad.addColorStop(1, '#9e9e9e');
      ctx.fillStyle = slotGrad;
      ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
      ctx.beginPath(); ctx.roundRect(sX, sY, 14, 48, 4); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = '#616161'; ctx.lineWidth = 1; ctx.stroke();
      // 슬롯 구멍
      ctx.fillStyle = '#111';
      ctx.beginPath(); ctx.roundRect(sX + 2, sY + 14, 10, 18, 3); ctx.fill();
      // 슬롯 상단 반짝이
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath(); ctx.roundRect(sX + 3, sY + 2, 8, 6, 2); ctx.fill();
      // '100원' 라벨
      ctx.font = '600 13px OngleipKonkon, sans-serif';
      ctx.fillStyle = '#4e342e';
      ctx.textAlign = 'center';
      ctx.fillText('100원', sX + 7, sY + 56);

      /* ── 12. 크롬 다이얼 ── */
      ctx.save();
      ctx.translate(dialX, dialY);
      ctx.rotate(this.dialAngle);
      // 다이얼 그림자
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
      // 베이스 원 (크롬 라디얼)
      const dialGrad = ctx.createRadialGradient(-12, -12, 2, 0, 0, 38);
      dialGrad.addColorStop(0,   '#ffffff');
      dialGrad.addColorStop(0.38, '#e0e0e0');
      dialGrad.addColorStop(0.78, '#bdbdbd');
      dialGrad.addColorStop(1,   '#9e9e9e');
      ctx.fillStyle = dialGrad;
      ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI*2); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      // 골드 림
      const dialRimGrad = ctx.createLinearGradient(-38, -38, 38, 38);
      dialRimGrad.addColorStop(0, '#ffe082');
      dialRimGrad.addColorStop(0.45, '#ffd54f');
      dialRimGrad.addColorStop(0.75, '#ffb300');
      dialRimGrad.addColorStop(1, '#ff6f00');
      ctx.strokeStyle = dialRimGrad;
      ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(0, 0, 38, 0, Math.PI*2); ctx.stroke();
      // 핸들 바
      const hGrad = ctx.createLinearGradient(-12, 0, 12, 0);
      hGrad.addColorStop(0, '#c62828');
      hGrad.addColorStop(0.42, '#ff5252');
      hGrad.addColorStop(1, '#c62828');
      ctx.fillStyle = hGrad;
      ctx.shadowColor = 'rgba(0,0,0,0.3)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
      ctx.beginPath(); ctx.roundRect(-12, -38, 24, 76, 7); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = '#b71c1c'; ctx.lineWidth = 1.5; ctx.stroke();
      // 핸들 끝 구슬 (골드)
      const knobGrad = ctx.createRadialGradient(-4, -35, 1, 0, -38, 13);
      knobGrad.addColorStop(0, '#fff9c4');
      knobGrad.addColorStop(0.5, '#ffd54f');
      knobGrad.addColorStop(1, '#f57f17');
      ctx.fillStyle = knobGrad;
      ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 3;
      ctx.beginPath(); ctx.arc(0, -38, 13, 0, Math.PI*2); ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.strokeStyle = '#e65100'; ctx.lineWidth = 1.5; ctx.stroke();
      // 구슬 광택
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath();
      ctx.ellipse(-4, -43, 5, 3.5, -0.4, 0, Math.PI*2);
      ctx.fill();
      // 중앙 스크류
      const scGrad = ctx.createRadialGradient(-2, -2, 1, 0, 0, 7);
      scGrad.addColorStop(0, '#f5f5f5');
      scGrad.addColorStop(1, '#757575');
      ctx.fillStyle = scGrad;
      ctx.beginPath(); ctx.arc(0, 0, 7, 0, Math.PI*2); ctx.fill();
      ctx.strokeStyle = '#9e9e9e'; ctx.lineWidth = 1; ctx.stroke();
      ctx.strokeStyle = '#616161'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(4, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(0, 4); ctx.stroke();
      ctx.restore();

      /* ── 13. 클릭 가이드 오버레이 ── */
      if (this.waiting && this.plays < this.maxPlays && !this.lastPrize && !this.waitingForCapsuleClick) {
        const pulse = 0.72 + 0.28 * Math.sin(t / 320);
        ctx.save();
        ctx.globalAlpha = pulse;
        ctx.fillStyle = 'rgba(20,8,4,0.78)';
        ctx.beginPath(); ctx.roundRect(dialX - 68, dialY + 50, 136, 30, 15); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffe082';
        ctx.font = '700 16.5px OngleipKonkon, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('👆 손잡이를 클릭하세요!', dialX, dialY + 65);
        ctx.restore();
      }

      // 캡슐 클릭 가이드
      if (this.waitingForCapsuleClick) {
        if (this.currentDispensed) {
          const { x, y } = this.currentDispensed.position;
          const pls = Math.abs(Math.sin(t / 200));
          ctx.save();
          // 안쪽 링
          ctx.strokeStyle = `rgba(255,214,0,${pls})`;
          ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(x, y, 30, 0, Math.PI*2); ctx.stroke();
          // 바깥 링
          ctx.globalAlpha = pls * 0.4;
          ctx.strokeStyle = '#ffd600'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, 42, 0, Math.PI*2); ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.restore();
        }
        const pulse2 = 0.72 + 0.28 * Math.sin(t / 280);
        ctx.save();
        ctx.globalAlpha = pulse2;
        ctx.fillStyle = 'rgba(20,8,4,0.78)';
        ctx.beginPath(); ctx.roundRect(trayCX - 72, trayY + 20, 144, 30, 15); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ffe082';
        ctx.font = '700 16.5px OngleipKonkon, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('🎁 캡슐을 열어보세요!', trayCX, trayY + 35);
        ctx.restore();
      }

      /* ── 14. 당첨 결과 카드 ── */
      if (this.lastPrize) {
        const p = this.lastPrize;
        const boxW = 300, boxH = 200;
        const bxC = W/2 - boxW/2, byC = H/2 - boxH/2;
        // 배경 오버레이
        ctx.fillStyle = 'rgba(0,0,0,0.58)';
        ctx.fillRect(0, 0, W, H);
        // 카드 그림자
        ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 32; ctx.shadowOffsetY = 14;
        // 카드 배경 그라디언트
        const cardGrad = ctx.createLinearGradient(bxC, byC, bxC, byC + boxH);
        cardGrad.addColorStop(0, '#2c2014');
        cardGrad.addColorStop(1, '#18100a');
        ctx.fillStyle = cardGrad;
        ctx.beginPath(); ctx.roundRect(bxC, byC, boxW, boxH, 20); ctx.fill();
        ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
        // 카드 테두리
        const isRare = p.rarity === '희귀';
        if (isRare) {
          const rG = ctx.createLinearGradient(bxC, byC, bxC + boxW, byC + boxH);
          rG.addColorStop(0, '#ffd54f'); rG.addColorStop(0.5, '#ffb300'); rG.addColorStop(1, '#ff6f00');
          ctx.strokeStyle = rG;
        } else {
          ctx.strokeStyle = p.color;
        }
        ctx.lineWidth = 2.5;
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.roundRect(bxC, byC, boxW, boxH, 20); ctx.stroke();
        ctx.globalAlpha = 1;
        // 이모지
        ctx.font = 'bold 58px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(p.emoji, W/2, byC + 68);
        // 타이틀
        ctx.font = '800 28px OngleipKonkon, sans-serif';
        ctx.fillStyle = '#f7efe0';
        ctx.fillText(p.name + ' 당첨! 🎉', W/2, byC + 122);
        // 래리티 / 닫기 힌트
        ctx.font = '600 16px OngleipKonkon, sans-serif';
        ctx.fillStyle = isRare ? '#ffd740' : 'rgba(247,239,224,0.45)';
        ctx.fillText(isRare ? '✦ 희귀 아이템! ✦' : '· 클릭해서 닫기', W/2, byC + 168);
      }

      ctx.restore();
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  // ── 사운드 ───────────────────────────────
  _playRatchet() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    for (let i = 0; i < 4; i++) {
      const t = ctx.currentTime + i * 0.06;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(140, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.05);
    }
  },

  _playThunk() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(180, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(70, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.16);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.18);
  },

  _playJingle() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    [523, 659, 784, 1047].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.1;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.2);
    });
  },

  reset() {
    if (this._engineTick && this.engine) Matter.Events.off(this.engine, 'afterUpdate', this._engineTick);
    const canvas = document.getElementById('game-canvas');
    if (canvas && this._handlers.click) canvas.removeEventListener('click', this._handlers.click);
    this.plays = 0; this.lastPrize = null; this.waiting = true;
    this.waitingForCapsuleClick = false; this.currentDispensed = null;
    this.dialAngle = 0; this.targetDialAngle = 0;
    this.capsules = []; this.dispensedBalls = [];
    this._buildWorld();
    this._bindEvents(canvas);
    this._updateDisplay();
  },

  cleanup() {
    const canvas = document.getElementById('game-canvas');
    if (canvas) canvas.removeEventListener('click', this._handlers.click);
    if (this._engineTick && this.engine) Matter.Events.off(this.engine, 'afterUpdate', this._engineTick);
    if (this._afterFn && this.render) Matter.Events.off(this.render, 'afterRender', this._afterFn);
    if (this.runner) Matter.Runner.stop(this.runner);
    if (this.render) Matter.Render.stop(this.render);
    if (this.engine) Matter.Engine.clear(this.engine);
    this.engine = null; this.render = null; this.runner = null;
  }
};
