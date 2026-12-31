let cachedEvents = [];
let lastFetchedAt = 0;
let lastCalendarError = "";

function parseIcsDate(raw) {
  if (!raw) return null;
  const clean = raw.trim();
  // All-day YYYYMMDD
  if (/^\d{8}$/.test(clean)) {
    const y = Number(clean.slice(0, 4));
    const m = Number(clean.slice(4, 6)) - 1;
    const d = Number(clean.slice(6, 8));
    return { date: new Date(y, m, d), allDay: true };
  }
  // Date-time YYYYMMDDTHHMMSSZ or local
  const match = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (match) {
    const [, y, mo, d, h, mi, s, z] = match;
    const iso = `${y}-${mo}-${d}T${h}:${mi}:${s}${z || ""}`;
    return { date: new Date(iso), allDay: false };
  }
  const fallback = new Date(clean);
  return Number.isNaN(fallback.getTime()) ? null : { date: fallback, allDay: false };
}

function unescapeIcs(str) {
  return String(str || "")
    .replace(/\\n/gi, " ")
    .replace(/\\,/g, ",")
    .replace(/\\;/g, ";")
    .replace(/\\\\/g, "\\")
    .trim();
}

export function parseIcs(icsText) {
  const unfolded = String(icsText || "").replace(/\r?\n[ \t]/g, "");
  const blocks = unfolded.split("BEGIN:VEVENT").slice(1);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cutoff = new Date(startOfToday.getTime() + 7 * 24 * 60 * 60 * 1000);
  const events = [];

  for (const block of blocks) {
    const body = block.split("END:VEVENT")[0] || "";
    const getField = (name) => {
      const re = new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, "mi");
      const m = body.match(re);
      return m ? m[1].trim() : "";
    };

    const summary = unescapeIcs(getField("SUMMARY")) || "Untitled Event";
    const location = unescapeIcs(getField("LOCATION"));
    const dtStart = parseIcsDate(getField("DTSTART"));
    if (!dtStart) continue;

    if (dtStart.date >= startOfToday && dtStart.date <= cutoff) {
      events.push({
        title: summary,
        location,
        start: dtStart.date.toISOString(),
        allDay: dtStart.allDay,
        dateLabel: dtStart.date.toLocaleDateString("en-US", {
          weekday: "short",
          month: "short",
          day: "numeric"
        }),
        timeLabel: dtStart.allDay
          ? "All day"
          : dtStart.date.toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit"
            }),
        isToday:
          dtStart.date.getFullYear() === now.getFullYear() &&
          dtStart.date.getMonth() === now.getMonth() &&
          dtStart.date.getDate() === now.getDate()
      });
    }
  }

  events.sort((a, b) => new Date(a.start) - new Date(b.start));
  return events.slice(0, 15);
}

export async function getCalendarEvents(icsUrl, { force = false } = {}) {
  const url = String(icsUrl || "").trim();
  if (!url) {
    return { connected: false, events: [], error: "" };
  }

  const fresh = Date.now() - lastFetchedAt < 5 * 60 * 1000;
  if (!force && fresh && cachedEvents.length >= 0 && lastFetchedAt > 0) {
    return { connected: !lastCalendarError, events: cachedEvents, error: lastCalendarError };
  }

  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "AURA-Personal-Assistant/1.0" },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) throw new Error(`Calendar HTTP ${res.status}`);
    const text = await res.text();
    cachedEvents = parseIcs(text);
    lastFetchedAt = Date.now();
    lastCalendarError = "";
    return { connected: true, events: cachedEvents, error: "" };
  } catch (err) {
    lastCalendarError = err.message;
    lastFetchedAt = Date.now();
    return { connected: false, events: cachedEvents, error: err.message };
  }
}

export function getCachedCalendarEvents() {
  return cachedEvents;
}
