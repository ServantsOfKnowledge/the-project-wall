// The Project Wall: every Servants of Knowledge wall on one globe. Reads each wall's data at runtime
// (same site, ../wall-of-<key>/data/), keeps no copy of places. Its one job, the weekly gap map (tools/gaps.py), only counts them. A wall that isn't live yet shows as "opening soon".
let HALLS = [], SEL = null, NEWS = [], newsAt = -1;  // NEWS: places named in the walls' news (data/news-places.json, daily Action)  // HALLS from walls.json, one line per wall; SEL: the wall picked in the menu
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// a wall's file holds one list of places, named after the wall (not always its key: science-centres uses 'centres'); these other lists may come first
const META = ['fields', 'days', 'links', 'skipped'];
const list = d => Object.entries(d).find(([key, v]) => !META.includes(key) && Array.isArray(v))?.[1] || [];
const json = u => fetch(u).then(r => { if (!r.ok) throw Error(u); return r.json(); });
const site = h => `../wall-of-${h.repo || h.k}/`;
const R = Math.PI / 180;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

const strip = () => document.body.style.setProperty('--strip', `linear-gradient(${HALLS.map((h, i) => `${h.c} ${i / HALLS.length * 100}% ${(i + 1) / HALLS.length * 100}%`).join(',')})`);

// ---- globe: orthographic projection, centred on (lon0, lat0), zoom k
let lon0 = 78, lat0 = 20, k = 1, spinning = true, focus = null, me = null;
// turns even with Reduce motion on (Om's call): it is slow, and ❚❚ Stop or a drag stops it
let W = 0, H = 0, cx = 0, cy = 0, rad = 0;  // rad: pixels per radian at the centre, on the globe and on the flat map alike
let flat = false;  // the flat world (equirectangular, endless sideways) instead of the globe
const kmin = () => flat ? 1 / (0.94 * Math.PI) : 1;  // the zoom that shows the whole world
function proj(lon, lat) {  // -> [x, y, visible]
  if (flat) {
    const x = cx + ((lon - lon0 + 540) % 360 - 180) * R * rad, y = cy - (lat - lat0) * R * rad;
    return [x, y, x > -20 && x < W + 20 && y > -20 && y < H + 20];
  }
  const l = (lon - lon0) * R, p = lat * R, p0 = lat0 * R, cp = Math.cos(p);
  const x = cp * Math.sin(l), y = Math.cos(p0) * Math.sin(p) - Math.sin(p0) * cp * Math.cos(l);
  const z = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * cp * Math.cos(l);
  return [cx + x * rad, cy - y * rad, z > 0, x, y];
}

