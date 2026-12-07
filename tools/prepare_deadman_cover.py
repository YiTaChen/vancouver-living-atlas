"""Build the small Deadman Island cover mask from Metro Vancouver's LCC2020.tif.

From the repo root run: python tools/prepare_deadman_cover.py path/to/LCC2020.tif
Requires rasterio, pyproj, shapely. Source and licence are in DATA_SOURCES.md.
A majority of four samples per 12-metre cell avoids representing a single
overhanging pixel as a tree. Crown centres are illustrative, never a stem survey.
"""
import json
import math
import sys
from collections import Counter
from pathlib import Path

import rasterio
from pyproj import Transformer
from shapely.geometry import Point, shape

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'public/data'
MX = 111320 * math.cos(math.radians(49.286))
X0, Z0, STEP, WIDTH, HEIGHT = 216, -1176, 12, 28, 30

def lonlat(x, z):
    return x / MX - 123.128, 49.286 - z / 111320

def features(name):
    return json.loads((DATA / name).read_text())['features']

land = shape(features('land.geojson')[0]['geometry'])
# Crop the island up to the narrow neck on the 2002 City shoreline. All land
# in this window lies on the island. The two newer/older shoreline dates differ.
footprints = [shape(f['geometry']) for f in features('buildings.geojson')]
buildings = [s for s in footprints if -123.126 < s.centroid.x < -123.120
             and 49.293 < s.centroid.y < 49.297]
roads = [shape(f['geometry']) for f in features('roads.geojson')]
roads = [r for r in roads if r.bounds[0] < -123.120 and r.bounds[2] > -123.126
         and r.bounds[1] < 49.297 and r.bounds[3] > 49.293]
codes = {1:'p', 2:'p', 3:'p', 4:'b', 5:'s', 6:'c', 7:'d', 8:'h', 9:'g',
         10:'g', 11:'s', 12:'e', 15:'p', 16:'p'}
rows, crowns = [], []
with rasterio.open(sys.argv[1]) as src:
    transform = Transformer.from_crs(4326, src.crs, always_xy=True)
    for j in range(HEIGHT):
        row = ''
        for i in range(WIDTH):
            x, z = X0 + STEP*i, Z0 + STEP*j
            point = Point(lonlat(x,z))
            if not land.covers(point):
                row += '.'
                continue
            samples = [transform.transform(*lonlat(x+dx,z+dz))
                       for dx,dz in [(-3,-3),(3,-3),(-3,3),(3,3)]]
            votes = Counter(codes.get(int(value[0]), '.') for value in src.sample(samples))
            cover, score = votes.most_common(1)[0]
            row += cover
            if cover not in 'cd' or score < 3:
                continue
            # Conservative 6m radius in both axes around existing geometry.
            # Longitude scaling makes the north/south margin slightly larger.
            disk = point.buffer(6 / MX)
            if any(g.intersects(disk) for g in buildings + roads):
                continue
            if any(math.hypot(i-ci, j-cj)*STEP < 15 for ci,cj in crowns):
                continue
            crowns.append([i,j])
        rows.append(row)
out = {'x':X0,'z':Z0,'cell':STEP,'rows':rows,'crowns':crowns}
(ROOT / 'lib/city/deadman-cover.json').write_text(json.dumps(out, separators=(',',':'))+'\n')
