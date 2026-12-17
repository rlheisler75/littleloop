// Daycare outreach email (admin console → Outreach). Deploy with verify_jwt = false
// (the unsubscribe link has no login); every send action checks for a littleloop admin.
//   POST ?u=<token>               mail apps' one-click unsubscribe (List-Unsubscribe-Post)
//   POST { action: "unsub_status" | "unsubscribe", token }   from littleloop.xyz/?unsub=<token>
//        (the link in the email; Supabase won't render HTML pages from a function)
//   POST { action: "test" }       send the email to the signed-in admin, as a sample
//   POST { action: "send", limit } send to the next `limit` (max 100) not-yet-contacted contacts
// Sent through Resend from hello@littleloop.xyz, replies go to littleloop@loopwaresolutions.com.
// Each email has the business address and a List-Unsubscribe header + link (CAN-SPAM, Gmail/Yahoo
// bulk-sender rules). Unsubscribed and bounced contacts are never sent to.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY       = Deno.env.get("RESEND_API_KEY")!;
const SUPABASE_URL         = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const FROM     = "Robert at littleloop <hello@littleloop.xyz>";
const REPLY_TO = "littleloop@loopwaresolutions.com";
const ADDRESS  = "Loopware Solutions LLC · 3095 N Gugel Ln, Springfield, MO 65803";
const FN_URL   = `${SUPABASE_URL}/functions/v1/outreach`;
const MAX_BATCH = 100;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (v: unknown) => String(v ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── The email (round 1) ──
const SUBJECT = "A simpler way to run your daycare (free for 30 days)";
function emailHtml(first: string, unsubUrl: string) {
  const hi = first && first !== "there" ? `Hi ${esc(first)},` : "Hi there,";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#ffffff"><div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#222;max-width:600px;padding:20px">
<p>${hi}</p>
<p>I'm Robert Heisler, and I build littleloop here in Springfield. It's a daycare app that keeps the daily work in one place:</p>
<ul>
<li>Check-in and check-out, with daily reports and photos sent to parents</li>
<li>Parent messages and classroom updates</li>
<li>Tuition billing, with card or bank payments online</li>
<li>Licensing records: Missouri ratios, medication logs, incidents, fire drills and staff training</li>
<li>English and Spanish, for families and staff</li>
</ul>
<p>Plans start at $29 a month for home daycares, and it's always free for parents. You can try everything free for 30 days, with no card needed: <a href="https://littleloop.xyz/daycares?utm_source=outreach&amp;utm_campaign=round1">littleloop.xyz/daycares</a></p>
<p>If you'd like a quick 15-minute walkthrough, just reply and I'll set one up around your schedule.</p>
<p>Thanks,<br>Robert Heisler<br>littleloop · Loopware Solutions LLC</p>
<p style="font-size:12px;color:#777;margin-top:28px">${esc(ADDRESS)}<br>You're getting this because your daycare is on Missouri's public list of licensed child care.
<a href="${unsubUrl}" style="color:#777">Unsubscribe</a> and we won't email you again.</p>
</div></body></html>`;
}
function emailText(first: string, unsubUrl: string) {
  const hi = first && first !== "there" ? `Hi ${first},` : "Hi there,";
  return `${hi}

I'm Robert Heisler, and I build littleloop here in Springfield. It's a daycare app that keeps the daily work in one place:

- Check-in and check-out, with daily reports and photos sent to parents
- Parent messages and classroom updates
- Tuition billing, with card or bank payments online
- Licensing records: Missouri ratios, medication logs, incidents, fire drills and staff training
- English and Spanish, for families and staff

Plans start at $29 a month for home daycares, and it's always free for parents. You can try everything free for 30 days, with no card needed: https://littleloop.xyz/daycares

If you'd like a quick 15-minute walkthrough, just reply and I'll set one up around your schedule.

Thanks,
Robert Heisler
littleloop · Loopware Solutions LLC

${ADDRESS}
You're getting this because your daycare is on Missouri's public list of licensed child care.
Unsubscribe: ${unsubUrl}`;
}

async function sendOne(to: string, first: string, token: string) {
  const unsubUrl = `https://littleloop.xyz/?unsub=${token}`;
  const oneClick = `${FN_URL}?u=${token}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: FROM, to: [to], reply_to: REPLY_TO, subject: SUBJECT,
      html: emailHtml(first, unsubUrl), text: emailText(first, unsubUrl),
      headers: {
        "List-Unsubscribe": `<${oneClick}>, <mailto:${REPLY_TO}?subject=unsubscribe>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
      tags: [{ name: "campaign", value: "outreach_round1" }],
    }),
  });
  if (!res.ok) return { ok: false, error: `${res.status} ${(await res.text()).slice(0, 200)}` };
  return { ok: true };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const url = new URL(req.url);
  const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

  // ── Unsubscribe (no login) ──
  // Mail apps' one-click unsubscribe: POST ?u=<token>. The link in the email opens
  // littleloop.xyz/?unsub=<token>, which calls { action: "unsub_status" | "unsubscribe", token }.
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const body = await req.json().catch(() => ({}));
  const qToken = url.searchParams.get("u");
  const token = qToken || ((body.action === "unsub_status" || body.action === "unsubscribe") ? String(body.token || "") : "");
  if (qToken || body.action === "unsub_status" || body.action === "unsubscribe") {
    if (!UUID.test(token)) return reply({ error: "Invalid link" }, 404);
    const { data: c } = await sb.from("outreach_contacts").select("id, status").eq("unsub_token", token).maybeSingle();
    if (!c) return reply({ error: "Invalid link" }, 404);
    if (body.action === "unsub_status") return reply({ status: c.status === "unsubscribed" ? "unsubscribed" : "subscribed" });
    if (c.status !== "unsubscribed") {
      await sb.from("outreach_contacts").update({ status: "unsubscribed", unsubscribed_at: new Date().toISOString() }).eq("id", c.id);
    }
    return reply({ ok: true });
  }

  // ── Admin only from here ──
  const auth = req.headers.get("Authorization") || "";
  const { data: { user } } = await createClient(SUPABASE_URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  }).auth.getUser();
  if (!user) return reply({ error: "Please sign in again." }, 401);
  const { data: admin } = await sb.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle();
  if (!admin) return reply({ error: "Admins only." }, 403);

  if (body.action === "test") {
    if (!user.email) return reply({ error: "Your admin account has no email." }, 400);
    const r = await sendOne(user.email, String(body.first || "Alesia").slice(0, 40), "00000000-0000-0000-0000-000000000000");
    return r.ok ? reply({ ok: true, to: user.email }) : reply({ error: r.error }, 502);
  }

  if (body.action === "send") {
    const limit = Math.max(1, Math.min(MAX_BATCH, Number(body.limit) || 0));
    const { data: queue, error } = await sb.from("outreach_contacts")
      .select("id, email, first_name, unsub_token, send_count")
      .eq("status", "not_contacted").order("priority").order("created_at").limit(limit);
    if (error) return reply({ error: error.message }, 500);
    let sent = 0, failed = 0;
    const errors: string[] = [];
    for (const c of queue || []) {
      // Re-check right before sending, in case they unsubscribed or someone else sent meanwhile.
      const { data: fresh } = await sb.from("outreach_contacts").select("status").eq("id", c.id).single();
      if (fresh?.status !== "not_contacted") continue;
      const r = await sendOne(c.email, c.first_name || "", c.unsub_token);
      if (r.ok) {
        sent++;
        await sb.from("outreach_contacts").update({ status: "sent", sent_at: new Date().toISOString(), last_error: null,
          send_count: (c.send_count || 0) + 1 }).eq("id", c.id).eq("status", "not_contacted");
      } else {
        failed++; errors.push(`${c.email}: ${r.error}`);
        await sb.from("outreach_contacts").update({ last_error: r.error }).eq("id", c.id);
        if (/^4(01|03)/.test(r.error || "") || failed >= 5) break;   // bad key or repeated failures: stop
      }
      await sleep(600);   // stay under Resend's 2 emails/second
    }
    const { count: left } = await sb.from("outreach_contacts").select("id", { count: "exact", head: true }).eq("status", "not_contacted");
    return reply({ ok: true, sent, failed, left: left ?? 0, errors: errors.slice(0, 5) });
  }

  return reply({ error: "Unknown action" }, 400);
});
