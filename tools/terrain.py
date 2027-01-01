"""Turn elevation tiles into a smooth ground-height grid without the buildings."""
import math
import re
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage, sparse
from scipy.sparse.linalg import spsolve
from shapely.geometry import Polygon, box
from shapely.prepared import prep

ZOOM = 14
TILE_PIXELS = 256
CELL = 25
SHORE_HEIGHT = 3
TALL_BUILDING = 22
BUMP_WINDOW = 110
TOWER_SPREAD = 90
TOWER_SHARE = 0.03
# Towers here hide the streets, so the ground is filled in from the clean areas around them.
CITY_CENTRE = {"west": 151.2, "east": 151.2135, "south": -33.881, "north": -33.8598}


class Terrain:
    """Ground heights in metres above the shore, flat within each grid triangle."""

    def __init__(self, tile_dir: Path, unproject, metres_per_lon: float, bounds, land, buildings, flat_area):
        west, north, east, south = bounds
        self.west = math.floor(west / CELL) * CELL
        self.north = math.floor(north / CELL) * CELL
        self.columns = math.ceil((east - self.west) / CELL) + 1
        self.rows = math.ceil((south - self.north) / CELL) + 1
        self.tiles, self.first_tile = load_tiles(tile_dir)
        self.unproject = unproject
        self.metres_per_pixel = 360 / 2**ZOOM / TILE_PIXELS * metres_per_lon

        # Beyond the map counts as land, so hills carry on past its edge.
        is_land = (self.paint([(p, 1) for p in land]) > 0) | (self.paint([(box(*bounds), 1)]) == 0)
        is_tall = self.paint([(p, 1) for p, height in buildings if height > TALL_BUILDING]) > 0
        nearest_land = ndimage.distance_transform_edt(~is_land, return_distances=False, return_indices=True)
        surface = self.tiles[tuple(nearest_land)]
        # Opening removes bumps narrower than the window, which are mostly buildings.
        ground = ndimage.grey_opening(surface, round(BUMP_WINDOW / self.metres_per_pixel))
        towers = ndimage.gaussian_filter(is_tall.astype(float), TOWER_SPREAD / self.metres_per_pixel)
        ground = np.where(is_land, ground, SHORE_HEIGHT)
        ground = fill_from_edges(ground, is_land & self.city_centre() & (towers > TOWER_SHARE))
        ground = ground[tuple(nearest_land)]
        ground = ndimage.gaussian_filter(ground, 28 / self.metres_per_pixel)
        to_water = ndimage.distance_transform_edt(is_land) * self.metres_per_pixel
        ground = np.minimum(np.maximum(ground - SHORE_HEIGHT, 0), 0.5 + np.maximum(0, to_water - 10) * 0.3)
        to_flat = ndimage.distance_transform_edt(self.paint([(flat_area, 1)]) == 0) * self.metres_per_pixel
        ground = np.minimum(ground, np.maximum(0, to_flat - 40) * 0.2)

        xs = self.west + np.arange(self.columns) * CELL
        zs = self.north + np.arange(self.rows) * CELL
        px, py = self.pixel(*np.meshgrid(xs, zs))
        self.heights = np.round(ndimage.map_coordinates(ground, [py - 0.5, px - 0.5], order=1, mode="nearest"), 1)

    def flatten(self, area) -> None:
        """Bring the whole area down to shore level."""
        prepared = prep(area)
        for j in range(self.rows - 1):
            for i in range(self.columns - 1):
                x, z = self.west + i * CELL, self.north + j * CELL
                corners = [(x, z), (x + CELL, z), (x, z + CELL), (x + CELL, z + CELL)]
                for k in (0, 1):
                    if prepared.intersects(Polygon(corners[k : k + 3])):
                        for corner_x, corner_z in corners[k : k + 3]:
                            self.heights[round((corner_z - self.north) / CELL), round((corner_x - self.west) / CELL)] = 0

    def pixel(self, x, z):
        lon, lat = self.unproject(x, z)
        scale = 2**ZOOM * TILE_PIXELS
        px = (lon + 180) / 360 * scale - self.first_tile[0] * TILE_PIXELS
        py = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * scale - self.first_tile[1] * TILE_PIXELS
        return px, py

    def city_centre(self) -> np.ndarray:
        rows, columns = np.indices(self.tiles.shape)
        scale = 2**ZOOM * TILE_PIXELS
        lon = (columns + self.first_tile[0] * TILE_PIXELS) / scale * 360 - 180
        lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (rows + self.first_tile[1] * TILE_PIXELS) / scale))))
        edges = CITY_CENTRE
        return (lon > edges["west"]) & (lon < edges["east"]) & (lat > edges["south"]) & (lat < edges["north"])

    def paint(self, shapes) -> np.ndarray:
        image = Image.new("L", self.tiles.shape[::-1])
        draw = ImageDraw.Draw(image)
        for polygon, value in shapes:
            for ring, fill in [(polygon.exterior, value), *((hole, 0) for hole in polygon.interiors)]:
                px, py = self.pixel(*np.array(ring.coords).T)
                draw.polygon(list(zip(px, py)), fill=fill)
        return np.asarray(image)

    def at(self, x: float, z: float) -> float:
        column = min(max((x - self.west) / CELL, 0), self.columns - 1.001)
        row = min(max((z - self.north) / CELL, 0), self.rows - 1.001)
        i, j = int(column), int(row)
        u, v = column - i, row - j
        a, b = self.heights[j, i], self.heights[j, i + 1]
        c, d = self.heights[j + 1, i], self.heights[j + 1, i + 1]
        if u + v < 1:
            return float(a + (b - a) * u + (c - a) * v)
        return float(d + (c - d) * (1 - u) + (b - d) * (1 - v))


