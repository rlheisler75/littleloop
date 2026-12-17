// Referral: ?ref=<code> is remembered so it survives browsing before signup.
export function rememberRef() {
  try {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref && /^[a-z0-9]{4,16}$/i.test(ref)) localStorage.setItem("ll_ref", ref.toLowerCase());
  } catch {}
}
export function getStoredRef() {
  try { return localStorage.getItem("ll_ref") || null; } catch { return null; }
}

export function getPortal() {
  return new URLSearchParams(window.location.search).get('portal') || 'sitter';
}

export function getInviteToken() {
  return new URLSearchParams(window.location.search).get('invite') || null;
}

export function getSitterParam() {
  return new URLSearchParams(window.location.search).get('sitter') || null;
}

export function getDaycareParam() {
  const s = new URLSearchParams(window.location.search).get("daycare");
  return s && /^[a-z0-9-]{3,40}$/i.test(s) ? s.toLowerCase() : null;
}

// Private chore link: ?chores=<uuid>
export function getUnsubParam() {
  const s = new URLSearchParams(window.location.search).get('unsub');
  return s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s.toLowerCase() : null;
}

export function getAppFeeParam() {
  const s = new URLSearchParams(window.location.search).get('appfee');
  return s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s.toLowerCase() : null;
}

export function getChoresParam() {
  const s = new URLSearchParams(window.location.search).get('chores');
  return s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s.toLowerCase() : null;
}

// Family home screen (TV): ?screen=<uuid>
export function getScreenParam() {
  const s = new URLSearchParams(window.location.search).get('screen');
  return s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s.toLowerCase() : null;
}

// Daycare lobby TV: ?lobby=<uuid>
export function getLobbyParam() {
  const s = new URLSearchParams(window.location.search).get('lobby');
  return s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s.toLowerCase() : null;
}

export function getBrowseParam() {
  return new URLSearchParams(window.location.search).get('browse') !== null;
}
