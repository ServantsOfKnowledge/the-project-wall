"""Places in the news: which places on the walls are named in the walls' own news, for the glowing dots on the globe.

Reads every wall's data/news.json (collected daily by that wall's news Action) and its places (the same files the
globe reads), and keeps a news item for a place only when the place's full name is in the headline, written as a
name (capitalised), and no other place on any wall has the same name. Names made only of common words
("National Museum", "Central Library") are skipped: they could be anywhere. Writes data/news-places.json, read by
The Project Wall and the Grand Wall of GLAM. Run daily by .github/workflows/news-places.yml; WALLS_DATA=<dir> reads
local clones instead (<dir>/wall-of-<repo>/data/), as for tools/gaps.py.
"""
import json, os, re, sys, unicodedata, datetime
from gaps import ROOT, wall_file, places_list

COMMON = set('''the of and for in at on de du des la le les del della di da do dos das der die das und et y e a an
national state public central city town district regional provincial municipal county royal new old modern contemporary
museum museums library libraries archive archives art arts gallery galleries centre center hall house institute institution
society academy college school university science history historical heritage cultural culture memorial foundation trust
collection collections studio studios garden gardens park zoo theatre theater cinema film radio press book books shop store
digital community childrens children's music folk international world indian india general research records office
drama services service station space concert sciences opera festival free little
'''.split())
WORDS = re.compile(r"[\w']+")


def plain(s):  # lower case, accents off, punctuation to spaces: for counting names that are the same
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()
    return ' '.join(WORDS.findall(s))


def specific(name):
    """True for a name that points at one place: it has a word that isn't common, and is long enough not to be a word in passing."""
    words = plain(name).split()
    return len(name) >= 6 and any(w not in COMMON and not w.isdigit() for w in words) and (len(words) > 1 or len(name) >= 8)


def places(walls):
    """{wall key: [(name, lat, lon, id or None)]}: the hand-picked list first, then the world layers (less OpenStreetMap and directories);
    and the set of every city, state and country they are in."""
    out, towns = {}, set()
    for w in walls:
        rows = []
        for a in places_list(wall_file(w, w['key']) or {}):
            if isinstance(a, dict) and a.get('lat') is not None and isinstance(a.get('name'), str):
                rows.append((a['name'], float(a['lat']), float(a['lon']), a.get('id')))
                towns |= {a[k] for k in ('city', 'state', 'country') if isinstance(a.get(k), str)}
        # not OpenStreetMap or the makerspace directories: shops called "Book Fair" or "Peter Pan" match any headline
        for name in [f"world-{w['key']}", *(x for x in w.get('extra', []) if not x.startswith('directories-'))]:
            d = wall_file(w, name)
            if not d or not isinstance(d.get('fields'), list) or 'name' not in d['fields']:
                continue
            f = d['fields']
            n, la, lo = f.index('name'), f.index('lat'), f.index('lon')
            rows += [(r[n], float(r[la]), float(r[lo]), None) for r in places_list(d) if isinstance(r, list) and len(r) > lo and r[la] is not None and isinstance(r[n], str) and r[n]]
            for k in ('city', 'state', 'country'):
                if k in f:
                    i = f.index(k); towns |= {r[i] for r in places_list(d) if isinstance(r, list) and len(r) > i and isinstance(r[i], str)}
        out[w['key']] = rows
    return out, towns


