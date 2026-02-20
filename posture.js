// ── Roast library ─────────────────────────────────────────────────────
const ROASTS = {
  CLEAR: [
    "Outstanding posture, citizen. Carry on.",
    "Exemplary spine alignment. You may proceed.",
    "Posture Police approves. For now.",
    "Sitting like a person who respects themselves. Rare.",
    "Your vertebrae are behaving. Keep it up."
  ],
  slouch: [
    "Are you melting? Sit up.",
    "Your spine is not a question mark.",
    "The floor called. It misses you already.",
    "Gravity is not your friend today.",
    "Sir/ma'am, this is a spine, not a hammock.",
    "You are folding like a lawn chair.",
    "Shoulders back. You're not a shrimp."
  ],
  forwardHead: [
    "Get your head back. You're not a turtle.",
    "Your neck has filed a complaint.",
    "The screen will not come to you. Lean back.",
    "Forward head detected. This is your one warning.",
    "You are approximately 12cm from becoming a gargoyle.",
    "Tech neck in progress. Step away from the screen.",
    "Your head is not a battering ram. Pull it back."
  ],
  shoulderTilt: [
    "One shoulder higher than the other. You're not a statue.",
    "Uneven shoulders detected. Are you ok?",
    "This isn't a shrug contest. Level up.",
    "Your shoulders are having an argument.",
    "Tilt detected. You are not the Eiffel Tower."
  ],
  multipleViolations: [
    "Multiple violations. You need a full-body intervention.",
    "This is a posture catastrophe.",
    "Officer needs backup. This spine is out of control.",
    "We've never seen this level of disregard for vertebrae.",
    "You are in violation of multiple spinal codes.",
    "Your chiropractor is crying somewhere."
  ]
};

const ARREST_ROASTS = [
  "You have been taken into custody for crimes against your own spine.",
  "Your vertebrae have pressed charges. You have the right to sit straight.",
  "The Posture Police does not negotiate with slouchers.",
  "This is the seventh offence. Your spine has given up. We haven't.",
  "You are under arrest. Your chiropractor has been notified."
];

// ── Thresholds ────────────────────────────────────────────────────────
const THRESHOLDS = {
  slouchRatio: 0.18,       // shoulder-to-hip vertical ratio (slouch)
  forwardHeadPx: 0.04,     // nose ahead of shoulder midpoint (normalised)
  shoulderTiltPx: 0.05,    // shoulder height difference (normalised)
  arrestOffences: 8        // offences before arrest popup
};

const HOLD_BEFORE_OFFENCE = 2500; // ms of continuous bad posture before counting

// ── State ─────────────────────────────────────────────────────────────
let offenceCount     = 0;
let currentStatus    = 'CLEAR';
let badPostureStart  = null;
let lastViolations   = [];
let modelReady       = false;
let faceDetected     = false;
let poseDetected     = false;
let sessionLog       = [];
let arrested         = false;
let lastRoastIndex   = -1;
let lastRoastTime    = 0;
let lastRoastTone    = '';
const ROAST_COOLDOWN = 8000; // ms between roast text changes

// ── DOM ───────────────────────────────────────────────────────────────
const video         = document.getElementById('video');
const overlay       = document.getElementById('overlay');
const ctx           = overlay.getContext('2d');
const loadingScreen = document.getElementById('loadingScreen');
const threatValue   = document.getElementById('threatValue');
const offenceEl     = document.getElementById('offenceCount');
const roastEl       = document.getElementById('roastText');
const feedWrap      = document.getElementById('feedWrap');
const flashEl       = document.getElementById('violationFlash');
const logList       = document.getElementById('logList');
const arrestPopup   = document.getElementById('arrestPopup');
const arrestRoastEl = document.getElementById('arrestRoast');

// Metric els
const mSlouch      = document.getElementById('mSlouch');
const mForward     = document.getElementById('mForward');
const mTilt        = document.getElementById('mTilt');

