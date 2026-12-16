# Pockets of Somewhere

Single-trip travel planner. Static site, no build step, no backend. Data stays in the browser.

## Pages
- Today: the current day's plan with the next stop marked, hotel for the night, tickets for the day, weather (Open-Meteo, up to 16 days ahead, needs a located hotel or city), food and spots still to do in that city, trip notes. Date arrows to look at other days.
- Itinerary: days with roman numerals, stops in manual order (arrows to move, "Sort by time"), done circles, hours per stop, day notes, straight-line walking estimates between located stops and a total per day, "Walking times" fetches real foot routing (routing.openstreetmap.de), "Route" opens the day in Google Maps walking directions (max 9 waypoints). "Create every day" fills in the trip's date range; "Clear all" removes every day and stop after a confirmation (other data stays).
- Map: Google Maps when a key is set under Trip (light custom style, Places search box, Google place links and ratings on pins), otherwise Leaflet with OpenStreetMap tiles desaturated by CSS. CARTO's free tiles now require a key and are no longer used. Stays, food, spots and every day's numbered stops, each day in its own colour (twelve-colour cycle in `js/routes.js`, the same dot shows beside the day in the itinerary). Lines join a day's stops: dashed straight lines until the walking route has been fetched, then the street route. Below the map: in the Everything view a legend of days with stop counts and walking totals; for one day the list of legs with time and distance, and a Google Maps transit link for legs over 40 minutes on foot. "Walking times for every day" fetches routes for all days whose stops changed; this also runs automatically after a Claude import. Route geometry is cached in `localStorage` (`pos.routes.v1`, keyed by stop ids and coordinates) on this device; leg times are stored on the stops and travel with the trip. Tap the map to drop a pin as a spot, food place or stop on the selected day. Pins are draggable; dragging updates the stored coordinates and invalidates the leg times. "Optimise order" asks the OSRM trip service for the shortest walk through the day's located stops, first and last fixed, and reorders them.
- Food and Spots: grouped by city, must-try star, tried/visited circles, Maps/Instagram/TikTok links, "to itinerary" puts a place on a day. "Find more" rows link to Google Maps top-rated searches, TikTok, Instagram, Reddit, Atlas Obscura for each city.
- Tickets: trains, flights, buses, ferries grouped by date with the next departure marked.
- Moodboard: image links, uploaded photos (stored in IndexedDB on that device only) and pinned text.
- Checklist: four lists (Bookings, Before leaving, Packing, During the trip) with due dates, overdue marking and a countdown. One button adds a booking reminder for every ticket or stay that has no confirmation code yet (due three days before a ticket, a week before a stay); other buttons add packing and before-leaving basics. Open items show on Today: all of them before the trip, the due ones during it.
- Suggestions: needs the Claude key. Sends the whole plan (stops with coordinates, walking legs, stays, tickets, food, spots, open checklist, optional focus text) to Claude with the web search tool (up to 15 searches) and shows the answer as rows: itinerary suggestions (geography, order, timing, closures, bookings, pace, transport, warnings) with a source link and, where the model proposed one, an action that applies with one tap (move a stop to another day, reorder a day, add a checklist item); plus places worth adding per city with what to order or see, why, the nearest day and the source, each with an "Add to Food/Spots" button that also geocodes it. Rows can be ticked done or dismissed; the review is stored in the trip (`trip.advice`) and replaced by the next one. Stop titles in actions are matched case-insensitively, exact first then containing.
- Import: reads .xlsx/.csv or pasted cells. With a Claude API key (Trip page) the whole workbook is sent to Claude as text and comes back as a cleaned-up trip, shown for review before it replaces or extends the current one; places are then geocoded automatically. Without a key, each sheet gets a guessed type and column roles, both editable before importing. Types: itinerary with one row per day (wide), itinerary with one row per activity, hotels, tickets, food, spots, free text to notes, skip. Pictures embedded in the workbook can be added to the moodboard (captioned from the nearest label row). After importing, a button geocodes everything.
- Trip: name, dates, notes, stays, "Locate N places", share link, JSON backup and restore.

## Data
- Everything is in `localStorage` under `pos.trip.v1`; uploaded moodboard photos are in IndexedDB.
- No sync. To move the trip to the phone: Trip, "Copy link for another device", send it to yourself, open it there. The whole trip is compressed into the URL hash (lz-string). Repeat after big edits. Uploaded photos do not travel.
- Backup is a JSON download; restore replaces the trip.

## Offline
- A service worker caches the app shell (network first, cache fallback) and map tiles already viewed (cache first). Geocoding, routing and weather need a connection.
- Installable as a home-screen app via `manifest.webmanifest`.

