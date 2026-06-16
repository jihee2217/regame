/* ── 달고나 (DalgoonaGame) ─────────────────────────
   바늘로 모양 외곽선을 따라 떼어내는 트레이싱 게임 (3단계 진행).
   - 평평한 달고나 판에 별/동그라미/세모/우산 모양이 찍혀 있음
   - 바늘(마우스/터치)을 누른 채 외곽선을 따라 드래그하면 그 부분이 긁힘
   - 선을 벗어나 달고나 몸체를 긁으면 금이 가고 '목숨'이 깎임 → 0이면 실패
   - STAGE 1(쉬움) → 2(보통) → 3(어려움) 순으로, 갈수록 오차 허용↓·금↑·모양 복잡
   - 세 단계를 모두 통과하면 최종 성공 (Matter.js 미사용, 순수 Canvas 2D)
   ─────────────────────────────────────────────────── */
window.DalgoonaGame = {
  config: {
    title: '달고나 — 3단계 도전',
    instruction: '바늘을 누른 채 모양의 외곽선(점선)을 따라 떼어내세요! 선을 벗어나거나 너무 빨리 누르면 금이 가고 목숨이 깎입니다. 단계가 오를수록 더 정확하고 천천히! 3단계를 모두 통과하면 성공.'
  },

  // 단계별 난이도
  //  carveR   : 외곽선에 이만큼 가까우면 긁힘 (작을수록 정밀 요구)
  //  safeR    : 이 안이면 무탈, 넘어가면 벗어난 거리에 비례해 금
  //  offScale : 선을 벗어난 거리당 데미지
  //  maxSpeed : 이보다 빨리 그으면 과속 → 금 (작을수록 천천히 해야 함)
  //  speedScale: 과속 정도당 데미지
  //  start    : 시작 '목숨'(체력) 예산 — 작을수록 허용 실수 적음
  //  단계별로 고정된 모양 — 실루엣이 확실히 구분됨 (동그라미 → 별 → 우산)
  LEVELS: [
    { name: '쉬움',   shapes: ['circle'],   carveR: 18, safeR: 26, offScale: 0.06, maxSpeed: 40, speedScale: 0.02, dmgCap: 2.5, win: 0.93, scale: 1.00, start: 100 },
    { name: '보통',   shapes: ['star'],     carveR: 10, safeR: 11, offScale: 0.27, maxSpeed: 24, speedScale: 0.06, dmgCap: 5.0, win: 0.975, scale: 0.90, start: 78 },
    { name: '어려움', shapes: ['umbrella'], carveR: 8,  safeR: 8,  offScale: 0.40, maxSpeed: 18, speedScale: 0.08, dmgCap: 7.0, win: 0.99, scale: 0.88, start: 70 },
  ],

  canvas: null, ctx: null, raf: 0,
  W: 0, H: 0, cx: 0, cy: 0, R: 0, shapeR: 0,
  stage: 0,
  carveR: 16, safeR: 24, offScale: 0.1, maxSpeed: 24, speedScale: 0.08, dmgCap: 2.5, winRatio: 0.98,
  maxIntegrity: 100, warnUntil: 0,
  shapeType: 'star', shapeName: '별', levelName: '쉬움',
  points: [], total: 0, carvedCount: 0,
  integrity: 100,
  cracks: [], particles: [], specks: [],
  needle: { x: -100, y: -100 }, pressing: false, lastPos: null,
  state: 'playing',   // 'playing' | 'stageclear' | 'won' | 'lost'
  _handlers: {}, _timers: [], _lastTink: 0, _lastCrack: 0,

  SHAPE_NAMES: { star: '별', circle: '동그라미', triangle: '세모', umbrella: '우산' },

  init(canvas) {
    this.canvas = canvas;
    const wrap = canvas._wrapEl || canvas.parentElement;
    const W = wrap.clientWidth || 1200;
    const H = wrap.clientHeight || 700;
    canvas.width = W; canvas.height = H;
    this.ctx = canvas.getContext('2d');
    this.W = W; this.H = H;
    this.cx = W / 2; this.cy = H / 2;
    this.R = Math.min(W, H) * 0.34;

    this._timers = [];
    this.stage = 0;
    this._loadStage();
    this._bind(canvas);
    this._loop();
  },

  _loadStage() {
    const lv = this.LEVELS[this.stage];
    this.levelName = lv.name;
    this.carveR = lv.carveR; this.safeR = lv.safeR;
    this.offScale = lv.offScale; this.maxSpeed = lv.maxSpeed; this.speedScale = lv.speedScale;
    this.dmgCap = lv.dmgCap; this.winRatio = lv.win;
    this.shapeR = this.R * lv.scale;

    this.state = 'playing';
    this.carvedCount = 0;
    this.integrity = lv.start; this.maxIntegrity = lv.start;
    this.cracks = [];
    this.particles = [];
    this.pressing = false;
    this.lastPos = null;
    this.needle = { x: -100, y: -100 };

    // 단계별 모양 풀에서 랜덤
    this.shapeType = lv.shapes[Math.floor(Math.random() * lv.shapes.length)];
    this.shapeName = this.SHAPE_NAMES[this.shapeType];

    this.points = [];
    this._buildShape(this.shapeType).forEach(sub => {
      this._resample(sub.anchors, sub.closed).forEach(p => this.points.push(p));
    });
    this.total = this.points.length;

    // 달고나 표면 반점
    this.specks = [];
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * this.R * 0.95;
      this.specks.push({ x: this.cx + Math.cos(a) * r, y: this.cy + Math.sin(a) * r, s: Math.random() * 2 + 0.5, a: Math.random() * 0.25 });
    }

    this._updateScore();
    const el = document.getElementById('score-display');
    if (el) el.style.color = '';
  },

  // ── 모양 정의 ─────────────────────────────
  _buildShape(type) {
    const { cx, cy, shapeR: R } = this;
    if (type === 'circle') {
      const r = R * 0.62, a = [];
      for (let i = 0; i < 60; i++) { const t = i / 60 * Math.PI * 2; a.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r }); }
      return [{ anchors: a, closed: true }];
    }
    if (type === 'triangle') {
      const r = R * 0.74, a = [];
      for (let i = 0; i < 3; i++) { const t = -Math.PI / 2 + i * 2 * Math.PI / 3; a.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r }); }
      return [{ anchors: a, closed: true }];
    }
    if (type === 'umbrella') {
      // 손잡이에 두께를 줘 전체를 하나의 닫힌 외곽선으로 구성
      const rc = R * 0.64, base = cy - R * 0.04;   // 살짝 크게 + 중심을 아래로 내려 균형
      const hw = R * 0.05, L = R * 0.50, hr = R * 0.14;

      // 손잡이 중심선: 세로 → 갈고리(J)
      const CL = [];
      const vSteps = 7;
      for (let i = 1; i <= vSteps; i++) CL.push({ x: cx, y: base + L * (i / vSteps) });
      const hcx = cx + hr, hcy = base + L, aSteps = 12, a0 = Math.PI, a1 = -Math.PI / 3;
      for (let i = 1; i <= aSteps; i++) { const a = a0 + (a1 - a0) * (i / aSteps); CL.push({ x: hcx + Math.cos(a) * hr, y: hcy + Math.sin(a) * hr }); }

      // 중심선 ±hw 오프셋 → 양쪽 가장자리
      const right = [], left = [];
      for (let i = 0; i < CL.length; i++) {
        const prev = CL[Math.max(0, i - 1)], next = CL[Math.min(CL.length - 1, i + 1)];
        let tx = next.x - prev.x, ty = next.y - prev.y;
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const nx = ty, ny = -tx;
        right.push({ x: CL[i].x + nx * hw, y: CL[i].y + ny * hw });
        left.push({ x: CL[i].x - nx * hw, y: CL[i].y - ny * hw });
      }
      right[0] = { x: cx + hw, y: base };
      left[0] = { x: cx - hw, y: base };

      // 갈고리 끝 둥근 캡 (오른쪽 법선 → 바깥 → 왼쪽 법선)
      const n = CL.length - 1;
      let ex = CL[n].x - CL[n - 1].x, ey = CL[n].y - CL[n - 1].y;
      const el = Math.hypot(ex, ey) || 1; ex /= el; ey /= el;
      const nrx = ey, nry = -ex, cap = [];
      for (let k = 0; k <= 6; k++) {
        const a = (k / 6) * Math.PI;
        const rx = nrx * Math.cos(a) - nry * Math.sin(a);
        const ry = nrx * Math.sin(a) + nry * Math.cos(a);
        cap.push({ x: CL[n].x + rx * hw, y: CL[n].y + ry * hw });
      }

      // 캐노피 돔 (왼끝 → 위 → 오른끝)
      const dome = [];
      for (let i = 0; i <= 26; i++) { const t = Math.PI - (i / 26) * Math.PI; dome.push({ x: cx + Math.cos(t) * rc, y: base - Math.sin(t) * rc * 0.85 }); }

      // 하나의 닫힌 외곽선
      const loop = dome.concat(right, cap, left.slice().reverse());
      return [{ anchors: loop, closed: true }];
    }
    const outer = R * 0.82, inner = R * 0.36, a = [];
    for (let i = 0; i < 10; i++) { const r = i % 2 ? inner : outer; const t = -Math.PI / 2 + i * Math.PI / 5; a.push({ x: cx + Math.cos(t) * r, y: cy + Math.sin(t) * r }); }
    return [{ anchors: a, closed: true }];
  },

  _resample(anchors, closed, spacing = 9) {
    const pts = closed ? anchors.concat([anchors[0]]) : anchors;
    const out = []; let carry = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len === 0) continue;
      let d = carry;
      while (d < len) { const t = d / len; out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, carved: false }); d += spacing; }
      carry = d - len;
    }
    return out;
  },

  // ── 입력 ─────────────────────────────────
  _bind(canvas) {
    const toCanvas = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: (e.clientX - r.left) * (canvas.width / r.width),
        y: (e.clientY - r.top) * (canvas.height / r.height)
      };
    };

    this._handlers.down = (e) => {
      const p = toCanvas(e);
      this.needle = p; this.lastPos = p;
      if (this.state !== 'playing') return;
      this.pressing = true;
      this._carve(p.x, p.y, 0);
    };
    this._handlers.move = (e) => {
      const p = toCanvas(e);
      this.needle = p;
      if (this.state !== 'playing') return;
      if (this.pressing && this.lastPos) {
        const speed = Math.hypot(p.x - this.lastPos.x, p.y - this.lastPos.y);
        this._carve(p.x, p.y, speed);
      }
      this.lastPos = p;
    };
    this._handlers.up = () => { this.pressing = false; this.lastPos = null; };

    canvas.addEventListener('mousedown', this._handlers.down);
    canvas.addEventListener('mousemove', this._handlers.move);
    canvas.addEventListener('mouseup', this._handlers.up);
    canvas.addEventListener('mouseleave', this._handlers.up);
  },

  _carve(x, y, speed) {
    let carvedAny = false, nearest = Infinity;
    for (const p of this.points) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < nearest) nearest = d;
      if (!p.carved && d <= this.carveR) { p.carved = true; this.carvedCount++; carvedAny = true; }
    }

    if (carvedAny) {
      this._spark(x, y);
      const now = performance.now();
      if (now - this._lastTink > 55) { this._lastTink = now; this._playTink(); }
    }

    // 데미지: 선에서 벗어난 정도 + 과속 정도 (연속적, 선 위라도 너무 빠르면 금)
    let dmg = 0, overSpeed = false;
    if (nearest > this.safeR) dmg += (nearest - this.safeR) * this.offScale;
    if (speed > this.maxSpeed) { dmg += (speed - this.maxSpeed) * this.speedScale; overSpeed = true; }

    if (dmg > 0) {
      dmg = Math.min(dmg, this.dmgCap);
      this.integrity = Math.max(0, this.integrity - dmg);
      this._crackAt(x, y);
      if (overSpeed) this.warnUntil = performance.now() + 350;
      const now = performance.now();
      if (now - this._lastCrack > 90) { this._lastCrack = now; this._playCrack(); }
    }

    this._updateScore();
    if (carvedAny && this.carvedCount / this.total >= this.winRatio) this._win();
    if (this.integrity <= 0) this._lose();
  },

  _spark(x, y) {
    for (let i = 0; i < 4; i++) {
      this.particles.push({ x, y, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 3 - 1, life: 1, color: '#fff2cc' });
    }
  },

  _crackAt(x, y) {
    if (this.cracks.length > 90) return;
    const a = Math.random() * Math.PI * 2;
    const len = 10 + Math.random() * 18;
    this.cracks.push({ x, y, a, len });
  },

  _burst(colors) {
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, sp = Math.random() * 6 + 2;
      this.particles.push({ x: this.cx, y: this.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2, life: 1.4, color: colors[i % colors.length] });
    }
  },

  _win() {
    if (this.state !== 'playing') return;
    this._playStageClear();
    this._burst(['#ffd54f', '#fff2cc', '#ffb74d']);
    const el = document.getElementById('score-display');

    if (this.stage < this.LEVELS.length - 1) {
      this.state = 'stageclear';
      if (el) { el.textContent = `STAGE ${this.stage + 1} 클리어! 다음 단계 준비...`; el.style.color = '#66bb6a'; }
      this._later(() => { this.stage++; this._loadStage(); }, 1700);
    } else {
      this.state = 'won';
      this._playWin();
      if (el) { el.textContent = `🏆 3단계 모두 클리어! 달고나 장인이네요!`; el.style.color = '#66bb6a'; }
    }
  },

  _lose() {
    if (this.state !== 'playing') return;
    this.state = 'lost';
    this._playFail();
    const el = document.getElementById('score-display');
    if (el) { el.textContent = `STAGE ${this.stage + 1}에서 깨졌어요... '다시 하기'로 1단계부터!`; el.style.color = '#e53935'; }
  },

  _updateScore() {
    if (this.state !== 'playing') return;
    const el = document.getElementById('score-display');
    if (el) el.textContent = `STAGE ${this.stage + 1}/3 (${this.levelName}) · ${this.shapeName} · 떼기 ${Math.round(this.carvedCount / this.total * 100)}% · 목숨 ${Math.round(this.integrity / this.maxIntegrity * 100)}%`;
  },

  // ── 렌더 ─────────────────────────────────
  _loop() {
    this.raf = requestAnimationFrame(() => this._loop());
    this._draw();
  },

  _draw() {
    const ctx = this.ctx; if (!ctx) return;
    const { W, H, cx, cy, R } = this;

    ctx.fillStyle = '#2a2622';
    ctx.fillRect(0, 0, W, H);
    const plate = ctx.createRadialGradient(cx, cy, R * 0.5, cx, cy, R * 1.5);
    plate.addColorStop(0, '#3a3530'); plate.addColorStop(1, '#221f1b');
    ctx.fillStyle = plate; ctx.beginPath(); ctx.arc(cx, cy, R * 1.4, 0, Math.PI * 2); ctx.fill();

    const grad = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.25, R * 0.2, cx, cy, R);
    grad.addColorStop(0, '#eab35e'); grad.addColorStop(0.7, '#d2913f'); grad.addColorStop(1, '#b9772e');
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.closePath();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 24; ctx.shadowOffsetY = 8;
    ctx.fillStyle = grad; ctx.fill();
    ctx.restore();
    ctx.lineWidth = 4; ctx.strokeStyle = '#8a5a22';
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();

    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    this.specks.forEach(s => { ctx.fillStyle = `rgba(120,75,25,${s.a})`; ctx.beginPath(); ctx.arc(s.x, s.y, s.s, 0, Math.PI * 2); ctx.fill(); });

    const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 400);
    this.points.forEach(p => {
      if (p.carved) {
        ctx.fillStyle = '#fff4d8';
        ctx.beginPath(); ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(90,55,20,0.5)';
        ctx.beginPath(); ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = `rgba(110,68,26,${0.45 + pulse * 0.3})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, 2.4, 0, Math.PI * 2); ctx.fill();
      }
    });

    ctx.strokeStyle = 'rgba(60,35,12,0.75)'; ctx.lineWidth = 1.6;
    this.cracks.forEach(c => {
      ctx.beginPath(); ctx.moveTo(c.x, c.y);
      ctx.lineTo(c.x + Math.cos(c.a) * c.len, c.y + Math.sin(c.a) * c.len);
      ctx.stroke();
    });
    ctx.restore();

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.18; p.life -= 0.02;
      if (p.life <= 0) { this.particles.splice(i, 1); continue; }
      ctx.globalAlpha = Math.max(0, p.life); ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 3, 3);
    }
    ctx.globalAlpha = 1;

    if (this.needle.x > -50) {
      const { x, y } = this.needle;
      ctx.save();
      ctx.strokeStyle = '#e0e0e0'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 20, y - 40); ctx.stroke();
      ctx.fillStyle = '#c62828';
      ctx.beginPath(); ctx.arc(x + 22, y - 45, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = this.pressing ? 'rgba(255,90,60,0.9)' : 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.arc(x, y, this.pressing ? 4 : 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // 과속 경고
    if (this.state === 'playing' && performance.now() < this.warnUntil) {
      ctx.save();
      ctx.fillStyle = 'rgba(239,83,80,0.96)';
      ctx.font = '800 21px OngleipKonkon, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText('천천히!', this.needle.x, this.needle.y - 54);
      ctx.restore();
    }

    // HUD
    this._drawBar(12, 40, '떼기', this.carvedCount / this.total, '#66bb6a');
    this._drawBar(12, 70, '목숨', this.integrity / this.maxIntegrity, this.integrity > this.maxIntegrity * 0.4 ? '#42a5f5' : '#ef5350');

    // 단계 표시 (상단 중앙) + 단계 점
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.font = '800 23px OngleipKonkon, sans-serif';
    ctx.fillText(`STAGE ${this.stage + 1} / 3 · ${this.levelName}`, cx, 14);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < this.stage ? '#66bb6a' : (i === this.stage ? '#ffd54f' : 'rgba(255,255,255,0.25)');
      ctx.beginPath(); ctx.arc(cx - 18 + i * 18, 44, 5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    // 모양 안내
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '700 19px OngleipKonkon, sans-serif'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
    ctx.fillText(`${this.shapeName} 모양 따라 떼기`, W - 14, 16);

    // 오버레이
    if (this.state === 'stageclear') {
      ctx.fillStyle = 'rgba(10,12,25,0.45)'; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#a5d6a7'; ctx.font = '800 49px OngleipKonkon, sans-serif';
      ctx.fillText(`STAGE ${this.stage + 1} CLEAR! ✨`, cx, cy - 12);
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '500 19px OngleipKonkon, sans-serif';
      ctx.fillText('다음 단계 준비...', cx, cy + 28);
    } else if (this.state !== 'playing') {
      const win = this.state === 'won';
      ctx.fillStyle = 'rgba(10,12,25,0.5)'; ctx.fillRect(0, 0, W, H);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = win ? '#a5d6a7' : '#ef9a9a';
      ctx.font = '800 51px OngleipKonkon, sans-serif';
      ctx.fillText(win ? '🏆 올 클리어!' : '깨졌다... 💥', cx, cy - 16);
      ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.font = '500 19px OngleipKonkon, sans-serif';
      ctx.fillText(win ? "'다시 하기'로 처음부터 다시" : "'다시 하기'로 1단계부터 재도전", cx, cy + 28);
    }
  },

  _drawBar(x, y, label, ratio, color) {
    const ctx = this.ctx, w = 150, h = 16;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath(); ctx.roundRect(x, y, w + 52, h, 8); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath(); ctx.roundRect(x + 44, y + 3, w, h - 6, 5); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(x + 44, y + 3, Math.max(0, Math.min(ratio, 1)) * w, h - 6, 5); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 15px OngleipKonkon, sans-serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x + 10, y + h / 2 + 1);
    ctx.restore();
  },

  // ── 사운드 ───────────────────────────────
  _playTink() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1400 + Math.random() * 500, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(2600, ctx.currentTime + 0.04);
    g.gain.setValueAtTime(0.12, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.05);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.06);
  },

  _playCrack() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const buf = ctx.createBuffer(1, ctx.sampleRate * 0.06, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.06);
    src.connect(hp); hp.connect(g); g.connect(ctx.destination);
    src.start(); src.stop(ctx.currentTime + 0.07);
  },

  _playStageClear() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    [659, 880].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.09;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.2);
    });
  },

  _playWin() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    [523, 659, 784, 1047, 1319].forEach((f, i) => {
      const t = ctx.currentTime + i * 0.1;
      const osc = ctx.createOscillator(); const g = ctx.createGain();
      osc.type = 'triangle'; osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.22);
    });
  },

  _playFail() {
    if (!window.audioCtx || !window.soundOn) return;
    const ctx = window.audioCtx;
    const osc = ctx.createOscillator(); const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.4);
    g.gain.setValueAtTime(0.3, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);
    osc.connect(g); g.connect(ctx.destination);
    osc.start(); osc.stop(ctx.currentTime + 0.46);
  },

  // ── 타이머/생명주기 ───────────────────────
  _later(fn, ms) {
    const id = setTimeout(() => { if (this.ctx) fn(); }, ms);
    this._timers.push(id);
    return id;
  },
  _clearTimers() { this._timers.forEach(clearTimeout); this._timers = []; },

  reset() {
    this._clearTimers();
    this.stage = 0;
    this._loadStage();
  },

  cleanup() {
    this._clearTimers();
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    const canvas = this.canvas;
    if (canvas && this._handlers.down) {
      canvas.removeEventListener('mousedown', this._handlers.down);
      canvas.removeEventListener('mousemove', this._handlers.move);
      canvas.removeEventListener('mouseup', this._handlers.up);
      canvas.removeEventListener('mouseleave', this._handlers.up);
    }
    if (this.ctx) this.ctx.clearRect(0, 0, this.W, this.H);
    this.canvas = null; this.ctx = null;
  }
};
