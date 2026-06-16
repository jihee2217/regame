/* ── 사방치기 (HopscotchGame) ────────────
   Top-down view of the hopscotch grid.
   Slingshot mechanic: Drag down from the bottom area
   to shoot the stone upwards. Angle and power matter!
   Stone must land INSIDE the target square.
   ─────────────────────────────────────────── */
const HopscotchGame = {
  engine: null, render: null, runner: null,
  stone: null, currentTarget: 0, score: 0,
  waitingThrow: true, isDragging: false,
  dragStart: null, currentMouse: null,
  lastResultMsg: null, lastResultColor: null,
  _handlers: {}, _afterFn: null, _engineTick: null,

  GRID: [],
  spawnPos: { x: 0, y: 0 },

  config: {
    title: '사방치기',
    instruction: '선 아래(화면 맨 밑)에서 돌을 당겨 방향과 힘을 조절해 대상 칸에 넣어주세요!',
  },

  init(canvas) {
    const { Engine, Render, Runner } = Matter;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth  || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.W = W; this.H = H;

    // Top-down, no gravity
    this.engine = Engine.create({ gravity: { x: 0, y: 0 } });
    this.render = Render.create({
      canvas, engine: this.engine,
      options: { width: W, height: H, wireframes: false, background: '#b0a890' }
    });
    this.runner = Runner.create();
    Matter.Runner.run(this.runner, this.engine);
    Matter.Render.run(this.render);

    this.score = 0; this.currentTarget = 0; this.waitingThrow = true;
    this._buildWorld();
    this._bindEvents(canvas);
    this._registerAfterRender();
    this._updateDisplay();
  },

  _buildWorld() {
    const { Bodies, Composite } = Matter;
    Composite.clear(this.engine.world, false);
    const W = this.W, H = this.H;
    const cx = W / 2;

    const gw = Math.round(W * 0.085), gh = Math.round(H * 0.13);
    this.GRID = [
      { x: cx,      y: H*0.74, w: gw, h: gh, label: '1' },
      { x: cx-gw*0.55, y: H*0.60, w: gw, h: gh, label: '2' },
      { x: cx+gw*0.55, y: H*0.60, w: gw, h: gh, label: '3' },
      { x: cx,      y: H*0.46, w: gw, h: gh, label: '4' },
      { x: cx-gw*0.55, y: H*0.32, w: gw, h: gh, label: '5' },
      { x: cx+gw*0.55, y: H*0.32, w: gw, h: gh, label: '6' },
      { x: cx,      y: H*0.18, w: gw, h: Math.round(gh*0.85), label: '7' },
    ];

    // Walls with high bounce so you can bank shots!
    ['top','bot','left','right'].forEach((side, i) => {
      const horiz = i < 2;
      Composite.add(this.engine.world, Bodies.rectangle(
        horiz ? W/2 : (i===2 ? -20 : W+20),
        horiz ? (i===0 ? -20 : H+20) : H/2,
        horiz ? W : 40,
        horiz ? 40 : H,
        { isStatic: true, restitution: 0.8, friction: 0, render: { visible: false } }
      ));
    });

    this.spawnPos = { x: cx, y: H - 35 };

    // Stone
    this.stone = Bodies.rectangle(this.spawnPos.x, this.spawnPos.y, 40, 26, {
      frictionAir: 0.04, friction: 0.01, restitution: 0.6,
      isStatic: true, label: 'stone',
      chamfer: { radius: 6 },
      render: { visible: false } // we draw it ourselves
    });
    Composite.add(this.engine.world, this.stone);
    
    this.waitingThrow = true;
    this.isDragging = false;
    this.dragStart = null;
    this.currentMouse = null;
    this.lastResultMsg = null;
  },

  _bindEvents(canvas) {
    const scale = () => {
      const r = canvas.getBoundingClientRect();
      return { sx: canvas.width / r.width, sy: canvas.height / r.height, r };
    };

    this._handlers.down = (e) => {
      if (!this.waitingThrow) return;
      const { sx, sy, r } = scale();
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;
      
      // 화면 아래쪽(투척선 아래)을 클릭해서 잡아 당길 수 있게
      if (my > this.H * 0.80) {
        this.isDragging = true;
        
        Matter.Body.setPosition(this.stone, { x: mx, y: my });
        Matter.Body.setAngle(this.stone, 0);
        Matter.Body.setVelocity(this.stone, { x: 0, y: 0 });
        Matter.Body.setAngularVelocity(this.stone, 0);

        this.dragStart = { x: mx, y: my };
        this.currentMouse = { x: mx, y: my };
      }
    };

    this._handlers.move = (e) => {
      const { sx, sy, r } = scale();
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;
      
      if (!this.isDragging && this.waitingThrow && my > this.H * 0.80) {
        Matter.Body.setPosition(this.stone, { x: mx, y: my });
        return;
      }

      if (this.isDragging) {
        this.currentMouse = { x: mx, y: my };
      }
    };

    this._handlers.up = (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      const { sx, sy, r } = scale();
      const ex = (e.clientX - r.left) * sx;
      const ey = (e.clientY - r.top) * sy;
      const dx = this.dragStart.x - ex;
      const dy = this.dragStart.y - ey;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) return;

      this.waitingThrow = false;
      this.lastResultMsg = null;
      
      // Throw!
      const power = Math.min(dist * 0.15, 30); // Cap velocity
      Matter.Body.setStatic(this.stone, false);
      Matter.Body.setVelocity(this.stone, { x: (dx / dist) * power, y: (dy / dist) * power });
      Matter.Body.setAngularVelocity(this.stone, (Math.random() - 0.5) * 0.4);

      this._monitorSettle();
    };

    canvas.addEventListener('mousedown', this._handlers.down);
    canvas.addEventListener('mousemove', this._handlers.move);
    canvas.addEventListener('mouseup', this._handlers.up);
  },

  _monitorSettle() {
    if (this._engineTick && this.engine) {
      Matter.Events.off(this.engine, 'afterUpdate', this._engineTick);
    }
    
    this._engineTick = () => {
      if (this.waitingThrow) return;
      const speed = Matter.Body.getSpeed(this.stone);
      // Wait until fully stopped
      if (speed < 0.15) {
        Matter.Events.off(this.engine, 'afterUpdate', this._engineTick);
        this._engineTick = null;
        
        // Brief pause before judging
        setTimeout(() => this._evaluateThrow(), 400);
      }
    };
    Matter.Events.on(this.engine, 'afterUpdate', this._engineTick);
  },

  _evaluateThrow() {
    if (this.currentTarget >= this.GRID.length) return;
    const target = this.GRID[this.currentTarget];
    const { x, y } = this.stone.position;
    
    // Bounds check
    const marginX = target.w / 2;
    const marginY = target.h / 2;
    // 사방치기는 선을 밟으면 안 되므로, 돌의 크기(20px)만큼 약간 타이트하게 잡아줌
    const inX = Math.abs(x - target.x) < marginX - 10;
    const inY = Math.abs(y - target.y) < marginY - 8;

    if (inX && inY) {
      this.score++;
      this.currentTarget++;
      this.lastResultMsg = '⭐ 통과!';
      this.lastResultColor = '#66bb6a';
    } else {
      this.lastResultMsg = '❌ 아쉽네요... 다시 던지세요!';
      this.lastResultColor = '#e53935';
    }
    this._updateDisplay();

    // Reset after delay
    setTimeout(() => {
      if (this.currentTarget < this.GRID.length) {
        this.lastResultMsg = null;
        this._resetStone();
      }
    }, 1500);
  },

  _resetStone() {
    Matter.Body.setPosition(this.stone, { x: this.spawnPos.x, y: this.spawnPos.y });
    Matter.Body.setAngle(this.stone, 0);
    Matter.Body.setVelocity(this.stone, { x: 0, y: 0 });
    Matter.Body.setAngularVelocity(this.stone, 0);
    Matter.Body.setStatic(this.stone, true);
    this.waitingThrow = true;
  },

  _updateDisplay() {
    const el = document.getElementById('score-display');
    if (el) {
      const total = this.GRID.length;
      if (this.currentTarget >= total) {
        el.textContent = '🎉 성공! 모든 칸을 클리어했습니다!';
      } else {
        el.textContent = `진행: ${this.score}/${total}  |  다음 목표: ${this.GRID[this.currentTarget].label}번 칸`;
      }
    }
  },

  _registerAfterRender() {
    this._afterFn = () => {
      const ctx = this.render.context;

      // Draw grid squares
      this.GRID.forEach((g, i) => {
        const isTarget = i === this.currentTarget;
        const isPast = i < this.currentTarget;

        ctx.save();
        ctx.strokeStyle = isTarget ? '#e53935' : (isPast ? '#66bb6a' : 'rgba(255,255,255,0.45)');
        ctx.lineWidth = isTarget ? 3 : 2;
        ctx.fillStyle = isTarget
          ? 'rgba(229,57,53,0.12)'
          : (isPast ? 'rgba(102,187,106,0.15)' : 'rgba(255,255,255,0.06)');
        ctx.beginPath();
        ctx.rect(g.x - g.w / 2, g.y - g.h / 2, g.w, g.h);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = isTarget ? '#e53935' : (isPast ? '#66bb6a' : 'rgba(255,255,255,0.7)');
        ctx.font = `${isTarget ? 700 : 600} ${isTarget ? 22 : 18}px Pretendard, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(g.label, g.x, g.y);
        
        if (isPast) {
          ctx.font = 'bold 16px sans-serif';
          ctx.fillStyle = '#66bb6a';
          ctx.fillText('✓', g.x + g.w / 2 - 12, g.y - g.h / 2 + 15);
        }
        ctx.restore();
      });

      // Target arrow ping
      if (this.waitingThrow && this.currentTarget < this.GRID.length) {
        const g = this.GRID[this.currentTarget];
        ctx.save();
        ctx.fillStyle = '#e53935';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        const bounce = Math.sin(Date.now() / 150) * 4;
        ctx.fillText('▼', g.x, g.y - g.h / 2 - 15 + bounce);
        ctx.restore();
      }

      // Draw dashed line for throwing zone (Baseline)
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.setLineDash([10, 10]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, this.H * 0.80);
      ctx.lineTo(this.W, this.H * 0.80);
      ctx.stroke();
      ctx.restore();

      // Stone rendering (flat stone shape)
      const { x, y } = this.stone.position;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.stone.angle);
      
      ctx.fillStyle = '#8a8070';
      ctx.beginPath();
      ctx.roundRect(-20, -13, 40, 26, 6);
      ctx.fill();

      ctx.strokeStyle = '#5d554a';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Stone texture details
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.beginPath();
      ctx.arc(-8, -4, 3, 0, Math.PI*2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(6, 5, 2, 0, Math.PI*2);
      ctx.fill();
      
      ctx.restore();

      // Draw Slingshot Arrow when dragging
      if (this.isDragging && this.dragStart && this.currentMouse) {
        const dx = this.dragStart.x - this.currentMouse.x;
        const dy = this.dragStart.y - this.currentMouse.y;
        const dist = Math.hypot(dx, dy);
        
        if (dist > 6) {
          const arrowLen = Math.min(dist * 1.5, 300);
          const nx = dx / dist, ny = dy / dist;
          
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.8)';
          ctx.lineWidth = 3;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + nx * arrowLen, y + ny * arrowLen);
          ctx.stroke();
          ctx.setLineDash([]);
          
          ctx.fillStyle = 'white';
          const ax = x + nx * arrowLen, ay = y + ny * arrowLen;
          ctx.beginPath();
          ctx.moveTo(ax + nx * 12, ay + ny * 12);
          ctx.lineTo(ax - ny * 6, ay + nx * 6);
          ctx.lineTo(ax + ny * 6, ay - nx * 6);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      // Draw Result Message floating above grid
      if (this.lastResultMsg) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        const tw = ctx.measureText(this.lastResultMsg).width + 80;
        ctx.beginPath();
        ctx.roundRect(this.W/2 - tw/2, this.H*0.1, tw, 50, 8);
        ctx.fill();

        ctx.fillStyle = this.lastResultColor;
        ctx.font = 'bold 22px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.lastResultMsg, this.W/2, this.H*0.1 + 25);
        ctx.restore();
      }

      // Instructions Panel at bottom left
      if (this.waitingThrow) {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        ctx.beginPath();
        ctx.roundRect(10, this.H - 50, 290, 40, 6);
        ctx.fill();
        ctx.fillStyle = 'white';
        ctx.font = '500 13px Pretendard, sans-serif'; // Reduced to 500 for better legibility
        ctx.fillText(`현재 목표: ${this.currentTarget < this.GRID.length ? this.GRID[this.currentTarget].label : '완료'}번 칸 (점선 아래에서 던지세요)`, 20, this.H - 25);
        ctx.restore();
      }
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  reset() {
    if (this._engineTick && this.engine) Matter.Events.off(this.engine, 'afterUpdate', this._engineTick);
    this.score = 0; this.currentTarget = 0;
    this._buildWorld();
    this._updateDisplay();
  },

  cleanup() {
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      canvas.removeEventListener('mousedown', this._handlers.down);
      canvas.removeEventListener('mousemove', this._handlers.move);
      canvas.removeEventListener('mouseup', this._handlers.up);
    }
    if (this._engineTick && this.engine) Matter.Events.off(this.engine, 'afterUpdate', this._engineTick);
    if (this._afterFn && this.render) Matter.Events.off(this.render, 'afterRender', this._afterFn);
    if (this.runner) Matter.Runner.stop(this.runner);
    if (this.render) Matter.Render.stop(this.render);
    if (this.engine) Matter.Engine.clear(this.engine);
    this.engine = null; this.render = null; this.runner = null;
  }
};
