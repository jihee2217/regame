/* ── 뺑뺑이 (SpinnerGame) ──────────────
   Top-down view. A circular spinner is pinned at center.
   Drag to physically pull the spinner and apply torque.
   Small balls on the spinner experience top-down friction.
   When centrifugal force exceeds maximum static friction,
   they slide and fly off.
   ─────────────────────────────────────────── */
const SpinnerGame = {
  engine: null, render: null, runner: null,
  spinnerBody: null, pivotConstraint: null,
  balls: [],
  dragging: false, dragConstraint: null,
  CENTER: { x: 350, y: 230 },
  maxSpeed: 0, flyCount: 0,
  _handlers: {}, _beforeFn: null, _afterFn: null, _drone: null,

  config: {
    title: '뺑뺑이',
    instruction: '가장자리를 마우스로 잡고 당겨서 뺑뺑이를 돌리세요 — 빨리 돌리면 원심력으로 공이 날아갑니다!',
  },

  init(canvas) {
    const { Engine, Render, Runner } = Matter;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth  || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.W = W; this.H = H;
    this.CENTER = { x: W / 2, y: H / 2 };

    this.engine = Engine.create({ gravity: { x: 0, y: 0 } });
    this.render = Render.create({
      canvas, engine: this.engine,
      options: { width: W, height: H, wireframes: false, background: '#d4b880' }
    });
    this.runner = Runner.create();
    Matter.Runner.run(this.runner, this.engine);
    Matter.Render.run(this.render);

    this.maxSpeed = 0; this.flyCount = 0;
    this._buildWorld();
    this._bindEvents(canvas);
    this._registerRender();
    this._updateDisplay();
  },

  _buildWorld() {
    const { Bodies, Composite, Constraint, Body } = Matter;
    Composite.clear(this.engine.world, false);
    const { x: cx, y: cy } = this.CENTER;
    const W = this.W || 700, H = this.H || 460;
    const radius = Math.round(Math.min(W, H) * 0.35);

    // Spinner: Circular Body
    this.spinnerBody = Bodies.circle(cx, cy, radius, {
      frictionAir: 0.015,
      friction: 0.05,
      density: 0.05,
      collisionFilter: {
        category: 0x0002,
        mask: 0x0001
      },
      render: { fillStyle: '#e0e0e0', strokeStyle: '#9e9e9e', lineWidth: 4 }
    });
    Composite.add(this.engine.world, this.spinnerBody);

    // Center pivot constraint
    this.pivotConstraint = Constraint.create({
      bodyA: this.spinnerBody,
      pointB: { x: cx, y: cy },
      pointA: { x: 0, y: 0 },
      length: 0,
      stiffness: 1,
      render: { visible: false }
    });
    Composite.add(this.engine.world, this.pivotConstraint);

    // Walls
    [
      [W/2, -50, W*2, 100], [W/2, H+50, W*2, 100],
      [-50, H/2, 100, H*2], [W+50, H/2, 100, H*2]
    ].forEach(([x, y, w, h]) =>
      Composite.add(this.engine.world, Bodies.rectangle(x, y, w, h, { 
        isStatic: true, 
        collisionFilter: { category: 0x0001 },
        render: { visible: false } 
      }))
    );

    // Balls on the spinner
    const ballColors = ['#e53935', '#42a5f5', '#66bb6a', '#ffa726'];
    this.balls = [];
    const ballDist = radius * 0.6;
    
    ballColors.forEach((color, i) => {
      const angle = (Math.PI / 2) * i + Math.PI / 4;
      const bx = cx + Math.cos(angle) * ballDist;
      const by = cy + Math.sin(angle) * ballDist;
      
      const ball = Bodies.circle(bx, by, 14, {
        restitution: 0.5, 
        frictionAir: 0.01,
        density: 0.005,
        collisionFilter: {
          category: 0x0004,
          mask: 0x0001
        },
        render: { fillStyle: color, strokeStyle: 'rgba(0,0,0,0.3)', lineWidth: 2 }
      });
      Composite.add(this.engine.world, ball);
      this.balls.push({ body: ball, startDist: ballDist, flown: false });
    });

    this.dragging = false;
    this.dragConstraint = null;
    this._spinnerRadius = radius;
  },

  _bindEvents(canvas) {
    const { Constraint, Composite, Body } = Matter;
    const scale = () => {
      const r = canvas.getBoundingClientRect();
      return { sx: canvas.width / r.width, sy: canvas.height / r.height, r };
    };

    this._handlers.down = (e) => {
      const { sx, sy, r } = scale();
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;
      
      const dist = Math.hypot(mx - this.spinnerBody.position.x, my - this.spinnerBody.position.y);
      if (dist <= this._spinnerRadius) {
        this.dragging = true;
        
        const relativePoint = {
          x: mx - this.spinnerBody.position.x,
          y: my - this.spinnerBody.position.y
        };
        const angle = -this.spinnerBody.angle;
        const localPoint = {
          x: relativePoint.x * Math.cos(angle) - relativePoint.y * Math.sin(angle),
          y: relativePoint.x * Math.sin(angle) + relativePoint.y * Math.cos(angle)
        };

        this.dragConstraint = Constraint.create({
          bodyA: this.spinnerBody,
          pointA: localPoint,
          pointB: { x: mx, y: my },
          stiffness: 0.1,
          damping: 0.1,
          render: { visible: true, strokeStyle: '#fff', lineWidth: 2 }
        });
        Composite.add(this.engine.world, this.dragConstraint);
      }
    };

    this._handlers.move = (e) => {
      if (!this.dragging || !this.dragConstraint) return;
      const { sx, sy, r } = scale();
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;
      this.dragConstraint.pointB = { x: mx, y: my };
    };

    this._handlers.up = () => { 
      if (this.dragConstraint) {
        Composite.remove(this.engine.world, this.dragConstraint);
        this.dragConstraint = null;
      }
      this.dragging = false; 
    };

    canvas.addEventListener('mousedown', this._handlers.down);
    canvas.addEventListener('mousemove', this._handlers.move);
    canvas.addEventListener('mouseup', this._handlers.up);
    canvas.addEventListener('mouseleave', this._handlers.up);

    this._beforeFn = () => {
      const mu = 0.0003;
      
      this.balls.forEach((b) => {
        const bx = b.body.position.x;
        const by = b.body.position.y;
        const dx = bx - this.spinnerBody.position.x;
        const dy = by - this.spinnerBody.position.y;
        const distToCenter = Math.hypot(dx, dy);
        
        if (distToCenter < this._spinnerRadius) {
          const omega = this.spinnerBody.angularVelocity;
          const spinnerVelAtBall = {
            x: -dy * omega,
            y: dx * omega
          };
          
          const relVel = {
            x: b.body.velocity.x - spinnerVelAtBall.x,
            y: b.body.velocity.y - spinnerVelAtBall.y
          };
          
          const relSpeed = Math.hypot(relVel.x, relVel.y);
          
          if (relSpeed > 0) {
            const maxFrictionForce = b.body.mass * mu;
            const forceMagnitude = Math.min(maxFrictionForce, (b.body.mass * relSpeed) / 10);
            const forceX = -(relVel.x / relSpeed) * forceMagnitude;
            const forceY = -(relVel.y / relSpeed) * forceMagnitude;
            
            Body.applyForce(b.body, b.body.position, { x: forceX, y: forceY });
            Body.applyForce(this.spinnerBody, b.body.position, { x: -forceX, y: -forceY });
          }
        } else {
          if (!b.flown) {
            b.flown = true;
            this.flyCount++;
            this._updateDisplay();
            this._playFly();
          }
        }
      });

      const av = Math.abs(this.spinnerBody.angularVelocity);
      if (av > this.maxSpeed) { this.maxSpeed = av; this._updateDisplay(); }
      this._updateDrone(av);
    };
    Matter.Events.on(this.engine, 'beforeUpdate', this._beforeFn);
  },

  _updateDisplay() {
    const el = document.getElementById('score-display');
    const av = Math.abs(this.spinnerBody ? this.spinnerBody.angularVelocity : 0);
    const speedPct = Math.min(Math.round(av / 0.1 * 100), 100);
    if (el) el.textContent = `속도: ${speedPct}%  |  날아간 공: ${this.flyCount}개`;
  },

  _registerRender() {
    this._afterFn = () => {
      const ctx = this.render.context;
      const { x: cx, y: cy } = this.CENTER;
      const av = this.spinnerBody ? this.spinnerBody.angularVelocity : 0;
      const angle = this.spinnerBody ? this.spinnerBody.angle : 0;
      const radius = this._spinnerRadius;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#607d8b';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#37474f';
      ctx.stroke();
      
      ctx.beginPath();
      ctx.arc(0, 0, radius - 8, 0, Math.PI * 2);
      ctx.fillStyle = '#cfd8dc';
      ctx.fill();

      ctx.lineWidth = 4;
      ctx.strokeStyle = '#b0bec5';
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(i * Math.PI / 4) * (radius - 8), Math.sin(i * Math.PI / 4) * (radius - 8));
        ctx.stroke();
      }

      ctx.lineWidth = 8;
      ctx.strokeStyle = '#f44336';
      ctx.beginPath();
      ctx.moveTo(-radius * 0.7, 0);
      ctx.lineTo(radius * 0.7, 0);
      ctx.moveTo(0, -radius * 0.7);
      ctx.lineTo(0, radius * 0.7);
      ctx.stroke();
      
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.4, 0, Math.PI * 2);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fillStyle = '#37474f';
      ctx.fill();
      ctx.strokeStyle = '#263238';
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#90a4ae';
      ctx.fill();

      ctx.restore();

      const speedPct = Math.min(Math.abs(av) / 0.1, 1);
      if (speedPct > 0.05) {
        ctx.save();
        ctx.beginPath();
        const startA = -Math.PI / 2;
        ctx.arc(cx, cy, radius + 15, startA, startA + speedPct * Math.PI * 2, false);
        ctx.strokeStyle = speedPct > 0.8 ? '#e53935' : (speedPct > 0.5 ? '#ffa726' : '#42a5f5');
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }

      this.balls.forEach(b => {
        const bx = b.body.position.x;
        const by = b.body.position.y;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx - 4, by - 4, 4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.fill();
        ctx.restore();
      });

      if (!this.dragging && Math.abs(av) < 0.005) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.6)';
        ctx.beginPath();
        ctx.roundRect(cx - 150, cy + radius + 30, 300, 38, 8);
        ctx.fill();
        ctx.fillStyle = 'white';
        ctx.font = '600 16px OngleipKonkon, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('가장자리를 마우스로 잡고 휙 당겨보세요!', cx, cy + radius + 54);
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath();
      ctx.roundRect(10, 10, 260, 38, 8);
      ctx.fill();
      ctx.fillStyle = 'white';
      ctx.font = '600 16px OngleipKonkon, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`속도 ${Math.min(Math.round(Math.abs(av) / 0.1 * 100), 100)}%  |  날아간 공 ${this.flyCount}개`, 20, 34);
      ctx.restore();

      if (this.flyCount > 0 && speedPct > 0.5) {
        ctx.save();
        ctx.fillStyle = 'rgba(229,57,53,0.9)';
        ctx.font = 'bold 27px OngleipKonkon, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('💨 날아갔다!', cx, cy - radius - 40);
        ctx.restore();
      }
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  // ── 사운드 ───────────────────────────────
  _ensureDrone() {
    if (!window.audioCtx || this._drone) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 60;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 400;
    const gain = ctx.createGain(); gain.gain.value = 0;
    osc.connect(lp); lp.connect(gain); gain.connect(ctx.destination);
    osc.start();
    this._drone = { osc, gain, lp };
  },

  _updateDrone(av) {
    if (window.audioCtx && window.soundOn && av > 0.005) this._ensureDrone();
    if (!this._drone) return;
    const ctx = window.audioCtx;
    const spd = Math.min(av / 0.1, 1);
    // 소리가 꺼져 있으면 무음으로, 켜져 있으면 속도에 비례한 드론
    this._drone.gain.gain.setTargetAtTime(window.soundOn ? spd * 0.12 : 0, ctx.currentTime, 0.08);
    this._drone.osc.frequency.setTargetAtTime(50 + spd * 90, ctx.currentTime, 0.08);
    this._drone.lp.frequency.setTargetAtTime(300 + spd * 600, ctx.currentTime, 0.08);
  },

  _stopDrone() {
    if (this._drone) {
      try { this._drone.osc.stop(); } catch (_) {}
      this._drone = null;
    }
  },

  _playFly() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800, ctx.currentTime);
    bp.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.3);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    src.connect(bp); bp.connect(g); g.connect(ctx.destination);
    src.start(); src.stop(ctx.currentTime + 0.31);
  },

  reset() {
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      canvas.removeEventListener('mousedown', this._handlers.down);
      canvas.removeEventListener('mousemove', this._handlers.move);
      canvas.removeEventListener('mouseup', this._handlers.up);
      canvas.removeEventListener('mouseleave', this._handlers.up);
    }
    if (this._beforeFn && this.engine) Matter.Events.off(this.engine, 'beforeUpdate', this._beforeFn);
    if (this._afterFn && this.render) Matter.Events.off(this.render, 'afterRender', this._afterFn);
    this._stopDrone();

    this.maxSpeed = 0; this.flyCount = 0;
    this._buildWorld();
    this._bindEvents(canvas);
    this._registerRender();
    this._updateDisplay();
  },

  cleanup() {
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      canvas.removeEventListener('mousedown', this._handlers.down);
      canvas.removeEventListener('mousemove', this._handlers.move);
      canvas.removeEventListener('mouseup', this._handlers.up);
      canvas.removeEventListener('mouseleave', this._handlers.up);
    }
    if (this._beforeFn && this.engine) Matter.Events.off(this.engine, 'beforeUpdate', this._beforeFn);
    if (this._afterFn && this.render) Matter.Events.off(this.render, 'afterRender', this._afterFn);
    this._stopDrone();
    if (this.runner) Matter.Runner.stop(this.runner);
    if (this.render) Matter.Render.stop(this.render);
    if (this.engine) Matter.Engine.clear(this.engine);
    this.engine = null; this.render = null; this.runner = null;
  }
};
