/* ── 딱지치기 (DdakkjiGame) ─────────────────
   Side-view: drag the attack ddakkji UP to
   slingshot it DOWN. Hitting the edge of
   target ddakkjis transfers angular momentum,
   flipping them over.
   ─────────────────────────────────────────── */
const DdakkjiGame = {
  engine: null, render: null, runner: null,
  attackBody: null, targetBodies: [],
  scored: [], score: 0, round: 0, maxRounds: 3,
  isDragging: false, dragStart: null, currentMouse: null,
  attackUsed: false, _handlers: {}, _afterFn: null,
  metrics: {},

  config: {
    title: '딱지치기',
    instruction: '주황 딱지를 위로 당겼다 놓아 세게 내려치세요! 바닥 딱지의 가장자리를 노리면 잘 뒤집힙니다.',
  },

  init(canvas) {
    const { Engine, Render, Runner } = Matter;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.W = W; this.H = H;

    this.engine = Engine.create({ gravity: { x: 0, y: 1.8 } });
    this.render = Render.create({
      canvas, engine: this.engine,
      options: { width: W, height: H, wireframes: false, background: '#c8a870' }
    });
    this.runner = Runner.create();
    Matter.Runner.run(this.runner, this.engine);
    Matter.Render.run(this.render);

    this.score = 0; this.round = 0;
    this._buildWorld();
    this._bindEvents(canvas);
    this._registerAfterRender();
    this._updateDisplay();
  },

  _buildWorld() {
    const { Bodies, Composite } = Matter;
    Composite.clear(this.engine.world, false);
    const W = this.W || 1200, H = this.H || 700;
    const cx = W / 2;

    const floorY = H - 30;
    this.metrics = { floorY, cx };

    const walls = [
      Bodies.rectangle(cx, floorY + 30, W + 400, 60, { isStatic: true, friction: 0.6, restitution: 0.2, render: { visible: false } }),
      Bodies.rectangle(-20, H / 2, 40, H, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(W + 20, H / 2, 40, H, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(cx, -100, W + 400, 60, { isStatic: true, render: { visible: false } })
    ];
    Composite.add(this.engine.world, walls);

    const positions = [
      { x: cx - 260, y: floorY - 12 },
      { x: cx, y: floorY - 12 },
      { x: cx + 260, y: floorY - 12 }
    ];

    this.targetBodies = positions.map((p, i) => {
      const b = Bodies.rectangle(p.x, p.y, 140, 20, {
        frictionAir: 0.015, friction: 0.2, restitution: 0.6, density: 0.001,
        chamfer: { radius: 8 },
        label: 'target_' + i,
        render: { visible: false }
      });
      Matter.Body.setInertia(b, b.inertia * 0.4);
      return b;
    });
    this.scored = [false, false, false];
    Composite.add(this.engine.world, this.targetBodies);

    this.attackBody = Bodies.rectangle(cx, H * 0.25, 140, 20, {
      isStatic: true, label: 'attack', chamfer: { radius: 4 },
      render: { visible: false }
    });
    Composite.add(this.engine.world, this.attackBody);

    this.attackUsed = false;
    this.isDragging = false;
    this.dragStart = null;
    this.currentMouse = null;
  },

  _bindEvents(canvas) {
    const scale = () => {
      const r = canvas.getBoundingClientRect();
      return { sx: canvas.width / r.width, sy: canvas.height / r.height, r };
    };

    this._handlers.down = (e) => {
      if (this.attackUsed) return;
      const { sx, sy, r } = scale();
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;

      // 화면 상단 45% 이내를 클릭하면 그 위치로 딱지가 순간이동하여 던질 준비
      if (my < this.H * 0.45) {
        this.isDragging = true;

        // 딱지를 클릭 위치로 이동 (너무 위로 가지 않게 제한)
        const startY = Math.max(my, 30);
        Matter.Body.setPosition(this.attackBody, { x: mx, y: startY });
        Matter.Body.setAngle(this.attackBody, 0);
        Matter.Body.setVelocity(this.attackBody, { x: 0, y: 0 });
        Matter.Body.setAngularVelocity(this.attackBody, 0);

        this.dragStart = { x: mx, y: startY };
        this.currentMouse = { x: mx, y: my };
      }
    };

    this._handlers.move = (e) => {
      const { sx, sy, r } = scale();
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;

      if (!this.isDragging) {
        // 클릭 전: 마우스를 따라 딱지가 반응형으로 이동 (미리보기)
        if (!this.attackUsed && my < this.H * 0.45) {
          const hoverY = Math.max(my, 30);
          Matter.Body.setPosition(this.attackBody, { x: mx, y: hoverY });
          Matter.Body.setAngle(this.attackBody, 0);
          Matter.Body.setVelocity(this.attackBody, { x: 0, y: 0 });
          Matter.Body.setAngularVelocity(this.attackBody, 0);
        }
        return;
      }

      // 클릭 후(드래그 중): 현재 마우스 위치만 갱신하여 궤적 표시
      this.currentMouse = { x: mx, y: my };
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

      const speed = Math.min(dist * 0.25, 45);
      Matter.Body.setStatic(this.attackBody, false);

      Matter.Body.setMass(this.attackBody, this.targetBodies[0].mass * 4.5);
      Object.assign(this.attackBody, { frictionAir: 0.02, friction: 0.1, restitution: 0.35 });

      Matter.Body.setVelocity(this.attackBody, { x: (dx / dist) * speed, y: (dy / dist) * speed });
      Matter.Body.setAngularVelocity(this.attackBody, (Math.random() - 0.5) * 0.15);

      this.attackUsed = true;
      this.round++;
      this._updateDisplay();

      setTimeout(() => this._checkAndNext(), 2500);
    };

    canvas.addEventListener('mousedown', this._handlers.down);
    canvas.addEventListener('mousemove', this._handlers.move);
    canvas.addEventListener('mouseup', this._handlers.up);
  },

  _checkAndNext() {
    // 확정 스코어링: 지정 시간이 지난 후 완전히 멈췄을 때 최종 판정
    this.targetBodies.forEach((b, i) => {
      if (!this.scored[i]) {
        // 코사인 값이 0 미만이면 90도 이상 뒤집힌 것 (완벽한 뒤집힘)
        const isUpsideDown = Math.cos(b.angle) < 0;
        if (isUpsideDown) {
          this.scored[i] = true;
          this.score++;
        }
      }
    });

    this._updateDisplay();

    if (this.round < this.maxRounds) {
      const { Composite, Bodies } = Matter;
      Composite.remove(this.engine.world, this.attackBody);
      const cx = this.metrics.cx;
      const H = this.H;

      this.attackBody = Bodies.rectangle(cx, H * 0.25, 140, 20, {
        isStatic: true, label: 'attack', chamfer: { radius: 4 },
        render: { visible: false }
      });
      Composite.add(this.engine.world, this.attackBody);
      this.attackUsed = false;
    }
  },

  _updateDisplay() {
    const el = document.getElementById('score-display');
    if (el) el.textContent = `뒤집은 딱지: ${this.score}장  |  라운드: ${Math.min(this.round, this.maxRounds)} / ${this.maxRounds}`;
  },

  _registerAfterRender() {
    this._afterFn = () => {
      const ctx = this.render.context;
      const W = this.W, H = this.H;

      ctx.save();
      ctx.fillStyle = '#bcaaa4';
      ctx.fillRect(0, this.metrics.floorY, W, H - this.metrics.floorY);
      ctx.strokeStyle = '#8d6e63';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, this.metrics.floorY);
      ctx.lineTo(W, this.metrics.floorY);
      ctx.stroke();
      ctx.restore();

      const drawDdakkji = (body, baseColor) => {
        ctx.save();
        ctx.translate(body.position.x, body.position.y);
        ctx.rotate(body.angle);

        const w = 140;
        const h = 20;

        // Base color
        ctx.fillStyle = baseColor;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 6);
        ctx.fill();

        // 어두운 아랫면 렌더링 (위아래 시각적 구분)
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 6);
        ctx.clip();
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(-w / 2, 0, w, h / 2); // 하단부 절반 어둡게 처리
        ctx.restore();

        // 테두리
        ctx.strokeStyle = 'rgba(0,0,0,0.4)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-w / 2, -h / 2, w, h, 6);
        ctx.stroke();

        // 접은 선 무늬
        ctx.beginPath();
        ctx.moveTo(-w / 2 + 20, -h / 2); ctx.lineTo(w / 2 - 20, h / 2);
        ctx.moveTo(w / 2 - 20, -h / 2); ctx.lineTo(-w / 2 + 20, h / 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 3;
        ctx.stroke();

        // 위쪽 면을 나타내는 장식 표식 (별 표시) - 회전 확인용
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = '12px sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('⭐', 0, -4);

        ctx.restore();
      };

      const colors = ['#e53935', '#1565c0', '#2e7d32'];
      this.targetBodies.forEach((b, i) => drawDdakkji(b, colors[i]));

      if (this.attackBody) {
        drawDdakkji(this.attackBody, '#f39c12');
      }

      if (this.isDragging && this.dragStart && this.currentMouse) {
        const { x, y } = this.attackBody.position;
        const dx = this.dragStart.x - this.currentMouse.x;
        const dy = this.dragStart.y - this.currentMouse.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 6) {
          const arrowLen = Math.min(dist * 1.5, 250);
          const nx = dx / dist, ny = dy / dist;

          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = 3;
          ctx.setLineDash([8, 6]);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + nx * arrowLen, y + ny * arrowLen);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.fillStyle = 'white';
          const ax = x + nx * arrowLen, ay = y + ny * arrowLen;
          ctx.beginPath();
          ctx.moveTo(ax + nx * 14, ay + ny * 14);
          ctx.lineTo(ax - ny * 8, ay + nx * 8);
          ctx.lineTo(ax + ny * 8, ay - nx * 8);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      this.targetBodies.forEach((b, i) => {
        // 이미 득점했거나, 현재 실시간으로 뒤집혀있는 상태면 표시
        const isUpsideDown = Math.cos(b.angle) < 0;
        if (this.scored[i] || isUpsideDown) {
          ctx.save();
          ctx.translate(b.position.x, b.position.y - 45);
          ctx.fillStyle = 'rgba(255,255,255,0.95)';
          ctx.font = 'bold 22px Pretendard, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✨ 뒤집힘!', 0, 0);
          ctx.restore();
        }
      });

      if (!this.attackUsed && !this.isDragging) {
        ctx.save();
        const { cx, floorY } = this.metrics;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = '600 15px Pretendard, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('던질 위치를 먼저 클릭한 뒤, 위로 당겼다 놓으세요!', cx, floorY - 220);
        ctx.restore();
      }

      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.42)';
      ctx.beginPath();
      ctx.roundRect(10, 10, 240, 38, 6);
      ctx.fill();
      ctx.fillStyle = 'white';
      ctx.font = '600 13px Pretendard, sans-serif';
      ctx.fillText(`뒤집은 딱지 ${this.score}  |  라운드 ${Math.min(this.round, this.maxRounds)}/${this.maxRounds}`, 20, 34);
      ctx.restore();
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  reset() {
    this.score = 0; this.round = 0;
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
    if (this._afterFn && this.render) Matter.Events.off(this.render, 'afterRender', this._afterFn);
    if (this.runner) Matter.Runner.stop(this.runner);
    if (this.render) Matter.Render.stop(this.render);
    if (this.engine) Matter.Engine.clear(this.engine);
    this.engine = null; this.render = null; this.runner = null;
  }
};
