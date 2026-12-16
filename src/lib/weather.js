// Weather for the family home screen. ZIP -> coordinates from api.zippopotam.us, then the National
// Weather Service (api.weather.gov): free, no key, CORS open, US ZIP codes only. The screen's browser
// calls them directly; only the ZIP's coordinates leave Littleloop. Cached 15 minutes; a failed call
// keeps showing the last forecast. (Same approach as ElderLoop's signage weather.)
const FRESH_MS = 15 * 60 * 1000;

// TV edge margin choices for the home and lobby screens (% border on every side; TVs that overscan).
export const EDGE_MARGINS = [[0, 'Off'], [2, 'Small'], [4, 'Medium'], [6, 'Large']];
const cache = new Map();   // zip -> { at, data }

// The weather service sends °F; a screen set to °C shows them converted. deg(72, 'C') -> 22
export const deg = (f, unit) => f == null ? null : unit === 'C' ? Math.round((f - 32) * 5 / 9) : f;

async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: 'application/geo+json, application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

// ZIP -> { lat, lon, place }. Kept in localStorage: a ZIP's location doesn't change.
export async function lookupZip(zip) {
  const key = `ll_zip_${zip}`;
  try { const saved = JSON.parse(localStorage.getItem(key) || 'null'); if (saved?.lat) return saved; } catch { /* ignore */ }
  const d = await getJson(`https://api.zippopotam.us/us/${zip}`);
  const p = d.places?.[0];
  if (!p) throw new Error('ZIP not found');
  const out = { lat: Number(p.latitude).toFixed(4), lon: Number(p.longitude).toFixed(4), place: `${p['place name']}, ${p['state abbreviation']}` };
  try { localStorage.setItem(key, JSON.stringify(out)); } catch { /* ignore */ }
  return out;
}

// -> { place, now: {temp, text, icon}, periods: [{name, isDaytime, temp, text, icon, rain}], alerts: [{event, headline, severity}] }
export async function fetchWeather(zip) {
  const hit = cache.get(zip);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.data;
  try {
    const { lat, lon, place } = await lookupZip(zip);
    const point = await getJson(`https://api.weather.gov/points/${lat},${lon}`);
    const [fc, hourly, alerts] = await Promise.all([
      getJson(point.properties.forecast),
      getJson(point.properties.forecastHourly).catch(() => null),
      getJson(`https://api.weather.gov/alerts/active?point=${lat},${lon}`).catch(() => null),
    ]);
    const icon = u => (u || '').replace(/size=\w+/, 'size=large');
    const h = hourly?.properties?.periods?.[0];
    const data = {
      place,
      now: h ? { temp: h.temperature, text: h.shortForecast, icon: icon(h.icon) } : null,
      periods: (fc.properties?.periods || []).slice(0, 11).map(p => ({
        name: p.name, isDaytime: p.isDaytime, temp: p.temperature, text: p.shortForecast,
        icon: icon(p.icon), rain: p.probabilityOfPrecipitation?.value ?? null,
      })),
      alerts: (alerts?.features || []).map(f => ({
        event: f.properties.event, headline: f.properties.headline, severity: f.properties.severity,
      })).slice(0, 3),
    };
    cache.set(zip, { at: Date.now(), data });
    return data;
  } catch (e) {
    console.warn('[home screen weather]', e.message);
    return hit?.data || null;
  }
}

// Today/tonight first, then the next days as high / low pairs.
export function dailyOutlook(periods, days = 5) {
  const out = [];
  for (let i = 0; i < periods.length && out.length < days; i++) {
    const p = periods[i];
    if (p.isDaytime) {
      const night = periods[i + 1] && !periods[i + 1].isDaytime ? periods[i + 1] : null;
      out.push({ name: out.length === 0 ? 'Today' : p.name.replace(/ Night$/, '').slice(0, 3), high: p.temp, low: night?.temp ?? null, text: p.text, icon: p.icon, rain: p.rain });
      if (night) i++;
    } else if (out.length === 0) {
      out.push({ name: 'Tonight', high: null, low: p.temp, text: p.text, icon: p.icon, rain: p.rain });
    }
  }
  return out;
}
