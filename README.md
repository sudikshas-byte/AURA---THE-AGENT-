# AURA — Personal Intelligence System

A sleek, Muse + JARVIS inspired daily-use personal AI assistant built with **zero external dependencies** on Node.js 20+.

## Quick Start

```powershell
cd C:\Users\sudiksha\.gemini\antigravity\scratch\aura-assistant
node server.js
```

Then open **http://localhost:3030** (or run `./start.ps1` to launch and open your browser automatically).

## What's Included

- **Living AI Orb**: Animated canvas core that shifts between *Standby*, *Listening*, *Thinking*, and *Speaking* states.
- **Voice Mode**: Click the orb or mic icon to talk, and toggle auto-speak for spoken replies (Web Speech API).
- **Daily Briefing (`Today`)**: Greeting, completion ring, priority focus, and local workspace project scan.
- **Tasks & Reminders**: Create, prioritize, filter, complete, and delete tasks via UI or natural chat commands.
- **Memory & Notes Vault**: Persistent long-term memories and notes stored locally in `data/db.json`.
- **Pluggable AI Brain**: Works instantly in **Local Smart Mode** with zero API key. Switch to **Google Gemini** or any **OpenAI-compatible API** (OpenAI, Groq, OpenRouter, Ollama) right inside **Settings**.
- **Installable PWA**: Pin to your desktop or phone home screen.

## Example Voice / Chat Commands

- `Brief me`
- `Add task finish portfolio design urgent`
- `Remember that I prefer concise replies`
- `Note: Weekend app idea - voice journal`
- `Show my tasks`
- `Complete portfolio`
- `List my projects`
- `Search Gemini API`
