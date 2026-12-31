const state = {
  settings: {},
  briefing: null,
  tasks: [],
  notes: [],
  memories: [],
  messages: [],
  projects: [],
  calendar: { connected: false, events: [], error: "" },
  telegram: { running: false, botUsername: "", lastError: "" },
  events2027: [],
  selected2027Date: "2027-01-01",
  taskFilter: "all",
  orbMode: "idle", // idle | listening | thinking | speaking
  isListening: false
};

const VIEW_META = {
  hud: ["Command HUD", "Listening, remembering, and running your day."],
  today: ["Today's Briefing", "Your live snapshot, priorities, and local workspace."],
  tasks: ["Tasks & Reminders", "Capture fast, focus on what moves the needle."],
  vault: ["Memory & Notes", "Everything your assistant remembers and saves for you."],
  pulse: ["System Pulse & AI News", "Daily updates on your PC plus the latest AI & ML headlines."],
  calendar2027: ["2027 Calendar", "Full 12-month planner — click any date to pin events & goals."],
  music: ["AURA Music", "Search and play any song on Earth — zero login, zero API key."],
  settings: ["Settings & Integrations", "Tune identity, voice, AI engine, and integrations."]
};

// ===== Smooth Muse / JARVIS UI Sound Engine (Web Audio API) =====
let audioCtx = null;
let sfxEnabled = localStorage.getItem("aura_sfx") !== "off";

function getAudioCtx() {
  if (!sfxEnabled) return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audioCtx = new Ctx();
  }
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

// Unlock AudioContext immediately on first user gesture
function unlockAudio() {
  const ctx = getAudioCtx();
  if (ctx && ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }
}
window.addEventListener("pointerdown", unlockAudio, { once: true, passive: true });
window.addEventListener("keydown", unlockAudio, { once: true, passive: true });

function playTone(freq, duration = 0.1, type = "sine", gainPeak = 0.11, slideTo = null) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  } catch {}
}

function playSfx(kind = "tap") {
  if (!sfxEnabled) return;
  if (kind === "hover") {
    playTone(720, 0.04, "sine", 0.03, 860);
  } else if (kind === "tap") {
    playTone(540, 0.09, "sine", 0.095, 760);
  } else if (kind === "nav") {
    playTone(440, 0.09, "triangle", 0.085, 620);
    setTimeout(() => playTone(740, 0.12, "sine", 0.075), 55);
  } else if (kind === "send") {
    playTone(390, 0.1, "sine", 0.095, 650);
    setTimeout(() => playTone(820, 0.14, "sine", 0.08, 1020), 60);
  } else if (kind === "micOn") {
    playTone(480, 0.11, "sine", 0.11, 720);
    setTimeout(() => playTone(920, 0.15, "sine", 0.085), 70);
  } else if (kind === "micOff") {
    playTone(620, 0.11, "sine", 0.085, 360);
  } else if (kind === "success") {
    playTone(523.25, 0.11, "sine", 0.1);
    setTimeout(() => playTone(659.25, 0.12, "sine", 0.095), 70);
    setTimeout(() => playTone(783.99, 0.18, "sine", 0.09), 140);
  } else if (kind === "receive") {
    playTone(520, 0.1, "sine", 0.07, 620);
  }
}

function syncSfxBtn() {
  const lbl = document.getElementById("sfxLabel");
  const icon = document.getElementById("sfxIcon");
  if (lbl) lbl.textContent = sfxEnabled ? "SFX On" : "SFX Off";
  if (icon) icon.textContent = sfxEnabled ? "✦" : "○";
}

// ===== Helpers =====
function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatText(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/_(.+?)_/g, "<em>$1</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\n/g, "<br />");
}

function toast(msg) {
  const stack = document.getElementById("toastStack");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...opts
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

// ===== Living JARVIS / Muse Orb =====
const orbCanvas = document.getElementById("orbCanvas");
const orbCtx = orbCanvas.getContext("2d");
let orbPhase = 0;

function getAccentColors() {
  const accent = state.settings.themeAccent || "cyan";
  if (accent === "violet") return ["192,132,252", "236,72,153"];
  if (accent === "emerald") return ["52,211,153", "6,182,212"];
  return ["34,211,238", "59,130,246"];
}

function setOrbMode(mode) {
  state.orbMode = mode;
  const label = document.getElementById("orbStateLabel");
  const eq = document.getElementById("eqBars");
  const map = {
    idle: "STANDBY",
    listening: "LISTENING",
    thinking: "THINKING",
    speaking: "SPEAKING"
  };
  label.textContent = map[mode] || "STANDBY";
  if (eq) eq.classList.toggle("active", mode === "listening" || mode === "speaking" || mode === "thinking");
}

function drawOrb() {
  const w = orbCanvas.width;
  const h = orbCanvas.height;
  const cx = w / 2;
  const cy = h / 2;
  orbCtx.clearRect(0, 0, w, h);

  const [c1, c2] = getAccentColors();
  const mode = state.orbMode;
  const speed = mode === "thinking" ? 0.055 : mode === "listening" ? 0.045 : mode === "speaking" ? 0.04 : 0.016;
  orbPhase += speed;

  const pulse =
    mode === "listening"
      ? 10 * Math.sin(orbPhase * 2.2)
      : mode === "speaking"
        ? 8 * Math.sin(orbPhase * 3.1)
        : mode === "thinking"
          ? 5 * Math.sin(orbPhase * 2.6)
          : 4 * Math.sin(orbPhase);

  // Outer aura glow
  const glow = orbCtx.createRadialGradient(cx, cy, 24, cx, cy, 138 + pulse);
  glow.addColorStop(0, `rgba(${c1}, 0.34)`);
  glow.addColorStop(0.55, `rgba(${c2}, 0.14)`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  orbCtx.fillStyle = glow;
  orbCtx.beginPath();
  orbCtx.arc(cx, cy, 145, 0, Math.PI * 2);
  orbCtx.fill();

  // Arc rings (JARVIS touch)
  for (let i = 0; i < 3; i++) {
    const r = 92 + i * 16 + pulse * 0.25;
    orbCtx.save();
    orbCtx.translate(cx, cy);
    orbCtx.rotate(orbPhase * (i % 2 === 0 ? 0.7 : -0.55) + i * 1.4);
    orbCtx.strokeStyle = `rgba(${i === 1 ? c2 : c1}, ${0.28 + (mode !== "idle" ? 0.25 : 0)})`;
    orbCtx.lineWidth = i === 0 ? 2 : 1.25;
    orbCtx.beginPath();
    orbCtx.arc(0, 0, r, 0, Math.PI * (0.65 + i * 0.18));
    orbCtx.stroke();
    orbCtx.beginPath();
    orbCtx.arc(0, 0, r, Math.PI, Math.PI * (1.52 + i * 0.12));
    orbCtx.stroke();
    orbCtx.restore();
  }

  // Holographic HUD ticks ring
  orbCtx.save();
  orbCtx.translate(cx, cy);
  orbCtx.rotate(-orbPhase * 0.18);
  const ticks = 36;
  for (let i = 0; i < ticks; i++) {
    const a = (i / ticks) * Math.PI * 2;
    const major = i % 3 === 0;
    const r1 = 132;
    const r2 = major ? 140 : 136;
    orbCtx.strokeStyle = `rgba(${c1}, ${major ? 0.42 : 0.16})`;
    orbCtx.lineWidth = major ? 1.6 : 1;
    orbCtx.beginPath();
    orbCtx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    orbCtx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    orbCtx.stroke();
  }
  orbCtx.restore();

  // Fluid Muse core blob
  orbCtx.save();
  orbCtx.translate(cx, cy);
  orbCtx.beginPath();
  const points = 72;
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * Math.PI * 2;
    const amp = mode === "speaking" ? 8 : mode === "listening" ? 9 : mode === "thinking" ? 6 : 3.5;
    const r =
      62 +
      Math.sin(a * 3 + orbPhase * 1.8) * amp +
      Math.cos(a * 5 - orbPhase * 1.3) * (amp * 0.55) +
      pulse * 0.35;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) orbCtx.moveTo(x, y);
    else orbCtx.lineTo(x, y);
  }
  orbCtx.closePath();

  const coreGrad = orbCtx.createRadialGradient(-16, -18, 6, 0, 0, 74);
  coreGrad.addColorStop(0, "rgba(255,255,255,0.92)");
  coreGrad.addColorStop(0.32, `rgba(${c1}, 0.86)`);
  coreGrad.addColorStop(0.75, `rgba(${c2}, 0.55)`);
  coreGrad.addColorStop(1, `rgba(${c2}, 0.12)`);
  orbCtx.fillStyle = coreGrad;
  orbCtx.fill();
  orbCtx.restore();

  requestAnimationFrame(drawOrb);
}

// ===== Voice (Web Speech API) =====
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

