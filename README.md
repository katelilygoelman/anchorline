# Prospect CRM

A small sales CRM: a prospect table (tiers, stages, deal value, follow-ups), a map of prospects, a call log that feeds the table, and buttons that open Outlook emails and calendar follow-ups. Use it without an account (data stays in your browser), or create an account so your data syncs, end-to-end encrypted.

- App: https://katelilygoelman.github.io/prospect-crm/
- Setup (GitHub Pages, Supabase backend, encryption details): [SETUP.md](SETUP.md)
- Outlook add-in: [outlook-addin/](outlook-addin/)

## Files

- `index.html`: the whole app
- `config.js`: Supabase project URL and public key
- `supabase-setup.sql`: run once in Supabase to create the tables and access rules
- `zips.csv`, `cities.csv`: US ZIP and city coordinates for placing prospects on the map (from the `zipcodes` npm package)
- `states-10m.json`, `countries-110m.json`: map outlines (from `us-atlas` and `world-atlas`, Natural Earth / US Census)
