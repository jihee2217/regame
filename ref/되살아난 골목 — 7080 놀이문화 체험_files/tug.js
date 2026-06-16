/* ── games/tug.js ─────────────────────────────
   줄다리기 (Tug of War)
   - 화면을 최대한 빨리 클릭(연타)하여 줄을 당기는 힘겨루기
   - 깃발이 왼쪽 선을 넘으면 승리, 오른쪽 선을 넘으면 패배
   ─────────────────────────────────────────────────── */

window.TugGame = {
  config: {
    title: "줄다리기",
    instruction: "화면을 최대한 빨리, 많이 클릭해서 줄을 당기세요! 깃발이 왼쪽으로 넘어오면 승리합니다."
  },
  engine: null, render: null, runner: null,
  state: 'playing', // 'playing', 'won', 'lost'
  rope: null,
  markerX: 0, // 0 is center, -100 is win, +100 is lose
  enemyPullForce: 0.1, // 매우 약함
  playerPullForce: 15.0, // 한 번 클릭에 크게 당김

  init(canvas) {
    this.state = 'playing';
    this.markerX = 0;

    const width = canvas._wrapEl.clientWidth;
    const height = canvas._wrapEl.clientHeight;
    canvas.width = width; canvas.height = height;
    this.cx = width / 2; this.cy = height / 2;

    this.engine = Matter.Engine.create();
    this.engine.world.gravity.y = 0; // Top-down or abstract side view (no gravity)

    this.render = Matter.Render.create({
      canvas: canvas, engine: this.engine,
      options: { width, height, wireframes: false, background: '#e0f7fa', pixelRatio: window.devicePixelRatio || 1 }
    });

    // Rope is just a visual concept. We move markerX.
    // We don't even need physics for the rope, just math.
    // But let's use a physics body for visual bounce
    this.rope = Matter.Bodies.rectangle(this.cx, this.cy, 400, 10, {
      frictionAir: 0.1,
      render: { fillStyle: '#8d6e63' }
    });
    
    // Constrain rope to only move horizontally
    const constraint = Matter.Constraint.create({
      bodyA: this.rope,
      pointB: { x: this.cx, y: this.cy },
      stiffness: 0.05, // spring back to center
      render: { visible: false }
    });

    Matter.World.add(this.engine.world, [this.rope, constraint]);

    const handlePull = () => {
      if (this.state !== 'playing') return;
      this.markerX -= this.playerPullForce;
      Matter.Body.applyForce(this.rope, this.rope.position, { x: -0.05, y: 0 });
    };

    const handleKey = (e) => {
      // 아무 키나 눌러도 당겨지도록 (주로 Space)
      if (this.state === 'playing') {
        e.preventDefault();
        handlePull();
      }
    };

    canvas.addEventListener('mousedown', handlePull);
    canvas.addEventListener('touchstart', handlePull);
    document.addEventListener('keydown', handleKey);
    
    this._handlers = { pull: handlePull, key: handleKey };

    Matter.Events.on(this.engine, 'beforeUpdate', this._update.bind(this));
    Matter.Events.on(this.render, 'afterRender', this._draw.bind(this));

    document.getElementById('score-display').textContent = '상태: 줄을 당기세요!';

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
  },

  _update() {
    if (this.state !== 'playing') return;

    // Enemy continuously pulls right
    this.markerX += this.enemyPullForce;
    
    // Random variation (neutral average)
    this.markerX += (Math.random() - 0.5) * 1.0;

    // Win / Lose condition
    if (this.markerX < -150) {
      this._winGame();
    } else if (this.markerX > 150) {
      this._failGame();
    }
  },

  _draw() {
    const ctx = this.render.context;
    
    // Draw Center Line
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 10]);
    ctx.beginPath();
    ctx.moveTo(this.cx, this.cy - 100);
    ctx.lineTo(this.cx, this.cy + 100);
    ctx.stroke();
    ctx.setLineDash([]);
    
    // Draw Win/Lose Lines
    ctx.strokeStyle = '#4caf50'; // Win line (left)
    ctx.beginPath(); ctx.moveTo(this.cx - 150, this.cy - 50); ctx.lineTo(this.cx - 150, this.cy + 50); ctx.stroke();
    
    ctx.strokeStyle = '#e53935'; // Lose line (right)
    ctx.beginPath(); ctx.moveTo(this.cx + 150, this.cy - 50); ctx.lineTo(this.cx + 150, this.cy + 50); ctx.stroke();

    // Draw Rope (physics body position gives it some bounce)
    const rx = this.rope.position.x;
    const ry = this.rope.position.y;
    
    ctx.fillStyle = '#8d6e63';
    ctx.fillRect(rx - 250, ry - 5, 500, 10);
    
    // Draw Marker (Flag)
    // Marker position is relative to center + markerX, plus the physics bounce
    const flagX = rx + this.markerX;
    
    ctx.fillStyle = '#ffeb3b';
    ctx.beginPath();
    ctx.moveTo(flagX, ry);
    ctx.lineTo(flagX + 20, ry + 20);
    ctx.lineTo(flagX - 20, ry + 20);
    ctx.fill();
    ctx.stroke();

    // Draw Teams (Simple blocks)
    ctx.fillStyle = '#1e88e5'; // Player team
    ctx.fillRect(rx - 250, ry - 30, 40, 60);
    ctx.fillStyle = '#e53935'; // Enemy team
    ctx.fillRect(rx + 210, ry - 30, 40, 60);
  },

  _winGame() {
    this.state = 'won';
    document.getElementById('score-display').textContent = '승리! 우리 편이 이겼습니다!';
    document.getElementById('score-display').style.color = '#4caf50';
  },

  _failGame() {
    this.state = 'lost';
    document.getElementById('score-display').textContent = '패배... 상대편으로 끌려갔습니다.';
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
      canvas.removeEventListener('mousedown', this._handlers.pull);
      canvas.removeEventListener('touchstart', this._handlers.pull);
      if (this._handlers.key) {
        document.removeEventListener('keydown', this._handlers.key);
      }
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
