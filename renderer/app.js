// === Pomodoro Timer ===

// Configuration
const CONFIG = {
  WORK: 25 * 60,       // 25 minutes
  SHORT_BREAK: 5 * 60, // 5 minutes
  LONG_BREAK: 15 * 60, // 15 minutes
  ROUNDS_BEFORE_LONG: 4,
};

const MODE = { WORK: 'work', SHORT_BREAK: 'shortBreak', LONG_BREAK: 'longBreak' };
const STATUS = { IDLE: 'idle', RUNNING: 'running', PAUSED: 'paused', FINISHED: 'finished' };

// Timer state
let state = {
  mode: MODE.WORK,
  status: STATUS.IDLE,
  remaining: CONFIG.WORK,
  total: CONFIG.WORK,
  completedRounds: 0,
  intervalId: null,
  endTime: null, // timestamp for drift correction
};

// === DOM Elements ===
const el = {
  timerDisplay: document.getElementById('timer-display'),
  modeLabel: document.getElementById('mode-label'),
  progressFg: document.getElementById('progress-fg'),
  progressRing: document.getElementById('progress-ring'),
  btnStart: document.getElementById('btn-start'),
  btnReset: document.getElementById('btn-reset'),
  btnSkip: document.getElementById('btn-skip'),
  btnTheme: document.getElementById('btn-theme'),
  btnMinimize: document.getElementById('btn-minimize'),
  btnClose: document.getElementById('btn-close'),
  iconPlay: document.getElementById('icon-play'),
  iconPause: document.getElementById('icon-pause'),
  dots: document.querySelectorAll('#rounds .dot'),
  body: document.body,
};

const CIRCUMFERENCE = 2 * Math.PI * 90; // ~565.49

// === Audio ===
let audioCtx = null;

function playBeep() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 0.3);
  } catch (_) { /* ignore audio errors */ }
}

function playChime() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const freq = state.mode === MODE.WORK ? 660 : 880;
    [0, 0.15, 0.3].forEach((delay, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.type = 'sine';
      osc.frequency.value = freq + i * 110;
      const t = audioCtx.currentTime + delay;
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.01, t + 0.4);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  } catch (_) { /* ignore */ }
}

// === Helpers ===
function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function updateDisplay() {
  el.timerDisplay.textContent = formatTime(state.remaining);
  el.modeLabel.textContent = getModeLabel();

  // Progress ring
  const fraction = state.remaining / state.total;
  el.progressFg.style.strokeDashoffset = CIRCUMFERENCE * (1 - fraction);

  // Accent color
  const root = document.documentElement;
  if (state.mode === MODE.WORK) {
    root.style.setProperty('--accent', '#e2584c');
    root.style.setProperty('--accent-glow', 'rgba(226, 88, 76, 0.25)');
  } else if (state.mode === MODE.SHORT_BREAK) {
    root.style.setProperty('--accent', '#4caf50');
    root.style.setProperty('--accent-glow', 'rgba(76, 175, 80, 0.25)');
  } else {
    root.style.setProperty('--accent', '#2196f3');
    root.style.setProperty('--accent-glow', 'rgba(33, 150, 243, 0.25)');
  }

  // Body classes
  el.body.classList.toggle('running', state.status === STATUS.RUNNING);
  el.body.classList.toggle('break-mode', state.mode === MODE.SHORT_BREAK);
  el.body.classList.toggle('long-break-mode', state.mode === MODE.LONG_BREAK);

  // Play/pause icon
  const isRunning = state.status === STATUS.RUNNING;
  el.iconPlay.style.display = isRunning ? 'none' : '';
  el.iconPause.style.display = isRunning ? '' : 'none';

  // Update tray tooltip
  const label = getModeLabel();
  const trayText = `${label} - ${formatTime(state.remaining)}`;
  if (window.pomodoroAPI) {
    window.pomodoroAPI.updateTrayTooltip(trayText);
  }
}

function getModeLabel() {
  switch (state.mode) {
    case MODE.WORK: return 'Focus';
    case MODE.SHORT_BREAK: return 'Break';
    case MODE.LONG_BREAK: return 'Long Break';
  }
}

function updateRounds() {
  el.dots.forEach((dot, i) => {
    dot.classList.remove('active', 'done');
    if (i < state.completedRounds) {
      dot.classList.add('done');
    } else if (i === state.completedRounds && state.mode === MODE.WORK) {
      dot.classList.add('active');
    } else if (i === state.completedRounds && state.mode !== MODE.WORK) {
      // During break after completing a round, the dot shows as done
      dot.classList.add('done');
    }
  });
}

// === Timer Logic ===
function tick() {
  if (state.status !== STATUS.RUNNING) return;

  // Use endTime for drift correction
  const now = Math.floor(Date.now() / 1000);
  state.remaining = Math.max(0, state.endTime - now);
  updateDisplay();

  if (state.remaining <= 0) {
    finish();
  }
}

