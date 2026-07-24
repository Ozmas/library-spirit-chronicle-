/* ========================================
   図書館の精霊育成クロニクル — app.js
   Complete Game Logic
   ======================================== */

// ─── Constants ────────────────────────────
const STATE_KEY = 'librarySpiritState';

const DEFAULT_STATE = {
  spiritName: '名もなき精霊',
  stage: 'egg',        // egg | baby | golem | poet | librarian
  exp: 0,
  warmth: 0,           // total seconds incubated
  hunger: 100,          // 0-100, decreases over time
  books: [],
  genreCounts: { tech: 0, novel: 0, business: 0, art: 0, history: 0, other: 0 },
  totalIncubationSeconds: 0,
  createdAt: new Date().toISOString(),
  lastActiveAt: new Date().toISOString()
};

const STAGE_IMAGES = {
  egg: 'images/spirit_egg.png',
  baby: 'images/spirit_baby.png',
  golem: 'images/spirit_golem.png',
  poet: 'images/spirit_poet.png',
  librarian: 'images/spirit_librarian.png',
  artist: 'images/spirit_artist.png',
  history: 'images/spirit_history.png'
};

const STAGE_NAMES = {
  egg: '星くずの卵',
  baby: 'ベビースピリット',
  golem: '電脳少女（技術）',
  poet: '夢見るフェアリー（小説）',
  librarian: '図書委員見習い（ビジネス）',
  artist: '絵描きの精霊（芸術）',
  history: '刻の巫女（歴史）'
};

const STAGE_THRESHOLDS = {
  egg: 100,    // EXP to hatch
  baby: 500    // EXP to evolve
};

const GENRE_LABELS = {
  tech: '技術・科学',
  novel: '小説・物語',
  business: 'ビジネス・経済',
  art: '芸術・デザイン',
  history: '歴史・哲学',
  other: 'その他'
};

const SPIRIT_REACTIONS = [
  'うれしい！', 'もふもふ♪', 'ありがとう', 'ぽかぽか…',
  '知識がほしい…', 'ねむい…zzz', 'わくわく！', '本…読んで…'
];

// ─── State ────────────────────────────────
let state = { ...DEFAULT_STATE };
let isIncubating = false;
let isFaceDown = false;
let isManualMode = false;
let sensorAvailable = false;
let currentSessionSeconds = 0;
let incubationInterval = null;
let toastTimeout = null;
let reactionTimeout = null;
let starRating = 3;

// ─── Initialization ──────────────────────
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  initUI();
  initNavigation();
  initParticleCanvas();
  initServiceWorker();
  calculateHungerDrop();
});

// ─── State Persistence ───────────────────
function loadState() {
  try {
    const saved = localStorage.getItem(STATE_KEY);
    if (saved) {
      state = { ...DEFAULT_STATE, ...JSON.parse(saved) };
    }
  } catch (e) {
    console.warn('Failed to load state:', e);
  }
}

function saveState() {
  state.lastActiveAt = new Date().toISOString();
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Failed to save state:', e);
  }
}

function calculateHungerDrop() {
  const now = new Date();
  const lastActive = new Date(state.lastActiveAt);
  const diffHours = (now - lastActive) / (1000 * 60 * 60);
  if (diffHours > 1) {
    state.hunger = Math.max(0, state.hunger - Math.floor(diffHours * 3));
    saveState();
  }
}

// ─── UI Initialization ──────────────────
function initUI() {
  updateUI();

  // Reading log form
  document.getElementById('log-form').addEventListener('submit', handleLogBook);

  // Genre selector buttons
  document.querySelectorAll('.genre-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.genre-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById('book-genre').value = btn.dataset.genre;
    });
  });

  // Star rating
  document.querySelectorAll('.star').forEach(star => {
    star.addEventListener('click', () => {
      starRating = parseInt(star.dataset.value, 10);
      updateStarDisplay();
    });
  });

  // Spirit tap reaction
  document.getElementById('spirit-image-wrapper').addEventListener('click', showSpiritReaction);

  // Save spirit name
  document.getElementById('btn-save-name').addEventListener('click', () => {
    const name = document.getElementById('input-spirit-name').value.trim();
    if (name) {
      state.spiritName = name;
      saveState();
      updateUI();
      showToast(`✨ 精霊の名前を「${name}」にしました`);
    }
  });

  // Reset
  document.getElementById('btn-reset').addEventListener('click', () => {
    if (confirm('⚠️ 本当にすべてのデータをリセットしますか？\nこの操作は取り消せません。')) {
      localStorage.removeItem(STATE_KEY);
      location.reload();
    }
  });

  // Incubation
  document.getElementById('btn-incubate').addEventListener('click', startIncubationMode);
  document.getElementById('btn-stop-incubate').addEventListener('click', stopIncubationMode);
  document.getElementById('btn-request-permission').addEventListener('click', requestSensorPermission);
  document.getElementById('btn-skip-permission').addEventListener('click', () => {
    document.getElementById('permission-modal').classList.remove('active');
    enableIncubation(false);
  });
  document.getElementById('btn-manual-warm').addEventListener('click', toggleManualWarm);

  // Evolution close
  document.getElementById('btn-evolution-close').addEventListener('click', () => {
    document.getElementById('evolution-overlay').classList.remove('active');
  });
}