// ── Calibration ───────────────────────────────────────────────────────
function setCalStep(id, state) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.remove('active', 'done');
  if (state) el.classList.add(state);
}

function updateCalibration() {
  if (!loadingScreen || loadingScreen.style.display === 'none') return;
  const fill = document.getElementById('progressFill');

  if (!modelReady) {
    setCalStep('cal-model', 'active');
    setCalStep('cal-pose', '');
    if (fill) fill.style.width = '15%';
    document.getElementById('calMsg').textContent = 'Loading AI models...';
    return;
  }
  setCalStep('cal-model', 'done');

  if (!poseDetected) {
    setCalStep('cal-pose', 'active');
    if (fill) fill.style.width = '55%';
    document.getElementById('calMsg').textContent = 'Step back so your full upper body is visible';
    return;
  }
  setCalStep('cal-pose', 'done');
  if (fill) fill.style.width = '100%';
  document.getElementById('calMsg').textContent = 'All systems go. You\'re being watched.';
  setTimeout(() => {
    loadingScreen.style.display = 'none';
  }, 800);
}

// ── Geometry ──────────────────────────────────────────────────────────
function dist(a, b) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

// ── Posture analysis ──────────────────────────────────────────────────
/**
 * Analyses pose landmarks and returns a list of active violations.
 * MediaPipe Pose (33 landmarks):
 *   0  = nose
 *   11 = left shoulder, 12 = right shoulder
 *   23 = left hip,      24 = right hip
 *   7  = left ear,      8  = right ear
 */
function analysePosture(landmarks) {
  const violations = [];

  const nose        = landmarks[0];
  const lShoulder   = landmarks[11];
  const rShoulder   = landmarks[12];
  const lHip        = landmarks[23];
  const rHip        = landmarks[24];

  // Visibility guard — only check landmarks we can actually see
  const visible = (lm) => lm && lm.visibility > 0.5;
  if (!visible(lShoulder) || !visible(rShoulder)) return violations;

  const shoulderMidX = (lShoulder.x + rShoulder.x) / 2;
  const shoulderMidY = (lShoulder.y + rShoulder.y) / 2;

  // ── SLOUCH: shoulders ride up toward hips ───────────────────────────
  if (visible(lHip) && visible(rHip)) {
    const hipMidY      = (lHip.y + rHip.y) / 2;
    const torsoHeight  = hipMidY - shoulderMidY;
    const normalTorso  = dist(lShoulder, rShoulder); // shoulder width as reference
    const slouchRatio  = torsoHeight / normalTorso;

    // Shorter torso relative to shoulder width = slouching
    updateMetric(mSlouch, slouchRatio < THRESHOLDS.slouchRatio + 0.08
      ? 'good' : slouchRatio < THRESHOLDS.slouchRatio + 0.14 ? 'warn' : 'bad',
      slouchRatio < THRESHOLDS.slouchRatio + 0.08 ? 'GOOD' :
      slouchRatio < THRESHOLDS.slouchRatio + 0.14 ? 'WARN' : 'BAD');

    if (slouchRatio < THRESHOLDS.slouchRatio) {
      violations.push('slouch');
    }
  }

  // ── FORWARD HEAD: nose significantly in front of shoulder midpoint ──
  if (visible(nose)) {
    const forwardDiff = nose.x - shoulderMidX; // positive = nose forward (mirrored)
    const absForward  = Math.abs(forwardDiff);

    updateMetric(mForward,
      absForward < THRESHOLDS.forwardHeadPx ? 'good' :
      absForward < THRESHOLDS.forwardHeadPx * 1.8 ? 'warn' : 'bad',
      absForward < THRESHOLDS.forwardHeadPx ? 'GOOD' :
      absForward < THRESHOLDS.forwardHeadPx * 1.8 ? 'WARN' : 'BAD');

    if (absForward > THRESHOLDS.forwardHeadPx) {
      violations.push('forwardHead');
    }
  }

  // ── SHOULDER TILT: uneven shoulder height ───────────────────────────
  const tiltDiff = Math.abs(lShoulder.y - rShoulder.y);

  updateMetric(mTilt,
    tiltDiff < THRESHOLDS.shoulderTiltPx ? 'good' :
    tiltDiff < THRESHOLDS.shoulderTiltPx * 1.8 ? 'warn' : 'bad',
    tiltDiff < THRESHOLDS.shoulderTiltPx ? 'GOOD' :
    tiltDiff < THRESHOLDS.shoulderTiltPx * 1.8 ? 'WARN' : 'BAD');

  if (tiltDiff > THRESHOLDS.shoulderTiltPx) {
    violations.push('shoulderTilt');
  }

  return violations;
}

