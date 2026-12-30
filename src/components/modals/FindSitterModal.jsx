import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { sendPushNotification } from '../../services/push';
import { Modal } from '../ui/Modal';
import Spinner from '../ui/Spinner';
import SitterAvatar from '../ui/SitterAvatar';
import { useT, t } from '../../lib/i18n';

export default function FindSitterModal({ open, onClose, familyId, familyName, onRequested }) {
  useT();
  const [query,     setQuery]     = useState('');
  const [results,   setResults]   = useState([]);
  const [searching, setSearching] = useState(false);
  const [sent,      setSent]      = useState({});
  const [alert,     setAlert]     = useState(null);

  useEffect(() => {
    if (!open) { setQuery(''); setResults([]); setSent({}); setAlert(null); }
  }, [open]);

  async function search(e) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setAlert(null);
    const { data: { session } } = await supabase.auth.getSession();
    const { data } = await supabase.from('public_sitter_profiles')
      .select('id,name,username,bio,avatar_url,hourly_rate_min,hourly_rate_max')
      .eq('public_profile', true)
      .neq('id', session.user.id)   // a parent who is also a sitter can't connect with themselves
      .or(`username.ilike.%${query.trim()}%,name.ilike.%${query.trim()}%`)
      .limit(8);
    setResults(data || []);
    if (!data?.length) setAlert({ t: 'i', m: t('No sitters found. Try a different name or username.') });
    setSearching(false);
  }

  async function sendRequest(sitter) {
    const { data: existing } = await supabase.from('family_sitters')
      .select('id,status').eq('family_id', familyId).eq('sitter_id', sitter.id).maybeSingle();

    if (existing && existing.status !== 'inactive' && existing.status !== 'pending') {
      setSent(s => ({ ...s, [sitter.id]: existing.status === 'active' ? 'connected' : 'requested' }));
      return;
    }

    const { data: result, error } = await supabase.rpc('request_sitter_connection', { p_family_id: familyId, p_sitter_id: sitter.id });
    if (error) { setAlert({ t: 'e', m: error.message }); return; }
    if (result === 'active') { setSent(s => ({ ...s, [sitter.id]: 'connected' })); onRequested?.(); return; }

    setSent(s => ({ ...s, [sitter.id]: 'requested' }));
    sendPushNotification(
      [sitter.id],
      `New connection request from ${familyName}`,
      'Tap to view and accept.',
      '/?portal=sitter',
      'new_request'
    );
    onRequested?.();
  }

  return (
    <Modal open={open} onClose={onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 22, fontWeight: 600, marginBottom: 6 }}>{t('Find a Sitter')}</div>
      <p style={{ fontSize: 12, color: 'var(--text-faint)', marginBottom: 16, lineHeight: 1.6 }}>{t('Search by name or username to send a connection request.')}</p>
      {alert && <div className={`al al-${alert.t}`} style={{ marginBottom: 12 }}>{alert.m}</div>}

      <form onSubmit={search} style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <input className="fi" value={query} onChange={e => setQuery(e.target.value)} placeholder={t('Name or @username')} style={{ marginBottom: 0, flex: 1 }}/>
        <button type="submit" className="bp" style={{ flexShrink: 0 }} disabled={searching}>
          {searching ? <Spinner size={14}/> : t('Search')}
        </button>
      </form>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {results.map(s => {
          const status = sent[s.id];
          return (
            <div key={s.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', background: 'var(--card-bg)', borderRadius: 12, border: '1px solid var(--border)' }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', overflow: 'hidden', background: 'var(--input-bg)', border: '1px solid var(--border)', flexShrink: 0 }}>
                <SitterAvatar url={s.avatar_url} name={s.name} size={40} radius="0"/>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{s.name}</div>
                {s.username && <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>@{s.username}</div>}
                {(s.hourly_rate_min || s.hourly_rate_max) && (
                  <div style={{ fontSize: 11, color: 'var(--text-faint)' }}>{t('${min}–${max}/hr', { min: s.hourly_rate_min || '?', max: s.hourly_rate_max || '?' })}</div>
                )}
              </div>
              {status === 'connected'
                ? <span className="sb sb-a" style={{ fontSize: 10 }}>{t('Connected')}</span>
                : status === 'requested'
                  ? <span className="sb sb-p" style={{ fontSize: 10 }}>{t('Requested')}</span>
                  : <button className="bp" style={{ fontSize: 11, padding: '5px 12px', flexShrink: 0 }} onClick={() => sendRequest(s)}>{t('+ Connect')}</button>
              }
            </div>
          );
        })}
      </div>

      <button className="bg" style={{ width: '100%', marginTop: 16 }} onClick={onClose}>{t('Close')}</button>
    </Modal>
  );
}
