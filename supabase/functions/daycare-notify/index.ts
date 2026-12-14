// Daycare alerts to a child's parents: an in-app notification plus a phone push (email only for emergencies).
//   { kind: "daily_report", reportId } -> the day's report was sent. Caller: active staff at
//                                         that daycare; the report must have been sent in the
//                                         last 15 minutes (so this can't be replayed later).
//   { kind: "incident", incidentId }   -> an incident report is ready to read and sign.
//                                         Caller: the daycare's director or office; the report
//                                         must have status "sent".
//   { kind: "report_card", reportCardId } -> a report card was sent. Caller: the director or
//                                         office; sent in the last 15 minutes.
//   { kind: "weekly_overview", overviewId } -> a child's weekly overview was sent. Caller: active
//                                         childcare staff at that daycare; sent in the last 15 minutes.
//   { kind: "emergency", messageId } -> an update during an emergency (daycare_ep_messages).
//                                         Caller: active childcare staff at that daycare; the
//                                         update must be from the last 15 minutes. Goes to the
//                                         parents of every child enrolled there, in-app + push
//                                         + email (families may not have push turned on).
//   { kind: "message", messageId } -> a new message in a daycare-family conversation. Caller:
//                                         the sender, within 15 minutes. Staff messages go to the
//                                         family's parents; family messages go to the daycare's
//                                         director, office and teachers. Only "you have a message".
//   { kind: "announcement", announcementId } -> a new announcement. Caller: whoever posted it,
//                                         within 15 minutes. Goes to the parents of the families
//                                         in its rooms (or the whole daycare).
//   { kind: "spot_offer", inquiryId } -> email a waitlisted family that a spot is open. Caller: the
//                                         daycare's director or office; the lead must be marked
//                                         "offered" in the last 15 minutes. Goes only to the email on
//                                         the lead; Reply-To is the person who offered it.
// Parents get bells, pushes and emails in their own language (Español switch, user_metadata.lang);
// the spot-offer email uses the language the family applied in (facility_inquiries.lang).
// Recipients (parents = members with role admin/member; staff = director/office/teacher)
// are always looked up here, never taken from the request. Messages carry no health details, only that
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
const EVENT_LABEL_ES: Record<string, string> = {
  evacuation: "Evacuación", relocation: "Traslado", shelter: "Refugio en el lugar", lockdown: "Encierro de seguridad", closure: "Cierre", other: "Emergencia",
};

