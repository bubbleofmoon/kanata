#!/usr/bin/env node
// Summarize evidence for the exact local build. Missing external checks remain pending.
import fs from 'node:fs';
import path from 'node:path';
import { PROD_ROOT, ROOT, readJson, writeJson, sha256File } from './lib/node-utils.mjs';

const dir = path.join(ROOT,'docs/evidence/production');
function evidence(file) {
  const p=path.join(dir,file);
  return fs.existsSync(p) ? readJson(p) : null;
}
const html=path.join(PROD_ROOT,'dist/Kanata-Production.html');
const digest=sha256File(html);
const capture=evidence('browser-run-summary.json');
const clean=evidence('k7c-clean-rebuild.json');
const hot=evidence('k11a-browser-run.json');
const touch=evidence('k10b-browser-run.json');
const walk=evidence('k8b-browser-run.json');
const latest=evidence('browser-run-error.json');
const ready=capture?.htmlSha256===digest && !(
  latest?.generatedAtUtc && latest.generatedAtUtc>capture.finishedAtUtc);
const low=evidence('k11b-performance-run.json');
const high=evidence('k11b-high.json');
const desktop=high?.htmlSha256===digest?high:null;
const sample=low?.device?.htmlSha256===digest?low.sample:null;
const raw=path.join(ROOT,'docs/evidence/sources/data/route.json');
const nativeSource=fs.existsSync(raw)?'see-source-audit':'not-loaded';
const run=ready?'ran-in-chrome':'pending-for-current-build';
const media=ready&&hot?.noWebGl2?.overlayVisible && hot.noWebGl2.noRepeatedErrorLoop;
const pressed=ready&&touch?.twoFinger?.movedAndTurnedTogether &&
  touch.twoFinger.lookPointerContinuesAfterMoveRelease && touch.twoFinger.moveContinuesAfterLookRelease &&
  touch.touchCancelStopped && touch.rotateStopped && touch.rotateAndHelp.stopped;
const verification={
  generatedAtUtc:new Date().toISOString(), htmlSha256:digest, htmlBytes:fs.statSync(html).size,
  browserAutomationStatus:run, browserVersion:ready?capture.browserVersion:null,
  rawSource:nativeSource,
  tickets:{
    K7a:{source:nativeSource,route:'k7a-data-check.json'},
    K7b:{views:run,source:nativeSource},K7c:{clean:clean?.identicalAcrossCleanCopies??null,repeat:clean?.secondBuildIdentical??null},
    K8a:{landing:ready?evidence('k8a-browser-run.json')?.sameLanding:null},
    K8b:{repeatedInput:ready?walk?.repeatInputStable:null,resources:ready?walk?.resourceTrendStable:null},
    K9a:{fixedViews:run},K9b:{closeup:run,review:'pending-human'},K9c:{train:run,review:'pending-human'},
    K10a:{map:run},K10b:{touchEmulation:ready?!!pressed:null},
    K11a:{fallback:ready?!!media:null,cycles:ready?hot?.fiveCycles?.stable:null},
    K11b:{desktopHigh:desktop?{fps:desktop.fps,p95:desktop.p95,targetMet:desktop.targetMet}:null,
      desktopLow:sample?{fps:sample.avgFps,p95:sample.p95IntervalMs,targetMet:sample.targetMet}:null,
      realPhone:'not-tested',review:'pending-human'},
    K12a:{artifact:evidence('k12a-artifact-report.json')?.ok??null,rollback:evidence('k12a-rollback-preview.json')?.ok??null},
    K12b:{previewHash:ready?hot?.localSubpathBrowser?.candidateSameAsOffline:null,live:'not-published'}
  },
  pending:['真实手机上检查触控与帧间隔','人工复核美术与连续运动','候选版本及上线窗口待负责人确认'],
  publicSiteChanged:false
};
writeJson(path.join(dir,'verification-status-matrix.json'),verification);
console.log(JSON.stringify(verification,null,2));
if(ready && (!media || !pressed || !walk?.resourceTrendStable || !walk.repeatInputStable ||
  !hot?.fiveCycles?.stable || !hot?.localSubpathBrowser?.candidateSameAsOffline)) process.exitCode=1;