function start() {
  if (state.status === STATUS.RUNNING) return;

  if (state.status === STATUS.IDLE || state.status === STATUS.FINISHED) {
    // Fresh start
    state.total = getDuration();
    state.remaining = state.total;
  }

  // Set end time for drift correction
  state.endTime = Math.floor(Date.now() / 1000) + state.remaining;
  state.status = STATUS.RUNNING;
  state.intervalId = setInterval(tick, 200); // faster tick for smoother ring animation
  updateDisplay();
  playBeep();
}

function pause() {
  if (state.status !== STATUS.RUNNING) return;
  state.status = STATUS.PAUSED;
  clearInterval(state.intervalId);
  state.intervalId = null;
  updateDisplay();
}

function reset() {
  clearInterval(state.intervalId);
  state.intervalId = null;
  state.status = STATUS.IDLE;
  state.total = getDuration();
  state.remaining = state.total;
  // Disable transition for instant ring reset
  el.progressFg.style.transition = 'none';
  updateDisplay();
  // Force reflow, then re-enable transition
  void el.progressFg.offsetWidth;
  el.progressFg.style.transition = '';
}

function skip() {
  clearInterval(state.intervalId);
  state.intervalId = null;
  finish();
}

function finish() {
  clearInterval(state.intervalId);
  state.intervalId = null;
  state.status = STATUS.FINISHED;
  updateDisplay();

  // Notify
  playChime();

  if (state.mode === MODE.WORK) {
    state.completedRounds++;
    updateRounds();
  }

  const wasWork = state.mode === MODE.WORK;
  const notifTitle = wasWork ? '🎯 Time for a break!' : '✅ Break over!';
  const notifBody = wasWork
    ? 'Great focus session! Take a rest.'
    : 'Ready for another round?';

  if (window.pomodoroAPI) {
    window.pomodoroAPI.sendNotification(notifTitle, notifBody);
  }

  // Switch mode
  if (wasWork) {
    if (state.completedRounds > 0 && state.completedRounds % CONFIG.ROUNDS_BEFORE_LONG === 0) {
      state.mode = MODE.LONG_BREAK;
    } else {
      state.mode = MODE.SHORT_BREAK;
    }
  } else {
    state.mode = MODE.WORK;
    // Reset round counter after long break (start new cycle)
    if (state.completedRounds >= CONFIG.ROUNDS_BEFORE_LONG) {
      state.completedRounds = 0;
    }
  }

  // Reset for next mode
  state.total = getDuration();
  state.remaining = state.total;
  state.status = STATUS.IDLE;

  // Disable transition for instant ring reset
  el.progressFg.style.transition = 'none';
  updateDisplay();
  void el.progressFg.offsetWidth;
  el.progressFg.style.transition = '';

  updateRounds();
  // Flash window via title update
  document.title = notifTitle;
  setTimeout(() => { document.title = 'Pomodoro'; }, 3000);
}

function getDuration() {
  switch (state.mode) {
    case MODE.WORK: return CONFIG.WORK;
    case MODE.SHORT_BREAK: return CONFIG.SHORT_BREAK;
    case MODE.LONG_BREAK: return CONFIG.LONG_BREAK;
  }
}

function toggleStart() {
  if (state.status === STATUS.RUNNING) {
    pause();
  } else {
    start();
  }
}

// === Theme ===
function toggleTheme() {
  const html = document.documentElement;
  const current = html.getAttribute('data-theme');
  html.setAttribute('data-theme', current === 'dark' ? 'light' : 'dark');
  localStorage.setItem('pomodoro-theme', current === 'dark' ? 'light' : 'dark');
}

function loadTheme() {
  const saved = localStorage.getItem('pomodoro-theme');
  if (saved) {
    document.documentElement.setAttribute('data-theme', saved);
  } else {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
}

// === Title bar actions ===
el.btnTheme.addEventListener('click', toggleTheme);
el.btnMinimize.addEventListener('click', () => {
  if (window.pomodoroAPI) window.pomodoroAPI.minimizeWindow();
});
el.btnClose.addEventListener('click', () => {
  if (window.pomodoroAPI) window.pomodoroAPI.closeWindow();
});

// === Main controls ===
el.btnStart.addEventListener('click', toggleStart);
el.btnReset.addEventListener('click', reset);
el.btnSkip.addEventListener('click', skip);

// === Keyboard shortcuts ===
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    toggleStart();
  } else if (e.code === 'KeyR') {
    reset();
  } else if (e.code === 'KeyS' && !e.ctrlKey) {
    skip();
  }
});

// === Init ===
function init() {
  loadTheme();
  state.total = getDuration();
  state.remaining = state.total;
  updateDisplay();
  updateRounds();
}

init();