function initVoice() {
  if (!SpeechRecognition) return;
  recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    state.isListening = true;
    document.getElementById("micBtn").classList.add("listening");
    setOrbMode("listening");
  };

  recognition.onend = () => {
    state.isListening = false;
    document.getElementById("micBtn").classList.remove("listening");
    if (state.orbMode === "listening") setOrbMode("idle");
  };

  recognition.onerror = () => {
    state.isListening = false;
    document.getElementById("micBtn").classList.remove("listening");
    setOrbMode("idle");
  };

  recognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || "";
    if (transcript) {
      document.getElementById("chatInput").value = transcript;
      sendChat(transcript);
    }
  };
}

function toggleListening() {
  if (!recognition) {
    toast("Voice input isn't supported in this browser — try Chrome or Edge.");
    return;
  }
  if (state.isListening) {
    playSfx("micOff");
    recognition.stop();
  } else {
    playSfx("micOn");
    window.speechSynthesis?.cancel();
    recognition.start();
  }
}

function populateVoices() {
  if (!("speechSynthesis" in window)) return;
  const select = document.getElementById("setVoiceName");
  if (!select) return;
  const voices = window.speechSynthesis.getVoices();
  const current = state.settings.voiceName || "";
  select.innerHTML =
    `<option value="">System Default</option>` +
    voices
      .map(
        (v) =>
          `<option value="${esc(v.name)}" ${v.name === current ? "selected" : ""}>${esc(v.name)} (${esc(v.lang)})</option>`
      )
      .join("");
}

if ("speechSynthesis" in window) {
  window.speechSynthesis.onvoiceschanged = populateVoices;
}

