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

    // Fill globe with fewer, larger capsules
    const colors = ['#e53935', '#42a5f5', '#66bb6a', '#ffa726', '#ab47bc', '#ffeb3b'];
    for(let i=0; i<35; i++) {
        const x = cx + (Math.random() - 0.5) * (gr - 40);
        const y = gy - gr/2 + (Math.random() - 0.5) * gr;
        const c = Bodies.circle(x, y, 20, {
            // Lower restitution and higher friction to reduce jitter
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
  },

  _dispenseCapsule() {
    this.plays++;
    
    // Remove one random capsule from globe visually
    let droppedColor = '#ffb74d';
    if (this.capsules.length > 0) {
      const idx = Math.floor(Math.random() * this.capsules.length);
      droppedColor = this.capsules[idx].render.fillStyle;
      Matter.Composite.remove(this.engine.world, this.capsules[idx]);
      this.capsules.splice(idx, 1);
    }

    // Spawn dispensed ball in chute (spawn below the stopper so it falls freely)
    const { trayCX, bodyY, trayY } = this.metrics;
    const newBall = Matter.Bodies.circle(trayCX, bodyY + 45, 20, {
      restitution: 0.5, friction: 0.05, density: 0.005,
      render: { visible: false, fillStyle: droppedColor } 
    });
    Matter.Composite.add(this.engine.world, newBall);
    this.dispensedBalls.push(newBall);

    // Wait for it to settle in tray
    const checkInterval = setInterval(() => {
      if (!newBall || !this.engine) { clearInterval(checkInterval); return; }
      if (Math.abs(newBall.velocity.y) < 0.1 && Math.abs(newBall.velocity.x) < 0.1 && newBall.position.y > trayY - 40) {
        clearInterval(checkInterval);
        this.currentDispensed = newBall;
        this.waitingForCapsuleClick = true;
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

      // 1. Result Overlay dismissal
      if (this.lastPrize) {
        this.lastPrize = null;
        this._updateDisplay();
        return; // Next click will process dial
      }

      // 2. Click dispensed capsule to open
      if (this.waitingForCapsuleClick && this.currentDispensed) {
        if (Math.hypot(mx - this.currentDispensed.position.x, my - this.currentDispensed.position.y) < 50) {
           this.waitingForCapsuleClick = false;
           
           // Remove capsule
           Matter.Composite.remove(this.engine.world, this.currentDispensed);
           const pIdx = this.dispensedBalls.indexOf(this.currentDispensed);
           if (pIdx > -1) this.dispensedBalls.splice(pIdx, 1);
           this.currentDispensed = null;
           
           // Open it visually (pop effect handled via result overlay)
           this._determinePrize();
           this.waiting = true;
           this._updateDisplay();
        }
        return;
      }

      // 3. Normal Dial Turn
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
        // Rattle capsules while turning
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
    } else {
      el.textContent = `남은 기회: ${this.maxPlays - this.plays}회`;
    }
  },

  _registerAfterRender() {
    this._afterFn = () => {
      const ctx = this.render.context;
      const W = this.W, H = this.H;
      const { cx, gy, gr, bodyY, trayY, dialX, dialY, trayCX } = this.metrics;

      // Draw Machine Base
      const bodyW = gr * 2.8;
      const bodyH = trayY - bodyY + 60; 
      ctx.save();
      ctx.fillStyle = '#e53935'; 
      ctx.beginPath();
      ctx.roundRect(cx - bodyW/2, bodyY, bodyW, bodyH, 16);
      ctx.fill();
      ctx.strokeStyle = '#b71c1c';
      ctx.lineWidth = 5; ctx.stroke();

      // Front metallic panel
      ctx.fillStyle = '#cfd8dc';
      ctx.beginPath();
      ctx.roundRect(cx - bodyW/2 + 20, bodyY + 20, bodyW - 40, bodyH - 40, 8);
      ctx.fill(); ctx.stroke();

      // Tray opening (dark hole)
      ctx.fillStyle = '#37474f';
      ctx.beginPath();
      ctx.roundRect(trayCX - 50, trayY - 50, 100, 60, 10);
      ctx.fill();

      // Draw Capsules (Behind the glass!)
      const drawCapsule = (b) => {
        if(!b) return;
        const {x, y} = b.position;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(b.angle);
        ctx.fillStyle = b.render.fillStyle;
        ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath(); ctx.arc(0, 0, 20, Math.PI, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-20, 0); ctx.lineTo(20, 0); ctx.stroke();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      };
      
      this.capsules.forEach(drawCapsule);
      this.dispensedBalls.forEach(drawCapsule);

      // Flash/Ping on the dispensed capsule if waiting for click
      if (this.waitingForCapsuleClick && this.currentDispensed) {
        ctx.save();
        const {x, y} = this.currentDispensed.position;
        ctx.translate(x, y);
        ctx.strokeStyle = `rgba(255, 193, 7, ${Math.abs(Math.sin(Date.now() / 200))})`;
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      // Draw Globe outline (glass)
      ctx.beginPath();
      ctx.arc(cx, gy, gr, Math.PI, 0); 
      ctx.lineTo(cx + gr - 15, bodyY);
      ctx.lineTo(cx - gr + 15, bodyY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.fill();
      ctx.strokeStyle = '#b0bec5';
      ctx.lineWidth = 5;
      ctx.stroke();

      // Machine Top Cap
      ctx.fillStyle = '#e53935';
      ctx.beginPath();
      ctx.roundRect(cx - gr - 5, gy - gr - 20, gr * 2 + 10, 30, 15);
      ctx.fill();
      ctx.strokeStyle = '#b71c1c';
      ctx.stroke();

      // Coin slot area
      ctx.fillStyle = '#9e9e9e';
      ctx.beginPath(); ctx.roundRect(dialX - 55, dialY - 20, 15, 40, 4); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#000';
      ctx.fillRect(dialX - 53, dialY - 10, 11, 20); 

      // Dial Base & Handle
      ctx.translate(dialX, dialY);
      ctx.rotate(this.dialAngle);
      ctx.fillStyle = '#fafafa';
      ctx.beginPath(); ctx.arc(0, 0, 35, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#9e9e9e'; ctx.stroke();
      
      ctx.fillStyle = '#ef5350';
      ctx.beginPath(); ctx.roundRect(-10, -35, 20, 70, 6); ctx.fill();
      ctx.strokeStyle = '#c62828'; ctx.stroke();
      ctx.rotate(-this.dialAngle);
      ctx.translate(-dialX, -dialY);
      
      // Instruction Overlay on dial (only when waiting for turn)
      if (this.waiting && this.plays < this.maxPlays && !this.lastPrize && !this.waitingForCapsuleClick) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.beginPath(); ctx.roundRect(dialX - 60, dialY + 50, 120, 30, 15); ctx.fill();
        ctx.fillStyle = 'white';
        ctx.font = '600 13px Pretendard, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('클릭해서 돌리기', dialX, dialY + 65);
      }

      // Capsule click instruction
      if (this.waitingForCapsuleClick) {
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.beginPath(); ctx.roundRect(trayCX - 60, trayY + 30, 120, 30, 15); ctx.fill();
        ctx.fillStyle = 'white';
        ctx.font = '600 13px Pretendard, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('캡슐 터치해 열기!', trayCX, trayY + 45);
      }

      // Prize result overlay
      if (this.lastPrize) {
        const p = this.lastPrize;
        ctx.fillStyle = 'rgba(0,0,0,0.65)';
        ctx.beginPath(); ctx.roundRect(W/2 - 160, H/2 - 80, 320, 150, 16); ctx.fill();
        ctx.fillStyle = 'white'; ctx.font = 'bold 50px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(p.emoji, W/2, H/2 - 30);
        ctx.font = '700 22px Pretendard, sans-serif';
        ctx.fillText(p.name + ' 당첨!', W/2, H/2 + 25);
        ctx.font = '500 14px Pretendard, sans-serif';
        ctx.fillStyle = p.color;
        ctx.fillText(`[ ${p.rarity} ] - 클릭해서 닫기`, W/2, H/2 + 50);
      }
      ctx.restore();
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  reset() {
    if (this._engineTick && this.engine) Matter.Events.off(this.engine, 'afterUpdate', this._engineTick);
    this.plays = 0; this.lastPrize = null; this.waiting = true;
    this.waitingForCapsuleClick = false; this.currentDispensed = null;
    this.dialAngle = 0; this.targetDialAngle = 0;
    this.capsules = []; this.dispensedBalls = [];
    this._buildWorld();
    this._bindEvents(document.getElementById('game-canvas'));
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
