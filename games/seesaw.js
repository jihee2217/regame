/* ── games/seesaw.js ─────────────────────────────
   시소 (Seesaw)
   - 시소의 오른쪽에 무거운 추를 떨어뜨려, 왼쪽에 있는 캐릭터를 하늘로 날려 올리는 물리 게임
   ─────────────────────────────────────────────────── */

window.SeesawGame = {
  config: {
    title: "시소",
    instruction: "화면 오른쪽 위를 클릭해 무거운 추를 떨어뜨리세요! 시소의 반동으로 왼쪽에 있는 캐릭터를 하늘 높이 날려 보내면 성공입니다."
  },
  engine: null, render: null, runner: null,
  state: 'playing', // 'playing', 'won'
  player: null,
  maxHeight: 0,
  cx: 0, cy: 0,

  init(canvas) {
    this.state = 'playing';
    this.maxHeight = 0;

    const width = canvas._wrapEl.clientWidth;
    const height = canvas._wrapEl.clientHeight;
    canvas.width = width; canvas.height = height;
    this.cx = width / 2; this.cy = height / 2;

    this.engine = Matter.Engine.create();
    this.engine.world.gravity.y = 1;

    this.render = Matter.Render.create({
      canvas: canvas, engine: this.engine,
      options: { width, height, wireframes: false, background: '#fff9c4', pixelRatio: window.devicePixelRatio || 1 }
    });

    const groundY = height - 50;
    const ground = Matter.Bodies.rectangle(this.cx, groundY + 25, width + 100, 50, {
      isStatic: true, render: { fillStyle: '#8d6e63' }
    });

    // Fulcrum (받침점)
    const fulcrum = Matter.Bodies.polygon(this.cx, groundY - 30, 3, 40, {
      isStatic: true, render: { fillStyle: '#ff5722' }
    });

    // Seesaw Plank
    const plank = Matter.Bodies.rectangle(this.cx, groundY - 60, 300, 15, {
      friction: 0.8, restitution: 0.1, density: 0.05,
      render: { fillStyle: '#795548' }
    });

    // Pin plank to fulcrum
    const constraint = Matter.Constraint.create({
      bodyA: plank, pointB: { x: this.cx, y: groundY - 60 },
      length: 0, stiffness: 1, render: { visible: false }
    });

    // Player (left side)
    this.player = Matter.Bodies.rectangle(this.cx - 130, groundY - 100, 30, 30, {
      friction: 0.8, restitution: 0.2, density: 0.01,
      render: { fillStyle: '#2196f3' }
    });

    Matter.World.add(this.engine.world, [ground, fulcrum, plank, constraint, this.player]);

    // Click to drop weight
    const handleDrop = (e) => {
      if (this.state !== 'playing') return;
      
      let rect = canvas.getBoundingClientRect();
      let clientX = e.clientX || (e.touches && e.touches[0].clientX);
      let x = clientX - rect.left;
      
      // Only drop on the right side
      if (x > this.cx) {
        const weight = Matter.Bodies.rectangle(x, 50, 40, 40, {
          restitution: 0.1, density: 0.1, // very heavy
          render: { fillStyle: '#9e9e9e', strokeStyle: '#616161', lineWidth: 2 }
        });
        Matter.World.add(this.engine.world, weight);
        this._playDropSound();
      }
    };

    canvas.addEventListener('mousedown', handleDrop);
    canvas.addEventListener('touchstart', handleDrop);
    this._handlers = { drop: handleDrop };

    Matter.Events.on(this.engine, 'beforeUpdate', this._update.bind(this));

    document.getElementById('score-display').textContent = '최고 높이: 0m';

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
  },

  _update() {
    if (this.state !== 'playing') return;

    // Track height
    const groundY = this.render.options.height - 50;
    const currentHeight = Math.floor(groundY - this.player.position.y);
    
    if (currentHeight > this.maxHeight) {
      this.maxAngle = currentHeight;
      document.getElementById('score-display').textContent = `최고 높이: ${Math.floor(currentHeight/10)}m`;
      
      if (currentHeight > 400) { // arbitrary win condition
        this._winGame();
      }
    }
  },

  _winGame() {
    this.state = 'won';
    document.getElementById('score-display').textContent = '승리! 우주까지 날아갔습니다!';
    document.getElementById('score-display').style.color = '#4caf50';
    this._playWinSound();
  },

  _playDropSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const osc = window.audioCtx.createOscillator();
    osc.frequency.setValueAtTime(200, window.audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(50, window.audioCtx.currentTime + 0.2);
    osc.connect(window.audioCtx.destination);
    osc.start(); osc.stop(window.audioCtx.currentTime + 0.2);
  },
  
  _playWinSound() {
    // simplified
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
      canvas.removeEventListener('mousedown', this._handlers.drop);
      canvas.removeEventListener('touchstart', this._handlers.drop);
    }
    if (this.engine) {
      Matter.Events.off(this.engine);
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