function speakText(raw, { force = false } = {}) {
  if ((!state.settings.autoSpeak && !force) || !("speechSynthesis" in window)) return;
  const plain = String(raw)
    .replace(/\*\*|_|`/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .slice(0, 420);
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(plain);
  const voices = window.speechSynthesis.getVoices();
  if (state.settings.voiceName) {
    const match = voices.find((v) => v.name === state.settings.voiceName);
    if (match) utter.voice = match;
  }
  utter.rate = Number(state.settings.voiceRate) || 1.0;
  utter.pitch = Number(state.settings.voicePitch) || 1.0;
  utter.onstart = () => setOrbMode("speaking");
  utter.onend = () => {
    if (state.orbMode === "speaking") setOrbMode("idle");
    if (!force && state.settings.handsFree && recognition && !state.isListening) {
      setTimeout(() => {
        if (state.settings.handsFree && !state.isListening) {
          try {
            recognition.start();
          } catch {}
        }
      }, 350);
    }
  };
  utter.onerror = () => {
    if (state.orbMode === "speaking") setOrbMode("idle");
  };
  window.speechSynthesis.speak(utter);
}

// ===== Rendering =====
function renderAll() {
  renderSettingsHeader();
  renderChat();
  renderToday();
  renderTasks();
  renderVault();
  renderSettingsForm();
}

function renderSettingsHeader() {
  const s = state.settings;
  document.body.dataset.accent = s.themeAccent || "cyan";
  document.getElementById("brandName").textContent = s.assistantName || "AURA";
  document.title = `${s.assistantName || "AURA"} — Personal Intelligence`;

  const providerNames = {
    local: "Local Smart Mode",
    gemini: `Gemini (${s.geminiModel || "flash"})`,
    openai: `OpenAI (${s.openaiModel || "gpt"})`
  };
  document.getElementById("engineLabel").textContent = providerNames[s.provider] || "Local Smart Mode";

  const autoSpeak = Boolean(s.autoSpeak);
  document.getElementById("voiceIcon").textContent = autoSpeak ? "🔊" : "🔇";
  document.getElementById("voiceLabel").textContent = autoSpeak ? "Voice On" : "Muted";

  const handsFree = Boolean(s.handsFree);
  const hfBtn = document.getElementById("handsFreeBtn");
  document.getElementById("handsFreeLabel").textContent = handsFree ? "Loop ON" : "JARVIS Loop";
  hfBtn.style.borderColor = handsFree ? "rgba(var(--accent-rgb), 0.7)" : "";
  hfBtn.style.boxShadow = handsFree ? "0 0 18px rgba(var(--accent-rgb), 0.25)" : "";
}

function renderChat() {
  const box = document.getElementById("chatMessages");
  box.innerHTML = state.messages
    .map((m) => {
      const time = m.timestamp
        ? new Date(m.timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
        : "";
      const modeTag = m.meta?.mode ? ` · ${m.meta.mode}` : "";
      const chips = Array.isArray(m.meta?.actions) && m.meta.actions.length
        ? `<div class="action-chips">${m.meta.actions.map((a) => `<span class="action-chip">✓ ${esc(a.label)}</span>`).join("")}</div>`
        : "";
      const pending = Array.isArray(m.meta?.pendingActions) && m.meta.pendingActions.length
        ? `<div class="action-chips">${m.meta.pendingActions
            .map(
              (pa) => `
          <span class="action-chip" style="background:rgba(251,191,36,0.14);color:#fde68a;border-color:rgba(251,191,36,0.35);display:inline-flex;align-items:center;gap:6px">
            <span>${esc(pa.label)}</span>
            <button type="button" class="mini-btn accent" data-confirm-act='${esc(JSON.stringify(pa))}' style="padding:2px 8px;font-size:0.66rem">Confirm</button>
            <button type="button" class="mini-btn" data-dismiss-act="${esc(pa.id)}" style="padding:2px 6px;font-size:0.66rem">✕</button>
          </span>`
            )
            .join("")}</div>`
        : "";
      return `
        <div class="msg ${m.role === "user" ? "user" : "assistant"}">
          <div>${formatText(m.content)}</div>
          ${chips}
          ${pending}
          <div class="msg-meta">${esc(time)}${esc(modeTag)}</div>
        </div>
      `;
    })
    .join("");
  box.scrollTop = box.scrollHeight;
}

function renderToday() {
  const b = state.briefing;
  if (!b) return;
  document.getElementById("orbGreeting").textContent = b.greeting;
  document.getElementById("orbFocus").textContent = b.focusTask
    ? `Next focus: ${b.focusTask.title}`
    : b.summaryText;

  document.getElementById("todayDateLabel").textContent = b.dateLabel;
  document.getElementById("todayGreeting").textContent = b.greeting;
  document.getElementById("todaySummary").textContent = b.summaryText;

  document.getElementById("navOpenTasks").textContent = b.stats.openTasks;
  document.getElementById("statOpen").textContent = b.stats.openTasks;
  document.getElementById("statHigh").textContent = b.stats.highPriorityCount;
  document.getElementById("statMemories").textContent = b.stats.memoriesCount;
  document.getElementById("statNotes").textContent = b.stats.notesCount;

  const pct = b.stats.completionPct || 0;
  document.getElementById("ringPct").textContent = `${pct}%`;
  const circumference = 264;
  document.getElementById("ringFg").style.strokeDashoffset =
    circumference - (circumference * pct) / 100;

  // HUD Bento Widgets
  const wPct = document.getElementById("wRingPct");
  if (wPct) {
    wPct.textContent = `${pct}%`;
    document.getElementById("wRingFg").style.strokeDashoffset = 150.8 - (150.8 * pct) / 100;
    document.getElementById("wOpenCount").textContent = `${b.stats.openTasks} Open`;
    document.getElementById("wDoneSub").textContent = `${b.stats.completedTasks} completed`;
    document.getElementById("wHighTag").textContent = `${b.stats.highPriorityCount} High`;

    const focus = b.focusTask;
    const fTitle = document.getElementById("wFocusTitle");
    const fMeta = document.getElementById("wFocusMeta");
    const fCheck = document.getElementById("wFocusCheck");
    if (focus) {
      fTitle.textContent = focus.title;
      fMeta.textContent = `${focus.priority.toUpperCase()} · ${focus.category || "Personal"}`;
      fCheck.style.display = "inline-flex";
      fCheck.dataset.toggleTask = focus.id;
    } else {
      fTitle.textContent = "All clear — enjoy the flow!";
      fMeta.textContent = "Zero urgent tasks";
      fCheck.style.display = "none";
      delete fCheck.dataset.toggleTask;
    }

    const aiDot = document.getElementById("telAiDot");
    const aiLbl = document.getElementById("telAiLbl");
    if (aiLbl) aiLbl.textContent = (state.settings.provider || "local").toUpperCase();
    if (aiDot) aiDot.classList.toggle("on", true);
    document.getElementById("telCalDot")?.classList.toggle("on", Boolean(state.calendar?.connected));
    document.getElementById("telTgDot")?.classList.toggle("on", Boolean(state.telegram?.running));
    const memLbl = document.getElementById("telMemLbl");
    if (memLbl) memLbl.textContent = `${b.stats.memoriesCount} MEM`;
  }

  const open = state.tasks.filter((t) => !t.completed).slice(0, 5);
  document.getElementById("todayTaskList").innerHTML = open.length
    ? open
        .map(
          (t) => `
      <div class="item-row">
        <div class="item-left">
          <button class="check-btn" data-toggle-task="${esc(t.id)}" title="Mark done"></button>
          <div>
            <div class="item-title">${esc(t.title)}</div>
            <div class="item-sub"><span class="prio-${esc(t.priority)}">${esc(t.priority)}</span> · ${esc(t.category)}</div>
          </div>
        </div>
      </div>`
        )
        .join("")
    : `<div class="empty-state">All clear — no open tasks!</div>`;

  document.getElementById("todayProjectsList").innerHTML = state.projects.length
    ? state.projects.map((p) => `<span class="project-chip">${esc(p.name)}</span>`).join("")
    : `<div class="empty-state">No sibling project folders detected.</div>`;

  const calEl = document.getElementById("todayCalendarList");
  const events = state.calendar?.events || [];
  if (!state.settings.googleCalendarUrl) {
    calEl.innerHTML = `<div class="empty-state">Connect your Google Calendar iCal URL in Settings to see upcoming events here.</div>`;
  } else if (state.calendar?.error) {
    calEl.innerHTML = `<div class="empty-state">Calendar sync issue: ${esc(state.calendar.error)}</div>`;
  } else if (!events.length) {
    calEl.innerHTML = `<div class="empty-state">No upcoming events in the next 7 days.</div>`;
  } else {
    calEl.innerHTML = events
      .slice(0, 6)
      .map(
        (ev) => `
      <div class="item-row">
        <div>
          <div class="item-title">${ev.isToday ? "● " : ""}${esc(ev.title)}</div>
          <div class="item-sub">${esc(ev.dateLabel)} · ${esc(ev.timeLabel)}${ev.location ? ` · ${esc(ev.location)}` : ""}</div>
        </div>
      </div>`
      )
      .join("");
  }
}

function renderTasks() {
  let list = state.tasks;
  if (state.taskFilter === "open") list = list.filter((t) => !t.completed);
  else if (state.taskFilter === "done") list = list.filter((t) => t.completed);
  else if (state.taskFilter === "high") list = list.filter((t) => t.priority === "high" && !t.completed);

  const el = document.getElementById("tasksList");
  el.innerHTML = list.length
    ? list
        .map(
          (t) => `
      <div class="item-row ${t.completed ? "completed" : ""}">
        <div class="item-left">
          <button class="check-btn ${t.completed ? "checked" : ""}" data-toggle-task="${esc(t.id)}">${t.completed ? "✓" : ""}</button>
          <div>
            <div class="item-title">${esc(t.title)}</div>
            <div class="item-sub">
              <span class="prio-${esc(t.priority)}">${esc(t.priority)}</span>
              · ${esc(t.category || "Personal")}
              ${t.dueDate ? `· due ${esc(t.dueDate)}` : ""}
            </div>
          </div>
        </div>
        <button class="del-btn" data-del-task="${esc(t.id)}" title="Delete">✕</button>
      </div>`
        )
        .join("")
    : `<div class="empty-state">No tasks in this filter.</div>`;
}

function renderVault() {
  const memEl = document.getElementById("memoriesList");
  memEl.innerHTML = state.memories.length
    ? state.memories
        .map(
          (m) => `
      <div class="item-row">
        <div>
          <div class="item-title">${esc(m.fact)}</div>
          <div class="item-sub">${esc(m.category)}</div>
        </div>
        <button class="del-btn" data-del-mem="${esc(m.id)}" title="Forget">✕</button>
      </div>`
        )
        .join("")
    : `<div class="empty-state">No memories saved yet.</div>`;

  const noteEl = document.getElementById("notesList");
  noteEl.innerHTML = state.notes.length
    ? state.notes
        .map(
          (n) => `
      <div class="item-row">
        <div>
          <div class="item-title">${esc(n.title)}</div>
          <div class="item-sub">${esc(n.content)}</div>
        </div>
        <button class="del-btn" data-del-note="${esc(n.id)}" title="Delete">✕</button>
      </div>`
        )
        .join("")
    : `<div class="empty-state">No notes yet.</div>`;
}

function renderSettingsForm() {
  const s = state.settings;
  document.getElementById("setAssistantName").value = s.assistantName || "AURA";
  document.getElementById("setUserName").value = s.userName || "";
  document.getElementById("setThemeAccent").value = s.themeAccent || "cyan";
  document.getElementById("setProvider").value = s.provider || "local";
  document.getElementById("setGeminiKey").value = s.geminiApiKey || "";
  document.getElementById("setGeminiModel").value = s.geminiModel || "gemini-3.5-flash-lite";
  document.getElementById("setOpenaiKey").value = s.openaiApiKey || "";
  document.getElementById("setOpenaiBaseUrl").value = s.openaiBaseUrl || "https://api.openai.com/v1";
  document.getElementById("setOpenaiModel").value = s.openaiModel || "gpt-4o-mini";
  document.getElementById("setAutoSpeak").checked = Boolean(s.autoSpeak);
  document.getElementById("setHandsFree").checked = Boolean(s.handsFree);
  document.getElementById("setVoiceRate").value = s.voiceRate || 1.0;
  document.getElementById("setVoicePitch").value = s.voicePitch || 1.0;
  document.getElementById("rateVal").textContent = `${Number(s.voiceRate || 1.0).toFixed(2)}x`;
  document.getElementById("pitchVal").textContent = Number(s.voicePitch || 1.0).toFixed(2);
  document.getElementById("setGoogleCalUrl").value = s.googleCalendarUrl || "";
  document.getElementById("setTgEnabled").checked = Boolean(s.telegramEnabled);
  document.getElementById("setTgToken").value = s.telegramBotToken || "";
  document.getElementById("setTgChatId").value = s.telegramAllowedChatId || "";

  const faceBadge = document.getElementById("faceStatusBadge");
  const enrollBtn = document.getElementById("enrollFaceBtn");
  const disableBtn = document.getElementById("disableFaceBtn");
  const lockBtn = document.getElementById("lockBtn");
  if (faceBadge) {
    faceBadge.textContent = s.faceLockEnabled
      ? "Active"
      : s.faceEnrolled
        ? "Enrolled (Off)"
        : "Not Enrolled";
    faceBadge.className = `badge ${s.faceLockEnabled ? "badge-on" : "badge-soon"}`;
  }
  if (enrollBtn) enrollBtn.textContent = s.faceEnrolled ? "Re-enroll My Face" : "Enroll My Face";
  if (disableBtn) disableBtn.style.display = s.faceLockEnabled ? "inline-flex" : "none";
  if (lockBtn) lockBtn.style.display = s.faceLockEnabled ? "inline-flex" : "none";

  const calBadge = document.getElementById("calStatusBadge");
  calBadge.textContent = state.calendar?.connected
    ? `Synced (${state.calendar.events?.length || 0})`
    : state.calendar?.error
      ? "Error"
      : "Not Connected";
  calBadge.className = `badge ${state.calendar?.connected ? "badge-on" : "badge-soon"}`;

  const tgBadge = document.getElementById("tgStatusBadge");
  tgBadge.textContent = state.telegram?.running
    ? `@${state.telegram.botUsername || "live"}`
    : state.telegram?.lastError
      ? "Error"
      : "Off";
  tgBadge.className = `badge ${state.telegram?.running ? "badge-on" : "badge-soon"}`;

  populateVoices();
  syncProviderBoxes();
}

function syncProviderBoxes() {
  const p = document.getElementById("setProvider").value;
  document.getElementById("geminiBox").classList.toggle("show", p === "gemini");
  document.getElementById("openaiBox").classList.toggle("show", p === "openai");
}

// ===== Actions =====
function switchView(viewId) {
  document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
  document.getElementById(`view-${viewId}`)?.classList.add("active");
  document.querySelector(`.nav-btn[data-view="${viewId}"]`)?.classList.add("active");
  const [title, sub] = VIEW_META[viewId] || VIEW_META.hud;
  document.getElementById("pageTitle").textContent = title;
  document.getElementById("pageSub").textContent = sub;
  if (viewId === "pulse") {
    loadSystemStats();
    loadAiNews();
  } else if (viewId === "calendar2027") {
    loadCalendar2027();
  } else if (viewId === "music") {
    renderMusicFavs();
  }
}

// ===== AURA Music Player (Zero-key YouTube Search + Embed) =====
const musicState = {
  tracks: [],
  currentIndex: -1,
  currentTrack: null,
  favs: JSON.parse(localStorage.getItem("aura_music_favs") || "[]")
};

function saveMusicFavs() {
  localStorage.setItem("aura_music_favs", JSON.stringify(musicState.favs));
}

function playTrack(track, index = -1) {
  if (!track || !track.id) return;
  musicState.currentTrack = track;
  musicState.currentIndex = index;
  const iframe = document.getElementById("musicIframe");
  const empty = document.getElementById("musicEmptyState");
  if (empty) empty.style.display = "none";
  if (iframe) {
    iframe.style.display = "block";
    iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(track.id)}?autoplay=1&rel=0`;
  }
  document.getElementById("musicNowTitle").textContent = track.title;
  document.getElementById("musicNowChannel").textContent = `${track.channel}${track.duration ? ` · ${track.duration}` : ""}`;
  document.getElementById("musicOpenExternal").href = `https://music.youtube.com/watch?v=${encodeURIComponent(track.id)}`;
  renderMusicResults();
  playSfx("success");
}

