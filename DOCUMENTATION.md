# AURA (JARVIS / Muse Personal Intelligence System) — Complete Documentation

> A zero-dependency, local-first personal AI assistant inspired by **Muse (iPhone)** and **JARVIS (Iron Man)** — combining voice interaction, spatial Bento widgets, real neural biometric Face ID, live GPU/system telemetry, day-by-day AI & world news, full 2027 planning, zero-key music playback, and pluggable LLM intelligence.

---

## 1. Complete Tech Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Runtime & Server** | **Node.js v24 (ES Modules)** | Native `http`, `fs`, `path`, `crypto`, `os`, `child_process`, and `fetch` *(zero npm dependencies)* |
| **Frontend UI** | **HTML5, CSS3, Vanilla JS (ES6+)** | Spatial dark glassmorphic Bento dashboard, responsive CSS Grid/Flexbox, custom properties |
| **Graphics & Animation** | **HTML5 Canvas 2D & SVG** | Living reactive AI orb, 36-tick holographic telemetry ring, animated progress rings, Arc-Reactor boot preloader |
| **Typography** | **Google Fonts** | `Space Grotesk` (display), `Inter` (body), `JetBrains Mono` (telemetry/HUD) |
| **Voice & Sound** | **Web Speech API & Web Audio API** | Speech-to-text mic input, speech synthesis replies, hands-free loop, and synthesized tactile UI sound effects |
| **AI Brain** | **Google Gemini (`gemini-3.5-flash-lite`)** | Primary LLM with structured action-tag tool execution; pluggable **OpenAI-compatible APIs** (OpenAI, Groq, OpenRouter, Ollama) + built-in **Local Smart Mode** |
| **Biometric Security** | **`@vladmandic/face-api` (128-d CNN)** | 100% local offline neural face recognition (`TinyFaceDetector` + 68-point landmarks + `FaceRecognitionNet`) with server-side Euclidean distance matching & Backup ID/PIN fallback |
| **Persistence** | **Atomic Local JSON (`data/db.json`) + `localStorage`** | Private local storage for settings, tasks, notes, memories, chat history, 2027 calendar events, and face embeddings |
| **Hardware Telemetry** | **Node `os` + `nvidia-smi`** | Real-time CPU cores, RAM usage, uptime, OS info, and NVIDIA GPU model / VRAM / load / temperature |
| **Live External Feeds** | **Free, Zero-Key APIs** | YouTube Search + Embed Player, Hacker News Algolia API (AI Tech & Daily News), Hugging Face Daily Papers API, Open-Meteo Weather API, DuckDuckGo Instant Answer API |
| **Integrations** | **Google Calendar iCal (`.ics`) & Telegram Bot API** | Secret `.ics` agenda sync injected into Gemini's context + long-polling Telegram pocket bot bridge |
| **Desktop & Packaging** | **PWA + Windows PowerShell** | Installable web app manifest (`manifest.json`), frameless Edge/Chrome `--app` launcher, `Ctrl+Alt+A` shortcut script, and `aura.ps1` CLI |

---

## 2. System Architecture

```mermaid
flowchart TD
    UI["Browser / Desktop App UI (localhost:3030)"] --> API["Node.js HTTP Server (server.js)"]
    CLI["PowerShell CLI (aura.ps1)"] --> API
    TG["Telegram Pocket Bot (long polling)"] --> AGENT["Agent Engine (lib/agent.js)"]
    API --> AGENT
    API --> STORE["Atomic JSON Store (data/db.json)"]
    API --> GPU["System + nvidia-smi Telemetry"]
    API --> NEWS["HN Algolia + HF Daily Papers"]
    API --> MUSIC["YouTube Search & Embed"]
    API --> GCAL["Google Calendar iCal Sync (lib/google.js)"]
    AGENT --> GEMINI["Gemini 3.5 Flash Lite / OpenAI / Local Mode"]
    AGENT --> STORE
    UI --> FACE["Local face-api.js (128-d Embeddings)"]
    FACE --> API
    UI --> AUDIO["Web Speech API + Web Audio SFX"]
```

---

## 3. Project Folder Structure

