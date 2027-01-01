# Hot Chip Heist

Fly a seagull around central Sydney and steal seventeen packets of hot chips.

## Play

Play it at https://napper1.github.io/hot-chip-heist/, or run it locally:

    python3 -m http.server 8137 --bind 127.0.0.1 --directory game

Then open http://localhost:8137.

Keyboard controls are listed in the menu. On a touchscreen, drag anywhere to steer and hold the Flap and Dive buttons. "Pick a spot" in the menu (or `T`) opens a map to start flying from anywhere.

## Rebuild the city

`raw/` holds the OpenStreetMap downloads and the Overpass queries that made them.

    uv run --no-project --python 3.12 --with shapely python tools/build_city.py raw game/data/city.json

## Where to tune things

- Flight feel: constants at the top of `game/js/bird.js`, and `update()`
- Touch steering: `game/js/touch.js`
- Chip locations: `game/js/chips.js`
- Thermals: `game/js/thermals.js`
- Opera House, Harbour Bridge, Anzac Bridge, Sydney Tower: `game/js/landmarks.js`

Map data © OpenStreetMap contributors, ODbL. Three.js is MIT licensed.

OpenStreetMap has few buildings for central Glebe, so `build_city.py` fills its empty residential streets with about 1,900 invented terraces (`INFILL_AREA`).
