/** A place on the map. */
export interface LatLng {
  lat: number;
  lng: number;
}

const N = '(-?\\d{1,3}(?:\\.\\d+)?)';
const PATTERNS = [
  new RegExp(`!3d${N}!4d${N}`), // the pin of a place page
  new RegExp(`[?&](?:q|query|ll|destination|daddr|center)=(?:loc:)?${N},\\s*${N}`),
  new RegExp(`@${N},${N}`), // where the map is centred
  new RegExp(`^${N}\\s*,\\s*${N}$`) // "30.0444, 31.2357" copied from the map
];

/**
 * The place a Google Maps link (or a pasted "lat, lng") points to, when it is written in the link itself: the same
 * reading as Trips Partners' map_link.dart (6 Dec 2026, the owner: paste the link from Google Maps instead of typing the
 * latitude and longitude). Short links (maps.app.goo.gl) carry no place until opened, and a browser can't follow them
 * (Google sends no CORS headers), so the form asks for the full link instead: see isShortMapLink.
 */
export function latLngInMapLink(text: string | null | undefined): LatLng | null {
  let t = (text ?? '').trim().replace(/%2C/gi, ',');
  if (!t) return null;
  try {
    t = decodeURIComponent(t);
  } catch {
    // a stray % (or Arabic typed by hand): read it as it is
  }
  for (const p of PATTERNS) {
    const m = p.exec(t);
    if (!m) continue;
    const lat = parseFloat(m[1]);
    const lng = parseFloat(m[2]);
    if (isNaN(lat) || isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) continue;
    return { lat, lng };
  }
  return null;
}

/** A short share link (maps.app.goo.gl, goo.gl/maps): it only shows the place once followed. */
export function isShortMapLink(text: string | null | undefined): boolean {
  let host = '';
  try {
    host = new URL((text ?? '').trim()).host.toLowerCase();
  } catch {
    return false;
  }
  return host === 'maps.app.goo.gl' || host === 'goo.gl' || host === 'g.co';
}

/** The link of a place already saved, so the form shows it as a link too. */
export function mapLinkOf(lat: number, lng: number): string {
  return `https://maps.google.com/?q=${lat},${lng}`;
}
