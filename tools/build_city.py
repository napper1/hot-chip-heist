"""Convert raw OpenStreetMap JSON into compact game data, in metres around Circular Quay."""
import json
import math
import random
import re
import sys
from pathlib import Path

from shapely import STRtree, make_valid
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, unary_union

from routes import plan_routes
from terrain import CELL, Terrain, shore_cells

RAW_DIR = Path(sys.argv[1])
OUTPUT_PATH = Path(sys.argv[2])
LAT0 = -33.86
LON0 = 151.213
METRES_PER_LAT = 110922
METRES_PER_LON = 111320 * math.cos(math.radians(LAT0))
HARBOUR_ID = 1252425
OPERA_HOUSE_ID = 9596872
# The Harbour Bridge's pylons and northern approach piers are modelled by hand.
PYLON_PART_IDS = {142518160, 142518161, 142518162, 142518163}
HARBOUR_BRIDGE_PIER_IDS = {
    156584778, 156584782, 156584787, 156584791, 156584795, 156584800, 156584805, 156584811, 156584815,
}
HARBOUR_BRIDGE_PART_IDS = PYLON_PART_IDS | HARBOUR_BRIDGE_PIER_IDS
MODELLED_IDS = {OPERA_HOUSE_ID, 156584774, 382401361, 1169740767, 1169740768, 197801072}
TOWER_LOCATION = {"lon": 151.20895, "lat": -33.8705}
ROAD_WIDTHS = {"motorway": 15, "trunk": 14, "primary": 13, "secondary": 11, "tertiary": 10, "pedestrian": 6}
# The Harbour Bridge and its approaches are modelled by hand, so mapped roads along them are skipped.
HARBOUR_BRIDGE_ROUTE = [
    (151.206, -33.8608), (151.20675, -33.8586), (151.20776, -33.85695), (151.20926, -33.85454),
    (151.21209, -33.85003), (151.21262, -33.8475), (151.2122, -33.8463), (151.21195, -33.8455),
]
# The middle of the modelled deck, from its southern landing to its northern one.
HARBOUR_BRIDGE_COURSE = [
    (-647.74, 88.43), (-641.75, 29.5), (-630.79, -32.48), (-607.21, -99.14), (-579.28, -159.02),
    (-531.09, -251.18), (-438.41, -428.4), (-345.73, -605.63), (-253.05, -782.86), (-160.37, -960.09),
    (-77.4, -1119.83), (-58.23, -1165.11), (-42.51, -1217.82), (-34.37, -1272.24), (-31.16, -1325.86),
    (-36.22, -1391.7), (-53.65, -1466.27), (-72.98, -1535.06), (-92.3, -1603.84),
]
HARBOUR_BRIDGE_HALF_WIDTH = 24.4
# Every step of the grand staircase is mapped, from the forecourt up to the podium.
OPERA_STEP_IDS = range(1574169105, 1574169135)
# Inland edge of the flat paving from Circular Quay to the Opera House; parks and water are cut out of it.
FORECOURT_REGION = [
    (40, -165), (52, -150), (70, -146), (86, -152), (100, -172), (118, -160), (157, -180),
    (215, -165), (250, -176), (262, -190), (290, -440), (60, -440),
]
# Pyrmont Bridge is modelled by hand, along with its control cabin, stair roofs and link to the wharf.
PYRMONT_BRIDGE_IDS = {143655273, 275155409, 369957949, 826091625, 1314141495, 1314141496}
PYRMONT_BRIDGE_ENDS = [(-1325.8, 1136.5), (-957.5, 1211.9)]
BRIDGE_LAYER_HEIGHT = 6
BRIDGE_SLOPE = 0.1
ANZAC_IDS = {847868257, 847868258}
ANZAC_HEIGHT = 30
ANZAC_SLOPE = 0.14
# OpenStreetMap has few buildings here, so empty streets are filled with invented terraces.
INFILL_AREA = {"west": 151.1765, "east": 151.1935, "south": -33.8868, "north": -33.8725}
BOARDWALK_WIDTH = 6
LOW_RISE = {"house", "terrace", "detached", "semidetached_house", "garage", "shed", "hut", "roof"}


def project(point: dict) -> tuple[float, float]:
    return (point["lon"] - LON0) * METRES_PER_LON, -(point["lat"] - LAT0) * METRES_PER_LAT


def unproject(x: float, z: float) -> tuple[float, float]:
    return x / METRES_PER_LON + LON0, -z / METRES_PER_LAT + LAT0


