# 🚔 Posture Police

A real-time posture surveillance app that watches your spine through your webcam and roasts you for every slouch, forward head, and uneven shoulder it catches. Rack up enough violations and you'll be placed under arrest.

[TRY IT YOURSELF!](https://yanisa-posturepolice.netlify.app)

![Posture Police](demo-screenshot.png)

## 🌟 Features

### Core Functionality
- **Real-time Posture Detection** — Uses MediaPipe Holistic to track 33 body pose landmarks simultaneously, analysing shoulder, hip, and head positions every frame
- **3 Tracked Violations** — Slouching, forward head posture, and uneven shoulder tilt are each measured independently and flagged when thresholds are exceeded
- **Hold-to-Offence System** — Bad posture must be held for 2.5 seconds before counting as an official violation, preventing false positives from momentary movement
- **Escalating Threat Levels** — Status climbs from CLEAR → WARNING → VIOLATION → ARRESTED as posture worsens
- **Arrest System** — Accumulate 8 violations and get placed under arrest, complete with charges and a roast. Post bail to reset
- **Officer's Assessment** — Rotating roast messages that update on a cooldown (every 8 seconds) with a fade transition, so the feedback is readable without being overwhelming
- **Arrest Notification** — When you're placed under arrest, a browser notification fires even if the tab is in the background, so you can't escape the consequences
- **Session Log** — Timestamped log of every violation and status change during your session

### Design Features
- **Brutalist Surveillance Aesthetic** — Dark background, red alert accents, scanline texture overlay, and monospace fonts that feel like a real police CCTV terminal
- **Live Skeleton Overlay** — Pose joint connections and landmarks drawn in real time over the video feed in red
- **Threat-reactive UI** — Border colour, glow, and header threat level all shift in real time to match the current offence level
- **Privacy Disclaimer** — A clear note on the camera feed confirming no footage is recorded or stored
- **Fully Responsive** — Works on desktop and mobile with a reflowing grid layout

## 🛠️ Tech Stack
- **HTML5 / CSS3 / Vanilla JavaScript** — No frameworks, no build step
- **MediaPipe Holistic** — Google's on-device ML pipeline for pose landmark detection
- **MediaPipe Camera Utils / Drawing Utils** — Frame capture loop and skeleton rendering helpers
- **Canvas API** — Live pose overlay drawing
- **Google Fonts** — Bebas Neue (display) + Share Tech Mono (body) + Space Mono (metrics)

## 🚀 Deployment

This app is deployed on Netlify. See it [here](https://yanisa-posturepolice.netlify.app).

No build step or server required — open `index.html` directly in a browser (camera permission required). All detection runs entirely on-device; no video is sent to any server.

## 📁 File Structure

```
/
├── index.html    # Markup: boot screen, camera feed, side panel, arrest popup
├── posture.css     # All styles: surveillance aesthetic, threat-reactive states, responsive layout
└── posture.js      # All logic: posture analysis, offence tracking, roasts, escalation
```

## 📐 Posture Detection Logic

Each frame returned by MediaPipe Holistic is passed to `analysePosture()` in `posture.js`, which returns a list of active violations. These are then processed by `processPosture()` which manages the hold timer and escalation state.

### Tracked Violations

| Violation | Landmarks Used | Method |
|-----------|---------------|--------|
| Slouch | Shoulders `[11, 12]`, Hips `[23, 24]` | Torso height (shoulder→hip) divided by shoulder width. If this ratio drops below threshold, the torso is compressed = slouching |
| Forward Head | Nose `[0]`, Shoulder midpoint `[11, 12]` | Horizontal distance between nose X and shoulder midpoint X. Large deviation = head jutting forward |
| Shoulder Tilt | Left shoulder `[11]`, Right shoulder `[12]` | Absolute difference in Y position between shoulders. Large gap = uneven tilt |

### MediaPipe Pose Landmark Indices Used

MediaPipe's 33-point body pose model is used for all posture measurements:

| Landmark | Index |
|----------|-------|
| Nose | `[0]` |
| Left shoulder | `[11]` |
| Right shoulder | `[12]` |
| Left hip | `[23]` |
| Right hip | `[24]` |

All coordinates are normalised (0–1) by MediaPipe, so measurements are scale-invariant and work at any distance from the camera. A visibility threshold of `0.5` is applied — landmarks that MediaPipe is uncertain about are ignored to prevent false readings.

### Slouch Detection

```js
const shoulderMidY = (lShoulder.y + rShoulder.y) / 2;
const hipMidY      = (lHip.y + rHip.y) / 2;
const torsoHeight  = hipMidY - shoulderMidY;
const normalTorso  = dist(lShoulder, rShoulder); // shoulder width as scale reference
const slouchRatio  = torsoHeight / normalTorso;

if (slouchRatio < THRESHOLDS.slouchRatio) {
  violations.push('slouch');
}
```

Dividing torso height by shoulder width makes the measurement self-normalising — it works whether you're close to or far from the camera, and regardless of body size.

### Escalation Flow

```
Frame arrives
    └─ analysePosture() → violations[]
         ├─ violations is empty
         │    └─ reset timer, status = CLEAR
         └─ violations detected
              ├─ first detection → status = WARNING, start hold timer
              ├─ held < 2500ms  → stay WARNING
              └─ held ≥ 2500ms  → offenceCount++, status = VIOLATION
                   └─ offenceCount ≥ 8 → triggerArrest()
```

### Officer's Assessment (Roast Cooldown)

```js
const ROAST_COOLDOWN = 8000; // ms

function setRoast(text, tone) {
  const now = Date.now();
  if (tone === lastRoastTone && now - lastRoastTime < ROAST_COOLDOWN) return;
  // fade out → swap text → fade in
  roastEl.style.opacity = '0';
  setTimeout(() => {
    roastEl.textContent = text;
    roastEl.className   = 'roast-text ' + (tone || '');
    roastEl.style.opacity = '1';
  }, 300);
}
```

Roast text only changes if the tone has shifted (e.g. CLEAR → WARNING) or 8 seconds have passed, preventing the feedback panel from flickering unreadably on every frame.

## 🎬 Calibration Flow

On page load, a surveillance-themed boot screen walks through two steps:

1. **AI models loading** — MediaPipe Holistic downloads and initialises its WASM + model files
2. **Pose detection** — waits until `poseLandmarks` are present in the results, confirmed by upper body visibility. The screen prompts you to step back so your shoulders and torso are in frame

Once both steps pass, the boot screen dismisses and monitoring begins immediately.

## ⚖️ Threat Levels

| Level | Condition | UI Effect |
|-------|-----------|-----------|
| `CLEAR` | No violations | Green border glow, green header |
| `WARNING` | Violations detected, held < 2.5s | Amber border, amber header |
| `VIOLATION` | Violations confirmed after hold | Red pulsing border, red header flash |
| `ARRESTED` | 8+ total violations | Full red alert, arrest popup |

## 🔒 Privacy

All processing happens entirely on-device using MediaPipe's WebAssembly runtime. No video, images, or landmark data are sent to any server. The camera feed is used only for local landmark detection and is not recorded or stored in any form.

The app requests browser notification permission on startup in order to alert you when you've been arrested — this is the only outbound signal the app sends, and it goes to your OS notification system, not any external server.

## 📱 Usage

1. **Allow camera access** when the browser prompts
2. **Allow notifications** — the app will ask so it can alert you if you're arrested while the tab is in the background
3. **Wait for calibration** — step back so your shoulders and upper chest are visible
4. **Sit naturally** — the officer will immediately begin assessing
5. **Sit up straight** to stay in the clear, or slouch and face the consequences
6. **Accumulate 8 violations** to get arrested — then post bail and try again

## 👩‍💻 Author

**Yanisa Srisa-ard**
- Portfolio: [yanisa.netlify.app](https://yanisa.netlify.app)
- GitHub: [@yanisasri](https://github.com/yanisasri)
- LinkedIn: [linkedin.com/in/yanisa](https://linkedin.com/in/yanisa)

## 🙏 Acknowledgments

- Pose detection powered by [MediaPipe Holistic](https://developers.google.com/mediapipe/solutions/vision/holistic_landmarker) (Google)
- Inspired by every hour spent hunched over a laptop pretending everything is fine
- The officer has no sympathy. Sit up.