def shore_cells(terrain: Terrain, land) -> tuple[str, list]:
    """Mark each grid cell as water (0), land (1) or shore (2), and cut shore cells to the land outline."""
    prepared = prep(land)
    cells = []
    pieces = []
    for j in range(terrain.rows - 1):
        for i in range(terrain.columns - 1):
            x, z = terrain.west + i * CELL, terrain.north + j * CELL
            cell = box(x, z, x + CELL, z + CELL)
            if prepared.contains(cell):
                cells.append("1")
            elif prepared.intersects(cell):
                cells.append("2")
                corners = [(x, z), (x + CELL, z), (x, z + CELL), (x + CELL, z + CELL)]
                pieces.extend(land.intersection(Polygon(corners[k : k + 3])) for k in (0, 1))
            else:
                cells.append("0")
    return "".join(cells), pieces


def fill_from_edges(values: np.ndarray, unknown: np.ndarray) -> np.ndarray:
    """Stretch a smooth surface over the unknown cells, pinned to the known ones around them."""
    unknown = unknown.copy()
    unknown[[0, -1], :] = False
    unknown[:, [0, -1]] = False
    rows, columns = np.nonzero(unknown)
    index = np.full(values.shape, -1)
    index[rows, columns] = np.arange(len(rows))
    matrix = sparse.lil_matrix((len(rows), len(rows)))
    matrix.setdiag(4)
    target = np.zeros(len(rows))
    for dy, dx in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
        neighbour = index[rows + dy, columns + dx]
        inner = neighbour >= 0
        matrix[np.nonzero(inner)[0], neighbour[inner]] = -1
        target += np.where(inner, 0, values[rows + dy, columns + dx])
    filled = values.copy()
    filled[rows, columns] = spsolve(matrix.tocsc(), target)
    return filled


def load_tiles(tile_dir: Path) -> tuple[np.ndarray, tuple[int, int]]:
    tiles = {}
    for path in tile_dir.glob(f"{ZOOM}-*.png"):
        x, y = map(int, re.findall(r"\d+", path.stem)[1:])
        red, green, blue = np.asarray(Image.open(path).convert("RGB")).astype(float).transpose(2, 0, 1)
        tiles[x, y] = red * 256 + green + blue / 256 - 32768
    columns = sorted({x for x, _ in tiles})
    rows = sorted({y for _, y in tiles})
    return np.block([[tiles[x, y] for x in columns] for y in rows]), (columns[0], rows[0])
