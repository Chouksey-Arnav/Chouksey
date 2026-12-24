"""Builds src/lib/foods.data.json from scripts/foods.txt and USDA SR Legacy CSVs.
Usage: python3 scripts/build-foods.py <unzipped SR Legacy folder>
Rows starting "=" are not in USDA SR; their values are hand-entered approximations of
Indian food composition tables and are marked approx in the output."""
import csv, json, sys, pathlib
root = pathlib.Path(sys.argv[1]); here = pathlib.Path(__file__).parent
N = [("1008","kcal"),("1003","protein"),("1079","fibre"),("1089","iron"),("1087","calcium"),
     ("1162","vitC"),("1106","vitA"),("1190","folate"),("1178","b12"),("1095","zinc")]
foods = [(r["fdc_id"], r["description"]) for r in csv.DictReader(open(root/"food.csv", encoding="utf-8"))]
rows, want, bad = [], {}, []
for line in open(here/"foods.txt", encoding="utf-8"):
    line = line.rstrip("\n")
    if not line or line.startswith("#"): continue
    key,label,group,flags,aliases,src = line.split("|")
    fl = [f for f in flags.split(",") if f]
    f = dict(key=key,label=label,group=group,allergens=[x[2:] for x in fl if x.startswith("a:")],
             nonveg="nonveg" in fl, egg="egg" in fl, aliases=aliases.split(","))
    if src.startswith("="):
        f.update(per100=dict(zip([n for _,n in N], map(float, src[1:].split(",")))), approx=True, source="IFCT-style approximation")
    else:
        hits = sorted((d,i) for i,d in foods if d.lower().startswith(src.lower()))
        if not hits: bad.append((key,src)); continue
        exact = [h for h in hits if h[0].lower()==src.lower()]
        d,i = (exact or sorted(hits,key=lambda h:len(h[0])))[0]
        f.update(per100=None, approx=False, source=d); want.setdefault(i,[]).append(f)
    rows.append(f)
if bad: sys.exit(f"no USDA match: {bad}")
ids = dict(N); vals = {}
with open(root/"food_nutrient.csv", encoding="utf-8") as fh:
    for r in csv.DictReader(fh):
        if r["fdc_id"] in want and r["nutrient_id"] in ids:
            vals.setdefault(r["fdc_id"],{})[ids[r["nutrient_id"]]] = round(float(r["amount"]),2)
for i,fs in want.items():
    miss = [n for _,n in N if n not in vals.get(i,{})]
    if miss: print("missing→0", fs[0]["key"], miss)
    for f in fs: f["per100"] = {n: vals.get(i,{}).get(n,0) for _,n in N}
out = here.parent/"src/lib/foods.data.json"; out.parent.mkdir(parents=True,exist_ok=True)
out.write_text("[\n"+",\n".join(json.dumps(f,ensure_ascii=False) for f in rows)+"\n]\n",encoding="utf-8")
for f in rows: print(f["key"],"→",f["source"],list(f["per100"].values()))
