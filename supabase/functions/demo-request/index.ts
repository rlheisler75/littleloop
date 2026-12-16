// "Book a demo" from littleloop.xyz/daycares (no login). Deploy with verify_jwt = false.
//   POST { name, center, email, phone, city, size, best_time, message, lang, source, website }
//   - website is a honeypot: people never see it, bots fill it in -> we answer OK and drop it.
//   - Limits: 3 requests an hour and 5 a day from one visitor (hashed IP), 40 a day in all.
//   - Saves to demo_requests (admin console → Demos), emails littleloop@loopwaresolutions.com
//     with Reply-To set to the director, and sends the director a short confirmation.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY       = Deno.env.get("RESEND_API_KEY")!;
const SUPABASE_URL         = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TEAM = "littleloop@loopwaresolutions.com";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const esc = (v: unknown) => String(v ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function clean(v: unknown, max: number, multiline = false): string | null {
  let s = typeof v === "string" ? v : "";
  s = multiline ? s.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n") : s.replace(/[\r\n\t]+/g, " ");
  s = s.trim().slice(0, max).trim();
  return s || null;
}

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const shell = (inner: string, lang = "en") => `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#F4F7FB;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;"><div style="max-width:520px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)"><div style="background:linear-gradient(135deg,#0C1420,#1A2E4A);padding:32px 36px"><img src="https://www.littleloop.xyz/icons/mark-coral.png" width="56" height="28" alt="littleloop" style="display:block;margin-bottom:6px;border:0"><div style="font-size:22px;font-weight:700;color:#A8CCFF;letter-spacing:-0.5px">littleloop</div></div><div style="padding:32px 36px">${inner}</div><div style="padding:18px 36px;border-top:1px solid #EAF0F8;text-align:center"><div style="font-size:11px;color:#B0BEC5">littleloop by Loopware Solutions &middot; littleloop.xyz</div></div></div></body></html>`;

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    const body = await req.json().catch(() => ({}));
    if (typeof body.website === "string" && body.website.trim()) return reply({ ok: true });

    const r = {
      name: clean(body.name, 100), center: clean(body.center, 120),
      email: clean(body.email, 200)?.toLowerCase() ?? null, phone: clean(body.phone, 40),
      city: clean(body.city, 80), size: clean(body.size, 40), best_time: clean(body.best_time, 80),
      message: clean(body.message, 1000, true), source: clean(body.source, 200),
    };
    const es = body.lang === "es";
    if (!r.name) return reply({ error: "Please add your name." }, 400);
    if (!r.center) return reply({ error: "Please add your daycare's name." }, 400);
    if (!r.email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(r.email)) return reply({ error: "That email address doesn't look right." }, 400);
    if (r.phone && r.phone.replace(/\D/g, "").length < 7) return reply({ error: "That phone number looks too short." }, 400);

    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "unknown";
    const ipHash = await sha256(`${ip}|${SUPABASE_SERVICE_KEY.slice(-24)}`);
    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    const dayAgo  = new Date(Date.now() - 86400_000).toISOString();
    const [{ count: ipHour }, { count: ipDay }, { count: allDay }] = await Promise.all([
      sb.from("demo_requests").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", hourAgo),
      sb.from("demo_requests").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", dayAgo),
      sb.from("demo_requests").select("id", { count: "exact", head: true }).gte("created_at", dayAgo),
    ]);
    if ((ipHour ?? 0) >= 3 || (ipDay ?? 0) >= 5 || (allDay ?? 0) >= 40) {
      return reply({ error: "Too many requests right now. Please email littleloop@loopwaresolutions.com instead." }, 429);
    }

    const { error: insErr } = await sb.from("demo_requests").insert({ ...r, lang: es ? "es" : "en", ip_hash: ipHash });
    if (insErr) {
      console.error("demo-request insert:", insErr.message);
      return reply({ error: "Could not send your request. Please try again, or email littleloop@loopwaresolutions.com." }, 500);
    }

    const row = (label: string, val: string | null) => val
      ? `<tr><td style="padding:6px 12px 6px 0;color:#7A8BA0;font-size:13px;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:6px 0;color:#14243A;font-size:14px">${esc(val).replace(/\n/g, "<br>")}</td></tr>` : "";
    const team = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "littleloop <hello@littleloop.xyz>", to: [TEAM], reply_to: r.email,
        subject: `Demo request: ${r.center} (${r.name})`.replace(/[\r\n]+/g, " "),
        html: shell(`<h1 style="font-size:22px;font-weight:700;color:#14243A;margin:0 0 12px">New demo request</h1><p style="font-size:15px;color:#3A5070;line-height:1.6;margin:0 0 20px">From the daycare page. Reply to this email to write back.</p><table style="border-collapse:collapse;margin:0 0 8px">${row("Name", r.name)}${row("Daycare", r.center)}${row("Email", r.email)}${row("Phone", r.phone)}${row("City", r.city)}${row("Children", r.size)}${row("Best time", r.best_time)}${row("Language", es ? "Spanish" : null)}${row("Came from", r.source)}${row("Message", r.message)}</table>`),
      }),
    });
    if (!team.ok) console.error("demo-request team email:", team.status, (await team.text()).slice(0, 300));

    const first = r.name.split(" ")[0];
    const p = (h: string) => `<p style="font-size:15px;color:#3A5070;line-height:1.6;margin:0 0 14px">${h}</p>`;
    const conf = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: "littleloop <hello@littleloop.xyz>", to: [r.email], reply_to: TEAM,
        subject: es ? "Recibimos su solicitud de demostración" : "We got your demo request",
        html: shell(es
          ? `<h1 style="font-size:22px;font-weight:700;color:#14243A;margin:0 0 12px">¡Gracias, ${esc(first)}!</h1>${p(`Recibimos su solicitud de una demostración de littleloop para <strong>${esc(r.center)}</strong>.`)}${p("Le escribiremos dentro de un día hábil para elegir una hora. Si tiene preguntas antes, solo responda a este correo.")}`
          : `<h1 style="font-size:22px;font-weight:700;color:#14243A;margin:0 0 12px">Thanks, ${esc(first)}!</h1>${p(`We got your request for a littleloop demo for <strong>${esc(r.center)}</strong>.`)}${p("We'll reach out within one business day to pick a time. If you have questions before then, just reply to this email.")}`, es ? "es" : "en"),
      }),
    });
    if (!conf.ok) console.error("demo-request confirmation:", conf.status, (await conf.text()).slice(0, 300));

    return reply({ ok: true });
  } catch (e) {
    console.error("demo-request error:", e);
    return reply({ error: "Something went wrong. Please try again." }, 500);
  }
});
