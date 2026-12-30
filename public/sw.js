importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

const CACHE_VERSION = 'littleloop-v7';

firebase.initializeApp({
  apiKey: "AIzaSyBfGko5kB7BeSy4kFzaAdfWQiG_Nk62SqU",
  authDomain: "littleloop-aa558.firebaseapp.com",
  projectId: "littleloop-aa558",
  storageBucket: "littleloop-aa558.firebasestorage.app",
  messagingSenderId: "1025731561016",
  appId: "1:1025731561016:web:4d44b61dced529072f08cd",
});

// Firebase shows each push itself when littleloop isn't on screen. Don't add an
// onBackgroundMessage handler that also calls showNotification: that shows it twice.
firebase.messaging();

// ── Install ────────────────────────────────────────────────────────────────────
self.addEventListener('install', (e) => {
  console.log('[SW v7] Installing...');
  e.waitUntil(
    caches.open(CACHE_VERSION)
      .then(cache => cache.addAll(['/icons/icon-192x192.png?v=2', '/icons/icon-96x96.png?v=2']).catch(()=>{}))
      .then(() => self.skipWaiting())
  );
});

// ── Activate ───────────────────────────────────────────────────────────────────
self.addEventListener('activate', (e) => {
  console.log('[SW v7] Activating...');
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// ── Push while littleloop is on screen ─────────────────────────────────────────
// Firebase shows nothing in that case, so show it here. Exactly one of the two shows each push.
self.addEventListener('push', (e) => {
  let p = {};
  try { p = e.data?.json() || {}; } catch { /* not JSON: show the default text */ }
  e.waitUntil((async () => {
    const list = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (p.notification && !list.some(c => c.visibilityState === 'visible')) return;
    const n = p.notification || p;
    await self.registration.showNotification(n.title || 'littleloop', {
      body: n.body || 'You have a new update.',
      icon: '/icons/icon-192x192.png?v=2',
      badge: '/icons/icon-96x96.png?v=2',
      tag: n.tag || 'littleloop',
      data: { url: p.fcmOptions?.link || '/' },
      vibrate: [200, 100, 200],
      renotify: true,
    });
  })());
});

// ── Notification click ─────────────────────────────────────────────────────────
self.addEventListener('notificationclick', (e) => {
  console.log('[SW v7] Notification clicked');
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (c.url.includes('littleloop') && 'focus' in c) return c.focus();
      }
      return clients.openWindow(url);
    })
  );
});