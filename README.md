# TOON TAMASHA — Personalized Cartoon Entertainment Arcade

> **"Upload Your Face. Become the Star. Do Crazy Things!"**
>
> **"Your Face. Your Cartoon. Your Madness!"**

TOON TAMASHA is a **100% free, zero-paid-API** interactive cartoon entertainment web application built for a College Tech Connect demonstration. Users upload a front-facing photograph once, transform it locally with Python OpenCV into a comic/cartoon face, attach that exact face onto a reusable modular 2D animated puppet, and perform across three distinct arcade stages:

1. **MAKE ME DANCE** (`dance.html`) — 6 original choreographed dance styles (Bollywood, Bhangra, Robot, Disco, Funny, Slow-Motion) with original local `.wav` music tracks, stage lighting, confetti, and funny captions.
2. **HYBRID HINDI COMEDY SINGING STUDIO — MAKE ME SING** (`sing.html`) — Dual-mode studio with zero paid APIs:
   - **Mode A (`REAL SONG MODE`)**: 10 original Hindi comedy song categories (`Exam Wala Gaana`, `Attendance Anthem`, `Mummy Ka Dar`, `Paisa Kahan Gaya`, `Hostel Life`, `Breakup Comedy`, `Single Life`, `Chai Lover`, `Assignment Pending`, `Wi-Fi Love`) + PIN-protected Team Recording Studio (`TOON_TAMASHA_ADMIN_PIN` env var, 3s countdown, live mic waveform, client PCM WAV encoding + optional FFmpeg/SciPy noise reduction & ducked backing mixing, timestamp stamping, overwrite protection). Tracks without recorded vocals honestly run in **KARAOKE INSTRUMENTAL MODE**.
   - **Mode B (`AUTO COMEDY RAP`)**: Topic-based offline Hindi/Hinglish/Kannada/English rhythmic comedy rap lyric generator paired dynamically with installed Windows WinRT Hindi speech voices (`Microsoft Hemant` / `Microsoft Kalpana` via `backend/services/winrt_tts_helper.ps1`) synced to exact measured `{start, end}` timestamps over a ducked beat, honestly labeled as **HINDI COMEDY RAP / SPOKEN RHYTHMIC PERFORMANCE**.
3. **PUNCH MY CARTOON** (`punch.html`) — Interactive non-graphic slapstick boxing arcade game with tap/click/keyboard punches (`J`, `K`, `L`, `Space`), wobbles, squash & stretch, dizzy stars, soft padded mat knockdowns, combo counters, local high scores, and cartoon SFX.
4. **CRICKET CHAMPION (`TOON TAMASHA CRICKET LEAGUE`)** (`cricket.html`) — Timing-based batting game inside a cartoon cricket stadium with bowler run-up, 3D-perspective incoming ball & sweet-spot timing ring, 6 shot styles (`Cover Drive`, `Pull Shot`, `Straight Drive`, `Lofted Shot`, `Helicopter Shot`, `Defensive Shot`), cricket uniform & bat props, scoreboard (runs, wickets, overs, 4s, 6s, high score), fireworks, and shot replay.
5. **SUPERHERO COSTUMES (`TOON TAMASHA SUPERHERO STUDIO`)** (`superhero.html`) — Full-body layered costume transformation preserving your exact uploaded cartoon face across 8 original categories (`Green Giant`, `Thunder Warrior`, `Star Shield Hero`, `Cosmic Titan`, `Armoured Hero`, `Web Hero`, `Dark Night Hero`, and `Custom Superhero` builder), 7 Superhero Stage Actions, and cross-activity costume persistence.

---

## Key Architecture & Features

- **Zero Paid API Cost**: No cloud AI image/video/music APIs, subscriptions, or trial keys. Everything runs locally on Flask + OpenCV + Pillow + NumPy and HTML5 Canvas + Web Audio + MediaRecorder.
- **Character Consistency**: One centralized session profile (`storage.js`) and one shared state-driven modular puppet renderer (`avatar-controller.js` + `avatar-state.js`) keep the user's exact cartoonized face, calibration offsets, outfit, and accessories consistent across Home, Dance, Sing, and Punch without re-uploading.
- **Local OpenCV Cartoon Engine (`POST /api/cartoonize`)**:
  - Validates JPEG/PNG/WEBP format, file size (<= 10 MB), and dimensions.
  - Corrects EXIF orientation, preserves high resolution up to `1024px` without aspect distortion, applies full-resolution edge-preserving & bilateral filtering, detail gating for eyes/lips, soft CIELAB shading (preserving natural skin tones), and smooth anti-aliased Scharr + DoG structural outlines.
  - Supports three styles: **Smooth Cartoon**, **3D Cartoon**, and **Comic Cartoon**, with adjustable intensity, outline strength, and color vibrancy.
  - Includes an interactive high-DPI manual crop/pan/zoom/rotate workbench (plus optional built-in OpenCV Haar cascade head-preserving framing hint that avoids cropping forehead or chin).
