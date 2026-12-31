import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, "data");
export const DB_PATH = path.join(DATA_DIR, "db.json");

const defaultDb = {
  settings: {
    assistantName: "AURA",
    userName: "Sudiksha",
    tagline: "Personal Intelligence System",
    provider: "local", // "local" | "gemini" | "openai"
    geminiApiKey: "",
    geminiModel: "gemini-3.5-flash-lite",
    openaiApiKey: "",
    openaiModel: "gpt-4o-mini",
    openaiBaseUrl: "https://api.openai.com/v1",
    voiceEnabled: true,
    autoSpeak: true,
    handsFree: false,
    voiceName: "",
    voiceRate: 1.0,
    voicePitch: 1.0,
    themeAccent: "cyan", // "cyan" | "violet" | "emerald"
    telegramEnabled: false,
    telegramBotToken: "",
    telegramAllowedChatId: "",
    faceLockEnabled: false,
    faceEmbedding: null,
    faceBackupPin: "",
    googleWorkspaceConnected: false,
    googleCalendarUrl: "",
    googleClientId: ""
  },
  tasks: [
    {
      id: "task-welcome-1",
      title: "Explore AURA's voice orb — tap the mic and say 'Brief me'",
      priority: "high",
      category: "Personal",
      dueDate: new Date().toISOString().slice(0, 10),
      completed: false,
      createdAt: new Date().toISOString()
    },
    {
      id: "task-welcome-2",
      title: "Add your Gemini or OpenAI key in Settings to unlock full AI reasoning",
      priority: "medium",
      category: "Setup",
      dueDate: new Date().toISOString().slice(0, 10),
      completed: false,
      createdAt: new Date().toISOString()
    },
    {
      id: "task-welcome-3",
      title: "Save your first preference — try saying 'Remember that I prefer concise answers'",
      priority: "low",
      category: "Memory",
      dueDate: new Date().toISOString().slice(0, 10),
      completed: false,
      createdAt: new Date().toISOString()
    }
  ],
  notes: [
    {
      id: "note-welcome-1",
      title: "Welcome to AURA",
      content: "This is your private local vault. Everything you ask me to note down, remember, or plan is stored right on your machine in data/db.json — fast, private, and always yours.",
      tags: ["system", "guide"],
      updatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString()
    }
  ],
  memories: [
    {
      id: "mem-welcome-1",
      fact: "Building A.U.R.A. (Always Up, Ready Anytime) — a daily-use personal AI assistant.",
      category: "Projects",
      createdAt: new Date().toISOString()
    },
    {
      id: "mem-welcome-2",
      fact: "Values sleek design, fast daily utility, voice interaction, and practical workflows.",
      category: "Preferences",
      createdAt: new Date().toISOString()
    }
  ],
  messages: [
    {
      id: "msg-welcome-1",
      role: "assistant",
      content: "Systems online. Good to see you! I'm **AURA**, your daily personal assistant. Tap the orb or mic to talk, ask for your **morning briefing**, or tell me to **add a task**, **save a note**, or **remember something**.",
      timestamp: new Date().toISOString(),
      meta: { mode: "system" }
    }
  ],
  reminders: [],
  events2027: []
};

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(defaultDb, null, 2), "utf8");
  }
}

export function readDb() {
  ensureDb();
  try {
    const raw = fs.readFileSync(DB_PATH, "utf8");
    const parsed = JSON.parse(raw);
    return {
      ...defaultDb,
      ...parsed,
      settings: { ...defaultDb.settings, ...(parsed.settings || {}) },
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      memories: Array.isArray(parsed.memories) ? parsed.memories : [],
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
      events2027: Array.isArray(parsed.events2027) ? parsed.events2027 : []
    };
  } catch {
    return structuredClone(defaultDb);
  }
}

export function writeDb(db) {
  ensureDb();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpPath, DB_PATH);
}

export function newId(prefix = "id") {
  return `${prefix}-${crypto.randomBytes(6).toString("hex")}`;
}

export function sanitizeSettingsForClient(settings) {
  return {
    ...settings,
    geminiApiKeySet: Boolean(settings.geminiApiKey),
    geminiApiKey: settings.geminiApiKey ? "••••••••" + settings.geminiApiKey.slice(-4) : "",
    openaiApiKeySet: Boolean(settings.openaiApiKey),
    openaiApiKey: settings.openaiApiKey ? "••••••••" + settings.openaiApiKey.slice(-4) : "",
    telegramBotTokenSet: Boolean(settings.telegramBotToken),
    telegramBotToken: settings.telegramBotToken
      ? "••••••••" + settings.telegramBotToken.slice(-4)
      : "",
    faceEnrolled: Array.isArray(settings.faceEmbedding) && settings.faceEmbedding.length === 128,
    faceEmbedding: undefined,
    faceBackupPinSet: Boolean(settings.faceBackupPin),
    faceBackupPin: ""
  };
}
