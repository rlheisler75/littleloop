// littleloop.xyz/?unsub=<token>: unsubscribe from daycare outreach emails (no login).
// The `outreach` edge function does the work; the link in the email lands here because
// Supabase won't render HTML pages from a function.
import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';

export default function OutreachUnsubscribe({ token }) {
  const [state, setState] = useState('loading');   // loading | ask | done | invalid | error
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    supabase.functions.invoke('outreach', { body: { action: 'unsub_status', token } }).then(({ data, error }) => {
      if (error || !data) setState('invalid');
      else setState(data.status === 'unsubscribed' ? 'done' : 'ask');
    });
  }, [token]);

  async function unsubscribe() {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke('outreach', { body: { action: 'unsubscribe', token } });
    setBusy(false);
    setState(!error && data?.ok ? 'done' : 'error');
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '70px 16px' }}>
      <div className="card" style={{ maxWidth: 420, width: '100%', padding: 28, textAlign: 'center' }}>
        <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--accent, #E8604C)', marginBottom: 12 }}>littleloop</div>
        {state === 'loading' && <p style={{ color: 'var(--text-dim)' }}>One moment…</p>}
        {state === 'invalid' && <p>That unsubscribe link isn't valid. Reply to the email with "unsubscribe" and we'll take you off the list.</p>}
        {state === 'error' && <p>Something went wrong. Please try again, or reply to the email with "unsubscribe".</p>}
        {state === 'ask' && <>
          <p style={{ fontSize: 16, marginBottom: 16 }}>Stop getting emails from littleloop?</p>
          <button className="bp" onClick={unsubscribe} disabled={busy}>{busy ? 'One moment…' : 'Unsubscribe'}</button>
        </>}
        {state === 'done' && <>
          <p style={{ fontSize: 17, fontWeight: 700, marginBottom: 6 }}>You're unsubscribed.</p>
          <p style={{ color: 'var(--text-dim)' }}>littleloop won't email you again. Sorry for the bother!</p>
        </>}
      </div>
    </div>
  );
}
