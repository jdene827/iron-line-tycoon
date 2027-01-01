/* IRON LINE TYCOON — 코어 로직 기본 유닛 테스트
 * 실행: npm test  (= node --test tests/core.test.mjs)
 * 외부 의존성 없음 (node:test + node:assert 내장). src/game.js 의 실제 export 함수만 사용한다.
 *
 * 검증 범위 (Issue #1 / AGENTS.md)
 *   1. 1칸 폭 U턴 설치 차단 (기존 저장본의 U턴 주행은 허용)
 *   2. 2칸 폭 U턴·순환로는 정상 설치
 *   3. 정류장 설치 규칙 (직선 가로·세로·대각 허용, 곡선·분기 거부)
 *   4. 막다른 역에서 순간이동 없이 되돌아오기 (routeLoopPath + 실제 tick 주행)
 *   5. 거부 시 자금·셀 복원 (드래그 placePath / 탭 applyAt 가드 모두)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRID, PIECES, STOP_KINDS, COST,
  newState, key, cellAt, stopAt, piecePorts, pieceForPorts,
  placeTrack, placeStop,
  tightUTurnCells, snapshotTrackGuard, hasNewTightUTurn, restoreTrackGuard,
  createRoute, dispatchTrain, routeLoopPath, tick, trainWorld,
  railTangent, trainHeading, approachAngle, wrapAngle, YAW_SMOOTH, SPEED, trailAdd, trailSample,
} from '../src/game.js';

/* pieceForPorts(a,b) 로 조각을 골라 깐다 (앱의 choosePiece 와 같은 규칙) */
function put(st, x, z, a, b) {
  const pick = pieceForPorts(a, b);
  assert.ok(pick, `조각 없음: ${a}-${b}`);
  const r = placeTrack(st, x, z, pick.piece, pick.rot);
  assert.ok(r.ok, `placeTrack 실패 ${x},${z}: ${r.reason}`);
  return r;
}
const sorted = (arr) => [...arr].sort();
const snapOf = (st) => JSON.stringify({ cells: st.cells, stops: st.stops, money: st.money });

/* ---------------------------------------------------------------- 1 */
test('1) 1칸 폭 U턴 설치는 차단된다 (새로 생기는 U턴)', () => {
  const st = newState();
  put(st, 0, 0, 'N', 'E'); // 커브: 위(N)·오른쪽(E)

  // 두 번째 커브(왼쪽 W·위 N)를 놓으면 (0,0)-(1,0) 이 1칸 폭 U턴이 된다
  const guard = snapshotTrackGuard(st);
  const before = snapOf(st);
  put(st, 1, 0, 'W', 'N');

  assert.deepEqual(sorted(tightUTurnCells(st)), ['0,0', '1,0']);
  assert.equal(hasNewTightUTurn(st, guard), true, '새 U턴은 차단 대상이어야 한다');

  // 앱의 설치 경로처럼 거부 → 시작 시점 복원
  restoreTrackGuard(st, guard);
  assert.equal(snapOf(st), before);
  assert.equal(cellAt(st, 1, 0), null);
});

test('1-b) 저장본에 이미 있는 1칸 폭 U턴은 허용된다 (기존 주행 보존)', () => {
  // 저장본을 그대로 불러온 상황: (0,0)[N,E] + (1,0)[W,N] 이 이미 있다
  const st = newState();
  put(st, 0, 0, 'N', 'E');
  put(st, 1, 0, 'W', 'N');
  assert.deepEqual(sorted(tightUTurnCells(st)), ['0,0', '1,0']);

  // 가드를 새로 떠도 "새로 생긴" U턴은 없다 → 재설치·조회가 막히지 않는다
  const guard = snapshotTrackGuard(st);
  assert.equal(hasNewTightUTurn(st, guard), false);
  const pick = pieceForPorts('N', 'E');
  const r = placeTrack(st, 0, 0, pick.piece, pick.rot);
  assert.equal(r.ok, true, '이미 있는 칸을 같은 조각으로 다시 놓는 것은 허용');
  assert.equal(hasNewTightUTurn(st, guard), false);

  // 저장본의 다른 곳에 선로를 더 깔아도 기존 U턴은 그대로 허용된다
  put(st, 5, 5, 'E', 'W');
  assert.equal(hasNewTightUTurn(st, guard), false);
});

