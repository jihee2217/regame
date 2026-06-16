/* ── main.js ─────────────────────────────
   App controller: scroll nav, modal, sound
   ─────────────────────────────────────────── */

// ── Zone Navigation ─────────────────────
const panorama = document.getElementById('panorama-container');
const dots = document.querySelectorAll('.zone-dot');
const zones = document.querySelectorAll('.zone');
let currentZone = 0;

function scrollToZone(idx) {
  const zone = zones[idx];
  if (zone) panorama.scrollTo({ left: zone.offsetLeft, behavior: 'smooth' });
}

dots.forEach((dot, i) => {
  dot.addEventListener('click', () => scrollToZone(i));
});

panorama.addEventListener('scroll', () => {
  const idx = Math.round(panorama.scrollLeft / panorama.clientWidth);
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

function openGame(id) {
  const game = games[id];
  if (!game) { console.warn('Game not found:', id); return; }

  document.getElementById('modal-title').textContent = game.config.title;
  document.getElementById('modal-instruction').textContent = game.config.instruction;
  document.getElementById('score-display').textContent = '';
  document.getElementById('modal-overlay').classList.add('active');

  currentGame = game;
  // Wait two frames so the overlay is rendered and we can measure the wrap
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const canvas = document.getElementById('game-canvas');
    const wrap   = document.querySelector('.modal-canvas-wrap');
    if (!canvas || !wrap) return;
    // Pass canvas reference; game.init will size it to the wrap
    canvas._wrapEl = wrap;
    game.init(canvas);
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
  soundOn = !soundOn;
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

// Archive card play buttons
document.querySelectorAll('[data-play]').forEach(el => {
  el.addEventListener('click', () => {
    document.getElementById('archive-overlay').classList.remove('active');
    openGame(el.dataset.play);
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