// Each person's language, from the switch in the app (auth user_metadata.lang). Anyone else gets English.
// Text the daycare typed (announcement titles, emergency updates) is sent as written.
type Msg = { title: string; text: string };
async function usersInfo(sb: any, userIds: string[]) {
  const out: Record<string, { es: boolean; email: string | null }> = {};
  await Promise.all(userIds.map(async (id) => {
    const { data } = await sb.auth.admin.getUserById(id);
    out[id] = { es: data?.user?.user_metadata?.lang === "es", email: data?.user?.email || null };
  }));
  return out;
}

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
    if (kind === "message") return await threadMessage(sb, user.id, body.messageId);
    if (kind === "announcement") return await announcement(sb, user.id, body.announcementId);
    if (kind === "spot_offer") return await spotOffer(sb, user, body.inquiryId);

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
    } else if (kind === "weekly_overview") {
      const { data: r } = await sb.from("weekly_overviews").select("id, facility_id, child_id, status, sent_at").eq("id", body.overviewId).maybeSingle();
      if (!r || r.status !== "sent" || !r.sent_at) return reply({ error: "Weekly overview not found" }, 404);
      if (Date.now() - new Date(r.sent_at).getTime() > 15 * 60 * 1000) return reply({ error: "This overview was sent a while ago." }, 409);
      facilityId = r.facility_id; childId = r.child_id; itemId = r.id;
      type = "daycare_weekly"; tag = "daycare_weekly";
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
    const msg = (es: boolean): Msg => es ? {
      title: kind === "daily_report" ? `El día de ${first} en ${daycare}`
        : kind === "incident" ? `Reporte de incidente de ${daycare}`
        : kind === "weekly_overview" ? `La semana de ${first} en ${daycare}`
        : `Boleta de calificaciones de ${daycare}`,
      text: kind === "daily_report" ? `El reporte diario de ${first} está listo: comidas, siestas y más.`
        : kind === "incident" ? `Por favor lea y firme el reporte sobre ${first}.`
        : kind === "weekly_overview" ? `Vea lo que ${first} hizo y aprendió esta semana.`
        : `La boleta de ${first}${period ? ` (${period})` : ""} está lista para leer.`,
    } : {
      title: kind === "daily_report" ? `${first}'s day at ${daycare}`
        : kind === "incident" ? `Incident report from ${daycare}`
        : kind === "weekly_overview" ? `${first}'s week at ${daycare}`
        : `Report card from ${daycare}`,
      text: kind === "daily_report" ? `${first}'s daily report is ready: meals, naps and more.`
        : kind === "incident" ? `Please read and sign the report about ${first}.`
        : kind === "weekly_overview" ? `See what ${first} did and learned this week.`
        : `${first}'s ${period ? period + " " : ""}report card is ready to read.`,
    };
    return await deliver(sb, userIds, tag, msg, { facility_id: facilityId, child_id: childId, item_id: itemId }, type);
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
  const text = String(m.body).slice(0, 600);   // the daycare's own words, as written
  const title = (es: boolean) => es
    ? `${EVENT_LABEL_ES[ev.kind] || "Emergencia"}: novedad de ${daycare}`
    : `${EVENT_LABEL[ev.kind] || "Emergency"} update from ${daycare}`;
  const info = await usersInfo(sb, userIds);
  const { error: nErr } = await sb.from("notifications").insert(userIds.map((uid) => ({
    user_id: uid, type: "daycare_emergency", title: title(info[uid].es), body: text, read: false,
    data: { facility_id: m.facility_id, item_id: m.id },
  })));
  if (nErr) console.error("daycare-notify emergency notifications:", nErr.message);
  for (const es of [false, true]) {
    const ids = userIds.filter((id) => info[id].es === es);
    if (ids.length) await sb.functions.invoke("send-push", { body: { userIds: ids, title: title(es), body: text, url: "/", tag: "daycare_emergency" } })
      .catch((e: any) => console.error("daycare-notify emergency push:", e));
  }

  let emailed = 0;
  if (RESEND_API_KEY) {
    const html = (es: boolean) => `<!DOCTYPE html><html><body style="margin:0;background:#F4F7FB;font-family:Helvetica,Arial,sans-serif"><div style="max-width:560px;margin:32px auto;background:#fff;border-radius:14px;overflow:hidden"><div style="background:#D8513C;padding:20px 28px;color:#fff;font-size:20px;font-weight:700">${esc(title(es))}</div><div style="padding:24px 28px;color:#14243A;font-size:15px;line-height:1.6"><p style="white-space:pre-wrap;margin:0 0 14px">${esc(text)}</p>${ev.meet_place ? `<p style="margin:0 0 14px"><b>${es ? "Lugar de encuentro" : "Meeting place"}:</b> ${esc(ev.meet_place)}</p>` : ""}${fac?.phone ? `<p style="margin:0 0 14px"><b>${es ? "Teléfono de la guardería" : "Daycare phone"}:</b> ${esc(fac.phone)}</p>` : ""}<p style="font-size:12px;color:#6A7A90;margin:18px 0 0">${es ? `Enviado por littleloop de parte de ${esc(daycare)}. Abra la app para ver las próximas novedades.` : `Sent through littleloop by ${esc(daycare)}. Open the app for later updates.`}</p></div></div></body></html>`;
    for (const uid of userIds) {
      const to = info[uid].email;
      if (!to) continue;
      const es = info[uid].es;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: "littleloop <hello@littleloop.xyz>", to: [to], subject: title(es), html: html(es) }),
      }).catch(() => null);
      if (res?.ok) emailed++; else console.error("daycare-notify emergency email failed", res?.status);
    }
  }
  return reply({ sent: userIds.length, emailed });
}

// ── Shared helpers ───────────────────────────────────────────────────────────
async function parentsOf(sb: any, familyIds: string[], exclude: string) {
  if (!familyIds.length) return [];
  const { data } = await sb.from("members").select("user_id")
    .in("family_id", familyIds).eq("status", "active").in("role", ["admin", "member"]).not("user_id", "is", null);
  return [...new Set((data || []).map((p: any) => p.user_id))].filter((id) => id !== exclude) as string[];
}
// Bell + phone push, each person in their own language. tag: the push tag; type: the bell type.
async function deliver(sb: any, userIds: string[], tag: string, msg: (es: boolean) => Msg, data: Record<string, unknown>, type = tag) {
  if (!userIds.length) return reply({ sent: 0 });
  const info = await usersInfo(sb, userIds);
  const { error } = await sb.from("notifications").insert(userIds.map((uid) => {
    const m = msg(info[uid].es);
    return { user_id: uid, type, title: m.title, body: m.text, read: false, data };
  }));
  if (error) console.error("daycare-notify " + type + " notifications:", error.message);
  for (const es of [false, true]) {
    const ids = userIds.filter((id) => info[id].es === es);
    if (!ids.length) continue;
    const m = msg(es);
    await sb.functions.invoke("send-push", { body: { userIds: ids, title: m.title, body: m.text, url: "/", tag } })
      .catch((e: any) => console.error("daycare-notify " + type + " push:", e));
  }
  return reply({ sent: userIds.length });
}