/* ---------------------------------------------------------------- 2 */
test('2) 2칸 폭 U턴(곡선-직선-곡선)은 정상 설치된다', () => {
  const st = newState();
  const guard = snapshotTrackGuard(st);
  put(st, 0, 0, 'N', 'E');
  put(st, 1, 0, 'E', 'W'); // 사이 직선 1칸
  put(st, 2, 0, 'W', 'N');
  assert.deepEqual(tightUTurnCells(st), []);
  assert.equal(hasNewTightUTurn(st, guard), false);
  assert.equal(Object.keys(st.cells).length, 3);
  // 10냥 × 3칸만 빠져야 한다
  assert.equal(st.money, 2000 - COST.track * 3);
});

test('2-b) 2칸 폭 순환로(직사각형 4×3 고리)도 정상 설치된다', () => {
  const st = newState();
  // 위/아래 변: 커브 + 직선 2개 + 커브, 좌/우 변: 커브 + 직선 1개 + 커브
  put(st, 0, 0, 'E', 'S');
  put(st, 1, 0, 'E', 'W');
  put(st, 2, 0, 'E', 'W');
  put(st, 3, 0, 'W', 'S');
  put(st, 3, 1, 'N', 'S');
  put(st, 3, 2, 'N', 'W');
  put(st, 2, 2, 'E', 'W');
  put(st, 1, 2, 'E', 'W');
  put(st, 0, 2, 'E', 'N');
  put(st, 0, 1, 'N', 'S');

  assert.deepEqual(tightUTurnCells(st), []);
  // 닫힌 고리이므로 각 칸은 두 이웃과 맞물려야 한다 (막다른 포트 없음)
  for (const k of Object.keys(st.cells)) {
    const [x, z] = k.split(',').map(Number);
    const c = st.cells[k];
    const ports = piecePorts(c.piece, c.rot);
    for (const p of ports) {
      const d = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1] }[p];
      const n = cellAt(st, x + d[0], z + d[1]);
      assert.ok(n && n.kind === 'track', `${k} 포트 ${p} 반대편 선로 없음`);
    }
  }
});

/* ---------------------------------------------------------------- 3 */
test('3) 정류장은 직선(가로·세로·대각) 칸에만 설치된다', () => {
  // 가로 직선
  {
    const st = newState();
    placeTrack(st, 2, 2, 'straight', 0); // W-E
    const r = placeStop(st, 2, 2, 'station');
    assert.equal(r.ok, true, '가로 직선 허용');
    assert.equal(r.cost, STOP_KINDS.station.cost);
    assert.equal(st.money, 2000 - COST.track - STOP_KINDS.station.cost);
    assert.ok(stopAt(st, 2, 2));
  }
  // 세로 직선
  {
    const st = newState();
    placeTrack(st, 2, 2, 'straight', 90); // N-S
    const r = placeStop(st, 2, 2, 'mine');
    assert.equal(r.ok, true, '세로 직선 허용');
  }
  // 대각
  {
    const st = newState();
    placeTrack(st, 4, 4, 'diag', 0); // SW-NE
    const r = placeStop(st, 4, 4, 'city');
    assert.equal(r.ok, true, '대각 허용');
  }
  // 곡선·분기 거부 (모든 비(직선·대각) 조각)
  const rejectPieces = Object.keys(PIECES).filter((p) => p !== 'straight' && p !== 'diag');
  assert.ok(rejectPieces.includes('curve90') && rejectPieces.includes('junction'));
  for (const piece of rejectPieces) {
    const st = newState();
    placeTrack(st, 5, 5, piece, 0);
    const before = snapOf(st);
    const r = placeStop(st, 5, 5, 'station');
    assert.equal(r.ok, false, `${piece} 칸에는 정류장 거부`);
    assert.match(r.reason, /직선/, `${piece} 거부 사유`);
    assert.equal(snapOf(st), before, `${piece} 거부 시 자금·셀 변화 없음`);
    assert.equal(stopAt(st, 5, 5), null);
    assert.equal(Object.keys(st.stops).length, 0);
  }
  // 선로가 없는 칸·자금 부족도 거부 + 상태 불변
  {
    const st = newState();
    let before = snapOf(st);
    let r = placeStop(st, 1, 1, 'station');
    assert.equal(r.ok, false);
    assert.equal(snapOf(st), before);

    placeTrack(st, 1, 1, 'straight', 0);
    st.money = STOP_KINDS.station.cost - 1;
    before = snapOf(st);
    r = placeStop(st, 1, 1, 'station');
    assert.equal(r.ok, false);
    assert.match(r.reason, /자금/);
    assert.equal(snapOf(st), before);
  }
});