def polygons_in(geometry) -> list[Polygon]:
    if geometry.geom_type == "Polygon":
        return [geometry]
    return [part for child in getattr(geometry, "geoms", []) for part in polygons_in(child)]


def element_polygons(element: dict) -> list[Polygon]:
    if element["type"] == "way":
        points = [project(p) for p in element["geometry"]]
        if len(points) < 4:
            return []
        return polygons_in(make_valid(Polygon(points)))
    rings = {"outer": [], "inner": []}
    for member in element.get("members", []):
        line = [project(p) for p in member.get("geometry", []) if p]
        if len(line) > 1:
            rings["inner" if member["role"] == "inner" else "outer"].append(LineString(line))
    outer = unary_union(list(polygonize(unary_union(rings["outer"]))))
    inner = unary_union(list(polygonize(unary_union(rings["inner"]))))
    return polygons_in(outer.difference(inner))


def number(text: str | None) -> float | None:
    match = re.match(r"\s*(\d+(\.\d+)?)", text or "")
    return float(match.group(1)) if match else None


def building_height(tags: dict, area: float, rng: random.Random) -> float:
    levels = number(tags.get("building:levels"))
    if height := number(tags.get("height")):
        return height
    if levels:
        return levels * (3.8 if levels > 12 else 3.3) + 1.5
    if tags.get("building") in LOW_RISE or area < 150:
        return rng.uniform(5, 8)
    return rng.uniform(9, 15)


def flat(ring) -> list[float]:
    return [round(value, 2) for point in list(ring.coords)[:-1] for value in point]


def node_key(point: dict) -> tuple[float, float]:
    return point["lon"], point["lat"]


def deck_height(element: dict) -> float:
    if element["id"] in ANZAC_IDS:
        return ANZAC_HEIGHT
    return max(1, number(element["tags"].get("layer")) or 1) * BRIDGE_LAYER_HEIGHT


def elevated_points(element: dict, end_heights: dict) -> list[float]:
    """Ramp from each end of a bridge to its deck height, as flat x, height, z values over the terrain."""
    line = LineString([project(p) for p in element["geometry"]])
    deck = deck_height(element)
    slope = ANZAC_SLOPE if element["id"] in ANZAC_IDS else BRIDGE_SLOPE
    start = end_heights[node_key(element["geometry"][0])]
    end = end_heights[node_key(element["geometry"][-1])]
    start_ramp = abs(start - deck) / slope
    end_ramp = abs(end - deck) / slope
    steps = max(1, math.ceil(line.length / 15))
    start_ground = terrain.at(*line.coords[0])
    end_ground = terrain.at(*line.coords[-1])
    values = []
    for i in range(steps + 1):
        travelled = line.length * i / steps
        remaining = max(0, line.length - travelled)
        if start_ramp + end_ramp > line.length:
            height = start + (end - start) * i / steps
        elif travelled < start_ramp:
            height = start + (deck - start) * travelled / start_ramp
        elif remaining < end_ramp:
            height = end + (deck - end) * remaining / end_ramp
        else:
            height = deck
        point = line.interpolate(travelled)
        level = start_ground + (end_ground - start_ground) * i / steps
        if element["id"] in ANZAC_IDS:
            # The deck is a fixed height above the harbour, so the hills fade out up each ramp.
            ramp_foot = start if travelled < remaining else end
            height += level * (deck - height) / (deck - ramp_foot)
        else:
            height += max(level, terrain.at(point.x, point.y))
        values.extend([round(point.x, 1), round(height, 1), round(point.y, 1)])
    return values


def rings(polygon: Polygon) -> list[list[float]]:
    return [flat(polygon.exterior), *(flat(hole) for hole in polygon.interiors)]


main = json.loads((RAW_DIR / "sydney.json").read_text())["elements"]
relations = json.loads((RAW_DIR / "rels.json").read_text())["elements"]
paths = json.loads((RAW_DIR / "paths.json").read_text())["elements"]
elements = [e for e in main if e["type"] == "way"] + relations
rng = random.Random(7)

west, south = project({"lon": 151.174, "lat": -33.891})
east, north = project({"lon": 151.240, "lat": -33.838})
area_box = box(west, north, east, south)
harbour = unary_union(element_polygons(next(e for e in relations if e["id"] == HARBOUR_ID)))
land = area_box.difference(harbour).simplify(0.4)

