// Passport, knowledge trails and the gap map. Uses app.js's HALLS, fly, redraw, $, esc, site.

// ---- passport: stamps live only in this browser (localStorage, shared by every wall on this github.io site).
// Each wall keeps its own list under '<x>-passport'; the Grand Wall of GLAM keeps 'glam-passport' ({ key: { t, name, city } });
// a stamp made here goes into the wall's own list when walls.json names it, else into 'tpw-passport' ({ wall key: [ids] }).
const OWN = 'tpw-passport';
const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const passKeys = () => Object.keys(localStorage).filter(k => k.endsWith('-passport'));
const byId = h => h.wall ? (h._ids ||= new Map(h.wall.map(a => [a.id, a]))) : new Map();

function stamps() {  // -> [{ h, a?, name, city }], one per stamp, whatever wall made it
  const out = [], seen = new Set(), add = (h, a, name, city) => { const k = h.k + '/' + (a?.id || name); if (!seen.has(k)) { seen.add(k); out.push({ h, a, name: a?.name || name, city: a?.city || city || '' }); } };
  for (const key of passKeys()) {
    const v = read(key);
    if (key === OWN && v && typeof v === 'object') { for (const [k, ids] of Object.entries(v)) { const h = HALLS.find(h => h.k === k); if (h) for (const id of ids) byId(h).has(id) && add(h, byId(h).get(id)); } continue; }
    if (Array.isArray(v)) {  // a wall's own list of ids: the wall named in walls.json, else the one whose ids match best
      const h = HALLS.find(h => h.pass === key) || HALLS.map(h => [h, v.filter(id => byId(h).has(id)).length]).sort((a, b) => b[1] - a[1]).find(x => x[1])?.[0];
      if (h) for (const id of v) if (byId(h).has(id)) add(h, byId(h).get(id));
    } else if (v && typeof v === 'object') for (const s of Object.values(v)) {  // the GLAM portal's stamps carry their own names
      const h = HALLS.find(h => h.k === s.t); if (h && s.name) add(h, (h.wall || []).find(a => a.name === s.name), s.name, s.city);
    }
  }
  return out;
}
const stamped = a => stamps().some(s => s.h === a.h && s.a?.id === a.id);
function stampBtn(a) {
  const on = stamped(a);
  return `<button type="button" class="stamp" data-stamp="${esc(a.h.k)}|${esc(a.id)}" aria-pressed="${on}">${on ? '✓ Been here' : 'I’ve been here'}</button>`;
}
function toggle(h, id) {
  if (h.pass) {
    const l = read(h.pass) || [], i = l.indexOf(id);
    i < 0 ? l.push(id) : l.splice(i, 1); localStorage.setItem(h.pass, JSON.stringify(l));
  } else {
    const o = read(OWN) || {}, l = o[h.k] ||= [], i = l.indexOf(id);
    i < 0 ? l.push(id) : l.splice(i, 1); localStorage.setItem(OWN, JSON.stringify(o));
  }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-stamp]');
  if (!b) return;
  const [k, id] = b.dataset.stamp.split('|'), h = HALLS.find(h => h.k === k);
  try { toggle(h, id); } catch { return alert('This browser is not letting the page save stamps (private browsing?).'); }
  document.querySelectorAll(`[data-stamp="${CSS.escape(b.dataset.stamp)}"]`).forEach(x => { const on = stamped(byId(h).get(id)); x.setAttribute('aria-pressed', on); x.textContent = on ? '✓ Been here' : 'I’ve been here'; });
  drawPassport();
});

function drawPassport() {
  const st = stamps(), halls = HALLS.filter(h => h.wall?.length), got = new Set(st.map(s => s.h)), cities = {};
  for (const s of st) if (s.city) (cities[s.city] ||= new Set()).add(s.h);
  const trails = Object.entries(cities).filter(([, s]) => s.size >= 3).sort((a, b) => b[1].size - a[1].size);
  $('pp-sum').innerHTML = st.length ? `<b>${st.length}</b> ${st.length === 1 ? 'stamp' : 'stamps'} from <b>${got.size}</b> of ${halls.length} halls` : 'No stamps yet. Open a place on the globe or on a trail and tap “I’ve been here” after you visit.';
  $('pp-halls').innerHTML = halls.map(h => `<span class="ph1${got.has(h) ? ' on' : ''}" style="--c:${h.c}" title="${esc(h.name)}">${got.has(h) ? '✓' : ''}<small>${esc(h.name)}</small></span>`).join('');
  $('pp-list').innerHTML = (trails.length ? `<p class="big">🎉 You crossed ${trails.map(([c, s]) => `${s.size} halls in ${esc(c)}`).join(', ')}.</p>` : '')
    + halls.filter(h => got.has(h)).map(h => `<p><span class="tag" style="--c:${h.c}">${esc(h.name)}</span> ${st.filter(s => s.h === h).map(s => s.a ? `<a href="${site(h)}#${h.hash}${esc(s.a.id)}">${esc(s.name)}</a>` : esc(s.name)).join(', ')}</p>`).join('');
}