/* ---------------------------------------------------------------- 4 */
test('4) 막다른 역에서 순간이동 없이 같은 선로를 되돌아온다', () => {
  const st = newState();
  for (let x = 1; x <= 6; x++) placeTrack(st, x, 1, 'straight', 0);
  assert.equal(placeStop(st, 1, 1, 'station').ok, true);
  assert.equal(placeStop(st, 6, 1, 'city').ok, true);
  const ids = Object.keys(st.stops);
  const route = createRoute(st, 'passenger', ids);
  assert.equal(route.ok, true);

  const path = routeLoopPath(st, st.routes[route.id], [1, 1]);
  assert.ok(Array.isArray(path) && path.length >= 2, '경로가 있어야 한다');
  // 1) 연속한 칸은 항상 이웃(대각 포함 1칸) — 막다른 역에서 반대편으로 튀지 않는다
  for (let i = 1; i < path.length; i++) {
    const dx = Math.abs(path[i][0] - path[i - 1][0]);
    const dz = Math.abs(path[i][1] - path[i - 1][1]);
    assert.ok(Math.max(dx, dz) === 1, `경로 단절 ${JSON.stringify(path[i - 1])} → ${JSON.stringify(path[i])}`);
    assert.ok(dx <= 1 && dz <= 1);
  }
  // 2) 종점(6,1)에 도착한 뒤 같은 선로를 따라 되돌아 나온다
  assert.ok(path.some(([x, z]) => x === 6 && z === 1), '종점 도착');
  const endIdx = path.findIndex(([x, z]) => x === 6 && z === 1);
  assert.ok(path.slice(endIdx).some(([x, z]) => x < 6), '종점 이후 되돌아 나오는 구간');
  // 3) 실제 주행(tick)에서도 한 틱 이동량이 선로 속도(SPEED×dt)를 넘지 않는다
  const d = dispatchTrain(st, route.id);
  assert.equal(d.ok, true, `기차 투입: ${d.reason || ''}`);
  let prev = null, maxStep = 0, maxX = -Infinity, minX = Infinity;
  for (let i = 0; i < 900; i++) { // 45초
    tick(st, 0.05);
    const tr = st.trains[0];
    assert.ok(tr, '기차가 유지되어야 한다');
    const w = trainWorld(st, tr);
    assert.ok(Number.isFinite(w.x) && Number.isFinite(w.z));
    if (prev) maxStep = Math.max(maxStep, Math.hypot(w.x - prev.x, w.z - prev.z));
    prev = { x: w.x, z: w.z };
    maxX = Math.max(maxX, w.x); minX = Math.min(minX, w.x);
  }
  // SPEED 1.5 × dt 0.05 = 0.075/틱. 순간이동(수 칸 점프)이면 훨씬 커진다.
  assert.ok(maxStep < 0.12, `틱당 최대 이동 ${maxStep}`);
  // 양 끝 역(x=1 → 월드 -4.5, x=6 → 월드 0.5)을 오간다
  assert.ok(minX < -4 && maxX > 0, `왕복 범위 minX=${minX} maxX=${maxX}`);
});

/* ---------------------------------------------------------------- 5 */
test('5) 거부되면 자금과 셀이 시작 시점 그대로 복원된다 (드래그)', () => {
  // 드래그(placePath): 여러 칸을 한 번에 깔다가 마지막 칸이 1칸 폭 U턴을 만드는 경우
  const st = newState();
  put(st, 0, 0, 'N', 'E');
  put(st, 1, 1, 'E', 'W');
  const guard = snapshotTrackGuard(st);
  const cellsBefore = JSON.stringify(st.cells);
  const moneyBefore = st.money;

  // 드래그 경로: (1,0) 에 W-N 커브를 깔면 (0,0)-(1,0) 이 1칸 폭 U턴
  placeTrack(st, 1, 0, pieceForPorts('W', 'N').piece, pieceForPorts('W', 'N').rot);
  assert.equal(st.money, moneyBefore - COST.track, '설치 자체는 돈이 나간 상태');
  assert.equal(hasNewTightUTurn(st, guard), true);

  restoreTrackGuard(st, guard);
  assert.equal(JSON.stringify(st.cells), cellsBefore, '셀 복원');
  assert.equal(st.money, moneyBefore, '자금 복원');
  assert.equal(cellAt(st, 1, 0), null, '거부된 칸 제거');
});

