/* ── games/swing.js ─────────────────────────────
   그네 (Swing)
   - 타이밍에 맞춰 스페이스바(또는 클릭)를 눌러 발을 굴러 추진력을 얻는 게임
   - 최고 각도(90도)에 도달하면 승리 (하늘로 날아감)
   ─────────────────────────────────────────────────── */

window.SwingGame = {
  config: {
    title: "그네",
    instruction: "그네가 앞으로(오른쪽) 나아갈 때 화면을 클릭하거나 스페이스바를 눌러 발을 구르세요! 최고 높이까지 올라가면 성공입니다."
  },
  engine: null, render: null, runner: null,
  state: 'playing', // 'playing', 'won'
  seat: null,
  pivotX: 0, pivotY: 0,
  maxAngle: 0,

  init(canvas) {
    this.state = 'playing';
    this.maxAngle = 0;

    const width = canvas._wrapEl.clientWidth;
    const height = canvas._wrapEl.clientHeight;
    canvas.width = width; canvas.height = height;
    this.cx = width / 2; this.cy = height / 2;

    this.engine = Matter.Engine.create();
    this.engine.world.gravity.y = 1;

    this.render = Matter.Render.create({
      canvas: canvas, engine: this.engine,
      options: { width, height, wireframes: false, background: '#81d4fa', pixelRatio: window.devicePixelRatio || 1 }
    });

    this.pivotX = this.cx;
    this.pivotY = 50;

    // The swing seat
    this.seat = Matter.Bodies.rectangle(this.pivotX, this.pivotY + 250, 60, 20, {
      frictionAir: 0.01,
      restitution: 0.5,
      density: 0.05,
      render: { fillStyle: '#8d6e63' }
    });

    // The ropes
    const constraint1 = Matter.Constraint.create({
      bodyA: this.seat,
      pointA: { x: -20, y: 0 },
      pointB: { x: this.pivotX - 20, y: this.pivotY },
      stiffness: 1, length: 250,
      render: { strokeStyle: '#fff', lineWidth: 2 }
    });
    const constraint2 = Matter.Constraint.create({
      bodyA: this.seat,
      pointA: { x: 20, y: 0 },
      pointB: { x: this.pivotX + 20, y: this.pivotY },
      stiffness: 1, length: 250,
      render: { strokeStyle: '#fff', lineWidth: 2 }
    });

    // Support bar at top
    const bar = Matter.Bodies.rectangle(this.pivotX, this.pivotY, 200, 20, {
      isStatic: true,
      render: { fillStyle: '#b0bec5' }
    });

    Matter.World.add(this.engine.world, [this.seat, constraint1, constraint2, bar]);

    // Give it a tiny initial push
    Matter.Body.applyForce(this.seat, this.seat.position, { x: 0.05, y: 0 });

    const handlePump = () => {
      if (this.state !== 'playing') return;
      // You can only pump effectively if moving forward (velocity.x > 0)
      if (this.seat.velocity.x > 0.5) {
        // Boost forward
        Matter.Body.applyForce(this.seat, this.seat.position, { x: 0.15, y: 0 });
        this._playWindSound();
      } else if (this.seat.velocity.x < -0.5) {
        // Boost backward (tucking legs)
        Matter.Body.applyForce(this.seat, this.seat.position, { x: -0.15, y: 0 });
        this._playWindSound();
      }
    };

    const handleKey = (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        handlePump();
      }
    };

    canvas.addEventListener('mousedown', handlePump);
    canvas.addEventListener('touchstart', handlePump);
    document.addEventListener('keydown', handleKey);
    this._handlers = { pump: handlePump, key: handleKey };

    Matter.Events.on(this.engine, 'beforeUpdate', this._update.bind(this));
    Matter.Events.on(this.render, 'afterRender', this._draw.bind(this));

    document.getElementById('score-display').textContent = '최고 높이: 0%';

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
  },

  _update() {
    if (this.state !== 'playing') return;

    // Calculate angle of swing
    const dx = this.seat.position.x - this.pivotX;
    const dy = this.seat.position.y - this.pivotY;
    const angle = Math.abs(Math.atan2(dx, dy)); // 0 is straight down, PI/2 is horizontal
    
    const anglePercent = Math.min(100, Math.floor((angle / (Math.PI / 2.2)) * 100));
    
    if (anglePercent > this.maxAngle) {
      this.maxAngle = anglePercent;
      document.getElementById('score-display').textContent = `최고 높이: ${this.maxAngle}%`;
    }

    if (this.maxAngle >= 100) {
      this._winGame();
    }
  },

  _draw() {
    const ctx = this.render.context;
    
    // Draw player on the seat
    ctx.save();
    ctx.translate(this.seat.position.x, this.seat.position.y);
    ctx.rotate(this.seat.angle);
    
    ctx.fillStyle = '#ff9800'; // body
    ctx.fillRect(-15, -40, 30, 40);
    ctx.fillStyle = '#ffcc80'; // head
    ctx.beginPath(); ctx.arc(0, -50, 15, 0, Math.PI*2); ctx.fill();
    
    ctx.restore();
  },

  _winGame() {
    this.state = 'won';
    document.getElementById('score-display').textContent = '승리! 한 바퀴 돌았습니다!!';
    document.getElementById('score-display').style.color = '#4caf50';
  },

  _playWindSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(100, window.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(300, window.audioCtx.currentTime + 0.3);
    gain.gain.setValueAtTime(0.0, window.audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0.3, window.audioCtx.currentTime + 0.1);
    gain.gain.linearRampToValueAtTime(0.0, window.audioCtx.currentTime + 0.3);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.3);
  },

  reset() {
    this.cleanup();
    document.getElementById('score-display').style.color = '#fff';
    const canvas = document.getElementById('game-canvas');
    if (!canvas._wrapEl) canvas._wrapEl = document.querySelector('.modal-canvas-wrap');
    this.init(canvas);
  },

  cleanup() {
    const canvas = document.getElementById('game-canvas');
    if (canvas && this._handlers) {
      canvas.removeEventListener('mousedown', this._handlers.pump);
      canvas.removeEventListener('touchstart', this._handlers.pump);
      document.removeEventListener('keydown', this._handlers.key);
    }
    if (this.engine) {
      Matter.Events.off(this.engine);
      Matter.Events.off(this.render);
      Matter.Render.stop(this.render);
      Matter.Runner.stop(this.runner);
      Matter.World.clear(this.engine.world);
      Matter.Engine.clear(this.engine);
      if (this.render.canvas) {
        const ctx = this.render.canvas.getContext('2d');
        ctx.clearRect(0, 0, this.render.canvas.width, this.render.canvas.height);
      }
      this.engine = null; this.render = null; this.runner = null;
    }
  }
};