function draw() {
  const cv = $('cv'), dpr = devicePixelRatio || 1;
  W = cv.clientWidth; H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  const g = cv.getContext('2d'), css = getComputedStyle(document.body);
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  cx = W / 2; cy = H / 2; rad = W / 2 * 0.94 * k;
  lon0 = ((lon0 + 180) % 360 + 360) % 360 - 180;
  if (flat) { const half = cy / rad / R; lat0 = Math.max(half - 62, Math.min(88 - half, lat0)); }  // the flat map stops at its top and bottom edges
  g.save(); g.beginPath(); flat || rad > W * 4 ? g.rect(0, 0, W, H) : g.arc(cx, cy, rad, 0, 7);  // canvas draws huge arcs badly; up close the rim is off screen anyway g.fillStyle = css.getPropertyValue('--sea'); g.fill();
  g.strokeStyle = css.getPropertyValue('--line'); g.lineWidth = 1; if (!flat) g.stroke(); g.clip();
  g.beginPath();
  for (const poly of LAND) for (const r of poly) ring(g, r);
  g.fillStyle = css.getPropertyValue('--land'); g.fill('evenodd');
  if (GAP.on && GAP.data) {  // gap map: each country coloured by places per million people, no dots
    g.strokeStyle = css.getPropertyValue('--paper'); g.lineWidth = .6;
    for (const c of GAP.data.countries) { g.beginPath(); for (const r of c.g) ring(g, r); g.fillStyle = gapColour(c); g.fill(); g.stroke(); }
    if (GAP.pick) { g.strokeStyle = css.getPropertyValue('--ink'); g.lineWidth = 2; g.beginPath(); for (const r of GAP.pick.g) ring(g, r); g.stroke(); }
    g.restore();
    $('maphead').innerHTML = GAP.pick ? `<b>${esc(GAP.pick.n)}</b>` : 'Tap a country to see what is missing';
    return;
  }
  // every other place, small; then the hand-picked places, big
  let n = 0;
  const s = Math.max(1.3, Math.min(3, k * 1.1));
  g.globalAlpha = 0.6;
  for (const h of HALLS) if (h.on && h.world) {
    g.fillStyle = h.c;
    for (const p of h.world) { const [x, y, v] = proj(p[1], p[0]); if (v) { g.fillRect(x - s / 2, y - s / 2, s, s); n++; } }
  }
  g.globalAlpha = 1; g.strokeStyle = css.getPropertyValue('--paper'); g.lineWidth = 1;
  for (const h of HALLS) if (h.on && h.wall) {
    g.fillStyle = h.c;
    for (const a of h.wall) { const [x, y, v] = proj(a.lon, a.lat); if (v) { g.beginPath(); g.arc(x, y, 3.6, 0, 7); g.fill(); g.stroke(); n++; } }
  }
  const t = performance.now() / 600;  // places in the news glow, and breathe while the globe turns
  for (const p of NEWS) if (p.h.on) {
    const [x, y, v] = proj(p.lon, p.lat);
    if (!v) continue;
    const r = (13 + 3 * Math.sin(t + p.lat)) * (flat ? Math.min(1, Math.max(.5, W / 700)) : 1), glow = g.createRadialGradient(x, y, 0, x, y, r);  // smaller on a phone's flat map
    glow.addColorStop(0, 'rgba(255,214,90,.95)'); glow.addColorStop(.35, 'rgba(255,184,40,.55)'); glow.addColorStop(1, 'rgba(255,170,0,0)');
    g.fillStyle = glow; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    g.fillStyle = p.h.c; g.beginPath(); g.arc(x, y, 3.6, 0, 7); g.fill(); g.stroke();
  }
  if (TRAIL.length) {  // the chosen knowledge trail: a line through its stops, numbered
    g.strokeStyle = css.getPropertyValue('--ink'); g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath();
    TRAIL.forEach((a, i) => { const [x, y] = proj(a.lon, a.lat); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); g.setLineDash([]);
    g.font = '600 11px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    TRAIL.forEach((a, i) => { const [x, y, v] = proj(a.lon, a.lat); if (!v) return; g.fillStyle = a.h.c; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText(i + 1, x, y + .5); });
  }
  for (const [p, col] of [[focus, css.getPropertyValue('--ink')], [me, '#b3261e']]) if (p) {
    const [x, y, v] = proj(p.lon, p.lat);
    if (v) { g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke(); }
  }
  g.restore();
  $('maphead').innerHTML = `<b>${n.toLocaleString()}</b> places ${!flat ? 'on this side of the Earth' : k > kmin() ? 'in view' : 'on the map'}`;
}

// add one ring of [lon, lat] to the current path; points behind the globe are pushed out to its rim, so filled shapes stay closed.
// shortcut: rim projection instead of true horizon clipping; fine at 1:110m, switch to d3-geo if edges ever look wrong.
function ring(g, r) {
  if (flat) {  // three copies side by side, so the land runs on past the edge of the map
    const pts = [];
    for (const [lo, la] of r) { const last = pts.at(-1)?.[0] ?? lo; pts.push([lo - Math.round((lo - last) / 360) * 360, la]); }  // carry on over the date line, not back across the map
    if (Math.abs(pts.at(-1)[0] - pts[0][0]) > 180) pts.push([pts.at(-1)[0], -90], [pts[0][0], -90]);  // Antarctica goes all the way round: close it along the bottom
    for (const o of [-360, 0, 360]) {
      const xs = pts.map(p => cx + (p[0] - lon0 + o) * R * rad);
      if (xs.every(x => x < 0) || xs.every(x => x > W)) continue;
      pts.forEach((p, i) => { const y = cy - (p[1] - lat0) * R * rad; i ? g.lineTo(xs[i], y) : g.moveTo(xs[i], y); }); g.closePath();
    }
    return;
  }
  let first = true;
  const pts = r.map(([lo, la]) => proj(lo, la));
  if (!pts.some(p => p[2])) return;
  for (const [x, y, vis, ux, uy] of pts) {
    const d = Math.hypot(ux, uy) || 1, px = vis ? x : cx + ux / d * rad, py = vis ? y : cy - uy / d * rad;
    first ? g.moveTo(px, py) : g.lineTo(px, py); first = false;
  }
  g.closePath();
}
function unproj(x, y) {  // screen -> [lon, lat], or null off the globe
  if (flat) return [lon0 + (x - cx) / rad / R, lat0 + (cy - y) / rad / R];
  const ux = (x - cx) / rad, uy = (cy - y) / rad, r2 = ux * ux + uy * uy;
  if (r2 > 1) return null;
  const z = Math.sqrt(1 - r2), p0 = lat0 * R;
  return [lon0 + Math.atan2(ux, z * Math.cos(p0) - uy * Math.sin(p0)) / R, Math.asin(z * Math.sin(p0) + uy * Math.cos(p0)) / R];
}

let queued = false;
const redraw = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };
function tick() { if (spinning) { lon0 -= 0.15; draw(); } requestAnimationFrame(tick); }
function setSpin(v) { spinning = v; $('spin').textContent = v ? '❚❚ Stop' : '▶ Turn'; }

