import { supabase } from '../../lib/supabase';
import { dateLocale } from '../../lib/i18n';

// Daycare ↔ family messages, announcements and daily-report replies (20261212_daycare_messaging.sql).
// Reads go straight to the tables (row security limits them); every write is a database function.

export const REACTIONS = ['❤️', '😊', '👍', '🙏', '😂'];

export async function loadThreads(facilityId) {
  const { data } = await supabase.from('daycare_threads')
    .select('id, facility_id, family_id, last_message_at, last_from, last_preview')
    .eq('facility_id', facilityId).order('last_message_at', { ascending: false, nullsFirst: false });
  return data || [];
}

export async function loadThreadMessages(threadId) {
  const [{ data: msgs }, { data: seen }] = await Promise.all([
    supabase.from('daycare_thread_messages').select('id, sender_id, sender_name, from_side, body, created_at')
      .eq('thread_id', threadId).order('created_at').limit(500),
    supabase.from('daycare_thread_seen').select('user_id, side, last_seen_at').eq('thread_id', threadId),
  ]);
  return { msgs: msgs || [], seen: seen || [] };
}

// For each thread, my last-seen time (to count unread)
export async function loadMySeen(threadIds, userId) {
  if (!threadIds.length) return {};
  const { data } = await supabase.from('daycare_thread_seen').select('thread_id, last_seen_at')
    .in('thread_id', threadIds).eq('user_id', userId);
  return Object.fromEntries((data || []).map(r => [r.thread_id, r.last_seen_at]));
}

export const sendMessage = (facilityId, familyId, body) =>
  supabase.rpc('daycare_send_message', { p_facility: facilityId, p_family: familyId, p_body: body });

export const markThreadSeen = threadId => supabase.rpc('daycare_mark_thread_seen', { p_thread: threadId });

export async function loadAnnouncements(facilityId, limit = 50) {
  const { data } = await supabase.from('daycare_announcements')
    .select('id, classroom_ids, title, body, important, created_by, created_by_name, created_at')
    .eq('facility_id', facilityId).order('created_at', { ascending: false }).limit(limit);
  return data || [];
}

export async function loadAnnouncementStats(facilityId) {
  const { data } = await supabase.rpc('daycare_announcement_stats', { p_facility: facilityId });
  return Object.fromEntries((data || []).map(r => [r.announcement_id, r]));
}

export async function loadMyAnnouncementReads(ids, userId) {
  if (!ids.length) return new Set();
  const { data } = await supabase.from('daycare_announcement_reads').select('announcement_id').in('announcement_id', ids).eq('user_id', userId);
  return new Set((data || []).map(r => r.announcement_id));
}

export const postAnnouncement = (facilityId, { title, body, rooms, important }) =>
  supabase.rpc('daycare_post_announcement', { p_facility: facilityId, p_title: title, p_body: body, p_rooms: rooms?.length ? rooms : null, p_important: !!important });

export const deleteAnnouncement = id => supabase.rpc('daycare_delete_announcement', { p_id: id });
export const markAnnouncementRead = id => supabase.rpc('daycare_mark_announcement_read', { p_id: id });

export async function loadReportReads(reportIds) {
  if (!reportIds.length) return {};
  const { data } = await supabase.from('daily_report_reads').select('*').in('report_id', reportIds).order('read_at');
  const out = {};
  for (const r of data || []) (out[r.report_id] ||= []).push(r);
  return out;
}

// reaction / comment: undefined = leave as is, '' = clear
export const respondToReport = (reportId, { reaction, comment } = {}) =>
  supabase.rpc('daily_report_respond', { p_report: reportId, p_reaction: reaction ?? null, p_comment: comment ?? null });

// In-app + phone alert to the other side. Never blocks the action.
export async function notifyMessage(body) {
  const { error } = await supabase.functions.invoke('daycare-notify', { body });
  if (error) console.warn('daycare-notify', error);
}

export function shortTime(iso) {
  const d = new Date(iso), now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? d.toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' }) + (now - d < 6 * 864e5 ? ' ' + d.toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' }) : '');
}
