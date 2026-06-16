/* ── main.js ─────────────────────────────
   App controller: scroll nav, modal, sound
   ─────────────────────────────────────────── */

// ── Zone Navigation ─────────────────────
const panorama = document.getElementById('panorama-container');
const dots = document.querySelectorAll('.zone-dot');
const zoneCount = dots.length;   // .zone 엘리먼트 대신, 단일 배경을 비율로 3등분
let currentZone = 0;

function _maxScroll() {
  return Math.max(1, panorama.scrollWidth - panorama.clientWidth);
}

function scrollToZone(idx) {
  const left = (_maxScroll() * idx) / (zoneCount - 1);
  panorama.scrollTo({ left, behavior: 'smooth' });
}

dots.forEach((dot, i) => {
  dot.addEventListener('click', () => scrollToZone(i));
});

panorama.addEventListener('scroll', () => {
  const ratio = panorama.scrollLeft / _maxScroll();
  const idx = Math.min(zoneCount - 1, Math.max(0, Math.round(ratio * (zoneCount - 1))));
  if (idx !== currentZone) {
    currentZone = idx;
    dots.forEach((d, i) => d.classList.toggle('active', i === idx));
    if (soundOn) _playZoneAmbient(idx);
  }
  // Hide scroll hint after first scroll
  if (panorama.scrollLeft > 20) {
    const hint = document.getElementById('scroll-hint');
    if (hint) hint.style.opacity = '0';
  }
});

// ── Game System ──────────────────────────
const games = {
  gacha:     typeof GachaGame     !== 'undefined' ? GachaGame     : null,
  dalgoona:  typeof DalgoonaGame  !== 'undefined' ? DalgoonaGame  : null,
  ddakkji:   typeof DdakkjiGame   !== 'undefined' ? DdakkjiGame   : null,
  marbles:   typeof MarblesGame   !== 'undefined' ? MarblesGame   : null,
  hopscotch: typeof HopscotchGame !== 'undefined' ? HopscotchGame : null,
  spinner:   typeof SpinnerGame   !== 'undefined' ? SpinnerGame   : null,
  gonggi:    typeof GonggiGame    !== 'undefined' ? GonggiGame    : null,
  paengyi:   typeof PaengyiGame   !== 'undefined' ? PaengyiGame   : null,
  jump:      typeof JumpGame      !== 'undefined' ? JumpGame      : null,
  rubber:    typeof RubberGame    !== 'undefined' ? RubberGame    : null,
  tug:       typeof TugGame       !== 'undefined' ? TugGame       : null,
  biseok:    typeof BiseokGame    !== 'undefined' ? BiseokGame    : null,
  swing:     typeof SwingGame     !== 'undefined' ? SwingGame     : null,
  seesaw:    typeof SeesawGame    !== 'undefined' ? SeesawGame    : null,
  junglegym: typeof JunglegymGame !== 'undefined' ? JunglegymGame : null,
  slide:     typeof SlideGame     !== 'undefined' ? SlideGame     : null,
};

let currentGame = null;

// 집중 개발 대상(활성) 게임. 그 외는 "준비 중" 모달로 라우팅한다.
const ACTIVE_GAMES = new Set(['gacha', 'dalgoona', 'ddakkji', 'marbles', 'gonggi', 'hopscotch']);

const COMING_SOON_META = {
  paengyi:   { emoji: '🌀', title: '팽이치기' },
  jump:      { emoji: '🪢', title: '줄넘기' },
  rubber:    { emoji: '🎀', title: '고무줄놀이' },
  tug:       { emoji: '🤝', title: '줄다리기' },
  biseok:    { emoji: '🪨', title: '비석치기' },
  swing:     { emoji: '🌳', title: '그네' },
  seesaw:    { emoji: '🛝', title: '시소' },
  junglegym: { emoji: '🧗', title: '정글짐' },
  slide:     { emoji: '🛝', title: '미끄럼틀' },
  spinner:   { emoji: '🌀', title: '뺑뺑이' },
};

// 준비 중 게임의 핫스팟/스프라이트에 '잠금' 표시를 입힌다.
document.querySelectorAll('[onclick^="openGame"]').forEach(el => {
  const m = /openGame\('([^']+)'\)/.exec(el.getAttribute('onclick') || '');
  if (m && !ACTIVE_GAMES.has(m[1])) el.classList.add('coming-soon');
});

