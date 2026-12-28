// Google Maps JavaScript API, loaded only when the trip has a key. Needs "Maps JavaScript API" and "Places API (New)" enabled on the key.
import { trip } from './store.js';

let loading = null;
export let failed = '';

export function key() { return (trip.gmapsKey || '').trim(); }
export function enabled() { return !!key() && !failed; }

window.gm_authFailure = () => {
  failed = 'Google rejected the key. Check that the Maps JavaScript API is enabled, billing is on, and the key allows this site.';
  window.dispatchEvent(new CustomEvent('pos:gmaps-failed'));
};

export function load() {
  if (window.google && window.google.maps && window.google.maps.importLibrary) return Promise.resolve(window.google.maps);
  if (loading) return loading;
  const k = key();
  if (!k) return Promise.reject(new Error('no key'));
  loading = new Promise((resolve, reject) => {
    const g = window.google || (window.google = {});
    const d = g.maps || (g.maps = {});
    const libs = new Set();
    let scriptPromise;
    const bootstrap = () => scriptPromise || (scriptPromise = new Promise((ok, bad) => {
      const s = document.createElement('script');
      const q = new URLSearchParams({ key: k, v: 'weekly', libraries: [...libs].join(','), callback: 'google.maps.__ib__', loading: 'async' });
      s.src = `https://maps.googleapis.com/maps/api/js?${q}`;
      d.__ib__ = ok;
      s.onerror = () => bad(new Error('Google Maps could not load'));
      document.head.append(s);
    }));
    d.importLibrary = (f, ...n) => libs.add(f) && bootstrap().then(() => d.importLibrary(f, ...n));
    Promise.all([d.importLibrary('maps'), d.importLibrary('places'), d.importLibrary('marker')]).then(() => resolve(window.google.maps)).catch((e) => { loading = null; reject(e); });
  });
  return loading;
}

export async function searchPlace(text, near) {
  await load();
  const { Place } = await window.google.maps.importLibrary('places');
  const req = { textQuery: text, fields: ['location', 'displayName', 'formattedAddress', 'googleMapsURI', 'rating'], maxResultCount: 1, language: 'en' };
  if (near && typeof near.lat === 'number') req.locationBias = { center: { lat: near.lat, lng: near.lng }, radius: 30000 };
  const { places } = await Place.searchByText(req);
  const p = places && places[0];
  if (!p || !p.location) return null;
  return {
    lat: p.location.lat(), lng: p.location.lng(),
    label: [p.displayName, p.formattedAddress].filter(Boolean).join(', '),
    name: p.displayName || '', address: p.formattedAddress || '', mapsUrl: p.googleMapsURI || '', rating: p.rating ?? null,
  };
}

// Details of a place whose icon was tapped on the Google map: name, address, rating, number of ratings and
// the reviews Google returns for it (up to five).
export async function placeDetails(id) {
  await load();
  const { Place } = await window.google.maps.importLibrary('places');
  const p = new Place({ id, requestedLanguage: 'en' });
  await p.fetchFields({ fields: ['displayName', 'formattedAddress', 'location', 'googleMapsURI', 'rating', 'userRatingCount', 'reviews'] });
  return {
    lat: p.location ? p.location.lat() : null, lng: p.location ? p.location.lng() : null,
    name: p.displayName || '', address: p.formattedAddress || '', mapsUrl: p.googleMapsURI || '', rating: p.rating ?? null, count: p.userRatingCount ?? null,
    reviews: (p.reviews || []).map((r) => ({ rating: r.rating ?? null, text: typeof r.text === 'string' ? r.text : (r.text && r.text.text) || '', author: (r.authorAttribution && r.authorAttribution.displayName) || '', when: r.relativePublishTimeDescription || '' })).filter((r) => r.text),
  };
}
