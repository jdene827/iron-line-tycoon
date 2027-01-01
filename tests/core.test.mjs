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