```text
aura-assistant/
├── server.js                  # HTTP server, static file hosting (no-store), all REST API routes
├── package.json               # Project metadata & npm scripts (zero external dependencies)
├── start.ps1                  # One-click PowerShell launcher + opens browser
├── launch-desktop.ps1         # Launches frameless Edge/Chrome --app desktop window
├── create-shortcut.ps1        # Creates Desktop shortcut with global Ctrl+Alt+A hotkey
├── aura.ps1                   # PowerShell CLI bridge to talk directly to AURA
├── DOCUMENTATION.md           # Full technical documentation
├── README.md                  # Quick-start guide
├── data/
│   └── db.json                # Auto-created private local database (gitignored/local)
├── lib/
│   ├── store.js               # Atomic JSON read/write, defaults, key sanitization
│   ├── system.js              # Live OS/CPU/RAM/uptime + NVIDIA GPU telemetry (nvidia-smi)
│   ├── agent.js               # Gemini/OpenAI/Local engine, live telemetry injection, confirmation-guarded action tags
│   ├── google.js              # Zero-OAuth Google Calendar .ics parser & cache
│   └── telegram.js            # Zero-dependency Telegram Bot API long-polling bridge
└── public/
    ├── index.html             # App shell, preloader, Face ID modal, Bento HUD & all views
    ├── styles.css             # Spatial glassmorphic theme (Cyan / Violet / Emerald accents)
    ├── app.js                 # Orb canvas, SFX engine, voice loop, Face ID, widgets, music, calendar
    ├── manifest.json          # Installable PWA manifest
    ├── icon.svg               # Glowing vector app icon
    ├── vendor/
    │   └── face-api.min.js    # Local @vladmandic/face-api browser bundle (~1.3 MB)
    └── models/                # Local pretrained neural face weights (~6.7 MB)
        ├── tiny_face_detector_model-weights_manifest.json / .bin
        ├── face_landmark_68_tiny_model-weights_manifest.json / .bin
        └── face_recognition_model-weights_manifest.json / .bin
```

---

## 4. Core Features

1. **Cinematic Arc-Reactor Boot Preloader** — Fullscreen kinetic intro with 3 rotating rings, glowing core, live boot ticker, progress bar, and one-click `◉ Intro` replay.
2. **Spatial Bento Command HUD** — 5 live top widgets: **Chrono Clock**, **Momentum Completion Ring**, **25:00 Focus Timer**, **Top Priority quick-check**, and **Atmosphere Weather** (Open-Meteo, GPS toggle).
3. **Living Holographic Orb & Voice Loop** — Canvas-rendered fluid core + 36-tick telemetry ring + reactive equalizer bars. Supports **Hands-Free JARVIS Loop** (*listen → think → speak → listen again*), custom voice picker, speed, and pitch.
4. **Tactile Web Audio Sound Engine** — Synthesized hover ticks, tap chimes, nav glides, mic glow, send swoosh, and success chords with `SFX On/Off` toggle.
5. **AI Brain with Confirmation-Guarded Action Tags** — Gemini (`gemini-3.5-flash-lite`) receives live OS/CPU/RAM/GPU telemetry plus your open tasks, memories, notes, and upcoming Google Calendar events (marked untrusted). Proposal tags (`[[ADD_TASK|...]]`, `[[COMPLETE_TASK|...]]`, `[[ADD_MEMORY|...]]`, `[[SAVE_NOTE|...]]`) are **never auto-executed** — they render as **`Confirm` / `✕`** buttons and only mutate `data/db.json` via `POST /api/actions/apply` when explicitly approved. Automatically falls back to **Local Smart Mode** if offline or rate-limited.
6. **Neural Face ID Lock + Backup ID/PIN** — Offline 128-d face recognition via Euclidean distance (`< 0.50` = match), 4-sample enrollment averaging, custom 4–24 char Backup ID/PIN, and **👁 show/hide** visibility toggles.
7. **AURA Music (`♪ Music`)** — Zero-key YouTube song search & embedded theater player, mood chips, **Previous / Stop / Next**, Pinned Favorites (`localStorage`), and **`"play <song>"`** voice/chat trigger.
8. **System Pulse & Day-by-Day News (`⚡ System & AI News`)** — Live RAM bar, CPU cores, uptime, **NVIDIA RTX 4060 GPU telemetry** (VRAM, Load %, Temp °C), and a date-grouped feed combining **AI Tech**, **Hugging Face Daily Papers**, and **Daily World/Tech News**.
9. **Full 2027 Calendar (`▣ 2027 Calendar`)** — Interactive 12-month grid (Jan–Dec 2027) with click-to-pin persistent events, tags, and dot indicators.
10. **Telegram Pocket Bot & Google Calendar Sync** — Text AURA from your phone via `@BotFather` token and sync upcoming 7-day Google Calendar events via secret `.ics` URL.

---

## 5. REST API Reference

