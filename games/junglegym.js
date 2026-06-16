/* ── games/junglegym.js ─────────────────────────────
   정글짐 (Jungle Gym)
   - 벌(빨간색)을 피해 꼭대기(초록색)까지 올라가는 미니 게임
   - 방향키 또는 화면의 버튼을 클릭해 이동
   ─────────────────────────────────────────────────── */

window.JunglegymGame = {
  config: {
    title: "정글짐",
    instruction: "방향키(또는 W,A,S,D)를 사용해 상하좌우로 이동하여 벌을 피하고 꼭대기 깃발까지 도달하세요!"
  },
  engine: null, render: null, runner: null, // We won't use Matter.js physics heavily here, just for rendering/loop
  state: 'playing', // 'playing', 'won', 'lost'
  gridW: 9, gridH: 9,
  cellSize: 40,
  playerPos: { x: 4, y: 8 },
  bees: [],
  frameCount: 0,

  init(canvas) {
    this.state = 'playing';
    this.playerPos = { x: Math.floor(this.gridW/2), y: this.gridH - 1 };
    this.frameCount = 0;
    this.bees = [
      { x: 0, y: 1, dir: 1, speed: 20 },
      { x: 8, y: 3, dir: -1, speed: 30 },
      { x: 0, y: 5, dir: 1, speed: 25 },
      { x: 8, y: 6, dir: -1, speed: 40 }
    ];

    const width = canvas._wrapEl.clientWidth;
    const height = canvas._wrapEl.clientHeight;
    canvas.width = width; canvas.height = height;
    this.offsetX = (width - this.gridW * this.cellSize) / 2;
    this.offsetY = (height - this.gridH * this.cellSize) / 2;

    this.engine = Matter.Engine.create();
    this.render = Matter.Render.create({
      canvas: canvas, engine: this.engine,
      options: { width, height, wireframes: false, background: '#e3f2fd', pixelRatio: window.devicePixelRatio || 1 }
    });

    const handleKey = (e) => {
      if (this.state !== 'playing') return;
      let moved = false;
      if (e.key === 'ArrowUp' || e.key === 'w') { this.playerPos.y = Math.max(0, this.playerPos.y - 1); moved = true; }
      if (e.key === 'ArrowDown' || e.key === 's') { this.playerPos.y = Math.min(this.gridH - 1, this.playerPos.y + 1); moved = true; }
      if (e.key === 'ArrowLeft' || e.key === 'a') { this.playerPos.x = Math.max(0, this.playerPos.x - 1); moved = true; }
      if (e.key === 'ArrowRight' || e.key === 'd') { this.playerPos.x = Math.min(this.gridW - 1, this.playerPos.x + 1); moved = true; }
      if (moved) {
        e.preventDefault();
        this._checkWin();
      }
    };
    
    // Add touch controls (tap adjacent cell to move)
    const handleTouch = (e) => {
      if (this.state !== 'playing') return;
      let rect = canvas.getBoundingClientRect();
      let cx = e.clientX || (e.touches && e.touches[0].clientX);
      let cy = e.clientY || (e.touches && e.touches[0].clientY);
      let px = cx - rect.left - this.offsetX;
      let py = cy - rect.top - this.offsetY;
      
      let gridX = Math.floor(px / this.cellSize);
      let gridY = Math.floor(py / this.cellSize);
      
      // If tapped adjacent
      let dx = gridX - this.playerPos.x;
      let dy = gridY - this.playerPos.y;
      if (Math.abs(dx) + Math.abs(dy) === 1) { // Exactly 1 step away
        this.playerPos.x = gridX;
        this.playerPos.y = gridY;
        this._checkWin();
      }
    };

    document.addEventListener('keydown', handleKey);
    canvas.addEventListener('mousedown', handleTouch);
    canvas.addEventListener('touchstart', handleTouch);
    this._handlers = { key: handleKey, touch: handleTouch };

    Matter.Events.on(this.render, 'afterRender', this._updateAndDraw.bind(this));

    document.getElementById('score-display').textContent = '상태: 안전하게 위로 올라가세요!';

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
  },

  _checkWin() {
    if (this.playerPos.y === 0) {
      this.state = 'won';
      document.getElementById('score-display').textContent = '승리! 정글짐 꼭대기에 도착했습니다!';
      document.getElementById('score-display').style.color = '#4caf50';
    }
  },

  _updateAndDraw() {
    if (this.state !== 'playing' && this.state !== 'won') return;

    this.frameCount++;
    
    // Update Bees
    if (this.state === 'playing') {
      for (let bee of this.bees) {
        if (this.frameCount % bee.speed === 0) {
          bee.x += bee.dir;
          if (bee.x < 0) { bee.x = 0; bee.dir = 1; }
          if (bee.x >= this.gridW) { bee.x = this.gridW - 1; bee.dir = -1; }
        }
        
        // Collision check
        if (bee.x === this.playerPos.x && bee.y === this.playerPos.y) {
          this.state = 'lost';
          document.getElementById('score-display').textContent = '벌에 쏘였습니다! 실패!';
          document.getElementById('score-display').style.color = '#e53935';
        }
      }
    }

    const ctx = this.render.context;
    
    // Draw Grid
    ctx.strokeStyle = '#b0bec5';
    ctx.lineWidth = 4;
    for(let i=0; i<=this.gridW; i++) {
      ctx.beginPath();
      ctx.moveTo(this.offsetX + i*this.cellSize, this.offsetY);
      ctx.lineTo(this.offsetX + i*this.cellSize, this.offsetY + this.gridH*this.cellSize);
      ctx.stroke();
    }
    for(let i=0; i<=this.gridH; i++) {
      ctx.beginPath();
      ctx.moveTo(this.offsetX, this.offsetY + i*this.cellSize);
      ctx.lineTo(this.offsetX + this.gridW*this.cellSize, this.offsetY + i*this.cellSize);
      ctx.stroke();
    }

    // Draw Goal
    ctx.fillStyle = '#4caf50';
    ctx.fillRect(this.offsetX, this.offsetY - this.cellSize, this.gridW * this.cellSize, this.cellSize);
    ctx.fillStyle = '#fff';
    ctx.font = '20px Pretendard, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🚩 GOAL', this.offsetX + (this.gridW * this.cellSize)/2, this.offsetY - 10);

    // Draw Bees
    ctx.fillStyle = '#e53935';
    for (let bee of this.bees) {
      ctx.beginPath();
      ctx.arc(this.offsetX + bee.x * this.cellSize + this.cellSize/2,
              this.offsetY + bee.y * this.cellSize + this.cellSize/2,
              this.cellSize * 0.4, 0, Math.PI*2);
      ctx.fill();
    }

    // Draw Player
    ctx.fillStyle = '#2196f3';
    ctx.beginPath();
    ctx.arc(this.offsetX + this.playerPos.x * this.cellSize + this.cellSize/2,
            this.offsetY + this.playerPos.y * this.cellSize + this.cellSize/2,
            this.cellSize * 0.4, 0, Math.PI*2);
    ctx.fill();
    
    // If lost, draw X over player
    if (this.state === 'lost') {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      let px = this.offsetX + this.playerPos.x * this.cellSize + this.cellSize/2;
      let py = this.offsetY + this.playerPos.y * this.cellSize + this.cellSize/2;
      ctx.moveTo(px - 10, py - 10); ctx.lineTo(px + 10, py + 10);
      ctx.moveTo(px + 10, py - 10); ctx.lineTo(px - 10, py + 10);
      ctx.stroke();
    }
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
      document.removeEventListener('keydown', this._handlers.key);
      canvas.removeEventListener('mousedown', this._handlers.touch);
      canvas.removeEventListener('touchstart', this._handlers.touch);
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
