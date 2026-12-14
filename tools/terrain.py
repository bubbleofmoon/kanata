"""Prototype extraction. Pass the CityGML building file and Kanagawa 0.5 m grid zip."""
from pathlib import Path
from xml.etree import ElementTree
import sys, json, zipfile
from pyproj import Transformer

building_file, grid_file = sys.argv[1:]
project = Transformer.from_crs(6668, 6677, always_xy=True)
east, north = project.transform(139.5020923, 35.3066013)
def local(lon, lat):
    e, n = project.transform(lon, lat)
    return [round(e-east, 2), round(north-n, 2)]

def save(name, data):
    Path('data/'+name+'.json').write_text(json.dumps(data, separators=(',', ':'))+'\n')

buildings = []
for b in ElementTree.parse(building_file).findall('.//{*}Building'):
    h = float(b.findtext('{*}measuredHeight', '-9999'))
    rings = b.findall('.//{*}lod1Solid//{*}exterior//{*}posList')
    for ring in rings:
        values = list(map(float, ring.text.split()))
        if len(set(values[2::3])) != 1: continue
        footprint = [local(lon, lat) for lat, lon in zip(values[::3], values[1::3])][:-1]
        if not any(abs(x) < 130 and -193 < z < 25 for x,z in footprint): break
        if h > 0:
            buildings.append(dict(id=next(iter(b.attrib.values())), footprint=footprint,
                                  height=h, base=round(min(float(v) for r in rings for v in r.text.split()[2::3]),2)))
        break
save('plateau',dict(source='Kamakura City / MLIT PLATEAU 2024, 52397460 LOD1',
                    crs='EPSG:6677',origin=[east,north],buildings=buildings))
print(len(buildings), 'building footprints')

# A small derived sample in decimetres. Preserve no-data as null.
grid = [[None]*111 for _ in range(129)]
with zipfile.ZipFile(grid_file).open('09md5232_0.5g.txt') as rows:
    for row in rows:
        _, e, n, h, flag = row.split(b',')
        z = north-float(n)
        if z < -192.3: continue
        if z > 64.3: break
        x = float(e)-east
        i, j = round(x/2), round(z/2)
        if abs(i)<=55 and abs(x-2*i)<.25 and abs(z-2*j)<.25 and -5<float(h)<130:
            grid[j+96][i+55] = round(float(h)*10)
save('terrain',dict(source='Kanagawa FY2021 09md5232 0.5g', origin=[east,north],
                    step=2, xmin=-110, zmin=-192, decimetres=grid))
print(sum(v is not None for row in grid for v in row),'terrain samples')
for p in json.loads(Path('data/kamakura.json').read_text())['path']:
    x,z = local(*p)
    print(x,z,grid[round(z/2)+96][round(x/2)+55])