function stopMusic() {
  const iframe = document.getElementById("musicIframe");
  const empty = document.getElementById("musicEmptyState");
  if (iframe) {
    iframe.src = "";
    iframe.style.display = "none";
  }
  if (empty) empty.style.display = "flex";
  musicState.currentTrack = null;
  document.getElementById("musicNowTitle").textContent = "Nothing playing";
  document.getElementById("musicNowChannel").textContent = "Zero-key YouTube player · Ready";
  renderMusicResults();
}

function renderMusicResults() {
  const grid = document.getElementById("musicResultsGrid");
  const count = document.getElementById("musicResultsCount");
  if (!grid) return;
  if (count) count.textContent = `${musicState.tracks.length} tracks`;
  if (!musicState.tracks.length) {
    grid.innerHTML = `<div class="empty-state">Search any song above or pick a mood chip to fill your queue!</div>`;
    return;
  }
  grid.innerHTML = musicState.tracks
    .map((t, i) => {
      const playing = musicState.currentTrack?.id === t.id;
      return `
      <button type="button" class="track-card ${playing ? "playing" : ""}" data-play-idx="${i}">
        <div class="track-thumb-wrap">
          <img src="${esc(t.thumb)}" alt="${esc(t.title)}" loading="lazy" />
          ${t.duration ? `<span class="track-dur">${esc(t.duration)}</span>` : ""}
        </div>
        <div class="track-info">
          <div class="track-title">${playing ? "▶ " : ""}${esc(t.title)}</div>
          <div class="track-ch">${esc(t.channel)}</div>
        </div>
      </button>`;
    })
    .join("");
}

function renderMusicFavs() {
  const el = document.getElementById("musicFavList");
  const count = document.getElementById("musicFavCount");
  if (!el) return;
  if (count) count.textContent = musicState.favs.length;
  el.innerHTML = musicState.favs.length
    ? musicState.favs
        .map(
          (f, idx) => `
      <div class="item-row">
        <div style="flex:1;cursor:pointer" data-play-fav="${idx}">
          <div class="item-title">♪ ${esc(f.title)}</div>
          <div class="item-sub">${esc(f.channel)}${f.duration ? ` · ${esc(f.duration)}` : ""}</div>
        </div>
        <button class="del-btn" data-del-fav="${esc(f.id)}" title="Remove">✕</button>
      </div>`
        )
        .join("")
    : `<div class="empty-state">Tap <strong>★ Pin</strong> while a song plays to save it here!</div>`;
}

async function searchMusic(query, { autoPlayFirst = true } = {}) {
  const q = String(query || "").trim();
  if (!q) return;
  document.getElementById("musicResultsHeading").textContent = `Results for "${q}"`;
  document.getElementById("musicResultsGrid").innerHTML = `<div class="empty-state">Searching YouTube for "${esc(q)}"...</div>`;
  try {
    const data = await api(`/api/music/search?q=${encodeURIComponent(q)}`);
    musicState.tracks = data.tracks || [];
    if (data.fallbackUrl) {
      document.getElementById("musicOpenExternal").href = data.fallbackUrl;
    }
    renderMusicResults();
    if (autoPlayFirst && musicState.tracks.length > 0) {
      playTrack(musicState.tracks[0], 0);
    } else if (!musicState.tracks.length) {
      toast("No embedded results — try the ↗ YT Music button!");
    }
  } catch (err) {
    toast(`Music search failed: ${err.message}`);
  }
}

document.getElementById("musicSearchForm")?.addEventListener("submit", (e) => {
  e.preventDefault();
  searchMusic(document.getElementById("musicSearchInput").value, { autoPlayFirst: true });
});

document.getElementById("musicMoods")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-music-q]");
  if (!btn) return;
  document.getElementById("musicSearchInput").value = btn.dataset.musicQ;
  searchMusic(btn.dataset.musicQ, { autoPlayFirst: true });
});

document.getElementById("musicPrevBtn")?.addEventListener("click", () => {
  if (!musicState.tracks.length) return;
  const idx = musicState.currentIndex > 0 ? musicState.currentIndex - 1 : musicState.tracks.length - 1;
  playTrack(musicState.tracks[idx], idx);
});

document.getElementById("musicNextBtn")?.addEventListener("click", () => {
  if (!musicState.tracks.length) return;
  const idx = (musicState.currentIndex + 1) % musicState.tracks.length;
  playTrack(musicState.tracks[idx], idx);
});

document.getElementById("musicStopBtn")?.addEventListener("click", () => {
  playSfx("micOff");
  stopMusic();
});

document.getElementById("musicSaveFavBtn")?.addEventListener("click", () => {
  const t = musicState.currentTrack;
  if (!t) return toast("Play a song first to pin it!");
  if (musicState.favs.some((f) => f.id === t.id)) return toast("Already pinned in Favorites!");
  musicState.favs.unshift(t);
  saveMusicFavs();
  renderMusicFavs();
  playSfx("success");
  toast(`Pinned "${t.title.slice(0, 32)}"`);
});

document.body.addEventListener("click", (e) => {
  const card = e.target.closest("[data-play-idx]");
  if (card) {
    const idx = Number(card.dataset.playIdx);
    playTrack(musicState.tracks[idx], idx);
    return;
  }
  const favPlay = e.target.closest("[data-play-fav]");
  if (favPlay) {
    const idx = Number(favPlay.dataset.playFav);
    playTrack(musicState.favs[idx], -1);
    return;
  }
  const favDel = e.target.closest("[data-del-fav]");
  if (favDel) {
    const id = favDel.dataset.delFav;
    musicState.favs = musicState.favs.filter((f) => f.id !== id);
    saveMusicFavs();
    renderMusicFavs();
    playSfx("tap");
    toast("Removed from Favorites");
  }
});

// ===== Live System Pulse (+ GPU) & Day-by-Day AI/Daily News =====
let cachedNewsItems = [];
let activeNewsFilter = "all";

async function loadSystemStats() {
  try {
    const s = await api("/api/system");
    document.getElementById("sysMem").textContent = `${s.memory.usedPct}%`;
    document.getElementById("sysMemBar").style.width = `${s.memory.usedPct}%`;
    document.getElementById("sysMemSub").textContent = `${s.memory.usedGb} / ${s.memory.totalGb} GB used`;

    const g = s.gpu || {};
    const gpuLoadEl = document.getElementById("sysGpuLoad");
    if (gpuLoadEl) {
      if (g.available) {
        gpuLoadEl.textContent = `${g.utilPct}%`;
        document.getElementById("sysGpuBar").style.width = `${g.vramPct}%`;
        document.getElementById("sysGpuName").textContent = g.name;
        const tempEl = document.getElementById("sysGpuTemp");
        tempEl.textContent = `${g.tempC}°C`;
        tempEl.style.color = g.tempC >= 80 ? "#fb7185" : g.tempC >= 68 ? "#fbbf24" : "#34d399";
        document.getElementById("sysGpuVram").textContent = `VRAM ${g.vramUsedMb} / ${g.vramTotalMb} MiB (${g.vramPct}%)`;
      } else {
        gpuLoadEl.textContent = "N/A";
        document.getElementById("sysGpuName").textContent = g.name || "No NVIDIA GPU";
        document.getElementById("sysGpuTemp").textContent = "--°C";
        document.getElementById("sysGpuVram").textContent = "VRAM unavailable";
      }
    }

    document.getElementById("sysCores").textContent = `${s.cpuCores} Cores`;
    document.getElementById("sysCpuModel").textContent = s.cpuModel;
    document.getElementById("sysUptime").textContent = s.uptimeLabel;
    document.getElementById("sysOs").textContent = `${s.hostname} · ${s.platform}`;
    document.getElementById("sysAuraCount").textContent = `${s.auraStats.memories} Mem`;
    document.getElementById("sysNode").textContent = `${s.auraStats.openTasks} open tasks · Node ${s.nodeVersion}`;
  } catch (err) {
    toast(`System stats error: ${err.message}`);
  }
}

