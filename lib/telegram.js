import { readDb } from "./store.js";
import { buildBriefing, handleChatMessage } from "./agent.js";

let polling = false;
let stopRequested = false;
let lastUpdateId = 0;
let status = {
  running: false,
  botUsername: "",
  lastError: "",
  lastMessageAt: ""
};

export function getTelegramStatus() {
  return { ...status };
}

async function tgCall(token, method, body = {}) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(method === "getUpdates" ? 35000 : 12000)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) {
    throw new Error(data.description || `Telegram HTTP ${res.status}`);
  }
  return data.result;
}

function stripMarkdownForTg(text) {
  return String(text || "").replace(/\*\*/g, "*").slice(0, 4000);
}

async function handleIncoming(token, msg) {
  const chatId = msg.chat?.id;
  const text = (msg.text || "").trim();
  if (!chatId || !text) return;

  const db = readDb();
  const allowed = String(db.settings.telegramAllowedChatId || "").trim();
  if (allowed && String(chatId) !== allowed) {
    await tgCall(token, "sendMessage", {
      chat_id: chatId,
      text: "Unauthorized chat. Add your Chat ID in AURA Settings to unlock."
    });
    return;
  }

  status.lastMessageAt = new Date().toISOString();

  if (text === "/start" || text === "/help") {
    await tgCall(token, "sendMessage", {
      chat_id: chatId,
      text: [
        `✦ *${db.settings.assistantName || "AURA"}* Pocket Mode online!`,
        `Your chat ID: \`${chatId}\``,
        "",
        "Commands:",
        "/brief — Today's live briefing",
        "/tasks — Open tasks",
        "/memories — Saved memories",
        "Or just text me naturally — synced straight to your desktop HUD!"
      ].join("\n"),
      parse_mode: "Markdown"
    });
    return;
  }

  let prompt = text;
  if (text === "/brief") prompt = "Brief me";
  else if (text === "/tasks") prompt = "Show my tasks";
  else if (text === "/memories") prompt = "What do you remember about me?";

  if (text === "/brief") {
    const b = buildBriefing(db);
    await tgCall(token, "sendMessage", {
      chat_id: chatId,
      text: `*${b.greeting}*\n${b.dateLabel} · ${b.timeLabel}\n\n${b.summaryText}`,
      parse_mode: "Markdown"
    });
    return;
  }

  const res = await handleChatMessage(prompt);
  if (res.assistantMessage?.content) {
    const actionNote = res.actions?.length
      ? "\n\n" + res.actions.map((a) => `✓ ${a.label}`).join("\n")
      : "";
    await tgCall(token, "sendMessage", {
      chat_id: chatId,
      text: stripMarkdownForTg(res.assistantMessage.content + actionNote)
    });
  }
}

async function pollLoop() {
  if (polling) return;
  polling = true;
  stopRequested = false;

  try {
    const db = readDb();
    const token = String(db.settings.telegramBotToken || "").trim();
    if (!token) {
      status.running = false;
      status.lastError = "No bot token configured";
      return;
    }

    const me = await tgCall(token, "getMe");
    status.running = true;
    status.botUsername = me.username || "";
    status.lastError = "";
    console.log(`  ✦ Telegram Pocket Bot connected as @${me.username}`);

    while (!stopRequested) {
      const currentDb = readDb();
      if (!currentDb.settings.telegramEnabled || !currentDb.settings.telegramBotToken) {
        break;
      }
      try {
        const updates = await tgCall(currentDb.settings.telegramBotToken, "getUpdates", {
          offset: lastUpdateId + 1,
          timeout: 20,
          allowed_updates: ["message"]
        });
        for (const u of updates) {
          lastUpdateId = Math.max(lastUpdateId, u.update_id);
          if (u.message) {
            await handleIncoming(currentDb.settings.telegramBotToken, u.message);
          }
        }
        status.lastError = "";
      } catch (err) {
        if (stopRequested) break;
        status.lastError = err.message;
        await new Promise((r) => setTimeout(r, 4000));
      }
    }
  } catch (err) {
    status.lastError = err.message;
  } finally {
    polling = false;
    status.running = false;
  }
}

export function startTelegramBridge() {
  const db = readDb();
  if (db.settings.telegramEnabled && db.settings.telegramBotToken) {
    pollLoop();
  }
}

export function stopTelegramBridge() {
  stopRequested = true;
  status.running = false;
}

export function restartTelegramBridge() {
  stopTelegramBridge();
  setTimeout(() => startTelegramBridge(), 400);
}