## Import details
- Claude import (`js/ai.js`, `js/aiimport.js`): sheets are serialised one row per line (`r3: a | b | c`, hyperlinks in angle brackets, dates ISO, times HH:MM), capped at 350k characters; larger sheets are left out and reported. One streamed Messages API call, model `claude-opus-5-5`, effort high, JSON schema output (`output_config.format`), `fallbacks: "default"` with the `server-side-fallback-2026-07-01` beta. The browser calls api.anthropic.com directly with the `anthropic-dangerous-direct-browser-access` header; no server in between. The answer is validated (`tidy`) before merging: bad dates and times are dropped, unknown kinds and modes defaulted. Each stop gets a `place` (map-search name with city) that geocoding uses instead of the raw title; stops with an empty `place` are not geocoded. Replace keeps keys, moodboard and located cities. Rough cost per workbook: ten to fifty cents. Suggestions (`js/advice.js`) use the same client with `web_search_20260318`; paused turns (`pause_turn`) are resumed by sending the streamed content blocks back unchanged, with the container id when one was given. `localStorage` key `pos.ai.endpoint` overrides the endpoint for testing against a mock.
- Wide itinerary (one row per day): the date column is found by content; day-number and weekday columns are ignored; the address column by header or by content (long strings with commas and digits); the city column is the leftmost short, repeated text column; the hotel-name column by header or the text column just left of the address; text right of the address is day notes, numbers there are the price. Every other column is an activity, left to right. A number right after an activity is its duration in hours. Cell text "Train X to Y 10:36-1:53", "Flight X to Y 4pm", "X to IAH" becomes a ticket plus a transit stop; "Day trip to Toledo 9:15-9:49; 6:45-7:19" becomes two tickets. Consecutive rows with the same address become one stay (check-out is the day after the last row). Hyperlinks on hotel cells are kept. Times without am/pm between 1 and 6 are read as afternoon. Meals and markets on the plan also seed the Food page.
- Rows below the table that lack a date and hold fewer than two text cells are ignored (section labels, totals).
- Dates: ISO, `4/16/2026`, `16/4/2026` (day first when the first number is over 12), `April 16`, `Thu 16 Apr`, `Day 3` (needs the trip start date), Excel date cells. Times: `9:00`, `9am`, `2.30pm`, Excel time cells, or a leading time inside the activity cell.
- Blank date and city cells in an itinerary carry down from the row above. Several lines in one activity cell become several items.
- Transport mode is guessed from the row's words (airport codes, flight-number patterns, "shinkansen", "ferry"); defaults to train.

## Files
- `index.html`, `css/style.css`, `js/` (ES modules, no bundler), `vendor/` (Leaflet 1.9.4, SheetJS 0.20.3, lz-string 1.5.0), `sw.js`, `manifest.webmanifest`.
- Run locally with any static server, e.g. `python3 -m http.server`. The service worker only registers on https or localhost.

## Keys
- Google Maps key is stored in the trip (`trip.gmapsKey`), the Claude key in `trip.aiKey`; neither is in the repo; both travel with the share link so the phone gets them too.

## Google Maps
- Key Needs Maps JavaScript API and Places API (New) enabled, restricted to the site's referrer.
- With a key: map tiles and base map from Google (classic `google.maps.Marker`, JSON styles), place search and geocoding through `Place.searchByText` (fields: location, displayName, formattedAddress, googleMapsURI, rating), which stores the place's Google Maps link (`maps` on spots, `link` elsewhere) and rating. Walking routes and ordering still use OSRM, so no Directions API is needed. Auth failure (`gm_authFailure`) falls back to OpenStreetMap with a notice.
- No public API exists for saving places to a Google account's lists; every pin links to its exact Google Maps place where Save is one tap. The reverse works: Google Takeout exports (a list's CSV with Title, Note, URL, Tags, or Saved Places JSON) import as spots on the Import page, JSON with coordinates.

## Geocoding
- Google Places first when a key is set, then the order below.
- Order of attempts per place: exact text on Nominatim, simplified street address (unit, floor and postcode removed) on Nominatim, name plus city on Nominatim, then the same on Photon (photon.komoot.io), which tolerates typos ("Casa Batlo"). Results are cached in `localStorage`. Roughly one to two seconds per place.

## External services (all keyless)
- Tiles: tile.openstreetmap.org (or Google with a key). Geocoding: nominatim.openstreetmap.org (1 request/second limit) and photon.komoot.io. Foot routing and trip optimisation: routing.openstreetmap.de. Weather: api.open-meteo.com.
