import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { invokeNotification, sendPushNotification } from '../../services/push';
import { fmt12 } from '../../services/format';
import { ETA_OPTIONS } from '../../lib/constants';
import { ScheduleSlotModal } from '../../components/modals/LeaveReviewModal';
import SectionLabel from '../../components/ui/SectionLabel';
import Spinner from '../../components/ui/Spinner';
import SitterAvatar from '../../components/ui/SitterAvatar';
import { useFolded } from '../../components/ui/Collapsible';
import { useMemberLocationShare } from '../../hooks/useMemberLocation';
import { useT, dayShort } from '../../lib/i18n';

// ─── Schedule manager (sitter side) ──────────────────────────────────────────

export function ScheduleManager({ sitterId, familyId, familyName }) {
  const t = useT();
  const [slots,    setSlots]    = useState([]);
  const [showAdd,  setShowAdd]  = useState(false);
  const [editSlot, setEditSlot] = useState(null);
  const [loading,  setLoading]  = useState(true);

  useEffect(() => { load(); }, [familyId]);

  async function load() {
    setLoading(true);
    const { data } = await supabase.from('schedules').select('*')
      .eq('family_id', familyId).eq('sitter_id', sitterId).eq('active', true)
      .order('day_of_week').order('start_time');
    setSlots(data || []);
    setLoading(false);
  }

  async function deleteSlot(id) {
    await supabase.from('schedules').delete().eq('id', id);
    load();
  }

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <SectionLabel>📅 {t('Recurring Schedule')}</SectionLabel>
        <button className="bp" style={{ padding: '4px 10px', fontSize: 11 }} onClick={() => { setEditSlot(null); setShowAdd(true); }}>{t('+ Add')}</button>
      </div>

      {loading
        ? <Spinner/>
        : slots.length === 0
          ? <div style={{ fontSize: 12, color: 'var(--text-faint)', fontStyle: 'italic', padding: '8px 0' }}>{t('No recurring schedule set yet.')}</div>
          : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {slots.map(s => (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', background: 'var(--card-bg)', borderRadius: 10, border: '1px solid var(--border)' }}>
                  <div style={{ width: 36, height: 36, borderRadius: 10, background: 'color-mix(in srgb,var(--accent) 12%,transparent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: 'var(--accent)', flexShrink: 0 }}>
                    {dayShort(s.day_of_week)}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>{fmt12(s.start_time)} – {fmt12(s.end_time)}</div>
                    {s.label && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{s.label}</div>}
                  </div>
                  <button onClick={() => { setEditSlot(s); setShowAdd(true); }} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, opacity: .5, padding: '0 4px' }}>✏️</button>
                  <button onClick={() => deleteSlot(s.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, opacity: .5, padding: '0 4px' }}>🗑️</button>
                </div>
              ))}
            </div>
          )
      }

      <ScheduleSlotModal open={showAdd} onClose={() => { setShowAdd(false); setEditSlot(null); }}
        sitterId={sitterId} familyId={familyId} slot={editSlot}
        onSaved={() => { setShowAdd(false); setEditSlot(null); load(); }}/>
    </div>
  );
}

// ─── Weekly schedule card (parent side) ──────────────────────────────────────

