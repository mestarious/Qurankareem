// Reverse-geocode coordinates to a human place name (e.g. "Benghazi, Libya").
// Uses BigDataCloud's key-free client endpoint and caches the result in
// localStorage keyed by rounded coordinates, so it resolves once then stays
// available offline.

function cacheKey(lat: number, lng: number): string {
  return `geo:${lat.toFixed(2)},${lng.toFixed(2)}`;
}

/** Returns a cached place name synchronously, or null if not resolved yet. */
export function cachedPlaceName(lat: number, lng: number): string | null {
  try { return localStorage.getItem(cacheKey(lat, lng)); } catch { return null; }
}

/** Resolve a place name over the network and cache it. Best-effort. */
export async function reverseGeocode(lat: number, lng: number): Promise<string | null> {
  const key = cacheKey(lat, lng);
  try {
    const cached = localStorage.getItem(key);
    if (cached) return cached;
  } catch { /* ignore */ }
  try {
    const r = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
    );
    if (!r.ok) return null;
    const j: any = await r.json();
    const place = j.city || j.locality || j.principalSubdivision || '';
    const country = j.countryName || '';
    const name = [place, country].filter(Boolean).join(', ');
    if (!name) return null;
    try { localStorage.setItem(key, name); } catch { /* ignore */ }
    return name;
  } catch {
    return null;
  }
}