// drag to turn, pinch or wheel to zoom, tap to open the nearest hand-picked place
const ptrs = new Map();
let down = null, pinch = null;
const cv = $('cv');
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (ptrs.size === 1) down = { x: e.clientX, y: e.clientY, lon0, lat0, moved: false };
  else { const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), k }; down = null; setSpin(false); }
});
cv.addEventListener('pointermove', e => {
  if (!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; zoom(pinch.k * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch.d); return; }
  if (!down) return;
  const dx = e.clientX - down.x, dy = e.clientY - down.y;
  if (!down.moved && Math.abs(dx) + Math.abs(dy) > 4) { down.moved = true; setSpin(false); }  // the globe keeps turning until someone moves it
  if (!down.moved) return;
  const per = 180 / Math.PI / rad;  // degrees per pixel at the centre
  lon0 = down.lon0 - dx * per; lat0 = Math.max(-85, Math.min(85, down.lat0 + dy * per));
  redraw();
});
const up = e => {
  ptrs.delete(e.pointerId);
  if (ptrs.size < 2) pinch = null;
  if (down && !down.moved && e.type === 'pointerup') pick(e);
  down = null;
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); setSpin(false); zoom(k * Math.exp(-e.deltaY / 400)); }, { passive: false });
const zoom = v => { k = Math.max(kmin(), Math.min(3000, v)); redraw(); };  // 3000: close enough to walk a street

function pick(e) {
  const b = cv.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top;
  if (GAP.on) return gapPick(unproj(mx, my));
  let news = null, nd = 22 ** 2;  // a glowing place wins over the dots around it
  for (const p of NEWS) if (p.h.on) {
    const [x, y, v] = proj(p.lon, p.lat), d = (x - mx) ** 2 + (y - my) ** 2;
    if (v && d < nd) { nd = d; news = p; }
  }
  if (news) return showNews(news);
  let best = null, bd = 18 ** 2;
  for (const h of HALLS) if (h.on && h.wall) for (const a of h.wall) {
    const [x, y, v] = proj(a.lon, a.lat), d = (x - mx) ** 2 + (y - my) ** 2;
    if (v && d < bd) { bd = d; best = a; }
  }
  focus = best; redraw();
  const card = $('card'); card.hidden = !best;
  if (best) {
    const h = best.h, url = site(h) + '#' + h.hash + best.id;
    card.innerHTML = `<span class="tag" style="--c:${h.c}">${esc(h.name)}</span><h3><a href="${url}">${esc(best.name)}</a></h3>
      <p class="meta">${esc([best.city, best.country].filter(Boolean).join(', '))}${best.founded ? ` · founded ${esc(best.founded)}` : ''}</p>
      <p>${esc(best.about)}</p><p class="acts"><a class="more" href="${url}">Open on the Wall of ${esc(h.name)} ›</a> ${stampBtn(best)}</p>`;
  }
}

