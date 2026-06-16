/* ── games/paengyi.js ─────────────────────────────
   팽이치기 (Spinning Top)
   - 마우스를 드래그(스와이프)하여 팽이에 회전력을 가합니다.
   - 회전력이 0이 되면 팽이가 쓰러지고 게임 오버.
   - 얼마나 오래 돌리는지(버티기) 기록 경쟁.
   ─────────────────────────────────────────────────── */

window.PaengyiGame = {
  config: {
    title: "팽이치기",
    instruction: "팽이 주변을 마우스로 빠르게 드래그(채찍질)해서 회전력을 높이세요! 팽이가 멈추면 실패합니다."
  },
  engine: null,
  render: null,
  runner: null,
  state: 'playing', // 'playing', 'lost'
  top: null,
  mouseConstraint: null,
  lastMousePos: null,
  startTime: 0,
  score: 0,
  whipParticles: [],

  init(canvas) {
    this.state = 'playing';
    this.whipParticles = [];
    this.lastMousePos = null;

    const width = canvas._wrapEl.clientWidth;
    const height = canvas._wrapEl.clientHeight;
    canvas.width = width;
    canvas.height = height;

    this.engine = Matter.Engine.create();
    this.engine.world.gravity.y = 0; // 탑뷰

    this.render = Matter.Render.create({
      canvas: canvas,
      engine: this.engine,
      options: {
        width, height,
        wireframes: false,
        background: '#e0e0e0',
        pixelRatio: window.devicePixelRatio || 1
      }
    });

    const cx = width / 2;
    const cy = height / 2 + 20;

    // Create the top (팽이)
    this.top = Matter.Bodies.circle(cx, cy, 80, {
      frictionAir: 0.015, // 공기 저항으로 서서히 멈춤
      restitution: 0.5,
      density: 0.01,
      render: { visible: false } // 직접 그릴 것임
    });

    // Pin the top to the center
    const pin = Matter.Constraint.create({
      bodyA: this.top,
      pointB: { x: cx, y: cy },
      length: 0,
      stiffness: 1,
      render: { visible: false }
    });

    Matter.World.add(this.engine.world, [this.top, pin]);

    // Initial spin
    Matter.Body.setAngularVelocity(this.top, 0.4);

    const mouse = Matter.Mouse.create(this.render.canvas);
    this.mouseConstraint = Matter.MouseConstraint.create(this.engine, {
      mouse: mouse,
      constraint: { render: { visible: false } }
    });
    Matter.World.add(this.engine.world, this.mouseConstraint);
    this.render.mouse = mouse;

    // Events
    Matter.Events.on(this.engine, 'beforeUpdate', this._update.bind(this));
    Matter.Events.on(this.render, 'afterRender', this._draw.bind(this));

    this.startTime = Date.now();

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
  },

  _update() {
    if (this.state !== 'playing') return;

    // 1. Calculate Score (Time)
    this.score = Math.floor((Date.now() - this.startTime) / 1000);
    
    // Calculate RPM (roughly)
    const rpm = Math.abs(this.top.angularVelocity * 60);

    const scoreEl = document.getElementById('score-display');
    if (scoreEl) {
      scoreEl.textContent = `버틴 시간: ${this.score}초 | 회전력: ${Math.floor(rpm)} RPM`;
      if (rpm < 30) scoreEl.style.color = '#e53935';
      else scoreEl.style.color = '#fff';
    }

    // 2. Whip Mechanic
    if (this.mouseConstraint.mouse.button === 0) { // dragging
      const pos = this.mouseConstraint.mouse.position;
      if (this.lastMousePos) {
        const dx = pos.x - this.lastMousePos.x;
        const dy = pos.y - this.lastMousePos.y;
        
        // Only count fast swipes
        const speed = Math.hypot(dx, dy);
        if (speed > 5) {
          const rx = pos.x - this.top.position.x;
          const ry = pos.y - this.top.position.y;
          
          // Cross product to get torque
          const torque = (rx * dy - ry * dx) * 0.00003;
          
          // Apply torque if it increases current spin direction, or if spin is very low
          if (Math.abs(torque) > 0.01) {
             Matter.Body.setAngularVelocity(this.top, this.top.angularVelocity + torque);
             this._addWhipParticle(pos.x, pos.y, dx, dy);
             
             // Play sound occasionally
             if (Math.random() < 0.2) this._playWhipSound();
          }
        }
      }
      this.lastMousePos = { x: pos.x, y: pos.y };
    } else {
      this.lastMousePos = null;
    }

    // 3. Game Over check
    if (Math.abs(this.top.angularVelocity) < 0.01) {
      this._failGame();
    }
  },

  _addWhipParticle(x, y, dx, dy) {
    this.whipParticles.push({
      x, y,
      vx: dx * 0.1, vy: dy * 0.1,
      life: 1.0
    });
  },

  _draw() {
    const ctx = this.render.context;
    
    // Draw the top
    ctx.save();
    ctx.translate(this.top.position.x, this.top.position.y);
    
    // If lost, tilt the top (simulate falling over)
    if (this.state === 'lost') {
      ctx.scale(1, 0.5); // flatten to look fallen
    }
    
    ctx.rotate(this.top.angle);

    // Colored wedges for the top
    const colors = ['#e53935', '#1e88e5', '#fdd835', '#43a047'];
    for(let i=0; i<4; i++) {
       ctx.beginPath();
       ctx.moveTo(0,0);
       ctx.arc(0, 0, 80, i*Math.PI/2, (i+1)*Math.PI/2);
       ctx.fillStyle = colors[i];
       ctx.fill();
       ctx.strokeStyle = '#333';
       ctx.lineWidth = 2;
       ctx.stroke();
    }
    
    // Center pin / handle
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI*2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI*2);
    ctx.fillStyle = '#333';
    ctx.fill();

    ctx.restore();

    // Draw Whip Particles
    for (let i = this.whipParticles.length - 1; i >= 0; i--) {
      const p = this.whipParticles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.05;
      
      if (p.life <= 0) {
        this.whipParticles.splice(i, 1);
        continue;
      }
      
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4 * p.life, 0, Math.PI*2);
      ctx.fillStyle = `rgba(255, 255, 255, ${p.life})`;
      ctx.fill();
    }
  },

  _failGame() {
    this.state = 'lost';
    document.getElementById('score-display').textContent = `팽이가 쓰러졌습니다! 최종 버틴 시간: ${this.score}초`;
    document.getElementById('score-display').style.color = '#e53935';
    this._playFailSound();
  },

  _playWhipSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'noise'; // fake noise using high frequency sine if noise not available
    osc.frequency.setValueAtTime(800 + Math.random()*400, window.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(100, window.audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.1, window.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, window.audioCtx.currentTime + 0.1);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.15);
  },

  _playFailSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, window.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, window.audioCtx.currentTime + 0.5);
    gain.gain.setValueAtTime(0.3, window.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, window.audioCtx.currentTime + 0.5);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.5);
  },

  reset() {
    this.cleanup();
    document.getElementById('score-display').style.color = '#fff';
    const canvas = document.getElementById('game-canvas');
    if (!canvas._wrapEl) canvas._wrapEl = document.querySelector('.modal-canvas-wrap');
    this.init(canvas);
  },

  cleanup() {
    if (this.engine) {
      Matter.Events.off(this.engine);
      Matter.Events.off(this.render);
      if (this.mouseConstraint) Matter.Events.off(this.mouseConstraint);
      Matter.Render.stop(this.render);
      Matter.Runner.stop(this.runner);
      Matter.World.clear(this.engine.world);
      Matter.Engine.clear(this.engine);
      
      if (this.render.canvas) {
        const ctx = this.render.canvas.getContext('2d');
        ctx.clearRect(0, 0, this.render.canvas.width, this.render.canvas.height);
      }
      
      this.engine = null;
      this.render = null;
      this.runner = null;
      this.mouseConstraint = null;
    }
  }
};