test('5-b) 거부되면 자금과 셀이 시작 시점 그대로 복원된다 (탭)', () => {
  // 탭(applyAt): 한 칸만 놓았는데 그 칸이 기존 선로와 1칸 폭 U턴을 만드는 경우
  const st = newState();
  put(st, 0, 0, 'N', 'E');
  const guard = snapshotTrackGuard(st);
  const cellsBefore = JSON.stringify(st.cells);
  const moneyBefore = st.money;

  const pick = pieceForPorts('W', 'N');
  const r = placeTrack(st, 1, 0, pick.piece, pick.rot);
  assert.equal(r.ok, true);
  assert.equal(hasNewTightUTurn(st, guard), true);

  restoreTrackGuard(st, guard);
  assert.equal(JSON.stringify(st.cells), cellsBefore, '셀 복원');
  assert.equal(st.money, moneyBefore, '자금 복원');
  assert.equal(cellAt(st, 1, 0), null);
});

test('5-c) 코어 배치 거부는 자금·셀을 건드리지 않는다', () => {
  const st = newState();
  put(st, 2, 2, 'E', 'W');
  const before = snapOf(st);

  // 맵 밖
  let r = placeTrack(st, -1, 0, 'straight', 0);
  assert.equal(r.ok, false);
  assert.equal(snapOf(st), before);

  // 자금 부족
  const st2 = newState();
  st2.money = COST.track - 1;
  const before2 = snapOf(st2);
  r = placeTrack(st2, 3, 3, 'straight', 0);
  assert.equal(r.ok, false);
  assert.match(r.reason, /자금/);
  assert.equal(snapOf(st2), before2);
});

/* ---------------------------------------------------------------- 0 */
test('0) GRID 상수와 기본 상태가 기대값이다', () => {
  assert.equal(GRID, 12);
  const st = newState();
  assert.equal(st.money, 2000);
  assert.deepEqual(st.cells, {});
  assert.equal(key(3, 4), '3,4');
});

/* ================================================================ Issue #4
 * 코너 회전 시 기차(기관차 + 화차) 각도 튐(각기) 회귀 테스트.
 * src/app_main.js 의 placeTrainBodies() 와 같은 계산을 그대로 재현한다:
 *   기관차 목표 = trainHeading() (레일 접선), 화차 위치 = 자취 0.78칸 뒤, 화차 방향 = 화차→기관차.
 *   두 융곽 모두 approachAngle() 로 최단 차이 · 프레임 독립 보간 · 최대 각속도 제한을 거친다.
 */
const GAP_W = 0.78;
const LOCO_OFF = Math.PI / 2 + Math.PI;
const cellWorldT = (x, z) => ({ x: x - GRID / 2 + 0.5, z: z - GRID / 2 + 0.5 });

function buildLoop90() {
  const st = newState(); st.money = 99999;
  put(st, 0, 0, 'E', 'S'); put(st, 1, 0, 'E', 'W'); put(st, 2, 0, 'E', 'W'); put(st, 3, 0, 'W', 'S');
  put(st, 3, 1, 'N', 'S'); put(st, 3, 2, 'N', 'W'); put(st, 2, 2, 'E', 'W'); put(st, 1, 2, 'E', 'W');
  put(st, 0, 2, 'E', 'N'); put(st, 0, 1, 'N', 'S');
  const a = placeStop(st, 1, 2, 'station');
  const b = placeStop(st, 3, 1, 'city');
  assert.ok(a.ok && b.ok, '정류장 설치');
  const r = createRoute(st, 'passenger', [a.id, b.id]);
  assert.ok(r.ok);
  assert.ok(dispatchTrain(st, r.id).ok);
  return st;
}