function formatDayHeading(dayKey) {
  if (!dayKey) return "Recent";
  const today = new Date().toISOString().slice(0, 10);
  const y = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  if (dayKey === today) return `Today · ${dayKey}`;
  if (dayKey === y) return `Yesterday · ${dayKey}`;
  const dt = new Date(`${dayKey}T00:00:00`);
  if (Number.isNaN(dt.getTime())) return dayKey;
  return dt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

function renderNewsTimeline() {
  const el = document.getElementById("aiNewsList");
  if (!el) return;
  const filtered =
    activeNewsFilter === "all"
      ? cachedNewsItems
      : cachedNewsItems.filter((i) => i.category === activeNewsFilter);

  if (!filtered.length) {
    el.innerHTML = `<div class="empty-state">No items in this category right now.</div>`;
    return;
  }

  const groups = new Map();
  for (const item of filtered) {
    const key = item.dayKey || "recent";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }

  el.innerHTML = [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(
      ([dayKey, list]) => `
      <div class="news-day-group">
        <div class="news-day-heading">${esc(formatDayHeading(dayKey))} · ${list.length}</div>
        <div class="news-list">
          ${list
            .map(
              (item) => `
            <a class="news-card" href="${esc(item.url)}" target="_blank" rel="noopener">
              <div class="news-title">${esc(item.title)}</div>
              <div class="news-meta">
                <span class="news-badge-${esc(item.category)}">${esc(item.badge || "NEWS")}</span>
                <span>▲ ${item.points} · 💬 ${item.comments}</span>
              </div>
            </a>`
            )
            .join("")}
        </div>
      </div>`
    )
    .join("");
}

async function loadAiNews() {
  const el = document.getElementById("aiNewsList");
  if (!el) return;
  try {
    const data = await api("/api/news");
    cachedNewsItems = data.items || [];
    renderNewsTimeline();
  } catch (err) {
    el.innerHTML = `<div class="empty-state">Could not load news (${esc(err.message)}).</div>`;
  }
}

document.getElementById("newsFilters")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-news-filter]");
  if (!btn) return;
  document.querySelectorAll("#newsFilters .filter-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  activeNewsFilter = btn.dataset.newsFilter;
  renderNewsTimeline();
});

// ===== Full 2027 Calendar =====
const MONTHS_2027 = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

async function loadCalendar2027() {
  try {
    const data = await api("/api/calendar2027");
    state.events2027 = data.events || [];
    renderCalendar2027();
  } catch (err) {
    toast(err.message);
  }
}

function renderCalendar2027() {
  const grid = document.getElementById("cal27Grid");
  if (!grid) return;

  const eventDates = new Set(state.events2027.map((e) => e.date));
  const dows = ["S", "M", "T", "W", "T", "F", "S"];

  grid.innerHTML = MONTHS_2027.map((name, monthIdx) => {
    const firstDay = new Date(2027, monthIdx, 1).getDay();
    const daysInMonth = new Date(2027, monthIdx + 1, 0).getDate();
    let cells = dows.map((d) => `<div class="m27-dow">${d}</div>`).join("");
    for (let i = 0; i < firstDay; i++) cells += `<div class="m27-empty"></div>`;
    for (let day = 1; day <= daysInMonth; day++) {
      const mm = String(monthIdx + 1).padStart(2, "0");
      const dd = String(day).padStart(2, "0");
      const iso = `2027-${mm}-${dd}`;
      const cls = [
        "m27-day",
        iso === state.selected2027Date ? "selected" : "",
        eventDates.has(iso) ? "has-ev" : ""
      ].filter(Boolean).join(" ");
      cells += `<button type="button" class="${cls}" data-cal27-date="${iso}">${day}</button>`;
    }
    const monthCount = state.events2027.filter((e) => e.date.startsWith(`2027-${String(monthIdx + 1).padStart(2, "0")}`)).length;
    return `
      <div class="m27-card">
        <div class="m27-title">
          <span>${name}</span>
          <span style="opacity:0.65;font-size:0.75rem">${monthCount ? monthCount + " •" : "2027"}</span>
        </div>
        <div class="m27-grid">${cells}</div>
      </div>`;
  }).join("");

  document.getElementById("cal27SelectedLabel").textContent = state.selected2027Date;
  document.getElementById("cal27DateInput").value = state.selected2027Date;
  document.getElementById("cal27Count").textContent = state.events2027.length;

  const listEl = document.getElementById("cal27EventsList");
  const sorted = [...state.events2027].sort((a, b) => a.date.localeCompare(b.date));
  listEl.innerHTML = sorted.length
    ? sorted
        .map(
          (ev) => `
      <div class="item-row">
        <div>
          <div class="item-title">${esc(ev.title)}</div>
          <div class="item-sub">${esc(ev.date)} · ${esc(ev.tag || "Personal")}</div>
        </div>
        <button class="del-btn" data-del-ev27="${esc(ev.id)}" title="Delete">✕</button>
      </div>`
        )
        .join("")
    : `<div class="empty-state">Click any day in 2027 to pin your first event!</div>`;
}

document.getElementById("refreshSysBtn")?.addEventListener("click", () => {
  loadSystemStats();
  toast("System stats refreshed");
});
document.getElementById("refreshNewsBtn")?.addEventListener("click", () => {
  loadAiNews();
  toast("Refreshing AI & ML news...");
});
document.getElementById("cal27Form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const date = document.getElementById("cal27DateInput").value;
  const title = document.getElementById("cal27TitleInput").value.trim();
  const tag = document.getElementById("cal27TagInput").value;
  if (!date || !title) return;
  try {
    const data = await api("/api/calendar2027", {
      method: "POST",
      body: JSON.stringify({ date, title, tag })
    });
    state.events2027 = data.events || [];
    state.selected2027Date = date;
    document.getElementById("cal27TitleInput").value = "";
    playSfx("success");
    renderCalendar2027();
    toast(`Pinned to ${date}`);
  } catch (err) {
    toast(err.message);
  }
});

document.body.addEventListener("click", async (e) => {
  const dayBtn = e.target.closest("[data-cal27-date]");
  if (dayBtn) {
    playSfx("tap");
    state.selected2027Date = dayBtn.dataset.cal27Date;
    renderCalendar2027();
    document.getElementById("cal27TitleInput")?.focus();
    return;
  }
  const delEv = e.target.closest("[data-del-ev27]");
  if (delEv) {
    const id = delEv.dataset.delEv27;
    const data = await api(`/api/calendar2027/${id}`, { method: "DELETE" });
    state.events2027 = data.events || [];
    playSfx("tap");
    renderCalendar2027();
    toast("Event removed");
  }
});

async function sendChat(text) {
  const msg = String(text || "").trim();
  if (!msg) return;

  // Instant chat hook: "play <song name>" jumps to AURA Music!
  const playMatch = msg.match(/^(?:play|put on|listen to)\s+(.+)/i);
  if (playMatch && !/\b(game|video game|around)\b/i.test(playMatch[1])) {
    const song = playMatch[1].trim();
    document.getElementById("chatInput").value = "";
    switchView("music");
    document.getElementById("musicSearchInput").value = song;
    toast(`Searching Music for "${song}"...`);
    searchMusic(song, { autoPlayFirst: true });
    return;
  }

  playSfx("send");
  document.getElementById("chatInput").value = "";
  setOrbMode("thinking");

  // Optimistic user bubble
  state.messages.push({
    id: "temp-" + Date.now(),
    role: "user",
    content: msg,
    timestamp: new Date().toISOString()
  });
  renderChat();

  try {
    const data = await api("/api/chat", {
      method: "POST",
      body: JSON.stringify({ message: msg })
    });
    // Replace optimistic message with persisted message
    state.messages.pop();
    state.messages.push(data.userMessage, data.assistantMessage);
    state.tasks = data.tasks;
    state.notes = data.notes;
    state.memories = data.memories;
    state.briefing = data.briefing;
    renderAll();

    if (data.actions?.length) {
      playSfx("success");
      data.actions.forEach((a) => toast(a.label));
    } else {
      playSfx("receive");
    }
    if (data.fallbackNotice) {
      toast(data.fallbackNotice);
    }
    setOrbMode("idle");
    speakText(data.assistantMessage.content);
  } catch (err) {
    setOrbMode("idle");
    toast(`Error: ${err.message}`);
  }
}

function updateClock() {
  const now = new Date();
  document.getElementById("sidebarClock").textContent = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });

  const wHM = document.getElementById("wClockHM");
  if (wHM) {
    const h = String(now.getHours() % 12 || 12).padStart(2, "0");
    const m = String(now.getMinutes()).padStart(2, "0");
    const s = String(now.getSeconds()).padStart(2, "0");
    const ampm = now.getHours() >= 12 ? "PM" : "AM";
    wHM.textContent = `${h}:${m}`;
    document.getElementById("wClockS").textContent = `${s} ${ampm}`;
    document.getElementById("wDayTag").textContent = now
      .toLocaleDateString("en-US", { weekday: "short" })
      .toUpperCase();
    document.getElementById("wDateSub").textContent = now.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });
  }
}

// ===== Focus Timer Widget (25m Pomodoro) =====
let timerSec = 25 * 60;
let timerInterval = null;

