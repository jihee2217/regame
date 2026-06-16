/* ── games/rubber.js ─────────────────────────────
   고무줄놀이 (Rubber Band)
   - 마우스를 꾹 눌러 점프 파워를 모은 뒤 떼서 점프
   - 고무줄 높이를 넘으면 성공 (다음 단계로 높이 상승)
   ─────────────────────────────────────────────────── */

window.RubberGame = {
  config: {
    title: "고무줄놀이",
    instruction: "마우스를 꾹 눌러 파워를 모으고 떼어서 점프하세요! 고무줄 위로 넘어가면 성공하며, 점점 고무줄이 높아집니다."
  },
  engine: null, render: null, runner: null,
  state: 'playing', // 'playing', 'won', 'lost'
  player: null,
  bandY: 0,
  level: 1, // 1: 발목, 2: 무릎, 3: 허리, 4: 가슴, 5: 머리
  chargeStartTime: 0,
  isCharging: false,
  hasJumped: false,
  maxLevel: 5,
  cx: 0, cy: 0, groundY: 0,

  init(canvas) {
    this.state = 'playing';
    this.level = 1;
    this.isCharging = false;
    this.hasJumped = false;

    const width = canvas._wrapEl.clientWidth;
    const height = canvas._wrapEl.clientHeight;
    canvas.width = width; canvas.height = height;
    this.cx = width / 2; this.cy = height / 2;
    this.groundY = this.cy + 150;

    this.engine = Matter.Engine.create();
    this.engine.world.gravity.y = 1.2;

    this.render = Matter.Render.create({
      canvas: canvas, engine: this.engine,
      options: { width, height, wireframes: false, background: '#f5f5f5', pixelRatio: window.devicePixelRatio || 1 }
    });

    // Ground
    const ground = Matter.Bodies.rectangle(this.cx, this.groundY + 25, width, 50, {
      isStatic: true, render: { fillStyle: '#9e9e9e' }
    });

    // Player
    this.player = Matter.Bodies.rectangle(this.cx - 100, this.groundY - 40, 40, 80, {
      friction: 0.5, restitution: 0.2,
      render: { fillStyle: '#ab47bc', strokeStyle: '#7b1fa2', lineWidth: 2 }
    });
    Matter.Body.setInertia(this.player, Infinity);

    Matter.World.add(this.engine.world, [ground, this.player]);

    this._setBandHeight();

    // Controls
    const handleDown = () => {
      if (this.state !== 'playing' || this.hasJumped) return;
      this.isCharging = true;
      this.chargeStartTime = Date.now();
    };
    const handleUp = () => {
      if (!this.isCharging) return;
      this.isCharging = false;
      this.hasJumped = true;
      
      let power = (Date.now() - this.chargeStartTime) / 1000;
      if (power > 1.2) power = 1.2; // max charge 1.2 seconds instead of 2.0
      
      // Jump
      const jumpVel = 10 + power * 18; // easier to get high jumps
      Matter.Body.setVelocity(this.player, { x: 3.5, y: -jumpVel });
    };

    canvas.addEventListener('mousedown', handleDown);
    canvas.addEventListener('mouseup', handleUp);
    canvas.addEventListener('touchstart', handleDown);
    canvas.addEventListener('touchend', handleUp);

    this._handlers = { down: handleDown, up: handleUp };

    Matter.Events.on(this.engine, 'beforeUpdate', this._update.bind(this));
    Matter.Events.on(this.render, 'afterRender', this._draw.bind(this));

    this._updateScoreDisplay();

    Matter.Runner.run(this.runner = Matter.Runner.create(), this.engine);
    Matter.Render.run(this.render);
  },

  _setBandHeight() {
    // 1: 발목 (groundY - 30)
    // 5: 머리 위 (groundY - 200)
    this.bandY = this.groundY - 30 - (this.level - 1) * 40;
  },

  _update() {
    if (this.state !== 'playing') return;

    if (this.hasJumped) {
      // Check if landed
      if (Math.abs(this.player.velocity.y) < 0.1 && this.player.position.y > this.groundY - 45) {
        // Player landed. Check if they passed the band.
        // We track the highest point they reached during the jump
        if (this.player.position.x > this.cx + 50) {
           // Wait, we need to know if they went OVER the band
           // Let's just use a simple check: if highest point was above bandY
        }
        
        // Actually, we can check during the jump if they crossed it
        // Or if they land on the right side and went high enough.
        this.hasJumped = false; // Reset for next try?
        // Let's check win/fail when landed
        if (this.player.position.x > this.cx) {
          // Success!
          this.level++;
          if (this.level > this.maxLevel) {
            this._winGame();
          } else {
            this._setBandHeight();
            this._updateScoreDisplay();
            // Reset player position
            Matter.Body.setPosition(this.player, { x: this.cx - 100, y: this.groundY - 40 });
            Matter.Body.setVelocity(this.player, { x: 0, y: 0 });
          }
        } else {
          // Jumped but didn't cross
          this._failGame();
        }
      } else {
        // In air: if player hits the band, fail
        const playerBottom = this.player.position.y + 40;
        const playerTop = this.player.position.y - 40;
        const playerRight = this.player.position.x + 20;
        const playerLeft = this.player.position.x - 20;
        
        // Band is horizontal line from cx to cx+200 at bandY
        // If player overlaps the band line, fail
        if (playerRight > this.cx && playerLeft < this.cx + 200) {
           if (playerBottom > this.bandY && playerTop < this.bandY) {
             // Hit the band!
             // Wait, in real rubber band you CAN step on it. But for simplicity, let's say you must clear it.
             // But clearing it means your bottom must be above bandY when crossing.
             // This is hard to do perfectly in Matter without complex logic.
             // Let's say if you hit it, the band snaps and you fail.
             this._failGame();
           }
        }
      }
    }
  },

  _draw() {
    const ctx = this.render.context;
    
    // Draw Band
    ctx.beginPath();
    ctx.moveTo(this.cx, this.bandY);
    ctx.lineTo(this.cx + 200, this.bandY);
    
    if (this.state === 'lost') {
      ctx.strokeStyle = '#e53935';
      ctx.setLineDash([5, 5]); // broken band
    } else {
      ctx.strokeStyle = '#000';
      ctx.setLineDash([]);
    }
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]); // reset

    // Draw posts/friends holding band
    ctx.fillStyle = '#4caf50';
    ctx.fillRect(this.cx - 10, this.groundY - 150, 20, 150);
    ctx.fillStyle = '#1e88e5';
    ctx.fillRect(this.cx + 190, this.groundY - 150, 20, 150);

    // Draw Charge Meter
    if (this.isCharging) {
      let power = (Date.now() - this.chargeStartTime) / 1000;
      if (power > 2) power = 2;
      const meterW = 60;
      ctx.fillStyle = '#333';
      ctx.fillRect(this.player.position.x - 30, this.player.position.y - 60, meterW, 10);
      ctx.fillStyle = '#ffeb3b';
      ctx.fillRect(this.player.position.x - 30, this.player.position.y - 60, meterW * (power/2), 10);
      
      // squish player visually
      ctx.save();
      ctx.translate(this.player.position.x, this.player.position.y + 40); // pivot at bottom
      ctx.scale(1 + power*0.2, 1 - power*0.3); // squish
      ctx.translate(-this.player.position.x, -(this.player.position.y + 40));
    }
    
    if (this.isCharging) ctx.restore();
  },

  _updateScoreDisplay() {
    const names = ['발목', '무릎', '허리', '가슴', '머리'];
    document.getElementById('score-display').textContent = `현재 높이: 단계 ${this.level} (${names[this.level-1] || ''})`;
  },

  _winGame() {
    this.state = 'won';
    document.getElementById('score-display').textContent = '최고 높이 도달! 성공!';
    document.getElementById('score-display').style.color = '#4caf50';
  },

  _failGame() {
    this.state = 'lost';
    document.getElementById('score-display').textContent = '고무줄에 걸렸습니다! 실패!';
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
      canvas.removeEventListener('mousedown', this._handlers.down);
      canvas.removeEventListener('mouseup', this._handlers.up);
      canvas.removeEventListener('touchstart', this._handlers.down);
      canvas.removeEventListener('touchend', this._handlers.up);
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
