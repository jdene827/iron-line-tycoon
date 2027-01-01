#!/usr/bin/env node
/* IRON LINE TYCOON — 단일 HTML 빌드 스크립트 (외부 npm 패키지 없음, Node 내장 모듈만 사용)
 *
 * 입력
 *   assets/*.glb                    GLB 에셋 (index.html 내장 base64에서 추출한 원본 바이너리)
 *   vendor/three.core.js            three.js r181 core (index.html 내장본 그대로)
 *   vendor/three.module.js          three.js r181 module
 *   vendor/jsm/utils/BufferGeometryUtils.js
 *   vendor/jsm/loaders/GLTFLoader.js
 *   src/game.js                     코어 게임 로직 (ESM → 번들용으로 export 키워드만 제거)
 *   src/app_main.js                 렌더러·입력·HUD (index.html 내장본)
 *   src/styles.css                  스타일
 *   src/template.html               HTML 껍데기 ({{STYLES}}, {{BUNDLE}} 자리표시자)
 *
 * 출력
 *   dist/index.html                 self-contained 단일 HTML (기준 실행본 index.html과 동작 동일)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readBin = (rel) => fs.readFileSync(path.join(ROOT, rel));

const GLB_MAGIC = Buffer.from('glTF', 'ascii');

/* 1) assets/*.glb → ASSETS_B64 */
const assetDir = path.join(ROOT, 'assets');
const assetNames = fs
  .readdirSync(assetDir)
  .filter((f) => f.toLowerCase().endsWith('.glb'))
  .sort();
if (!assetNames.length) throw new Error('assets/*.glb 가 없습니다');

let assetBytes = 0;
const assetPairs = [];
for (const name of assetNames) {
  const buf = readBin(path.join('assets', name));
  if (buf.length < 4 || !buf.subarray(0, 4).equals(GLB_MAGIC)) {
    throw new Error(`GLB 매직바이트(glTF)가 아닙니다: assets/${name}`);
  }
  assetBytes += buf.length;
  assetPairs.push(`"${name}": "${buf.toString('base64')}"`);
}
const assetsSection = `  // assets_data.js (assets/*.glb ${assetNames.length}개)\n  var ASSETS_B64 = { ${assetPairs.join(', ')} };\n`;

/* 2) vendor 섹션 (index.html 내장본 그대로) */
const vendorSections = [
  ['vendor/three.core.js', 'vendor/three.core.js'],
  ['vendor/three.module.js', 'vendor/three.module.js'],
  ['vendor/jsm/utils/BufferGeometryUtils.js', 'vendor/jsm/utils/BufferGeometryUtils.js'],
  ['vendor/jsm/loaders/GLTFLoader.js', 'vendor/jsm/loaders/GLTFLoader.js'],
].map(([label, rel]) => `\n  // ${label}\n${read(rel)}`);

/* 3) src/game.js → 같은 IIFE 스코프에 들어가도록 최상위 export 키워드만 제거 */
const gameSrc = read('src/game.js');
const gameBody = gameSrc.replace(/^export[ \t]+/gm, '');
if (/^\s*(?:import|export)\b/m.test(gameBody)) {
  throw new Error('src/game.js 에 번들에 넣을 수 없는 import/export 가 남아 있습니다');
}
const gameSection = `\n  // src/game.js\n${gameBody}`;

/* 4) src/app_main.js */
const appSection = `\n  // src/app_main.js\n${read('src/app_main.js')}`;

/* 5) 번들 조립: CSS → HTML 템플릿의 자리표시자에 주입 */
const bundle = [assetsSection, ...vendorSections, gameSection, appSection].join('');

let html = read('src/template.html');
for (const token of ['{{STYLES}}\n', '{{BUNDLE}}\n']) {
  if (!html.includes(token)) throw new Error(`template.html 에 ${token.trim()} 자리표시자가 없습니다`);
}
html = html.replace('{{STYLES}}\n', () => `${read('src/styles.css')}`);
html = html.replace('{{BUNDLE}}\n', () => bundle);
if (html.includes('{{STYLES}}') || html.includes('{{BUNDLE}}')) {
  throw new Error('치환되지 않은 자리표시자가 남아 있습니다');
}

/* 6) 출력 */
const outPath = path.join(ROOT, 'dist', 'index.html');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, html, 'utf8');

const outBuf = Buffer.from(html, 'utf8');
const sha = crypto.createHash('sha256').update(outBuf).digest('hex');
console.log(`[build] assets: ${assetNames.length} GLB (${assetBytes.toLocaleString()} bytes)`);
console.log(`[build] dist/index.html: ${outBuf.length.toLocaleString()} bytes (chars ${html.length.toLocaleString()})`);
console.log(`[build] sha256: ${sha}`);
console.log(`[build] GLBs: ${assetNames.join(', ')}`);