// ---- places in the news: a small preview of the headlines, each opening the story in a new tab
const day = d => new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
function showNews(p) {
  focus = p; redraw();
  const h = p.h, url = site(h) + (p.id ? '#' + h.hash + p.id : ''), card = $('card');
  card.hidden = false;
  card.innerHTML = `<span class="tag" style="--c:${h.c}">${esc(h.name)}</span> <span class="tag news-tag">✦ In the news</span><h3><a href="${url}">${esc(p.name)}</a></h3>
    <ul class="newsprev">${p.news.slice(0, 3).map(n => `<li><a href="${esc(n.u)}">${esc(n.t)}</a><small>${esc(n.src)}${n.src ? ' · ' : ''}${day(n.d)}</small></li>`).join('')}</ul>
    <p class="acts"><a class="more" href="${url}">Open on the Wall of ${esc(h.name)} ›</a> <button type="button" class="chip" id="news-next">Next in the news ›</button></p>`;
  $('news-next').onclick = nextNews;
}
function nextNews() {  // newest first, only walls that are shown
  const shown = NEWS.filter(p => p.h.on);
  if (!shown.length) return;
  newsAt = (newsAt + 1) % shown.length;
  const p = shown[newsAt]; fly(p.lon, p.lat, Math.max(k, 2)); showNews(p);
}
const drawNewsBtn = () => { const n = NEWS.filter(p => p.h.on).length, b = $('news'); b.hidden = !n; b.textContent = `✦ In the news (${n})`; };
$('news').onclick = nextNews;

