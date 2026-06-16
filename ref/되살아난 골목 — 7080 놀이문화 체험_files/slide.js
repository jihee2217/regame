/* ── games/slide.js ─────────────────────────────
   미끄럼틀 (Slide)
   - 캐릭터가 미끄럼틀을 타고 계속 내려갑니다.
   - 화면을 클릭해 점프하여 장애물(뜨거운 부분)을 피하세요.
   ─────────────────────────────────────────────────── */

window.SlideGame = {
  config: {
    title: "미끄럼틀",
    instruction: "화면을 클릭(또는 스페이스바)하여 점프! 뜨거운 장애물을 피하며 최대한 멀리 내려가세요."
  },
  engine: null, render: null, runner: null,
  state: 'playing', // 'playing', 'lost'
  player: null,
  obstacles: [],
  score: 0,
  distance: 0,
  cx: 0, cy: 0, width: 0, height: 0,

  init(canvas) {
    this.state = 'playing';
    this.score = 0;
    this.distance = 0;
    this.obstacles = [];

    this.width = canvas._wrapEl.clientWidth;
    this.height = canvas._wrapEl.clientHeight;
    canvas.width = this.width; canvas.height = this.height;
    this.cx = this.width / 2; this.cy = this.height / 2;

    this.engine = Matter.Engine.create();
    this.engine.world.gravity.y = 1.5;

    this.render = Matter.Render.create({
      canvas: canvas, engine: this.engine,
      options: { width: this.width, height: this.height, wireframes: false, background: '#fff3e0', pixelRatio: window.devicePixelRatio || 1 }
    });

    // The Slide (flat, but we'll simulate sliding by moving objects left)
    const slide = Matter.Bodies.rectangle(this.cx, this.height - 50, this.width * 2, 100, {
      isStatic: true, friction: 0,
      render: { fillStyle: '#ffb74d' }
    });

    // Player
    this.player = Matter.Bodies.rectangle(100, this.height - 150, 40, 40, {
      friction: 0, restitution: 0,
      render: { fillStyle: '#2196f3' }
    });
    Matter.Body.setInertia(this.player, Infinity);

    Matter.World.add(this.engine.world, [slide, this.player]);

    // Jump
    const handleJump = () => {
      if (this.state !== 'playing') return;
      if (Math.abs(this.player.velocity.y) < 0.1 && this.player.position.y > this.height - 110) {
        Matter.Body.setVelocity(this.player, { x: 0, y: -15 });
      }
    };
    
    const handleKey = (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        handleJump();
      }
    };

    canvas.addEventListener('mousedown', handleJump);
    canvas.addEventListener('touchstart', handleJump);
    document.addEventListener('keydown', handleKey);
    this._handlers = { jump: handleJump, key: handleKey };

    Matter.Events.on(this.engine, 'beforeUpdate', this._update.bind(this));
    Matter.Events.on(this.engine, 'collisionStart', this._handleCollision.bind(this));
    Matter.Events.on(this.render, 'afterRender', this._draw.bind(this));

    document.getElementById('score-display').textContent = '거리: 0m';

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
  },

  _update() {
    if (this.state !== 'playing') return;

    // Simulate sliding: increase distance
    this.distance += 0.1;
    document.getElementById('score-display').textContent = `거리: ${Math.floor(this.distance)}m`;

    // Speed increases over time
    const speed = 5 + this.distance * 0.05;

    // Spawn obstacles randomly
    if (Math.random() < 0.01 + (this.distance * 0.0001)) {
      if (this.obstacles.length === 0 || this.width - this.obstacles[this.obstacles.length-1].position.x > 300) {
        const obs = Matter.Bodies.rectangle(this.width + 50, this.height - 110, 40, 20, {
          isStatic: true, isSensor: true, // we handle collision manually or via events
          render: { fillStyle: '#e53935' }
        });
        this.obstacles.push(obs);
        Matter.World.add(this.engine.world, obs);
      }
    }

    // Move obstacles
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      let obs = this.obstacles[i];
      Matter.Body.setPosition(obs, { x: obs.position.x - speed, y: obs.position.y });
      
      // Manual collision check
      if (Matter.Collision.collides(this.player, obs)) {
        this._failGame();
      }

      if (obs.position.x < -50) {
        Matter.World.remove(this.engine.world, obs);
        this.obstacles.splice(i, 1);
      }
    }
  },

  _handleCollision(event) {
    // handled in update
  },

  _draw() {
    const ctx = this.render.context;
    // Speed lines to simulate going down a slope
    ctx.strokeStyle = '#ffe0b2';
    ctx.lineWidth = 2;
    for (let i = 0; i < 5; i++) {
      let x = (Date.now() / 2 + i * 100) % this.width;
      ctx.beginPath();
      ctx.moveTo(x, 50 + i * 30);
      ctx.lineTo(x + 50, 50 + i * 30 + 10);
      ctx.stroke();
    }
  },

  _failGame() {
    this.state = 'lost';
    document.getElementById('score-display').textContent = `앗 뜨거! 화상을 입었습니다. 기록: ${Math.floor(this.distance)}m`;
    document.getElementById('score-display').style.color = '#e53935';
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
      canvas.removeEventListener('mousedown', this._handlers.jump);
      canvas.removeEventListener('touchstart', this._handlers.jump);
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
