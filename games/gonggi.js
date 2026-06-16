/* ── 공기놀이 (GonggiGame) ───────────────
   Physics-based mini-game using Matter.js.
   손바닥 받침(마우스/터치를 따라 움직임)으로 떨어지는 공기를 받고,
   1단 → 5단 → 꺾기로 이어지는 단계 진행 구조.
   ─────────────────────────────────────────── */
const GonggiGame = {
  engine: null, render: null, runner: null,
  floorStones: [],            // 이번 단에서 주워야 할 바닥 공기들
  throwStone: null,           // 손에 든(던지는) 흰 공기
  kkeokgiStones: [],          // 꺾기 단계의 5알
  ground: null,

  // waiting_toss → airborne → (catch) → … / dan_clear / kkeokgi_ready / kkeokgi_air / win
  gameState: 'waiting_toss',
  dan: 1,                     // 현재 단 (1~5)
  neededThisToss: 1,         // 이번 토스에서 주워야 할 개수
  grabbedThisToss: 0,        // 이번 토스에서 실제로 주운 개수
  kkeokgiCaught: 0,
  palmX: 0,                   // 손바닥 가로 위치 (마우스 추종)
  lastResultMsg: null, lastResultColor: null,
  _handlers: {}, _afterFn: null, _tickFn: null,

  colors: ['#ff4081', '#00e676', '#ffea00', '#00e5ff', '#ff9100'],

  config: {
    title: '공기놀이 — 1단부터 꺾기까지',
    instruction: '바닥의 흰 공기를 클릭해 위로 던지고, 공중에 있는 동안 마우스를 누른 채 색깔 공기들 위로 쓸어(드래그) 그 단(段) 수만큼 주우세요. 손바닥(받침)을 움직여 떨어지는 흰 공기를 받으면 통과! 1단→5단→꺾기까지 도전하세요.',
  },

  init(canvas) {
    const { Engine, Render, Runner } = Matter;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.W = W; this.H = H;

    // 받침 치수
    this.palmW = Math.min(160, W * 0.22);
    this.palmH = 20;
    this.palmTop = H - 64;        // 손바닥 윗면 y
    this.stoneR = 20;
    this.palmX = W / 2;

    // 체공 시간을 넉넉히 — 천천히 떠올랐다 내려오도록 낮춘 중력
    this.engine = Engine.create({ gravity: { x: 0, y: 0.7 } });
    this.render = Render.create({
      canvas, engine: this.engine,
      options: { width: W, height: H, wireframes: false, background: '#e0d6c8' }
    });
    this.runner = Runner.create();
    Matter.Runner.run(this.runner, this.engine);
    Matter.Render.run(this.render);

    this.reset();
    this._bindEvents(canvas);
    this._registerHooks();
  },

  // ── 월드 구성 ─────────────────────────────
  _buildWalls() {
    const { Bodies, Composite } = Matter;
    const W = this.W, H = this.H;
    this.ground = Bodies.rectangle(W / 2, H + 20, W * 2, 80, {
      isStatic: true, label: 'ground', friction: 0.8, restitution: 0.2,
      render: { visible: false }
    });
    const leftWall = Bodies.rectangle(-20, H / 2, 40, H * 2, { isStatic: true, render: { visible: false } });
    const rightWall = Bodies.rectangle(W + 20, H / 2, 40, H * 2, { isStatic: true, render: { visible: false } });
    Composite.add(this.engine.world, [this.ground, leftWall, rightWall]);
  },

  // 충돌 카테고리: 1=벽/바닥, 2=바닥 공기, 4=던지는/꺾기 공기
  // 던지는 공기는 바닥 공기를 통과(카테고리 4는 1만 충돌)해 궤적이 곧게 유지된다
  _makeStone(x, y, color, filter) {
    const stone = Matter.Bodies.polygon(x, y, 6, this.stoneR, {
      restitution: 0.35, friction: 0.4, density: 0.05,
      label: 'stone', render: { visible: false },
      collisionFilter: filter || { category: 0x0002, mask: 0x0001 | 0x0002 }
    });
    stone.color = color;
    Matter.Body.setAngle(stone, Math.random() * Math.PI);
    return stone;
  },

  // 한 단(段) 시작: 바닥 공기 5알 + 손에 든 흰 공기 1알
  _setupDan() {
    const { Composite } = Matter;
    Composite.clear(this.engine.world, false);
    this._buildWalls();
    const W = this.W, H = this.H;

    // 바닥 공기 5알 (주울 대상) — 드래그로 쓸기 좋게 가로로 고르게 펼침
    this.floorStones = [];
    const span = W * 0.72, x0 = W * 0.14, slot = span / 5;
    for (let i = 0; i < 5; i++) {
      const x = x0 + slot * (i + 0.5) + (Math.random() - 0.5) * slot * 0.4;
      const y = H - 95 - Math.random() * 35;
      const stone = this._makeStone(x, y, this.colors[i]);
      Matter.Body.setVelocity(stone, { x: (Math.random() - 0.5) * 3, y: -4 });
      this.floorStones.push(stone);
    }
    Composite.add(this.engine.world, this.floorStones);

    // 던지는 흰 공기 (손바닥 위에 정지) — 바닥 공기를 통과
    this.throwStone = this._makeStone(this.palmX, this.palmTop - this.stoneR, '#fafafa',
      { category: 0x0004, mask: 0x0001 });
    Matter.Body.setStatic(this.throwStone, true);
    Composite.add(this.engine.world, this.throwStone);

    this.kkeokgiStones = [];
    this.gameState = 'waiting_toss';
    this.grabbedThisToss = 0;
    this.neededThisToss = Math.min(this.dan, this.floorStones.length);
    this._syncScoreDisplay();
  },

  // 꺾기 단계 준비: 5알을 손바닥 위에 올림
  _setupKkeokgi() {
    const { Composite } = Matter;
    Composite.clear(this.engine.world, false);
    this._buildWalls();
    this.floorStones = [];
    this.throwStone = null;
    this.kkeokgiCaught = 0;

    this.kkeokgiStones = [];
    for (let i = 0; i < 5; i++) {
      const x = this.palmX + (i - 2) * 14;
      const stone = this._makeStone(x, this.palmTop - this.stoneR, this.colors[i],
        { category: 0x0004, mask: 0x0001 });
      Matter.Body.setStatic(stone, true);
      this.kkeokgiStones.push(stone);
    }
    Composite.add(this.engine.world, this.kkeokgiStones);

    this.gameState = 'kkeokgi_ready';
    this.lastResultMsg = '🤚 마지막! 5알을 한 번에 던져 손등으로 받으세요 (클릭)';
    this.lastResultColor = '#6a1b9a';
    this._syncScoreDisplay();
  },

  _syncScoreDisplay() {
    const el = document.getElementById('score-display');
    if (!el) return;
    if (this.gameState === 'win') { el.textContent = `꺾기 ${this.kkeokgiCaught}알 — ${this.kkeokgiCaught}살! 🎉`; return; }
    if (this.gameState.startsWith('kkeokgi')) { el.textContent = '꺾기 도전'; return; }
    const left = this.floorStones.length;
    el.textContent = `${this.dan}단  ·  남은 공기 ${left}개`;
  },

  // ── 입력 ─────────────────────────────────
  _bindEvents(canvas) {
    const scale = () => {
      const r = canvas.getBoundingClientRect();
      return { sx: canvas.width / r.width, sy: canvas.height / r.height, r };
    };
    const toLocal = (e) => {
      const { sx, sy, r } = scale();
      return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
    };

    this._dragging = false;

    // 손바닥은 포인터의 가로 위치를 따라간다
    const movePalm = (p) => {
      const half = this.palmW / 2;
      this.palmX = Math.max(half, Math.min(this.W - half, p.x));
    };
    // 포인터 근처의 바닥 공기를 쓸어 줍는다 (드래그 중)
    const sweepGrab = (p) => {
      if (this.gameState !== 'airborne') return;
      if (this.grabbedThisToss >= this.neededThisToss) return;
      const reach = this.stoneR * 1.6; // 넉넉한 판정 → 빠르게 쓸어도 잘 잡힘
      for (const stone of this.floorStones) {
        if (Math.hypot(p.x - stone.position.x, p.y - stone.position.y) < reach) {
          this._grab(stone);
          break; // 한 프레임당 1개씩 → 쓸면서 자연스럽게 연속 획득
        }
      }
    };

    this._handlers.move = (e) => {
      const p = toLocal(e);
      movePalm(p);
      if (this._dragging) sweepGrab(p);   // 누른 채 움직이면 줍기
    };
    canvas.addEventListener('mousemove', this._handlers.move);

    this._handlers.down = (e) => {
      const p = toLocal(e);
      this._dragging = true;
      movePalm(p);

      if (this.gameState === 'win') { this._dragging = false; this.reset(); return; }
      if (this.gameState === 'waiting_toss') { this._tossThrow(); return; }
      if (this.gameState === 'kkeokgi_ready') { this._tossKkeokgi(); return; }
      if (this.gameState === 'airborne') sweepGrab(p);  // 누른 자리에서 바로 줍기
    };
    canvas.addEventListener('mousedown', this._handlers.down);

    this._handlers.up = () => { this._dragging = false; };
    canvas.addEventListener('mouseup', this._handlers.up);
  },

  _tossThrow() {
    const s = this.throwStone;
    this.grabbedThisToss = 0;
    this.neededThisToss = Math.min(this.dan, this.floorStones.length);
    if (s.isStatic) Matter.Body.setStatic(s, false);
    Matter.Body.setPosition(s, { x: this.palmX, y: this.palmTop - this.stoneR - 6 });
    // 정점이 화면 안(안내 배너 아래)에 머물도록 토스 세기를 일정하게 — 단별 미세 보정만
    Matter.Body.setVelocity(s, { x: 0, y: -(11 + this.neededThisToss * 0.3) });
    Matter.Body.setAngularVelocity(s, (Math.random() - 0.5) * 0.4);
    this.gameState = 'airborne';
    this.lastResultMsg = `공중에 있는 동안 색깔 공기를 ${this.neededThisToss}개 주우세요!`;
    this.lastResultColor = '#1565c0';
    this._playToss();
  },

  _grab(stone) {
    const idx = this.floorStones.indexOf(stone);
    if (idx === -1) return;
    this.floorStones.splice(idx, 1);
    Matter.Composite.remove(this.engine.world, stone);
    this.grabbedThisToss++;
    this._playPick();
    this._syncScoreDisplay();
    const remain = this.neededThisToss - this.grabbedThisToss;
    if (remain > 0) {
      this.lastResultMsg = `좋아요! ${remain}개 더 줍고, 손바닥으로 흰 공기를 받으세요`;
    } else {
      this.lastResultMsg = '이제 손바닥(받침)으로 떨어지는 흰 공기를 받으세요!';
    }
    this.lastResultColor = '#f57c00';
  },

  _tossKkeokgi() {
    this.kkeokgiStones.forEach((s) => {
      Matter.Body.setStatic(s, false);
      Matter.Body.setVelocity(s, { x: (Math.random() - 0.5) * 3, y: -13 - Math.random() * 2 });
      Matter.Body.setAngularVelocity(s, (Math.random() - 0.5) * 0.4);
    });
    this.kkeokgiCaught = 0;
    this.gameState = 'kkeokgi_air';
    this.lastResultMsg = '손바닥을 움직여 최대한 많이 받으세요!';
    this.lastResultColor = '#6a1b9a';
    this._playToss();
  },

  // 손바닥 위에 떨어지는지 판정
  _onPalm(stone) {
    if (stone.velocity.y <= 0) return false;
    const dx = Math.abs(stone.position.x - this.palmX);
    const withinX = dx <= this.palmW / 2 + this.stoneR * 0.5;
    const top = this.palmTop;
    const withinY = stone.position.y >= top - this.stoneR - 4 &&
                    stone.position.y <= top + this.palmH;
    return withinX && withinY;
  },

  _restThrowOnPalm() {
    const s = this.throwStone;
    if (!s.isStatic) Matter.Body.setStatic(s, true);
    Matter.Body.setPosition(s, { x: this.palmX, y: this.palmTop - this.stoneR });
  },

  _failDan(reason) {
    this.lastResultMsg = `❌ ${reason} — ${this.dan}단 다시!`;
    this.lastResultColor = '#e53935';
    this._playFail();
    setTimeout(() => { if (this.engine) this._setupDan(); }, 1100);
    this.gameState = 'dan_reset'; // 입력 잠금
  },

  _catchThrow() {
    // 손바닥으로 흰 공기를 받음
    if (this.grabbedThisToss < this.neededThisToss) {
      this._failDan('덜 주웠어요');
      return;
    }
    this._playCatch();
    this._restThrowOnPalm();

    if (this.floorStones.length === 0) {
      // 이 단 완료
      if (this.dan >= 5) {
        this.lastResultMsg = '🌟 5단 통과! 이제 꺾기!';
        this.lastResultColor = '#66bb6a';
        this.gameState = 'dan_reset';
        setTimeout(() => { if (this.engine) this._setupKkeokgi(); }, 1100);
      } else {
        this.dan++;
        this.lastResultMsg = `⭐ ${this.dan - 1}단 성공! ${this.dan}단 도전!`;
        this.lastResultColor = '#66bb6a';
        this.gameState = 'dan_reset';
        setTimeout(() => { if (this.engine) this._setupDan(); }, 1100);
      }
    } else {
      // 같은 단 안에서 다음 토스
      this.neededThisToss = Math.min(this.dan, this.floorStones.length);
      this.gameState = 'waiting_toss';
      this.lastResultMsg = '통과! 흰 공기를 다시 던지세요 (클릭)';
      this.lastResultColor = '#66bb6a';
    }
    this._syncScoreDisplay();
  },

  // ── 틱/렌더 훅 ────────────────────────────
  _registerHooks() {
    this._tickFn = () => {
      // 던지기 대기 중엔 흰 공기를 손바닥에 붙여 둔다
      if (this.gameState === 'waiting_toss' && this.throwStone) {
        this._restThrowOnPalm();
      }
      // 꺾기 대기 중엔 5알을 손바닥 위에 붙여 둔다
      if (this.gameState === 'kkeokgi_ready') {
        this.kkeokgiStones.forEach((s, i) => {
          Matter.Body.setPosition(s, { x: this.palmX + (i - 2) * 14, y: this.palmTop - this.stoneR });
        });
      }

      if (this.gameState === 'airborne' && this.throwStone) {
        const s = this.throwStone;
        if (this._onPalm(s)) { this._catchThrow(); return; }
        // 손바닥 받는 면(아래 모서리)을 지나쳐 내려가면 미스 — 바닥에 얹혀 멈추기 전에 판정
        if (s.velocity.y > 0 && s.position.y > this.palmTop + this.palmH + 2) {
          this._failDan('놓쳤어요'); return;
        }
      }

      if (this.gameState === 'kkeokgi_air') {
        for (let i = this.kkeokgiStones.length - 1; i >= 0; i--) {
          const s = this.kkeokgiStones[i];
          if (this._onPalm(s)) {
            this.kkeokgiCaught++;
            this.kkeokgiStones.splice(i, 1);
            Matter.Composite.remove(this.engine.world, s);
            this._playCatch();
            this._syncScoreDisplay();
          }
        }
        // 남은 알이 모두 손바닥 아래(바닥)로 지나갔으면 종료
        if (this.kkeokgiStones.length === 0 || this.kkeokgiStones.every(s => s.position.y > this.H - 50)) {
          this.gameState = 'win';
          this.lastResultMsg = `🎉 꺾기 ${this.kkeokgiCaught}알! 당신은 ${this.kkeokgiCaught}살! (클릭하여 처음부터)`;
          this.lastResultColor = '#8e24aa';
          this._playWin();
          this._syncScoreDisplay();
        }
      }
    };
    Matter.Events.on(this.engine, 'beforeUpdate', this._tickFn);

    this._afterFn = () => this._draw();
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  _drawStone(ctx, stone, highlight) {
    ctx.save();
    ctx.translate(stone.position.x, stone.position.y);
    ctx.rotate(stone.angle);
    ctx.fillStyle = stone.color;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      ctx.lineTo(Math.cos(a) * 20, Math.sin(a) * 20);
      ctx.lineTo(Math.cos(a + Math.PI / 6) * 14, Math.sin(a + Math.PI / 6) * 14);
    }
    ctx.closePath();
    ctx.fill();
    if (stone.color === '#fafafa') { ctx.strokeStyle = '#c9bca8'; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    if (highlight) { ctx.strokeStyle = 'white'; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.restore();
  },

  _drawPalm(ctx) {
    const x = this.palmX, top = this.palmTop, w = this.palmW, h = this.palmH;
    ctx.save();
    // 손목/팔
    ctx.fillStyle = '#e8b58c';
    ctx.beginPath();
    ctx.roundRect(x - w * 0.18, top + h * 0.4, w * 0.36, this.H - top, 10);
    ctx.fill();
    // 손바닥 (오목한 받침)
    const grad = ctx.createLinearGradient(0, top, 0, top + h + 14);
    grad.addColorStop(0, '#fcd9b8');
    grad.addColorStop(1, '#e8b58c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, top + 8);
    ctx.quadraticCurveTo(x, top - 8, x + w / 2, top + 8);
    ctx.lineTo(x + w / 2, top + h + 8);
    ctx.quadraticCurveTo(x, top + h + 18, x - w / 2, top + h + 8);
    ctx.closePath();
    ctx.fill();
    // 손가락 끝 마디 표시
    ctx.fillStyle = '#f0c5a0';
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(x + i * (w / 5.5), top + 2, w / 14, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  },

  _draw() {
    const ctx = this.render.context;
    const W = this.W, H = this.H;

    // 바닥
    ctx.save();
    ctx.fillStyle = '#bfae99';
    ctx.fillRect(0, H - 30, W, 30);
    ctx.strokeStyle = '#a69684'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, H - 30); ctx.lineTo(W, H - 30); ctx.stroke();
    ctx.restore();

    // 손바닥 받침
    this._drawPalm(ctx);

    // 공기들
    this.floorStones.forEach(s => this._drawStone(ctx, s, false));
    this.kkeokgiStones.forEach(s => this._drawStone(ctx, s, false));
    if (this.throwStone && this.gameState !== 'win') {
      this._drawStone(ctx, this.throwStone, this.gameState === 'airborne');
    }
    if (this.throwStone && this.gameState === 'win') {
      this._drawStone(ctx, this.throwStone, false);
    }

    // HUD: 단계 진행 (점 5개 + 꺾기)
    ctx.save();
    const onKkeokgi = this.gameState.startsWith('kkeokgi') || this.gameState === 'win';
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath(); ctx.roundRect(20, 20, 258, 58, 10); ctx.fill();
    ctx.fillStyle = 'white';
    ctx.font = 'bold 21px OngleipKonkon, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(onKkeokgi ? '꺾기' : `${this.dan}단`, 38, 49);
    // 1~5단 점 + 꺾기 점
    for (let i = 1; i <= 5; i++) {
      const cx = 100 + (i - 1) * 26;
      ctx.beginPath(); ctx.arc(cx, 49, 9, 0, Math.PI * 2);
      const done = onKkeokgi || i < this.dan;
      const cur = !onKkeokgi && i === this.dan;
      ctx.fillStyle = done ? '#66bb6a' : cur ? '#ffd54f' : 'rgba(255,255,255,0.25)';
      ctx.fill();
      ctx.fillStyle = done ? 'white' : cur ? '#5d4037' : 'rgba(255,255,255,0.6)';
      ctx.font = 'bold 15px OngleipKonkon, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(i), cx, 50);
    }
    // 꺾기 점 (★)
    const kx = 100 + 5 * 26;
    ctx.beginPath(); ctx.arc(kx, 49, 9, 0, Math.PI * 2);
    ctx.fillStyle = this.gameState === 'win' ? '#66bb6a' : onKkeokgi ? '#ce93d8' : 'rgba(255,255,255,0.25)';
    ctx.fill();
    ctx.fillStyle = onKkeokgi ? 'white' : 'rgba(255,255,255,0.6)';
    ctx.font = 'bold 15px OngleipKonkon, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('꺾', kx, 50);
    ctx.restore();

    // 메시지
    if (this.lastResultMsg) {
      ctx.save();
      ctx.font = 'bold 25px OngleipKonkon, sans-serif';
      const tw = ctx.measureText(this.lastResultMsg).width + 56;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, 92, tw, 46, 10); ctx.fill();
      ctx.fillStyle = this.lastResultColor || '#333';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(this.lastResultMsg, W / 2, 115);
      ctx.restore();
    }
  },

  // ── 사운드 ───────────────────────────────
  _playToss() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(700, ctx.currentTime + 0.15);
    g.gain.setValueAtTime(0.16, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.18);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.2);
  },

  _playPick() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    g.gain.setValueAtTime(0.1, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.1);
  },

  _playCatch() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.14);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.16);
  },

  _playFail() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + 0.3);
    g.gain.setValueAtTime(0.22, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.32);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.34);
  },

  _playWin() {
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
    this.dan = 1;
    this.kkeokgiCaught = 0;
    this.lastResultMsg = '바닥의 흰 공기를 클릭해 던지세요! (손바닥은 마우스로 움직여요)';
    this.lastResultColor = '#333';
    this._setupDan();
  },

  cleanup() {
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      canvas.removeEventListener('mousedown', this._handlers.down);
      canvas.removeEventListener('mousemove', this._handlers.move);
      if (this._handlers.up) canvas.removeEventListener('mouseup', this._handlers.up);
    }
    if (this._tickFn && this.engine) Matter.Events.off(this.engine, 'beforeUpdate', this._tickFn);
    if (this._afterFn && this.render) Matter.Events.off(this.render, 'afterRender', this._afterFn);
    if (this.runner) Matter.Runner.stop(this.runner);
    if (this.render) Matter.Render.stop(this.render);
    if (this.engine) Matter.Engine.clear(this.engine);
    this.engine = null; this.render = null; this.runner = null;
  }
};