function updateStarDisplay() {
  document.querySelectorAll('.star').forEach(star => {
    const val = parseInt(star.dataset.value, 10);
    star.classList.toggle('active', val <= starRating);
  });
}

// ─── UI Update ───────────────────────────
function updateUI() {
  // Spirit image & info
  const imgEl = document.getElementById('spirit-img');
  imgEl.src = STAGE_IMAGES[state.stage];
  document.getElementById('spirit-name').textContent = state.spiritName;
  document.getElementById('spirit-stage-name').textContent = STAGE_NAMES[state.stage];

  // EXP bar
  const maxExp = state.stage === 'egg' ? STAGE_THRESHOLDS.egg
    : state.stage === 'baby' ? STAGE_THRESHOLDS.baby
    : null;

  if (maxExp) {
    const pct = Math.min(100, (state.exp / maxExp) * 100);
    document.getElementById('exp-text').textContent = `${state.exp} / ${maxExp}`;
    document.getElementById('exp-bar').style.width = `${pct}%`;
  } else {
    document.getElementById('exp-text').textContent = `${state.exp} (MAX)`;
    document.getElementById('exp-bar').style.width = '100%';
  }

  // Hunger bar
  document.getElementById('hunger-text').textContent = `${state.hunger}%`;
  document.getElementById('hunger-bar').style.width = `${state.hunger}%`;

  // Warmth bar
  const warmthMinutes = Math.floor(state.warmth / 60);
  const warmthDisplay = state.warmth < 60 ? `${state.warmth}秒` : `${warmthMinutes}分`;
  document.getElementById('warmth-text').textContent = warmthDisplay;
  // Warmth bar: cap at 60 minutes (3600s) for visual
  document.getElementById('warmth-bar').style.width = `${Math.min(100, (state.warmth / 3600) * 100)}%`;

  // Genre counts
  document.getElementById('stat-tech').textContent = state.genreCounts.tech || 0;
  document.getElementById('stat-novel').textContent = state.genreCounts.novel || 0;
  document.getElementById('stat-business').textContent = state.genreCounts.business || 0;
  document.getElementById('stat-art').textContent = state.genreCounts.art || 0;
  document.getElementById('stat-history').textContent = state.genreCounts.history || 0;
  document.getElementById('stat-other').textContent = state.genreCounts.other || 0;

  // Settings
  document.getElementById('input-spirit-name').value = state.spiritName;
  document.getElementById('settings-total-books').textContent = state.books.length;
  const totalMin = Math.floor(state.totalIncubationSeconds / 60);
  document.getElementById('settings-total-incubation').textContent = totalMin > 0 ? `${totalMin}分` : `${state.totalIncubationSeconds}秒`;
  document.getElementById('settings-total-exp').textContent = state.exp;

  // Incubation spirit image
  document.getElementById('incubation-spirit-img').src = STAGE_IMAGES[state.stage];

  // Bookshelf
  renderBookshelf();
}

