"""Plan running routes along the mapped footpaths, steps and quiet streets."""
import heapq
import math

from shapely.geometry import LineString

# Each route visits these places in order, taking real paths between them.
ROUTES = {
    "Harbour foreshore": [
        (151.22043, -33.8692), (151.22259, -33.8597), (151.21689, -33.86204), (151.21563, -33.85847),
        (151.21519, -33.85615), (151.21271, -33.86), (151.211, -33.86117), (151.20968, -33.85952),
    ],
    "The Rocks": [
        (151.20968, -33.85952), (151.20935, -33.85748), (151.20918, -33.85639), (151.21023, -33.85561),
        (151.21004, -33.85501), (151.20968, -33.85429), (151.20838, -33.85393), (151.20536, -33.85693),
        (151.20358, -33.85712), (151.20377, -33.85844), (151.20879, -33.85929), (151.20968, -33.85952),
    ],
    "Darling Harbour": [
        (151.20358, -33.85712), (151.20218, -33.85612), (151.20053, -33.85603), (151.20029, -33.85775),
        (151.2011, -33.85872), (151.20108, -33.86378), (151.20134, -33.86585), (151.20246, -33.87036),
        (151.20173, -33.87287), (151.20039, -33.87344), (151.19935, -33.87047), (151.19926, -33.87024),
        (151.19919, -33.86915), (151.19792, -33.86815), (151.19601, -33.86757), (151.19335, -33.86399),
        (151.19197, -33.86346),
    ],
    "Blackwattle Bay": [
        (151.19197, -33.86346), (151.19086, -33.86392), (151.19172, -33.86543), (151.19, -33.8655),
        (151.18716, -33.86829), (151.19172, -33.87072), (151.19189, -33.87323), (151.18936, -33.87571),
        (151.18828, -33.87416), (151.18751, -33.87337), (151.18399, -33.87144), (151.18064, -33.87134),
        (151.17694, -33.87394), (151.17557, -33.87251),
    ],
}
# Runners put up with this much extra distance to avoid each kind of way.
EFFORT = {"footway": 1, "cycleway": 1, "path": 1, "pedestrian": 1.1, "living_street": 1.2, "steps": 2}
STREET_EFFORT = 1.7
# Wobbles in the mapped paths smaller than this are straightened.
SMALLEST_WOBBLE = 1
STREETS = {"residential", "unclassified", "tertiary", "secondary", "primary"}


def is_runnable(tags: dict) -> bool:
    is_open = tags.get("access") not in {"private", "no", "customers"} and tags.get("foot") != "no"
    is_outside = tags.get("tunnel") in (None, "no") and "indoor" not in tags
    is_ground_level = not tags.get("layer", "0").startswith("-") and tags.get("level", "0") == "0"
    return is_open and is_outside and is_ground_level


def build_graph(ways: list[dict], project) -> dict:
    graph = {}
    for way in ways:
        highway = way["tags"].get("highway")
        if (highway not in EFFORT and highway not in STREETS) or not is_runnable(way["tags"]):
            continue
        points = [project(p) for p in way["geometry"]]
        for a, b in zip(points, points[1:]):
            effort = math.dist(a, b) * EFFORT.get(highway, STREET_EFFORT)
            graph.setdefault(a, []).append((b, effort))
            graph.setdefault(b, []).append((a, effort))
    return main_network(graph)


def main_network(graph: dict) -> dict:
    """Drop paths that can't be reached from the rest of the city."""
    unseen = set(graph)
    largest = set()
    while unseen:
        pending = [unseen.pop()]
        network = set(pending)
        while pending:
            neighbours = {point for point, _ in graph[pending.pop()]} & unseen
            unseen -= neighbours
            network |= neighbours
            pending.extend(neighbours)
        largest = max(largest, network, key=len)
    return {point: graph[point] for point in largest}


def easiest_path(graph: dict, start: tuple, end: tuple) -> list[tuple[float, float]]:
    efforts = {start: 0}
    previous = {}
    queue = [(0, start)]
    while queue:
        effort, point = heapq.heappop(queue)
        if point == end:
            break
        if effort > efforts[point]:
            continue
        for neighbour, extra in graph[point]:
            if effort + extra < efforts.get(neighbour, math.inf):
                efforts[neighbour] = effort + extra
                previous[neighbour] = point
                heapq.heappush(queue, (effort + extra, neighbour))
    path = [end]
    while path[-1] != start:
        path.append(previous[path[-1]])
    return path[::-1]


def plan_routes(ways: list[dict], project) -> dict[str, LineString]:
    graph = build_graph(ways, project)
    routes = {}
    for name, places in ROUTES.items():
        stops = [project({"lon": lon, "lat": lat}) for lon, lat in places]
        nodes = [min(graph, key=lambda point: math.dist(point, stop)) for stop in stops]
        path = nodes[:1]
        for start, end in zip(nodes, nodes[1:]):
            for point in easiest_path(graph, start, end)[1:]:
                # Doubling straight back cancels out, so a stop just off the path leaves no spur.
                if path[-2:-1] == [point]:
                    path.pop()
                else:
                    path.append(point)
        routes[name] = smooth(LineString(path).simplify(SMALLEST_WOBBLE))
    return routes


def smooth(route: LineString) -> LineString:
    """Cut each corner twice, so runners curve through it."""
    points = list(route.coords)
    for _ in range(2):
        cut_points = [points[0]]
        for (ax, az), (bx, bz) in zip(points, points[1:]):
            share = min(0.25, 3 / math.dist((ax, az), (bx, bz)))
            cut_points.append((ax + (bx - ax) * share, az + (bz - az) * share))
            cut_points.append((bx - (bx - ax) * share, bz - (bz - az) * share))
        points = [*cut_points, points[-1]]
    return LineString(points).simplify(0.1)
