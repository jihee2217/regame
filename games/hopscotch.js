/* ── 사방치기 (HopscotchGame) ────────────
   1) 던지기: 아래에서 당겨 돌을 포물선으로 "던져" 목표 칸에 넣는다 (로브).
   2) 깽깽이: 성공하면 균형 막대 타이밍에 맞춰 Space(또는 탭)로 한 칸씩
      깽깽이로 코스를 오르내린다. 돌 칸은 건너뛰고, 끝까지 갔다 돌아와
      돌을 주워 베이스로 복귀하면 그 칸 통과. 1→7칸 모두 클리어하면 승리.
   ─────────────────────────────────────────── */
const HopscotchGame = {
  engine: null, render: null, runner: null,
  W: 0, H: 0,
  GRID: [], STATIONS: [], spawnPos: { x: 0, y: 0 },
  currentTarget: 0,            // 이번에 넣을 칸 (0..6 = 1번~7번)
  phase: 'aim',                // aim | lob | judge | hop | win
  lastResultMsg: null, lastResultColor: null,

  // 던지기(조준/로브)
  isDragging: false, dragStart: null, currentMouse: null,
  stone: { x: 0, y: 0, z: 0, angle: 0, carried: false },
  lob: null,                   // { from, to, dur, t0, peak }

  // 깽깽이
  hop: null,                   // 깽깽이 진행 상태
  _handlers: {}, _afterFn: null,

  config: {
    title: '사방치기',
    instruction: '아래 점선 밑에서 돌을 잡고 던질 방향(위쪽 칸)으로 끌었다 놓으세요. 멀리 끌수록 멀리 날아갑니다(착지 지점 링 참고). 성공하면 Space(또는 탭)로 깽깽이! 균형 막대가 초록일 때 눌러 한 칸씩 뛰어, 끝까지 갔다 돌아와 돌을 주워오면 통과!',
  },

  init(canvas) {
    const { Engine, Render, Runner } = Matter;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.W = W; this.H = H;

    // 위에서 내려다보는 화면 — 물리 엔진은 렌더 루프/타이밍 용도로만 유지
    this.engine = Engine.create({ gravity: { x: 0, y: 0 } });
    this.render = Render.create({
      canvas, engine: this.engine,
      options: { width: W, height: H, wireframes: false, background: '#b0a890' }
    });
    this.runner = Runner.create();
    Matter.Runner.run(this.runner, this.engine);
    Matter.Render.run(this.render);

    this.currentTarget = 0;
    this._buildGrid();
    this._toAim();
    this._bindEvents(canvas);
    this._registerAfterRender();
    this._updateDisplay();
  },

  _buildGrid() {
    const W = this.W, H = this.H, cx = W / 2;
    const gw = Math.round(W * 0.085), gh = Math.round(H * 0.13);
    this.GRID = [
      { x: cx,            y: H * 0.74, w: gw, h: gh, label: '1' }, // 0
      { x: cx - gw*0.55,  y: H * 0.60, w: gw, h: gh, label: '2' }, // 1
      { x: cx + gw*0.55,  y: H * 0.60, w: gw, h: gh, label: '3' }, // 2
      { x: cx,            y: H * 0.46, w: gw, h: gh, label: '4' }, // 3
      { x: cx - gw*0.55,  y: H * 0.32, w: gw, h: gh, label: '5' }, // 4
      { x: cx + gw*0.55,  y: H * 0.32, w: gw, h: gh, label: '6' }, // 5
      { x: cx,            y: H * 0.18, w: gw, h: Math.round(gh*0.85), label: '7' }, // 6
    ];
    this.spawnPos = { x: cx, y: H - 35 };
    // 깽깽이 정거장(아래→위): 0=베이스, 1=[1], 2=[2,3], 3=[4], 4=[5,6], 5=[7]
    this.STATIONS = [
      { cells: [] },        // base
      { cells: [0] },
      { cells: [1, 2] },
      { cells: [3] },
      { cells: [4, 5] },
      { cells: [6] },
    ];
  },

  // ── 던지기(조준/로브) ─────────────────────
  _toAim() {
    this.phase = 'aim';
    this.isDragging = false;
    this.dragStart = null; this.currentMouse = null;
    this.lob = null; this.hop = null;
    this.stone = { x: this.spawnPos.x, y: this.spawnPos.y, z: 0, angle: 0, carried: false };
  },

  _aimLanding() {
    // 던질 방향으로 끌면(플릭) 그 방향·거리만큼 날아간다 — 위쪽 공간을 활용
    if (!this.dragStart || !this.currentMouse) return null;
    const dx = this.currentMouse.x - this.dragStart.x;
    const dy = this.currentMouse.y - this.dragStart.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 8) return null;
    const reach = Math.min(dist * 2.0, this.H * 0.9);
    const nx = dx / dist, ny = dy / dist;
    return { x: this.dragStart.x + nx * reach, y: this.dragStart.y + ny * reach, reach };
  },

  _bindEvents(canvas) {
    const scale = () => {
      const r = canvas.getBoundingClientRect();
      return { sx: canvas.width / r.width, sy: canvas.height / r.height, r };
    };
    const toLocal = (e) => {
      const { sx, sy, r } = scale();
      return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
    };

    this._handlers.down = (e) => {
      const p = toLocal(e);
      if (this.phase === 'hop') { this._hopPress(); return; }   // 탭으로도 깽깽이
      if (this.phase !== 'aim') return;
      if (p.y > this.H * 0.80) {
        this.isDragging = true;
        this.stone.x = p.x; this.stone.y = p.y; this.stone.z = 0;
        this.dragStart = { x: p.x, y: p.y };
        this.currentMouse = { x: p.x, y: p.y };
      }
    };
    this._handlers.move = (e) => {
      const p = toLocal(e);
      if (this.phase === 'aim' && !this.isDragging && p.y > this.H * 0.80) {
        this.stone.x = p.x; this.stone.y = p.y;
        return;
      }
      if (this.isDragging) this.currentMouse = { x: p.x, y: p.y };
    };
    this._handlers.up = () => {
      if (!this.isDragging) return;
      this.isDragging = false;
      const land = this._aimLanding();
      if (!land) return;
      this._startLob(land);
    };
    canvas.addEventListener('mousedown', this._handlers.down);
    canvas.addEventListener('mousemove', this._handlers.move);
    canvas.addEventListener('mouseup', this._handlers.up);

    // 키보드: 깽깽이
    this._handlers.key = (e) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.key === ' ') {
        if (this.phase === 'hop') { e.preventDefault(); this._hopPress(); }
      }
    };
    document.addEventListener('keydown', this._handlers.key);
  },

  _startLob(land) {
    this.phase = 'lob';
    this.lastResultMsg = null;
    const from = { x: this.dragStart.x, y: this.dragStart.y };
    const dur = 0.45 + (land.reach / this.H) * 0.55;     // 멀수록 오래 체공
    this.lob = { from, to: { x: land.x, y: land.y }, dur, t0: performance.now() / 1000, peak: land.reach * 0.22 };
    this.stone.angle = 0;
    this._playThrow();
  },

  _stepLob() {
    const L = this.lob; if (!L) return;
    const t = Math.min(1, (performance.now() / 1000 - L.t0) / L.dur);
    this.stone.x = L.from.x + (L.to.x - L.from.x) * t;
    this.stone.y = L.from.y + (L.to.y - L.from.y) * t;
    this.stone.z = 4 * L.peak * t * (1 - t);            // 포물선 높이
    this.stone.angle = t * Math.PI * 1.2;
    if (t >= 1) {
      this.stone.z = 0; this.lob = null;
      this._playLand();
      this.phase = 'judge';
      setTimeout(() => this._judgeLanding(), 350);
    }
  },

  _judgeLanding() {
    const target = this.GRID[this.currentTarget];
    const inX = Math.abs(this.stone.x - target.x) < target.w / 2 - 9;
    const inY = Math.abs(this.stone.y - target.y) < target.h / 2 - 8;
    if (inX && inY) {
      // 칸에 정확히 안착 → 돌을 칸 중앙으로 살짝 정렬하고 깽깽이 시작
      this.stone.x = target.x; this.stone.y = target.y;
      this.lastResultMsg = '⭐ 명중! 이제 깽깽이 (Space/탭)';
      this.lastResultColor = '#66bb6a';
      this._playDing();
      this._updateDisplay();
      setTimeout(() => this._startHop(), 900);
    } else {
      this.lastResultMsg = '❌ 칸을 벗어났어요… 다시 던지세요!';
      this.lastResultColor = '#e53935';
      this._playMiss();
      setTimeout(() => { this.lastResultMsg = null; this._toAim(); }, 1400);
    }
  },

  // ── 깽깽이 ────────────────────────────────
  _startHop() {
    const stoneCell = this.currentTarget;
    const stoneStation = this._stationOfCell(stoneCell);
    const single = this.STATIONS[stoneStation].cells.length === 1;

    // 경로(정거장 인덱스): 베이스 위로 1..5, 다시 4..1, 베이스(0)
    let route = [1, 2, 3, 4, 5, 4, 3, 2, 1, 0];
    // 돌이 외발 칸이면 그 정거장은 밟지 못함 → 경로에서 제외(leap)
    if (single) route = route.filter(s => s !== stoneStation);

    this.hop = {
      route, idx: 0,
      stoneStation, single,
      pickupStation: stoneStation - 1,   // 돌아오는 길에 이 칸에서 줍는다
      pickedUp: false,
      pos: this._stationPos(0, stoneCell), // 캐릭터 현재 위치
      anim: null,                          // 점프 애니메이션
      meter: 0, meterDir: 1, strikes: 0,
      passedTop: false,
      foot: 'R',
    };
    this.phase = 'hop';
    this.lastResultMsg = '균형 막대가 초록일 때 Space! (한 칸씩 깽깽이)';
    this.lastResultColor = '#1565c0';
  },

  _stationOfCell(cell) {
    for (let s = 0; s < this.STATIONS.length; s++) {
      if (this.STATIONS[s].cells.includes(cell)) return s;
    }
    return 0;
  },

  _stationPos(stationIdx, stoneCell) {
    const st = this.STATIONS[stationIdx];
    if (stationIdx === 0) return { x: this.spawnPos.x, y: this.spawnPos.y - 4 };
    if (st.cells.length === 1) {
      const g = this.GRID[st.cells[0]];
      return { x: g.x, y: g.y };
    }
    // 두 칸 줄: 돌이 한쪽에 있으면 반대쪽(외발), 아니면 가운데(양발)
    const [a, b] = st.cells;
    if (stoneCell === a) return { x: this.GRID[b].x, y: this.GRID[b].y };
    if (stoneCell === b) return { x: this.GRID[a].x, y: this.GRID[a].y };
    return { x: (this.GRID[a].x + this.GRID[b].x) / 2, y: (this.GRID[a].y + this.GRID[b].y) / 2 };
  },

  _hopPress() {
    const h = this.hop;
    if (!h || h.anim) return;                  // 점프 중엔 무시
    // 균형 판정: 막대 중앙(초록)에서 눌러야 깔끔하게 착지
    const m = h.meter;
    const inGreen = m > 0.34 && m < 0.66;
    const inYellow = m > 0.20 && m < 0.80;
    if (inGreen) {
      h.strikes = 0;
      this._advanceHop();
    } else if (inYellow) {
      h.strikes++;
      this._playMiss();
      if (h.strikes >= 2) { this._hopFoul('비틀…'); return; }
      this.lastResultMsg = '휘청! 한 번 더 삐끗하면 넘어져요';
      this.lastResultColor = '#fb8c00';
    } else {
      this._hopFoul('꽈당! 발을 헛디뎠어요');
    }
  },

  _advanceHop() {
    const h = this.hop;
    const nextIdx = h.idx + 1;
    if (nextIdx >= h.route.length) {
      // 베이스 복귀 = 라운드 완료
      this._hopComplete();
      return;
    }
    const fromStation = h.route[h.idx];
    const toStation = h.route[nextIdx];
    if (fromStation === 5) h.passedTop = true;   // 꼭대기 찍고 내려오기 시작
    const from = h.pos;
    const to = this._stationPos(toStation, this.currentTarget);
    h.anim = { from, to, t0: performance.now() / 1000, dur: 0.32 };
    h.idx = nextIdx;
    h.foot = h.foot === 'R' ? 'L' : 'R';
    this._playHopSound();

    // 돌아오는 길에 줍는 칸에 도착하면 줍기
    if (h.passedTop && !h.pickedUp && toStation === h.pickupStation) {
      h.pickedUp = true;
      this.stone.carried = true;
      this.lastResultMsg = '돌을 주웠어요! 베이스로 복귀하세요';
      this.lastResultColor = '#66bb6a';
      this._playDing();
    }
  },

  _stepHop() {
    const h = this.hop; if (!h) return;
    // 점프 애니메이션
    if (h.anim) {
      const a = h.anim;
      const t = Math.min(1, (performance.now() / 1000 - a.t0) / a.dur);
      h.pos = { x: a.from.x + (a.to.x - a.from.x) * t, y: a.from.y + (a.to.y - a.from.y) * t };
      h.hopZ = Math.sin(t * Math.PI) * 26;
      // 돌을 들고 있으면 같이 이동
      if (this.stone.carried) { this.stone.x = h.pos.x; this.stone.y = h.pos.y; }
      if (t >= 1) { h.anim = null; h.hopZ = 0; }
      return;
    }
    // 대기 중: 균형 막대 좌우 왕복 (난이도: 위로 갈수록 빠르게)
    const speed = 1.1 + h.idx * 0.06;
    h.meter += h.meterDir * speed / 60;
    if (h.meter > 1) { h.meter = 1; h.meterDir = -1; }
    else if (h.meter < 0) { h.meter = 0; h.meterDir = 1; }
  },

  _hopComplete() {
    this.hop = null;
    this.stone.carried = false;
    this.currentTarget++;
    this._playWinSmall();
    if (this.currentTarget >= this.GRID.length) {
      this.phase = 'win';
      this.lastResultMsg = '🎉 사방치기 완성! 모든 칸 통과!';
      this.lastResultColor = '#8e24aa';
      this._playWin();
    } else {
      this.lastResultMsg = `⭐ ${this.currentTarget}칸 통과! 다음은 ${this.GRID[this.currentTarget].label}번`;
      this.lastResultColor = '#66bb6a';
      setTimeout(() => { this.lastResultMsg = null; this._toAim(); }, 1400);
    }
    this._updateDisplay();
  },

  _hopFoul(msg) {
    this._playMiss();
    this.lastResultMsg = '❌ ' + msg + ' — 이 칸 다시!';
    this.lastResultColor = '#e53935';
    this.hop = null;
    this.stone.carried = false;
    setTimeout(() => { this.lastResultMsg = null; this._toAim(); }, 1500);
  },

  _updateDisplay() {
    const el = document.getElementById('score-display');
    if (!el) return;
    const total = this.GRID.length;
    if (this.currentTarget >= total) el.textContent = '🎉 성공! 모든 칸을 클리어했습니다!';
    else el.textContent = `진행: ${this.currentTarget}/${total}  |  목표: ${this.GRID[this.currentTarget].label}번 칸`;
  },

  // ── 렌더 ─────────────────────────────────
  _registerAfterRender() {
    this._afterFn = () => {
      if (this.phase === 'lob') this._stepLob();
      if (this.phase === 'hop') this._stepHop();
      this._draw();
    };
    Matter.Events.on(this.render, 'afterRender', this._afterFn);
  },

  _draw() {
    const ctx = this.render.context;
    const W = this.W, H = this.H;

    // 그리드
    this.GRID.forEach((g, i) => {
      const isTarget = (this.phase === 'aim' || this.phase === 'lob' || this.phase === 'judge') && i === this.currentTarget;
      const isPast = i < this.currentTarget;
      const hasStone = this.phase === 'hop' && this.hop && i === this.currentTarget && !this.stone.carried;
      ctx.save();
      ctx.strokeStyle = isTarget ? '#e53935' : hasStone ? '#fb8c00' : (isPast ? '#66bb6a' : 'rgba(255,255,255,0.45)');
      ctx.lineWidth = isTarget || hasStone ? 3 : 2;
      ctx.fillStyle = isTarget ? 'rgba(229,57,53,0.12)'
        : hasStone ? 'rgba(251,140,0,0.15)'
        : (isPast ? 'rgba(102,187,106,0.15)' : 'rgba(255,255,255,0.06)');
      ctx.beginPath();
      ctx.rect(g.x - g.w / 2, g.y - g.h / 2, g.w, g.h);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = isTarget ? '#e53935' : (isPast ? '#66bb6a' : 'rgba(255,255,255,0.7)');
      ctx.font = `${isTarget ? 700 : 600} ${isTarget ? 28 : 22}px OngleipKonkon, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(g.label, g.x, g.y);
      if (isPast) { ctx.font = 'bold 19px OngleipKonkon, sans-serif'; ctx.fillStyle = '#66bb6a'; ctx.fillText('✓', g.x + g.w / 2 - 11, g.y - g.h / 2 + 14); }
      ctx.restore();
    });

    // 목표 화살표 (조준 단계)
    if (this.phase === 'aim' && this.currentTarget < this.GRID.length) {
      const g = this.GRID[this.currentTarget];
      ctx.save();
      ctx.fillStyle = '#e53935'; ctx.font = 'bold 22px OngleipKonkon, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('▼', g.x, g.y - g.h / 2 - 14 + Math.sin(Date.now() / 150) * 4);
      ctx.restore();
    }

    // 투척선
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.setLineDash([10, 10]); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, H * 0.80); ctx.lineTo(W, H * 0.80); ctx.stroke();
    ctx.restore();

    // 조준: 착지 예측 + 당김선
    if (this.phase === 'aim' && this.isDragging) {
      const land = this._aimLanding();
      if (land) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.setLineDash([4, 6]);
        ctx.beginPath(); ctx.moveTo(this.stone.x, this.stone.y); ctx.lineTo(land.x, land.y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = '#ffe082'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(land.x, land.y, 16, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(land.x - 7, land.y); ctx.lineTo(land.x + 7, land.y);
        ctx.moveTo(land.x, land.y - 7); ctx.lineTo(land.x, land.y + 7); ctx.stroke();
        ctx.restore();
      }
    }

    // 돌 (들고 있지 않을 때만 따로 그림 — z높이/그림자)
    if (!this.stone.carried) this._drawStone(ctx);

    // 깽깽이 캐릭터
    if (this.phase === 'hop' && this.hop) this._drawHopper(ctx);

    // 균형 막대
    if (this.phase === 'hop' && this.hop && !this.hop.anim) this._drawMeter(ctx);

    // 결과 메시지
    if (this.lastResultMsg) {
      ctx.save();
      ctx.font = 'bold 24px OngleipKonkon, sans-serif';
      const tw = ctx.measureText(this.lastResultMsg).width + 70;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, H * 0.06, tw, 46, 8); ctx.fill();
      ctx.fillStyle = this.lastResultColor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(this.lastResultMsg, W / 2, H * 0.06 + 23);
      ctx.restore();
    }
  },

  _drawStone(ctx) {
    const s = this.stone;
    // 그림자 (지면)
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    const sc = 1 - Math.min(s.z, 60) / 60 * 0.3;
    ctx.beginPath();
    ctx.ellipse(s.x, s.y, 18 * sc, 9 * sc, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // 돌 본체 (z만큼 위로)
    ctx.save();
    ctx.translate(s.x, s.y - s.z);
    ctx.rotate(s.angle);
    const up = 1 + Math.min(s.z, 60) / 60 * 0.25;
    ctx.scale(up, up);
    ctx.fillStyle = '#8a8070';
    ctx.beginPath(); ctx.roundRect(-19, -12, 38, 24, 6); ctx.fill();
    ctx.strokeStyle = '#5d554a'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.beginPath(); ctx.arc(-7, -4, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(6, 4, 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },

  _drawHopper(ctx) {
    const h = this.hop;
    const x = h.pos.x, y = h.pos.y, z = h.hopZ || 0;
    ctx.save();
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(x, y + 12, 13, 6, 0, 0, Math.PI * 2); ctx.fill();
    // 들고 있는 돌
    if (this.stone.carried) {
      ctx.fillStyle = '#8a8070';
      ctx.beginPath(); ctx.roundRect(x + 8, y - z - 6, 16, 11, 3); ctx.fill();
      ctx.strokeStyle = '#5d554a'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    const cy = y - z;
    // 다리 (외발 깽깽이)
    ctx.strokeStyle = '#3a3530'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, cy + 2); ctx.lineTo(x + (h.foot === 'R' ? 4 : -4), cy + 14); ctx.stroke();
    // 접은 다리
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, cy + 2); ctx.lineTo(x + (h.foot === 'R' ? -6 : 6), cy + 7); ctx.stroke();
    // 몸통
    ctx.strokeStyle = '#e0532f'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(x, cy - 12); ctx.lineTo(x, cy + 2); ctx.stroke();
    // 팔(균형)
    ctx.strokeStyle = '#3a3530'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, cy - 8); ctx.lineTo(x - 11, cy - 12);
    ctx.moveTo(x, cy - 8); ctx.lineTo(x + 11, cy - 12); ctx.stroke();
    // 머리
    ctx.fillStyle = '#f0c5a0';
    ctx.beginPath(); ctx.arc(x, cy - 18, 7, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  },

  _drawMeter(ctx) {
    const h = this.hop;
    const W = this.W, bw = Math.min(280, W * 0.4), bh = 16;
    const bx = W / 2 - bw / 2, by = this.H - 46;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.roundRect(bx - 8, by - 8, bw + 16, bh + 16, 8); ctx.fill();
    // 구간
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.fillStyle = 'rgba(251,140,0,0.5)';
    ctx.fillRect(bx + bw * 0.20, by, bw * 0.60, bh);
    ctx.fillStyle = 'rgba(102,187,106,0.85)';
    ctx.fillRect(bx + bw * 0.34, by, bw * 0.32, bh);
    // 마커
    const mx = bx + bw * h.meter;
    ctx.fillStyle = 'white';
    ctx.fillRect(mx - 2.5, by - 5, 5, bh + 10);
    // 라벨
    ctx.fillStyle = 'white'; ctx.font = '600 16px OngleipKonkon, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText('초록일 때 Space / 탭', W / 2, by - 14);
    ctx.restore();
  },

  // ── 사운드 ───────────────────────────────
  _playThrow() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.18, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1200; bp.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.16, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
    src.connect(bp); bp.connect(g); g.connect(ctx.destination);
    src.start(); src.stop(ctx.currentTime + 0.19);
  },
  _playLand() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(110, ctx.currentTime + 0.07);
    g.gain.setValueAtTime(0.24, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.11);
  },
  _playHopSound() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(660, ctx.currentTime + 0.08);
    g.gain.setValueAtTime(0.14, ctx.currentTime);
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
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.22);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.24);
  },
  _playWinSmall() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    [659, 988].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.08;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.2, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.18);
    });
  },
  _playMiss() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(200, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(85, ctx.currentTime + 0.25);
    g.gain.setValueAtTime(0.2, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.28);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.3);
  },
  _playWin() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    [523, 659, 784, 1047].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.1;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.2);
    });
  },

  reset() {
    this.currentTarget = 0;
    this.lastResultMsg = null;
    this._buildGrid();
    this._toAim();
    this._updateDisplay();
  },

  cleanup() {
    const canvas = document.getElementById('game-canvas');
    if (canvas) {
      canvas.removeEventListener('mousedown', this._handlers.down);
      canvas.removeEventListener('mousemove', this._handlers.move);
      canvas.removeEventListener('mouseup', this._handlers.up);
    }
    if (this._handlers.key) document.removeEventListener('keydown', this._handlers.key);
    if (this._afterFn && this.render) Matter.Events.off(this.render, 'afterRender', this._afterFn);
    if (this.runner) Matter.Runner.stop(this.runner);
    if (this.render) Matter.Render.stop(this.render);
    if (this.engine) Matter.Engine.clear(this.engine);
    this.engine = null; this.render = null; this.runner = null;
  }
};
