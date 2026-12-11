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

// a quiet, light base map in keeping with the rest of the site
export const LIGHT_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#f3f1ec' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#6f6b63' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#fbfaf7' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'administrative', elementType: 'geometry.stroke', stylers: [{ color: '#d8d3c8' }] },
  { featureType: 'landscape.natural', elementType: 'geometry', stylers: [{ color: '#eeebe3' }] },
  { featureType: 'poi', elementType: 'geometry', stylers: [{ color: '#e8e4da' }] },
  { featureType: 'poi', elementType: 'labels.text', stylers: [{ visibility: 'off' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#e1e6d6' }] },
  { featureType: 'poi.park', elementType: 'labels.text', stylers: [{ visibility: 'on' }, { color: '#7d8a6a' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#e3dfd6' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#f6f2e8' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#ddd6c6' }] },
  { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#8a857c' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#e6e2d9' }] },
  { featureType: 'transit.station', elementType: 'labels.text.fill', stylers: [{ color: '#6f6b63' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#d9e1e6' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#8aa0ad' }] },
];
