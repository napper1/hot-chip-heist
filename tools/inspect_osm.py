import json, sys, collections
els = json.load(open(sys.argv[1]))["elements"]
print(len(els), collections.Counter(e["type"] for e in els))
keys = ("building", "building:part", "natural", "leisure", "highway")
print(collections.Counter(next((k for k in keys if k in e.get("tags", {})), "?") for e in els))
b = [e for e in els if "building" in e["tags"]]
print("h", sum("height" in e["tags"] for e in b), "lv", sum("building:levels" in e["tags"] for e in b), "of", len(b))
for e in els:
    t = e["tags"]
    if t.get("natural") == "coastline":
        g = e["geometry"]; print("coast", e["id"], len(g), g[0], g[-1], t.get("name"), t.get("place"))
    if any(s in t.get("name", "") for s in ("Opera House", "Harbour Bridge", "Sydney Tower", "Crown Syd", "Fort Denison")):
        print(e["type"], e["id"], e.get("bounds"), t)