function buildLoop45() {
  const st = newState(); st.money = 99999;
  /* 참모서리 8각 순환로: 90° 코너 4개 + 45° 코너 8개 + 직선 2개 */
  const seq = [[3, 1], [4, 1], [5, 1], [6, 2], [6, 3], [5, 4], [5, 5], [4, 5], [3, 5], [2, 5], [1, 4], [1, 3], [2, 2], [2, 1]];
  const dirs = [[1, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [0, 1], [-1, 0], [-1, 0], [-1, 0], [-1, -1], [0, -1], [1, -1], [0, -1], [1, 0]];
  const stepToPort = (dx, dz) => ({ '1,0': 'E', '-1,0': 'W', '0,-1': 'N', '0,1': 'S', '1,-1': 'NE', '-1,-1': 'NW', '1,1': 'SE', '-1,1': 'SW' })[dx + ',' + dz];
  for (let i = 0; i < seq.length; i++) {
    const [x, z] = seq[i];
    const din = dirs[(i + seq.length - 1) % seq.length];
    const dout = dirs[i];
    put(st, x, z, stepToPort(-din[0], -din[1]), stepToPort(dout[0], dout[1]));
  }
  const kinds = Object.entries(st.cells).map(([, c]) => c.piece);
  assert.ok(kinds.filter((p) => p === 'curve45' || p === 'curve45m').length >= 4, '45° 곡선 조각이 포함되어야 한다');
  assert.ok(kinds.includes('curve90'), '90° 곡선 조각이 포함되어야 한다');
  const a = placeStop(st, 4, 1, 'station');
  const b = placeStop(st, 4, 5, 'city');
  assert.ok(a.ok && b.ok, '정류장 설치');
  const r = createRoute(st, 'passenger', [a.id, b.id]);
  assert.ok(r.ok);
  assert.ok(dispatchTrain(st, r.id).ok);
  return st;
}

function buildDeadEnd() {
  const st = newState(); st.money = 99999;
  for (let x = 1; x <= 6; x++) placeTrack(st, x, 1, 'straight', 0);
  const a = placeStop(st, 1, 1, 'station');
  const b = placeStop(st, 6, 1, 'city');
  assert.ok(a.ok && b.ok);
  const r = createRoute(st, 'passenger', [a.id, b.id]);
  assert.ok(r.ok);
  assert.ok(dispatchTrain(st, r.id).ok);
  return st;
}

/* src/app_main.js placeTrainBodies() 재현 — 프레임마다 기관차·화차 자세를 갱신하고 최대 변화량을 모은다 */
function simulateBodies(st, seconds, dt = 1 / 60) {
  const trail = new Map(), lastLoco = new Map(), lastWagon = new Map();
  const bodies = new Map();
  function place(frameDt) {
    for (const tr of st.trains) {
      const w = trainWorld(st, tr);
      const wantLoco = trainHeading(st, tr) + LOCO_OFF;
      let ly = lastLoco.get(tr.id);
      ly = ly === undefined ? wantLoco : approachAngle(ly, wantLoco, frameDt, YAW_SMOOTH.loco.k, YAW_SMOOTH.loco.maxRate);
      lastLoco.set(tr.id, ly);
      let t = trail.get(tr.id);
      if (!t) { t = []; trail.set(tr.id, t); }
      trailAdd(t, w.x, w.z);
      const th = trainHeading(st, tr);
      const fb = { x: w.x - Math.sin(th) * GAP_W, z: w.z - Math.cos(th) * GAP_W, ang: th };
      const wp = trailSample(t, GAP_W, fb);
      let ang = Math.atan2(w.x - wp.x, w.z - wp.z);
      if (!isFinite(ang) || Math.hypot(w.x - wp.x, w.z - wp.z) < 1e-6) ang = isFinite(wp.ang) ? wp.ang : th;
      const wantWagon = ang + Math.PI / 2;
      let wy = lastWagon.get(tr.id);
      wy = wy === undefined ? wantWagon : approachAngle(wy, wantWagon, frameDt, YAW_SMOOTH.wagon.k, YAW_SMOOTH.wagon.maxRate);
      lastWagon.set(tr.id, wy);
      bodies.set(tr.id, { loco: ly, wagon: wy, x: w.x, z: w.z, wx: wp.x, wz: wp.z });
    }
  }
  place(dt); // 투입 직후 rebuild
  const prev = new Map();
  const stat = { maxLoco: 0, maxWagon: 0, maxStep: 0, maxWstep: 0, locoMin: Infinity, locoMax: -Infinity, wagonMin: Infinity, wagonMax: -Infinity, frames: 0 };
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    tick(st, dt);
    /* tick 이벤트가 나면 rebuild, 아니면 loop — 앱은 둘 다 같은 보간을 프레임당 한 번 적용한다 */
    place(dt);
    const tr = st.trains[0];
    const b = bodies.get(tr.id);
    const p = prev.get(tr.id);
    assert.ok(b, '기차 몸체가 유지되어야 한다');
    if (p) {
      stat.maxLoco = Math.max(stat.maxLoco, Math.abs(wrapAngle(b.loco - p.loco)));
      stat.maxWagon = Math.max(stat.maxWagon, Math.abs(wrapAngle(b.wagon - p.wagon)));
      stat.maxStep = Math.max(stat.maxStep, Math.hypot(b.x - p.x, b.z - p.z));
      stat.maxWstep = Math.max(stat.maxWstep, Math.hypot(b.wx - p.wx, b.wz - p.wz));
    }
    stat.locoMin = Math.min(stat.locoMin, b.loco); stat.locoMax = Math.max(stat.locoMax, b.loco);
    stat.wagonMin = Math.min(stat.wagonMin, b.wagon); stat.wagonMax = Math.max(stat.wagonMax, b.wagon);
    prev.set(tr.id, { ...b });
    stat.frames++;
  }
  return stat;
}