function openGame(id) {
  // 활성 게임이 아니면 준비 중 모달로 안내
  if (!ACTIVE_GAMES.has(id)) {
    const meta = COMING_SOON_META[id] || {};
    const title = meta.title || (games[id] && games[id].config.title) || '준비 중';
    openComingSoon(id, title, meta.emoji, '곧 만나볼 수 있어요! 조금만 기다려 주세요.');
    return;
  }

  const game = games[id];
  if (!game) { console.warn('Game not found:', id); return; }

  document.getElementById('modal-title').textContent = game.config.title;
  document.getElementById('modal-instruction').textContent = game.config.instruction;
  const scoreEl = document.getElementById('score-display');
  scoreEl.textContent = '';
  scoreEl.style.color = '';   // 이전 게임이 바꾼 색(예: 달고나 실패 빨강) 초기화
  document.getElementById('modal-overlay').classList.add('active');

  currentGame = game;
  // Wait two frames so the overlay is rendered and we can measure the wrap
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const canvas = document.getElementById('game-canvas');
    const wrap   = document.querySelector('.modal-canvas-wrap');
    if (!canvas || !wrap) return;
    canvas._wrapEl = wrap;
    // Ensure fonts are fully loaded before rendering to canvas
    if (document.fonts) {
      document.fonts.ready.then(() => {
        game.init(canvas);
      });
    } else {
      game.init(canvas);
    }
  }));
}

function closeGame() {
  if (currentGame) { currentGame.cleanup(); currentGame = null; }
  document.getElementById('modal-overlay').classList.remove('active');
  const canvas = document.getElementById('game-canvas');
  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

function resetGame() {
  if (currentGame) currentGame.reset();
}

// ── 터치 → 마우스 변환 shim (모바일 게임 조작) ──
// 활성 게임 대부분이 mousedown/move/up·click만 바인딩하므로,
// 캔버스 터치를 동등한 마우스 이벤트로 변환해 한 곳에서 터치를 지원한다.
(function attachTouchShim() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  const dispatch = (type, t) => canvas.dispatchEvent(new MouseEvent(type, {
    clientX: t.clientX, clientY: t.clientY, bubbles: true, cancelable: true, view: window
  }));
  // 달고나 등 Matter.Mouse로 자체 터치를 처리하는 게임은 건너뛴다 (중복 방지)
  const skip = () => currentGame && currentGame.usesMatterMouse;

  canvas.addEventListener('touchstart', e => {
    if (skip() || !e.touches.length) return;
    dispatch('mousedown', e.touches[0]); e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', e => {
    if (skip() || !e.touches.length) return;
    dispatch('mousemove', e.touches[0]); e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchend', e => {
    if (skip() || !e.changedTouches.length) return;
    dispatch('mouseup', e.changedTouches[0]);
    dispatch('click', e.changedTouches[0]);   // click 바인딩 게임(뽑기) 대응
    e.preventDefault();
  }, { passive: false });
})();

// Close on overlay backdrop click
document.getElementById('modal-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('modal-overlay')) closeGame();
});



// ── Sound System ─────────────────────────
let soundOn = false;
let audioCtx = null;
let ambientNode = null;

document.getElementById('sound-btn').addEventListener('click', () => {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  soundOn = !soundOn;
  // 게임 모듈이 참조하는 전역으로 노출 (게임 효과음 동작에 필요)
  window.audioCtx = audioCtx;
  window.soundOn = soundOn;
  const btn = document.getElementById('sound-btn');
  btn.textContent = soundOn ? '🔊' : '🔇';
  btn.classList.toggle('muted', !soundOn);
  soundOn ? _playZoneAmbient(currentZone) : _stopAmbient();
});

function _stopAmbient() {
  if (ambientNode) {
    try { ambientNode.stop(); } catch (_) {}
    ambientNode = null;
  }
}

function _playZoneAmbient(zone) {
  if (!audioCtx || !soundOn) return;
  _stopAmbient();
  if (zone === 0) _radioAmbient();
  else if (zone === 1) _cicadaAmbient();
  else _playgroundAmbient();
}

