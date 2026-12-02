// Monday compliance email to each daycare's director and office (pg_cron, Mondays 13:10 UTC ≈ 8 AM Central).
//   POST { action: "run" } with the x-cron-secret header (or the service key). Deploy with verify_jwt = false.
// For every daycare that uses the compliance center and has the weekly email on: what's overdue,
// expired or missing, and what's due in the next 30 days. Nothing to report -> no email.
// Recipients come from facility_staff (active director/office), never from the request.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY")!;
const SUPABASE_URL   = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY    = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE = "https://littleloop.xyz";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const day = (iso: string | null) => iso ? new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) : "";
const LABEL: Record<string, string> = { overdue: "Overdue", expired: "Expired", missing: "Missing", due: "Due", verify: "To verify", setup: "Set up" };

function emailHtml(daycare: string, urgent: any[], soon: any[], verify: number, setup: number) {
  const rows = (list: any[], color: string) => list.map(r =>
    `<tr><td style="padding:6px 10px 6px 0;font-size:12px;font-weight:700;color:${color};white-space:nowrap;vertical-align:top">${esc(LABEL[r.status] || r.status)}</td>
     <td style="padding:6px 0;font-size:14px;color:#14243A">${esc(r.subject_name)}: ${esc(r.item_name)}${r.due_on ? ` <span style="color:#7A8BA0">· ${esc(day(r.due_on))}</span>` : ""}</td></tr>`).join("");
  const section = (title: string, list: any[], color: string) => list.length
    ? `<h2 style="font-size:15px;color:#14243A;margin:18px 0 6px">${title} (${list.length})</h2><table style="border-collapse:collapse;width:100%">${rows(list, color)}</table>` : "";
  const extra = [verify ? `${verify} record${verify === 1 ? "" : "s"} added by staff to verify` : "", setup ? `${setup} setting${setup === 1 ? "" : "s"} to finish` : ""].filter(Boolean).join(" · ");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#F4F7FB;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;"><div style="max-width:560px;margin:40px auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08)"><div style="background:linear-gradient(135deg,#0C1420,#1A2E4A);padding:28px 36px"><img src="https://www.littleloop.xyz/icons/mark-coral.png" width="56" height="28" alt="littleloop" style="display:block;margin-bottom:6px;border:0"><div style="font-size:22px;font-weight:700;color:#A8CCFF">littleloop</div></div><div style="padding:28px 36px"><h1 style="font-size:21px;color:#14243A;margin:0 0 6px">This week's compliance: ${esc(daycare)}</h1><p style="font-size:14px;color:#3A5070;line-height:1.6;margin:0">Staff files, building inspections and children's records that need attention.</p>${section("Needs attention", urgent, "#D8513C")}${section("Due in the next 30 days", soon, "#E8962E")}${extra ? `<p style="font-size:13px;color:#3A5070;margin:16px 0 0">${esc(extra)}</p>` : ""}<div style="text-align:center;margin:26px 0 8px"><a href="${SITE}/?portal=daycare" style="display:inline-block;background:linear-gradient(135deg,#3A6FD4,#2550A8);color:#fff !important;padding:13px 32px;border-radius:10px;text-decoration:none;font-weight:700;font-size:15px">Open Compliance &rarr;</a></div><p style="font-size:11px;color:#9AAABB;text-align:center;margin:0">Turn this email off under Compliance &rarr; Settings.</p></div></div></body></html>`;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const sb = createClient(SUPABASE_URL, SERVICE_KEY);
    const bearer = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    let allowed = bearer === SERVICE_KEY;
    const secret = req.headers.get("x-cron-secret") || "";
    if (!allowed && secret) { const { data } = await sb.rpc("check_cron_secret", { p_secret: secret }); allowed = data === true; }
    if (!allowed) return reply({ error: "Forbidden" }, 403);

    const { data: targets, error } = await sb.rpc("daycare_compliance_digest_targets");
    if (error) return reply({ error: error.message }, 500);
    const today = new Date().toISOString().slice(0, 10);
    const in30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const results: any[] = [];

    for (const t of targets || []) {
      const { data: items, error: iErr } = await sb.rpc("daycare_compliance_items", { p_facility: t.facility_id });
      if (iErr) { results.push({ facility: t.facility_id, error: iErr.message }); continue; }
      const all = items || [];
      const urgent = all.filter((r: any) => ["overdue", "expired", "missing"].includes(r.status));
      const soon = all.filter((r: any) => r.status === "due" && (!r.due_on || r.due_on <= in30));
      const verify = all.filter((r: any) => r.status === "verify").length;
      const setup = all.filter((r: any) => r.status === "setup").length;
      await sb.from("facility_compliance_settings").update({ last_email_on: today }).eq("facility_id", t.facility_id);
      if (!urgent.length && !soon.length) { results.push({ facility: t.facility_id, sent: false, note: "nothing due" }); continue; }
      const to = (t.emails || []).filter(Boolean);
      if (!to.length) { results.push({ facility: t.facility_id, sent: false, note: "no director/office email" }); continue; }
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: "littleloop <hello@littleloop.xyz>", reply_to: "littleloop@loopwaresolutions.com", to,
          subject: `Compliance this week: ${urgent.length} need attention, ${soon.length} due soon`.replace(/[\r\n]+/g, " "),
          html: emailHtml(t.facility_name || "your daycare", urgent, soon, verify, setup),
        }),
      });
      if (!res.ok) console.error("compliance-digest email:", res.status, (await res.text()).slice(0, 300));
      results.push({ facility: t.facility_id, sent: res.ok, urgent: urgent.length, soon: soon.length });
    }
    return reply({ results });
  } catch (e) {
    console.error("compliance-digest error:", e);
    return reply({ error: "Something went wrong" }, 500);
  }
});