// ── New message in a daycare-family conversation ─────────────────────────────
async function threadMessage(sb: any, callerId: string, messageId: unknown) {
  const { data: m } = await sb.from("daycare_thread_messages").select("id, thread_id, sender_id, from_side, created_at").eq("id", messageId).maybeSingle();
  if (!m) return reply({ error: "Message not found" }, 404);
  if (m.sender_id !== callerId) return reply({ error: "Forbidden" }, 403);
  if (Date.now() - new Date(m.created_at).getTime() > 15 * 60 * 1000) return reply({ error: "This message was sent a while ago." }, 409);
  const { data: t } = await sb.from("daycare_threads").select("facility_id, family_id").eq("id", m.thread_id).maybeSingle();
  if (!t) return reply({ error: "Conversation not found" }, 404);
  const [{ data: fac }, { data: fam }] = await Promise.all([
    sb.from("facilities").select("name").eq("id", t.facility_id).maybeSingle(),
    sb.from("families").select("name").eq("id", t.family_id).maybeSingle(),
  ]);
  const data = { facility_id: t.facility_id, family_id: t.family_id, thread_id: m.thread_id };
  if (m.from_side === "staff") {
    const userIds = await parentsOf(sb, [t.family_id], callerId);
    const name = fac?.name || "";
    return deliver(sb, userIds, "daycare_message", (es) => es
      ? { title: `Nuevo mensaje de ${name || "su guardería"}`, text: "Abra littleloop para leerlo." }
      : { title: `New message from ${name || "your daycare"}`, text: "Open littleloop to read it." }, data);
  }
  const { data: staff } = await sb.from("facility_staff").select("user_id")
    .eq("facility_id", t.facility_id).eq("status", "active").in("role", ["director", "office", "teacher"]).not("user_id", "is", null);
  const userIds = [...new Set((staff || []).map((s: any) => s.user_id))].filter((id) => id !== callerId) as string[];
  const who = fam?.name ? `the ${String(fam.name).replace(/^the\s+/i, "")}` : "a family";
  return deliver(sb, userIds, "daycare_message", () => ({ title: `New message from ${who}`, text: "Open Messages in littleloop to read it." }), data);
}

// ── New announcement ─────────────────────────────────────────────────────────
async function announcement(sb: any, callerId: string, announcementId: unknown) {
  const { data: a } = await sb.from("daycare_announcements")
    .select("id, facility_id, classroom_ids, title, important, created_by, created_at").eq("id", announcementId).maybeSingle();
  if (!a) return reply({ error: "Announcement not found" }, 404);
  if (a.created_by !== callerId) return reply({ error: "Forbidden" }, 403);
  if (Date.now() - new Date(a.created_at).getTime() > 15 * 60 * 1000) return reply({ error: "This announcement was posted a while ago." }, 409);
  let q = sb.from("facility_enrollments").select("child_id").eq("facility_id", a.facility_id).eq("status", "active");
  if (a.classroom_ids && a.classroom_ids.length) q = q.in("classroom_id", a.classroom_ids);
  const [{ data: en }, { data: fac }] = await Promise.all([q, sb.from("facilities").select("name").eq("id", a.facility_id).maybeSingle()]);
  const childIds = (en || []).map((e: any) => e.child_id);
  if (!childIds.length) return reply({ sent: 0 });
  const { data: kids } = await sb.from("children").select("family_id").in("id", childIds);
  const userIds = await parentsOf(sb, [...new Set((kids || []).map((k: any) => k.family_id))] as string[], callerId);
  const text = String(a.title).slice(0, 120);   // the daycare's own title, as written
  return deliver(sb, userIds, "daycare_announcement", (es) => ({
    title: `${a.important ? (es ? "Importante: " : "Important: ") : ""}${fac?.name || (es ? "Su guardería" : "Your daycare")}`, text,
  }), { facility_id: a.facility_id, item_id: a.id });
}

