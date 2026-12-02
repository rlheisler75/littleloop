// "Request a tour" from a daycare's public page (no login). Deploy with verify_jwt = false.
//   POST { slug, name, email, phone, child_age, start_when, message, website }
//   - website is a honeypot: people never see it, bots fill it in -> we answer OK and drop it.
//   - The daycare is looked up by slug and must be public with tours turned on.
//   - Limits: 3 requests an hour and 6 a day from one visitor (hashed IP), 30 a day per daycare.
//   - Saves the request, then tells the daycare's director and office: in-app notification,
//     phone push, and an email whose Reply-To is the parent (so they can just hit Reply).
//     Recipients come from facility_staff, never from the request.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY       = Deno.env.get("RESEND_API_KEY")!;
const SUPABASE_URL         = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://littleloop.xyz";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const esc = (v: unknown) => String(v ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Trimmed single-line text (or multi-line for the message), cut to max; null when empty.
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

function emailHtml(daycare: string, r: Record<string, string | null>) {
  const row = (label: string, val: string | null) => val
    ? `<tr><td style="padding:6px 12px 6px 0;color:#7A8BA0;font-size:13px;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:6px 0;color:#14243A;font-size:14px">${esc(val).replace(/\n/g, "<br>")}</td></tr>` : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#F4F7FB;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;"><div style="max-width:520px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)"><div style="background:linear-gradient(135deg,#0C1420,#1A2E4A);padding:32px 36px"><img src="https://www.littleloop.xyz/icons/mark-coral.png" width="56" height="28" alt="littleloop" style="display:block;margin-bottom:6px;border:0"><div style="font-size:22px;font-weight:700;color:#A8CCFF;letter-spacing:-0.5px">littleloop</div><div style="font-size:12px;color:rgba(255,255,255,0.4);margin-top:3px">Childcare, thoughtfully connected.</div></div><div style="padding:32px 36px"><h1 style="font-size:22px;font-weight:700;color:#14243A;margin:0 0 12px">New tour request</h1><p style="font-size:15px;color:#3A5070;line-height:1.6;margin:0 0 20px">A family would like to visit <strong>${esc(daycare)}</strong>. They found you through your littleloop page.</p><table style="border-collapse:collapse;margin:0 0 24px">${row("Name", r.name)}${row("Email", r.email)}${row("Phone", r.phone)}${row("Child's age", r.child_age)}${row("Hoping to start", r.start_when)}${row("Message", r.message)}</table><div style="text-align:center;margin-bottom:20px"><a href="${SITE}/?portal=daycare" style="display:inline-block;background:linear-gradient(135deg,#3A6FD4,#2550A8);color:#fff !important;padding:14px 36px;border-radius:10px;text-decoration:none;font-weight:700;font-size:15px">Open tour requests &rarr;</a></div><p style="font-size:12px;color:#9AAABB;line-height:1.6;text-align:center;margin:0">${r.email ? "Reply to this email to write back to the family." : "Call or text the family to set up a visit."} You'll find this request under Families &rarr; Tour requests.</p></div><div style="padding:18px 36px;border-top:1px solid #EAF0F8;text-align:center"><div style="font-size:11px;color:#B0BEC5">littleloop &middot; littleloop.xyz</div></div></div></body></html>`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    const body = await req.json().catch(() => ({}));

    // Honeypot: look like success so the bot moves on
    if (typeof body.website === "string" && body.website.trim()) return reply({ ok: true });

    const r = {
      name:       clean(body.name, 100),
      email:      clean(body.email, 200)?.toLowerCase() ?? null,
      phone:      clean(body.phone, 40),
      child_age:  clean(body.child_age, 60),
      start_when: clean(body.start_when, 60),
      message:    clean(body.message, 1000, true),
    };
    if (!r.name) return reply({ error: "Please add your name." }, 400);
    if (!r.email && !r.phone) return reply({ error: "Please add an email or phone number so the daycare can reach you." }, 400);
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(r.email)) return reply({ error: "That email address doesn't look right." }, 400);
    if (r.phone && (r.phone.replace(/\D/g, "").length < 7)) return reply({ error: "That phone number looks too short." }, 400);

    const slug = clean(body.slug, 40)?.toLowerCase() ?? "";
    const { data: prof } = await sb.from("facility_profiles")
      .select("facility_id, is_public, tours_on").eq("slug", slug).maybeSingle();
    if (!prof || !prof.is_public || !prof.tours_on) return reply({ error: "This daycare isn't taking tour requests here right now." }, 404);
    const facilityId = prof.facility_id;

    // Rate limits
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "unknown";
    const ipHash = await sha256(`${ip}|${SUPABASE_SERVICE_KEY.slice(-24)}`);
    const hourAgo = new Date(Date.now() - 3600_000).toISOString();
    const dayAgo  = new Date(Date.now() - 86400_000).toISOString();
    const [{ count: ipHour }, { count: ipDay }, { count: facDay }] = await Promise.all([
      sb.from("facility_inquiries").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", hourAgo),
      sb.from("facility_inquiries").select("id", { count: "exact", head: true }).eq("ip_hash", ipHash).gte("created_at", dayAgo),
      sb.from("facility_inquiries").select("id", { count: "exact", head: true }).eq("facility_id", facilityId).gte("created_at", dayAgo),
    ]);
    if ((ipHour ?? 0) >= 3 || (ipDay ?? 0) >= 6 || (facDay ?? 0) >= 30) {
      return reply({ error: "Too many requests right now. Please try again later, or contact the daycare directly." }, 429);
    }

    const { data: row, error: insErr } = await sb.from("facility_inquiries").insert({
      facility_id: facilityId, parent_name: r.name, email: r.email, phone: r.phone,
      child_age: r.child_age, start_when: r.start_when, message: r.message, ip_hash: ipHash,
    }).select("id").single();
    if (insErr || !row) {
      console.error("daycare-inquiry insert:", insErr?.message);
      return reply({ error: "Could not send your request. Please try again." }, 500);
    }

    // Tell the director and office
    const [{ data: fac }, { data: managers }] = await Promise.all([
      sb.from("facilities").select("name").eq("id", facilityId).maybeSingle(),
      sb.from("facility_staff").select("user_id, email")
        .eq("facility_id", facilityId).eq("status", "active").in("role", ["director", "office"]),
    ]);
    const daycare = fac?.name || "your daycare";
    const userIds = [...new Set((managers || []).map((m: any) => m.user_id).filter(Boolean))] as string[];
    const emails  = [...new Set((managers || []).map((m: any) => String(m.email || "").trim().toLowerCase()).filter(Boolean))] as string[];

    const first = r.name.split(" ")[0];
    const title = `Tour request from ${first}`;
    const text  = `${r.name} would like to visit ${daycare}${r.child_age ? ` (child: ${r.child_age})` : ""}. Open Families → Tour requests.`;

    if (userIds.length) {
      const { error: nErr } = await sb.from("notifications").insert(userIds.map((uid) => ({
        user_id: uid, type: "daycare_inquiry", title, body: text, read: false,
        data: { facility_id: facilityId, item_id: row.id },
      })));
      if (nErr) console.error("daycare-inquiry notifications:", nErr.message);
      await sb.functions.invoke("send-push", { body: { userIds, title, body: text, url: "/", tag: "daycare_inquiry" } })
        .catch((e: any) => console.error("daycare-inquiry push:", e));
    }

    if (emails.length) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "littleloop <hello@littleloop.xyz>",
          reply_to: r.email || "littleloop@loopwaresolutions.com",
          to: emails, subject: `Tour request for ${daycare} from ${r.name}`.replace(/[\r\n]+/g, " "),
          html: emailHtml(daycare, r),
        }),
      });
      if (!res.ok) console.error("daycare-inquiry email:", res.status, (await res.text()).slice(0, 300));
    }

    return reply({ ok: true });
  } catch (e) {
    console.error("daycare-inquiry error:", e);
    return reply({ error: "Something went wrong. Please try again." }, 500);
  }
});
