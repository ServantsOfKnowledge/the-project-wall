# The Project Wall

A Hall of Knowledge for the whole Earth: every Servants of Knowledge wall on one globe.
Live at https://servantsofknowledge.github.io/the-project-wall/

- **No data of its own, no data jobs.** `app.js` reads each wall's own files at runtime from the same site
  (`../wall-of-<key>/data/<key>.json`, `world-<key>.json`, `osm-<key>.json`). Each wall's GitHub Actions keep those fresh.
- **Adding a wall = one line in [`walls.json`](walls.json)**: key, name, dot colour. A wall that isn't live yet shows as "opening soon"
  and joins the globe by itself once its Pages site has data.
- Globe: orthographic projection on a canvas, no libraries. Land: Natural Earth 1:110m (public domain) via world-atlas, in `land.js`.

A free project of [Servants of Knowledge](https://servantsofknowledge.in/). Code: MIT.