function fly(lon, lat, kk) {  // ease the globe or the flat map to a place; kk 1 = the whole world
  setSpin(false); if (kk <= 1) kk = kmin();
  const from = [lon0, lat0, k], dl = ((lon - lon0 + 540) % 360) - 180, t0 = performance.now(), T = reduce ? 0 : 900;
  const step = now => {
    const t = T ? Math.min(1, (now - t0) / T) : 1, e = t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    lon0 = from[0] + dl * e; lat0 = from[1] + (lat - from[1]) * e; k = from[2] + (kk - from[2]) * e; draw();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function setFlat(v) {
  const whole = k <= kmin(); flat = v; k = whole ? kmin() : Math.max(kmin(), k);
  $('as-globe').setAttribute('aria-pressed', !v); $('as-flat').setAttribute('aria-pressed', v);
  cv.parentNode.classList.toggle('flat', v); redraw();
}
$('as-globe').onclick = () => setFlat(false);
$('as-flat').onclick = () => setFlat(true);
$('spin').onclick = () => setSpin(!spinning);
$('india').onclick = () => fly(80, 22, 3.2);
$('whole').onclick = () => fly(lon0, 15, 1);
$('near-me').onclick = () => {
  if (!navigator.geolocation) return void ($('maphead').textContent = 'This browser cannot share your location.');
  $('near-me').disabled = true;
  navigator.geolocation.getCurrentPosition(p => {
    me = { lat: p.coords.latitude, lon: p.coords.longitude }; $('near-me').disabled = false; fly(me.lon, me.lat, 8);
  }, () => { $('near-me').disabled = false; $('maphead').textContent = 'Could not get your location.'; }, { timeout: 10000 });
};


// ---- halls: chips, tiles, totals
// today's countries: the 193 UN members, Palestine and Vatican City, as the walls spell them. Territories, old states and other spellings in the data don't count.
const COUNTRIES = new Set('Afghanistan|Albania|Algeria|Andorra|Angola|Antigua and Barbuda|Argentina|Armenia|Australia|Austria|Azerbaijan|Bahamas|Bahrain|Bangladesh|Barbados|Belarus|Belgium|Belize|Benin|Bhutan|Bolivia|Bosnia and Herzegovina|Botswana|Brazil|Brunei|Bulgaria|Burkina Faso|Burundi|Cambodia|Cameroon|Canada|Cape Verde|Central African Republic|Chad|Chile|China|Colombia|Comoros|Costa Rica|Croatia|Cuba|Cyprus|Czech Republic|Democratic Republic of the Congo|Denmark|Djibouti|Dominica|Dominican Republic|Ecuador|Egypt|El Salvador|Equatorial Guinea|Eritrea|Estonia|Eswatini|Ethiopia|Federated States of Micronesia|Fiji|Finland|France|Gabon|Gambia|Georgia|Germany|Ghana|Greece|Grenada|Guatemala|Guinea|Guinea-Bissau|Guyana|Haiti|Honduras|Hungary|Iceland|India|Indonesia|Iran|Iraq|Ireland|Israel|Italy|Ivory Coast|Jamaica|Japan|Jordan|Kazakhstan|Kenya|Kiribati|Kuwait|Kyrgyzstan|Laos|Latvia|Lebanon|Lesotho|Liberia|Libya|Liechtenstein|Lithuania|Luxembourg|Madagascar|Malawi|Malaysia|Maldives|Mali|Malta|Marshall Islands|Mauritania|Mauritius|Mexico|Moldova|Monaco|Mongolia|Montenegro|Morocco|Mozambique|Myanmar|Namibia|Nauru|Nepal|Netherlands|New Zealand|Nicaragua|Niger|Nigeria|North Korea|North Macedonia|Norway|Oman|Pakistan|Palau|Palestine|Panama|Papua New Guinea|Paraguay|Peru|Philippines|Poland|Portugal|Qatar|Republic of the Congo|Romania|Russia|Rwanda|Saint Kitts and Nevis|Saint Lucia|Saint Vincent and the Grenadines|Samoa|San Marino|Saudi Arabia|Senegal|Serbia|Seychelles|Sierra Leone|Singapore|Slovakia|Slovenia|Solomon Islands|Somalia|South Africa|South Korea|South Sudan|Spain|Sri Lanka|Sudan|Suriname|Sweden|Switzerland|Syria|São Tomé and Príncipe|Tajikistan|Tanzania|Thailand|Timor-Leste|Togo|Tonga|Trinidad and Tobago|Tunisia|Turkey|Turkmenistan|Tuvalu|Uganda|Ukraine|United Arab Emirates|United Kingdom|United States|Uruguay|Uzbekistan|Vanuatu|Vatican City|Venezuela|Vietnam|Yemen|Zambia|Zimbabwe'.split('|'));
const count = h => (h.wall?.length || 0) + (h.world?.length || 0);
const live = h => count(h) > 0;
function drawHalls() {
  $('legend').innerHTML = `<button type="button" class="chip all" data-all aria-pressed="${HALLS.every(h => h.on)}">All walls</button>` + HALLS.map((h, i) => !live(h) ? '' : `<button type="button" class="chip" data-i="${i}" style="--c:${h.c}" aria-pressed="${h.on}"><i></i>${esc(h.name)} <small>${count(h).toLocaleString()}</small></button>`).join('');
  $('tiles').innerHTML = HALLS.map(h => `<a class="tile${live(h) ? '' : ' soon'}" href="${site(h)}" style="--c:${h.c}">${live(h) ? `<img src="${site(h)}assets/og.png" alt="" loading="lazy" onerror="this.outerHTML='<span class=ph>${esc(h.name)}</span>'">` : `<span class="ph">${esc(h.name)}</span>`}
    <span class="tb"><b>${live(h) ? count(h).toLocaleString() : '…'}</b> <span>Wall of ${esc(h.name)}</span><small>${live(h) ? `${(h.wall?.length || 0).toLocaleString()} hand-picked` : 'Opening soon'}</small></span></a>`).join('')
    + `<a class="tile" href="../grand-wall-of-glam/" style="--c:#1c1917"><img src="../grand-wall-of-glam/assets/og.png" alt="" loading="lazy"><span class="tb"><b>GLAM</b> <span>Grand Wall of GLAM</span><small>Galleries, libraries, archives and museums through time</small></span></a>`;
  const dockHtml = `<li><a href="#globe" data-all style="--c:var(--ink)"><i></i>All walls<small>${HALLS.filter(live).length}</small></a></li>` + HALLS.map(h => h.k === SEL  // the picked wall opens up into its card; tap it to go into the wall
    ? `<li class="sel"><a class="tile" href="${site(h)}" style="--c:${h.c}"><img src="${site(h)}assets/og.png" alt="" onerror="this.remove()"><span class="tb"><b>${count(h).toLocaleString()}</b> <span>places</span><small>${(h.wall?.length || 0).toLocaleString()} hand-picked · open the Wall of ${esc(h.name)} ›</small></span></a></li>`
    : `<li${live(h) ? '' : ' class="soon"'}><a href="${site(h)}" data-hall="${h.k}" style="--c:${h.c}"><i></i>${esc(h.name)}<small>${live(h) ? count(h).toLocaleString() : 'soon'}</small></a></li>`).join('')
    + `<li><a href="../grand-wall-of-glam/" style="--c:#1c1917"><i></i>Grand Wall of GLAM</a></li>`;
  if ($('dock-walls').innerHTML !== dockHtml) $('dock-walls').innerHTML = dockHtml;  // don't swap a link out from under a finger
  const open = HALLS.filter(live), total = open.reduce((s, h) => s + count(h), 0);
  const countries = new Set(open.flatMap(h => [...(h.wall || []).map(a => a.country), ...(h.world || []).map(p => p[2])]).map(c => c?.replace(/^The /, '')).filter(c => COUNTRIES.has(c))).size;
  drawNewsBtn();
  $('total').innerHTML = open.length ? `<b>${total.toLocaleString()}</b> places of knowledge in <b>${countries}</b> countries, across ${open.length} of ${HALLS.length} halls${open.length < HALLS.length ? ' <small>(more opening soon)</small>' : ''}` : 'Opening the walls…';
}
$('legend').addEventListener('click', e => {
  const b = e.target.closest('[data-i]');
  if (e.target.closest('[data-all]')) return showAll();
  if (b && !b.disabled) { const h = HALLS[b.dataset.i]; h.on = !h.on; b.setAttribute('aria-pressed', h.on); $('legend').querySelector('[data-all]').setAttribute('aria-pressed', HALLS.every(x => x.on)); drawNewsBtn(); redraw(); }
});

// ---- load: each wall's hand-picked list first, then its world layers (Wikidata, and OpenStreetMap where it has one)
(async () => {
  HALLS = (await json('walls.json')).walls.map(w => ({ k: w.key, repo: w.repo, extra: w.extra || [], name: w.name, c: w.colour, hash: w.hash || 'a-', pass: w.passport, wall: null, world: null, on: true }));
  strip(); drawHalls(); draw(); tick(); addEventListener('resize', redraw);  // not before: draw needs explore.js (GAP)
  await Promise.all(HALLS.map(h => json(site(h) + `data/${h.k}.json`).then(d => { h.wall = list(d).filter(a => a.lat != null).map(a => ({ ...a, h })); drawHalls(); redraw(); }).catch(() => {})));
  onWalls();  // passport and trails (explore.js) need the hand-picked lists
  json('data/news-places.json').then(d => { NEWS = d.places.map(p => ({ ...p, h: HALLS.find(h => h.k === p.w) })).filter(p => p.h); drawNewsBtn(); redraw(); }).catch(() => {});
  if (!HALLS.some(live)) $('total').textContent = 'Could not open the walls. Check your connection and reload.';
  const seen = new Set(HALLS.flatMap(h => (h.wall || []).map(a => a.wikidata)).filter(Boolean));  // one dot per place
  for (const h of HALLS) {  // in order, so a place on two walls lands on the first
    const files = await Promise.all([`world-${h.k}`, `osm-${h.k}`, ...h.extra].map(f => json(site(h) + `data/${f}.json`).catch(() => null)));
    const rows = [];
    for (const d of files) if (d && Array.isArray(d.fields)) {
      const f = d.fields, la = f.indexOf('lat'), lo = f.indexOf('lon'), q = f.indexOf('wikidata'), c = f.indexOf('country');
      for (const r of list(d)) {
        if (r[la] == null || (q >= 0 && r[q] && (seen.has(r[q]) || !seen.add(r[q])))) continue;
        rows.push([r[la], r[lo], c >= 0 ? r[c] : '']);
      }
    }
    if (rows.length || h.wall) h.world = rows;
    drawHalls(); redraw();
  }
})();

// The walls (same site, ../wall-of-…/) open inside the page, in a full-screen viewer; phone Back closes it.
// Other links (Servants of Knowledge, Wikidata…) open in a new tab, so the globe stays open.
const viewer = $('viewer');
function openWall(href) {
  $('v-frame').contentWindow.location.replace(href); $('v-full').href = href;  // replace: no extra Back steps
  const here = href.split('#')[0]; for (const a of dock.querySelectorAll('.dock-walls a')) a.toggleAttribute('aria-current', a.getAttribute('href') === here);
  if (viewer.open) history.replaceState({ wall: 1 }, '', '#w=' + href.slice(3));
  else { viewer.show(); document.body.classList.add('viewing'); history.pushState({ wall: 1 }, '', '#w=' + href.slice(3)); }  // #w=wall-of-x/#a-id: a link that opens straight into the wall
}
const closeWall = () => { if (location.hash.startsWith('#w=')) history.replaceState(null, '', location.pathname); if (viewer.open) { viewer.close(); document.body.classList.remove('viewing'); dock.querySelector('[aria-current]')?.removeAttribute('aria-current'); $('v-frame').contentWindow.location.replace('about:blank'); } };
$('v-close').onclick = closeWall;
addEventListener('keydown', e => { if (e.key === 'Escape') dock.classList.contains('open') ? setDock(false) : closeWall(); });
addEventListener('popstate', closeWall);
if (/^#w=wall-of-[\w-]+\/|^#w=grand-wall-of-glam\//.test(location.hash)) addEventListener('load', () => openWall('../' + location.hash.slice(3)));
document.addEventListener('click', e => {
  const a = e.target.closest('a[href]'), href = a?.getAttribute('href');
  if (!a || a.id === 'v-full') return;
  if (a.closest('.dock') && innerWidth < 1100 && !a.dataset.hall) setDock(false);
  if ('all' in a.dataset) { e.preventDefault(); closeWall(); showAll(); $('globe').scrollIntoView({ behavior: 'smooth' }); return; }
  if (a.dataset.hall) { e.preventDefault(); showHall(HALLS.find(h => h.k === a.dataset.hall)); return; }
  if (href.startsWith('#')) { closeWall(); return; }
  if (href.startsWith('../')) { e.preventDefault(); openWall(href); return; }
  a.target = '_blank'; a.rel = 'noopener';
}, true);

// ---- the menu: a dock on the screen's edge with the sections and every wall. It floats over an open wall too,
// so you can jump wall to wall. Tap the tab or slide it out; slide it back to the edge to tuck it away. Either side.
const dock = $('dock');
function setDock(open) {
  dock.classList.toggle('open', open);
  for (const b of [$('dock-tab'), $('menu-btn')]) b.setAttribute('aria-expanded', open);
}
const side = v => { dock.dataset.side = v; try { localStorage.setItem('tpw-dock-side', v); } catch {} };
side((() => { try { return localStorage.getItem('tpw-dock-side'); } catch {} })() || 'left');
setDock(innerWidth >= 1100);
$('dock-tab').onclick = $('menu-btn').onclick = () => setDock(!dock.classList.contains('open'));
$('dock-close').onclick = () => setDock(false);
$('dock-side').onclick = () => side(dock.dataset.side === 'left' ? 'right' : 'left');
let sx = null;  // a slide towards the edge closes, away from it opens (touch: the browser may cancel pointer events while panning)
const slideEnd = x => {
  if (sx == null) return;
  const dx = (x - sx) * (dock.dataset.side === 'left' ? 1 : -1); sx = null;
  if (Math.abs(dx) > 40) setDock(dx > 0);
};
dock.addEventListener('touchstart', e => { sx = e.touches[0].clientX; }, { passive: true });
dock.addEventListener('touchend', e => slideEnd(e.changedTouches[0].clientX));
dock.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') sx = e.clientX; });
dock.addEventListener('pointerup', e => { if (e.pointerType === 'mouse') slideEnd(e.clientX); });

// Picking a wall in the menu shows it on the globe: only its dots, turned to face its places, and its line in the
// menu opens into its card (tap to go in). "All walls" brings everything back. Same as the Grand Wall of GLAM.
function showHall(h) {
  closeWall(); focus = null;
  SEL = h.k; HALLS.forEach(x => { x.on = x === h; }); drawHalls();
  const pts = h.wall || [], lat = pts.reduce((t, a) => t + a.lat, 0) / (pts.length || 1);
  const lon = Math.atan2(pts.reduce((t, a) => t + Math.sin(a.lon * R), 0), pts.reduce((t, a) => t + Math.cos(a.lon * R), 0)) / R;  // mean on the circle, so ±180° don't cancel
  if (pts.length) fly(lon, Math.max(-60, Math.min(60, lat)), 1); else redraw();
  $('card').hidden = true;
  $('globe').scrollIntoView({ behavior: 'smooth' });
  requestAnimationFrame(() => dock.querySelector('.sel')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));  // the card, in view in the menu
}
function showAll() {  // every wall back on the globe, from the "All walls" chip, the menu or the wall card
  SEL = null; HALLS.forEach(x => { x.on = true; }); drawHalls(); redraw();
}
