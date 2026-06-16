/* ── 딱지치기 (DdakkjiGame) ─────────────────
   1:1 따먹기 대결 (vs AI)
   - 내 차례: 위로 당겼다 놓아 바닥 딱지를 내려쳐 뒤집기
   - 뒤집으면 그 딱지를 따먹고 콤보로 한 번 더, 실패하면 상대 차례
   - 먼저 goal(5)개를 딴 쪽이 승리
   - 라운드가 진행될수록 AI 정확도↑, 바닥 딱지 안정도↑ (난이도 상승)
   ─────────────────────────────────────────── */
const DdakkjiGame = {
  engine: null, render: null, runner: null,
  attackBody: null, target: null,
  attackColor: '#f39c12',
  mode: null,              // '1p' | '2p'
  turn: 'player',          // 'player' | 'opponent'
  phase: 'menu',           // 'menu' | 'aim' | 'flying' | 'ai-aim' | 'ai-flying' | 'gameover'
  playerScore: 0, oppScore: 0, goal: 3,
  menuButtons: [],
  MAX_PULL: 170,           // 최대 힘이 되는 당김 거리(px)
  isDragging: false, dragStart: null, currentMouse: null, attackUsed: false,
  shake: 0, particles: [], banner: null,
  _handlers: {}, _afterFn: null, _timers: [], _dead: false,
  metrics: {},

  config: {
    title: '딱지치기 — 따먹기 한판',
    instruction: '모드(혼자 하기/둘이 하기)를 고르세요. 자기 차례에 바닥 딱지를 향해 위로 당겼다 놓아 내려치세요! 뒤집으면 한 번 더, 먼저 3장을 따면 승리.',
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

    this._dead = false;
    this.mode = null;
    this.playerScore = 0; this.oppScore = 0; this.goal = 3;
    this.particles = []; this.shake = 0; this.banner = null;
    this._timers = []; this.phase = 'menu'; this.menuButtons = [];
    this.target = null; this.attackBody = null;

    this._buildWalls();
    this._bindEvents(canvas);
    this._registerAfterRender();
    this._updateHUD();   // 모드 선택 대기 (빈 무대 + 메뉴)
  },

  _buildWalls() {
    const { Bodies, Composite } = Matter;
    Composite.clear(this.engine.world, false);
    const W = this.W, H = this.H, cx = W / 2;
    const floorY = H - 30;
    this.metrics = { floorY, cx };

    Composite.add(this.engine.world, [
      Bodies.rectangle(cx, floorY + 30, W + 400, 60, { isStatic: true, friction: 0.6, restitution: 0.2, render: { visible: false } }),
      Bodies.rectangle(-20, H / 2, 40, H, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(W + 20, H / 2, 40, H, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(cx, -100, W + 400, 60, { isStatic: true, render: { visible: false } })
    ]);
  },

  // ── 모드/라운드 흐름 ──────────────────────
  _name(turn) {
    if (this.mode === '2p') return turn === 'player' ? '철수' : '영희';
    return turn === 'player' ? '나' : '동네 친구';
  },

  _startMode(mode) {
    this.mode = mode;
    this.playerScore = 0; this.oppScore = 0;
    this.banner = null; this.particles = [];
    this._newRound('player');
  },

  _newRound(turn) {
    if (this._dead) return;
    this.turn = turn;
    this._spawnTarget();
    this._spawnAttack(turn);
    this.attackUsed = false;
    this.isDragging = false; this.dragStart = null; this.currentMouse = null;

    // player(P1)는 항상 사람, opponent는 2P 모드면 사람·1P 모드면 AI
    const human = (turn === 'player') || (this.mode === '2p');
    if (human) {
      this.phase = 'aim';
      this._setBanner(`${this._name(turn)} 차례 — 위로 당겼다 놓아 내려쳐!`, turn === 'player' ? '#1565c0' : '#6a1b9a');
    } else {
      this.phase = 'ai-aim';
      this._setBanner(`${this._name('opponent')} 차례`, '#8e44ad');
      this._later(() => this._aiThrow(), 1100);
    }
    this._updateHUD();
  },

  _spawnTarget() {
    const { Bodies, Composite } = Matter;
    if (this.target) Composite.remove(this.engine.world, this.target);
    // 라운드가 진행될수록 관성↑ → 뒤집기 어려워짐 (전반적으로 쉽게 조정)
    const factor = Math.min(0.30 + (this.playerScore + this.oppScore) * 0.015, 0.55);
    const b = Bodies.rectangle(this.metrics.cx, this.metrics.floorY - 12, 140, 20, {
      frictionAir: 0.015, friction: 0.2, restitution: 0.6, density: 0.001,
      chamfer: { radius: 8 }, label: 'target', render: { visible: false }
    });
    Matter.Body.setInertia(b, b.inertia * factor);
    this.target = b;
    Composite.add(this.engine.world, b);
  },

  _spawnAttack(turn) {
    const { Bodies, Composite } = Matter;
    if (this.attackBody) Composite.remove(this.engine.world, this.attackBody);
    this.attackColor = turn === 'player' ? '#f39c12' : '#8e44ad';
    this.attackBody = Bodies.rectangle(this.metrics.cx, this.H * 0.22, 140, 20, {
      isStatic: true, label: 'attack', chamfer: { radius: 4 }, render: { visible: false }
    });
    Composite.add(this.engine.world, this.attackBody);
  },

  _throw(vx, vy, spin) {
    Matter.Body.setStatic(this.attackBody, false);
    Matter.Body.setMass(this.attackBody, this.target.mass * 5.5);
    this.attackBody.frictionAir = 0.02;
    this.attackBody.friction = 0.1;
    this.attackBody.restitution = 0.35;
    Matter.Body.setVelocity(this.attackBody, { x: vx, y: vy });
    Matter.Body.setAngularVelocity(this.attackBody, spin);
    this.attackUsed = true;
    this.shake = 12;
    this._playSlam();
    this._later(() => this._resolve(), 2200);
  },

  _aiThrow() {
    if (this._dead || this.phase !== 'ai-aim') return;
    const t = this.target;
    // 가장자리를 노리면 잘 뒤집힘 — 좌/우 엣지에 조준, 레벨 높을수록 정확
    const level = this.playerScore + this.oppScore;
    const noise = Math.max(18, 70 - level * 5);   // 초반 AI는 부정확 → 점차 정확
    const aimEdge = (Math.random() < 0.5 ? -1 : 1) * 52;
    const targetX = t.position.x + aimEdge + (Math.random() * 2 - 1) * noise;
    const startX = targetX + (Math.random() * 2 - 1) * 18;
    const startY = this.H * 0.2;

    Matter.Body.setPosition(this.attackBody, { x: startX, y: startY });
    Matter.Body.setAngle(this.attackBody, 0);

    const dx = targetX - startX;
    const dy = (this.metrics.floorY - 12) - startY;
    const dist = Math.hypot(dx, dy) || 1;
    const power = 30 + Math.random() * 7;
    this.phase = 'ai-flying';
    this._throw((dx / dist) * power, (dy / dist) * power, (Math.random() * 2 - 1) * 0.2);
  },

  _resolve() {
    if (this._dead) return;
    const flipped = Math.cos(this.target.angle) < 0;
    const who = this.turn;

    if (flipped) {
      this._spawnParticles(this.target.position.x, this.target.position.y);
      if (who === 'player') {
        this.playerScore++;
        this._setBanner(`${this._name('player')} 성공! 딱지를 땄다 🎉`, '#2e7d32');
        this._playFlip();
      } else {
        this.oppScore++;
        this._setBanner(`${this._name('opponent')}가 땄다${this.mode === '2p' ? '! 🎉' : '...'}`, this.mode === '2p' ? '#6a1b9a' : '#c0392b');
        if (this.mode === '2p') this._playFlip();
      }
      this._updateHUD();

      if (this.playerScore >= this.goal || this.oppScore >= this.goal) { this._gameOver(); return; }
      this._later(() => this._newRound(who), 1400);   // 콤보: 같은 차례 유지
    } else {
      const next = who === 'player' ? 'opponent' : 'player';
      this._setBanner(`${this._name(who)} 실패 — ${this._name(next)} 차례`, '#5d4037');
      this._later(() => this._newRound(next), 1400);
    }
  },

  _gameOver() {
    this.phase = 'gameover';
    const win = this.playerScore > this.oppScore;
    const winnerName = win ? this._name('player') : this._name('opponent');
    if (this.mode === '2p') {
      this._setBanner(`${winnerName} 승리! 🏆  ${this.playerScore} : ${this.oppScore}`, '#2e7d32', true);
      this._playWin();
    } else {
      this._setBanner(win ? `승리! 🏆  ${this.playerScore} : ${this.oppScore}` : `패배...  ${this.playerScore} : ${this.oppScore}`, win ? '#2e7d32' : '#c0392b', true);
      win ? this._playWin() : this._playLose();
    }
    this._updateHUD();
  },

  // ── 입력 ─────────────────────────────────
  _bindEvents(canvas) {
    const scale = () => {
      const r = canvas.getBoundingClientRect();
      return { sx: canvas.width / r.width, sy: canvas.height / r.height, r };
    };

    this._handlers.down = (e) => {
      const { sx, sy, r } = scale();
      const mx = (e.clientX - r.left) * sx;
      const my = (e.clientY - r.top) * sy;

      // 모드 선택 메뉴 클릭
      if (this.phase === 'menu') {
        for (const b of this.menuButtons) {
          if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) { this._startMode(b.mode); break; }
        }
        return;
      }
      // 게임 종료 후 화면 클릭 시 재시작
      if (this.phase === 'gameover') { this.reset(); return; }

      if (this.phase !== 'aim' || this.attackUsed) return;
      if (my < this.H * 0.45) {
        this.isDragging = true;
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
        if (this.phase === 'aim' && !this.attackUsed && my < this.H * 0.45) {
          const hoverY = Math.max(my, 30);
          Matter.Body.setPosition(this.attackBody, { x: mx, y: hoverY });
          Matter.Body.setAngle(this.attackBody, 0);
          Matter.Body.setVelocity(this.attackBody, { x: 0, y: 0 });
          Matter.Body.setAngularVelocity(this.attackBody, 0);
        }
        return;
      }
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

      const speed = Math.min(dist * 0.30, 50);
      this.phase = 'flying';
      this._throw((dx / dist) * speed, (dy / dist) * speed, (Math.random() - 0.5) * 0.15);
    };

    canvas.addEventListener('mousedown', this._handlers.down);
    canvas.addEventListener('mousemove', this._handlers.move);
    canvas.addEventListener('mouseup', this._handlers.up);
  },

  // ── 표시 ─────────────────────────────────
  _setBanner(text, color, sticky) {
    this.banner = { text, color: color || '#333', sticky: !!sticky, t: Date.now() };
  },

  _updateHUD() {
    const el = document.getElementById('score-display');
    if (!el) return;
    if (this.phase === 'menu' || !this.mode) { el.textContent = '모드를 선택하세요 (혼자 하기 / 둘이 하기)'; return; }
    el.textContent = `${this._name('player')} ${this.playerScore} : ${this.oppScore} ${this._name('opponent')}  ·  먼저 ${this.goal}장`;
  },

  _spawnParticles(x, y) {
    for (let i = 0; i < 16; i++) {
      this.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 9,
        vy: -Math.random() * 9 - 2,
        life: 1, color: ['#f39c12', '#ffd54f', '#fff'][i % 3]
      });
    }
  },

  _drawDdakkji(ctx, body, baseColor) {
    if (!body) return;
    ctx.save();
    ctx.translate(body.position.x, body.position.y);
    ctx.rotate(body.angle);
    const w = 140, h = 20;
    ctx.fillStyle = baseColor;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 6); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 6); ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-w / 2, 0, w, h / 2);
    ctx.restore();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, 6); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 20, -h / 2); ctx.lineTo(w / 2 - 20, h / 2);
    ctx.moveTo(w / 2 - 20, -h / 2); ctx.lineTo(-w / 2 + 20, h / 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '14px OngleipKonkon, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('⭐', 0, -4);
    ctx.restore();
  },

  _registerAfterRender() {
    this._afterFn = () => {
      const ctx = this.render.context;
      const W = this.W, H = this.H, { cx, floorY } = this.metrics;

      // 화면 흔들림
      let ox = 0, oy = 0;
      if (this.shake > 0) {
        ox = (Math.random() * 2 - 1) * this.shake;
        oy = (Math.random() * 2 - 1) * this.shake;
        this.shake *= 0.85; if (this.shake < 0.5) this.shake = 0;
      }
      ctx.save();
      ctx.translate(ox, oy);

      // 바닥
      ctx.fillStyle = '#bcaaa4';
      ctx.fillRect(0, floorY, W, H - floorY);
      ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, floorY); ctx.lineTo(W, floorY); ctx.stroke();

      // 딱지들
      this._drawDdakkji(ctx, this.target, '#1565c0');
      this._drawDdakkji(ctx, this.attackBody, this.attackColor);

      // 뒤집힘 표시
      if (this.target && Math.cos(this.target.angle) < 0) {
        ctx.save();
        ctx.translate(this.target.position.x, this.target.position.y - 42);
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.font = 'bold 26px OngleipKonkon, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText('✨ 뒤집힘!', 0, 0);
        ctx.restore();
      }

      // ── 조준 가이드 (내 차례) ──
      if (this.phase === 'aim') {
        // 1) 던지기 경계선: 이 선 위에서 잡고 당김
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.setLineDash([10, 8]); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(0, this.H * 0.45); ctx.lineTo(this.W, this.H * 0.45); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255,255,255,0.4)';
        ctx.font = '500 16px OngleipKonkon, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        ctx.fillText('↑ 이 선 위에서 딱지를 잡고 당기세요', 14, this.H * 0.45 - 6);
        ctx.restore();

        // 2) 바닥 딱지 가장자리 조준 힌트 (잘 뒤집히는 지점)
        if (this.target) {
          const tp = this.target.position;
          const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 250);
          ctx.save();
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          [-58, 58].forEach(off => {
            ctx.fillStyle = `rgba(229,57,53,${0.3 + pulse * 0.45})`;
            ctx.beginPath(); ctx.arc(tp.x + off, tp.y, 7, 0, Math.PI * 2); ctx.fill();
          });
          ctx.fillStyle = `rgba(255,255,255,${0.45 + pulse * 0.45})`;
          ctx.font = '600 16.5px OngleipKonkon, sans-serif';
          ctx.fillText('가장자리(●)를 노리면 잘 뒤집혀요', tp.x, tp.y + 34);
          ctx.restore();
        }

        // 3) 최대 당김 경계 링 (시작점 기준 — 여기까지 당기면 100%)
        const origin = (this.isDragging && this.dragStart) ? this.dragStart
          : (this.attackBody ? this.attackBody.position : null);
        if (origin) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.30)';
          ctx.setLineDash([6, 7]); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(origin.x, origin.y, this.MAX_PULL, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // 4) 드래그 중: 발사 방향 화살표 + 강도 게이지 + 각도
        if (this.isDragging && this.dragStart && this.currentMouse) {
          const x0 = this.attackBody.position.x, y0 = this.attackBody.position.y;
          const dx = this.dragStart.x - this.currentMouse.x;
          const dy = this.dragStart.y - this.currentMouse.y;
          const dist = Math.hypot(dx, dy);
          const power = Math.max(0, Math.min(dist / this.MAX_PULL, 1));
          const col = power > 0.8 ? '#e53935' : (power > 0.5 ? '#ffb300' : '#90caf9');

          if (dist > 6) {
            const nx = dx / dist, ny = dy / dist;
            const len = power * this.MAX_PULL * 1.2 + 30;
            ctx.save();
            ctx.strokeStyle = col; ctx.lineWidth = 4; ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + nx * len, y0 + ny * len); ctx.stroke();
            const ex2 = x0 + nx * len, ey2 = y0 + ny * len;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.moveTo(ex2 + nx * 16, ey2 + ny * 16);
            ctx.lineTo(ex2 - ny * 9, ey2 + nx * 9);
            ctx.lineTo(ex2 + ny * 9, ey2 - nx * 9);
            ctx.closePath(); ctx.fill();
            ctx.restore();
          }

          // 강도 게이지 (하단 중앙)
          const gw = 260, gh = 18, gx = cx - gw / 2, gy = this.H - 60;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.5)';
          ctx.beginPath(); ctx.roundRect(gx - 8, gy - 28, gw + 16, gh + 46, 10); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.15)';
          ctx.beginPath(); ctx.roundRect(gx, gy, gw, gh, 9); ctx.fill();
          ctx.fillStyle = 'rgba(102,187,106,0.30)';   // 적정 구간 50~100%
          ctx.beginPath(); ctx.roundRect(gx + gw * 0.5, gy, gw * 0.5, gh, 9); ctx.fill();
          ctx.fillStyle = col;
          ctx.beginPath(); ctx.roundRect(gx, gy, Math.max(gw * power, 8), gh, 9); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
          ctx.font = '700 17px OngleipKonkon, sans-serif'; ctx.textAlign = 'left';
          ctx.fillText(`강도 ${Math.round(power * 100)}%`, gx, gy - 15);
          const angDeg = Math.round(Math.atan2(dx, dy) * 180 / Math.PI); // 0° = 수직 아래로
          ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.fillText(`각도 ${angDeg > 0 ? '+' : ''}${angDeg}°`, gx + gw, gy - 15);
          ctx.restore();
        }
      }

      // 파티클
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx; p.y += p.vy; p.vy += 0.4; p.life -= 0.025;
        if (p.life <= 0) { this.particles.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(p.life, 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 5, 5);
      }
      ctx.globalAlpha = 1;

      // 조준 힌트
      if (this.phase === 'aim' && !this.attackUsed && !this.isDragging) {
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = '600 19.5px OngleipKonkon, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('딱지를 잡고 당겼다 놓아 내려치세요 — 멀리 당길수록 강해요!', cx, floorY - 230);
      }

      ctx.restore(); // 흔들림 종료

      // ── 고정 UI (흔들림 영향 X) ──
      // 스코어보드 (메뉴 화면에서는 숨김)
      if (this.phase !== 'menu') {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath(); ctx.roundRect(10, 10, 244, 40, 8); ctx.fill();
        ctx.font = '700 19px OngleipKonkon, sans-serif'; ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffcc80'; ctx.fillText(`${this._name('player')} ${this.playerScore}`, 22, 31);
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillText(':', 96, 30);
        ctx.fillStyle = '#ce93d8'; ctx.fillText(`${this.oppScore} ${this._name('opponent')}`, 110, 31);
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = '500 15px OngleipKonkon, sans-serif';
        ctx.fillText(`먼저 ${this.goal}장`, 188, 31);
        ctx.restore();
      }

      // 배너
      if (this.banner) {
        const age = Date.now() - this.banner.t;
        const alpha = this.banner.sticky ? 1 : Math.max(0, 1 - Math.max(0, age - 1100) / 500);
        if (alpha > 0) {
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.font = '700 27px OngleipKonkon, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          const tw = ctx.measureText(this.banner.text).width + 56;
          ctx.fillStyle = 'rgba(255,255,255,0.96)';
          ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, 64, tw, 48, 24); ctx.fill();
          ctx.fillStyle = this.banner.color;
          ctx.fillText(this.banner.text, W / 2, 89);
          ctx.restore();
        }
      }

      // 게임 종료 오버레이 — 세련된 카드
      if (this.phase === 'gameover') {
        const win = this.playerScore > this.oppScore;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
        ctx.fillRect(0, 0, W, H);

        const boxW = 300, boxH = 180, bx = W/2 - boxW/2, by = H/2 - boxH/2;
        ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 10;
        const grad = ctx.createLinearGradient(bx, by, bx, by + boxH);
        grad.addColorStop(0, win ? '#1b3a1b' : '#3a1b1b');
        grad.addColorStop(1, '#1a130a');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.roundRect(bx, by, boxW, boxH, 20); ctx.fill();
        ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

        ctx.strokeStyle = win ? 'rgba(100,220,100,0.45)' : 'rgba(220,80,80,0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(bx, by, boxW, boxH, 20); ctx.stroke();

        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = win ? '#a5d6a7' : '#ef9a9a';
        ctx.font = '800 45px OngleipKonkon, sans-serif';
        ctx.fillText(win ? '승리! 🏆' : '패배...', W/2, by + 62);
        ctx.fillStyle = '#f7efe0';
        ctx.font = '700 30px OngleipKonkon, sans-serif';
        ctx.fillText(`${this.playerScore} : ${this.oppScore}`, W/2, by + 108);
        ctx.fillStyle = 'rgba(247,239,224,0.4)';
        ctx.font = '500 16px OngleipKonkon, sans-serif';
        ctx.fillText('클릭하거나 ↺ 다시 하기로 재대결', W/2, by + 152);
        ctx.restore();
      }

      // 모드 선택 메뉴
      if (this.phase === 'menu') {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.58)';
        ctx.fillRect(0, 0, W, H);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f7efe0'; ctx.font = '800 43px OngleipKonkon, sans-serif';
        ctx.fillText('딱지치기 따먹기', cx, H * 0.26);
        ctx.fillStyle = 'rgba(247,239,224,0.6)'; ctx.font = '500 18px OngleipKonkon, sans-serif';
        ctx.fillText('먼저 3장을 따면 승리! 모드를 골라주세요', cx, H * 0.26 + 34);

        const bw = 200, bh = 100, gap = 24, by = H * 0.45;
        this.menuButtons = [
          { mode: '1p', x: cx - bw - gap / 2, y: by, w: bw, h: bh, title: '혼자 하기', sub: '동네 친구와 대결', color: '#f0a93c' },
          { mode: '2p', x: cx + gap / 2, y: by, w: bw, h: bh, title: '둘이 하기', sub: '서로 번갈아 대결', color: '#b07ad0' },
        ];
        this.menuButtons.forEach(b => {
          // 카드 배경 (에스프레소)
          ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 6;
          ctx.fillStyle = '#2a2018';
          ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 14); ctx.fill();
          ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
          ctx.strokeStyle = b.color; ctx.lineWidth = 2;
          ctx.globalAlpha = 0.6;
          ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 14); ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.fillStyle = b.color; ctx.font = '800 28px OngleipKonkon, sans-serif';
          ctx.fillText(b.title, b.x + b.w / 2, b.y + 42);
          ctx.fillStyle = 'rgba(247,239,224,0.55)'; ctx.font = '500 17px OngleipKonkon, sans-serif';
          ctx.fillText(b.sub, b.x + b.w / 2, b.y + 72);
        });
        ctx.restore();
      }
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  // ── 사운드 ───────────────────────────────
  _playSlam() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.09, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.45, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.09);
    src.connect(lp); lp.connect(g); g.connect(ctx.destination);
    src.start(); src.stop(ctx.currentTime + 0.1);
  },

  _playFlip() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(990, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.25, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.18);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.2);
  },

  _playWin() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    [523, 659, 784, 1047].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.1;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.22);
    });
  },

  _playLose() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    [392, 330, 262].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.13;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.24);
    });
  },

  // ── 타이머/생명주기 ───────────────────────
  _later(fn, ms) {
    const id = setTimeout(() => { if (!this._dead) fn(); }, ms);
    this._timers.push(id);
    return id;
  },

  _clearTimers() {
    this._timers.forEach(clearTimeout);
    this._timers = [];
  },

  reset() {
    this._clearTimers();
    this.mode = null;
    this.playerScore = 0; this.oppScore = 0;
    this.particles = []; this.shake = 0; this.banner = null;
    this.target = null; this.attackBody = null;
    this.isDragging = false; this.dragStart = null; this.currentMouse = null;
    if (this.engine) this._buildWalls();   // 월드 비우고 벽만 재생성 → 메뉴로
    this.phase = 'menu'; this.menuButtons = [];
    this._updateHUD();
  },

  cleanup() {
    this._dead = true;
    this._clearTimers();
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
