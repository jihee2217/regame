/* ── games/biseok.js ─────────────────────────────
   비석치기 (Hitting the Tombstone)
   - 내 돌(왼쪽)을 마우스로 잡고 당겼다가 놓거나,
   - 직접 집어던져서 서 있는 비석(오른쪽)을 쓰러뜨리는 게임
   ─────────────────────────────────────────────────── */

window.BiseokGame = {
  config: {
    title: "비석치기",
    instruction: "왼쪽에 있는 내 망돌을 마우스로 드래그해서 던져보세요! 오른쪽에 서 있는 비석을 맞춰 쓰러뜨리면 승리합니다."
  },
  engine: null, render: null, runner: null,
  state: 'playing', // 'playing', 'won', 'lost'
  playerStone: null,
  targetStone: null,
  mouseConstraint: null,
  stoneThrown: false,

  init(canvas) {
    this.state = 'playing';
    this.stoneThrown = false;

    const width = canvas._wrapEl.clientWidth;
    const height = canvas._wrapEl.clientHeight;
    canvas.width = width; canvas.height = height;
    this.cx = width / 2; this.cy = height / 2;

    this.engine = Matter.Engine.create();
    this.engine.world.gravity.y = 1.5;

    this.render = Matter.Render.create({
      canvas: canvas, engine: this.engine,
      options: { width, height, wireframes: false, background: '#d7ccc8', pixelRatio: window.devicePixelRatio || 1 }
    });

    const groundY = this.cy + 150;
    
    // Ground
    const ground = Matter.Bodies.rectangle(this.cx, groundY + 25, width + 100, 50, {
      isStatic: true, friction: 0.2, // lowered friction
      render: { fillStyle: '#8d6e63' }
    });

    // Target Stone (standing)
    this.targetStone = Matter.Bodies.rectangle(this.cx + 200, groundY - 50, 40, 100, {
      friction: 0.2, restitution: 0.3, density: 0.05,
      render: { fillStyle: '#9e9e9e', strokeStyle: '#616161', lineWidth: 2 }
    });

    // Player Stone (flat)
    this.playerStone = Matter.Bodies.rectangle(this.cx - 250, groundY - 15, 60, 30, {
      friction: 0.2, restitution: 0.4, density: 0.05,
      render: { fillStyle: '#cfd8dc', strokeStyle: '#78909c', lineWidth: 2 }
    });

    Matter.World.add(this.engine.world, [ground, this.targetStone, this.playerStone]);

    // Drag to throw
    const mouse = Matter.Mouse.create(this.render.canvas);
    this.mouseConstraint = Matter.MouseConstraint.create(this.engine, {
      mouse: mouse,
      constraint: { stiffness: 0.2, render: { visible: false } }
    });
    Matter.World.add(this.engine.world, this.mouseConstraint);
    this.render.mouse = mouse;

    Matter.Events.on(this.mouseConstraint, 'enddrag', (event) => {
      if (event.body === this.playerStone) {
        this.stoneThrown = true;
      }
    });

    Matter.Events.on(this.engine, 'beforeUpdate', this._update.bind(this));
    Matter.Events.on(this.engine, 'collisionStart', this._handleCollision.bind(this));

    document.getElementById('score-display').textContent = '상태: 내 망돌을 드래그해서 던지세요!';

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
  },

  _handleCollision(event) {
    if (this.state !== 'playing') return;
    const pairs = event.pairs;
    for (let i = 0; i < pairs.length; i++) {
      const { bodyA, bodyB } = pairs[i];
      if ((bodyA === this.playerStone && bodyB === this.targetStone) ||
          (bodyB === this.playerStone && bodyA === this.targetStone)) {
         this._playHitSound();
      }
    }
  },

  _update() {
    if (this.state !== 'playing') return;

    // Check Win Condition: Target stone fell over
    if (Math.abs(this.targetStone.angle) > Math.PI / 4) {
      this._winGame();
      return;
    }

    // Check Lose Condition: Player stone stopped moving after throw
    if (this.stoneThrown && !this.mouseConstraint.body) {
      const speed = Matter.Vector.magnitude(this.playerStone.velocity);
      const angularSpeed = Math.abs(this.playerStone.angularVelocity);
      
      // If stone is resting on ground
      if (speed < 0.1 && angularSpeed < 0.05 && this.playerStone.position.y > this.cy + 100) {
        // Give it a tiny delay to see if target falls
        setTimeout(() => {
          if (this.state === 'playing' && Math.abs(this.targetStone.angle) <= Math.PI / 4) {
            this._failGame();
          }
        }, 1000);
        this.stoneThrown = false; // Prevent multiple timeouts
      }
    }
  },

  _winGame() {
    this.state = 'won';
    document.getElementById('score-display').textContent = '비석을 쓰러뜨렸습니다! 승리!';
    document.getElementById('score-display').style.color = '#4caf50';
    this._playWinSound();
  },

  _failGame() {
    this.state = 'lost';
    document.getElementById('score-display').textContent = '실패... 다시 하기를 눌러 재도전하세요.';
    document.getElementById('score-display').style.color = '#e53935';
  },

  _playHitSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(200, window.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(50, window.audioCtx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.5, window.audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, window.audioCtx.currentTime + 0.1);
    osc.connect(gain); gain.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.1);
  },

  _playWinSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    const gain = window.audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(400, window.audioCtx.currentTime);
    osc.frequency.setValueAtTime(600, window.audioCtx.currentTime + 0.1);
    osc.frequency.setValueAtTime(800, window.audioCtx.currentTime + 0.2);
    gain.gain.setValueAtTime(0.2, window.audioCtx.currentTime);
    gain.gain.linearRampToValueAtTime(0, window.audioCtx.currentTime + 0.4);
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
      
      this.engine = null; this.render = null; this.runner = null; this.mouseConstraint = null;
    }
  }
};
