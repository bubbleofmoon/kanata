#!/usr/bin/env node
// 独立读取端：不创建渲染器、不依赖浏览器，直接以米制输出各层范围、视点与样本。
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { PROD_ROOT, readJson, writeJson, sha256File } from './lib/node-utils.mjs';
import { materialSummary } from '../src/materials-catalog.js';

function parseArgs(argv) {
  const args = { model: path.join(PROD_ROOT, 'dist', 'model.json'), out: null, sample: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--model') args.model = path.resolve(argv[++i]);
    else if (a === '--out') args.out = path.resolve(argv[++i]);
    else if (a === '--sample') args.sample = argv[++i];
  }
  return args;
}

export function readModelReadout(modelFile, sampleId = null) {
  const model = readJson(modelFile);
  const boundsOfPoints = (pts) => {
    const xs = pts.map((p) => p.x);
    const zs = pts.map((p) => p.z);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  };
  const route = model.route;
  const buildings = model.buildings;
  const entities = model.entities;
  const uniqueCategories = [...new Set(entities.flatMap((e) => Object.values(e.slots).map((k) => materialSummary(k)?.category).filter(Boolean)))].sort();
  const materialSampleIds = [
    'building:bldg_02c68924-9429-4939-ab7f-676971c24e81',
    'building:bldg_aa9db5fa-2164-46f1-95cb-c2a50ee34499',
    'wall:east:01',
    'wall:west:01',
    'veg:hydrangea:01',
    'veg:hydrangea:pot-01',
    'veg:tree:04',
    'prop:vending:01',
    'prop:crossing:01',
    'prop:train:01',
    'water:sea',
  ];
  const readSample = (id) => {
    const e = entities.find((x) => x.id === id || x.sourceId === id);
    if (!e) return null;
    return {
      id: e.id,
      sourceId: e.sourceId ?? null,
      type: e.type,
      subtype: e.subtype ?? null,
      geometryClass: e.geometryClass,
      source: e.source,
      sourceLayer: e.sourceLayer ?? null,
      rule: e.rule,
      seed: e.seed,
      slots: Object.fromEntries(Object.entries(e.slots).map(([slot, key]) => [slot, materialSummary(key)])),
      defaultSlots: Object.fromEntries(Object.entries(e.defaultSlots).map(([slot, key]) => [slot, materialSummary(key)])),
      overrides: e.overrides ?? [],
    };
  };
  const requested = sampleId ? readSample(sampleId) : null;
  const samples = sampleId ? (requested ? [requested] : []) : materialSampleIds.map(readSample).filter(Boolean);
  const readout = {
    tool: 'read-model',
    modelFile,
    modelSha256: sha256File(modelFile),
    schema: model.schema,
    units: {
      horizontal: model.meta.projection.horizontalUnit,
      vertical: model.meta.projection.verticalDatum,
      axes: model.meta.projection.axes,
      lonLatOrder: model.meta.projection.lonLatOrder,
    },
    layers: {
      route: {
        sourceLayer: route.sourceLayer,
        wayId: route.wayId,
        valid: route.valid,
        lengthMetres: route.length,
        bounds: route.bounds,
        start: route.nodes[0],
        end: route.nodes[route.nodes.length - 1],
        elevations: route.elevation,
        nodeIdProvenance: route.nodeIdProvenance,
      },
      terrain: {
        sourceLayer: 'kanagawa-terrain-snapshot',
        stepMetres: model.terrain.step,
        rows: model.terrainReport.rows,
        cols: model.terrainReport.cols,
        bounds: { minX: model.terrainReport.xmin, maxX: model.terrainReport.xMax, minZ: model.terrainReport.zmin, maxZ: model.terrainReport.zMax },
        heightRangeMetres: model.terrainReport.heightRange,
        validCells: model.terrainReport.validCells,
        nullCells: model.terrainReport.nullCells,
        nullRanges: model.terrainReport.nullRanges,
      },
      buildings: {
        sourceLayer: 'plateau-buildings-snapshot',
        acceptedCount: buildings.length,
        rejectedCount: model.rejectedBuildings.length,
        heights: buildings.length
          ? { min: Math.min(...buildings.map((b) => b.height)), max: Math.max(...buildings.map((b) => b.height)) }
          : null,
        bases: buildings.length
          ? { min: Math.min(...buildings.map((b) => b.base)), max: Math.max(...buildings.map((b) => b.base)) }
          : null,
        footprintsClosed: buildings.every((b) => {
          const f = b.footprint;
          return f.length > 3 && f[0][0] === f[f.length - 1][0] && f[0][1] === f[f.length - 1][1];
        }),
        origin: model.buildingReport.sourceFile,
      },
      roads: {
        count: model.roads.length,
        kinds: [...new Set(model.roads.map((r) => r.kind))].sort(),
        bounds: boundsOfPoints(model.roads.flatMap((r) => r.points)),
      },
      rail: {
        primaryWayId: model.rail.primaryWayId,
        connectedWayIds: model.rail.connectedWayIds,
        baselineY: model.rail.baselineY,
        crossing: model.rail.crossing,
        gaugeMetres: model.rail.gaugeMetres,
        bounds: boundsOfPoints(model.rail.points),
        excluded: model.rail.excludedFeatures,
      },
      coast: {
        wayId: model.coast.wayId,
        points: model.coast.points.length,
        bounds: model.coast.points.length ? boundsOfPoints(model.coast.points) : null,
      },
    },
    viewpoints: route.views.map((v) => ({
      index: v.index,
      m: v.m,
      x: v.x,
      z: v.z,
      groundY: v.groundY,
      eyeY: v.eyeY,
      bearing: v.bearing,
      source: v.source,
    })),
    camera: model.meta.camera,
    materialCategories: uniqueCategories,
    sampleCount: samples.length,
    samples,
    overrides: model.overrides,
  };
  return readout;
}

function main() {
  const args = parseArgs(process.argv);
  const readout = readModelReadout(args.model, args.sample);
  if (args.out) writeJson(args.out, readout);
  console.log(JSON.stringify(readout, null, 2));
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
