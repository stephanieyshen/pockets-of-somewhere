# Pockets of Somewhere

Single-trip travel planner. Static site, no build step, no backend. Data stays in the browser.

## Pages
- Today: the current day's plan with the next stop marked, hotel for the night, tickets for the day, weather (Open-Meteo, up to 16 days ahead, needs a located hotel or city), food and spots still to do in that city, trip notes. Date arrows to look at other days.
- Itinerary: days with roman numerals, timed items with done circles, straight-line walking estimates between located stops, "Walking times" fetches real foot routing (routing.openstreetmap.de), "Route" opens the day in Google Maps walking directions (max 9 waypoints). "Create every day" fills in the trip's date range.
- Map: Leaflet with CARTO Positron tiles. Stays, food, spots and a chosen day's numbered stops. "Draw walking route" draws the day's foot path and saves the leg times back to the itinerary.
- Food and Spots: grouped by city, must-try star, tried/visited circles, Maps/Instagram/TikTok links, "to itinerary" puts a place on a day. "Find more" rows link to Google Maps top-rated searches, TikTok, Instagram, Reddit, Atlas Obscura for each city.
- Tickets: trains, flights, buses, ferries grouped by date with the next departure marked.
- Moodboard: image links, uploaded photos (stored in IndexedDB on that device only) and pinned text.
- Import: reads .xlsx/.csv or pasted cells. Each sheet gets a guessed type (hotels, tickets, itinerary, food, spots) and column mapping, both editable before importing.
- Trip: name, dates, notes, stays, "Locate N places" (Nominatim geocoding, about one lookup per second), share link, JSON backup and restore.

## Data
- Everything is in `localStorage` under `pos.trip.v1`; uploaded moodboard photos are in IndexedDB.
- No sync. To move the trip to the phone: Trip, "Copy link for another device", send it to yourself, open it there. The whole trip is compressed into the URL hash (lz-string). Repeat after big edits. Uploaded photos do not travel.
- Backup is a JSON download; restore replaces the trip.

## Offline
- A service worker caches the app shell (network first, cache fallback) and map tiles already viewed (cache first). Geocoding, routing and weather need a connection.
- Installable as a home-screen app via `manifest.webmanifest`.

## Import limits
- Long format only: one row per thing. Wide itineraries (one column per day) are not understood.
- Dates: ISO, `4/16/2026`, `16/4/2026` (day first when the first number is over 12), `April 16`, `Thu 16 Apr`, `Day 3` (needs the trip start date), Excel date cells. Times: `9:00`, `9am`, `2.30pm`, Excel time cells, or a leading time inside the activity cell.
- Blank date and city cells in an itinerary carry down from the row above. Several lines in one activity cell become several items.
- Transport mode is guessed from the row's words (airport codes, flight-number patterns, "shinkansen", "ferry"); defaults to train.

## Files
- `index.html`, `css/style.css`, `js/` (ES modules, no bundler), `vendor/` (Leaflet 1.9.4, SheetJS 0.20.3, lz-string 1.5.0), `sw.js`, `manifest.webmanifest`.
- Run locally with any static server, e.g. `python3 -m http.server`. The service worker only registers on https or localhost.

## External services (all keyless)
- Tiles: basemaps.cartocdn.com. Geocoding: nominatim.openstreetmap.org (1 request/second limit). Foot routing: routing.openstreetmap.de. Weather: api.open-meteo.com.
