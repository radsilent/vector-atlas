# Rebuild functions/lib/us-places.js from the Census Gazetteer places file:
#   curl -O https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2025_Gazetteer/2025_Gaz_place_national.zip
#   unzip 2025_Gaz_place_national.zip && python3 scripts/build-us-places.py 2025_Gaz_place_national.txt functions/lib/us-places.js
import sys, re, csv
src, out = sys.argv[1], sys.argv[2]
SUFFIX = re.compile(r'\s+(city and borough|consolidated government \(balance\)|metropolitan government \(balance\)|unified government \(balance\)|metro government \(balance\)|urban county|city|town|village|borough|CDP|municipality|comunidad|zona urbana|plantation|township|corporation)$', re.I)
best = {}
with open(src, encoding='utf-8') as f:
    for r in csv.DictReader(f, delimiter='|'):
        r = {k.strip(): (v or '').strip() for k, v in r.items()}
        name = SUFFIX.sub('', r['NAME']).strip()
        name = re.sub(r'\s*\(.*?\)\s*$', '', name).strip()
        if not name or '|' in name: continue
        st = r['USPS']; lat = float(r['INTPTLAT']); lon = float(r['INTPTLONG'])
        inc = r['FUNCSTAT'] == 'A'; land = float(r['ALAND'] or 0)
        k = (st, name.lower())
        score = (inc, land)
        if k not in best or score > best[k][0]:
            best[k] = (score, st, name, lat, lon, int(land / 1e6))
rows = sorted(best.values(), key=lambda x: (x[1], x[2]))
lines = [f"{st}|{name}|{lat:.4f}|{lon:.4f}|{km2}|{1 if score[0] else 0}" for score, st, name, lat, lon, km2 in rows]
with open(out, 'w', encoding='utf-8') as f:
    f.write("// US places (cities, towns, villages, CDPs) with internal point coordinates.\n")
    f.write("// Source: US Census Bureau, 2025 Gazetteer Files, Places (public domain).\n")
    f.write("// Each line: state|name|lat|lon|land km2|incorporated(1/0). Generated; do not edit by hand.\n")
    f.write("export const US_PLACES = `" + "\n".join(lines).replace('`', "'") + "`;\n")
print(len(lines), 'places')
