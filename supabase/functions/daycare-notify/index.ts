// Daycare alerts to a child's parents: an in-app notification plus a phone push (email only for emergencies).
//   { kind: "daily_report", reportId } -> the day's report was sent. Caller: active staff at
//                                         that daycare; the report must have been sent in the
//                                         last 15 minutes (so this can't be replayed later).
//   { kind: "incident", incidentId }   -> an incident report is ready to read and sign.
//                                         Caller: the daycare's director or office; the report
//                                         must have status "sent".
//   { kind: "report_card", reportCardId } -> a report card was sent. Caller: the director or
//                                         office; sent in the last 15 minutes.
//   { kind: "emergency", messageId } -> an update during an emergency (daycare_ep_messages).
//                                         Caller: active childcare staff at that daycare; the
//                                         update must be from the last 15 minutes. Goes to the
//                                         parents of every child enrolled there, in-app + push
//                                         + email (families may not have push turned on).
// Recipients are always the child's parents (members with role admin/member), looked up
// here, never taken from the request. Messages carry no health details, only that
// something is waiting in the app.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL         = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND_API_KEY       = Deno.env.get("RESEND_API_KEY") || "";
const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const EVENT_LABEL: Record<string, string> = {
  evacuation: "Evacuation", relocation: "Relocation", shelter: "Shelter in place", lockdown: "Lockdown", closure: "Closure", other: "Emergency",
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const reply = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const sb = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: auth } = token ? await sb.auth.getUser(token) : { data: null };
    const user = auth?.user;
    if (!user) return reply({ error: "Unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const kind = String(body.kind || "");

    let facilityId = "", childId = "", type = "", tag = "", itemId = "";
    let managersOnly = false;
    let period = "";

    if (kind === "emergency") return await emergency(sb, user.id, body.messageId);

    if (kind === "daily_report") {
      const { data: r } = await sb.from("daily_reports").select("id, facility_id, child_id, sent_at").eq("id", body.reportId).maybeSingle();
      if (!r || !r.sent_at) return reply({ error: "Report not found" }, 404);
      if (Date.now() - new Date(r.sent_at).getTime() > 15 * 60 * 1000) return reply({ error: "This report was sent a while ago." }, 409);
      facilityId = r.facility_id; childId = r.child_id; itemId = r.id;
      type = "daycare_report"; tag = "daycare_report";
    } else if (kind === "incident") {
      const { data: r } = await sb.from("incident_reports").select("id, facility_id, child_id, status").eq("id", body.incidentId).maybeSingle();
      if (!r) return reply({ error: "Report not found" }, 404);
      if (r.status !== "sent") return reply({ error: "This report isn't waiting for a signature." }, 409);
      facilityId = r.facility_id; childId = r.child_id; itemId = r.id;
      type = "daycare_incident"; tag = "daycare_incident"; managersOnly = true;
    } else if (kind === "report_card") {
      const { data: r } = await sb.from("report_cards").select("id, facility_id, child_id, status, sent_at, period").eq("id", body.reportCardId).maybeSingle();
      if (!r || r.status !== "sent" || !r.sent_at) return reply({ error: "Report card not found" }, 404);
      if (Date.now() - new Date(r.sent_at).getTime() > 15 * 60 * 1000) return reply({ error: "This report card was sent a while ago." }, 409);
      facilityId = r.facility_id; childId = r.child_id; itemId = r.id; period = r.period || "";
      type = "daycare_report_card"; tag = "daycare_report_card"; managersOnly = true;
    } else {
      return reply({ error: "Unknown kind" }, 400);
    }

    const { data: me } = await sb.from("facility_staff").select("role")
      .eq("facility_id", facilityId).eq("user_id", user.id).eq("status", "active").maybeSingle();
    // Childcare staff only: a cook or housekeeper never sends anything to parents
    if (!me || !["director", "office", "teacher"].includes(me.role) || (managersOnly && !["director", "office"].includes(me.role))) return reply({ error: "Forbidden" }, 403);

    const [{ data: child }, { data: fac }] = await Promise.all([
      sb.from("children").select("name, preferred_name, family_id").eq("id", childId).maybeSingle(),
      sb.from("facilities").select("name").eq("id", facilityId).maybeSingle(),
    ]);
    if (!child) return reply({ error: "Child not found" }, 404);

    const { data: parents } = await sb.from("members").select("user_id")
      .eq("family_id", child.family_id).eq("status", "active").in("role", ["admin", "member"]).not("user_id", "is", null);
    const userIds = [...new Set((parents || []).map((p: any) => p.user_id))].filter((id) => id !== user.id);
    if (!userIds.length) return reply({ sent: 0 });

    const first = (child.preferred_name || child.name || "Your child").split(" ")[0];
    const daycare = fac?.name || "Daycare";
    const title = kind === "daily_report" ? `${first}'s day at ${daycare}`
      : kind === "incident" ? `Incident report from ${daycare}`
      : `Report card from ${daycare}`;
    const text  = kind === "daily_report" ? `${first}'s daily report is ready: meals, naps and more.`
      : kind === "incident" ? `Please read and sign the report about ${first}.`
      : `${first}'s ${period ? period + " " : ""}report card is ready to read.`;

    const { error: nErr } = await sb.from("notifications").insert(userIds.map((uid) => ({
      user_id: uid, type, title, body: text, read: false,
      data: { facility_id: facilityId, child_id: childId, item_id: itemId },
    })));
    if (nErr) console.error("daycare-notify notifications insert:", nErr.message);

    await sb.functions.invoke("send-push", { body: { userIds, title, body: text, url: "/", tag } })
      .catch((e: any) => console.error("daycare-notify send-push:", e));

    return reply({ sent: userIds.length });
  } catch (e) {
    console.error("daycare-notify error:", e);
    return reply({ error: "Something went wrong" }, 500);
  }
});

