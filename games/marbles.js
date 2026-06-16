/* ── 구슬치기 (MarblesGame) ──────────────
   1:1 따먹기 대결 (vs AI / 2P)
   - 원 안의 구슬을 흰 구슬(슈터)로 쳐서 원 밖으로 내보내면 따먹음
   - 한 개라도 쳐내면 콤보로 한 번 더, 못 쳐내면 상대 차례
   - 먼저 과반을 따거나, 원이 비었을 때 더 많이 가진 쪽이 승리
   ─────────────────────────────────────────── */
const MarblesGame = {
  engine: null, render: null, runner: null,
  shooter: null, shooterColor: '#64b5f6', marbles: [],
  mode: null, turn: 'player', phase: 'menu',
  playerScore: 0, oppScore: 0, total: 7,
  aiming: false, aimStart: null, aimCurrent: null, fired: false,
  particles: [], banner: null, menuButtons: [],
  MAX_PULL: 150,
  RING: { x: 350, y: 220, r: 115 },
  _handlers: {}, _afterFn: null, _collFn: null, _timers: [], _dead: false, _lastClink: 0,

  config: {
    title: '구슬치기 — 따먹기 한판',
    instruction: '모드(혼자 하기/둘이 하기)를 고르세요. 내 차례에 흰 구슬을 드래그해 원 안의 구슬을 밖으로 쳐내면 따먹습니다. 쳐내면 한 번 더, 먼저 과반을 따면 승리!',
  },

  init(canvas) {
    const { Engine, Render, Runner } = Matter;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.W = W; this.H = H;
    this.RING = { x: W / 2, y: H * 0.46, r: Math.min(W, H) * 0.24 };

    this.engine = Engine.create({ gravity: { x: 0, y: 0 } });
    this.render = Render.create({
      canvas, engine: this.engine,
      options: { width: W, height: H, wireframes: false, background: '#d4c090' }
    });
    this.runner = Runner.create();
    Matter.Runner.run(this.runner, this.engine);
    Matter.Render.run(this.render);

    this._dead = false;
    this.mode = null; this.phase = 'menu'; this.menuButtons = [];
    this.playerScore = 0; this.oppScore = 0;
    this.marbles = []; this.shooter = null;
    this.particles = []; this.banner = null; this._timers = [];

    this._buildWalls();
    this._bindEvents(canvas);
    this._registerAfterRender();
    this._registerCollisions();
    this._updateHUD();
  },

  _buildWalls() {
    const { Bodies, Composite } = Matter;
    const W = this.W, H = this.H;
    Composite.add(this.engine.world, [
      Bodies.rectangle(W / 2, -20, W, 40, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(W / 2, H + 20, W, 40, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(-20, H / 2, 40, H, { isStatic: true, render: { visible: false } }),
      Bodies.rectangle(W + 20, H / 2, 40, H, { isStatic: true, render: { visible: false } }),
    ]);
  },

  // ── 모드/라운드 ───────────────────────────
  _name(turn) {
    if (this.mode === '2p') return turn === 'player' ? '철수' : '영희';
    return turn === 'player' ? '나' : '동네 친구';
  },

  _startMode(mode) {
    this.mode = mode;
    this.playerScore = 0; this.oppScore = 0;
    this.banner = null; this.particles = [];
    this._spawnMarbles();
    this._newRound('player');
  },

  _spawnMarbles() {
    const { Bodies, Composite } = Matter;
    const { x: cx, y: cy, r: cr } = this.RING;
    const cols = ['#e53935', '#42a5f5', '#66bb6a', '#ffa726', '#ab47bc', '#26c6da', '#ef5350'];
    // 한 방에 무리가 통째로 쓸려나가지 않도록, 구슬을 원 안에 흩뿌린다
    // (중심 1 + 중간 고리 3 + 바깥 고리 3) — 매 판 회전/지터로 배치를 달리한다
    const ringPts = [
      { r: 0, a: 0 },
      { r: 0.42, a: 1.2 }, { r: 0.42, a: 3.3 }, { r: 0.42, a: 5.4 },
      { r: 0.72, a: 0.2 }, { r: 0.72, a: 2.3 }, { r: 0.72, a: 4.4 },
    ];
    const rot = Math.random() * Math.PI * 2;
    const pos = ringPts.map(p => {
      const rr = cr * p.r * (0.9 + Math.random() * 0.2);
      return { x: Math.cos(p.a + rot) * rr, y: Math.sin(p.a + rot) * rr };
    });
    this.total = pos.length;
    this.marbles = pos.map((p, i) => {
      const m = Bodies.circle(cx + p.x, cy + p.y, 14, {
        restitution: 0.6, friction: 0.003, frictionAir: 0.012,
        render: { fillStyle: cols[i % cols.length], strokeStyle: 'rgba(255,255,255,0.4)', lineWidth: 2 }
      });
      m.out = false;
      return m;
    });
    Composite.add(this.engine.world, this.marbles);
  },

  _newRound(turn) {
    if (this._dead) return;
    this.turn = turn;
    this._spawnShooter(turn);
    this.fired = false; this.aiming = false; this.aimStart = null; this.aimCurrent = null;

    const human = (turn === 'player') || (this.mode === '2p');
    if (human) {
      this.phase = 'aim';
      this._setBanner(`${this._name(turn)} 차례 — 구슬을 드래그해 쏘세요!`, turn === 'player' ? '#1565c0' : '#6a1b9a');
    } else {
      this.phase = 'ai-aim';
      this._setBanner('상대 차례', '#8e44ad');
      this._later(() => this._aiThrow(), 1100);
    }
    this._updateHUD();
  },

  _spawnShooter(turn) {
    const { Bodies, Composite } = Matter;
    if (this.shooter) Composite.remove(this.engine.world, this.shooter);
    this.shooterColor = turn === 'player' ? '#5c9eff' : '#ef5350';
    this.shooter = Bodies.circle(this.RING.x, this.H * 0.85, 16, {
      isStatic: true,
      render: { fillStyle: this.shooterColor, strokeStyle: '#fff', lineWidth: 3 }
    });
    Composite.add(this.engine.world, this.shooter);
  },

  _throw(vx, vy) {
    Matter.Body.setStatic(this.shooter, false);
    Object.assign(this.shooter, { restitution: 0.7, frictionAir: 0.006, friction: 0.002 });
    Matter.Body.setVelocity(this.shooter, { x: vx, y: vy });
    this.fired = true;
    this._playFire();
    this._later(() => this._resolve(), 2400);
  },

  _aiThrow() {
    if (this._dead || this.phase !== 'ai-aim') return;
    const remaining = this.marbles.filter(m => !m.out);
    if (!remaining.length) return;
    const c = this.RING;
    // 원 가장자리에 가장 가까운 구슬(쳐내기 쉬움)을 조준
    let target = remaining[0], best = -1;
    remaining.forEach(m => { const d = Math.hypot(m.position.x - c.x, m.position.y - c.y); if (d > best) { best = d; target = m; } });

    const s = this.shooter.position;
    let dx = target.position.x - s.x, dy = target.position.y - s.y;
    const dl = Math.hypot(dx, dy) || 1;
    const level = this.playerScore + this.oppScore;
    const noise = Math.max(0.05, 0.32 - level * 0.03);
    const ang = Math.atan2(dy, dx) + (Math.random() * 2 - 1) * noise;
    const speed = 16 + Math.random() * 4;
    this.phase = 'ai-flying';
    this._throw(Math.cos(ang) * speed, Math.sin(ang) * speed);
  },

  _resolve() {
    if (this._dead) return;
    const c = this.RING;
    let newlyOut = 0;
    this.marbles.forEach(m => {
      if (m.out) return;
      const d = Math.hypot(m.position.x - c.x, m.position.y - c.y);
      if (d > c.r + 12) {
        m.out = true; newlyOut++;
        if (this.turn === 'player') this.playerScore++; else this.oppScore++;
        this._spawnParticles(m.position.x, m.position.y, m.render.fillStyle);
        Matter.Composite.remove(this.engine.world, m);
      }
    });
    this._updateHUD();

    if (newlyOut > 0) { this._setBanner(`${this._name(this.turn)} ${newlyOut}개 따냈다! 한 번 더 🎯`, '#2e7d32'); this._playDing(); }
    else this._setBanner(`${this._name(this.turn)} 실패 — ${this._name(this.turn === 'player' ? 'opponent' : 'player')} 차례`, '#5d4037');

    if (this._checkEnd()) return;
    const next = newlyOut > 0 ? this.turn : (this.turn === 'player' ? 'opponent' : 'player');
    this._later(() => this._newRound(next), 1500);
  },

  _checkEnd() {
    const remaining = this.marbles.filter(m => !m.out).length;
    const clinch = Math.floor(this.total / 2) + 1;
    if (this.playerScore >= clinch || this.oppScore >= clinch || remaining === 0) { this._gameOver(); return true; }
    return false;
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

      if (this.phase === 'menu') {
        for (const b of this.menuButtons) {
          if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) { this._startMode(b.mode); break; }
        }
        return;
      }
      if (this.phase === 'gameover') { this.reset(); return; }

      if (this.phase !== 'aim' || this.fired) return;
      const { x, y } = this.shooter.position;
      if (Math.hypot(mx - x, my - y) < 70 || my > this.RING.y + this.RING.r) {
        this.aiming = true;
        this.aimStart = { x: mx, y: my };
        this.aimCurrent = { x: mx, y: my };
      }
    };

    this._handlers.move = (e) => {
      if (!this.aiming) return;
      const { sx, sy, r } = scale();
      this.aimCurrent = { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
    };

    this._handlers.up = (e) => {
      if (!this.aiming) return;
      this.aiming = false;
      const { sx, sy, r } = scale();
      const ex = (e.clientX - r.left) * sx;
      const ey = (e.clientY - r.top) * sy;
      const dx = this.aimStart.x - ex;
      const dy = this.aimStart.y - ey;
      const dist = Math.hypot(dx, dy);
      if (dist < 10) return;
      const speed = Math.min(dist * 0.16, 22);
      this.phase = 'flying';
      this._throw((dx / dist) * speed, (dy / dist) * speed);
    };

    canvas.addEventListener('mousedown', this._handlers.down);
    canvas.addEventListener('mousemove', this._handlers.move);
    canvas.addEventListener('mouseup', this._handlers.up);
  },

  _registerCollisions() {
    this._lastClink = 0;
    this._collFn = (evt) => {
      const now = performance.now();
      for (const pair of evt.pairs) {
        const a = pair.bodyA, b = pair.bodyB;
        const involves = this.marbles.includes(a) || this.marbles.includes(b) || a === this.shooter || b === this.shooter;
        if (!involves) continue;
        const rel = Math.hypot(a.velocity.x - b.velocity.x, a.velocity.y - b.velocity.y);
        if (rel > 2 && now - this._lastClink > 45) { this._lastClink = now; this._playClink(Math.min(rel / 20, 1)); }
      }
    };
    Matter.Events.on(this.engine, 'collisionStart', this._collFn);
  },

  // ── 표시 ─────────────────────────────────
  _setBanner(text, color, sticky) { this.banner = { text, color: color || '#333', sticky: !!sticky, t: Date.now() }; },

  _updateHUD() {
    const el = document.getElementById('score-display');
    if (!el) return;
    if (this.phase === 'menu' || !this.mode) { el.textContent = '모드를 선택하세요 (혼자 하기 / 둘이 하기)'; return; }
    el.textContent = `${this._name('player')} ${this.playerScore} : ${this.oppScore} ${this._name('opponent')}  ·  먼저 ${Math.floor(this.total / 2) + 1}개`;
  },

  _spawnParticles(x, y, color) {
    for (let i = 0; i < 14; i++) {
      this.particles.push({ x, y, vx: (Math.random() - 0.5) * 8, vy: (Math.random() - 0.5) * 8, life: 1, color: color || '#fff' });
    }
  },

  _registerAfterRender() {
    this._afterFn = () => {
      const ctx = this.render.context;
      const W = this.W, H = this.H, { x: cx, y: cy, r: cr } = this.RING;

      // 원 (땅에 그린 금)
      if (this.phase !== 'menu') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      // 구슬/슈터 하이라이트
      this.marbles.forEach(m => {
        if (m.out) return;
        ctx.save();
        ctx.beginPath(); ctx.arc(m.position.x - 4, m.position.y - 4, 5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill(); ctx.restore();
      });
      if (this.shooter) {
        ctx.save();
        ctx.beginPath(); ctx.arc(this.shooter.position.x - 5, this.shooter.position.y - 5, 6, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.fill(); ctx.restore();
      }

      // 파티클
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx; p.y += p.vy; p.vx *= 0.94; p.vy *= 0.94; p.life -= 0.025;
        if (p.life <= 0) { this.particles.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, 4, 4);
      }
      ctx.globalAlpha = 1;

      // 조준 가이드
      if (this.phase === 'aim' && this.shooter) {
        const origin = this.shooter.position;
        // 최대 당김 경계 링
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.setLineDash([6, 7]);
        ctx.beginPath(); ctx.arc(origin.x, origin.y, this.MAX_PULL, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]); ctx.restore();

        if (this.aiming && this.aimStart && this.aimCurrent) {
          const dx = this.aimStart.x - this.aimCurrent.x;
          const dy = this.aimStart.y - this.aimCurrent.y;
          const dist = Math.hypot(dx, dy);
          const power = Math.max(0, Math.min(dist / this.MAX_PULL, 1));
          const col = power > 0.8 ? '#e53935' : (power > 0.5 ? '#ffb300' : '#90caf9');
          if (dist > 6) {
            const nx = dx / dist, ny = dy / dist;
            const len = power * 260 + 30;
            ctx.save();
            ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.setLineDash([7, 6]);
            ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(origin.x + nx * len, origin.y + ny * len); ctx.stroke();
            ctx.setLineDash([]);
            const ax = origin.x + nx * len, ay = origin.y + ny * len;
            ctx.fillStyle = col;
            ctx.beginPath(); ctx.moveTo(ax + nx * 13, ay + ny * 13); ctx.lineTo(ax - ny * 8, ay + nx * 8); ctx.lineTo(ax + ny * 8, ay - nx * 8); ctx.closePath(); ctx.fill();
            ctx.restore();
          }
          // 강도 게이지
          const gw = 240, gh = 16, gx = cx - gw / 2, gy = H - 58;
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.roundRect(gx - 8, gy - 26, gw + 16, gh + 42, 10); ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.roundRect(gx, gy, gw, gh, 8); ctx.fill();
          ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(gx, gy, Math.max(gw * power, 6), gh, 8); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.font = '700 17px OngleipKonkon, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(`강도 ${Math.round(power * 100)}%`, gx, gy - 13);
          ctx.restore();
        } else {
          ctx.save();
          ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = '600 17px OngleipKonkon, sans-serif'; ctx.textAlign = 'center';
          ctx.fillText('구슬을 잡고 당겼다 놓으세요 — 멀리 당길수록 강하게', cx, H - 24);
          ctx.restore();
        }
      }

      // 스코어보드
      if (this.phase !== 'menu') {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.beginPath(); ctx.roundRect(10, 10, 250, 40, 8); ctx.fill();
        ctx.font = '700 19px OngleipKonkon, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        ctx.fillStyle = '#90caf9'; ctx.fillText(`${this._name('player')} ${this.playerScore}`, 22, 31);
        ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillText(':', 100, 30);
        ctx.fillStyle = '#ef9a9a'; ctx.fillText(`${this.oppScore} ${this._name('opponent')}`, 114, 31);
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.font = '500 15px OngleipKonkon, sans-serif';
        ctx.fillText(`먼저 ${Math.floor(this.total / 2) + 1}개`, 192, 31);
        ctx.restore();
      }

      // 배너
      if (this.banner) {
        const age = Date.now() - this.banner.t;
        const alpha = this.banner.sticky ? 1 : Math.max(0, 1 - Math.max(0, age - 1100) / 500);
        if (alpha > 0) {
          ctx.save(); ctx.globalAlpha = alpha;
          ctx.font = '700 26px OngleipKonkon, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          const tw = ctx.measureText(this.banner.text).width + 52;
          ctx.fillStyle = 'rgba(255,255,255,0.96)'; ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, 60, tw, 46, 23); ctx.fill();
          ctx.fillStyle = this.banner.color; ctx.fillText(this.banner.text, W / 2, 83);
          ctx.restore();
        }
      }

      // 게임 종료
      if (this.phase === 'gameover') {
        const win = this.playerScore > this.oppScore;
        ctx.save();
        ctx.fillStyle = 'rgba(10,12,25,0.55)'; ctx.fillRect(0, 0, W, H);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const winnerName = win ? this._name('player') : this._name('opponent');
        ctx.fillStyle = win ? '#a5d6a7' : '#ef9a9a';
        ctx.font = '800 53px OngleipKonkon, sans-serif';
        ctx.fillText(this.mode === '2p' ? `${winnerName} 승리! 🏆` : (win ? '승리! 🏆' : '패배...'), W / 2, H / 2 - 22);
        ctx.fillStyle = '#fff'; ctx.font = '700 32px OngleipKonkon, sans-serif';
        ctx.fillText(`${this.playerScore} : ${this.oppScore}`, W / 2, H / 2 + 18);
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '500 19px OngleipKonkon, sans-serif';
        ctx.fillText("화면을 누르거나 '다시 하기'로 재대결", W / 2, H / 2 + 52);
        ctx.restore();
      }

      // 모드 선택 메뉴
      if (this.phase === 'menu') {
        ctx.save();
        ctx.fillStyle = 'rgba(10,12,25,0.55)'; ctx.fillRect(0, 0, W, H);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fff'; ctx.font = '800 45px OngleipKonkon, sans-serif';
        ctx.fillText('구슬치기 따먹기', cx, H * 0.26);
        ctx.fillStyle = 'rgba(255,255,255,0.72)'; ctx.font = '500 20px OngleipKonkon, sans-serif';
        ctx.fillText(`원 안 ${this.total}개 중 과반을 먼저 따면 승리! 모드를 골라주세요`, cx, H * 0.26 + 36);

        const bw = 210, bh = 108, gap = 28, by = H * 0.45;
        this.menuButtons = [
          { mode: '1p', x: cx - bw - gap / 2, y: by, w: bw, h: bh, title: '혼자 하기', sub: '동네 친구와 대결', color: '#42a5f5' },
          { mode: '2p', x: cx + gap / 2, y: by, w: bw, h: bh, title: '둘이 하기', sub: '서로 번갈아 대결', color: '#ab47bc' },
        ];
        this.menuButtons.forEach(b => {
          ctx.fillStyle = 'rgba(255,255,255,0.97)'; ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 16); ctx.fill();
          ctx.strokeStyle = b.color; ctx.lineWidth = 3; ctx.stroke();
          ctx.fillStyle = b.color; ctx.font = '800 39px OngleipKonkon, sans-serif'; ctx.fillText(b.title, b.x + b.w / 2, b.y + 42);
          ctx.fillStyle = '#555'; ctx.font = '600 19px OngleipKonkon, sans-serif'; ctx.fillText(b.sub, b.x + b.w / 2, b.y + 76);
        });
        ctx.restore();
      }
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  // ── 사운드 ───────────────────────────────
  _playClink(intensity) {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'sine';
    const f = 1800 + Math.random() * 1200;
    osc.frequency.setValueAtTime(f, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(f * 0.6, ctx.currentTime + 0.08);
    g.gain.setValueAtTime(0.18 * intensity, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.13);
  },

  _playFire() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(420, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.08);
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.11);
  },

  _playDing() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1318, ctx.currentTime + 0.09);
    g.gain.setValueAtTime(0.22, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.22);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.24);
  },

  _playWin() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    [523, 659, 784, 1047].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.1;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22, t + 0.02);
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
      osc.type = 'sawtooth'; osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.24);
    });
  },

  // ── 타이머/생명주기 ───────────────────────
  _later(fn, ms) { const id = setTimeout(() => { if (!this._dead) fn(); }, ms); this._timers.push(id); return id; },
  _clearTimers() { this._timers.forEach(clearTimeout); this._timers = []; },

  reset() {
    this._clearTimers();
    this.mode = null;
    this.playerScore = 0; this.oppScore = 0;
    this.particles = []; this.banner = null;
    Matter.Composite.clear(this.engine.world, false);
    this._buildWalls();
    this.marbles = []; this.shooter = null;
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
    if (this._collFn && this.engine) Matter.Events.off(this.engine, 'collisionStart', this._collFn);
    if (this.runner) Matter.Runner.stop(this.runner);
    if (this.render) Matter.Render.stop(this.render);
    if (this.engine) Matter.Engine.clear(this.engine);
    this.engine = null; this.render = null; this.runner = null;
  }
};
