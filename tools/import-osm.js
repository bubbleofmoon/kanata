// Convert an Overpass JSON export (out geom) to a small, engine-independent map.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'

const routes = {
  kamakura: {
    segments: [[165632713,7,3]],
    views: [[0,174],[1,171],[2,175],[3,185],[4,184]]
  }
}
const [slug, input] = process.argv.slice(2)
if (!routes[slug] || !input) throw Error('Usage: node tools/import-osm.js <destination> <overpass.json>')
const raw = JSON.parse(readFileSync(input))
const ways = new Map(raw.elements.filter(e => e.type === 'way' && e.geometry).map(e => [e.id, e]))
const pair = p => [p.lon, p.lat]
const path = []
let lastNode
for (const [id, a, b] of routes[slug].segments) {
  const way = ways.get(id)
  if (lastNode && lastNode !== way.nodes[a]) throw Error('Disconnected OSM way ' + id)
  for (let i = a; ; i += Math.sign(b - a)) {
    if (lastNode !== way.nodes[i]) path.push(pair(way.geometry[i]))
    lastNode = way.nodes[i]
    if (i === b) break
  }
}

const features = []
for (const {id, tags:t, geometry} of ways.values()) {
  if (!t || geometry.some(p => !p) || t.tunnel === 'yes') continue
  const type = t.building ? 'building' : t.highway ? 'road' : t.railway === 'light_rail' ?
    'rail' : t.natural === 'water' ? 'water' : t.natural === 'coastline' ? 'coast' : null
  if (!type || type === 'building') continue
  const points = geometry.map(pair)
  const feature = {id, type, points}
  if (type === 'road') feature.kind = t.highway
  features.push(feature)
}

const map = {
  schema: 1, id: slug, attribution: '© OpenStreetMap contributors',
  license: 'ODbL-1.0', source: 'https://www.openstreetmap.org/copyright',
  snapshot: raw.osm3s.timestamp_osm_base,
  ways: routes[slug].segments.map(s => s[0]),
  origin: pair(ways.get(165632713).geometry[2]),
  path, views: routes[slug].views.map(([index, bearing]) => ({index, bearing})), features
}
mkdirSync('data', {recursive: true})
writeFileSync('data/' + slug + '.json', JSON.stringify(map) + '\n')
console.log(slug, path.length, 'route vertices,', features.length, 'features')