harbour_bridge = LineString([project({"lon": lon, "lat": lat}) for lon, lat in HARBOUR_BRIDGE_ROUTE]).buffer(45)

footprints = []
bridges = []
parts = []
parks = []
roads = []
opera_base = []
opera_steps = []
for element in elements:
    tags = element["tags"]
    if element["id"] == OPERA_HOUSE_ID:
        opera_base = [rings(p) for p in element_polygons(element)]
    if element["id"] in OPERA_STEP_IDS:
        opera_steps.append([project(p) for p in element["geometry"]][:-1])
        continue
    if element["id"] in MODELLED_IDS or element["id"] == HARBOUR_ID:
        continue
    if "building" in tags or "building:part" in tags:
        target = parts if "building:part" in tags else footprints
        target.extend((p, tags, element["id"]) for p in element_polygons(element) if p.area > 12)
    elif "leisure" in tags:
        parks.extend(element_polygons(element))
    elif "highway" in tags and tags.get("tunnel") in (None, "no") and "Bradfield" not in tags.get("name", ""):
        if tags.get("bridge") not in (None, "no"):
            route = LineString([project(p) for p in element["geometry"]])
            if route.intersection(harbour_bridge).length < route.length * 0.8:
                bridges.append(element)
            continue
        line = LineString([project(p) for p in element["geometry"]]).simplify(0.5)
        for piece in getattr(line.intersection(land), "geoms", [line.intersection(land)]):
            if piece.geom_type == "LineString" and piece.length > 2:
                points = [round(v, 1) for point in piece.coords for v in point]
                roads.append([ROAD_WIDTHS.get(tags["highway"].replace("_link", ""), 8), points])

# A bridge end that meets any ground-level road comes down to the ground.
ground_nodes = {
    node_key(p)
    for e in main
    if "highway" in e["tags"] and e["tags"].get("bridge") in (None, "no")
    for p in e["geometry"]
}
bridge_nodes = {}
for bridge in bridges:
    for point in bridge["geometry"]:
        bridge_nodes.setdefault(node_key(point), []).append(min(deck_height(bridge), 3 * BRIDGE_LAYER_HEIGHT))
end_heights = {
    key: 0 if key in ground_nodes or len(heights) == 1 else min(heights) for key, heights in bridge_nodes.items()
}
park_area = unary_union(parks).intersection(land).simplify(0.5)

opera_polygon = Polygon([(x, z) for x, z in zip(opera_base[0][0][::2], opera_base[0][0][1::2])])
forecourt = max(polygons_in(Polygon(FORECOURT_REGION).intersection(land).difference(park_area)), key=lambda p: p.area)
open_roads = []
for width, points in roads:
    line = LineString(list(zip(points[::2], points[1::2]))).difference(forecourt)
    for piece in getattr(line, "geoms", [line]):
        if piece.length > 2:
            open_roads.append([width, [round(v, 1) for point in piece.coords for v in point]])
roads = open_roads



def step_ends(step: list, side: int) -> list[tuple[float, float]]:
    """The front and back corners at the west (1) or east (-1) end of a step."""
    return sorted(sorted(step, key=lambda p: p[0] * side)[:2], key=lambda p: -p[1])


front_west, front_east = (step_ends(opera_steps[0], side)[0] for side in (1, -1))
back_west, back_east = (step_ends(opera_steps[-1], side)[1] for side in (1, -1))
step_corners = [front_west, front_east, back_east, back_west]
part_tree = STRtree([p for p, _, _ in parts])
buildings = []
for polygon, tags, element_id in footprints + parts:
    if opera_polygon.contains(polygon.centroid) or not area_box.contains(polygon.centroid):
        continue
    is_part = "building:part" in tags
    if not is_part:
        covering_parts = [parts[i][0] for i in part_tree.query(polygon)]
        if covering_parts and unary_union(covering_parts).intersection(polygon).area > polygon.area * 0.6:
            continue
    height = building_height(tags, polygon.area, rng)
    if element_id in PYRMONT_BRIDGE_IDS:
        continue
    base = number(tags.get("min_height")) or (number(tags.get("building:min_level")) or 0) * 3.3
    if element_id in PYLON_PART_IDS:
        base = 0
    # Umbrellas and awnings, which would otherwise turn into houses.
    if tags.get("building") == "roof" and forecourt.distance(polygon) < 15:
        continue
    if height > 100 and polygon.centroid.distance(Point(project(TOWER_LOCATION))) < 25:
        continue
    if base >= height:
        base = 0
    # Overlapping footprints get slightly different insets so their faces never coincide.
    inset = (len(buildings) % 7) * 0.08
    for piece in polygons_in(polygon.simplify(0.4).buffer(-inset, join_style="mitre")):
        buildings.append([round(height - inset, 2), round(base, 1), rings(piece), element_id in HARBOUR_BRIDGE_PART_IDS])