export function WeeklyScheduleCard({ familyId, sitters }) {
  const t = useT();
  const [slots,     setSlots]     = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [collapsed, toggleCollapsed] = useFolded('parent-week');

  useEffect(() => { load(); }, [familyId]);

  async function load() {
    setLoading(true);
    const { data } = await supabase.from('schedules').select('*')
      .eq('family_id', familyId).eq('active', true)
      .order('day_of_week').order('start_time');
    setSlots(data || []);
    setLoading(false);
  }

  if (loading || !slots.length) return null;

  const today = new Date();
  const week  = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    return { dow: d.getDay(), date: d, isToday: i === 0 };
  });

  const byDow = {};
  slots.forEach(s => { if (!byDow[s.day_of_week]) byDow[s.day_of_week] = []; byDow[s.day_of_week].push(s); });
  const upcoming = week.filter(d => byDow[d.dow]);
  if (!upcoming.length) return null;

  const todayCount = (byDow[today.getDay()] || []).length;

  return (
    <div className="card fade-up" style={{ padding: '16px 18px', marginBottom: 16 }}>
      <div
        onClick={toggleCollapsed}
        style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: collapsed ? 0 : 14, cursor: 'pointer', userSelect: 'none' }}
      >
        <span style={{ fontSize: 18 }}>📅</span>
        <span style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 17, fontWeight: 600, flex: 1 }}>{t('This Week')}</span>
        {collapsed && todayCount > 0 && (
          <span style={{ fontSize: 11, color: 'var(--accent)', background: 'color-mix(in srgb,var(--accent) 12%,transparent)', borderRadius: 10, padding: '2px 8px' }}>
            {t('{n} today', { n: todayCount })}
          </span>
        )}
        <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{collapsed ? '▸' : '▾'}</span>
      </div>

      {!collapsed && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {upcoming.map(({ dow, date, isToday }) =>
            (byDow[dow] || []).map(s => {
              const sitter  = (sitters || []).find(st => st.id === s.sitter_id);
              return (
                <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: isToday ? 'color-mix(in srgb,var(--accent) 10%,transparent)' : 'var(--input-bg)', border: isToday ? '1px solid color-mix(in srgb,var(--accent) 30%,transparent)' : '1px solid var(--border)' }}>
                  <div style={{ width: 40, textAlign: 'center', flexShrink: 0 }}>
                    <div style={{ fontSize: 10, color: 'var(--text-faint)', textTransform: 'uppercase', letterSpacing: .5 }}>{dayShort(dow)}</div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: isToday ? 'var(--accent)' : 'var(--text-dim)', lineHeight: 1.2 }}>{date.getDate()}</div>
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 500 }}>
                      {fmt12(s.start_time)} – {fmt12(s.end_time)}
                      {isToday && <span style={{ marginLeft: 6, fontSize: 10, background: 'color-mix(in srgb,var(--accent) 20%,transparent)', color: 'var(--accent)', borderRadius: 4, padding: '1px 6px' }}>{t('Today')}</span>}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{sitter?.name || t('Sitter')}{s.label && ` · ${s.label}`}</div>
                  </div>
                  <SitterAvatar url={sitter?.avatar_url} name={sitter?.name || t('Sitter')} size={28}/>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

// ─── On My Way button (family side) ──────────────────────────────────────────