function assertSmoothMotion(st, seconds, label, dt = 1 / 60) {
  const s = simulateBodies(st, seconds, dt);
  const limLoco = YAW_SMOOTH.loco.maxRate * dt + 1e-6;     // rad/프레임
  const limWagon = YAW_SMOOTH.wagon.maxRate * dt + 1e-6;
  assert.ok(s.frames > 100, `${label}: 프레임 수`);
  assert.ok(s.maxLoco <= limLoco, `${label}: 기관차 프레임당 회전 ${(s.maxLoco * 180 / Math.PI).toFixed(2)}° > 상한 ${(limLoco * 180 / Math.PI).toFixed(2)}°`);
  assert.ok(s.maxWagon <= limWagon, `${label}: 화차 프레임당 회전 ${(s.maxWagon * 180 / Math.PI).toFixed(2)}° > 상한 ${(limWagon * 180 / Math.PI).toFixed(2)}°`);
  assert.ok(s.maxLoco > 0.01 && s.maxWagon > 0.01, `${label}: 회전이 실제로 일어나야 한다`);
  /* 위치 연속성 — 한 프레임에 기차 속도(SPEED×dt)를 넘는 도약이 없어야 한다 */
  assert.ok(s.maxStep <= SPEED * dt * 1.05 + 1e-6, `${label}: 기관차 위치 도약 ${s.maxStep.toFixed(4)}`);
  assert.ok(s.maxWstep <= SPEED * dt * 1.6 + 1e-6, `${label}: 화차 위치 도약 ${s.maxWstep.toFixed(4)}`);
  return s;
}

test('6) 90° 코너 순환로 — 기관차·화차 회전이 스냅 없이 프레임당 상한 이하로만 변한다', () => {
  const st = buildLoop90();
  const s = assertSmoothMotion(st, 14, '90° 순환로');
  /* 한 바퀴 이상 돌며 360° 이상 부드럽게 회전했는지 */
  assert.ok(s.locoMax - s.locoMin >= Math.PI * 2, `기관차 누적 회전 ${(s.locoMax - s.locoMin).toFixed(2)} rad`);
  assert.ok(s.wagonMax - s.wagonMin >= Math.PI * 1.8, `화차 누적 회전 ${(s.wagonMax - s.wagonMin).toFixed(2)} rad`);
});

test('7) 45° 혼합 순환로 — 45°/90° 코너 모두에서 회전·위치가 매끄럽다', () => {
  const st = buildLoop45();
  const s = assertSmoothMotion(st, 16, '45° 혼합 순환로');
  assert.ok(s.locoMax - s.locoMin >= Math.PI * 2, `기관차 누적 회전 ${(s.locoMax - s.locoMin).toFixed(2)} rad`);
  assert.ok(s.wagonMax - s.wagonMin >= Math.PI * 1.8, `화차 누적 회전 ${(s.wagonMax - s.wagonMin).toFixed(2)} rad`);
});