function renderBookshelf() {
  const container = document.getElementById('bookshelf-container');
  const statsEl = document.getElementById('bookshelf-stats');

  if (state.books.length === 0) {
    statsEl.style.display = 'none';
    container.innerHTML = '<div class="empty-state">まだ本が記録されていません。<br>読書をして精霊に知識を与えましょう。</div>';
    return;
  }

  statsEl.style.display = 'block';
  document.getElementById('total-books-count').textContent = state.books.length;

  const html = [...state.books].reverse().map(book => {
    const dateStr = new Date(book.date).toLocaleDateString('ja-JP', { year: 'numeric', month: 'short', day: 'numeric' });
    const stars = '★'.repeat(book.rating) + '☆'.repeat(5 - book.rating);
    return `
      <div class="glass-panel book-card" data-genre="${escapeAttr(book.genre)}">
        <div class="book-title-text">${escapeHTML(book.title)}</div>
        <div class="book-meta">
          <span>${GENRE_LABELS[book.genre] || book.genre}</span>
          <span>${stars}</span>
          <span>${dateStr}</span>
        </div>
        ${book.review ? `<div class="book-review-text">${escapeHTML(book.review)}</div>` : ''}
        ${book.quote ? `<div class="book-quote-text">「${escapeHTML(book.quote)}」</div>` : ''}
      </div>
    `;
  }).join('');

  container.innerHTML = html;
}

// ─── Spirit Reaction ─────────────────────
function showSpiritReaction() {
  const el = document.getElementById('spirit-reaction');
  const msg = SPIRIT_REACTIONS[Math.floor(Math.random() * SPIRIT_REACTIONS.length)];
  el.textContent = msg;
  el.classList.add('show');

  if (reactionTimeout) clearTimeout(reactionTimeout);
  reactionTimeout = setTimeout(() => {
    el.classList.remove('show');
  }, 2000);
}

