# StreetAlpha

Compares NYC storefronts on pedestrian traffic against what the space costs, so a
small business can see which location gives the most relevant foot traffic per dollar
of rent. Search or click anywhere on the map to get the nearest measured point, its
history, and the storefronts around it. Pilot area: the avenues between 50th and 51st
Street in Midtown Manhattan, where NYC DOT counts pedestrians at eleven points.

## Run it

    npm install
    npm run dev

Then open http://localhost:5173. All data is bundled, so the demo works offline apart
from the base map tiles. Click "Run the demo" for a worked example.

`npm test` runs the calculation tests. `npm run build:data` refetches the public
datasets into `src/data`.

## Two ways to rank

Weekly opportunity counts pedestrians during the counted windows in a typical week
(5 x weekday morning + 5 x weekday evening + 1 x Saturday). Business-hour fit turns each
window into people per hour and weights those rates by the share of the day a business
trades in, so it is a rate rather than a headcount. Both are divided by monthly rent in
thousands, and both show their arithmetic in the storefront panel.

## Built with

React, TypeScript, Vite, MapLibre GL. Data from NYC Open Data and the MTA via their
Socrata APIs.

## Data limitations

- Sidewalk pedestrian counts are real: NYC DOT Bi-Annual Pedestrian Counts, retrieved
  Jul 31 2026. They cover only three windows: weekdays 7-9 am, weekdays 4-7 pm, and
  Saturday 12-2 pm, twice a year. Every other hour is uncounted and the app shows it so.
- The hour-by-hour charts are MTA Subway Hourly Ridership, station entries at the seven
  stations serving the corridor since January 2025. That is people entering a station,
  not people walking past a storefront. It is shown separately and never mixed into the
  footfall figures.
- No daily or hourly sidewalk count exists for any NYC street. NYC DOT's automated
  pedestrian counters sit on park paths, average a few hundred people a day, and publish
  unvalidated data with months that read a hundred times their own median, so they are
  not used.
- No camera analysis. NYC traffic cameras publish a live snapshot and keep no archive,
  so no history of past weeks can be derived from them.
- Weekly totals, footfall per $1,000 of rent, and rent per square foot are calculated
  from those counts. Weekly totals assume the one counted day represents the whole week.
  Each storefront panel shows the arithmetic.
- Storefronts and rents are synthetic demo data. The blockfronts are real; the units,
  sizes, and rents are invented. No rent here is a real quote. Fields with no value show
  "No data available" rather than an estimate.
- Storefront coverage is the pilot corridor only. The citywide map layer shows the other
  DOT count locations with no storefront data attached.
