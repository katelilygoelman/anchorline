# Anchorline
CRM: a contact table with columns you choose and custom fields, documents on each contact (upload or write), a map of contacts, a call log that feeds the table, and buttons that open Outlook emails and calendar follow-ups. Use it without an account (data stays in your browser), or create an account so your data syncs, end-to-end encrypted.

- App: https://katelilygoelman.github.io/anchorline/
- Setup (GitHub Pages, Supabase backend, encryption details): [SETUP.md](SETUP.md)
- Outlook add-in: [outlook-addin/](outlook-addin/)

## Files

- `index.html`: the whole app
- `config.js`: Supabase project URL and public key
- `supabase-setup.sql`: run once in Supabase to create the tables and access rules
- `vendor/`: Leaflet, topojson-client and supabase-js, served from this site so no third-party CDN sees your visits
- `zips.csv`, `cities.csv`: US ZIP and city coordinates for placing contacts on the map (from the `zipcodes` npm package)
- `states-10m.json`, `countries-110m.json`: map outlines (from `us-atlas` and `world-atlas`, Natural Earth / US Census)

Postal code data for Canada (ca-postal.csv, ca-cities.csv) comes from GeoNames (geonames.org), licensed CC BY 4.0.