function updateMetric(el, cls, text) {
  if (!el) return;
  el.className = 'metric-val ' + cls;
  el.textContent = text;
}

// ── Status management ─────────────────────────────────────────────────
function setStatus(status) {
  if (status === currentStatus) return;
  currentStatus = status;

  threatValue.textContent = status;
  threatValue.className   = 'threat-value ' + status;
  feedWrap.className      = 'feed-wrap status-' + status;

  if (status === 'VIOLATION' || status === 'ARRESTED') {
    flashEl.classList.remove('flashing');
    void flashEl.offsetWidth; // reflow
    flashEl.classList.add('flashing');
  }
}

function pickRoast(pool) {
  const idx = Math.floor(Math.random() * pool.length);
  return pool[idx];
}

function setRoast(text, tone) {
  const now = Date.now();
  // Only update if tone changed (urgency shift) or cooldown has passed
  if (tone === lastRoastTone && now - lastRoastTime < ROAST_COOLDOWN) return;
  if (roastEl.textContent === text) return;

  lastRoastTime = now;
  lastRoastTone = tone;

  // Fade out → swap → fade in
  roastEl.style.opacity = '0';
  setTimeout(() => {
    roastEl.textContent = text;
    roastEl.className   = 'roast-text ' + (tone || '');
    roastEl.style.opacity = '1';
  }, 300);
}

function addLog(msg, type) {
  const now  = new Date();
  const time = `${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}:${now.getSeconds().toString().padStart(2,'0')}`;
  sessionLog.unshift({ time, msg, type });
  if (sessionLog.length > 20) sessionLog.pop();
  renderLog();
}

function renderLog() {
  logList.innerHTML = sessionLog.map(e =>
    `<div class="log-entry">
      <span class="log-time">${e.time}</span>
      <span class="log-msg ${e.type}">${e.msg}</span>
    </div>`
  ).join('');
}

// ── Main update loop ──────────────────────────────────────────────────
function processPosture(violations) {
  if (arrested) return;
  const now = Date.now();

  if (violations.length === 0) {
    // Good posture
    badPostureStart = null;
    lastViolations  = [];
    setStatus('CLEAR');
    setRoast(pickRoast(ROASTS.CLEAR), 'good');
    return;
  }

  // Bad posture — start or continue timer
  if (!badPostureStart) {
    badPostureStart = now;
    setStatus('WARNING');
    const roastKey = violations.length > 1 ? 'multipleViolations' : violations[0];
    setRoast(pickRoast(ROASTS[roastKey] || ROASTS.slouch), 'warn');
    return;
  }

  const heldMs = now - badPostureStart;

  if (heldMs < HOLD_BEFORE_OFFENCE) {
    // Still in warning window
    setStatus('WARNING');
    const roastKey = violations.length > 1 ? 'multipleViolations' : violations[0];
    setRoast(pickRoast(ROASTS[roastKey] || ROASTS.slouch), 'warn');
    return;
  }

  // Violation confirmed
  if (JSON.stringify(violations) !== JSON.stringify(lastViolations)) {
    lastViolations  = violations;
    badPostureStart = now; // reset hold timer after counting offence

    offenceCount++;
    offenceEl.textContent = offenceCount;
    offenceEl.className   = 'offence-count ' +
      (offenceCount === 0 ? 'zero' : offenceCount < 4 ? 'low' : 'high');

    const roastKey = violations.length > 1 ? 'multipleViolations' : violations[0];
    const roast    = pickRoast(ROASTS[roastKey] || ROASTS.slouch);
    setStatus('VIOLATION');
    setRoast(roast, 'bad');
    addLog(`Offence #${offenceCount}: ${violations.join(', ')}`, 'violation');

    if (offenceCount >= THRESHOLDS.arrestOffences) {
      triggerArrest();
    }
  }
}

