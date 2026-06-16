/* ── games/jump.js ─────────────────────────────
   줄넘기 (Jump Rope)
   - 화면을 클릭(또는 터치)하여 타이밍에 맞춰 점프
   - 줄이 앞으로 넘어올 때 맞으면 게임 오버
   - 넘은 횟수를 카운트
   ─────────────────────────────────────────────────── */

window.JumpGame = {
  config: {
    title: "줄넘기",
    instruction: "화면을 클릭해 줄이 발밑으로 올 때 점프하세요! 줄이 뒤로 갈 때는 맞아도 괜찮습니다."
  },
  engine: null,
  render: null,
  runner: null,
  state: 'playing', // 'playing', 'lost'
  player: null,
  ropeAngle: -Math.PI / 2, // starts at top
  ropeSpeed: 0.05,
  score: 0,
  passedBottom: false,

  init(canvas) {
    this.state = 'playing';
    this.score = 0;
    this.ropeAngle = -Math.PI / 2;
    this.ropeSpeed = 0.05;
    this.passedBottom = false;

    const width = canvas._wrapEl.clientWidth;
    const height = canvas._wrapEl.clientHeight;
    canvas.width = width;
    canvas.height = height;
    this.cx = width / 2;
    this.cy = height / 2;

    this.engine = Matter.Engine.create();
    this.engine.world.gravity.y = 1.5; // 강한 중력으로 빠른 점프/착지

    this.render = Matter.Render.create({
      canvas: canvas,
      engine: this.engine,
      options: {
        width, height,
        wireframes: false,
        background: '#87ceeb', // 하늘 배경
        pixelRatio: window.devicePixelRatio || 1
      }
    });

    // Ground
    const groundY = this.cy + 150;
    const ground = Matter.Bodies.rectangle(this.cx, groundY + 25, width + 100, 50, {
      isStatic: true,
      render: { fillStyle: '#d4b87a' }
    });

    // Player
    this.player = Matter.Bodies.rectangle(this.cx, groundY - 40, 40, 80, {
      friction: 0,
      frictionAir: 0,
      render: { fillStyle: '#e53935', strokeStyle: '#b71c1c', lineWidth: 2 }
    });
    // Keep player upright
    Matter.Body.setInertia(this.player, Infinity);

    Matter.World.add(this.engine.world, [ground, this.player]);

    // Jump event
    const handleJump = () => {
      if (this.state !== 'playing') return;
      // Only jump if resting on ground
      if (Math.abs(this.player.velocity.y) < 0.1 && this.player.position.y > groundY - 45) {
        Matter.Body.setVelocity(this.player, { x: 0, y: -16 });
        this._playJumpSound();
      }
    };
    
    // Bind click
    canvas.addEventListener('mousedown', handleJump);
    // Support spacebar
    const keyHandler = (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
        handleJump();
      }
    };
    document.addEventListener('keydown', keyHandler);
    this._keyHandler = keyHandler;
    this._clickHandler = handleJump;

    Matter.Events.on(this.engine, 'beforeUpdate', this._update.bind(this));
    Matter.Events.on(this.render, 'afterRender', this._draw.bind(this));

    document.getElementById('score-display').textContent = `넘은 횟수: 0`;

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
  },

  _update() {
    if (this.state !== 'playing') return;

    // Update Rope Angle
    this.ropeAngle += this.ropeSpeed;
    
    // Normalize angle
    if (this.ropeAngle > Math.PI * 2) {
      this.ropeAngle -= Math.PI * 2;
      this.passedBottom = false;
    }

    // 3D Rope Logic
    // angle 0 = front-mid, PI/2 = bottom, PI = back-mid, 3*PI/2 = top
    const z = Math.cos(this.ropeAngle); // >0 means front (dangerous)
    const ropeY = this.cy + Math.sin(this.ropeAngle) * 150;

    // Check hit
    if (z > 0) {
      const playerTop = this.player.position.y - 40;
      const playerBottom = this.player.position.y + 40;
      
      if (ropeY > playerTop && ropeY < playerBottom) {
        this._failGame();
      }
    }

    // Score point when rope passes bottom successfully
    if (!this.passedBottom && this.ropeAngle > Math.PI / 2) {
      this.passedBottom = true;
      this.score++;
      this.ropeSpeed += 0.001; // 점점 빨라짐
      document.getElementById('score-display').textContent = `넘은 횟수: ${this.score}`;
      this._playScoreSound();
    }
  },

  _draw() {
    const ctx = this.render.context;
    
    // Draw clouds / bg elements
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.arc(this.cx - 150, this.cy - 100, 30, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(this.cx - 120, this.cy - 90, 40, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(this.cx + 200, this.cy - 120, 35, 0, Math.PI*2); ctx.fill();

    // Draw Player Face/Details
    ctx.save();
    ctx.translate(this.player.position.x, this.player.position.y);
    // Head
    ctx.fillStyle = '#ffcc80';
    ctx.beginPath(); ctx.arc(0, -55, 20, 0, Math.PI*2); ctx.fill();
    // Eyes
    ctx.fillStyle = '#333';
    ctx.beginPath(); ctx.arc(-7, -58, 3, 0, Math.PI*2); ctx.fill();
    ctx.beginPath(); ctx.arc(7, -58, 3, 0, Math.PI*2); ctx.fill();
    // Mouth (O shape if jumping)
    if (Math.abs(this.player.velocity.y) > 1) {
      ctx.beginPath(); ctx.arc(0, -50, 4, 0, Math.PI*2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(0, -48, 5, 0, Math.PI); ctx.stroke();
    }
    ctx.restore();

    // Draw Rope (3D effect)
    const z = Math.cos(this.ropeAngle);
    const ropeY = this.cy + Math.sin(this.ropeAngle) * 150;
    
    ctx.save();
    ctx.beginPath();
    
    const handY = this.cy + 20;
    ctx.moveTo(this.cx - 180, handY); // Left hand pos
    
    // Quadratic curve simulates the arc.
    // To make the curve's apex exactly hit ropeY at the center:
    // Apex_Y = 0.25 * handY + 0.5 * cpY + 0.25 * handY = 0.5 * handY + 0.5 * cpY
    // Therefore, cpY = 2 * ropeY - handY
    const cpY = 2 * ropeY - handY;
    
    ctx.quadraticCurveTo(this.cx, cpY, this.cx + 180, handY);
    
    // Adjust line style based on depth (z)
    ctx.lineWidth = z > 0 ? 6 : 2; // Thicker when in front
    ctx.strokeStyle = z > 0 ? '#ff9800' : 'rgba(255, 152, 0, 0.4)';
    
    // If lost, make rope red
    if (this.state === 'lost') {
      ctx.strokeStyle = '#e53935';
      ctx.lineWidth = 8;
    }
    
    ctx.stroke();
    
    // Draw friends holding the rope
    ctx.fillStyle = '#4caf50';
    ctx.fillRect(this.cx - 200, this.cy - 20, 20, 80); // Left friend
    ctx.fillStyle = '#1e88e5';
    ctx.fillRect(this.cx + 180, this.cy - 20, 20, 80); // Right friend
    
    ctx.restore();
  },

  _failGame() {
    this.state = 'lost';
    document.getElementById('score-display').textContent = `줄에 걸렸습니다! 총 횟수: ${this.score}회`;
    document.getElementById('score-display').style.color = '#e53935';
    this._playFailSound();
  },

  _playJumpSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(300, window.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(600, window.audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.3, window.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, window.audioCtx.currentTime + 0.1);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.1);
  },

  _playScoreSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(800, window.audioCtx.currentTime);
    osc.frequency.setValueAtTime(1200, window.audioCtx.currentTime + 0.05);
    gain.gain.setValueAtTime(0.1, window.audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0, window.audioCtx.currentTime + 0.1);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.1);
  },

  _playFailSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(150, window.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(50, window.audioCtx.currentTime + 0.4);
    gain.gain.setValueAtTime(0.4, window.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, window.audioCtx.currentTime + 0.4);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.4);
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
    if (canvas && this._clickHandler) canvas.removeEventListener('mousedown', this._clickHandler);
    if (this._keyHandler) document.removeEventListener('keydown', this._keyHandler);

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
      
      this.engine = null;
      this.render = null;
      this.runner = null;
    }
  }
};
