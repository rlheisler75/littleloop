// Tell Bing (and the other IndexNow search engines) that the public pages changed, instead of
// waiting for them to crawl. Run after a deploy that changes public pages: `npm run indexnow`.
// The key file public/<KEY>.txt proves we own the site; keep it deployed.
const HOST = 'www.littleloop.xyz';
const KEY = '1d7772d1708f059eddd2681c588f1091';
const PATHS = ['/', '/daycares', '/compare', '/privacy', '/terms', '/llms.txt'];

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: PATHS.map(p => `https://${HOST}${p}`) }),
});
console.log(`IndexNow: ${res.status} ${res.statusText}${res.status === 200 || res.status === 202 ? ' (accepted)' : ''}`);
if (res.status >= 300) console.log(await res.text());
