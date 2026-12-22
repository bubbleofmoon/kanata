#!/usr/bin/env node
// 无图形上下文的独立读取端：只读 dist/source-audit/model.json，输出单位、范围、视点与追踪摘要。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const modelPath = path.join(ROOT, 'dist/source-audit/model.json');
const model = JSON.parse(fs.readFileSync(modelPath, 'utf8'));

function ringBounds(rings) {
  let xmin = Infinity, xmax = -Infinity, zmin = Infinity, zmax = -Infinity;
  for (const ring of rings || []) {
    for (const p of ring) {
      if (p[0] < xmin) xmin = p[0];
      if (p[0] > xmax) xmax = p[0];
      if (p[1] < zmin) zmin = p[1];
      if (p[1] > zmax) zmax = p[1];
    }
  }
  return { xmin, xmax, zmin, zmax };
}

const buildings = model.buildings.buildings;
const target = buildings.find((b) => b.id === 'bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc');
const allFootprints = [];
for (const b of buildings) allFootprints.push(...b.footprintExterior);
const bbox = ringBounds(allFootprints);
const routeXs = model.route.points.map((p) => p.x);
const routeZs = model.route.points.map((p) => p.z);
const output = {
  reader: 'tools/read_model.mjs（无图形上下文，仅 Node 标准库）',
  input: 'dist/source-audit/model.json',
  coordinateSystem: {
    projection: model.coordinateSystem.name,
    horizontalUnit: model.coordinateSystem.horizontalUnit,
    axes: model.coordinateSystem.axes,
    verticalDatum: model.coordinateSystem.verticalDatum,
    lonLatOrder: model.coordinateSystem.lonLatOrder,
    origin: model.coordinateSystem.origin,
  },
  sourceLayers: model.sources.map((s) => ({
    id: s.id,
    layer: s.layer,
    license: s.license,
    attribution: s.attribution,
    verticalDatum: s.verticalDatum,
  })),
  layers: {
    road: {
      wayId: model.route.wayId,
      nodeIds: model.route.points.map((p) => p.osmNodeId),
      count: model.route.points.length,
      lengthGridMetres: model.route.lengthGridMetres,
      lengthGeodesicMetres: model.route.lengthGeodesicMetres,
      extents: {
        xmin: Math.min(...routeXs),
        xmax: Math.max(...routeXs),
        zmin: Math.min(...routeZs),
        zmax: Math.max(...routeZs),
      },
      summitGroundRawMetres: model.route.summitGroundRawMetres,
      endGroundRawMetres: model.route.endGroundRawMetres,
    },
    terrain: {
      sourceId: model.terrain.sourceId,
      samplingPolicy: model.terrain.samplingPolicy,
      extents: model.terrain.cropBoundsLocal,
      profilePoints: model.terrain.profileTable.length,
      rawStartEndMetres: [
        model.terrain.profileSummary.startRawMetres,
        model.terrain.profileSummary.endRawMetres,
      ],
      maxAbsDiffVsSnapshotMetres: model.terrain.profileSummary.maxAbsDiffMetres,
    },
    buildings: {
      scope: model.buildings.scope,
      count: model.buildings.count,
      extents: bbox,
      allFootprintsClosed: buildings.every((b) => b.footprintClosed === true),
      allHaveLicense: buildings.every((b) => Boolean(b.license)),
      traceTarget: target
        ? {
            id: target.id,
            sourceId: target.sourceId,
            sourceFile: target.sourceFile,
            sourceRecord: target.sourceRecord,
            base: target.base,
            top: target.top,
            measuredHeightRaw: target.measuredHeightRaw,
            effectiveHeight: target.effectiveHeight,
            effectiveHeightSource: target.effectiveHeightSource,
            heightInferred: target.heightInferred,
            license: target.license,
            attribution: target.attribution,
          }
        : null,
    },
    ortho: {
      sourceId: model.ortho.sourceId,
      resolutionMetres: model.ortho.tfw.resolutionMetres,
      cropBoundsLocal: model.ortho.crop.boundsLocal,
      anchorPixel: model.ortho.anchorPixel,
      registrationIsIndependentGroundControl:
        model.ortho.registration.isIndependentGroundControl,
      dsmAvailable: model.ortho.dsm.available,
      independentCheckpointErrorStatus: model.ortho.independentCheckpointError.status,
    },
  },
  viewpoints: model.viewpoints,
  anomaliesSummary: model.anomalies.rows.map((r) => ({
    id: r.id,
    layer: r.layer,
    featureId: r.featureId,
    detected: r.detected,
  })),
  twoRebuild: model.anomalies.twoRebuildComparison,
  limitations: model.limitations,
};
process.stdout.write(JSON.stringify(output, null, 2) + '\n');
