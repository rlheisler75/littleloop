// "Request a tour" or "Apply" from a daycare's public page (no login). Deploy with verify_jwt = false.
//   kind "application" (needs applications_on) also takes: children [{name, dob, room}], desired_start,
//   days_needed, second_parent_{name,email,phone}, how_heard. It needs an email, and the parent gets a
//   confirmation. Both kinds land in facility_inquiries (Families → Enrollment).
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

function emailHtml(daycare: string, r: Record<string, string | null>, isApp = false) {
  const row = (label: string, val: string | null) => val
    ? `<tr><td style="padding:6px 12px 6px 0;color:#7A8BA0;font-size:13px;vertical-align:top;white-space:nowrap">${label}</td><td style="padding:6px 0;color:#14243A;font-size:14px">${esc(val).replace(/\n/g, "<br>")}</td></tr>` : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#F4F7FB;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;"><div style="max-width:520px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)"><div style="background:linear-gradient(135deg,#0C1420,#1A2E4A);padding:32px 36px"><img src="https://www.littleloop.xyz/icons/mark-coral.png" width="56" height="28" alt="littleloop" style="display:block;margin-bottom:6px;border:0"><div style="font-size:22px;font-weight:700;color:#A8CCFF;letter-spacing:-0.5px">littleloop</div><div style="font-size:12px;color:rgba(255,255,255,0.4);margin-top:3px">Childcare, thoughtfully connected.</div></div><div style="padding:32px 36px"><h1 style="font-size:22px;font-weight:700;color:#14243A;margin:0 0 12px">${isApp ? "New application" : "New tour request"}</h1><p style="font-size:15px;color:#3A5070;line-height:1.6;margin:0 0 20px">${isApp ? `A family applied to <strong>${esc(daycare)}</strong>` : `A family would like to visit <strong>${esc(daycare)}</strong>`}. They found you through your littleloop page.</p><table style="border-collapse:collapse;margin:0 0 24px">${row("Name", r.name)}${row("Email", r.email)}${row("Phone", r.phone)}${row("Second parent", r.second)}${row(isApp ? "Children" : "Child's age", r.child_age)}${row("Hoping to start", r.start_when)}${row("Days needed", r.days_needed)}${row("Heard about you", r.how_heard)}${row("Application fee", r.fee)}${row("Language", r.language)}${row("Message", r.message)}</table><div style="text-align:center;margin-bottom:20px"><a href="${SITE}/?portal=daycare" style="display:inline-block;background:linear-gradient(135deg,#3A6FD4,#2550A8);color:#fff !important;padding:14px 36px;border-radius:10px;text-decoration:none;font-weight:700;font-size:15px">Open Enrollment &rarr;</a></div><p style="font-size:12px;color:#9AAABB;line-height:1.6;text-align:center;margin:0">${r.email ? "Reply to this email to write back to the family." : "Call or text the family to set up a visit."} You'll find this under Families &rarr; Enrollment.</p></div><div style="padding:18px 36px;border-top:1px solid #EAF0F8;text-align:center"><div style="font-size:11px;color:#B0BEC5">littleloop &middot; littleloop.xyz</div></div></div></body></html>`;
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
    const isApp = body.kind === "application";
    const kids: { name: string; dob: string | null; room: string | null }[] = [];
    let desiredStart: string | null = null;
    const extra = {
      days_needed: clean(body.days_needed, 120), how_heard: clean(body.how_heard, 200),
      second_parent_name: clean(body.second_parent_name, 100),
      second_parent_email: clean(body.second_parent_email, 200)?.toLowerCase() ?? null,
      second_parent_phone: clean(body.second_parent_phone, 40),
    };
    if (isApp) {
      const today = new Date().toISOString().slice(0, 10);
      const oldest = new Date(Date.now() - 14 * 365.25 * 86400_000).toISOString().slice(0, 10);
      for (const c of (Array.isArray(body.children) ? body.children : []).slice(0, 8)) {
        const name = clean(c?.name, 60);
        if (!name) continue;
        let dob = clean(c?.dob, 10);
        if (dob && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || isNaN(Date.parse(dob)) || dob < oldest)) return reply({ error: `Check ${name}'s birthday.` }, 400);
        // A due date is fine for a baby on the way: allow up to 10 months ahead
        if (dob && dob > new Date(Date.now() + 300 * 86400_000).toISOString().slice(0, 10)) return reply({ error: `Check ${name}'s birthday.` }, 400);
        kids.push({ name, dob: dob || null, room: clean(c?.room, 60) });
      }
      if (!kids.length) return reply({ error: "Please add your child's name." }, 400);
      const ds = clean(body.desired_start, 10);
      if (ds) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(ds) || isNaN(Date.parse(ds)) || ds < today) return reply({ error: "Check the start date." }, 400);
        desiredStart = ds;
      }
      if (extra.second_parent_email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(extra.second_parent_email)) return reply({ error: "The second parent's email doesn't look right." }, 400);
    }
    if (!r.name) return reply({ error: "Please add your name." }, 400);
    if (isApp && !r.email) return reply({ error: "Please add your email so the daycare can confirm your application." }, 400);
    if (!r.email && !r.phone) return reply({ error: "Please add an email or phone number so the daycare can reach you." }, 400);
    if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(r.email)) return reply({ error: "That email address doesn't look right." }, 400);
    if (r.phone && (r.phone.replace(/\D/g, "").length < 7)) return reply({ error: "That phone number looks too short." }, 400);

    const slug = clean(body.slug, 40)?.toLowerCase() ?? "";
    const { data: prof } = await sb.from("facility_profiles")
      .select("facility_id, is_public, tours_on, applications_on, app_fee_on, app_fee_amount").eq("slug", slug).maybeSingle();
    if (!prof || !prof.is_public || !(isApp ? prof.applications_on : prof.tours_on)) {
      return reply({ error: isApp ? "This daycare isn't taking applications here right now." : "This daycare isn't taking tour requests here right now." }, 404);
    }
    const facilityId = prof.facility_id;
    const fee = isApp && prof.app_fee_on && Number(prof.app_fee_amount) > 0 ? Number(prof.app_fee_amount) : null;
    const feeText = fee ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(fee) : null;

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

    // The language the family used on the page (the Español switch): their confirmation and a later
    // spot-offer email follow it; the daycare's own email says so.
    const es = body.lang === "es";
    const rowData = {
      facility_id: facilityId, parent_name: r.name, email: r.email, phone: r.phone,
      child_age: isApp ? kids.map((k) => k.name + (k.dob ? ` (born ${k.dob})` : "")).join(", ").slice(0, 60) : r.child_age,
      start_when: isApp ? desiredStart : r.start_when, message: r.message, ip_hash: ipHash,
      ...(isApp ? { kind: "application", status: "applied", children: kids, desired_start: desiredStart, ...extra,
                    ...(fee ? { fee_amount: fee, fee_status: "due" } : {}) } : {}),
    };
    let { data: row, error: insErr } = await sb.from("facility_inquiries").insert({ ...rowData, lang: es ? "es" : "en" }).select("id, fee_pay_token").single();
    // Before 20261229_app_fee_card.sql has run there's no fee_pay_token: save without the pay link
    if (insErr && /fee_pay_token/.test(insErr.message || "")) ({ data: row, error: insErr } = await sb.from("facility_inquiries").insert({ ...rowData, lang: es ? "es" : "en" }).select("id").single());
    if (insErr || !row) {
      console.error("daycare-inquiry insert:", insErr?.message);
      return reply({ error: "Could not send your request. Please try again." }, 500);
    }

    // Tell the director and office
    const [{ data: fac }, { data: managers }, { data: acct }] = await Promise.all([
      sb.from("facilities").select("name").eq("id", facilityId).maybeSingle(),
      sb.from("facility_staff").select("user_id, email")
        .eq("facility_id", facilityId).eq("status", "active").in("role", ["director", "office"]),
      sb.from("daycare_payment_accounts").select("charges_enabled, card_enabled").eq("facility_id", facilityId).maybeSingle(),
    ]);
    // The fee can be paid by card right away when the daycare takes online payments
    const payUrl = fee && row.fee_pay_token && acct?.charges_enabled && acct?.card_enabled
      ? `${SITE}/?appfee=${row.fee_pay_token}${es ? "&lang=es" : ""}` : null;
    const daycare = fac?.name || "your daycare";
    const userIds = [...new Set((managers || []).map((m: any) => m.user_id).filter(Boolean))] as string[];
    const emails  = [...new Set((managers || []).map((m: any) => String(m.email || "").trim().toLowerCase()).filter(Boolean))] as string[];

    const first = r.name.split(" ")[0];
    const title = isApp ? `Application from ${first}` : `Tour request from ${first}`;
    const text  = (isApp
      ? `${r.name} applied for ${kids.map((k) => k.name.split(" ")[0]).join(" and ")}. Open Families → Enrollment.`
      : `${r.name} would like to visit ${daycare}${r.child_age ? ` (child: ${r.child_age})` : ""}. Open Families → Enrollment.`)
      + (es ? " Prefers Spanish." : "");

    if (userIds.length) {
      const { error: nErr } = await sb.from("notifications").insert(userIds.map((uid) => ({
        user_id: uid, type: isApp ? "daycare_application" : "daycare_inquiry", title, body: text, read: false,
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
          to: emails, subject: `${isApp ? "Application" : "Tour request"} for ${daycare} from ${r.name}`.replace(/[\r\n]+/g, " "),
          html: emailHtml(daycare, {
            ...r,
            child_age: isApp ? kids.map((k) => `${k.name}${k.dob ? ` (born ${k.dob})` : ""}${k.room ? ` · ${k.room}` : ""}`).join("\n") : r.child_age,
            start_when: isApp ? desiredStart : r.start_when,
            second: extra.second_parent_name ? [extra.second_parent_name, extra.second_parent_email, extra.second_parent_phone].filter(Boolean).join(" · ") : null,
            days_needed: isApp ? extra.days_needed : null, how_heard: isApp ? extra.how_heard : null,
            fee: feeText ? `${feeText} (not paid yet${payUrl ? "; they can pay by card from their confirmation email" : ""})` : null,
            language: es ? "Spanish (they used the Español page)" : null,
          }, isApp),
        }),
      });
      if (!res.ok) console.error("daycare-inquiry email:", res.status, (await res.text()).slice(0, 300));
    }

    // The parent's copy, so they know it arrived
    if (isApp && r.email) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "littleloop <hello@littleloop.xyz>", to: [r.email],
          ...(emails[0] ? { reply_to: emails[0] } : {}),
          subject: (es ? `Recibimos su solicitud para ${daycare}` : `We got your application to ${daycare}`).replace(/[\r\n]+/g, " "),
          html: confirmHtml(daycare, first, kids.map((k) => k.name.split(" ")[0]), feeText, es, payUrl),
        }),
      });
      if (!res.ok) console.error("daycare-inquiry confirmation:", res.status, (await res.text()).slice(0, 300));
    }

    return reply({ ok: true, ...(payUrl ? { payToken: row.fee_pay_token } : {}) });
  } catch (e) {
    console.error("daycare-inquiry error:", e);
    return reply({ error: "Something went wrong. Please try again." }, 500);
  }
});