terrain = Terrain(
    RAW_DIR / "terrain",
    unproject,
    METRES_PER_LON,
    area_box.bounds,
    polygons_in(land),
    [(Polygon(list(zip(r[0][::2], r[0][1::2]))), height) for height, _, r, _ in buildings],
    opera_polygon,
)
terrain.flatten(forecourt.buffer(-7))
elevated = [
    [ROAD_WIDTHS.get(b["tags"]["highway"].replace("_link", ""), 8), elevated_points(b, end_heights)] for b in bridges
]

infill_west, infill_south = project({"lon": INFILL_AREA["west"], "lat": INFILL_AREA["south"]})
infill_east, infill_north = project({"lon": INFILL_AREA["east"], "lat": INFILL_AREA["north"]})
infill_box = box(infill_west, infill_north, infill_east, infill_south)
mapped_tree = STRtree([p for p, _, _ in footprints])
nearby_roads = [
    LineString(list(zip(points[::2], points[1::2]))).buffer(width / 2 + 1.5)
    for width, points in roads
]
road_tree = STRtree(nearby_roads)
bridge_tree = STRtree([LineString(list(zip(p[::3], p[2::3]))).buffer(w / 2 + 3) for w, p in elevated])
infill = []
infill_cells = {}
for element in main:
    if element["tags"].get("highway") != "residential":
        continue
    street = LineString([project(p) for p in element["geometry"]])
    if not street.intersects(infill_box):
        continue
    for side in (-1, 1):
        travelled = 4.0
        height = rng.uniform(6.5, 8.5)
        while travelled < street.length - 4:
            frontage = rng.uniform(5.5, 7.5)
            start = street.interpolate(travelled)
            end = street.interpolate(travelled + frontage)
            travelled += frontage
            length = start.distance(end)
            if length < 4:
                continue
            ux, uz = (end.x - start.x) / length, (end.y - start.y) / length
            nx, nz = -uz * side, ux * side
            front, back = 7.5, rng.uniform(18, 22)
            house = Polygon([
                (start.x + nx * front, start.y + nz * front),
                (end.x + nx * front, end.y + nz * front),
                (end.x + nx * back, end.y + nz * back),
                (start.x + nx * back, start.y + nz * back),
            ])
            cell = (int(house.centroid.x // 30), int(house.centroid.y // 30))
            neighbours = [h for i in range(-1, 2) for j in range(-1, 2)
                          for h in infill_cells.get((cell[0] + i, cell[1] + j), [])]
            is_blocked = (
                not infill_box.contains(house)
                or not land.contains(house)
                or house.intersects(park_area)
                or len(mapped_tree.query(house, predicate="dwithin", distance=5))
                or len(road_tree.query(house, predicate="intersects"))
                or len(bridge_tree.query(house, predicate="intersects"))
                or any(house.intersection(h).area > 1 for h in neighbours)
            )
            if is_blocked:
                height = rng.uniform(6.5, 8.5)
                continue
            infill_cells.setdefault(cell, []).append(house)
            infill.append(house)
            buildings.append([round(height, 2), 0, [flat(house.exterior)], False])

running_routes = plan_routes([e for e in main + paths if e["type"] == "way"], project)
running_space = unary_union([route.buffer(BOARDWALK_WIDTH / 2) for route in running_routes.values()])
boardwalks = [p for p in polygons_in(running_space.difference(land)) if p.area > 1]

# The ferry wharves are mapped over the promenade, so their buildings are cut back to let runners past.
for building in buildings:
    outline = building[2][0]
    shape = Polygon(list(zip(outline[::2], outline[1::2])))
    if any(route.intersects(shape) for route in running_routes.values()):
        building[2] = rings(max(polygons_in(shape.difference(running_space)), key=lambda p: p.area))

# Roofs that overhang the Harbour Bridge's approaches are trimmed back to the edge of the deck.
harbour_bridge_deck = LineString(HARBOUR_BRIDGE_COURSE).buffer(HARBOUR_BRIDGE_HALF_WIDTH + 1.5, cap_style="flat")
for building in buildings:
    outline = building[2][0]
    shape = Polygon(list(zip(outline[::2], outline[1::2])))
    if building[3] or not harbour_bridge_deck.intersects(shape):
        continue
    remains = max(polygons_in(shape.difference(harbour_bridge_deck)), key=lambda p: p.area)
    if remains.area < 12:
        building[3] = True
    else:
        building[2] = rings(remains)


def clear_of_deck(points: list[float]) -> list[float]:
    """Cuts a mapped road short where the modelled Harbour Bridge takes over."""
    taken = harbour_bridge_deck.buffer(4)
    spots = [points[i : i + 3] for i in range(0, len(points), 3)]
    return [value for x, y, z in spots if not taken.contains(Point(x, z)) for value in (x, y, z)]


park_polygons = [p for p in polygons_in(park_area) if p.area > 60]
blocked = STRtree([p for p, _, _ in footprints])
trees = []
for park in park_polygons:
    min_x, min_z, max_x, max_z = park.bounds
    for _ in range(int((max_x - min_x) * (max_z - min_z) / 190)):
        point = Point(rng.uniform(min_x, max_x), rng.uniform(min_z, max_z))
        if park.contains(point) and not running_space.contains(point) and not any(
            len(obstacles.query(point, predicate="within")) for obstacles in (blocked, road_tree, bridge_tree)
        ):
            trees.append([round(point.x, 1), round(point.y, 1)])

footprint_tree = STRtree([p for p, _, _ in footprints])


def ground_under(building: list) -> list[float]:
    """The level a building's height counts from, and the lowest ground its walls must reach."""
    height, _, (outline, *_), _ = building
    shape = Polygon(list(zip(outline[::2], outline[1::2])))
    # Parts of one building share its level, so stacked parts still line up.
    hosts = footprint_tree.query(shape.representative_point(), predicate="within")
    host = max((footprints[i][0] for i in hosts), key=lambda p: p.area, default=shape)
    levels = [terrain.at(x, z) for x, z in host.exterior.coords]
    own_levels = [terrain.at(x, z) for x, z in shape.exterior.coords]
    level = sum(levels) / len(levels)
    if height < 15:
        level = max(level, max(own_levels) + 3 - height)
    return [round(level, 1), round(min(own_levels), 1)]


land_polygons = [p for p in polygons_in(land) if p.area > 30]
cells, shore_pieces = shore_cells(terrain, unary_union(land_polygons))
city = {
    "bounds": [round(v) for v in area_box.bounds],
    "terrain": {
        "west": terrain.west,
        "north": terrain.north,
        "cell": CELL,
        "columns": terrain.columns,
        "decimetres": [round(h * 10) for h in terrain.heights.flat],
        "cells": cells,
        "shore": [rings(p) for piece in shore_pieces for p in polygons_in(piece) if p.area > 0.05],
    },
    "land": [rings(p) for p in land_polygons],
    "parks": [rings(p) for p in park_polygons],
    "roads": roads,
    "elevated": [
        [width, points]
        for (width, mapped), b in zip(elevated, bridges)
        if b["id"] not in PYRMONT_BRIDGE_IDS and len(points := clear_of_deck(mapped)) > 3
    ],
    "harbourBridge": [v for spot in HARBOUR_BRIDGE_COURSE for v in spot],
    "pyrmontBridge": [v for end in PYRMONT_BRIDGE_ENDS for v in end],
    "buildings": [[*b[:3], *ground_under(b)] for b in buildings if not b[3]],
    "operaBase": opera_base,
    "operaSteps": {"corners": [round(v, 2) for corner in step_corners for v in corner], "count": len(opera_steps)},
    "forecourt": rings(forecourt.difference(opera_polygon.buffer(-1))),
    "trees": trees,
    "runs": [
        {"name": name, "points": [round(v, 1) for point in route.coords for v in point]}
        for name, route in running_routes.items()
    ],
    "boardwalks": [rings(p) for p in boardwalks],
}
OUTPUT_PATH.write_text(json.dumps(city, separators=(",", ":")))
print("invented terraces:", len(infill))
print("running routes:", {name: f"{route.length / 1000:.1f} km" for name, route in running_routes.items()})
print({k: len(v) for k, v in city.items()}, OUTPUT_PATH.stat().st_size, "land share", round(land.area / area_box.area, 2))