// ─── Reading Log ─────────────────────────
function handleLogBook(e) {
  e.preventDefault();

  const title = document.getElementById('book-title').value.trim();
  const genre = document.getElementById('book-genre').value;
  const review = document.getElementById('book-review').value.trim();
  const quote = document.getElementById('book-quote').value.trim();
  const rating = starRating;

  if (!title) return;

  // Calculate EXP gain
  let expGain = 50;
  if (review.length > 0) expGain += 20;
  if (quote.length > 0) expGain += 20;
  if (rating >= 4) expGain += 10;

  // Save book
  state.books.push({
    title, genre, review, quote, rating,
    date: new Date().toISOString()
  });

  // Update genre counts
  if (state.genreCounts[genre] !== undefined) {
    state.genreCounts[genre]++;
  }

  // Restore hunger (feeding the spirit)
  state.hunger = Math.min(100, state.hunger + 25);

  // Add EXP and check evolution
  state.exp += expGain;
  saveState();

  // Check evolution
  const evolved = checkEvolution();

  // Reset form
  e.target.reset();
  starRating = 3;
  updateStarDisplay();
  document.querySelectorAll('.genre-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('.genre-btn[data-genre="tech"]').classList.add('active');
  document.getElementById('book-genre').value = 'tech';

  updateUI();

  if (!evolved) {
    showToast(`📚 知識を与えました！ EXP +${expGain}`);
    // Switch to home after a moment
    setTimeout(() => switchTab('view-home'), 800);
  }
}

// ─── Evolution System ────────────────────
function checkEvolution() {
  let newStage = null;
  let title = '';
  let subtitle = '';

  if (state.stage === 'egg' && state.exp >= STAGE_THRESHOLDS.egg) {
    newStage = 'baby';
    title = '卵が孵化しました！';
    subtitle = '幼精霊が生まれました。たくさんの知識で育ててあげましょう。';
  } else if (state.stage === 'baby' && state.exp >= STAGE_THRESHOLDS.baby) {
    const gc = state.genreCounts;
    const genres = [
      { stage: 'golem', count: gc.tech || 0 },
      { stage: 'poet', count: gc.novel || 0 },
      { stage: 'librarian', count: gc.business || 0 },
      { stage: 'artist', count: gc.art || 0 },
      { stage: 'history', count: gc.history || 0 }
    ];

    let maxCount = -1;
    let maxStage = 'librarian';
    
    for (const g of genres) {
      if (g.count > maxCount) {
        maxCount = g.count;
        maxStage = g.stage;
      }
    }

    if (maxCount === 0) {
      newStage = 'librarian';
    } else {
      newStage = maxStage;
    }

    title = '精霊が進化しました！';
    subtitle = `あなたの読書により【${STAGE_NAMES[newStage]}】に進化しました！`;
  }

  if (newStage) {
    state.stage = newStage;
    saveState();
    updateUI();
    showEvolution(newStage, title, subtitle);
    return true;
  }
  return false;
}

function showEvolution(stage, title, subtitle) {
  document.getElementById('evolution-img').src = STAGE_IMAGES[stage];
  document.getElementById('evolution-title').textContent = title;
  document.getElementById('evolution-subtitle').textContent = subtitle;
  document.getElementById('evolution-overlay').classList.add('active');

  // Switch to home when closing
  switchTab('view-home');
}

// ─── Incubation System ──────────────────
function startIncubationMode() {
  // Check if we need to request permission (iOS 13+)
  const needsMotionPermission = typeof DeviceMotionEvent !== 'undefined' &&
    typeof DeviceMotionEvent.requestPermission === 'function';
  const needsOrientationPermission = typeof DeviceOrientationEvent !== 'undefined' &&
    typeof DeviceOrientationEvent.requestPermission === 'function';

  if (needsMotionPermission || needsOrientationPermission) {
    // iOS: show permission modal
    document.getElementById('permission-modal').classList.add('active');
  } else {
    // Android / Desktop: try sensors directly
    enableIncubation(true);
  }
}

function requestSensorPermission() {
  document.getElementById('permission-modal').classList.remove('active');

  const promises = [];

  // Request DeviceMotion permission (primary sensor)
  if (typeof DeviceMotionEvent !== 'undefined' &&
      typeof DeviceMotionEvent.requestPermission === 'function') {
    promises.push(
      DeviceMotionEvent.requestPermission()
        .then(s => s === 'granted')
        .catch(() => false)
    );
  }

  // Also request DeviceOrientation permission (backup)
  if (typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function') {
    promises.push(
      DeviceOrientationEvent.requestPermission()
        .then(s => s === 'granted')
        .catch(() => false)
    );
  }

  if (promises.length === 0) {
    enableIncubation(true);
    return;
  }

  Promise.all(promises).then(results => {
    const anyGranted = results.some(r => r === true);
    if (anyGranted) {
      enableIncubation(true);
    } else {
      showToast('⚠️ センサーが許可されませんでした。手動モードで開始します。');
      enableIncubation(false);
    }
  });
}

function enableIncubation(trySensors) {
  const overlay = document.getElementById('incubation-view');
  overlay.classList.add('active');
  document.getElementById('bottom-nav').style.display = 'none';
  isIncubating = true;
  isFaceDown = false;
  isManualMode = false;
  sensorAvailable = false;
  currentSessionSeconds = 0;
  updateIncubationDisplay();

  // Reset manual button
  const manualBtn = document.getElementById('btn-manual-warm');
  manualBtn.classList.remove('warming');
  manualBtn.textContent = '🤲 タップで手動温めモード';

  // Setup incubation particle canvas
  initIncubationParticles();

  if (trySensors) {
    // Try DeviceMotion first (accelerometer Z-axis = most reliable face-down detection)
    let motionReceived = false;

    const motionHandler = (event) => {
      if (!motionReceived) {
        motionReceived = true;
        sensorAvailable = true;
        document.getElementById('sensor-debug').textContent = 'センサー: 接続済み ✓';
        showToast('✅ センサー接続完了！スマホを伏せてください');
      }
      handleMotion(event);
    };

    window.addEventListener('devicemotion', motionHandler, true);
    // Store handler reference for cleanup
    window._motionHandler = motionHandler;

    // Also listen to orientation as backup
    window.addEventListener('deviceorientation', handleOrientation, true);

    // After 3 seconds, if no sensor data received, inform user about manual mode
    setTimeout(() => {
      if (!motionReceived && isIncubating) {
        document.getElementById('sensor-debug').textContent = 'センサー: 未検出 — 手動モードをお使いください';
        setIncubationStatus('no-sensor');
      }
    }, 3000);
  } else {
    // Manual mode only
    document.getElementById('sensor-debug').textContent = '手動モードで動作中';
    setIncubationStatus('manual-waiting');
  }

  // Timer loop — ticks every second
  incubationInterval = setInterval(() => {
    if (isFaceDown) {
      currentSessionSeconds++;
      state.warmth++;
      state.exp += 1;
      saveState();
      updateIncubationDisplay();
    }
  }, 1000);
}

function stopIncubationMode() {
  const overlay = document.getElementById('incubation-view');
  overlay.classList.remove('active');
  document.getElementById('bottom-nav').style.display = 'flex';
  isIncubating = false;
  isFaceDown = false;
  isManualMode = false;

  // Remove all sensor listeners
  if (window._motionHandler) {
    window.removeEventListener('devicemotion', window._motionHandler, true);
    window._motionHandler = null;
  }
  window.removeEventListener('deviceorientation', handleOrientation, true);

  if (incubationInterval) {
    clearInterval(incubationInterval);
    incubationInterval = null;
  }

  state.totalIncubationSeconds += currentSessionSeconds;
  saveState();

  // Check evolution after incubation
  checkEvolution();
  updateUI();

  if (currentSessionSeconds > 0) {
    showToast(`🔥 ${formatTime(currentSessionSeconds)} 温めました！ EXP +${currentSessionSeconds}`);
  }
}

// ─── DeviceMotion handler (primary: accelerometer Z-axis) ───
function handleMotion(event) {
  if (!isIncubating || isManualMode) return;

  const acc = event.accelerationIncludingGravity;
  if (!acc || acc.z === null || acc.z === undefined) return;

  const z = acc.z;

  // Debug display
  document.getElementById('sensor-debug').textContent = `Z: ${z.toFixed(1)}`;

  // Face-down detection via accelerometer Z-axis:
  // On most devices:
  //   Face up on table:   z ≈ +9.8  (gravity pulling toward screen)
  //   Face down on table: z ≈ -9.8  (gravity pulling away from screen)
  // On some iOS devices the sign may be inverted, so we detect BOTH:
  //   |z| > 7 means roughly flat, sign tells direction
  //
  // We use a threshold of 6 to account for not-perfectly-flat surfaces
  const isFlatEnough = Math.abs(z) > 6;

  // Determine face-down: z < -6 on most devices
  // But on some iOS, face-down gives z > 6 — so we track whichever 
  // stable reading we get first and consider the opposite as face-down
  let nowFaceDown = false;
  if (isFlatEnough) {
    // Heuristic: when phone is first opened, it's face UP.
    // If z is negative (< -6), that's the "face-down" orientation on standard devices.
    // If z is positive (> 6), that's the "face-up" orientation on standard devices.
    // We simply check: z < -6 means screen is facing down.
    nowFaceDown = z < -6;
  }

  if (nowFaceDown && !isFaceDown) {
    isFaceDown = true;
    setIncubationStatus('warm');
  } else if (!nowFaceDown && isFaceDown) {
    isFaceDown = false;
    setIncubationStatus('surprised');
    setTimeout(() => {
      if (!isFaceDown && isIncubating && !isManualMode) {
        setIncubationStatus('waiting');
      }
    }, 3000);
  }
}

// ─── DeviceOrientation handler (backup) ───
function handleOrientation(event) {
  if (!isIncubating || isManualMode || sensorAvailable) return;
  // Only use orientation as fallback if DeviceMotion didn't fire

  const beta = event.beta;
  if (beta === null) return;

  // If orientation fires, mark sensor as available
  if (!sensorAvailable) {
    sensorAvailable = true;
    document.getElementById('sensor-debug').textContent = 'センサー(方向): 接続済み ✓';
  }

  // Face-down: |beta| > 140
  const nowFaceDown = Math.abs(beta) > 140;

  if (nowFaceDown && !isFaceDown) {
    isFaceDown = true;
    setIncubationStatus('warm');
  } else if (!nowFaceDown && isFaceDown) {
    isFaceDown = false;
    setIncubationStatus('surprised');
    setTimeout(() => {
      if (!isFaceDown && isIncubating && !isManualMode) {
        setIncubationStatus('waiting');
      }
    }, 3000);
  }
}

// ─── Manual Warm Mode ───
function toggleManualWarm() {
  const btn = document.getElementById('btn-manual-warm');

  if (isManualMode && isFaceDown) {
    // Stop manual warming
    isManualMode = false;
    isFaceDown = false;
    btn.classList.remove('warming');
    btn.textContent = '🤲 タップで手動温めモード';
    setIncubationStatus('waiting');
  } else {
    // Start manual warming
    isManualMode = true;
    isFaceDown = true;
    btn.classList.add('warming');
    btn.textContent = '⏸️ タップで温めを一時停止';
    setIncubationStatus('warm');
    showToast('🔥 手動温め開始！スマホを置いてゆっくり休んでください');
  }
}

function setIncubationStatus(mode) {
  const statusEl = document.getElementById('incubation-status');
  const glowEl = document.getElementById('incubation-glow');

  statusEl.className = 'incubation-status';
  glowEl.className = 'incubation-glow';

  switch (mode) {
    case 'warm':
      statusEl.textContent = '🔥 温め中… 精霊がぽかぽかしています';
      statusEl.classList.add('warm');
      glowEl.classList.add('warm');
      break;
    case 'surprised':
      statusEl.textContent = '😳 わっ！持ち上げられてびっくり！';
      statusEl.classList.add('surprised');
      break;
    case 'no-sensor':
      statusEl.textContent = '📱 センサーが検出できません。下の手動ボタンをお使いください';
      break;
    case 'manual-waiting':
      statusEl.textContent = '🤲 下のボタンをタップして温めを開始してください';
      break;
    case 'waiting':
    default:
      statusEl.textContent = '📱 スマホを裏返して温めてください';
      break;
  }
}

function updateIncubationDisplay() {
  document.getElementById('incubation-timer').textContent = formatTime(currentSessionSeconds);
  document.getElementById('incubation-exp-gain').textContent = `+${currentSessionSeconds} EXP`;
}

// ─── Navigation ──────────────────────────
function initNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      const target = item.dataset.target;
      switchTab(target);
    });
  });
}