function confirmHtml(daycare: string, first: string, kids: string[], feeText: string | null, es = false, payUrl: string | null = null) {
  const and = es ? " y " : " and ";
  const who = kids.length > 1 ? kids.slice(0, -1).join(", ") + and + kids[kids.length - 1] : kids[0] || (es ? "su niño" : "your child");
  const p = (html: string) => `<p style="font-size:15px;color:#3A5070;line-height:1.6;margin:0 0 14px">${html}</p>`;
  const payBtn = payUrl ? `<div style="text-align:center;margin:6px 0 18px"><a href="${esc(payUrl)}" style="display:inline-block;background:linear-gradient(135deg,#3A6FD4,#2550A8);color:#fff !important;padding:13px 32px;border-radius:10px;text-decoration:none;font-weight:700;font-size:15px">${es ? `Pagar ${esc(feeText)} con tarjeta` : `Pay ${esc(feeText)} by card`}</a></div>` : "";
  const feeEs = !feeText ? "" : payUrl
    ? p(`Hay una cuota de solicitud de <strong>${esc(feeText)}</strong>. Puede pagarla con tarjeta ahora:`) + payBtn
    : p(`Hay una cuota de solicitud de <strong>${esc(feeText)}</strong>. ${esc(daycare)} le dirá cómo pagarla.`);
  const feeEn = !feeText ? "" : payUrl
    ? p(`There is a <strong>${esc(feeText)}</strong> application fee. You can pay it by card now:`) + payBtn
    : p(`There is a <strong>${esc(feeText)}</strong> application fee. ${esc(daycare)} will let you know how to pay it.`);
  const inner = es
    ? `<h1 style="font-size:22px;font-weight:700;color:#14243A;margin:0 0 12px">¡Gracias, ${esc(first)}!</h1>${p(`${esc(daycare)} recibió su solicitud para <strong>${esc(who)}</strong>.`)}${p("Su equipo se comunicará con usted sobre los próximos pasos, como una visita o un lugar en la lista de espera. Puede responder a este correo para comunicarse con ellos.")}${feeEs}`
    : `<h1 style="font-size:22px;font-weight:700;color:#14243A;margin:0 0 12px">Thanks, ${esc(first)}!</h1>${p(`${esc(daycare)} received your application for <strong>${esc(who)}</strong>.`)}${p("Their team will be in touch about next steps, like a visit or a spot on the waitlist. You can reply to this email to reach them.")}${feeEn}`;
  return `<!DOCTYPE html><html lang="${es ? "es" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#F4F7FB;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;"><div style="max-width:520px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)"><div style="background:linear-gradient(135deg,#0C1420,#1A2E4A);padding:32px 36px"><img src="https://www.littleloop.xyz/icons/mark-coral.png" width="56" height="28" alt="littleloop" style="display:block;margin-bottom:6px;border:0"><div style="font-size:22px;font-weight:700;color:#A8CCFF;letter-spacing:-0.5px">littleloop</div></div><div style="padding:32px 36px">${inner}</div><div style="padding:18px 36px;border-top:1px solid #EAF0F8;text-align:center"><div style="font-size:11px;color:#B0BEC5">${es ? `Enviado de parte de ${esc(daycare)} por littleloop` : `Sent for ${esc(daycare)} by littleloop`} &middot; littleloop.xyz</div></div></div></body></html>`;
}
