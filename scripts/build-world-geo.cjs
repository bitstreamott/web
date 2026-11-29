// Regenerates src/assets/geo/world.json (country shapes keyed by ISO 3166 alpha-2).
// Source: Natural Earth 1:110m via world-atlas (public domain / ISC). Antarctica removed, coords rounded.
// Not a project dependency on purpose. Usage:
//   mkdir /tmp/geo && cd /tmp/geo && npm i world-atlas@2.0.2 topojson-client@3.1.0 i18n-iso-countries@7.14.0
//   node scripts/build-world-geo.cjs /tmp/geo > src/assets/geo/world.json
// Then map the three features without ISO ids: "N. Cyprus" -> CY, "Somaliland" -> SO, "Kosovo" -> XK.
const path = require('path')
const dir = process.argv[2]
const topo = require(path.join(dir, 'node_modules/world-atlas/countries-110m.json'))
const { feature } = require(path.join(dir, 'node_modules/topojson-client'))
const iso = require(path.join(dir, 'node_modules/i18n-iso-countries'))
const fc = feature(topo, topo.objects.countries)
const round = (c) => (typeof c[0] === 'number' ? [Math.round(c[0] * 100) / 100, Math.round(c[1] * 100) / 100] : c.map(round))
const out = { type: 'FeatureCollection', features: [] }
for (const f of fc.features) {
  if (f.properties.name === 'Antarctica') continue
  const a2 = f.id ? iso.numericToAlpha2(f.id) : undefined
  out.features.push({ type: 'Feature', properties: { name: a2 || f.properties.name }, geometry: { type: f.geometry.type, coordinates: round(f.geometry.coordinates) } })
}
process.stdout.write(JSON.stringify(out))
