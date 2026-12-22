"""Gap map: how many places every wall has in each country and state, as a to-do list for Wikidata editors.

Reads each wall's published data (the same files the globe reads), puts every place in a country and a
state with Natural Earth 1:10m boundaries (India's point of view), and writes data/gaps.json with simplified
country outlines for the globe. Run by .github/workflows/gaps.yml; WALLS_DATA=<dir> reads local clones instead
(<dir>/wall-of-<repo>/data/) for testing.
"""
import json, os, sys, urllib.request, datetime
from shapely.geometry import shape, Point, mapping
from shapely.strtree import STRtree

NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCAL = os.environ.get('WALLS_DATA')


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'the-project-wall gaps'}), timeout=120) as r:
        return json.load(r)


def wall_file(w, name):
    repo = w.get('repo') or w['key']
    try:
        if LOCAL:
            with open(f'{LOCAL}/wall-of-{repo}/data/{name}.json') as f:
                return json.load(f)
        return get(f'https://raw.githubusercontent.com/servantsofknowledge/wall-of-{repo}/main/data/{name}.json')
    except Exception:
        return None  # wall not live yet, or has no such layer


def places_list(d):  # same rule as app.js: the first list that isn't one of these
    return next((v for k, v in d.items() if k not in ('fields', 'days', 'links', 'skipped') and isinstance(v, list)), [])


def points(walls):
    """[(wall index, lon, lat)], one per place: a place on two walls counts on the first, as on the globe."""
    seen, out = set(), []
    hand = [wall_file(w, w['key']) for w in walls]
    for d in hand:
        for a in places_list(d or {}):
            if isinstance(a, dict) and a.get('wikidata'):
                seen.add(a['wikidata'])
    for i, (w, d) in enumerate(zip(walls, hand)):
        for a in places_list(d or {}):
            if isinstance(a, dict) and a.get('lat') is not None:
                out.append((i, a['lon'], a['lat']))
        for name in [f"world-{w['key']}", f"osm-{w['key']}", *w.get('extra', [])]:
            d = wall_file(w, name)
            if not d or not isinstance(d.get('fields'), list):
                continue
            f = d['fields']
            la, lo, q = f.index('lat'), f.index('lon'), f.index('wikidata') if 'wikidata' in f else -1
            for r in places_list(d):
                if r[la] is None:
                    continue
                qv = r[q] if 0 <= q < len(r) else None  # rows drop empty trailing fields
                if qv:
                    if qv in seen:
                        continue
                    seen.add(qv)
                out.append((i, r[lo], r[la]))
        print(w['key'], sum(1 for p in out if p[0] == i), file=sys.stderr)
    return out


def rings(geom, tol):
    """Outer rings only, simplified and rounded to 0.1°, small islands dropped: enough to colour a globe."""
    g = geom.simplify(tol, preserve_topology=True)
    polys = [g] if g.geom_type == 'Polygon' else list(getattr(g, 'geoms', []))
    out = []
    for p in sorted(polys, key=lambda p: -p.area):
        if p.area < 0.3 and out:
            continue
        out.append([[round(x, 1), round(y, 1)] for x, y in p.exterior.coords])
    return out


def main():
    walls = get_registry()
    adm0 = get(NE + 'ne_10m_admin_0_countries_ind.geojson')['features']
    adm1 = get(NE + 'ne_10m_admin_1_states_provinces.geojson')['features']
    c_geo = [shape(f['geometry']) for f in adm0]
    s_geo = [shape(f['geometry']) for f in adm1]
    c_tree, s_tree = STRtree(c_geo), STRtree(s_geo)
    C = [{'n': f['properties']['NAME'], 'a3': f['properties']['ADM0_A3'], 'q': f['properties'].get('WIKIDATAID') or '',
          'pop': int(f['properties'].get('POP_EST') or 0), 't': 0, 'w': [0] * len(walls), 's': {}} for f in adm0]
    for i, f in enumerate(adm1):  # every state starts at zero, so empty ones show up
        p = f['properties']
        hit = c_tree.query(s_geo[i].representative_point(), predicate='intersects')
        if len(hit):
            C[hit[0]]['s'].setdefault(p.get('name') or p.get('name_en') or '?', 0)
    pts = [p for p in points(walls) if all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in p[1:])]  # some layers carry odd rows
    lost = 0
    for wi, lon, lat in pts:
        pt = Point(lon, lat)
        hit = c_tree.query(pt, predicate='intersects')
        if not len(hit):
            hit = [c_tree.nearest(pt)]  # on the coast, just outside a simplified shoreline
            if c_geo[hit[0]].distance(pt) > 0.5:
                lost += 1
                continue
        c = C[hit[0]]
        c['t'] += 1
        c['w'][wi] += 1
        sh = s_tree.query(pt, predicate='intersects')
        if len(sh):
            nm = adm1[sh[0]]['properties'].get('name') or '?'
            if nm in c['s']:
                c['s'][nm] += 1
    for i, c in enumerate(C):
        c['s'] = sorted(c['s'].items(), key=lambda kv: (kv[1], kv[0]))
        c['g'] = rings(c_geo[i], 0.15)
    assert len(pts) - lost == sum(c['t'] for c in C)
    C = [c for c in C if c['g']]
    C.sort(key=lambda c: c['n'])
    out = {'about': 'Places on every wall of The Project Wall by country and state (Natural Earth 1:10m, India view). '
                    'w: counts in walls order; s: [state, places], emptiest first; g: simplified outlines. Built by tools/gaps.py.',
           'updated': datetime.date.today().isoformat(), 'walls': [w['key'] for w in walls], 'places': len(pts) - lost, 'countries': C}
    os.makedirs(f'{ROOT}/data', exist_ok=True)
    with open(f'{ROOT}/data/gaps.json', 'w') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print(f"{len(pts) - lost} places in {sum(1 for c in C if c['t'])} of {len(C)} countries; {lost} at sea", file=sys.stderr)


def get_registry():
    with open(f'{ROOT}/walls.json') as f:
        return json.load(f)['walls']


if __name__ == '__main__':
    main()