Base URL: `http://127.0.0.1:3030`

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/health` | `GET` | Server health, assistant name, active AI provider |
| `/api/state` | `GET` | Bootstraps settings, briefing, tasks, notes, memories, messages, projects, calendar, and Telegram status |
| `/api/chat` | `POST` | `{ message }` → sends to Gemini / OpenAI / Local engine with live system/GPU context; returns `pendingActions` for explicit user confirmation |
| `/api/actions/apply` | `POST` | Executes a user-confirmed action proposal (`ADD_TASK`, `COMPLETE_TASK`, `ADD_MEMORY`, `SAVE_NOTE`) |
| `/api/chat/clear` | `POST` | Clears chat history |
| `/api/tasks` | `GET / POST` | List or create tasks |
| `/api/tasks/:id` | `PATCH / DELETE` | Toggle completion, edit, or delete task |
| `/api/notes` | `GET / POST` | List or create notes |
| `/api/notes/:id` | `DELETE` | Delete note |
| `/api/memories` | `GET / POST` | List or save long-term memories |
| `/api/memories/:id` | `DELETE` | Forget memory |
| `/api/search?q=` | `GET` | Live DuckDuckGo Instant Answer lookup |
| `/api/calendar?refresh=1` | `GET` | Fetches & caches Google Calendar `.ics` events (next 7 days) |
| `/api/calendar2027` | `GET / POST` | List or pin 2027 calendar events |
| `/api/calendar2027/:id` | `DELETE` | Remove a 2027 calendar event |
| `/api/system` | `GET` | CPU, RAM, uptime, OS, AURA DB stats, and NVIDIA GPU telemetry (`nvidia-smi`) |
| `/api/news` | `GET` | Combined day-by-day feed: AI Tech (HN), HF Daily Papers, and Daily News |
| `/api/music/search?q=` | `GET` | Zero-key YouTube song search returning `id`, `title`, `channel`, `duration`, `thumb` |
| `/api/face/status` | `GET` | Returns `{ enabled, enrolled, hasBackupPin }` |
| `/api/face/enroll` | `POST` | Saves 128-d neural embedding & optional Backup ID/PIN |
| `/api/face/verify` | `POST` | Verifies `{ embedding }` (Euclidean distance `< 0.50`) or `{ pin }`; issues `HttpOnly; SameSite=Strict` `aura_session` cookie |
| `/api/face/logout` | `POST` | Revokes active `aura_session` cookie and locks all protected `/api/*` routes |
| `/api/face/pin` | `POST` | Sets or updates Backup ID/PIN independently (4–24 chars) |
| `/api/face/disable` | `POST` | Disables Face ID Lock |
| `/api/telegram/status` | `GET` | Returns live bot connection status & username |
| `/api/settings` | `POST` | Saves identity, accent, voice, AI keys, Calendar URL, and Telegram config |

---

## 6. Quick Start & Launch Commands

```powershell
# Standard PowerShell start
cd C:\Users\sudiksha\.gemini\antigravity\scratch\aura-assistant
node server.js

# Frameless desktop app window (starts server automatically if stopped)
powershell -ExecutionPolicy Bypass -File .\launch-desktop.ps1

# Create Desktop shortcut with Ctrl+Alt+A global hotkey
powershell -ExecutionPolicy Bypass -File .\create-shortcut.ps1

# Talk to AURA directly from Windows PowerShell
.\aura.ps1 "Brief me"
.\aura.ps1 "Add task review notes urgent"
```

---

## 7. Security, Privacy & Cost

- **Local-First Privacy:** All data (tasks, notes, memories, chats, face embeddings, API keys) is stored strictly in `data/db.json` on your machine. API keys and tokens are masked before being returned to the browser.
- **Server-Side API Access Control:** When Neural Face ID is enabled, every protected `/api/*` route requires an authenticated in-memory `HttpOnly; SameSite=Strict` `aura_session` cookie (returning `401 Unauthorized` when locked). Only `/api/health`, `/api/face/status`, `/api/face/verify`, and `/api/face/logout` remain accessible while locked.
- **Indirect Prompt-Injection Defense:** External calendar events are flagged as untrusted in the system prompt, and LLM-proposed action tags require explicit **`Confirm`** clicks before modifying local state.
- **No Telemetry / No Cloud Sandbox:** Bound to `127.0.0.1:3030` only; neural Face ID models run entirely offline in your browser.
- **Cost (\$0/month):**
  - Every local feature, YouTube Music search, Open-Meteo weather, HN/HF news feeds, Neural Face ID, Calendar sync, and Telegram Bot are **\$0**.
  - Only chat messages call Gemini API. On Google AI Studio's **Free tier** (no billing account linked), usage is **\$0** with automatic daily quota resets and automatic fallback to Local Smart Mode if rate-limited.

---

## 8. Troubleshooting

| Issue | Fix |
| :--- | :--- |
| `localhost refused to connect` | Start the server using `launch-desktop.ps1` or `node server.js`. |
| Old UI showing after an update | Press **`Ctrl + Shift + R`** in your browser/app window. |
| Gemini `404` model error | Ensure model is set to **`gemini-3.5-flash-lite`** in **Settings**. |
| Face ID can't detect in dark room | Click **`Use Backup PIN`** below the scanning ring and unlock with your Backup ID/PIN. |
| UI sounds silent | Ensure **`SFX On`** is enabled in the top bar and click once inside the window to unlock browser audio. |
| GPU shows `N/A` | Requires NVIDIA drivers with `nvidia-smi` on PATH. |

---

## 9. Roadmap Ideas

- Windows Hello WebAuthn (hardware IR Face / Fingerprint passkey)
- Full Gmail & Google Drive OAuth2 bridge
- Multi-playlist support & audio visualizer synced to the Living Orb
- Local LLM toggle (Ollama auto-detection)
- Scheduled daily morning briefings pushed to Telegram