function _cicadaAmbient() {
  const master = audioCtx.createGain(); master.gain.value = 0.12;
  master.connect(audioCtx.destination);
  const oscs = [];
  for (let i = 0; i < 3; i++) {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    const lfo = audioCtx.createOscillator();
    const lg = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 2800 + i * 400 + Math.random() * 200;
    lfo.frequency.value = 7 + Math.random() * 4;
    lg.gain.value = 0.4;
    g.gain.value = 0.2 / 3;
    lfo.connect(lg); lg.connect(g.gain);
    osc.connect(g); g.connect(master);
    osc.start(); lfo.start();
    oscs.push(osc, lfo);
  }
  ambientNode = { stop: () => {
    master.gain.setTargetAtTime(0, audioCtx.currentTime, 0.4);
    setTimeout(() => oscs.forEach(o => { try { o.stop(); } catch (_) {} }), 500);
  }};
}

function _radioAmbient() {
  const master = audioCtx.createGain(); master.gain.value = 0.06;
  master.connect(audioCtx.destination);
  const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 3, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const noise = audioCtx.createBufferSource();
  noise.buffer = buf; noise.loop = true;
  const bpf = audioCtx.createBiquadFilter();
  bpf.type = 'bandpass'; bpf.frequency.value = 900; bpf.Q.value = 0.8;
  noise.connect(bpf); bpf.connect(master); noise.start();
  ambientNode = { stop: () => {
    master.gain.setTargetAtTime(0, audioCtx.currentTime, 0.3);
    setTimeout(() => { try { noise.stop(); } catch (_) {} }, 400);
  }};
}

function _playgroundAmbient() {
  const master = audioCtx.createGain(); master.gain.value = 0.08;
  master.connect(audioCtx.destination);
  const buf = audioCtx.createBuffer(1, audioCtx.sampleRate * 3, audioCtx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const noise = audioCtx.createBufferSource();
  noise.buffer = buf; noise.loop = true;
  const lpf = audioCtx.createBiquadFilter();
  lpf.type = 'lowpass'; lpf.frequency.value = 500;
  noise.connect(lpf); lpf.connect(master); noise.start();

  let creaking = true;
  const creak = () => {
    if (!creaking || !soundOn) return;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, audioCtx.currentTime);
    osc.frequency.linearRampToValueAtTime(140, audioCtx.currentTime + 0.35);
    g.gain.setValueAtTime(0.18, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.4);
    osc.connect(g); g.connect(master);
    osc.start(); osc.stop(audioCtx.currentTime + 0.4);
    setTimeout(creak, 2800 + Math.random() * 3500);
  };
  setTimeout(creak, 600);

  ambientNode = { stop: () => {
    creaking = false;
    master.gain.setTargetAtTime(0, audioCtx.currentTime, 0.3);
    setTimeout(() => { try { noise.stop(); } catch (_) {} }, 400);
  }};
}

// ── Archive Overlay ──────────────────────
document.getElementById('archive-fab').addEventListener('click', () => {
  document.getElementById('archive-overlay').classList.add('active');
});
document.getElementById('archive-close').addEventListener('click', () => {
  document.getElementById('archive-overlay').classList.remove('active');
});

// Archive card play buttons (both .archive-play-link and .archive-play-btn)
document.querySelectorAll('[data-play]').forEach(el => {
  el.addEventListener('click', () => {
    document.getElementById('archive-overlay').classList.remove('active');
    openGame(el.dataset.play);
  });
});

// 도감 필터 태그
const filterTags = document.querySelectorAll('.filter-tag');
const archiveCards = document.querySelectorAll('.archive-card');

filterTags.forEach(tag => {
  tag.addEventListener('click', () => {
    filterTags.forEach(t => t.classList.remove('active'));
    tag.classList.add('active');
    const filter = tag.dataset.filter;
    archiveCards.forEach(card => {
      if (filter === 'all' || card.dataset.zone === filter) {
        card.style.display = '';
      } else {
        card.style.display = 'none';
      }
    });
  });
});

// ── Generic Coming-Soon Modal ─────────────
function openComingSoon(id, title, emoji, desc) {
  document.getElementById('coming-emoji').textContent = emoji || '🎮';
  document.getElementById('coming-title').textContent = title || '준비 중';
  document.getElementById('coming-desc').textContent  = desc  || '곧 찾아옵니다!';
  document.getElementById('coming-overlay').classList.add('active');
}

function closeComingSoon() {
  document.getElementById('coming-overlay').classList.remove('active');
}

document.getElementById('coming-close').addEventListener('click', closeComingSoon);

document.getElementById('coming-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('coming-overlay')) closeComingSoon();
});

// ESC key closes modals
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeGame();
    closeComingSoon();
  }
});