function switchTab(targetId) {
  // Hide all views
  document.querySelectorAll('.view').forEach(v => {
    v.classList.remove('active');
  });

  // Show target
  const targetView = document.getElementById(targetId);
  if (targetView) {
    targetView.classList.add('active');
  }

  // Update nav
  document.querySelectorAll('.nav-item').forEach(i => {
    i.classList.toggle('active', i.dataset.target === targetId);
  });
}

// ─── Toast Notification ──────────────────
function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');

  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    toast.classList.remove('show');
  }, 3000);
}

// ─── Background Particle System ──────────
function initParticleCanvas() {
  const canvas = document.getElementById('particle-canvas');
  const ctx = canvas.getContext('2d');
  let particles = [];
  let animFrame;

  function resize() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resize();
  window.addEventListener('resize', resize);

  // Create particles
  for (let i = 0; i < 40; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      radius: Math.random() * 2 + 0.5,
      speedX: (Math.random() - 0.5) * 0.3,
      speedY: (Math.random() - 0.5) * 0.3,
      opacity: Math.random() * 0.4 + 0.1,
      hue: Math.random() > 0.5 ? 270 : 200 // purple or blue
    });
  }

  function animate() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    particles.forEach(p => {
      p.x += p.speedX;
      p.y += p.speedY;

      // Wrap around
      if (p.x < 0) p.x = canvas.width;
      if (p.x > canvas.width) p.x = 0;
      if (p.y < 0) p.y = canvas.height;
      if (p.y > canvas.height) p.y = 0;

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = `hsla(${p.hue}, 70%, 70%, ${p.opacity})`;
      ctx.fill();
    });

    animFrame = requestAnimationFrame(animate);
  }
  animate();
}

