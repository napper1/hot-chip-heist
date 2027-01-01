# Hot Chip Heist

Fly a seagull around central Sydney and steal seventeen packets of hot chips.

## Play

Play it at https://napper1.github.io/hot-chip-heist/, or run it locally:

    python3 -m http.server 8137 --bind 127.0.0.1 --directory game

Then open http://localhost:8137.

Joggers run four real routes along the harbour: the foreshore from Woolloomooloo to Circular Quay, The Rocks, Darling Harbour and Blackwattle Bay. The map shows each one.

Drop a poo with `F` or the Splat button. It keeps the gull's speed as it falls, so aim ahead of the joggers. You start with two, and each packet of chips gives you five more.

"Secret Sydney" in the menu holds five quests. Each gives a clue, with no beam and no arrow, only a smell that gets stronger as you get closer. Hints arrive every two minutes, then a search circle on the map. Finding the chips earns a postcard about a real hidden place. Nothing depends on sound.

Keyboard controls are listed in the menu. On a touchscreen, drag anywhere to steer and hold the Flap and Dive buttons. "Pick a spot" in the menu (or `T`) opens a map to start flying from anywhere.

On a phone you can install it: Share, then Add to Home Screen on iPhone, or the install option in Android Chrome's menu. After one visit it also works offline.

## Rebuild the city

`raw/` holds the OpenStreetMap downloads, the Overpass queries that made them, and elevation tiles in `raw/terrain/`.

    uv run --no-project --python 3.12 --with shapely --with numpy --with pillow --with scipy python tools/build_city.py raw game/data/city.json

## Where to tune things

- Flight feel: constants at the top of `game/js/bird.js`, and `update()`
- The gull's shape and colours: `game/js/gull.js`
- Touch steering: `game/js/touch.js`
- Chip locations: `game/js/chips.js`
- Quests: clues, hints and postcards in `game/js/secrets.js`, and smell distances in `game/js/quest.js`
- Secret places: `angel-place.js`, `foundation-park.js`, `lavender-bay.js`, `elizabeth-bay.js` and `chinese-garden.js` in `game/js/`, built on `hideout.js`
- Poo: ammo and splats in `game/js/poo.js`, and how joggers react in `game/js/running.js`
- Thermals: `game/js/thermals.js`
- Grass: `game/js/grass.js`
- Running routes: the stops in `tools/routes.py` (then rebuild the city), and the joggers in `game/js/running.js`
- Pyrmont Bridge, its opening times and the boats: `game/js/pyrmont.js`
- Harbour Bridge, its traffic, trains and walkers: `game/js/harbour-bridge.js`
- Opera House sails: `game/js/opera-sails.js`
- Opera House layout and podium, Anzac Bridge, Sydney Tower: `game/js/landmarks.js`

Map data © OpenStreetMap contributors, ODbL. Elevation from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/): Australia terrain data © Commonwealth of Australia (Geoscience Australia), with SRTM and GMTED2010 data courtesy of the U.S. Geological Survey ([full credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)). Three.js is MIT licensed.

OpenStreetMap has few buildings for central Glebe, so `build_city.py` fills its empty residential streets with about 1,900 invented terraces (`INFILL_AREA`).

The elevation data mistakes towers for hills, so `terrain.py` ignores it in the city centre (`CITY_CENTRE`) and fills the ground in from the harbour, parks and streets around it. Hill heights are approximate, and small cliffs are smoothed.
