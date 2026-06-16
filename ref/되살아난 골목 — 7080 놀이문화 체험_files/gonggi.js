/* ── 공기놀이 (GonggiGame) ───────────────
   Physics-based mini-game using Matter.js.
   Toss one stone, pick another from the floor,
   and catch the falling stone before it hits the ground.
   ─────────────────────────────────────────── */
const GonggiGame = {
  engine: null, render: null, runner: null,
  stones: [], ground: null,
  gameState: 'waiting_toss', // waiting_toss, waiting_pick, waiting_catch, gameover, win
  tossedStone: null, pickedStoneThisTurn: null,
  collectedCount: 0,
  lastResultMsg: null, lastResultColor: null,
  _handlers: {}, _afterFn: null, _tickFn: null,

  colors: ['#ff4081', '#00e676', '#ffea00', '#00e5ff', '#ff9100'],

  config: {
    title: '공기놀이',
    instruction: '공기알을 클릭해 위로 던지고, 공중에 있는 동안 바닥의 다른 공기알을 줍고, 떨어지는 공기알을 다시 클릭해 잡으세요!',
  },

  init(canvas) {
    const { Engine, Render, Runner } = Matter;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.W = W; this.H = H;

    // Normal gravity
    this.engine = Engine.create({ gravity: { x: 0, y: 0.8 } });
    this.render = Render.create({
      canvas, engine: this.engine,
      options: { width: W, height: H, wireframes: false, background: '#e0d6c8' }
    });
    this.runner = Runner.create();
    Matter.Runner.run(this.runner, this.engine);
    Matter.Render.run(this.render);

    this.reset();
    this._bindEvents(canvas);
    this._registerHooks();
  },

  _buildWorld() {
    const { Bodies, Composite } = Matter;
    Composite.clear(this.engine.world, false);
    const W = this.W, H = this.H;

    // Floor and walls
    this.ground = Bodies.rectangle(W / 2, H + 20, W * 2, 80, {
      isStatic: true, label: 'ground',
      friction: 0.8, restitution: 0.2, render: { visible: false }
    });
    const leftWall = Bodies.rectangle(-20, H / 2, 40, H * 2, { isStatic: true, render: { visible: false } });
    const rightWall = Bodies.rectangle(W + 20, H / 2, 40, H * 2, { isStatic: true, render: { visible: false } });
    
    Composite.add(this.engine.world, [this.ground, leftWall, rightWall]);

    // Spawn 5 stones near the center
    this.stones = [];
    for (let i = 0; i < 5; i++) {
      const offsetX = (Math.random() - 0.5) * W * 0.4;
      const x = W / 2 + offsetX;
      const y = H - 80 - Math.random() * 50;
      
      const stone = Bodies.polygon(x, y, 6, 22, {
        restitution: 0.4, friction: 0.3, density: 0.05,
        label: 'stone',
        color: this.colors[i],
        render: { visible: false } // Custom render
      });
      // Initial random rotation and slight pop
      Matter.Body.setAngle(stone, Math.random() * Math.PI);
      Matter.Body.setVelocity(stone, { x: (Math.random() - 0.5) * 5, y: -5 });
      this.stones.push(stone);
    }
    Composite.add(this.engine.world, this.stones);
  },

  _bindEvents(canvas) {
    const scale = () => {
      const r = canvas.getBoundingClientRect();
      return { sx: canvas.width / r.width, sy: canvas.height / r.height, r };
    };

    this._handlers.down = (e) => {
      const { sx, sy, r } = scale();
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;

      if (this.gameState === 'gameover' || this.gameState === 'win') {
        this.reset();
        return;
      }

      // Find clicked stone (custom hit detection)
      let clickedStone = null;
      for (const stone of this.stones) {
        if (!stone.inHand && Matter.Bounds.contains(stone.bounds, { x: mx, y: my })) {
          if (Matter.Vertices.contains(stone.vertices, { x: mx, y: my })) {
            clickedStone = stone;
            break;
          }
        }
      }

      if (clickedStone) {
        this._handleStoneClick(clickedStone);
      }
    };

    canvas.addEventListener('mousedown', this._handlers.down);
  },

  _handleStoneClick(stone) {
    if (this.gameState === 'waiting_toss') {
      // Toss the stone
      this.tossedStone = stone;
      this.gameState = 'waiting_pick';
      this.lastResultMsg = '바닥의 다른 공기를 줍고(클릭), 던진 공기를 다시 잡으세요!';
      this.lastResultColor = '#1565c0';
      
      // Apply strong upward velocity
      Matter.Body.setVelocity(stone, { x: 0, y: -25 });
      Matter.Body.setAngularVelocity(stone, (Math.random() - 0.5) * 0.5);
    } 
    else if (this.gameState === 'waiting_pick') {
      if (stone !== this.tossedStone) {
        // Pick up the stone
        stone.inHand = true; // Mark as picked
        Matter.Composite.remove(this.engine.world, stone); // Remove from physics
        this.pickedStoneThisTurn = stone;
        this.gameState = 'waiting_catch';
        this.lastResultMsg = '떨어지는 공기를 잡으세요(클릭)!';
        this.lastResultColor = '#f57c00';
      }
    }
    else if (this.gameState === 'waiting_catch') {
      if (stone === this.tossedStone) {
        // Catch successful!
        this.collectedCount++;
        this.tossedStone = null;
        this.pickedStoneThisTurn = null;
        
        if (this.collectedCount === 4) {
          this.gameState = 'win';
          this.lastResultMsg = '🎉 성공! 모든 공기를 주웠습니다!';
          this.lastResultColor = '#66bb6a';
          // Make the last stone "inHand" too
          stone.inHand = true;
          Matter.Composite.remove(this.engine.world, stone);
        } else {
          this.gameState = 'waiting_toss';
          this.lastResultMsg = '⭐ 통과! 다음 공기를 던지세요.';
          this.lastResultColor = '#66bb6a';
        }
      }
    }
  },

  _registerHooks() {
    // Tick function to check if tossed stone falls to the ground
    this._tickFn = () => {
      if (this.tossedStone && (this.gameState === 'waiting_pick' || this.gameState === 'waiting_catch')) {
        // If the stone is falling and hits the bottom
        if (this.tossedStone.velocity.y > 0 && this.tossedStone.position.y > this.H - 50) {
          this.gameState = 'gameover';
          this.lastResultMsg = '❌ 바닥에 떨어졌습니다... (클릭하여 다시 시작)';
          this.lastResultColor = '#e53935';
          this.tossedStone = null;
          this.pickedStoneThisTurn = null;
        }
      }
    };
    Matter.Events.on(this.engine, 'beforeUpdate', this._tickFn);

    this._afterFn = () => {
      const ctx = this.render.context;

      // Draw background floor texture
      ctx.save();
      ctx.fillStyle = '#bfae99';
      ctx.fillRect(0, this.H - 40, this.W, 40);
      ctx.strokeStyle = '#a69684';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, this.H - 40);
      ctx.lineTo(this.W, this.H - 40);
      ctx.stroke();
      ctx.restore();

      // Draw stones
      this.stones.forEach((stone) => {
        if (!stone.inHand) {
          ctx.save();
          ctx.translate(stone.position.x, stone.position.y);
          ctx.rotate(stone.angle);
          
          ctx.fillStyle = stone.color;
          ctx.beginPath();
          // Draw a stylized gear/star shape for plastic gonggi
          for (let i = 0; i < 6; i++) {
            const angle = (i * Math.PI) / 3;
            const r1 = 20;
            const r2 = 14;
            ctx.lineTo(Math.cos(angle) * r1, Math.sin(angle) * r1);
            ctx.lineTo(Math.cos(angle + Math.PI/6) * r2, Math.sin(angle + Math.PI/6) * r2);
          }
          ctx.closePath();
          ctx.fill();
          
          // Center detail
          ctx.fillStyle = 'rgba(255,255,255,0.4)';
          ctx.beginPath();
          ctx.arc(0, 0, 6, 0, Math.PI * 2);
          ctx.fill();

          // Highlight if it's the tossed stone
          if (stone === this.tossedStone) {
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 3;
            ctx.stroke();
          }
          ctx.restore();
        }
      });

      // HUD: Collected Stones
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.beginPath();
      ctx.roundRect(20, 20, 180, 60, 8);
      ctx.fill();
      
      ctx.fillStyle = 'white';
      ctx.font = 'bold 18px Pretendard, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`가진 공기: ${this.collectedCount}개`, 40, 55);
      ctx.restore();

      // Message Overlay
      if (this.lastResultMsg) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        const tw = ctx.measureText(this.lastResultMsg).width + 60;
        ctx.beginPath();
        ctx.roundRect(this.W/2 - tw/2, 40, tw, 50, 8);
        ctx.fill();

        ctx.fillStyle = this.lastResultColor || '#333';
        ctx.font = 'bold 20px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.lastResultMsg, this.W/2, 65);
        ctx.restore();
      }
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  reset() {
    this.gameState = 'waiting_toss';
    this.collectedCount = 0;
    this.tossedStone = null;
    this.pickedStoneThisTurn = null;
    this.lastResultMsg = '바닥의 공기를 하나 클릭해 높이 던지세요!';
    this.lastResultColor = '#333';
    this._buildWorld();
  },

  cleanup() {
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      canvas.removeEventListener('mousedown', this._handlers.down);
    }
    if (this._tickFn && this.engine) Matter.Events.off(this.engine, 'beforeUpdate', this._tickFn);
    if (this._afterFn && this.render) Matter.Events.off(this.render, 'afterRender', this._afterFn);
    if (this.runner) Matter.Runner.stop(this.runner);
    if (this.render) Matter.Render.stop(this.render);
    if (this.engine) Matter.Engine.clear(this.engine);
    this.engine = null; this.render = null; this.runner = null;
  }
};
