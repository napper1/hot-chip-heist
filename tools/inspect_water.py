import json, sys
for e in json.load(open(sys.argv[1]))["elements"]:
    t = e["tags"]
    if "natural" in t or "waterway" in t:
        print(e["type"], e["id"], t.get("natural"), t.get("name"), t.get("water"), len(e.get("geometry", e.get("members", []))), e.get("bounds"))
    elif "Harbour Bridge" in t.get("name", "") or "Bradfield" in t.get("name", ""):
        print(e["id"], t.get("name"), t.get("highway"), t.get("railway"), e["geometry"][0], e["geometry"][-1])
