import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../../lib/supabase';
import { Modal, Confirm } from '../../components/ui/Modal';
import Spinner from '../../components/ui/Spinner';
import { DOMAINS, domainOf, bandForDob, loadSkills, childName } from './learning';
import { localDate, fmtDate } from './enrollment';
import { errText } from './api';
import { plain, useT } from '../../lib/i18n';
import {
  KINDS, kindOf, loadStandards, stdLabel, bandMatches, PHOTO_ACCEPT, PHOTO_MAX,
  uploadPortfolioPhoto, copyPortfolioPhoto, removePortfolioPhotos, photoUrls, printPortfolio,
} from './standards';

// A searchable checklist (skills, standards). Used in portfolios and lesson plans.
export function PickList({ label, items, selected, onChange, max = 30, empty }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const sel = new Set(selected);
  const shown = items.filter(i => !q.trim() || i.label.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = id => onChange(sel.has(id) ? selected.filter(x => x !== id) : selected.length >= max ? selected : [...selected, id]);
  const chosen = items.filter(i => sel.has(i.id));
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <label className="fl" style={{ marginBottom: 4 }}>{label} <span style={{ fontWeight: 400 }}>({selected.length})</span></label>
        <button type="button" className="bg" style={{ padding: '3px 10px', fontSize: 11 }} onClick={() => setOpen(o => !o)}>{open ? t('Done') : t('Choose')}</button>
      </div>
      {chosen.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 4 }}>
          {chosen.map(i => (
            <button key={i.id} type="button" onClick={() => toggle(i.id)} title={t('Remove')}
              style={{ fontSize: 11, padding: '3px 8px', borderRadius: 14, border: '1px solid var(--border)', background: 'var(--input-bg)', color: 'var(--text)', cursor: 'pointer', textAlign: 'left' }}>
              {i.label} ✕
            </button>
          ))}
        </div>
      )}
      {open && (
        <div style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 8 }}>
          {items.length > 8 && <input className="fi" value={q} onChange={e => setQ(e.target.value)} placeholder={t('Search')} style={{ marginBottom: 6 }}/>}
          <div style={{ maxHeight: 220, overflowY: 'auto' }}>
            {!items.length && <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>{empty || t('Nothing to pick from yet.')}</div>}
            {shown.map(i => (
              <label key={i.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 12, padding: '4px 2px', cursor: 'pointer' }}>
                <input type="checkbox" checked={sel.has(i.id)} onChange={() => toggle(i.id)} style={{ marginTop: 2 }}/>
                <span>{i.label}{i.hint && <span style={{ color: 'var(--text-faint)' }}> · {i.hint}</span>}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Staff: each child's portfolio of photos, work samples and learning stories.
export default function Portfolios({ facility, facilityId, rooms, kids, myRoomId, manager, userId }) {
  const t = useT();
  const [roomId,  setRoomId]  = useState(() => (myRoomId && rooms.some(r => r.id === myRoomId)) ? myRoomId : 'all');
  const [childId, setChildId] = useState(null);
  const [entries, setEntries] = useState(null);
  const [urls,    setUrls]    = useState({});
  const [skills,  setSkills]  = useState([]);
  const [stds,    setStds]    = useState([]);
  const [counts,  setCounts]  = useState({});    // child id -> entries in the last 30 days
  const [editing, setEditing] = useState(null);  // entry or {} for new
  const [msg,     setMsg]     = useState(null);
  const [del,     setDel]     = useState(null);

  const shownKids = kids.filter(k => roomId === 'all' || k.classroom_id === roomId);
  const child = kids.find(k => k.id === childId) || null;
  useEffect(() => { if (!shownKids.some(k => k.id === childId)) setChildId(shownKids[0]?.id || null); }, [roomId, kids]);   // eslint-disable-line react-hooks/exhaustive-deps

  const loadCounts = useCallback(async () => {
    const { data: recent } = await supabase.from('portfolio_entries').select('child_id').eq('facility_id', facilityId)
      .gte('observed_on', localDate(new Date(Date.now() - 30 * 864e5)));
    const c = {}; for (const r of recent || []) c[r.child_id] = (c[r.child_id] || 0) + 1;
    setCounts(c);
  }, [facilityId]);
  useEffect(() => {
    Promise.all([loadSkills(facilityId), loadStandards(facilityId)]).then(([sk, st]) => { setSkills(sk); setStds(st); });
    loadCounts();
  }, [facilityId, loadCounts]);

  const load = useCallback(async () => {
    if (!childId) { setEntries([]); return; }
    const { data, error } = await supabase.from('portfolio_entries').select('*').eq('facility_id', facilityId).eq('child_id', childId)
      .order('observed_on', { ascending: false }).order('created_at', { ascending: false }).limit(200);
    if (error) console.error('load portfolio:', error);
    setEntries(data || []);
    setUrls(await photoUrls((data || []).flatMap(e => e.photo_paths || [])));
  }, [facilityId, childId]);
  useEffect(() => { setEntries(null); setMsg(null); load(); }, [load]);

  async function toggleShare(e) {
    setMsg(null);
    const { error } = await supabase.from('portfolio_entries').update({ shared: !e.shared }).eq('id', e.id);
    if (error) { setMsg({ err: errText(error) }); return; }
    setMsg({ ok: !e.shared ? t("Shared with {name}'s family.", { name: childName(child) }) : t('The family no longer sees this entry.') });
    load();
  }

  async function remove(e) {
    setDel(null);
    const { error } = await supabase.from('portfolio_entries').delete().eq('id', e.id);
    if (error) { setMsg({ err: errText(error) }); return; }
    removePortfolioPhotos(e.photo_paths);
    setMsg({ ok: t('Entry deleted.') }); load(); loadCounts();
  }

  const skillMap = useMemo(() => Object.fromEntries(skills.map(s => [s.id, s])), [skills]);
  const stdMap = useMemo(() => Object.fromEntries(stds.map(s => [s.id, s])), [stds]);
  const roomName = rooms.find(r => r.id === child?.classroom_id)?.name || '';

  if (!kids.length) return <div className="es"><div className="ic">📸</div><h3>{t('No children enrolled yet')}</h3><p>{t('Portfolios fill up as teachers save moments for each child.')}</p></div>;

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        {rooms.length > 1 && (
          <select className="fi" value={roomId} onChange={e => setRoomId(e.target.value)} aria-label={t('Classroom')} style={{ width: 'auto', minWidth: 140, marginBottom: 0, padding: '7px 10px' }}>
            <option value="all">{t('All rooms')}</option>
            {rooms.map(r => <option key={r.id} value={r.id}>{r.name}{r.id === myRoomId ? ' ' + t('(my room)') : ''}</option>)}
          </select>
        )}
        <button className="bp" style={{ marginLeft: 'auto', padding: '7px 14px' }} onClick={() => setEditing({})} disabled={!child}>+ {t('Add to portfolio')}</button>
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {shownKids.map(k => (
          <button key={k.id} type="button" onClick={() => setChildId(k.id)} aria-pressed={k.id === childId}
            style={{ padding: '6px 11px', borderRadius: 18, fontSize: 12, fontWeight: 700, cursor: 'pointer',
              border: `1px solid ${k.id === childId ? 'var(--accent)' : 'var(--border)'}`,
              background: k.id === childId ? 'var(--accent)' : 'var(--input-bg)', color: k.id === childId ? '#fff' : 'var(--text-dim)' }}>
            {k.avatar || '🧒'} {childName(k)}
            <span style={{ marginLeft: 5, fontWeight: 600, opacity: .8 }} title={t('Entries in the last 30 days')}>{counts[k.id] || 0}</span>
          </button>
        ))}
      </div>
      {shownKids.some(k => !counts[k.id]) && (
        <div style={{ fontSize: 12, color: 'var(--warn-text)', marginBottom: 10 }}>
          {t('No entries in the last 30 days for: {names}', { names: shownKids.filter(k => !counts[k.id]).map(childName).join(', ') })}
        </div>
      )}

      {msg && <div className={`al ${msg.err ? 'al-e' : 'al-s'}`}>{msg.err || msg.ok}</div>}

      {entries === null ? <div style={{ textAlign: 'center', padding: 40 }}><Spinner size={22}/></div>
      : !entries.length ? (
        <div className="es"><div className="ic">📸</div><h3>{t("{name}'s portfolio is empty", { name: childName(child) })}</h3>
          <p>{t("Save a photo of their block tower, a drawing, or a quick story about something they figured out. Tag the skills and standards it shows, and share it with the family when you're ready.")}</p>
          <button className="bp" onClick={() => setEditing({})}>{t('Add the first entry')}</button>
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
            <button className="bg" style={{ padding: '5px 12px', fontSize: 12 }}
              onClick={() => printPortfolio({ child, entries, urls, standards: stds, skills, facilityName: facility?.name, roomName })}>🖨 {t('Print portfolio')}</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
            {entries.map(e => {
              const mine = manager || e.created_by === userId;
              return (
                <div key={e.id} className="card" style={{ padding: 0, overflow: 'hidden' }}>
                  <EntryCard entry={e} urls={urls} skillMap={skillMap} stdMap={stdMap} t={t}/>
                  <div style={{ display: 'flex', gap: 6, padding: '0 12px 12px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 11, fontWeight: 800, padding: '3px 9px', borderRadius: 20,
                      background: e.shared ? 'rgba(58,158,122,.14)' : 'rgba(148,163,184,.18)', color: e.shared ? 'var(--ok-text)' : 'var(--text-dim)' }}>
                      {e.shared ? t('✓ Family sees it') : t('Staff only')}
                    </span>
                    {mine && <button className="bg" style={{ padding: '3px 9px', fontSize: 11 }} onClick={() => toggleShare(e)}>{e.shared ? t('Unshare') : t('Share with family')}</button>}
                    {mine && <button className="bg" style={{ padding: '3px 9px', fontSize: 11 }} onClick={() => setEditing(e)}>{t('Edit')}</button>}
                    {mine && <button className="bg" style={{ padding: '3px 9px', fontSize: 11 }} onClick={() => setDel(e)} aria-label={t('Delete')}>🗑</button>}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {editing && child && (
        <EntryModal entry={editing.id ? editing : null} child={child} facilityId={facilityId} kids={shownKids}
          skills={skills} stds={stds} urls={urls}
          onClose={() => setEditing(null)} onSaved={m => { setEditing(null); setMsg({ ok: m }); load(); loadCounts(); }}/>
      )}
      <Confirm open={!!del} danger title={t('Delete this entry?')} message={t(del?.shared ? '"{title}" and its photos will be removed, including for the family.' : '"{title}" and its photos will be removed.', { title: del?.title })}
        onConfirm={() => remove(del)} onCancel={() => setDel(null)}/>
    </div>
  );
}

// One entry, read-only (staff and parents)
export function EntryCard({ entry: e, urls, skillMap = {}, stdMap = {}, t = plain }) {
  const k = kindOf(e.kind);
  const photos = (e.photo_paths || []).filter(p => urls[p]);
  return (
    <div>
      {photos.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: photos.length > 1 ? '1fr 1fr' : '1fr', gap: 2 }}>
          {photos.slice(0, 4).map(p => (
            <a key={p} href={urls[p]} target="_blank" rel="noreferrer">
              <img src={urls[p]} alt="" style={{ width: '100%', height: photos.length > 1 ? 110 : 190, objectFit: 'cover', display: 'block' }}/>
            </a>
          ))}
        </div>
      )}
      <div style={{ padding: '10px 12px' }}>
        <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '.5px', textTransform: 'uppercase', color: 'var(--text-faint)' }}>
          {k.icon} {t(k.label)} · {fmtDate(e.observed_on)}
        </div>
        <div style={{ fontSize: 14, fontWeight: 800, margin: '2px 0 4px' }}>{e.title}</div>
        {e.story && <div style={{ fontSize: 12, color: 'var(--text-dim)', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>{e.story}</div>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
          {(e.domains || []).map(d => <Tag key={d}>{domainOf(d).icon} {t(domainOf(d).label)}</Tag>)}
          {(e.skill_ids || []).map(id => skillMap[id] && <Tag key={id}>🌱 {skillMap[id].name}</Tag>)}
          {(e.standard_ids || []).map(id => stdMap[id] && <Tag key={id} title={stdMap[id].area}>📐 {stdLabel(stdMap[id])}</Tag>)}
        </div>
        {e.created_by_name && <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>{t('From {name}', { name: e.created_by_name })}</div>}
      </div>
    </div>
  );
}

const Tag = ({ children, title }) => (
  <span title={title} style={{ fontSize: 10, padding: '2px 7px', borderRadius: 12, background: 'var(--input-bg)', border: '1px solid var(--border)', color: 'var(--text-dim)' }}>{children}</span>
);

function EntryModal({ entry, child, facilityId, kids, skills, stds, urls, onClose, onSaved }) {
  const t = useT();
  const band = bandForDob(child.dob) || 'preschool';
  const [f, setF] = useState(() => ({
    kind: entry?.kind || 'moment', title: entry?.title || '', story: entry?.story || '',
    observed_on: entry?.observed_on || localDate(), domains: entry?.domains || [], skill_ids: entry?.skill_ids || [],
    standard_ids: entry?.standard_ids || [], shared: entry?.shared || false,
  }));
  const [keep,  setKeep]  = useState(entry?.photo_paths || []);
  const [files, setFiles] = useState([]);
  const [also,  setAlso]  = useState([]);     // more children (new entries only)
  const [busy,  setBusy]  = useState(false);
  const [err,   setErr]   = useState(null);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  const skillItems = skills.filter(s => s.active && s.band === band).map(s => ({ id: s.id, label: s.name, hint: t(domainOf(s.domain).label) }));
  const stdItems = stds.filter(s => s.active && bandMatches(s.band, band)).map(s => ({ id: s.id, label: stdLabel(s), hint: s.area }));
  const previews = useMemo(() => files.map(fl => ({ fl, url: URL.createObjectURL(fl) })), [files]);
  useEffect(() => () => previews.forEach(p => URL.revokeObjectURL(p.url)), [previews]);

  function addFiles(list) {
    setErr(null);
    const room = 6 - keep.length - files.length;
    const ok = [...list].filter(fl => fl.size <= PHOTO_MAX && (fl.type.startsWith('image/') || /\.(heic|heif)$/i.test(fl.name)));
    if (ok.length < list.length) setErr(t('Some files were skipped: photos only, 10 MB each.'));
    setFiles(x => [...x, ...ok.slice(0, Math.max(0, room))]);
  }

  async function save() {
    if (!f.title.trim()) { setErr(t('Give it a short title.')); return; }
    setBusy(true); setErr(null);
    const uploaded = [];
    try {
      for (const fl of files) uploaded.push(await uploadPortfolioPhoto(facilityId, child.id, fl));
      const row = {
        kind: f.kind, title: f.title.trim().slice(0, 150), story: f.story.trim().slice(0, 3000) || null,
        observed_on: f.observed_on, domains: f.domains, skill_ids: f.skill_ids, standard_ids: f.standard_ids,
        shared: f.shared, photo_paths: [...keep, ...uploaded],
      };
      if (entry) {
        const { error } = await supabase.from('portfolio_entries').update(row).eq('id', entry.id);
        if (error) throw error;
        const gone = (entry.photo_paths || []).filter(p => !keep.includes(p));
        removePortfolioPhotos(gone);
        onSaved(t('Entry saved.'));
      } else {
        const { error } = await supabase.from('portfolio_entries').insert({ ...row, facility_id: facilityId, child_id: child.id, classroom_id: child.classroom_id || null });
        if (error) throw error;
        let n = 1;
        for (const kidId of also) {
          const kid = kids.find(k => k.id === kidId);
          const paths = [];
          for (const p of uploaded) paths.push(await copyPortfolioPhoto(p, facilityId, kidId));
          // Skills and standards are per child's age band, so only areas carry over
          const { error: e2 } = await supabase.from('portfolio_entries').insert({ ...row, skill_ids: [], standard_ids: [], photo_paths: paths,
            facility_id: facilityId, child_id: kidId, classroom_id: kid?.classroom_id || null });
          if (e2) throw e2;
          n++;
        }
        onSaved(n > 1 ? t('Saved to {n} portfolios.', { n }) : t('Saved to the portfolio.'));
      }
    } catch (e) {
      if (!entry) removePortfolioPhotos(uploaded);
      setBusy(false); setErr(errText(e));
    }
  }

  return (
    <Modal open onClose={busy ? undefined : onClose}>
      <div style={{ fontFamily: "'Fredoka',sans-serif", fontSize: 20, fontWeight: 600, marginBottom: 10 }}>
        {entry ? t('Edit entry') : t("Add to {name}'s portfolio", { name: childName(child) })}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {KINDS.map(k => (
          <button key={k.id} type="button" onClick={() => set('kind', k.id)} aria-pressed={f.kind === k.id}
            style={{ padding: '5px 10px', borderRadius: 16, fontSize: 12, fontWeight: 700, cursor: 'pointer',
              border: `1px solid ${f.kind === k.id ? 'var(--accent)' : 'var(--border)'}`, background: f.kind === k.id ? 'var(--accent)' : 'var(--input-bg)', color: f.kind === k.id ? '#fff' : 'var(--text-dim)' }}>
            {k.icon} {t(k.label)}
          </button>
        ))}
      </div>
      <label className="fl">{t('Title')}</label>
      <input className="fi" value={f.title} onChange={e => set('title', e.target.value)} maxLength={150} placeholder={t('e.g. Built a bridge for the cars')}/>
      <label className="fl">{t('The story')} <span style={{ fontWeight: 400 }}>{t('(what happened, and what it shows)')}</span></label>
      <textarea className="fi" rows={4} value={f.story} onChange={e => set('story', e.target.value)} maxLength={3000}
        placeholder={t('e.g. Mia tested three blocks before finding one long enough to reach both towers. She counted the cars as they crossed.')}/>
      <label className="fl">{t('Date')}</label>
      <input className="fi" type="date" value={f.observed_on} max={localDate()} onChange={e => set('observed_on', e.target.value)} style={{ width: 'auto' }}/>

      <label className="fl">{t('Photos')} <span style={{ fontWeight: 400 }}>{t('(up to 6)')}</span></label>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
        {keep.map(p => (
          <div key={p} style={{ position: 'relative' }}>
            {urls[p] ? <img src={urls[p]} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }}/> : <div style={{ width: 72, height: 72, borderRadius: 8, background: 'var(--input-bg)' }}/>}
            <button type="button" onClick={() => setKeep(k => k.filter(x => x !== p))} aria-label={t('Remove photo')} style={xBtn}>✕</button>
          </div>
        ))}
        {previews.map(({ fl, url }, i) => (
          <div key={url} style={{ position: 'relative' }}>
            <img src={url} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }}/>
            <button type="button" onClick={() => setFiles(x => x.filter((_, j) => j !== i))} aria-label={t('Remove photo')} style={xBtn}>✕</button>
          </div>
        ))}
        {keep.length + files.length < 6 && (
          <label style={{ width: 72, height: 72, borderRadius: 8, border: '2px dashed var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', fontSize: 22, color: 'var(--text-faint)' }}>
            +<input type="file" accept={PHOTO_ACCEPT} multiple capture="environment" style={{ display: 'none' }} onChange={e => { addFiles(e.target.files); e.target.value = ''; }}/>
          </label>
        )}
      </div>

      <label className="fl">{t('Learning areas')}</label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
        {DOMAINS.map(d => {
          const on = f.domains.includes(d.id);
          return (
            <button key={d.id} type="button" onClick={() => set('domains', on ? f.domains.filter(x => x !== d.id) : [...f.domains, d.id])} aria-pressed={on}
              style={{ fontSize: 11, padding: '4px 9px', borderRadius: 14, cursor: 'pointer', border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`,
                background: on ? 'var(--accent)' : 'var(--input-bg)', color: on ? '#fff' : 'var(--text-dim)' }}>
              {d.icon} {t(d.label)}
            </button>
          );
        })}
      </div>
      <PickList label={t('Skills it shows')} items={skillItems} selected={f.skill_ids} onChange={v => set('skill_ids', v)}
        empty={t('Your skills checklist for this age is empty (Learning → Skills).')}/>
      <PickList label={t('Standards')} items={stdItems} selected={f.standard_ids} onChange={v => set('standard_ids', v)}
        empty={t('No standards yet. Your director can add them under Learning → Standards.')}/>

      {!entry && kids.length > 1 && (
        <PickList label={t('Also add for (group moment)')} items={kids.filter(k => k.id !== child.id).map(k => ({ id: k.id, label: childName(k) }))}
          selected={also} onChange={setAlso} max={40}/>
      )}

      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, margin: '4px 0 12px', cursor: 'pointer' }}>
        <input type="checkbox" checked={f.shared} onChange={e => set('shared', e.target.checked)}/>
        {also.length ? t("Share with the family (each child's own family)") : t('Share with the family')}
      </label>
      {err && <div className="al al-e">{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="bp" style={{ flex: 1 }} onClick={save} disabled={busy}>{busy ? <Spinner/> : t('Save')}</button>
        <button className="bg" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
      </div>
    </Modal>
  );
}

const xBtn = { position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: 11, border: 'none', background: '#334155', color: '#fff', fontSize: 11, cursor: 'pointer' };