function triggerArrest() {
  arrested = true;
  setStatus('ARRESTED');
  arrestRoastEl.textContent = pickRoast(ARREST_ROASTS);
  arrestPopup.classList.add('show');
  addLog('ARRESTED. Bail set at one ergonomic chair.', 'violation');

  // Browser notification in case the user isn't looking at the screen
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('🚨 POSTURE POLICE', {
      body: 'You have been placed under arrest for repeated spinal violations. Report to the screen immediately.',
      icon: '🚔'
    });
  }
}

function dismissArrest() {
  arrested     = false;
  offenceCount = 0;
  offenceEl.textContent = '0';
  offenceEl.className   = 'offence-count zero';
  arrestPopup.classList.remove('show');
  badPostureStart = null;
  lastViolations  = [];
  setStatus('CLEAR');
  setRoast(pickRoast(ROASTS.CLEAR), 'good');
  addLog('Released on good behaviour. Don\'t push it.', 'clear');
}
window.dismissArrest = dismissArrest;

// ── MediaPipe Holistic (we use Holistic for pose) ─────────────────────
const holistic = new Holistic({
  locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/holistic/${f}`
});

holistic.setOptions({
  modelComplexity:        1,
  smoothLandmarks:        true,
  enableSegmentation:     false,
  refineFaceLandmarks:    false,
  minDetectionConfidence: 0.6,
  minTrackingConfidence:  0.5
});

holistic.onResults(results => {
  if (!modelReady) {
    modelReady = true;
    updateCalibration();
  }

  // Sync canvas
  overlay.width  = video.videoWidth  || overlay.clientWidth;
  overlay.height = video.videoHeight || overlay.clientHeight;
  ctx.clearRect(0, 0, overlay.width, overlay.height);

  // Draw pose skeleton
  if (results.poseLandmarks) {
    if (!poseDetected) {
      poseDetected = true;
      updateCalibration();
    }

    drawConnectors(ctx, results.poseLandmarks, POSE_CONNECTIONS, {
      color: 'rgba(255, 32, 32, 0.5)',
      lineWidth: 2
    });
    drawLandmarks(ctx, results.poseLandmarks, {
      color: '#ff2020',
      fillColor: 'rgba(255,32,32,0.3)',
      lineWidth: 1,
      radius: 4
    });

    if (loadingScreen.style.display === 'none') {
      const violations = analysePosture(results.poseLandmarks);
      processPosture(violations);
    }
  } else {
    // No pose visible
    if (loadingScreen.style.display === 'none') {
      updateMetric(mSlouch, '', '–');
      updateMetric(mForward, '', '–');
      updateMetric(mTilt, '', '–');
      setRoast('Move back — I need to see your full upper body.', 'warn');
    }
  }
});

// ── Camera ────────────────────────────────────────────────────────────
async function startCamera() {
  // Request notification permission early, while user is interacting
  if ('Notification' in window && Notification.permission === 'default') {
    await Notification.requestPermission();
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }
    });
    video.srcObject = stream;
    await new Promise(res => (video.onloadedmetadata = res));
    overlay.width  = video.videoWidth;
    overlay.height = video.videoHeight;

    const camera = new Camera(video, {
      onFrame: async () => { await holistic.send({ image: video }); },
      width: 640, height: 480
    });
    await camera.start();
  } catch (e) {
    loadingScreen.style.display = 'none';
    document.getElementById('calMsg').textContent = 'Camera access denied.';
    console.error(e);
  }
}

startCamera();