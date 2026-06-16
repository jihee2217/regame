/* ── 구슬치기 (MarblesGame) ──────────────
   Top-down view: drag shooter marble to aim,
   release to fire. Push target marbles out
   of the drawn ring to score.
   ─────────────────────────────────────────── */
const MarblesGame = {
  engine: null, render: null, runner: null,
  shooter: null, marbles: [], marbesOut: [],
  shots: 0, maxShots: 3, score: 0,
  aiming: false, aimStart: null, aimCurrent: null,
  fired: false, _handlers: {}, _afterFn: null,

  RING: { x: 350, y: 220, r: 115 },

  config: {
    title: '구슬치기',
    instruction: '흰 구슬을 드래그해서 링 안의 구슬을 밖으로 쳐내세요 — 3번의 기회!',
  },

  init(canvas) {
    const { Engine, Render, Runner } = Matter;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth  || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.W = W; this.H = H;
    this.RING = { x: W / 2, y: H * 0.48, r: Math.min(W, H) * 0.18 };

    this.engine = Engine.create({ gravity: { x: 0, y: 0 } });
    this.render = Render.create({
      canvas, engine: this.engine,
      options: { width: W, height: H, wireframes: false, background: '#d4c090' }
    });
    this.runner = Runner.create();
    Matter.Runner.run(this.runner, this.engine);
    Matter.Render.run(this.render);

    this.score = 0; this.shots = 0;
    this._buildWorld();
    this._bindEvents(canvas);
    this._registerAfterRender();
    this._updateDisplay();
  },

  _buildWorld() {
    const { Bodies, Composite } = Matter;
    Composite.clear(this.engine.world, false);
    const W = this.W || 700, H = this.H || 460;
    const { x: cx, y: cy, r: cr } = this.RING;

    // Walls
    const walls = [
      Bodies.rectangle(W/2, -20, W, 40, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(W/2, H+20, W, 40, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(-20, H/2, 40, H, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(W+20, H/2, 40, H, { isStatic: true, render: { visible: false } }),
    ];
    Composite.add(this.engine.world, walls);

    // Marbles inside ring
    const marbleColors = ['#e53935','#42a5f5','#66bb6a','#ffa726','#ab47bc','#26c6da','#ef5350','#9ccc65'];
    this.marbles = [];
    const sp = cr * 0.45;
    const positions = [
      { x: cx - sp*0.6, y: cy - sp*0.7 }, { x: cx + sp*0.6, y: cy - sp*0.7 },
      { x: cx - sp*1.1, y: cy },           { x: cx,          y: cy - sp*0.2 }, { x: cx + sp*1.1, y: cy },
      { x: cx - sp*0.6, y: cy + sp*0.75 }, { x: cx + sp*0.6, y: cy + sp*0.75 }, { x: cx, y: cy + sp*1.2 }
    ];

    positions.forEach((p, i) => {
      const m = Bodies.circle(p.x, p.y, 14, {
        restitution: 0.82, friction: 0.003, frictionAir: 0.008,
        render: { fillStyle: marbleColors[i % marbleColors.length], strokeStyle: 'rgba(255,255,255,0.4)', lineWidth: 2 }
      });
      this.marbles.push(m);
    });
    Composite.add(this.engine.world, this.marbles);
    this.marbesOut = new Array(this.marbles.length).fill(false);

    // Shooter marble (player's) - below ring
    this.shooter = Bodies.circle(cx, H * 0.84, 16, {
      isStatic: true,
      render: { fillStyle: '#f5f5f5', strokeStyle: '#bbb', lineWidth: 2.5 }
    });
    Composite.add(this.engine.world, this.shooter);
    this.fired = false;
    this.aiming = false;
  },

  _bindEvents(canvas) {
    const scale = () => {
      const r = canvas.getBoundingClientRect();
      return { sx: canvas.width / r.width, sy: canvas.height / r.height, r };
    };

    this._handlers.down = (e) => {
      if (this.fired || this.shots >= this.maxShots) return;
      const { sx, sy, r } = scale();
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;
      const { x, y } = this.shooter.position;
      if (Math.hypot(mx - x, my - y) < 50) {
        this.aiming = true;
        this.aimStart = { x: mx, y: my };
        this.aimCurrent = { x: mx, y: my };
      }
    };

    this._handlers.move = (e) => {
      if (!this.aiming) return;
      const { sx, sy, r } = scale();
      this.aimCurrent = { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
    };

    this._handlers.up = (e) => {
      if (!this.aiming) return;
      this.aiming = false;
      const { sx, sy, r } = scale();
      const ex = (e.clientX - r.left) * sx;
      const ey = (e.clientY - r.top) * sy;
      const dx = this.aimStart.x - ex;
      const dy = this.aimStart.y - ey;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) return;

      const speed = Math.min(dist * 0.18, 28);
      Matter.Body.setStatic(this.shooter, false);
      Object.assign(this.shooter, { restitution: 0.7, frictionAir: 0.006, friction: 0.002 });
      Matter.Body.setVelocity(this.shooter, { x: (dx / dist) * speed, y: (dy / dist) * speed });
      this.fired = true;
      this.shots++;
      this._updateDisplay();

      // After settling, allow next shot
      setTimeout(() => {
        this._checkScore();
        if (this.shots < this.maxShots) this._resetShooter();
      }, 2500);
    };

    canvas.addEventListener('mousedown', this._handlers.down);
    canvas.addEventListener('mousemove', this._handlers.move);
    canvas.addEventListener('mouseup', this._handlers.up);
  },

  _checkScore() {
    const { x: cx, y: cy, r: cr } = this.RING;
    this.marbles.forEach((m, i) => {
      if (!this.marbesOut[i]) {
        const d = Math.hypot(m.position.x - cx, m.position.y - cy);
        if (d > cr + 10) { this.marbesOut[i] = true; this.score++; }
      }
    });
    this._updateDisplay();
  },

  _resetShooter() {
    const { Composite, Bodies } = Matter;
    Composite.remove(this.engine.world, this.shooter);
    const cx = this.RING.x;
    const H = this.H || 460;
    this.shooter = Bodies.circle(cx, H * 0.84, 16, {
      isStatic: true,
      render: { fillStyle: '#f5f5f5', strokeStyle: '#bbb', lineWidth: 2.5 }
    });
    Composite.add(this.engine.world, this.shooter);
    this.fired = false;
  },

  _updateDisplay() {
    const el = document.getElementById('score-display');
    if (el) el.textContent = `쳐낸 구슬: ${this.score}개  |  남은 기회: ${this.maxShots - this.shots}회`;
  },

  _registerAfterRender() {
    this._afterFn = () => {
      const ctx = this.render.context;
      const { x: cx, y: cy, r: cr } = this.RING;

      // Draw ring
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // Draw shine on marbles
      this.marbles.forEach(m => {
        ctx.save();
        ctx.translate(m.position.x - 4, m.position.y - 4);
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fill();
        ctx.restore();
      });

      // Draw shine on shooter
      ctx.save();
      ctx.translate(this.shooter.position.x - 5, this.shooter.position.y - 5);
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.fill();
      ctx.restore();

      // Aim line
      if (this.aiming && this.aimStart && this.aimCurrent) {
        const { x, y } = this.shooter.position;
        const dx = this.aimStart.x - this.aimCurrent.x;
        const dy = this.aimStart.y - this.aimCurrent.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 8) {
          const len = Math.min(dist * 2.5, 260);
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.7)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (dx / dist) * len, y + (dy / dist) * len);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
      }

      // "Out" marker
      this.marbles.forEach((m, i) => {
        if (this.marbesOut[i]) {
          ctx.save();
          ctx.translate(m.position.x, m.position.y);
          ctx.fillStyle = 'rgba(255,255,255,0.88)';
          ctx.font = 'bold 16px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✓', 0, 0);
          ctx.restore();
        }
      });

      // Hint
      if (!this.fired && !this.aiming) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        ctx.font = '600 12px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('흰 구슬 드래그', this.shooter.position.x, this.shooter.position.y - 28);
        ctx.restore();
      }

      // UI
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.roundRect(10, 10, 230, 38, 6);
      ctx.fill();
      ctx.fillStyle = 'white';
      ctx.font = '600 13px Pretendard, sans-serif';
      ctx.fillText(`쳐낸 구슬 ${this.score}개  |  남은 기회 ${this.maxShots - this.shots}회`, 20, 34);
      ctx.restore();
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  reset() {
    this.score = 0; this.shots = 0;
    this._buildWorld();
    this._updateDisplay();
  },

  cleanup() {
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      canvas.removeEventListener('mousedown', this._handlers.down);
      canvas.removeEventListener('mousemove', this._handlers.move);
      canvas.removeEventListener('mouseup', this._handlers.up);
    }
    if (this._afterFn && this.render) Matter.Events.off(this.render, 'afterRender', this._afterFn);
    if (this.runner) Matter.Runner.stop(this.runner);
    if (this.render) Matter.Render.stop(this.render);
    if (this.engine) Matter.Engine.clear(this.engine);
    this.engine = null; this.render = null; this.runner = null;
  }
};