// ── Emergency update to every enrolled family ────────────────────────────────
async function emergency(sb: any, callerId: string, messageId: unknown) {
  const { data: m } = await sb.from("daycare_ep_messages").select("id, event_id, facility_id, body, created_at").eq("id", messageId).maybeSingle();
  if (!m) return reply({ error: "Update not found" }, 404);
  if (Date.now() - new Date(m.created_at).getTime() > 15 * 60 * 1000) return reply({ error: "This update was sent a while ago." }, 409);
  const { data: me } = await sb.from("facility_staff").select("role")
    .eq("facility_id", m.facility_id).eq("user_id", callerId).eq("status", "active").maybeSingle();
  if (!me || !["director", "office", "teacher"].includes(me.role)) return reply({ error: "Forbidden" }, 403);
  const [{ data: ev }, { data: fac }, { data: en }] = await Promise.all([
    sb.from("daycare_ep_events").select("kind, is_drill, meet_place").eq("id", m.event_id).maybeSingle(),
    sb.from("facilities").select("name, phone").eq("id", m.facility_id).maybeSingle(),
    sb.from("facility_enrollments").select("child_id").eq("facility_id", m.facility_id).eq("status", "active"),
  ]);
  if (!ev || ev.is_drill) return reply({ error: "Practice runs don't send anything to families." }, 409);
  const childIds = (en || []).map((e: any) => e.child_id);
  if (!childIds.length) return reply({ sent: 0 });
  const { data: kids } = await sb.from("children").select("family_id").in("id", childIds);
  const famIds = [...new Set((kids || []).map((k: any) => k.family_id))];
  const { data: parents } = await sb.from("members").select("user_id")
    .in("family_id", famIds).eq("status", "active").in("role", ["admin", "member"]).not("user_id", "is", null);
  const userIds = [...new Set((parents || []).map((p: any) => p.user_id))].filter((id) => id !== callerId);
  if (!userIds.length) return reply({ sent: 0 });

  const daycare = fac?.name || "Your daycare";
  const title = `${EVENT_LABEL[ev.kind] || "Emergency"} update from ${daycare}`;
  const text = String(m.body).slice(0, 600);
  const { error: nErr } = await sb.from("notifications").insert(userIds.map((uid) => ({
    user_id: uid, type: "daycare_emergency", title, body: text, read: false,
    data: { facility_id: m.facility_id, item_id: m.id },
  })));
  if (nErr) console.error("daycare-notify emergency notifications:", nErr.message);
  await sb.functions.invoke("send-push", { body: { userIds, title, body: text, url: "/", tag: "daycare_emergency" } })
    .catch((e: any) => console.error("daycare-notify emergency push:", e));

  let emailed = 0;
  if (RESEND_API_KEY) {
    const emails: string[] = [];
    for (const uid of userIds) {
      const { data } = await sb.auth.admin.getUserById(uid);
      if (data?.user?.email) emails.push(data.user.email);
    }
    const html = `<!DOCTYPE html><html><body style="margin:0;background:#F4F7FB;font-family:Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:32px auto;background:#fff;border-radius:14px;overflow:hidden"><div style="background:#D8513C;padding:20px 28px;color:#fff;font-size:20px;font-weight:700">${esc(title)}</div><div style="padding:24px 28px;color:#14243A;font-size:15px;line-height:1.6"><p style="white-space:pre-wrap;margin:0 0 14px">${esc(text)}</p>${ev.meet_place ? `<p style="margin:0 0 14px"><b>Meeting place:</b> ${esc(ev.meet_place)}</p>` : ""}${fac?.phone ? `<p style="margin:0 0 14px"><b>Daycare phone:</b> ${esc(fac.phone)}</p>` : ""}<p style="font-size:12px;color:#6A7A90;margin:18px 0 0">Sent through littleloop by ${esc(daycare)}. Open the app for later updates.</p></div></div></body></html>`;
    for (const to of emails) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: "littleloop <hello@littleloop.xyz>", to: [to], subject: title, html }),
      }).catch(() => null);
      if (res?.ok) emailed++; else console.error("daycare-notify emergency email failed", res?.status);
    }
  }
  return reply({ sent: userIds.length, emailed });
}