// ── A spot opened up for a family on the waitlist ───────────────────────────
async function spotOffer(sb: any, user: any, inquiryId: unknown) {
  // "*": includes lang (the language the family applied in) once 20261222_inquiry_lang.sql has run
  const { data: q } = await sb.from("facility_inquiries").select("*").eq("id", inquiryId).maybeSingle();
  if (!q) return reply({ error: "Not found" }, 404);
  const { data: me } = await sb.from("facility_staff").select("role, name, email")
    .eq("facility_id", q.facility_id).eq("user_id", user.id).eq("status", "active").maybeSingle();
  if (!me || !["director", "office"].includes(me.role)) return reply({ error: "Forbidden" }, 403);
  if (q.status !== "offered" || !q.offered_at || Date.now() - new Date(q.offered_at).getTime() > 15 * 60 * 1000) {
    return reply({ error: "Mark the family as offered a spot first." }, 409);
  }
  if (!q.email) return reply({ error: "This family has no email on file. Give them a call." }, 409);
  if (!RESEND_API_KEY) return reply({ error: "Email isn't set up." }, 500);
  const [{ data: fac }, { data: room }] = await Promise.all([
    sb.from("facilities").select("name, phone").eq("id", q.facility_id).maybeSingle(),
    q.waitlist_room_id ? sb.from("classrooms").select("name").eq("id", q.waitlist_room_id).maybeSingle() : { data: null },
  ]);
  const es = q.lang === "es";
  const daycare = fac?.name || (es ? "Su guardería" : "Your daycare");
  const first = String(q.parent_name || "").split(" ")[0] || (es ? "" : "there");
  const kids = (Array.isArray(q.children) ? q.children : []).map((c: any) => String(c?.name || "").split(" ")[0]).filter(Boolean);
  const who = kids.length ? kids.join(es ? " y " : " and ") : (es ? "su niño" : "your child");
  const by = q.offer_expires ? new Date(q.offer_expires + "T12:00:00").toLocaleDateString(es ? "es-US" : "en-US", { weekday: "long", month: "long", day: "numeric" }) : null;
  const replyTo = String(me.email || user.email || "").trim();
  const head = es ? `Hay un lugar disponible en ${daycare}` : `A spot is open at ${daycare}`;
  const call = fac?.phone ? (es ? ` o llámenos al ${esc(fac.phone)}` : ` or call us at ${esc(fac.phone)}`) : "";
  const body = es
    ? `<p style="margin:0 0 14px">Hola${first ? ` ${esc(first)}` : ""}:</p><p style="margin:0 0 14px">Buenas noticias: tenemos un lugar para <b>${esc(who)}</b>${room?.name ? ` en nuestro salón <b>${esc(room.name)}</b>` : ""}.</p><p style="margin:0 0 14px">${by ? `Por favor avísenos antes del <b>${esc(by)}</b> si lo quiere. Después podríamos ofrecerlo a la siguiente familia de nuestra lista.` : "Por favor avísenos pronto si lo quiere."} Solo responda a este correo${call}.</p>`
    : `<p style="margin:0 0 14px">Hi ${esc(first)},</p><p style="margin:0 0 14px">Good news: we have a spot for <b>${esc(who)}</b>${room?.name ? ` in our <b>${esc(room.name)}</b> room` : ""}.</p><p style="margin:0 0 14px">${by ? `Please let us know by <b>${esc(by)}</b> if you'd like it. After that we may offer it to the next family on our list.` : "Please let us know soon if you'd like it."} Just reply to this email${call}.</p>`;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#F4F7FB;font-family:Helvetica,Arial,sans-serif"><div style="max-width:540px;margin:32px auto;background:#fff;border-radius:14px;overflow:hidden"><div style="background:#5DBB8A;padding:20px 28px;color:#fff;font-size:20px;font-weight:700">${esc(head)}</div><div style="padding:24px 28px;color:#14243A;font-size:15px;line-height:1.6">${body}<p style="margin:0 0 14px">${esc(me.name || "")}${me.name ? "<br>" : ""}${esc(daycare)}</p><p style="font-size:12px;color:#6A7A90;margin:18px 0 0">${es ? `Enviado por littleloop de parte de ${esc(daycare)}.` : `Sent through littleloop for ${esc(daycare)}.`}</p></div></div></body></html>`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: `${daycare.replace(/[<>"\r\n]/g, "").slice(0, 60)} via littleloop <hello@littleloop.xyz>`, to: [q.email],
      ...(replyTo ? { reply_to: replyTo } : {}), subject: head.replace(/[\r\n]+/g, " "), html }),
  }).catch(() => null);
  if (!res?.ok) { console.error("daycare-notify spot_offer email", res?.status); return reply({ error: "The email didn't send. Try again or call the family." }, 502); }
  return reply({ sent: 1 });
}