// moving the passport to another device: a code holding every passport list, nothing else
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
const passCode = () => b64(JSON.stringify(Object.fromEntries(passKeys().map(k => [k, read(k)]))));
function importCode(code) {  // adds stamps; never removes any
  let d; try { d = JSON.parse(unb64(code.trim().replace(/^.*#pass=/, ''))); } catch { return 'That code did not work. Copy it again, all of it.'; }
  let n = 0;
  for (const [k, v] of Object.entries(d || {})) {
    if (!k.endsWith('-passport')) continue;
    const cur = read(k);
    if (Array.isArray(v)) { const l = Array.isArray(cur) ? cur : []; for (const id of v) if (typeof id === 'string' && !l.includes(id)) { l.push(id); n++; } localStorage.setItem(k, JSON.stringify(l)); }
    else if (v && typeof v === 'object') {
      const o = cur && typeof cur === 'object' && !Array.isArray(cur) ? cur : {};
      for (const [id, s] of Object.entries(v)) if (k === OWN ? Array.isArray(s) : !o[id]) {
        if (k === OWN) { const l = o[id] ||= []; for (const x of s) if (!l.includes(x)) { l.push(x); n++; } } else { o[id] = s; n++; }
      }
      localStorage.setItem(k, JSON.stringify(o));
    }
  }
  drawPassport();
  return n ? `Added ${n} ${n === 1 ? 'stamp' : 'stamps'}.` : 'Nothing new: you already had all of those stamps.';
}
$('pp-copy').onclick = async () => {
  const url = location.href.split('#')[0] + '#pass=' + passCode();
  $('pp-code').value = url;
  try { if (navigator.share) await navigator.share({ title: 'My Project Wall passport', url }); else { await navigator.clipboard.writeText(url); $('pp-msg').textContent = 'Copied. Open the link on your other device.'; } }
  catch { $('pp-code').select(); $('pp-msg').textContent = 'Copy the link above and open it on your other device.'; }
};
$('pp-add').onclick = () => { $('pp-msg').textContent = $('pp-code').value.trim() ? importCode($('pp-code').value) : 'Paste a passport link or code first.'; };
function passFromLink() {
  const m = location.hash.match(/^#pass=(.+)$/);
  if (!m) return;
  history.replaceState(null, '', location.pathname + '#passport');
  if (confirm('Add the stamps from this passport link to this browser?')) { $('pp-msg').textContent = importCode(m[1]); $('passport').scrollIntoView(); }
}

// ---- knowledge trails: a day's walk in one city across as many halls as it has, one stop per hall
let TRAIL = [], ROUTE = [], trailCity = '';  // TRAIL is the one drawn on the globe, once asked for
const km = (a, b) => { const x = (b.lon - a.lon) * R * Math.cos((a.lat + b.lat) / 2 * R), y = (b.lat - a.lat) * R; return Math.hypot(x, y) * 6371; };
function trailCities() {
  const by = {};
  for (const h of HALLS) for (const a of h.wall || []) if (a.city && !a.approx) ((by[a.city + '|' + (a.country || '')] ||= {})[h.k] ||= []).push(a);
  return Object.entries(by).filter(([, w]) => Object.keys(w).length >= 3).sort((a, b) => Object.keys(b[1]).length - Object.keys(a[1]).length || a[0].localeCompare(b[0]));
}
function makeTrail(walls, shuffle) {
  const all = Object.values(walls).flat(), mid = { lat: median(all.map(a => a.lat)), lon: median(all.map(a => a.lon)) };
  let picks = Object.values(walls).map(l => shuffle ? l[Math.random() * l.length | 0] : l.reduce((b, a) => km(a, mid) < km(b, mid) ? a : b));
  picks = picks.filter(a => km(a, mid) < 40);  // a stop far out of town is not a walk
  picks = picks.filter((a, i) => !picks.slice(0, i).some(b => (a.wikidata && a.wikidata === b.wikidata) || km(a, b) < .05));  // one place on two walls is one stop
  if (shuffle) picks.sort(() => Math.random() - .5); else picks.sort((a, b) => km(a, mid) - km(b, mid));
  picks = picks.slice(0, 6);  // shortcut: about a day's worth; no opening hours, so "a day" is a guess
  const route = [picks.reduce((w, a) => a.lon < w.lon ? a : w, picks[0])];  // start in the west, then always the nearest next stop
  let rest = picks.filter(a => a !== route[0]);
  while (rest.length) { const last = route.at(-1), next = rest.reduce((b, a) => km(last, a) < km(last, b) ? a : b); route.push(next); rest = rest.filter(a => a !== next); }
  return route;
}
const median = l => [...l].sort((a, b) => a - b)[l.length >> 1];
function drawTrails(shuffle) {
  const cities = trailCities();
  if (!cities.length) return void ($('tr-out').innerHTML = '<p>Loading the walls…</p>');
  if (!cities.some(([c]) => c === trailCity)) trailCity = cities.find(([c]) => c === 'Bengaluru|India')?.[0] || cities[0][0];
  $('tr-city').innerHTML = cities.map(([c, w]) => `<option value="${esc(c)}"${c === trailCity ? ' selected' : ''}>${esc(c.replace('|', ', '))} (${Object.keys(w).length} halls)</option>`).join('');
  ROUTE = makeTrail(cities.find(([c]) => c === trailCity)[1], shuffle);
  if (TRAIL.length) TRAIL = ROUTE;
  const legs = ROUTE.slice(1).map((a, i) => km(ROUTE[i], a)), total = legs.reduce((s, d) => s + d, 0);
  $('tr-out').innerHTML = `<p class="big">${ROUTE.length} halls, about ${total < 10 ? total.toFixed(1) : Math.round(total)} km between them${total > 8 ? ': take a bus or a metro for the long legs' : ''}.</p>
    <ol class="trail">${ROUTE.map((a, i) => `<li style="--c:${a.h.c}"><span class="tag" style="--c:${a.h.c}">${esc(a.h.name)}</span> <a href="${site(a.h)}#${a.h.hash}${esc(a.id)}"><b>${esc(a.name)}</b></a>${i ? ` <small>${legs[i - 1] < 1 ? Math.round(legs[i - 1] * 1000) + ' m' : legs[i - 1].toFixed(1) + ' km'} from the last stop</small>` : ''}
      ${a.about ? `<p>${esc(a.about)}</p>` : ''}<p class="acts">${stampBtn(a)}</p></li>`).join('')}</ol>
    <p class="note">Distances are as the crow flies. Check opening days on each wall before you go.</p>`;
  redraw();
}
$('tr-city').onchange = e => { trailCity = e.target.value; drawTrails(); $('tr-show').click(); };
$('tr-again').onclick = () => drawTrails(true);
$('tr-show').onclick = () => { if (!ROUTE.length) return; if (GAP.on) setGap(false); TRAIL = ROUTE; const lat = median(TRAIL.map(a => a.lat)), lon = median(TRAIL.map(a => a.lon)), span = Math.max(...TRAIL.map(a => km(a, { lat, lon }))); fly(lon, lat, Math.min(3000, Math.max(8, 4500 / Math.max(span, .5)))); $('cv').scrollIntoView({ block: 'center' }); };

// ---- gap map: places per million people in every country and state, built weekly by tools/gaps.py
const GAP = { on: false, data: null, pick: null };
const rate = c => c.pop ? c.t / c.pop * 1e6 : null;
const BINS = [[0, '#b91c1c', 'none yet'], [2, '#f97316', 'under 2'], [10, '#facc15', '2 to 10'], [50, '#86efac', '10 to 50'], [Infinity, '#15803d', '50 or more']];
const gapColour = c => c.t === 0 ? BINS[0][1] : rate(c) == null ? '#a8a29e' : BINS.find(([max], i) => i && rate(c) < max)[1];
async function setGap(on) {
  GAP.on = on; $('gap').setAttribute('aria-pressed', on); $('gapkey').hidden = !on;
  if (on && !GAP.data) { $('maphead').textContent = 'Loading the gap map…'; try { GAP.data = await json('data/gaps.json'); } catch { GAP.on = false; $('maphead').textContent = 'Could not load the gap map.'; return; } drawGaps(); }
  if (on) { setSpin(false); TRAIL = []; }
  if (!on) GAP.pick = null;
  redraw();
}
$('gap').onclick = () => setGap(!GAP.on);
$('gapkey').innerHTML = 'Places per million people: ' + BINS.map(([, c, l]) => `<span><i style="background:${c}"></i>${l}</span>`).join('');
function inside([x, y], r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; }
function gapPick(ll) {
  if (!ll || !GAP.data) return;
  ll[0] = ((ll[0] + 540) % 360) - 180;
  gapCard(GAP.data.countries.find(c => c.g.some(r => inside(ll, r))));
}
function todo(c) {  // a Wikidata query: places of these kinds in the country that have no coordinates, so no wall can map them
  const q = `SELECT ?item ?itemLabel ?kindLabel WHERE {\n  VALUES ?kind { wd:Q7075 wd:Q166118 wd:Q33506 wd:Q1007870 wd:Q24354 wd:Q3918 wd:Q167346 }\n  ?item wdt:P31 ?kind; wdt:P17 wd:${c.q}.\n  FILTER NOT EXISTS { ?item wdt:P625 [] }\n  SERVICE wikibase:label { bd:serviceParam wikibase:language "[AUTO_LANGUAGE],en". }\n} LIMIT 500`;
  return 'https://query.wikidata.org/#' + encodeURIComponent(q);
}
function gapCard(c) {
  GAP.pick = c || null; redraw();
  const card = $('card'); card.hidden = !c;
  if (!c) return;
  const ws = GAP.data.walls.map((k, i) => [HALLS.find(h => h.k === k), c.w[i]]).filter(([h]) => h?.wall?.length);
  const r = rate(c), empty = c.s.filter(s => !s[1]);
  card.innerHTML = `<h3>${esc(c.n)}</h3><p class="meta"><b>${c.t.toLocaleString()}</b> places on the walls${r != null ? `, ${r < 10 ? r.toFixed(1) : Math.round(r)} per million people` : ''}</p>
    <p class="gw">${ws.sort((a, b) => a[1] - b[1]).map(([h, n]) => `<span class="${n ? '' : 'zero'}" style="--c:${h.c}"><i></i>${esc(h.name)} <b>${n.toLocaleString()}</b></span>`).join('')}</p>
    ${c.s.length > 1 ? `<p><b>Emptiest states and provinces:</b> ${c.s.slice(0, 10).map(([n, k]) => `${esc(n)} <small>(${k})</small>`).join(', ')}${empty.length > 10 ? ` and ${empty.length - 10} more with none` : ''}.</p>` : ''}
    ${c.q ? `<p class="acts"><a class="more" href="${todo(c)}">Wikidata to-do: places in ${esc(c.n)} with no location ›</a></p>` : ''}
    <p class="note">Add the coordinates (P625) of a library, archive, museum or theatre on Wikidata, and it reaches the walls at their next weekly refresh.</p>`;
}
function drawGaps() {
  const big = GAP.data.countries.filter(c => c.pop >= 1e6).sort((a, b) => rate(a) - rate(b)).slice(0, 24);
  $('gap-list').innerHTML = big.map(c => `<li><button type="button" data-gap="${esc(c.a3)}" style="--c:${gapColour(c)}"><i></i>${esc(c.n)} <small>${c.t.toLocaleString()} · ${rate(c) < 10 ? rate(c).toFixed(1) : Math.round(rate(c))}/M</small></button></li>`).join('');
  $('gap-when').textContent = `Counted ${GAP.data.updated} from ${GAP.data.places.toLocaleString()} places.`;
}
$('gaps').addEventListener('click', async e => {
  const b = e.target.closest('[data-gap]'); if (!b) return;
  const c = GAP.data.countries.find(c => c.a3 === b.dataset.gap), ring = c.g[0];
  if (!GAP.on) await setGap(true);
  const lon = median(ring.map(p => p[0])), lat = median(ring.map(p => p[1]));
  fly(lon, lat, c.a3 === 'IND' ? 3.2 : 2.5); gapCard(c); $('cv').scrollIntoView({ block: 'center' });
});
$('gap-open').onclick = async () => { await setGap(true); $('cv').scrollIntoView({ block: 'center' }); };
(async () => { try { GAP.data = await json('data/gaps.json'); drawGaps(); } catch { $('gap-when').textContent = 'The gap map is built every week; it is not ready yet.'; } })();

function onWalls() { drawPassport(); drawTrails(); passFromLink(); }
addEventListener('storage', e => { if (e.key?.endsWith('-passport')) drawPassport(); });  // a stamp made on a wall in another tab
