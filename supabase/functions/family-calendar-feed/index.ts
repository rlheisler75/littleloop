// Reads a family's linked outside calendars (Google Calendar "secret address in iCal format") and
// returns their events between two dates. Browsers can't fetch those addresses (no CORS), and the
// address is a secret, so it is read here and never sent back.
//   POST { familyId, from: "YYYY-MM-DD", to: "YYYY-MM-DD" }  (caller: a parent/member of the family;
//   the feeds are read with the caller's own sign-in, so row security decides)
//   POST { screenToken, from, to }  (the family home screen: no sign-in; the screen's private token
//   picks the family, and only an active screen works)
//   -> { events: [{ feed_id, title, start, end, all_day, location }], errors: [{ feed_id, error }] }
// Timed events come back as ISO times; all-day events as "YYYY-MM-DD" (end = the last day).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import ICAL from "npm:ical.js@2.1.0";

const SUPABASE_URL      = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Only well-known calendar hosts (stops this being used to fetch anything else).
const ALLOWED = [/^calendar\.google\.com$/, /^outlook\.office365\.com$/, /^outlook\.live\.com$/, /^p\d+-caldav\.icloud\.com$/, /^p\d+-calendars\.icloud\.com$/];
function safeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw.trim().replace(/^webcal:\/\//i, "https://"));
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    return ALLOWED.some(r => r.test(u.hostname)) ? u : null;
  } catch { return null; }
}

// A few minutes of caching per address, so a TV refreshing often doesn't hammer Google.
const cache = new Map<string, { at: number; text: string }>();
async function fetchIcs(u: URL): Promise<string> {
  const key = u.toString(), hit = cache.get(key);
  if (hit && Date.now() - hit.at < 10 * 60e3) return hit.text;
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 10e3);
  try {
    const r = await fetch(u, { signal: ctl.signal, redirect: "follow", headers: { "User-Agent": "Littleloop calendar" } });
    if (!r.ok) throw new Error(r.status === 404 || r.status === 403 ? "not_found" : `http_${r.status}`);
    const text = await r.text();
    if (text.length > 8_000_000) throw new Error("too_big");
    if (!text.includes("BEGIN:VCALENDAR")) throw new Error("not_a_calendar");
    cache.set(key, { at: Date.now(), text });
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
    return text;
  } finally { clearTimeout(t); }
}

type Out = { feed_id: string; title: string; start: string; end: string; all_day: boolean; location: string | null };
const ymd = (t: any) => `${t.year}-${String(t.month).padStart(2, "0")}-${String(t.day).padStart(2, "0")}`;

function eventsIn(text: string, feedId: string, from: Date, to: Date, cap = 1500): Out[] {
  const comp = new ICAL.Component(ICAL.parse(text));
  for (const tz of comp.getAllSubcomponents("vtimezone")) {
    try { ICAL.TimezoneService.register(tz); } catch { /* already known */ }
  }
  // Group by UID so moved/changed single occurrences (RECURRENCE-ID) replace the regular ones.
  const masters = new Map<string, any>(); const exceptions: any[] = [];
  for (const v of comp.getAllSubcomponents("vevent")) {
    const e = new ICAL.Event(v);
    if (String(v.getFirstPropertyValue("status") || "").toUpperCase() === "CANCELLED" && !e.isRecurrenceException()) continue;
    if (e.isRecurrenceException()) exceptions.push(e); else masters.set(e.uid || crypto.randomUUID(), e);
  }
  for (const x of exceptions) { const m = masters.get(x.uid); if (m) m.relateException(x); }

  const out: Out[] = [];
  const push = (e: any, s: any, en: any) => {
    const allDay = !!s.isDate;
    let start: string, end: string;
    if (allDay) {
      start = ymd(s);
      const last = en ? en.clone() : s.clone();
      if (en && en.compare(s) > 0) last.adjust(-1, 0, 0, 0);       // DTEND is exclusive for all-day
      end = ymd(last);
      if (end < ymd(ICAL.Time.fromJSDate(from, true)) || start > ymd(ICAL.Time.fromJSDate(to, true))) return;
    } else {
      const sj = s.toJSDate(), ej = (en || s).toJSDate();
      if (ej < from || sj > to) return;
      start = sj.toISOString(); end = ej.toISOString();
    }
    out.push({ feed_id: feedId, title: String(e.summary || "Busy").slice(0, 120), start, end, all_day: allDay,
               location: e.location ? String(e.location).slice(0, 200) : null });
  };

  for (const e of masters.values()) {
    if (out.length >= cap) break;
    if (!e.isRecurring()) {
      if (String(e.component.getFirstPropertyValue("status") || "").toUpperCase() === "CANCELLED") continue;
      push(e, e.startDate, e.endDate);
      continue;
    }
    const it = e.iterator();
    let n: any, guard = 0;
    while ((n = it.next()) && guard++ < 5000 && out.length < cap) {
      const d = e.getOccurrenceDetails(n);
      const sj = d.startDate.toJSDate();
      if (sj > to) break;
      const item = d.item || e;
      if (String(item.component.getFirstPropertyValue("status") || "").toUpperCase() === "CANCELLED") continue;
      push(item, d.startDate, d.endDate);
    }
  }
  return out;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "Sign in first." }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
  const { familyId, screenToken, from, to } = body || {};
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(from) || !re.test(to)) return json({ error: "Bad request." }, 400);
  if (screenToken !== undefined ? !UUID.test(String(screenToken)) : typeof familyId !== "string") return json({ error: "Bad request." }, 400);
  const fromD = new Date(from + "T00:00:00Z"), toD = new Date(to + "T23:59:59Z");
  // The window is padded a day each side for time zones; at most about 3 months at a time.
  fromD.setUTCDate(fromD.getUTCDate() - 1); toD.setUTCDate(toD.getUTCDate() + 1);
  if (toD < fromD || toD.getTime() - fromD.getTime() > 100 * 864e5) return json({ error: "Pick a shorter range." }, 400);

  let feeds: { id: string; url: string }[] | null = null;
  if (screenToken !== undefined) {
    // Home screen: the token must belong to an active screen; its family's feeds are read here.
    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false } });
    const { data: scr } = await admin.from("family_screens").select("family_id").eq("token", String(screenToken).toLowerCase()).eq("active", true).maybeSingle();
    if (!scr) return json({ error: "screen_not_found" }, 404);
    const { data, error } = await admin.from("family_calendar_feeds").select("id, url").eq("family_id", scr.family_id).eq("active", true);
    if (error) return json({ error: "Couldn't read the calendars." }, 500);
    feeds = data;
  } else {
    // Read the feeds as the caller: row security returns rows only to the family's parents/members.
    const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { headers: { Authorization: auth } } });
    const { data, error } = await sb.from("family_calendar_feeds").select("id, url").eq("family_id", familyId).eq("active", true);
    if (error) return json({ error: "Couldn't read your calendars." }, 403);
    feeds = data;
  }

  const events: Out[] = []; const errors: { feed_id: string; error: string }[] = [];
  await Promise.all((feeds || []).map(async (f: { id: string; url: string }) => {
    const u = safeUrl(f.url);
    if (!u) { errors.push({ feed_id: f.id, error: "bad_address" }); return; }
    try { events.push(...eventsIn(await fetchIcs(u), f.id, fromD, toD)); }
    catch (e) { errors.push({ feed_id: f.id, error: e instanceof Error && /^[a-z_0-9]+$/.test(e.message) ? e.message : "read_failed" }); }
  }));
  events.sort((a, b) => a.start.localeCompare(b.start));
  return json({ events, errors });
});