function renderTimer() {
  const m = String(Math.floor(timerSec / 60)).padStart(2, "0");
  const s = String(timerSec % 60).padStart(2, "0");
  const el = document.getElementById("wTimerDisplay");
  if (el) {
    el.textContent = `${m}:${s}`;
    el.classList.toggle("running", Boolean(timerInterval));
  }
}

function toggleTimer() {
  const btn = document.getElementById("wTimerStartBtn");
  const tag = document.getElementById("wTimerTag");
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
    if (btn) btn.textContent = "Resume";
    if (tag) tag.textContent = "PAUSED";
  } else {
    if (btn) btn.textContent = "Pause";
    if (tag) tag.textContent = "FOCUS";
    timerInterval = setInterval(() => {
      if (timerSec > 0) {
        timerSec -= 1;
        renderTimer();
      } else {
        clearInterval(timerInterval);
        timerInterval = null;
        if (btn) btn.textContent = "Start";
        if (tag) tag.textContent = "DONE";
        toast("Focus session complete! Take a quick break.");
        speakText("Focus session complete. Great work!", { force: true });
      }
    }, 1000);
  }
  renderTimer();
}

function resetTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  timerSec = 25 * 60;
  const btn = document.getElementById("wTimerStartBtn");
  const tag = document.getElementById("wTimerTag");
  if (btn) btn.textContent = "Start";
  if (tag) tag.textContent = "25m";
  renderTimer();
}

// ===== Weather Widget (Free Open-Meteo, zero API key) =====
function wxInfo(code) {
  if (code === 0) return ["☀", "Clear sky"];
  if (code <= 3) return ["⛅", "Partly cloudy"];
  if (code <= 48) return ["🌫", "Foggy"];
  if (code <= 67) return ["🌧", "Rain"];
  if (code <= 77) return ["❄", "Snow"];
  if (code <= 82) return ["🌦", "Showers"];
  if (code >= 95) return ["⛈", "Thunderstorm"];
  return ["✦", "Fair"];
}

async function loadWeather(lat = 12.9716, lon = 77.5946, label = "LOCAL") {
  try {
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) throw new Error("Weather unavailable");
    const data = await res.json();
    const temp = Math.round(data.current?.temperature_2m);
    const [icon, desc] = wxInfo(data.current?.weather_code ?? 0);
    document.getElementById("wTemp").textContent = `${temp}°C`;
    document.getElementById("wWxIcon").textContent = icon;
    document.getElementById("wWxSub").textContent = desc;
    document.getElementById("wWxBadge").textContent = label;
  } catch {
    document.getElementById("wWxSub").textContent = "Offline / tap to retry";
  }
}

document.getElementById("wTimerStartBtn")?.addEventListener("click", toggleTimer);
document.getElementById("wTimerResetBtn")?.addEventListener("click", resetTimer);
document.getElementById("wWxSub")?.closest(".w-card")?.addEventListener("click", () => {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (pos) => loadWeather(pos.coords.latitude, pos.coords.longitude, "GPS"),
      () => loadWeather()
    );
  } else {
    loadWeather();
  }
});

// ===== Events =====
document.querySelectorAll(".nav-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    playSfx("nav");
    switchView(btn.dataset.view);
  });
  btn.addEventListener("mouseenter", () => playSfx("hover"));
});

// Subtle smooth sounds on interactive buttons/pills/widgets
document.body.addEventListener("click", (e) => {
  const target = e.target.closest(".icon-chip, .pill, .mini-btn, .filter-btn, .ghost-btn, .primary-btn, .check-btn");
  if (!target) return;
  if (target.classList.contains("check-btn")) {
    playSfx("success");
  } else {
    playSfx("tap");
  }
});

document.getElementById("sfxBtn")?.addEventListener("click", () => {
  sfxEnabled = !sfxEnabled;
  localStorage.setItem("aura_sfx", sfxEnabled ? "on" : "off");
  syncSfxBtn();
  if (sfxEnabled) playSfx("success");
  toast(sfxEnabled ? "UI sound effects enabled" : "UI sound effects muted");
});

document.querySelectorAll("[data-jump]").forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.jump));
});

document.querySelectorAll(".pill").forEach((btn) => {
  btn.addEventListener("click", () => {
    switchView("hud");
    sendChat(btn.dataset.prompt);
  });
});

document.getElementById("chatForm").addEventListener("submit", (e) => {
  e.preventDefault();
  sendChat(document.getElementById("chatInput").value);
});

document.getElementById("micBtn").addEventListener("click", toggleListening);
document.getElementById("orbStage").addEventListener("click", toggleListening);

document.getElementById("briefQuickBtn").addEventListener("click", () => {
  switchView("hud");
  sendChat("Brief me");
});