export function OnMyWayButton({ familyId, memberId, memberName }) {
  const t = useT();
  const [expanded,      setExpanded]      = useState(false);
  const [sent,          setSent]          = useState(false);
  const [current,       setCurrent]       = useState(null);
  const [loading,       setLoading]       = useState(false);
  const [shareLocation, setShareLocation] = useState(true);

  const { isSharing, locationError, lastPing, startSharing, stopSharing } = useMemberLocationShare({
    etaId:      current?.id,
    familyId,
    memberId,
    memberName,
    active:     !!current,
  });

  useEffect(() => {
    async function loadETA() {
      const { data } = await supabase.from('eta_notifications').select('*')
        .eq('family_id', familyId).eq('member_id', memberId)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      setCurrent(data || null);
    }
    if (familyId && memberId) loadETA();
  }, [familyId, memberId]);

  // Start sharing as soon as we have an ETA and user opted in
  useEffect(() => {
    if (current && shareLocation && !isSharing) {
      startSharing();
    }
  }, [current?.id]);

  async function send(minutes) {
    setLoading(true);
    const expires  = new Date(Date.now() + Math.max(minutes * 2, 120) * 60 * 1000).toISOString();
    const eta_time = new Date(Date.now() + minutes * 60 * 1000).toISOString();
    const { data, error } = await supabase.from('eta_notifications').insert({
      family_id: familyId, member_id: memberId, member_name: memberName,
      eta_minutes: minutes, eta_time, expires_at: expires,
    }).select().single();
    setLoading(false);
    if (!error) {
      setCurrent(data);
      setSent(true);
      setExpanded(false);
      setTimeout(() => setSent(false), 3000);

      // Sharing is started by the useEffect below, which reacts to current?.id
      // changing — calling startSharing() here too would race ahead of that
      // state update and capture a stale/null etaId in its ping loop forever.

      const { data: fsRows } = await supabase.from('family_sitters').select('sitter_id').eq('family_id', familyId).eq('status', 'active');
      if (fsRows?.length) {
        const sitterIds = fsRows.map(r => r.sitter_id);
        sendPushNotification(sitterIds, `${memberName} is on the way!`, `ETA: ~${minutes} min`, '/?portal=sitter', 'eta');
        invokeNotification({ body: { type: 'eta', payload: { sitterIds, memberName, minutes, familyId } } });
      }
    }
  }

  async function cancel() {
    if (!current) return;
    // Stop sharing first — this deletes member_locations rows so sitter map clears
    if (isSharing) await stopSharing();
    await supabase.from('eta_notifications').delete().eq('id', current.id);
    setCurrent(null);
  }

  // ── Active ETA state ──
  if (current) {
    const etaTime  = new Date(current.eta_time);
    const minsLeft = Math.max(0, Math.round((etaTime - Date.now()) / 60000));
    return (
      <div style={{ marginTop: 12 }}>
        <div style={{ padding: '10px 14px', borderRadius: 12, background: 'rgba(58,158,122,.1)', border: '1px solid rgba(94,207,170,.3)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: isSharing ? 8 : 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 18 }}>🚗</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ok-text)' }}>{t('On the way!')}</div>
                <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{minsLeft > 0 ? t('~{n} min away', { n: minsLeft }) : t('Arriving soon')}</div>
              </div>
            </div>
            <button onClick={cancel} style={{ background: 'none', border: 'none', fontSize: 11, color: 'var(--text-faint)', cursor: 'pointer', textDecoration: 'underline' }}>{t('Cancel')}</button>
          </div>

          {isSharing && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: 8, borderTop: '1px solid rgba(94,207,170,.2)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--ok-text)', fontWeight: 600 }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#5ECFAA', display: 'inline-block' }}/>
                {t('Sharing live location with sitter')}
              </div>
              <button onClick={stopSharing} style={{ background: 'none', border: 'none', fontSize: 11, color: 'var(--text-faint)', cursor: 'pointer', textDecoration: 'underline' }}>{t('Stop')}</button>
            </div>
          )}

          {!isSharing && (
            <div style={{ paddingTop: 8, borderTop: '1px solid rgba(94,207,170,.2)' }}>
              <button onClick={startSharing} style={{ background: 'none', border: 'none', fontSize: 12, color: 'var(--ok-text)', cursor: 'pointer', fontWeight: 600 }}>
                📍 {t('Share my location with sitter')}
              </button>
            </div>
          )}

          {locationError && (
            <div style={{ marginTop: 6, fontSize: 11, color: '#F5A623' }}>⚠️ {locationError}</div>
          )}
        </div>
      </div>
    );
  }

  // ── Idle state ──
  return (
    <div style={{ marginTop: 12 }}>
      {!expanded
        ? <button onClick={() => setExpanded(true)} style={{ width: '100%', padding: '10px 14px', borderRadius: 12, border: '1px solid rgba(94,207,170,.3)', background: 'rgba(58,158,122,.08)', color: 'var(--ok-text)', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <span>🚗</span>{sent ? t('Sitter notified! ✓') : t('On My Way: notify sitter')}
          </button>
        : <div style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid rgba(94,207,170,.3)', background: 'rgba(58,158,122,.06)' }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ok-text)', marginBottom: 10 }}>{t('How far away are you?')}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
              {ETA_OPTIONS.map(o => (
                <button key={o.minutes} onClick={() => send(o.minutes)} disabled={loading}
                  style={{ padding: '7px 14px', borderRadius: 20, border: '1px solid rgba(94,207,170,.3)', background: 'rgba(58,158,122,.1)', color: 'var(--ok-text)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                  {loading ? <Spinner size={10}/> : t(o.label)}
                </button>
              ))}
            </div>

            {/* Location sharing toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: '1px solid rgba(94,207,170,.15)', marginBottom: 8 }}>
              <button
                onClick={() => setShareLocation(v => !v)}
                style={{
                  width: 36, height: 20, borderRadius: 10, border: 'none', cursor: 'pointer',
                  background: shareLocation ? '#5ECFAA' : 'var(--input-bg)',
                  position: 'relative', transition: 'background 0.2s', flexShrink: 0,
                }}
              >
                <span style={{
                  position: 'absolute', top: 2, left: shareLocation ? 18 : 2,
                  width: 16, height: 16, borderRadius: '50%', background: '#fff',
                  transition: 'left 0.2s', display: 'block',
                }}/>
              </button>
              <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>
                📍 {t('Share my live location with sitter')}
              </span>
            </div>

            <button onClick={() => setExpanded(false)} style={{ background: 'none', border: 'none', fontSize: 11, color: 'var(--text-faint)', cursor: 'pointer' }}>{t('Cancel')}</button>
          </div>
      }
    </div>
  );
}