- **Video Recording & Export**:
  - Uses `canvas.captureStream(30)` + Web Audio `MediaStreamAudioDestinationNode` + `MediaRecorder` to record both animation and audio locally into downloadable `.webm` video clips.
  - Includes optional `POST /api/export/convert-mp4` conversion when local `ffmpeg` is installed on the machine.
- **Privacy-First Local Processing**:
  - Photographs are processed completely in memory on the local backend (`np.frombuffer` + `cv2.imdecode`) with zero permanent server file retention.
  - A **Clear My Photo** button wipes local browser `sessionStorage` and `localStorage` immediately.

---

## Project Structure

```text
toon_tamasha/
├── backend/
│   ├── app.py                     # Flask app serving frontend + API
│   ├── generate_audio_assets.py   # Local NumPy/SciPy/OS-TTS audio generator
│   ├── requirements.txt           # Python dependencies
│   ├── routes/
│   │   └── cartoon.py             # /api/health, /api/capabilities, /api/detect-face, /api/cartoonize, /api/export/convert-mp4
│   └── services/
│       └── cartoon_service.py     # OpenCV cartoonization & validation pipeline
├── frontend/
│   ├── index.html                 # Studio homepage (upload, crop, preview, calibrate, activities)
│   ├── dance.html                 # Activity 1: Make Me Dance
│   ├── sing.html                  # Activity 2: Make Me Sing
│   ├── punch.html                 # Activity 3: Punch My Cartoon
│   ├── css/                       # Modular arcade styles + responsive layout
│   ├── js/                        # Vanilla ES6 modules (puppet, state, upload, audio, export, activities)
│   └── assets/                    # Local JSON manifests, SVG art, and generated WAV audio tracks
└── tests/
    └── test_cartoon_api.py        # Automated backend pytest suite
```

---

## Installation & Running Locally

### Prerequisites
- **Python 3.10+** (tested on Python 3.13)
- Modern web browser (Chrome, Edge, or Firefox recommended for full `MediaRecorder` WebM + Web Audio support)
- *(Optional)* `ffmpeg` on system `PATH` if you also want `.mp4` conversion alongside native `.webm` downloads.

### Setup Steps (Windows PowerShell)

```powershell
# 1. Create and activate virtual environment
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install backend dependencies
pip install -r backend\requirements.txt

# 3. (Optional) Regenerate original local WAV audio assets if needed
# Note: scipy is required only when regenerating audio assets
python backend\generate_audio_assets.py

# 4. Run the application
python backend\app.py
```

### Setup Steps (macOS / Linux)

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
python backend/app.py
```

Once running, open **http://127.0.0.1:5000** in your browser!

---

## Running Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -v tests\test_cartoon_api.py
```

---

## Honest Technical Scope & Known Limitations

- **Local Computer Vision vs. Generative AI**: `/api/cartoonize` applies deterministic OpenCV bilateral filtering, stylization, edge thresholding, and optional radial caricature remapping to your photograph. It does not generate a new photorealistic 3D model or AI-illustrated portrait from scratch; front-facing well-lit photos yield the clearest results.
- **2D Layered Puppet Animation**: Dance, singing, and boxing performances use a modular 2D Canvas skeletal puppet with separated layers (legs, torso, neck, head + clipped cartoon face, arms, expression overlays) rather than AI-synthesized video.
- **Audio-Reactive Mouth Sync**: Singing mouth states (`closed`, `slight`, `open`, `smile`) are driven in real time by Web Audio API `AnalyserNode` amplitude/frequency energy rather than phoneme-level speech alignment, and singing tracks use pre-recorded original local audio or user microphone/uploaded audio (not AI voice cloning).
- **Video Export Formats**: Browser export produces `.webm` via `MediaRecorder` + `Canvas.captureStream()`. `.mp4` conversion requires `ffmpeg` installed locally; when `ffmpeg` is absent, the UI cleanly hides the MP4 button and provides working `.webm` downloads.