def match(news, by_wall, towns=()):
    """[{w, name, lat, lon, id?, also?: [other walls with this place], news: [items]}] for places whose name is in a headline of any wall's news.
    A name that is also a town or country ("Hong Kong") is skipped, and so is a one-word name that is written in lower
    case in a headline or is a word in other places' names, so is an everyday word ("Showcase", "Assembly", "Industry")."""
    lower = {w for item in news for w in WORDS.findall(item['t']) if w.islower()}
    towns = {plain(t) for t in towns}
    inside = {}  # word -> how many places' longer names it is in
    for rows in by_wall.values():
        for nm, *_ in rows:
            ws = plain(nm).split()
            if len(ws) > 1:
                for w in set(ws):
                    inside[w] = inside.get(w, 0) + 1
    spots = {}  # name -> the 0.1° cells it is in: the same place on two walls is one cell, two places are two
    for rows in by_wall.values():
        for nm, lat, lon, _ in rows:
            spots.setdefault(plain(nm), set()).add((round(lat, 1), round(lon, 1)))
    also, names = {}, {}  # name as written -> (wall, row), only names that are one place on every wall together
    for key, rows in by_wall.items():
        for r in rows:
            nm = ' '.join(WORDS.findall(r[0]))
            one = len(nm.split()) == 1 and (nm.lower() in lower or inside.get(plain(nm), 0) >= 3)
            if plain(nm) in towns or one:
                continue
            if len(spots[plain(r[0])]) == 1 and specific(r[0]):
                if nm not in names:
                    names[nm] = (key, r)
                elif names[nm][0] != key:  # the same place on another wall too: the Grand Wall of GLAM wants to know
                    also.setdefault(nm, set()).add(key)
    longest = max((len(n.split()) for n in names), default=0)
    found = {}
    for item in news:
        t = WORDS.findall(item['t'])  # every run of words in the headline, looked up as a name (case kept: a name is capitalised)
        for nm in {' '.join(t[i:j]) for i in range(len(t)) for j in range(i + 1, min(len(t), i + longest) + 1)} & names.keys():
            key, (name, lat, lon, pid) = names[nm]
            p = found.setdefault(nm, {'w': key, 'name': name, 'lat': lat, 'lon': lon, **({'id': pid} if pid else {}), 'news': []})
            if all(i['t'] != item['t'] for i in p['news']):
                p['news'].append({k: item[k] for k in ('t', 'u', 'src', 'd')})
                if nm in also:
                    p['also'] = sorted(also[nm])
    for p in list(found.values()):  # "Tate" inside "Tate Modern": keep only the longer name when both match one headline
        if any(q is not p and p['name'] in q['name'] and {i['t'] for i in p['news']} <= {i['t'] for i in q['news']} for q in found.values()):
            found = {k: v for k, v in found.items() if v is not p}
    for p in found.values():
        p['news'].sort(key=lambda i: i['d'], reverse=True)
        p['news'] = p['news'][:5]
    return sorted(found.values(), key=lambda p: p['news'][0]['d'], reverse=True)


def main():
    walls = json.load(open(os.path.join(ROOT, 'walls.json')))['walls']
    news, seen = [], set()
    for w in walls:
        for it in (wall_file(w, 'news') or {}).get('items', []):
            if it['t'] not in seen:  # the same headline can be in two walls' news
                seen.add(it['t']); news.append(it)
    out = match(news, *places(walls))
    json.dump({'updated': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='minutes'), 'headlines': len(news), 'places': out},
              open(os.path.join(ROOT, 'data', 'news-places.json'), 'w'), ensure_ascii=False, indent=0)
    print(len(out), 'places in', len(news), 'headlines', file=sys.stderr)
    for p in out:
        print(p['w'], '|', p['name'], '|', p['news'][0]['t'], file=sys.stderr)


if __name__ == '__main__':
    by = {'museums': [('Rijksmuseum', 52.36, 4.89, 'rijks'), ('National Museum', 28.6, 77.2, None), ('Louvre Abu Dhabi', 24.53, 54.4, None)],
          'archives': [('Louvre Abu Dhabi', 24.53, 54.4, None), ('Jaipur House', 26.9, 75.8, None), ('Jaipur House', 28.6, 77.2, None)], 'galleries': [('Tate Modern', 51.5, -0.1, None)]}
    got = match([{'t': 'Rijksmuseum opens new wing at the National Museum', 'u': 'u', 'src': 's', 'd': '2026-12-01'},
                 {'t': 'Louvre Abu Dhabi: more visitors', 'u': 'u', 'src': 's', 'd': '2026-12-02'},
                 {'t': 'tate modern in lower case, Jaipur House sold', 'u': 'u', 'src': 's', 'd': '2026-12-03'},
                 {'t': 'Showcase in Florence: Charminar tiles', 'u': 'u', 'src': 's', 'd': '2026-11-30'}],
                {**by, 'heritage': [('Showcase', 1, 1, None), ('Florence', 2, 2, None), *[(f'Showcase {i}', i, 0, None) for i in range(3)], ('Charminar', 17.36, 78.47, None)]}, {'Florence'})
    # Louvre is on two walls but one place; lower case is not a name; Jaipur House is two places
    assert [p['name'] for p in got] == ['Louvre Abu Dhabi', 'Rijksmuseum', 'Charminar'] and got[0]['also'] == ['archives'] and got[1]['id'] == 'rijks' and got[0]['w'] == 'museums', got
    main()
