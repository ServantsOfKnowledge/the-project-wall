# The Project Wall

A Hall of Knowledge for the whole Earth: every Servants of Knowledge wall on one globe.
Live at https://servantsofknowledge.github.io/the-project-wall/

- **No copy of places.** `app.js` reads each wall's own files at runtime from the same site
  (`../wall-of-<key>/data/<key>.json`, `world-<key>.json`, `osm-<key>.json`). Each wall's GitHub Actions keep those fresh.
- **Gap map**: `tools/gaps.py` (weekly Action `gaps.yml`) counts every wall's places per country and state with
  Natural Earth 1:10m boundaries (India's view) into `data/gaps.json`.
- **Passport**: stamps stay in the visitor's browser (localStorage, shared by all walls on this github.io site). Nothing
  about the visitor is stored anywhere else; a passport link carries the stamps to another device. `explore.js`.
- **Knowledge trails**: one hand-picked stop per hall in a city, in walking order, made in the browser from the walls' lists.
- **Adding a wall = one line in [`walls.json`](walls.json)**: key, name, dot colour. A wall that isn't live yet shows as "opening soon"
  and joins the globe by itself once its Pages site has data.
- Globe (orthographic) or flat map (equirectangular) on one canvas, no libraries; `proj()` in `app.js` switches between them. Land: Natural Earth 1:110m (public domain) via world-atlas, in `land.js`.

A project of [Servants of Knowledge](https://servantsofknowledge.in/). Code: MIT.