test('8) 막다른 역 왕복 — 회차(180°)에도 스냅·화차 순간이동이 없다', () => {
  const st = buildDeadEnd();
  const s = assertSmoothMotion(st, 20, '막다른 역 왕복');
  /* 회차로 방향이 실제로 180° 뒤집혀야 한다 */
  assert.ok(s.locoMax - s.locoMin >= Math.PI * 0.95, `기관차 회차 회전 ${(s.locoMax - s.locoMin).toFixed(2)} rad`);
  assert.ok(s.wagonMax - s.wagonMin >= Math.PI * 0.95, `화차 회차 회전 ${(s.wagonMax - s.wagonMin).toFixed(2)} rad`);
});

test('9) 레일 접선·각도 보간 기본 성질', () => {
  /* 직선은 어디서나 같은 진행 방향 (W→E = atan2(1,0) = +90°) */
  for (const t of [0, 0.5, 1]) assert.ok(Math.abs(wrapAngle(railTangent('W', 'E', t) - Math.PI / 2)) < 1e-9);
  /* 90° 원호: 들어온 접선(E)에서 나가는 접선(N)으로 단조 증가 */
  let prev = railTangent('W', 'N', 0);
  for (let i = 1; i <= 20; i++) {
    const cur = railTangent('W', 'N', i / 20);
    const d = wrapAngle(cur - prev);
    assert.ok(d >= -1e-9 && d < 0.25, `90° 원호 접선 증가분 ${d}`);
    prev = cur;
  }
  assert.ok(Math.abs(wrapAngle(Math.PI - railTangent('W', 'N', 1))) < 0.1, '원호 끝 접선 ≈ 북');
  /* 45° 베지어: E → SE */
  assert.ok(Math.abs(wrapAngle(railTangent('W', 'SE', 0) - Math.PI / 2)) < 0.02);
  assert.ok(Math.abs(wrapAngle(railTangent('W', 'SE', 1) - Math.PI / 4)) < 0.02);
  /* 회차 칸: 중심 전에는 들어온 방향, 중심을 지나면 반대 */
  assert.ok(Math.abs(wrapAngle(railTangent('W', 'W', 0.25) - Math.PI / 2)) < 1e-9);
  assert.ok(Math.abs(wrapAngle(railTangent('W', 'W', 0.5) - Math.PI / 2)) < 1e-9);
  assert.ok(Math.abs(wrapAngle(railTangent('W', 'W', 0.75) + Math.PI / 2)) < 1e-9);
  /* wrapAngle 은 (-π, π] */
  assert.ok(Math.abs(wrapAngle(Math.PI) - Math.PI) < 1e-12);
  assert.ok(Math.abs(wrapAngle(-Math.PI) - Math.PI) < 1e-12);
  assert.ok(Math.abs(wrapAngle(3 * Math.PI / 2) + Math.PI / 2) < 1e-12);
  /* approachAngle: 180° 차이도 한 프레임에 maxRate·dt 를 넘지 않고, 프레임 독립이다(dt 반감 → 두 번에 같은 진도) */
  const cap = YAW_SMOOTH.loco.maxRate * (1 / 60);
  assert.ok(Math.abs(approachAngle(0, Math.PI, 1 / 60, YAW_SMOOTH.loco.k, YAW_SMOOTH.loco.maxRate)) <= cap + 1e-12);
  const half1 = approachAngle(1.0, 1.0 + 0.4, 1 / 120, 18, 99);
  const twice = approachAngle(approachAngle(1.0, 1.0 + 0.4, 1 / 120, 18, 99), 1.0 + 0.4, 1 / 120, 18, 99);
  const whole = approachAngle(1.0, 1.0 + 0.4, 1 / 60, 18, 99);
  assert.ok(Math.abs(half1 - 1.0) > 0 && Math.abs(twice - whole) < 1e-3, '프레임률에 거의 무관한 진도');
  assert.ok(isFinite(approachAngle(1, NaN, 1 / 60, 18, 4.5)) && approachAngle(NaN, 2, 1 / 60, 18, 4.5) === 2);
});
