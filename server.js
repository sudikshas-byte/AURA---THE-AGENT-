import crypto from "node:crypto";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { newId, readDb, sanitizeSettingsForClient, writeDb } from "./lib/store.js";
import {
  applyPendingAction,
  buildBriefing,
  handleChatMessage,
  listWorkspaceProjects,
  runWebSearch
} from "./lib/agent.js";
import { getSystemSnapshot } from "./lib/system.js";
import { getCalendarEvents } from "./lib/google.js";
import {
  getTelegramStatus,
  restartTelegramBridge,
  startTelegramBridge
} from "./lib/telegram.js";

// In-memory authenticated session tokens (active when Face ID Lock is enabled)
const activeSessions = new Set();

function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function isAuthorized(req, db) {
  if (!db.settings.faceLockEnabled) return true;
  const cookies = parseCookies(req);
  return Boolean(cookies.aura_session && activeSessions.has(cookies.aura_session));
}

function createSessionCookie(res) {
  const token = crypto.randomBytes(24).toString("hex");
  activeSessions.add(token);
  res.setHeader(
    "Set-Cookie",
    `aura_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`
  );
  return token;
}

function clearSessionCookie(req, res) {
  const cookies = parseCookies(req);
  if (cookies.aura_session) activeSessions.delete(cookies.aura_session);
  res.setHeader("Set-Cookie", "aura_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0");
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const PORT = Number(process.env.PORT || 3030);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webp": "image/webp"
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(req, res, pathname) {
  const relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const safePath = path.normalize(path.join(PUBLIC_DIR, relPath));
  if (!safePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  let filePath = safePath;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(PUBLIC_DIR, "index.html");
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Cache-Control": "no-store"
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const { pathname } = url;
  const method = req.method || "GET";

  try {
    // Health
    if (pathname === "/api/health" && method === "GET") {
      const db = readDb();
      return sendJson(res, 200, {
        ok: true,
        name: db.settings.assistantName,
        provider: db.settings.provider,
        timestamp: new Date().toISOString()
      });
    }

    // Server-side access control gate for all protected API routes when Face ID Lock is enabled
    const publicApiRoutes = new Set([
      "/api/health",
      "/api/face/status",
      "/api/face/verify",
      "/api/face/logout"
    ]);
    if (pathname.startsWith("/api/") && !publicApiRoutes.has(pathname)) {
      const dbGate = readDb();
      if (!isAuthorized(req, dbGate)) {
        return sendJson(res, 401, {
          error: "AURA is locked — verify Face ID or Backup ID first.",
          locked: true
        });
      }
    }

    // Apply an explicitly user-confirmed LLM action proposal
    if (pathname === "/api/actions/apply" && method === "POST") {
      const body = await readJsonBody(req);
      const result = applyPendingAction(body.action);
      if (result.error) return sendJson(res, 400, result);
      return sendJson(res, 200, result);
    }

    // Revoke active session cookie on Lock
    if (pathname === "/api/face/logout" && method === "POST") {
      clearSessionCookie(req, res);
      return sendJson(res, 200, { ok: true, locked: true });
    }

    // Bootstrap entire UI state
    if (pathname === "/api/state" && method === "GET") {
      const db = readDb();
      const calendar = await getCalendarEvents(db.settings.googleCalendarUrl);
      return sendJson(res, 200, {
        settings: sanitizeSettingsForClient(db.settings),
        briefing: buildBriefing(db),
        tasks: db.tasks,
        notes: db.notes,
        memories: db.memories,
        messages: db.messages.slice(-50),
        projects: listWorkspaceProjects(),
        calendar,
        telegram: getTelegramStatus()
      });
    }

    // Calendar refresh
    if (pathname === "/api/calendar" && method === "GET") {
      const db = readDb();
      const force = url.searchParams.get("refresh") === "1";
      const calendar = await getCalendarEvents(db.settings.googleCalendarUrl, { force });
      return sendJson(res, 200, calendar);
    }

    // Telegram status
    if (pathname === "/api/telegram/status" && method === "GET") {
      return sendJson(res, 200, getTelegramStatus());
    }

    // Live System Stats (+ NVIDIA GPU Telemetry)
    if (pathname === "/api/system" && method === "GET") {
      const db = readDb();
      const snapshot = await getSystemSnapshot(db);
      return sendJson(res, 200, snapshot);
    }

    // Day-by-Day AI Technologies + Hugging Face Daily Papers + Daily World/Tech News
    if (pathname === "/api/news" && method === "GET") {
      const items = [];
      const errors = [];

      const [aiRes, hfRes, dailyRes] = await Promise.allSettled([
        fetch(
          "https://hn.algolia.com/api/v1/search_by_date?query=AI%20OR%20LLM%20OR%20agent%20OR%20%22machine%20learning%22&tags=story&hitsPerPage=12",
          {
            headers: { "User-Agent": "AURA-Personal-Assistant/1.0" },
            signal: AbortSignal.timeout(7000)
          }
        ).then((r) => r.json()),
        fetch("https://huggingface.co/api/daily_papers?limit=8", {
          headers: { "User-Agent": "AURA-Personal-Assistant/1.0" },
          signal: AbortSignal.timeout(7000)
        }).then((r) => r.json()),
        fetch("https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=10", {
          headers: { "User-Agent": "AURA-Personal-Assistant/1.0" },
          signal: AbortSignal.timeout(7000)
        }).then((r) => r.json())
      ]);

      if (aiRes.status === "fulfilled" && Array.isArray(aiRes.value?.hits)) {
        for (const h of aiRes.value.hits) {
          if (!h.title) continue;
          const dt = h.created_at || new Date().toISOString();
          items.push({
            id: `ai-${h.objectID}`,
            category: "ai-tech",
            badge: "AI TECH",
            title: h.title,
            url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
            points: h.points || 0,
            comments: h.num_comments || 0,
            createdAt: dt,
            dayKey: dt.slice(0, 10)
          });
        }
      } else {
        errors.push("AI Tech feed unavailable");
      }

      if (hfRes.status === "fulfilled" && Array.isArray(hfRes.value)) {
        for (const p of hfRes.value) {
          const paper = p.paper || p;
          if (!paper.title) continue;
          const dt = paper.publishedAt || p.publishedAt || new Date().toISOString();
          const pid = paper.id || "";
          items.push({
            id: `hf-${pid || Math.random()}`,
            category: "hf-paper",
            badge: "HF PAPER",
            title: paper.title,
            url: pid ? `https://huggingface.co/papers/${pid}` : "https://huggingface.co/papers",
            points: paper.upvotes || p.upvotes || 0,
            comments: p.numComments || 0,
            createdAt: dt,
            dayKey: String(dt).slice(0, 10)
          });
        }
      } else {
        errors.push("HF Papers feed unavailable");
      }

      if (dailyRes.status === "fulfilled" && Array.isArray(dailyRes.value?.hits)) {
        for (const h of dailyRes.value.hits) {
          if (!h.title) continue;
          const dt = h.created_at || new Date().toISOString();
          items.push({
            id: `dn-${h.objectID}`,
            category: "daily-news",
            badge: "DAILY NEWS",
            title: h.title,
            url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
            points: h.points || 0,
            comments: h.num_comments || 0,
            createdAt: dt,
            dayKey: dt.slice(0, 10)
          });
        }
      } else {
        errors.push("Daily News feed unavailable");
      }

      items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      return sendJson(res, 200, {
        ok: items.length > 0,
        items: items.slice(0, 28),
        errors,
        fetchedAt: new Date().toISOString()
      });
    }

    // Neural Face ID Status
    if (pathname === "/api/face/status" && method === "GET") {
      const s = readDb().settings;
      return sendJson(res, 200, {
        enabled: Boolean(s.faceLockEnabled),
        enrolled: Array.isArray(s.faceEmbedding) && s.faceEmbedding.length === 128,
        hasBackupPin: Boolean(s.faceBackupPin)
      });
    }

    // Neural Face ID Enroll (stores 128-d face-api embedding locally in db.json)
    if (pathname === "/api/face/enroll" && method === "POST") {
      const body = await readJsonBody(req);
      const embedding = body.embedding;
      if (!Array.isArray(embedding) || embedding.length !== 128) {
        return sendJson(res, 400, { error: "Expected a 128-d neural face embedding" });
      }
      const db = readDb();
      db.settings.faceEmbedding = embedding.map((n) => Number(n) || 0);
      db.settings.faceLockEnabled = true;
      if (typeof body.backupPin === "string" && body.backupPin.trim().length >= 4) {
        db.settings.faceBackupPin = body.backupPin.trim().slice(0, 24);
      }
      writeDb(db);
      createSessionCookie(res);
      return sendJson(res, 200, {
        ok: true,
        enabled: true,
        enrolled: true,
        hasBackupPin: Boolean(db.settings.faceBackupPin)
      });
    }

    // Update Backup ID / PIN independently (letters or digits, 4-24 chars)
    if (pathname === "/api/face/pin" && method === "POST") {
      const body = await readJsonBody(req);
      const pin = String(body.pin || "").trim();
      if (pin.length < 4 || pin.length > 24) {
        return sendJson(res, 400, { error: "Backup ID / PIN must be 4 to 24 characters" });
      }
      const db = readDb();
      db.settings.faceBackupPin = pin;
      writeDb(db);
      return sendJson(res, 200, { ok: true, hasBackupPin: true });
    }

    // Neural Face ID Verify (Euclidean distance < 0.50 = same person)
    if (pathname === "/api/face/verify" && method === "POST") {
      const body = await readJsonBody(req);
      const db = readDb();
      const s = db.settings;

      if (typeof body.pin === "string" && body.pin.trim()) {
        const matchPin = Boolean(s.faceBackupPin) && body.pin.trim() === s.faceBackupPin;
        if (matchPin) createSessionCookie(res);
        return sendJson(res, 200, {
          verified: matchPin,
          method: "pin",
          distance: matchPin ? 0 : 1,
          confidence: matchPin ? 100 : 0
        });
      }

      const enrolled = s.faceEmbedding;
      const probe = body.embedding;
      if (!Array.isArray(enrolled) || enrolled.length !== 128 || !Array.isArray(probe) || probe.length !== 128) {
        return sendJson(res, 200, { verified: false, distance: 1, confidence: 0, error: "Not enrolled" });
      }

      let sumSq = 0;
      for (let i = 0; i < 128; i++) {
        const diff = (Number(enrolled[i]) || 0) - (Number(probe[i]) || 0);
        sumSq += diff * diff;
      }
      const distance = Math.sqrt(sumSq);
      const threshold = 0.50;
      const confidence = Math.max(0, Math.min(100, Math.round((1 - distance / 1.0) * 100)));
      const verified = distance < threshold;
      if (verified) createSessionCookie(res);
      return sendJson(res, 200, {
        verified,
        distance: Number(distance.toFixed(4)),
        threshold,
        confidence
      });
    }

    // Neural Face ID Disable
    if (pathname === "/api/face/disable" && method === "POST") {
      const db = readDb();
      db.settings.faceLockEnabled = false;
      writeDb(db);
      return sendJson(res, 200, { ok: true, enabled: false });
    }

    // Zero-key YouTube Music Search (returns playable videoIds + thumbnails)
    if (pathname === "/api/music/search" && method === "GET") {
      const q = (url.searchParams.get("q") || "").trim();
      if (!q) return sendJson(res, 200, { ok: true, query: "", tracks: [] });
      try {
        const ytUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(q + " audio")}`;
        const r = await fetch(ytUrl, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept-Language": "en-US,en;q=0.9"
          },
          signal: AbortSignal.timeout(8000)
        });
        if (!r.ok) throw new Error(`YouTube HTTP ${r.status}`);
        const html = await r.text();
        const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/);
        const tracks = [];
        if (match) {
          const data = JSON.parse(match[1]);
          const contents =
            data?.contents?.twoColumnSearchResultsRenderer?.primaryContents
              ?.sectionListRenderer?.contents || [];
          for (const section of contents) {
            const items = section?.itemSectionRenderer?.contents || [];
            for (const item of items) {
              const v = item?.videoRenderer;
              if (!v || !v.videoId) continue;
              const title =
                v.title?.runs?.map((t) => t.text).join("") ||
                v.title?.simpleText ||
                "Unknown Track";
              const channel =
                v.ownerText?.runs?.[0]?.text ||
                v.shortBylineText?.runs?.[0]?.text ||
                "YouTube";
              const duration = v.lengthText?.simpleText || "";
              const thumb =
                v.thumbnail?.thumbnails?.[v.thumbnail.thumbnails.length - 1]?.url ||
                `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`;
              tracks.push({ id: v.videoId, title, channel, duration, thumb });
              if (tracks.length >= 12) break;
            }
            if (tracks.length >= 12) break;
          }
        }
        return sendJson(res, 200, {
          ok: true,
          query: q,
          tracks,
          fallbackUrl: `https://music.youtube.com/search?q=${encodeURIComponent(q)}`
        });
      } catch (err) {
        return sendJson(res, 200, {
          ok: false,
          query: q,
          tracks: [],
          error: err.message,
          fallbackUrl: `https://music.youtube.com/search?q=${encodeURIComponent(q)}`
        });
      }
    }

    // 2027 Calendar Events CRUD
    if (pathname === "/api/calendar2027" && method === "GET") {
      const db = readDb();
      return sendJson(res, 200, {
        events: Array.isArray(db.events2027) ? db.events2027 : []
      });
    }

    if (pathname === "/api/calendar2027" && method === "POST") {
      const body = await readJsonBody(req);
      if (!body.date || !body.title || !String(body.title).trim()) {
        return sendJson(res, 400, { error: "Date and title are required" });
      }
      const db = readDb();
      if (!Array.isArray(db.events2027)) db.events2027 = [];
      const ev = {
        id: newId("ev27"),
        date: String(body.date).trim(),
        title: String(body.title).trim(),
        tag: String(body.tag || "Personal").trim(),
        createdAt: new Date().toISOString()
      };
      db.events2027.push(ev);
      writeDb(db);
      return sendJson(res, 201, { event: ev, events: db.events2027 });
    }

    if (pathname.startsWith("/api/calendar2027/") && method === "DELETE") {
      const id = pathname.split("/")[3];
      const db = readDb();
      db.events2027 = (Array.isArray(db.events2027) ? db.events2027 : []).filter(
        (ev) => ev.id !== id
      );
      writeDb(db);
      return sendJson(res, 200, { ok: true, events: db.events2027 });
    }

    // Chat
    if (pathname === "/api/chat" && method === "POST") {
      const body = await readJsonBody(req);
      const result = await handleChatMessage(body.message);
      if (result.error) return sendJson(res, 400, result);
      const db = readDb();
      return sendJson(res, 200, {
        ...result,
        tasks: db.tasks,
        notes: db.notes,
        memories: db.memories
      });
    }

    if (pathname === "/api/chat/clear" && method === "POST") {
      const db = readDb();
      db.messages = [
        {
          id: newId("msg"),
          role: "assistant",
          content: `Conversation cleared. Ready for your next move, **${db.settings.userName || "boss"}**.`,
          timestamp: new Date().toISOString(),
          meta: { mode: "system" }
        }
      ];
      writeDb(db);
      return sendJson(res, 200, { messages: db.messages });
    }

    // Tasks
    if (pathname === "/api/tasks" && method === "GET") {
      return sendJson(res, 200, { tasks: readDb().tasks });
    }

    if (pathname === "/api/tasks" && method === "POST") {
      const body = await readJsonBody(req);
      if (!body.title || !String(body.title).trim()) {
        return sendJson(res, 400, { error: "Task title is required" });
      }
      const db = readDb();
      const task = {
        id: newId("task"),
        title: String(body.title).trim(),
        priority: ["high", "medium", "low"].includes(body.priority) ? body.priority : "medium",
        category: String(body.category || "Personal").trim(),
        dueDate: body.dueDate || new Date().toISOString().slice(0, 10),
        completed: false,
        createdAt: new Date().toISOString()
      };
      db.tasks.unshift(task);
      writeDb(db);
      return sendJson(res, 201, { task, briefing: buildBriefing(db) });
    }

    if (pathname.startsWith("/api/tasks/") && method === "PATCH") {
      const id = pathname.split("/")[3];
      const body = await readJsonBody(req);
      const db = readDb();
      const task = db.tasks.find((t) => t.id === id);
      if (!task) return sendJson(res, 404, { error: "Task not found" });
      if (typeof body.completed === "boolean") task.completed = body.completed;
      if (typeof body.title === "string" && body.title.trim()) task.title = body.title.trim();
      if (["high", "medium", "low"].includes(body.priority)) task.priority = body.priority;
      if (typeof body.dueDate === "string") task.dueDate = body.dueDate;
      writeDb(db);
      return sendJson(res, 200, { task, briefing: buildBriefing(db) });
    }

    if (pathname.startsWith("/api/tasks/") && method === "DELETE") {
      const id = pathname.split("/")[3];
      const db = readDb();
      db.tasks = db.tasks.filter((t) => t.id !== id);
      writeDb(db);
      return sendJson(res, 200, { ok: true, briefing: buildBriefing(db) });
    }

    // Notes
    if (pathname === "/api/notes" && method === "GET") {
      return sendJson(res, 200, { notes: readDb().notes });
    }

    if (pathname === "/api/notes" && method === "POST") {
      const body = await readJsonBody(req);
      if (!body.title && !body.content) {
        return sendJson(res, 400, { error: "Note title or content is required" });
      }
      const db = readDb();
      const note = {
        id: newId("note"),
        title: String(body.title || "Untitled Note").trim(),
        content: String(body.content || "").trim(),
        tags: Array.isArray(body.tags)
          ? body.tags.map((t) => String(t).trim()).filter(Boolean)
          : [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      db.notes.unshift(note);
      writeDb(db);
      return sendJson(res, 201, { note, briefing: buildBriefing(db) });
    }

    if (pathname.startsWith("/api/notes/") && method === "DELETE") {
      const id = pathname.split("/")[3];
      const db = readDb();
      db.notes = db.notes.filter((n) => n.id !== id);
      writeDb(db);
      return sendJson(res, 200, { ok: true, briefing: buildBriefing(db) });
    }

    // Memories
    if (pathname === "/api/memories" && method === "GET") {
      return sendJson(res, 200, { memories: readDb().memories });
    }

    if (pathname === "/api/memories" && method === "POST") {
      const body = await readJsonBody(req);
      if (!body.fact || !String(body.fact).trim()) {
        return sendJson(res, 400, { error: "Memory fact is required" });
      }
      const db = readDb();
      const memory = {
        id: newId("mem"),
        fact: String(body.fact).trim(),
        category: String(body.category || "General").trim(),
        createdAt: new Date().toISOString()
      };
      db.memories.unshift(memory);
      writeDb(db);
      return sendJson(res, 201, { memory, briefing: buildBriefing(db) });
    }

    if (pathname.startsWith("/api/memories/") && method === "DELETE") {
      const id = pathname.split("/")[3];
      const db = readDb();
      db.memories = db.memories.filter((m) => m.id !== id);
      writeDb(db);
      return sendJson(res, 200, { ok: true, briefing: buildBriefing(db) });
    }

    // Web Search
    if (pathname === "/api/search" && method === "GET") {
      const q = url.searchParams.get("q") || "";
      const results = await runWebSearch(q);
      return sendJson(res, 200, results);
    }

    // Settings
    if (pathname === "/api/settings" && method === "POST") {
      const body = await readJsonBody(req);
      const db = readDb();
      const s = db.settings;

      if (typeof body.assistantName === "string" && body.assistantName.trim()) {
        s.assistantName = body.assistantName.trim().slice(0, 24);
      }
      if (typeof body.userName === "string" && body.userName.trim()) {
        s.userName = body.userName.trim().slice(0, 32);
      }
      if (["local", "gemini", "openai"].includes(body.provider)) {
        s.provider = body.provider;
      }
      if (typeof body.geminiModel === "string" && body.geminiModel.trim()) {
        s.geminiModel = body.geminiModel.trim();
      }
      if (typeof body.openaiModel === "string" && body.openaiModel.trim()) {
        s.openaiModel = body.openaiModel.trim();
      }
      if (typeof body.openaiBaseUrl === "string" && body.openaiBaseUrl.trim()) {
        s.openaiBaseUrl = body.openaiBaseUrl.trim();
      }
      if (typeof body.voiceEnabled === "boolean") s.voiceEnabled = body.voiceEnabled;
      if (typeof body.autoSpeak === "boolean") s.autoSpeak = body.autoSpeak;
      if (typeof body.handsFree === "boolean") s.handsFree = body.handsFree;
      if (typeof body.voiceName === "string") s.voiceName = body.voiceName;
      if (typeof body.voiceRate === "number" && body.voiceRate >= 0.6 && body.voiceRate <= 1.8) {
        s.voiceRate = body.voiceRate;
      }
      if (typeof body.voicePitch === "number" && body.voicePitch >= 0.6 && body.voicePitch <= 1.6) {
        s.voicePitch = body.voicePitch;
      }
      if (["cyan", "violet", "emerald"].includes(body.themeAccent)) {
        s.themeAccent = body.themeAccent;
      }
      if (typeof body.geminiApiKey === "string" && !body.geminiApiKey.startsWith("••••")) {
        s.geminiApiKey = body.geminiApiKey.trim();
      }
      if (typeof body.openaiApiKey === "string" && !body.openaiApiKey.startsWith("••••")) {
        s.openaiApiKey = body.openaiApiKey.trim();
      }

      let tgChanged = false;
      if (typeof body.telegramEnabled === "boolean" && body.telegramEnabled !== s.telegramEnabled) {
        s.telegramEnabled = body.telegramEnabled;
        tgChanged = true;
      }
      if (typeof body.telegramBotToken === "string" && !body.telegramBotToken.startsWith("••••")) {
        s.telegramBotToken = body.telegramBotToken.trim();
        tgChanged = true;
      }
      if (typeof body.telegramAllowedChatId === "string") {
        s.telegramAllowedChatId = body.telegramAllowedChatId.trim();
      }
      if (typeof body.googleCalendarUrl === "string") {
        s.googleCalendarUrl = body.googleCalendarUrl.trim();
      }

      writeDb(db);
      if (tgChanged) {
        restartTelegramBridge();
      }
      const calendar = await getCalendarEvents(s.googleCalendarUrl, { force: true });
      return sendJson(res, 200, {
        settings: sanitizeSettingsForClient(s),
        briefing: buildBriefing(db),
        calendar,
        telegram: getTelegramStatus()
      });
    }

    // Static files
    if (pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "API route not found" });
    }
    return serveStatic(req, res, pathname);
  } catch (err) {
    console.error("[AURA Error]", err);
    return sendJson(res, 500, { error: err.message || "Internal server error" });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`\n  ✦ AURA Personal Intelligence System running at http://localhost:${PORT}\n`);
  startTelegramBridge();
});