// ─── Incubation Particle System ──────────
function initIncubationParticles() {
  const canvas = document.getElementById('incubation-particles');
  const ctx = canvas.getContext('2d');
  let particles = [];
  let animFrame;

  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  // Create warm floating particles
  for (let i = 0; i < 30; i++) {
    particles.push({
      x: Math.random() * canvas.width,
      y: canvas.height + Math.random() * 100,
      radius: Math.random() * 3 + 1,
      speedY: -(Math.random() * 1 + 0.3),
      speedX: (Math.random() - 0.5) * 0.5,
      opacity: Math.random() * 0.5 + 0.2,
      hue: 30 + Math.random() * 30 // warm orange-gold
    });
  }

  function animate() {
    if (!isIncubating) {
      cancelAnimationFrame(animFrame);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    particles.forEach(p => {
      p.x += p.speedX;
      p.y += p.speedY;

      // Reset when off top
      if (p.y < -10) {
        p.y = canvas.height + 10;
        p.x = Math.random() * canvas.width;
      }

      // Only draw when face down (warm effect)
      if (isFaceDown) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(${p.hue}, 80%, 60%, ${p.opacity})`;
        ctx.fill();
      }
    });

    animFrame = requestAnimationFrame(animate);
  }
  animate();
}

// ─── Utility ─────────────────────────────
function formatTime(totalSeconds) {
  const m = Math.floor(totalSeconds / 60).toString().padStart(2, '0');
  const s = (totalSeconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function escapeHTML(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function escapeAttr(str) {
  return str.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

// ─── Service Worker ──────────────────────
function initServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js')
        .then(reg => console.log('Service Worker registered:', reg.scope))
        .catch(err => console.warn('Service Worker registration failed:', err));
    });
  }
}