document.getElementById("toggleVoiceBtn").addEventListener("click", async () => {
  const next = !state.settings.autoSpeak;
  try {
    const data = await api("/api/settings", {
      method: "POST",
      body: JSON.stringify({ autoSpeak: next })
    });
    state.settings = data.settings;
    renderSettingsHeader();
    toast(next ? "Voice replies enabled" : "Voice replies muted");
    if (!next) window.speechSynthesis?.cancel();
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("handsFreeBtn").addEventListener("click", async () => {
  const next = !state.settings.handsFree;
  try {
    const data = await api("/api/settings", {
      method: "POST",
      body: JSON.stringify({ handsFree: next, autoSpeak: next ? true : state.settings.autoSpeak })
    });
    state.settings = data.settings;
    renderSettingsHeader();
    toast(next ? "JARVIS hands-free loop active!" : "Hands-free loop off");
    if (next && recognition && !state.isListening) {
      recognition.start();
    } else if (!next && state.isListening) {
      recognition.stop();
    }
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("refreshCalBtn").addEventListener("click", async () => {
  try {
    state.calendar = await api("/api/calendar?refresh=1");
    renderToday();
    renderSettingsForm();
    toast("Calendar refreshed");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("setVoiceRate").addEventListener("input", (e) => {
  document.getElementById("rateVal").textContent = `${Number(e.target.value).toFixed(2)}x`;
});

document.getElementById("setVoicePitch").addEventListener("input", (e) => {
  document.getElementById("pitchVal").textContent = Number(e.target.value).toFixed(2);
});

document.getElementById("testVoiceBtn").addEventListener("click", () => {
  state.settings.voiceName = document.getElementById("setVoiceName").value;
  state.settings.voiceRate = Number(document.getElementById("setVoiceRate").value);
  state.settings.voicePitch = Number(document.getElementById("setVoicePitch").value);
  speakText(`Systems online. ${state.settings.assistantName || "AURA"} voice check complete.`, {
    force: true
  });
});

document.getElementById("clearChatBtn").addEventListener("click", async () => {
  const data = await api("/api/chat/clear", { method: "POST" });
  state.messages = data.messages;
  renderChat();
  toast("Chat cleared");
});

document.getElementById("taskForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("taskTitleInput").value.trim();
  const priority = document.getElementById("taskPriorityInput").value;
  const dueDate = document.getElementById("taskDueInput").value;
  if (!title) return;
  try {
    const data = await api("/api/tasks", {
      method: "POST",
      body: JSON.stringify({ title, priority, dueDate })
    });
    state.tasks.unshift(data.task);
    state.briefing = data.briefing;
    document.getElementById("taskTitleInput").value = "";
    renderToday();
    renderTasks();
    toast("Task added");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("taskFilters").addEventListener("click", (e) => {
  const btn = e.target.closest(".filter-btn");
  if (!btn) return;
  document.querySelectorAll(".filter-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  state.taskFilter = btn.dataset.filter;
  renderTasks();
});

document.getElementById("memoryForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const fact = document.getElementById("memoryFactInput").value.trim();
  const category = document.getElementById("memoryCatInput").value;
  if (!fact) return;
  const data = await api("/api/memories", {
    method: "POST",
    body: JSON.stringify({ fact, category })
  });
  state.memories.unshift(data.memory);
  state.briefing = data.briefing;
  document.getElementById("memoryFactInput").value = "";
  renderToday();
  renderVault();
  toast("Memory saved");
});

document.getElementById("noteForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const title = document.getElementById("noteTitleInput").value.trim();
  const content = document.getElementById("noteContentInput").value.trim();
  if (!title && !content) return;
  const data = await api("/api/notes", {
    method: "POST",
    body: JSON.stringify({ title, content })
  });
  state.notes.unshift(data.note);
  state.briefing = data.briefing;
  document.getElementById("noteTitleInput").value = "";
  document.getElementById("noteContentInput").value = "";
  renderToday();
  renderVault();
  toast("Note saved");
});

document.getElementById("setProvider").addEventListener("change", syncProviderBoxes);

document.getElementById("settingsForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    const data = await api("/api/settings", {
      method: "POST",
      body: JSON.stringify({
        assistantName: document.getElementById("setAssistantName").value,
        userName: document.getElementById("setUserName").value,
        themeAccent: document.getElementById("setThemeAccent").value,
        provider: document.getElementById("setProvider").value,
        geminiApiKey: document.getElementById("setGeminiKey").value,
        geminiModel: document.getElementById("setGeminiModel").value,
        openaiApiKey: document.getElementById("setOpenaiKey").value,
        openaiBaseUrl: document.getElementById("setOpenaiBaseUrl").value,
        openaiModel: document.getElementById("setOpenaiModel").value,
        autoSpeak: document.getElementById("setAutoSpeak").checked,
        handsFree: document.getElementById("setHandsFree").checked,
        voiceName: document.getElementById("setVoiceName").value,
        voiceRate: Number(document.getElementById("setVoiceRate").value),
        voicePitch: Number(document.getElementById("setVoicePitch").value),
        googleCalendarUrl: document.getElementById("setGoogleCalUrl").value,
        telegramEnabled: document.getElementById("setTgEnabled").checked,
        telegramBotToken: document.getElementById("setTgToken").value,
        telegramAllowedChatId: document.getElementById("setTgChatId").value
      })
    });
    state.settings = data.settings;
    state.briefing = data.briefing;
    state.calendar = data.calendar || state.calendar;
    state.telegram = data.telegram || state.telegram;
    renderAll();
    toast("Settings saved");
  } catch (err) {
    toast(err.message);
  }
});

// Delegated list clicks
document.body.addEventListener("click", async (e) => {
  const toggleBtn = e.target.closest("[data-toggle-task]");
  if (toggleBtn) {
    const id = toggleBtn.dataset.toggleTask;
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;
    const data = await api(`/api/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ completed: !task.completed })
    });
    Object.assign(task, data.task);
    state.briefing = data.briefing;
    renderToday();
    renderTasks();
    return;
  }

  const delTask = e.target.closest("[data-del-task]");
  if (delTask) {
    const id = delTask.dataset.delTask;
    const data = await api(`/api/tasks/${id}`, { method: "DELETE" });
    state.tasks = state.tasks.filter((t) => t.id !== id);
    state.briefing = data.briefing;
    renderToday();
    renderTasks();
    toast("Task deleted");
    return;
  }

  const delMem = e.target.closest("[data-del-mem]");
  if (delMem) {
    const id = delMem.dataset.delMem;
    const data = await api(`/api/memories/${id}`, { method: "DELETE" });
    state.memories = state.memories.filter((m) => m.id !== id);
    state.briefing = data.briefing;
    renderToday();
    renderVault();
    toast("Memory removed");
    return;
  }

  const delNote = e.target.closest("[data-del-note]");
  if (delNote) {
    const id = delNote.dataset.delNote;
    const data = await api(`/api/notes/${id}`, { method: "DELETE" });
    state.notes = state.notes.filter((n) => n.id !== id);
    state.briefing = data.briefing;
    renderToday();
    renderVault();
    toast("Note deleted");
  }
});

// Ctrl+K / Cmd+K quick focus
window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    switchView("hud");
    document.getElementById("chatInput").focus();
  }
});

// ===== Cinematic Boot Preloader / Hero Splash =====
let preloaderTimer = null;

function runPreloader({ autoDismiss = true } = {}) {
  const pre = document.getElementById("preloader");
  const bar = document.getElementById("preProgressBar");
  const status = document.getElementById("preStatus");
  const title = document.getElementById("preTitle");
  if (!pre || !bar || !status) return;

  if (preloaderTimer) clearInterval(preloaderTimer);
  if (title) title.textContent = state.settings.assistantName || "AURA";
  pre.classList.remove("done");
  pre.setAttribute("aria-hidden", "false");
  bar.style.width = "0%";

  const steps = [
    [18, "Booting neural core..."],
    [42, "Syncing local memory vault..."],
    [68, "Connecting Gemini intelligence..."],
    [88, "Calibrating voice & audio engine..."],
    [100, "All systems online."]
  ];
  let idx = 0;

  preloaderTimer = setInterval(() => {
    if (idx >= steps.length) {
      clearInterval(preloaderTimer);
      preloaderTimer = null;
      if (autoDismiss) {
        setTimeout(() => dismissPreloader(), 520);
      }
      return;
    }
    const [pct, text] = steps[idx++];
    bar.style.width = `${pct}%`;
    status.textContent = text;
  }, 420);
}

function dismissPreloader() {
  const pre = document.getElementById("preloader");
  if (!pre || pre.classList.contains("done")) return;
  if (preloaderTimer) {
    clearInterval(preloaderTimer);
    preloaderTimer = null;
  }
  playSfx("success");
  pre.classList.add("done");
  pre.setAttribute("aria-hidden", "true");
}

document.getElementById("preEnterBtn")?.addEventListener("click", dismissPreloader);
document.getElementById("replayIntroBtn")?.addEventListener("click", () => {
  playSfx("micOn");
  runPreloader({ autoDismiss: false });
});

// ===== Neural Face ID Biometric Lock (local face-api.js 128-d embeddings) =====
let faceModelsLoaded = false;
let faceStream = null;
let faceScanTimer = null;
let faceMode = "verify";
let facePendingPin = "";

async function ensureFaceModels() {
  if (faceModelsLoaded) return true;
  if (typeof window.faceapi === "undefined") {
    throw new Error("face-api.min.js failed to load");
  }
  await Promise.all([
    faceapi.nets.tinyFaceDetector.loadFromUri("/models"),
    faceapi.nets.faceLandmark68TinyNet.loadFromUri("/models"),
    faceapi.nets.faceRecognitionNet.loadFromUri("/models")
  ]);
  faceModelsLoaded = true;
  return true;
}

async function startFaceCamera() {
  const video = document.getElementById("faceVideo");
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Camera API unavailable");
  }
  stopFaceCamera();
  faceStream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 480 }, height: { ideal: 480 }, facingMode: "user" },
    audio: false
  });
  video.srcObject = faceStream;
  await video.play();
}

function stopFaceCamera() {
  if (faceScanTimer) {
    clearInterval(faceScanTimer);
    faceScanTimer = null;
  }
  if (faceStream) {
    faceStream.getTracks().forEach((t) => t.stop());
    faceStream = null;
  }
}

async function detectFaceEmbedding() {
  const video = document.getElementById("faceVideo");
  if (!video || !video.videoWidth) return null;
  const det = await faceapi
    .detectSingleFace(video, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }))
    .withFaceLandmarks(true)
    .withFaceDescriptor();
  return det ? Array.from(det.descriptor) : null;
}

function averageEmbeddings(list) {
  const out = new Array(128).fill(0);
  for (const vec of list) {
    for (let i = 0; i < 128; i++) out[i] += vec[i];
  }
  return out.map((v) => Number((v / list.length).toFixed(6)));
}

async function openFaceLock(mode = "verify") {
  faceMode = mode;
  const overlay = document.getElementById("faceLock");
  const ring = document.getElementById("faceRingBox");
  const bar = document.getElementById("faceMeterBar");
  const status = document.getElementById("faceStatus");
  const kicker = document.getElementById("faceModeKicker");
  const title = document.getElementById("faceTitle");
  const cancelBtn = document.getElementById("faceCancelBtn");
  const capBtn = document.getElementById("faceCaptureBtn");
  const pinForm = document.getElementById("facePinForm");
  const scanActions = document.getElementById("faceScanActions");
  const pinToggle = document.getElementById("facePinToggle");

  ring.classList.remove("verified", "denied");
  bar.style.width = "0%";
  pinForm.style.display = "none";
  scanActions.style.display = "flex";
  pinToggle.style.display = mode === "verify" ? "inline-block" : "none";
  pinToggle.textContent = "Use Backup PIN";
  cancelBtn.style.display = mode === "enroll" ? "inline-flex" : "none";
  capBtn.textContent = mode === "enroll" ? "Capture & Enroll" : "Scan Face";
  kicker.textContent = mode === "enroll" ? "NEURAL ENROLLMENT" : "NEURAL BIOMETRIC LOCK";
  title.textContent = mode === "enroll" ? "Register Your Face" : "Face ID Required";
  status.textContent = "Loading local neural model...";

  overlay.classList.add("open");
  overlay.setAttribute("aria-hidden", "false");

  try {
    await ensureFaceModels();
    status.textContent = "Starting camera...";
    await startFaceCamera();
    status.textContent =
      mode === "enroll"
        ? "Center your face in the ring & click Capture & Enroll."
        : "Look straight at the camera — verifying...";
    if (mode === "verify") startNeuralVerifyLoop();
  } catch (err) {
    status.textContent = `Camera/Model error: ${err.message}. Use Backup PIN.`;
    if (mode === "verify") {
      scanActions.style.display = "none";
      pinForm.style.display = "flex";
    }
  }
}

function closeFaceLock() {
  stopFaceCamera();
  const overlay = document.getElementById("faceLock");
  overlay.classList.remove("open");
  overlay.setAttribute("aria-hidden", "true");
  if (!state.briefing && typeof loadStateAfterUnlock === "function") {
    loadStateAfterUnlock();
  }
}

function startNeuralVerifyLoop() {
  if (faceScanTimer) clearInterval(faceScanTimer);
  const status = document.getElementById("faceStatus");
  const bar = document.getElementById("faceMeterBar");
  const ring = document.getElementById("faceRingBox");
  let busy = false;

  faceScanTimer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const emb = await detectFaceEmbedding();
      if (!emb) {
        status.textContent = "No face detected — face the camera with good light.";
        bar.style.width = "10%";
        return;
      }
      const res = await api("/api/face/verify", {
        method: "POST",
        body: JSON.stringify({ embedding: emb })
      });
      bar.style.width = `${res.confidence || 0}%`;
      if (res.verified) {
        clearInterval(faceScanTimer);
        faceScanTimer = null;
        ring.classList.remove("denied");
        ring.classList.add("verified");
        status.textContent = `IDENTITY VERIFIED (${res.confidence}% · d=${res.distance}). Welcome back!`;
        playSfx("success");
        setTimeout(() => closeFaceLock(), 650);
      } else {
        ring.classList.add("denied");
        setTimeout(() => ring.classList.remove("denied"), 350);
        status.textContent = `Not recognized (${res.confidence}% · d=${res.distance}).`;
      }
    } catch {} finally {
      busy = false;
    }
  }, 650);
}

async function runNeuralEnroll() {
  const status = document.getElementById("faceStatus");
  const bar = document.getElementById("faceMeterBar");
  const ring = document.getElementById("faceRingBox");
  const samples = [];
  status.textContent = "Hold still — capturing 4 neural face samples...";

  let attempts = 0;
  while (samples.length < 4 && attempts < 14) {
    attempts++;
    const emb = await detectFaceEmbedding();
    if (emb) {
      samples.push(emb);
      bar.style.width = `${samples.length * 25}%`;
      status.textContent = `Captured sample ${samples.length}/4...`;
    } else {
      status.textContent = "Center your face in the ring...";
    }
    await new Promise((r) => setTimeout(r, 300));
  }

  if (samples.length < 2) {
    status.textContent = "Could not detect your face clearly. Try better lighting!";
    return;
  }

  const avg = averageEmbeddings(samples);
  try {
    await api("/api/face/enroll", {
      method: "POST",
      body: JSON.stringify({ embedding: avg, backupPin: facePendingPin })
    });
    state.settings.faceLockEnabled = true;
    state.settings.faceEnrolled = true;
    ring.classList.add("verified");
    status.textContent = "Neural Face ID enrolled! AURA is locked to your face.";
    playSfx("success");
    renderSettingsForm();
    setTimeout(() => {
      closeFaceLock();
      toast("Neural Face ID enabled!");
    }, 850);
  } catch (err) {
    status.textContent = `Enroll error: ${err.message}`;
  }
}

document.getElementById("faceCaptureBtn")?.addEventListener("click", () => {
  if (faceMode === "enroll") runNeuralEnroll();
  else startNeuralVerifyLoop();
});
document.getElementById("faceCancelBtn")?.addEventListener("click", closeFaceLock);
document.getElementById("facePinToggle")?.addEventListener("click", () => {
  const scanActions = document.getElementById("faceScanActions");
  const pinForm = document.getElementById("facePinForm");
  const btn = document.getElementById("facePinToggle");
  const showingPin = pinForm.style.display === "flex";
  if (showingPin) {
    pinForm.style.display = "none";
    scanActions.style.display = "flex";
    btn.textContent = "Use Backup PIN";
    startNeuralVerifyLoop();
  } else {
    if (faceScanTimer) {
      clearInterval(faceScanTimer);
      faceScanTimer = null;
    }
    scanActions.style.display = "none";
    pinForm.style.display = "flex";
    btn.textContent = "Back to Face Scan";
    document.getElementById("facePinInput").focus();
  }
});

document.getElementById("facePinForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const pin = document.getElementById("facePinInput").value.trim();
  const status = document.getElementById("faceStatus");
  const ring = document.getElementById("faceRingBox");
  const res = await api("/api/face/verify", {
    method: "POST",
    body: JSON.stringify({ pin })
  });
  if (res.verified) {
    ring.classList.add("verified");
    status.textContent = "PIN accepted. Unlocking...";
    playSfx("success");
    document.getElementById("facePinInput").value = "";
    setTimeout(() => closeFaceLock(), 450);
  } else {
    ring.classList.add("denied");
    status.textContent = "Incorrect Backup PIN.";
    playSfx("micOff");
    setTimeout(() => ring.classList.remove("denied"), 700);
  }
});

// Show/hide toggle for password / Backup ID fields
document.body.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-toggle-pw]");
  if (!btn) return;
  const input = document.getElementById(btn.dataset.togglePw);
  if (!input) return;
  const showing = input.type === "text";
  input.type = showing ? "password" : "text";
  btn.textContent = showing ? "👁" : "🙈";
  playSfx("tap");
});

document.getElementById("saveFacePinBtn")?.addEventListener("click", async () => {
  const pin = document.getElementById("setFaceBackupPin").value.trim();
  if (pin.length < 4) {
    toast("Backup ID / PIN must be at least 4 characters");
    return;
  }
  try {
    await api("/api/face/pin", {
      method: "POST",
      body: JSON.stringify({ pin })
    });
    state.settings.faceBackupPinSet = true;
    document.getElementById("setFaceBackupPin").value = "";
    playSfx("success");
    toast("Backup ID saved! Use it anytime under Face ID.");
  } catch (err) {
    toast(err.message);
  }
});

document.getElementById("enrollFaceBtn")?.addEventListener("click", () => {
  facePendingPin = document.getElementById("setFaceBackupPin").value.trim();
  playSfx("micOn");
  openFaceLock("enroll");
});

document.getElementById("disableFaceBtn")?.addEventListener("click", async () => {
  await api("/api/face/disable", { method: "POST" });
  state.settings.faceLockEnabled = false;
  renderSettingsForm();
  playSfx("tap");
  toast("Neural Face ID disabled");
});

// Confirm or dismiss LLM-proposed action tags (indirect prompt-injection guard)
document.body.addEventListener("click", async (e) => {
  const confirmBtn = e.target.closest("[data-confirm-act]");
  if (confirmBtn) {
    try {
      const action = JSON.parse(confirmBtn.dataset.confirmAct);
      const res = await api("/api/actions/apply", {
        method: "POST",
        body: JSON.stringify({ action })
      });
      state.tasks = res.tasks || state.tasks;
      state.notes = res.notes || state.notes;
      state.memories = res.memories || state.memories;
      state.briefing = res.briefing || state.briefing;
      for (const m of state.messages) {
        if (Array.isArray(m.meta?.pendingActions)) {
          m.meta.pendingActions = m.meta.pendingActions.filter((pa) => pa.id !== action.id);
        }
      }
      playSfx("success");
      renderAll();
      toast(res.applied?.label || "Action confirmed");
    } catch (err) {
      toast(err.message);
    }
    return;
  }
  const dismissBtn = e.target.closest("[data-dismiss-act]");
  if (dismissBtn) {
    const id = dismissBtn.dataset.dismissAct;
    for (const m of state.messages) {
      if (Array.isArray(m.meta?.pendingActions)) {
        m.meta.pendingActions = m.meta.pendingActions.filter((pa) => pa.id !== id);
      }
    }
    playSfx("tap");
    renderChat();
    toast("Proposal dismissed");
  }
});

document.getElementById("lockBtn")?.addEventListener("click", async () => {
  try {
    await api("/api/face/logout", { method: "POST" });
  } catch {}
  playSfx("micOff");
  openFaceLock("verify");
});

async function loadStateAfterUnlock() {
  try {
    const data = await api("/api/state");
    Object.assign(state, data);
    const title = document.getElementById("preTitle");
    if (title) title.textContent = state.settings.assistantName || "AURA";
    renderAll();
  } catch (err) {
    toast(`Could not load state: ${err.message}`);
  }
}

// ===== Boot =====
async function boot() {
  runPreloader({ autoDismiss: true });
  document.getElementById("taskDueInput").value = new Date().toISOString().slice(0, 10);
  initVoice();
  syncSfxBtn();
  updateClock();
  setInterval(updateClock, 1000);
  renderTimer();
  loadWeather();
  drawOrb();

  try {
    const fs = await api("/api/face/status");
    if (fs.enabled) {
      state.settings.faceLockEnabled = true;
      setTimeout(() => openFaceLock("verify"), 2200);
    }
    const data = await api("/api/state");
    Object.assign(state, data);
    const title = document.getElementById("preTitle");
    if (title) title.textContent = state.settings.assistantName || "AURA";
    renderAll();
  } catch (err) {
    if (!/locked/i.test(err.message)) {
      toast(`Could not load state: ${err.message}`);
    }
  }
}

boot();
