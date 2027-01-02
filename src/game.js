/* IRON LINE TYCOON · M2 코어 (선로 위 정류장 · 노선 · 무정차 통과)
   의존성 없음. index.html 이 import 해서 씀.

   M2 규칙 (설계안 v5):
   - 선로(cells)와 정류장(stops)을 분리한다. 정류장은 선로 칸 위에 얹힌다.
   - 열차는 노선(routes)의 정류장에서만 정차하고 나머지 정류장은 통과한다.
   - 저장은 ironline.m2.save, v1 저장은 1회만 변환한다(ironline.m2.migrated). */

export const SCHEMA_VERSION = 3;
export const GRID = 12;

export const PORTS = ['E','W','N','S','NE','NW','SE','SW'];
const OPP = { E:'W', W:'E', N:'S', S:'N', NE:'SW', SW:'NE', NW:'SE', SE:'NW' };
const STEP = { E:[1,0], W:[-1,0], N:[0,-1], S:[0,1], NE:[1,-1], NW:[-1,-1], SE:[1,1], SW:[-1,1] };
export const ORTH = ['E','W','N','S'];

export const PIECES = {
  straight:  { file:'track_straight.glb',        ports:['W','E']  },
  diag:      { file:'track_diag.glb',            ports:['SW','NE'] },
  curve90:   { file:'track_curve_90.glb',        ports:['W','N']  },
  curve45:   { file:'track_curve_45.glb',        ports:['W','SE'] },
  curve45m:  { file:'track_curve_45_mirror.glb', ports:['W','NE'] },
  junction:  { file:'track_junction_t.glb',        ports:['W','E','S'] },
  junctionM: { file:'track_junction_t_mirror.glb', ports:['W','E','S'] },
  /* v21: 45° 분기 — 직선 W–E + 대각 분기 SE/NE (큐 #3893) */
  junction45:  { file:'track_junction_45.glb',        ports:['W','E','SE'] },
  junction45m: { file:'track_junction_45_mirror.glb', ports:['W','E','NE'] },
};

/* v21: 회전은 45° 단위 8종. 기존 4방향 저장(rot 0/90/180/270)도 그대로 유효하다 */
const CW45 = { E:'SE', SE:'S', S:'SW', SW:'W', W:'NW', NW:'N', N:'NE', NE:'E' };
/* 조각 회전은 90° 단위만 쓴다. 45° 회전은 조각 끝점을 격자 밖으로 옮겨
   (W(-0.5,0) → (-0.354,-0.354)) 이웃 칸과 이어지지 않는다 — v21 실측.
   8방향 주행은 회전이 아니라 포트 이름(대각 조각·curve45 두 종)으로 만든다 */
const ROTS = [0,90,180,270];
function rotatePort(p, deg){
  const k = (((deg % 360) + 360) % 360) / 45;
  let out = p;
  for (let i=0;i<k;i++) out = CW45[out];
  return out;
}
export function piecePorts(piece, deg){
  const def = PIECES[piece];
  if (!def) return null;
  return def.ports.map(p=>rotatePort(p, deg));
}
export function findPiece(a, b){
  const want = [a,b].sort().join('|');
  for (const name of Object.keys(PIECES)){
    for (const deg of ROTS){
      if (piecePorts(name, deg).slice().sort().join('|') === want) return { piece:name, rot:deg };
    }
  }
  return null;
}
export function findJunction(ports){
  const want = ports.slice(0,3).slice().sort().join('|');
  for (const name of ['junction','junctionM','junction45','junction45m']){
    for (const deg of ROTS){
      if (piecePorts(name, deg).slice().sort().join('|') === want) return { piece:name, rot:deg };
    }
  }
  return null;
}


/* 두 포트 사이 각도(도) — 조각 선택 규칙의 단일 출처 (v21) */
export function portAngle(a, b){
  const idx = { E:0, SE:1, S:2, SW:3, W:4, NW:5, N:6, NE:7 };
  const d = Math.abs(idx[a] - idx[b]) % 8;
  return Math.min(d, 8 - d) * 45;
}
function findRotFor(name, a, b){
  const want = [a,b].sort().join('|');
  for (const deg of ROTS){
    if (piecePorts(name, deg).slice().sort().join('|') === want) return { piece:name, rot:deg };
  }
  return null;
}
/* 포트 2개에 맞는 조각: 180=직선(직교)/diag(대각), 135=curve45, 90=curve90.
   대각선은 반드시 diag 조각을 쓴다 — straight 를 45° 돌리면 길이가 1.0이라
   대각 거리 1.414 에 못 미쳐 칸 사이가 끊긴다 (v21 실측) */
export function pieceForPorts(a, b){
  const ang = portAngle(a, b);
  if (ang === 45) return null;                 // 45° 코너 조각은 없다 (배치 금지)
  const bothDiag = !ORTH.includes(a) && !ORTH.includes(b);
  if (ang === 180) return (bothDiag ? (findRotFor('diag', a, b) || findPiece(a, b))
                                    : (findRotFor('straight', a, b) || findPiece(a, b)));
  if (ang === 135) return findRotFor('curve45', a, b) || findRotFor('curve45m', a, b) || findPiece(a, b);
  /* 90°인데 둘 다 모서리(대각 이웃끼리)면 조각이 없다 — 한 칸 띄워야 한다 */
  if (ang === 90 && !ORTH.includes(a) && !ORTH.includes(b)) return null;
  return findPiece(a, b);
}

/* ---------- v21: 레일 기하 · 호길이 등속 주행 ----------
   칸 안의 실제 레일을 (들어온 포트 → 나가는 포트)로 만들어 그 위를 등속으로 달린다.
   직선 1.0 · 대각 1.414 · curve45 1.1626(64점 베지어) · curve90 0.7854(반지름 0.5 원호).
   t 는 칸 안 호길이 비율(0~1)이다. */
const PORT_PT = { E:[0.5,0], W:[-0.5,0], N:[0,-0.5], S:[0,0.5],
                  NE:[0.5,-0.5], NW:[-0.5,-0.5], SE:[0.5,0.5], SW:[-0.5,0.5] };
const STEP_PORT = { '1,0':'E', '-1,0':'W', '0,-1':'N', '0,1':'S',
                    '1,-1':'NE', '-1,-1':'NW', '1,1':'SE', '-1,1':'SW' };
export function portOfStep(dx, dz){ return STEP_PORT[(dx|0)+','+(dz|0)] || null; }
/* 45° 회전 (x 동, z 남) — CW45 와 같은 방향 */
function rotPt(pt, k){
  const a = k * Math.PI/4, c = Math.cos(a), s = Math.sin(a);
  const x = pt[0]*c - pt[1]*s, z = pt[0]*s + pt[1]*c;
  const r = (v)=> Math.abs(v) < 1e-9 ? 0 : (Math.abs(Math.abs(v)-0.5) < 1e-9 ? Math.sign(v)*0.5 : v);
  return [r(x), r(z)];
}
function rotPortName(name, k){ let out = name; for (let i=0;i<k;i++) out = CW45[out]; return out; }
/* curve45 정본(에셋과 같은 베지어): W(-0.5,0) → SE(0.5,0.5)
   P1(0,0) P2(0.1464,0.1464) — 큐 스펙, 호길이 1.1626 */
const CURVE45_CANON = (()=>{
  const P0=[-0.5,0], P1=[0,0], P2=[0.1464,0.1464], P3=[0.5,0.5], out=[];
  for (let i=0;i<=32;i++){
    const u=i/32, v=1-u;
    out.push([ v*v*v*P0[0] + 3*v*v*u*P1[0] + 3*v*u*u*P2[0] + u*u*u*P3[0],
               v*v*v*P0[1] + 3*v*v*u*P1[1] + 3*v*u*u*P2[1] + u*u*u*P3[1] ]);
  }
  return out;
})();
/* 거울 정본: W(-0.5,0) → NE(0.5,-0.5) */
const CURVE45_CANON_M = CURVE45_CANON.map(([x,z])=>[x,-z]);
const nearPt = (p,q)=> Math.hypot(p[0]-q[0], p[1]-q[1]) < 1e-6;
function curve45Pts(a, b){
  /* 45° 회전은 격자 밖으로 나간다 — 조각표(pieceForPorts)와 같은 90° 단위 회전만 쓴다 */
  const pick = pieceForPorts(a, b);
  if (pick && (pick.piece === 'curve45' || pick.piece === 'curve45m')){
    const base = pick.piece === 'curve45' ? CURVE45_CANON : CURVE45_CANON_M;
    const pts = base.map(pt=>rotPt(pt, pick.rot/45));
    if (nearPt(pts[0], PORT_PT[a]) && nearPt(pts[pts.length-1], PORT_PT[b])) return pts;
    return pts.slice().reverse();
  }
  return [PORT_PT[a], PORT_PT[b]];
}
/* curve90: GLB 레일은 **칸 모서리**를 중심으로 한 반지름 0.5 원호다 (키링 #3917 실측).
   칸 중심 기준으로 잡으면 경로가 레일보다 0.29칸 안쪽으로 파고들고 포트 접선이 90° 어긋난다 */
function arcPts(a, b){
  const A = PORT_PT[a], B = PORT_PT[b];
  const sx = (a === 'E' || a === 'W') ? Math.sign(A[0]) : Math.sign(B[0]);
  const sz = (a === 'N' || a === 'S') ? Math.sign(A[1]) : Math.sign(B[1]);
  const cx = sx * 0.5, cz = sz * 0.5;               // 두 변이 만나는 모서리
  const a0 = Math.atan2(A[1] - cz, A[0] - cx), a1 = Math.atan2(B[1] - cz, B[0] - cx);
  let d = a1 - a0;
  while (d > Math.PI) d -= Math.PI*2;
  while (d < -Math.PI) d += Math.PI*2;
  const out = [];
  for (let i=0;i<=16;i++){
    const ang = a0 + d*(i/16);
    out.push([cx + 0.5*Math.cos(ang), cz + 0.5*Math.sin(ang)]);
  }
  return out;
}
const geoCache = new Map();
export function railGeom(a, b){
  if (!PORT_PT[a] || !PORT_PT[b]) return null;
  const kk = a+'|'+b;
  const hit = geoCache.get(kk); if (hit) return hit;
  let pts;
  if (a === b){
    /* 회차(되돌아 나가는) 칸: 가장자리 → 중심 → 같은 가장자리 (부이 #3946) */
    pts = [PORT_PT[a], [0, 0], PORT_PT[a]];
    const cum0 = [0, Math.hypot(PORT_PT[a][0], PORT_PT[a][1])];
    cum0.push(cum0[1] * 2);
    const g0 = { pts, cum: cum0, len: cum0[2] || 1 };
    geoCache.set(kk, g0);
    return g0;
  }
  const ang = portAngle(a, b);
  if (ang === 180) pts = [PORT_PT[a], PORT_PT[b]];          // 직선 / 대각
  else if (ang === 135) pts = curve45Pts(a, b);             // 45° 곡선
  else if (ang === 90) pts = arcPts(a, b);                  // 90° 원호
  else pts = [PORT_PT[a], PORT_PT[b]];                      // 45°(없는 조각) — 직선
  const cum = [0];
  for (let i=1;i<pts.length;i++){
    cum.push(cum[i-1] + Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]));
  }
  const g = { pts, cum, len: cum[cum.length-1] || 1 };
  geoCache.set(kk, g);
  return g;
}
/* 호길이 s(절대 거리) → 칸 로컬 좌표 */
function railPosArc(g, s){
  const target = Math.max(0, Math.min(g.len, s));
  let i = 1;
  while (i < g.cum.length-1 && g.cum[i] < target) i++;
  const seg = g.cum[i] - g.cum[i-1] || 1;
  const u = (target - g.cum[i-1]) / seg;
  const p0 = g.pts[i-1], p1 = g.pts[i];
  return [p0[0] + (p1[0]-p0[0])*u, p0[1] + (p1[1]-p0[1])*u];
}
/* 호길이 t(0~1) → 칸 로컬 좌표 */
export function railPos(a, b, t){
  const g = railGeom(a, b);
  if (!g) return [0,0];
  return railPosArc(g, Math.max(0, Math.min(1, t)) * g.len);
}
/* 칸 안 레일 길이 — 등속 주행의 분모 */
export function railLen(a, b){ const g = railGeom(a,b); return g ? g.len : 1; }
/* 레일 위 t 지점의 진행 방향 접선 θ = atan2(dx, dz) (Issue #4)
   앞뒤로 짧은 호길이 표본을 잡아 차분한다 — 직선·원호·베지어 모두 연속이다.
   회차 칸(a===b)은 중심에서 접선이 180° 뒤집히므로, 중심에 서 있는 동안(t<=0.5)은
   들어온 방향을 유지한다. */
export function railTangent(a, b, t){
  const g = railGeom(a, b);
  if (!g) return null;
  const L = g.len, h = Math.min(0.05, L * 0.25);
  const s = Math.max(0, Math.min(1, t)) * L;
  let s0 = Math.max(0, s - h), s1 = Math.min(L, s + h);
  if (a === b){
    const mid = L / 2;
    if (s <= mid){ s1 = Math.min(mid, s + h); }
    else { s0 = Math.max(mid, s - h); }
  }
  const p0 = railPosArc(g, s0), p1 = railPosArc(g, s1);
  const dx = p1[0] - p0[0], dz = p1[1] - p0[1];
  if (Math.abs(dx) < 1e-9 && Math.abs(dz) < 1e-9) return null;
  return Math.atan2(dx, dz);
}
/* 최단 각도 차이 (-π, π] */
export function wrapAngle(a){
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x <= -Math.PI) x += Math.PI * 2;
  return x;
}
/* 기관차 머리의 진행 방향 θ = atan2(dx, dz). 레일 접선을 우선하고, 길이 없으면 tr.dir 로 돌아간다 */
export function trainHeading(st, tr){
  if (tr && tr.path && tr.path.length){
    const [nx, nz] = tr.path[0];
    const cp = cellPorts(tr, nx, nz, st);
    if (cp.entryPort && cp.exitPort){
      const h = railTangent(cp.entryPort, cp.exitPort, tr.t || 0);
      if (h !== null && isFinite(h)) return h;
    }
  }
  if (tr && tr.dir && (tr.dir[0] || tr.dir[1])) return Math.atan2(tr.dir[0], tr.dir[1]);
  return 0;
}
/* 부드러운 회전 기본값 — 기관차·화차 공통 (Issue #4)
   k: 지수 수렴 속도(1/s), maxRate: 최대 각속도(rad/s).
   90° 원호(반지름 0.5)를 속도 1.5로 돌 때 필요 각속도는 약 3.0 rad/s → 여유를 두고 4.5. */
export const YAW_SMOOTH = { loco: { k: 18, maxRate: 4.5 }, wagon: { k: 16, maxRate: 4.5 } };
/* 프레임 독립 각도 보간: 최단 차이 × (1-exp(-k·dt)), 최대 각속도 제한. 스냅·역회전 없음 */
export function approachAngle(cur, target, dt, k, maxRate){
  if (!isFinite(cur)) return target;
  if (!isFinite(target)) return cur;
  const ddt = Math.max(0, dt || 0);
  const d = wrapAngle(target - cur);
  let step = d * (1 - Math.exp(-k * ddt));
  const lim = maxRate * ddt;
  if (step > lim) step = lim; else if (step < -lim) step = -lim;
  return cur + step;
}
/* 기차가 지나온 자취(trail)에 점을 쌓는다 — 뒤차 위치·방향의 단일 출처 (Issue #4) */
export function trailAdd(t, x, z){
  if (!t) return t;
  const last2 = t[t.length - 1];
  if (!last2){ t.push({ x, z, d: 0 }); return t; }
  const step = Math.hypot(x - last2.x, z - last2.z);
  if (step < 0.005) return t;
  t.push({ x, z, d: last2.d + step });
  const total = t[t.length - 1].d;
  while (t.length > 2 && total - t[0].d > 6) t.shift();
  return t;
}
/* 자취를 따라 back 만큼 뒤 지점. 자취가 짧으면 첫 구간 방향으로 뒤를 연장한다(넉넉한 fallback).
   연장식이라 자취가 back 길이를 넘기는 순간에도 위치가 툭 튀지 않는다. */
export function trailSample(t, back, fallback){
  const miss = { x: fallback.x, z: fallback.z, ang: fallback.ang, ok: false };
  if (!t || t.length < 2) return miss;
  const head = t[t.length - 1];
  const want = head.d - back;
  if (want < t[0].d){
    const a = t[0], b = t[1];
    const dx = b.x - a.x, dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz) || 1;
    const extra = t[0].d - want;
    return { x: a.x - dx / segLen * extra, z: a.z - dz / segLen * extra, ang: Math.atan2(dx, dz), ok: false };
  }
  for (let i = t.length - 1; i > 0; i--){
    const a2 = t[i - 1], b2 = t[i];
    if (a2.d <= want){
      const k = (b2.d - want) / (b2.d - a2.d || 1);
      return {
        x: b2.x + (a2.x - b2.x) * k,
        z: b2.z + (a2.z - b2.z) * k,
        ang: Math.atan2(b2.x - a2.x, b2.z - a2.z),
        ok: true
      };
    }
  }
  const a = t[0], b = t[1];
  return { x: a.x, z: a.z, ang: Math.atan2(b.x - a.x, b.z - a.z), ok: true };
}
/* 이 칸에 들어온 포트와 나갈 포트 */
export function cellPorts(tr, nx, nz, st){
  const exitPort = portOfStep(nx - tr.x, nz - tr.z);
  let entryPort = null;
  /* 들어온 방향이 우선이다 — 회차 칸에서는 나갈 포트가 들어온 포트와 같아진다 (부이 #3946) */
  if (tr.dir && (tr.dir[0] || tr.dir[1])){
    const back = portOfStep(tr.dir[0], tr.dir[1]);
    if (back) entryPort = OPP[back];
  }
  if (!entryPort || !exitPort) return { entryPort: entryPort || (exitPort ? OPP[exitPort] : null), exitPort };
  if (entryPort === exitPort){
    // 실제 선로가 앞/뒤로 이어진 정류장 회차 또는 단일 연결 막다른 칸 판정
    if (st){
      const curCell = cellAt(st, tr.x, tr.z);
      const nbPorts = curCell ? (piecePorts(curCell.piece, curCell.rot) || []) : [];
      const isDeadEnd = nbPorts.length === 1 || !nbPorts.some((p) => {
        if (p === exitPort) return false;
        const d = STEP[p];
        const nb = d && cellAt(st, tr.x + d[0], tr.z + d[1]);
        return nb && nb.kind === 'track' && (piecePorts(nb.piece, nb.rot) || []).includes(OPP[p]);
      });
      if (isDeadEnd && !stopAt(st, tr.x, tr.z)) return { entryPort: null, exitPort: null };
    }
    return { entryPort, exitPort, reverse: true };
  }
  /* 조각이 2포트면 그 조각이 진실이다 — 출발 직후처럼 dir 이 "나갈 방향"일 때도 맞는다 (v21 ③) */
  const cell = (st && st.cells) ? st.cells[key(tr.x, tr.z)] : null;
  if (cell && PIECES[cell.piece]){
    const ps = piecePorts(cell.piece, cell.rot);
    if (ps && ps.length === 2 && ps.indexOf(exitPort) >= 0 && ps.indexOf(entryPort) < 0){
      entryPort = ps[0] === exitPort ? ps[1] : ps[0];
    } else if (ps && ps.indexOf(exitPort) < 0){
      // 현재 조각에 없는 방향이라도 실제로 이웃 칸에 선로가 있고 서로 맞물려 있지 않으면 정지
      const nb = cellAt(st, nx, nz);
      if (!nb || nb.kind !== 'track') return { entryPort: null, exitPort: null };
      const np = piecePorts(nb.piece, nb.rot) || [];
      if (!np.includes(OPP[exitPort])) return { entryPort: null, exitPort: null };
    }
  }
  return { entryPort, exitPort };
}

export function parseKey(k){ const [x,z] = k.split(',').map(Number); return [x,z]; }
export function key(x, z){ return x + ',' + z; }

/* ---------- 정류장 종류 (M2 v18) ---------- */
/* 여객은 화물 accepts/demand 를 재사용하지 않는다 (부이 #3774-2).
   역·도시만 승객을 태우고 내린다 — 탄광·제철소에서 여객이 정산되던 빈틈을 막는다 */
export const STOP_KINDS = {
  station:  { name:'역',     cost:150, accepts:[], produces:null, demand:0, paxAccepts:true, paxDemand:3 },
  mine:     { name:'탄광',   cost:120, accepts:[], produces:'coal', demand:0, paxAccepts:false, paxDemand:0 },
  refinery: { name:'제철소', cost:200, accepts:['coal'], produces:'steel', requiresInput:true, demand:0, paxAccepts:false, paxDemand:0 },
  city:     { name:'도시',   cost:180, accepts:['coal','steel'], produces:null, demand:1, paxAccepts:true, paxDemand:3 },
};
export const CARGO_NAME = { coal:'석탄', steel:'철강' };

export const COST = { track: 10, train: 200 };
export const REWARD = { coal: 20, steel: 45 };
export const PAX_FARE = 12;

export function newState(){
  return {
    schema_version: SCHEMA_VERSION,
    money: 2000, day: 1, deliveries: 0, paxTotal: 0,
    cells: {}, stops: {}, routes: {},
    nextStopId: 1, nextRouteId: 1, nextTrainId: 1,
    trains: [],
  };
}

export function normalizeState(st){
  if (!st || typeof st !== 'object') return st;
  if (!st.cells || typeof st.cells !== 'object' || Array.isArray(st.cells)) st.cells = {};
  if (!st.stops || typeof st.stops !== 'object' || Array.isArray(st.stops)) st.stops = {};
  if (!st.routes || typeof st.routes !== 'object' || Array.isArray(st.routes)) st.routes = {};
  if (!Array.isArray(st.trains)) st.trains = [];
  return st;
}
export function cellAt(st, x, z){ return st.cells[key(x,z)] || null; }
export function stopAt(st, x, z){
  if (!st.stops || typeof st.stops !== 'object') return null;
  for (const id of Object.keys(st.stops)){
    const s = st.stops[id];
    if (s.x === x && s.z === z) return s;
  }
  /* 섬식 승강장은 반대편 선로에서도 선다 (v21 — 피클 #3942 / 방장님 '역 통과') */
  for (const id of Object.keys(st.stops)){
    const s = st.stops[id];
    if (s.pair && s.pair[0] === x && s.pair[1] === z) return s;
  }
  return null;
}

/* 섬식 판정: 승강장 쪽(수직) 1칸 옆에 선로가 있으면 그 칸이 짝 (렌더러와 같은 규칙) */
export function islandPair(st, x, z, side){
  const axis = (side === 'NE' || side === 'SW') ? [[1,-1],[-1,1]]
             : (side === 'NW' || side === 'SE') ? [[-1,-1],[1,1]]
             : (side === 'N' || side === 'S') ? [[0,-1],[0,1]] : [[-1,0],[1,0]];
  for (const [dx,dz] of axis){
    const n = cellAt(st, x + dx, z + dz);
    if (n && n.kind === 'track') return [x + dx, z + dz];
  }
  return null;
}

/* ---------- 선로 ---------- */
/* 역(승강장·역사)이 차지하는 인접 칸인지 확인 — 선로가 역을 뚫지 못하게 한다 */
export function stationSideBlocked(st, x, z){
  for (const id of Object.keys(st.stops || {})){
    const s = st.stops[id];
    if (!s || s.pair) continue; // 섬식은 두 선로 사이를 공유한다
    const d = STEP[s.side];
    if (!d) continue;
    if (s.x + d[0] === x && s.z + d[1] === z) return s;
  }
  return null;
}

function trainDin(tr){
  if (tr && Array.isArray(tr.dir) && (tr.dir[0] || tr.dir[1])){
    return Math.sign(tr.dir[0]) + ',' + Math.sign(tr.dir[1]);
  }
  return null;
}

/* 선로가 바뀌었거나 철거됐을 때 영향받는 열차의 경로를 즉시 재계산하거나 세운다 */
function recheckTrainsAfterTrackChange(st, cx, cz){
  for (const tr of st.trains || []){
    const route = st.routes && st.routes[tr.routeId];
    const din0 = stopAt(st, tr.x, tr.z) ? null : trainDin(tr);
    if (tr.stalled){
      const next = route ? resumeRoutePath(st, route, [tr.x, tr.z], din0) : null;
      if (next && next.length){
        tr.path = next;
        if (!din0) tr.dir = [Math.sign(next[0][0] - tr.x), Math.sign(next[0][1] - tr.z)];
        tr.t = 0;
        tr.stalled = false;
        tr._retryT = 0;
      }
      continue;
    }
    if (!Array.isArray(tr.path) || !tr.path.length) continue;
    const hit = tr.path.some((p) => p[0] === cx && p[1] === cz);
    if (!hit) continue;
    const next = route ? resumeRoutePath(st, route, [tr.x, tr.z], din0) : null;
    if (next && next.length){
      tr.path = next;
      if (!din0) tr.dir = [Math.sign(next[0][0] - tr.x), Math.sign(next[0][1] - tr.z)];
    } else {
      tr.path = [];
      tr.stalled = true;
    }
  }
}

export function placeTrack(st, x, z, piece, rot){
  if (x < 0 || z < 0 || x >= GRID || z >= GRID) return { ok:false, reason:'맵 밖입니다' };
  const cur = cellAt(st, x, z);
  if (cur && cur.kind !== 'track') return { ok:false, reason:'다른 건물이 있습니다' };
  if (!cur && stationSideBlocked(st, x, z))
    return { ok:false, reason:'역(승강장) 방향에는 선로를 놓을 수 없습니다' };
  if (cur && cur.piece === piece && cur.rot === rot) return { ok:true, unchanged:true };
  if (st.money < COST.track && !cur) return { ok:false, reason:'자금 부족' };
  if (!cur) st.money -= COST.track;
  st.cells[key(x,z)] = { kind:'track', piece, rot };
  recheckTrainsAfterTrackChange(st, x, z);
  return { ok:true, cost: cur ? 0 : COST.track };
}

/* ---------- 1칸 폭 U턴 / 배치 트랜잭션 가드 (v21) ---------- */
/* 두 선로 칸이 서로 마주 보고 있고 남은 포트까지 같은 방향이면 1칸 폭 U턴이다.
   새로 생기는 U턴만 설치를 막고, 저장본에 이미 있는 주행은 그대로 허용한다 (AGENTS.md 철길 규칙). */
export function tightUTurnCells(st){
  const out = new Set();
  for (const k of Object.keys(st.cells)){
    const c = st.cells[k];
    if (!c || c.kind !== 'track') continue;
    const ps = piecePorts(c.piece, c.rot) || [];
    if (ps.length !== 2) continue;
    const [x, z] = k.split(',').map(Number);
    for (const p of ps){
      const nx = x + STEP[p][0], nz = z + STEP[p][1];
      const n = cellAt(st, nx, nz);
      if (!n || n.kind !== 'track') continue;
      const np = piecePorts(n.piece, n.rot) || [];
      if (np.length !== 2 || np.indexOf(OPP[p]) < 0) continue;
      const o1 = ps.find((q) => q !== p), o2 = np.find((q) => q !== OPP[p]);
      if (o1 && o2 && o1 === o2){
        out.add(k);
        out.add(nx + ',' + nz);
      }
    }
  }
  return [...out];
}

/* 배치(탭·드래그) 전 상태 스냅샷. 거부되면 셀과 자금을 이 시점 그대로 복원한다. */
export function snapshotTrackGuard(st){
  return { cells: JSON.stringify(st.cells), money: st.money, uturns: new Set(tightUTurnCells(st)) };
}

/* 스냅샷 이후 새로 생긴 1칸 폭 U턴이 있는지 */
export function hasNewTightUTurn(st, guard){
  return tightUTurnCells(st).some((k) => !guard.uturns.has(k));
}

/* 거부된 배치를 시작 시점으로 되돌린다 (셀 + 자금) */
export function restoreTrackGuard(st, guard){
  st.cells = JSON.parse(guard.cells);
  st.money = guard.money;
}

/* 선로 칸을 지운다. 정류장이 얹혀 있으면 정류장도 함께 정리하고 환불한다. */
export function removeAt(st, x, z){
  const cur = cellAt(st, x, z);
  if (!cur) return { ok:false, reason:'지울 것이 없습니다' };
  let refund = 0;
  const s = stopAt(st, x, z);
  if (s){
    const def = STOP_KINDS[s.kind];
    refund += def ? def.cost : 0;
    removeStop(st, s.id);
  }
  if (cur.kind === 'track'){
    refund += COST.track;
    delete st.cells[key(x,z)];
    recheckTrainsAfterTrackChange(st, x, z);
  }
  return { ok:true, refund };
}

/* ---------- 정류장 (선로 칸 위) ---------- */
export function placeStop(st, x, z, kind, side){
  const def = STOP_KINDS[kind];
  if (!def) return { ok:false, reason:'없는 정류장 종류입니다' };
  const cell = cellAt(st, x, z);
  if (!cell || cell.kind !== 'track') return { ok:false, reason:'먼저 선로를 깔아 주세요' };
  if (stopAt(st, x, z)) return { ok:false, reason:'이 칸에 이미 정류장이 있습니다' };
  /* 정류장은 직선(가로·세로·대각) 칸에만 — 곡선·분기 칸은 승강장이 레일을 가로지른다 (피클 #3962) */
  if (cell.piece !== 'straight' && cell.piece !== 'diag')
    return { ok:false, reason:'정류장은 직선 칸에만 놓을 수 있습니다 — 곡선·분기 칸은 피해서 놓아 주세요' };
  const sd = side || autoSide(st, x, z);
  const pair = islandPair(st, x, z, sd);
  const dside = STEP[sd];
  if (dside && !pair && cellAt(st, x + dside[0], z + dside[1])){
    return { ok:false, reason:'역 쪽에 이미 선로가 있습니다 — 빈 공간이 있는 직선 칸에 놓아 주세요' };
  }
  if (st.money < def.cost) return { ok:false, reason:'자금 부족' };
  st.money -= def.cost;
  const id = 's' + st.nextStopId++;
  const rec = { id, kind, x, z, side: sd };
  if (pair && !stopAt(st, pair[0], pair[1])) rec.pair = pair;   // 섬식이면 반대편 선로도 이 정류장이 받는다
  st.stops[id] = rec;
  return { ok:true, id, cost:def.cost, stop: st.stops[id] };
}

/* 승강장이 붙는 쪽: 선로 축의 수직 방향 중 이웃이 빈 쪽 */
export function autoSide(st, x, z){
  const cell = cellAt(st, x, z);
  const ports = cell ? (piecePorts(cell.piece, cell.rot) || []) : [];
  /* 대각 선로면 승강장은 나머지 두 모서리 쪽에 선다 (v21 — 키링 #3908 ④) */
  const isDiag = ports.length > 0 && ports.every(p=>p==='NE'||p==='NW'||p==='SE'||p==='SW');
  let cands;
  if (isDiag){
    const has = new Set(ports);
    cands = (has.has('NE') && has.has('SW')) ? ['NW','SE'] : ['NE','SW'];
  } else {
    const vertical = ports.includes('N') || ports.includes('S');
    cands = vertical ? ['E','W'] : ['N','S'];
  }
  for (const side of cands){
    const [dx,dz] = STEP[side];
    const nb = cellAt(st, x+dx, z+dz);
    if (!nb) return side;
  }
  return cands[0];
}

export function removeStop(st, id){
  const s = st.stops[id];
  if (!s) return { ok:false };
  delete st.stops[id];
  for (const rid of Object.keys(st.routes)){
    const r = st.routes[rid];
    r.stops = r.stops.filter(sid => sid !== id);
    if (r.stops.length < 2) delete st.routes[rid];
  }
  for (const tr of st.trains){
    if (tr.routeId && !st.routes[tr.routeId]) tr.stalled = true;
  }
  return { ok:true };
}

export function flipStopSide(st, id){
  const s = st.stops[id];
  if (!s) return { ok:false };
  const next = { N:'S', S:'N', E:'W', W:'E', NE:'SW', SW:'NE', NW:'SE', SE:'NW' }[s.side] || 'N';
  const d = STEP[next];
  if (d && !s.pair && cellAt(st, s.x + d[0], s.z + d[1])){
    return { ok:false, reason:'반대편에 선로가 있어 역 방향을 바꿀 수 없습니다' };
  }
  s.side = next;
  return { ok:true, side:s.side };
}

/* ---------- 노선 ---------- */
export function createRoute(st, type, stopIds){
  const ids = (stopIds || []).filter(id => st.stops[id]);
  if (ids.length < 2) return { ok:false, reason:'정류장을 2곳 이상 골라 주세요' };
  const n = st.nextRouteId++;
  const id = 'r' + n;
  st.routes[id] = { id, name:'노선 ' + n, type: type === 'passenger' ? 'passenger' : 'freight', stops: ids, loop: true };
  return { ok:true, id, route: st.routes[id] };
}
export function deleteRoute(st, id){
  if (!st.routes[id]) return { ok:false };
  delete st.routes[id];
  for (const tr of st.trains) if (tr.routeId === id) tr.stalled = true;
  return { ok:true };
}

/* ---------- 경로 탐색 (선로 포트 그래프) ---------- */
function neighborsOf(st, x, z){
  const out = [];
  const cell = cellAt(st, x, z);
  if (!cell || cell.kind !== 'track') return out;
  const ports = piecePorts(cell.piece, cell.rot) || [];
  for (const p of ports){
    const [dx,dz] = STEP[p];
    const nx = x+dx, nz = z+dz;
    const nb = cellAt(st, nx, nz);
    if (!nb || nb.kind !== 'track') continue;
    const np = piecePorts(nb.piece, nb.rot) || [];
    if (np.includes(OPP[p])) out.push([nx,nz]);
  }
  return out;
}

export function findPath(st, from, to, penalty, weight, hard, din0){
  if (!from || !to) return null;
  const start = key(from[0], from[1]);
  const goal = key(to[0], to[1]);
  if (!cellAt(st, from[0], from[1]) || !cellAt(st, to[0], to[1])) return null;
  if (start === goal) return [from];
  /* 균일 비용이면 예전 BFS와 같은 최단 경로. penalty 칸은 비싸게 매겨
     대피선·복선이 있으면 그쪽으로 돌아오게 한다 (교행의 바탕) */
  /* 상태는 (칸, 들어온 방향)이다 — 분기에서 135° 되꺾임(V자)을 막는다 (부이 #3915 필수 1) */
  const SKEY = (k, din)=> k + (din ? '|' + din : '');
  const dist = new Map([[SKEY(start, din0 || null), 0]]);
  const prev = new Map();
  const seen = new Set();
  const open = [[0, from, din0 || null]];
  while (open.length){
    open.sort((a,b)=> a[0] - b[0]);
    const [d, cur, din] = open.shift();
    const ck = key(cur[0], cur[1]);
    const sk = SKEY(ck, din);
    if (seen.has(sk)) continue;
    seen.add(sk);
    if (ck === goal){
      const path = [cur];
      let k = sk;
      while (true){
        const p = prev.get(k);
        if (!p) break;
        path.unshift([p[0], p[1]]);
        k = SKEY(key(p[0], p[1]), p[2]);
      }
      return path;
    }
    for (const nb of neighborsOf(st, cur[0], cur[1])){
      const nk = key(nb[0], nb[1]);
      const outDx = nb[0]-cur[0], outDz = nb[1]-cur[1];
      const nsk = SKEY(nk, outDx + ',' + outDz);
      if (seen.has(nsk)) continue;
      if (din){
        const [ix, iz] = din.split(',').map(Number);
        const dot = ix*outDx + iz*outDz;
        const mi = Math.hypot(ix, iz) || 1, mo = Math.hypot(outDx, outDz) || 1;
        if (dot/(mi*mo) < -1e-9) continue;      // 90° 넘는 회전은 금지
      }
      /* hard = 방금 도착한 칸. '출발하자마자 그 칸으로 되돌아서는' 첫 걸음만 비싸게 매긴다.
         종점에서 제자리 U턴 대신 고리를 돌아 나가게 하려는 것 (키링 #3811) */
      const w = 1 + ((hard && ck === start && nk === hard) ? 60 : 0)
                  + ((penalty && penalty.has(nk) && nk !== goal) ? (weight || 6) : 0);
      const nd = d + w;
      if (!dist.has(nsk) || nd < dist.get(nsk)){ dist.set(nsk, nd); prev.set(nsk, [cur[0], cur[1], din]); open.push([nd, nb, outDx + ',' + outDz]); }
    }
  }
  return null;
}

/* 노선 순환 경로: 정류장 순서대로 이어 붙인다 */
export function routeLoopPath(st, route, fromCell, avoidCell){
  const cells = route.stops.map(id => { const s = st.stops[id]; return s ? [s.x, s.z] : null; }).filter(Boolean);
  if (cells.length < 2) return null;
  let startIdx = 0;
  if (fromCell){
    let best = Infinity;
    cells.forEach((c,i)=>{
      const d = Math.abs(c[0]-fromCell[0]) + Math.abs(c[1]-fromCell[1]);
      if (d < best){ best = d; startIdx = i; }
    });
  }
  const path = [];
  const used = new Set();               // 이미 지난 칸: 되돌아오는 다리에서 피한다
  let prevEnd = avoidCell || null;      // 각 구간은 '방금 도착한 칸'으로 되돌아가지 않는다
  let dinCarry = null;                  // 구간 사이로 넘기는 진입 방향
  for (let i=0;i<cells.length;i++){
    const a = cells[(startIdx+i) % cells.length];
    const b = cells[(startIdx+i+1) % cells.length];
    /* 첫 구간에서는 방금 지나온 칸을 아주 비싸게 매긴다 — 종점에서 제자리 U턴 대신
       고리가 있으면 고리를 돌아 나가게 된다 (키링 #3784). 막다른 선로면 그대로 되돌아온다.
       이미 지난 칸은 비싸게 → 대피선·복선이 있으면 그 줄로 돌아온다 */
    const pen = new Set(used);
    const hard = prevEnd ? key(prevEnd[0], prevEnd[1]) : null;
    /* 앞 구간에서 넘어온 진입 방향을 그대로 넘긴다 — 정류장이 분기 칸에 있어도
       구간 경계에서 135° 되꺾임이 풀리지 않게 (부이 #3930 메모) */
    let leg = findPath(st, a, b, pen.size ? pen : null, 6, hard, dinCarry);
    /* 막다른 종점(정류장 칸)에서는 되돌아서는 걸 허용하고, 일반 선로 끊김에선 유턴하지 않고 멈춘다 */
    const aIsStop = !!(a && stopAt(st, a[0], a[1]));
    if (!leg && dinCarry && aIsStop) leg = findPath(st, a, b, pen.size ? pen : null, 6, hard, null);
    if (!leg) return null;
    for (const c of leg.slice(1)){ path.push(c); used.add(key(c[0], c[1])); }
    if (leg.length >= 2){
      const p0 = leg[leg.length-2], p1 = leg[leg.length-1];
      dinCarry = (p1[0]-p0[0]) + ',' + (p1[1]-p0[1]);
    }
    prevEnd = leg[leg.length - 1];
  }
  return path;
}

/* 선로 중간에 멈춘 열차가 현재 칸에서 진행 방향(din0)을 유지한 채 실제로 1칸씩 이어지는 경로를 돌려준다 */
function resumeRoutePath(st, route, fromCell, din0){
  if (!route || !fromCell) return null;
  const cells = route.stops.map(id => { const s = st.stops[id]; return s ? [s.x, s.z] : null; }).filter(Boolean);
  if (cells.length < 2) return null;
  const onStop = cells.some((c) => c[0] === fromCell[0] && c[1] === fromCell[1]);
  if (onStop){
    const loop = routeLoopPath(st, route, fromCell);
    return (loop && loop.length) ? loop : null;
  }
  let bestToStop = null;
  let bestStop = null;
  for (const c of cells){
    const leg = findPath(st, fromCell, c, null, 0, null, din0 || null);
    if (leg && leg.length >= 2 && (!bestToStop || leg.length < bestToStop.length)){
      bestToStop = leg;
      bestStop = c;
    }
  }
  if (!bestToStop || !bestStop) return null;
  const tail = routeLoopPath(st, route, bestStop);
  const path = bestToStop.slice(1).concat(tail || []);
  return path.length ? path : null;
}

/* ---------- 기차 ---------- */
export const TRAIN_LEN = 0.34 + 1.0 + 0.78;   // 뒤 물러남 + 기관차 + 화차 간격
export const SPEED = 1.5;
const DWELL = 0.9;
const WAIT_ALERT = 8;                          // 8초 이상 진전 없으면 알림 (설계안 v5 §3.4 규칙 F)

/* ---------- 블록 (v19: 구간 점유) ---------- */
/* 분기점(분기 조각 칸)과 분기점 사이 = 블록 1개. 분기점이 없으면 순환로 전체가 1블록. */
function isPassingPoint(st, x, z){
  const c = cellAt(st, x, z);
  if (!c || c.kind !== 'track') return false;
  return c.piece === 'junction' || c.piece === 'junctionM';
}
const _blkCache = new Map();
function blockSignature(st, route){
  let jn = 0, jr = 0;
  for (const k of Object.keys(st.cells)){
    const c = st.cells[k];
    if (c.piece !== 'junction' && c.piece !== 'junctionM') continue;
    const [x,z] = k.split(',').map(Number);
    jn++; jr += x*7 + z*13 + (c.rot || 0);
  }
  return route.stops.join(',') + '|' + Object.keys(st.cells).length + '|' + Object.keys(st.stops).length + '|' + jn + '|' + jr;
}
export function routeBlocks(st, route){
  const sig = blockSignature(st, route);
  const hit = _blkCache.get(route.id);
  if (hit && hit.sig === sig) return hit;
  const out = { sig, blockOf:new Map(), count:1, cycle:false };
  const first = st.stops[route.stops[0]];
  const path = first ? routeLoopPath(st, route, [first.x, first.z]) : null;
  if (path && path.length){
    /* 순환 여부: 같은 칸을 '같은 방향'으로 두 번 지나면 순환로가 아니다.
       반대 방향으로 다시 지나는 것은 대피선 교행으로 정상 (본선 상행 / 대피선 하행) */
    let repeat = false;
    const seenDir = new Set();
    const dirs = new Map();          // 칸 → 지나간 방향들
    const stopKeys = new Set(route.stops.map(id => st.stops[id]).filter(Boolean).map(s => key(s.x, s.z)));
    /* 첫 칸도 방향을 갖도록 출발 정류장에서 시작한다 (안 그러면 첫 칸의 방향이 빠져 겹침을 놓친다) */
    const startStop = st.stops[route.stops[0]];
    let px = startStop ? startStop.x : null;
    let pz = startStop ? startStop.z : null;
    const loopCells = new Set();
    for (const [x,z] of path){
      const k = key(x, z);
      loopCells.add(k);
      if (px !== null){
        const dx = Math.sign(x - px), dz = Math.sign(z - pz);
        const dk = k + '|' + dx + ',' + dz;
        if (seenDir.has(dk)) repeat = true;
        seenDir.add(dk);
        if (!dirs.has(k)) dirs.set(k, new Set());
        dirs.get(k).add(dx + ',' + dz);
      }
      px = x; pz = z;
    }
    /* 왕복이 겹치는 칸(정류장 칸 제외)이 하나라도 있으면 두 대가 정면으로 만나 멈춘다.
       분기 칸도 겹침으로 센다 (부이 #3745). 대피 가능 구간 판정은 v20 과제. */
    let overlap = false;
    for (const [k, ds] of dirs){
      if (ds.size < 2) continue;
      if (stopKeys.has(k)) continue;
      overlap = true; break;
    }
    out.cycle = !repeat && !overlap;
    out.overlap = overlap;
    /* 블록: 순환로를 따라가며 분기점마다 끊는다. 본선·대피선이 같은 분기점 사이에 있으면
       한 블록으로 묶인다 → 두 대가 같은 블록에서 따라가기만 하고 서로 비켜가지는 못한다.
       (분기 칸을 따로 블록으로 떼면 2대에서도 서로 물고 늘어져 실측 정지 → 되돌림. v20 과제) */
    let idx = 0;
    for (const [x,z] of path){
      if (isPassingPoint(st, x, z)) idx++;
      const k = key(x, z);
      if (!out.blockOf.has(k)) out.blockOf.set(k, idx);
    }
    /* 순환로는 마지막 구간과 첫 구간이 같은 구간이다 — 그대로 세면 블록이 하나 많아져
       2대가 들어가고 서로 상대 블록을 기다리며 영구 정지한다 (부이 #3806).
       순환로일 때는 마지막 블록을 첫 블록으로 합친다 */
    if (out.cycle && idx > 0){
      for (const [k, v] of out.blockOf) if (v === idx) out.blockOf.set(k, 0);
      out.count = idx;
    } else {
      out.count = idx + 1;
    }
  }
  _blkCache.set(route.id, out);
  return out;
}
/* 순환로 정원: 블록 수가 열차 수보다 많아야 한다. 같으면 서로 상대 블록을 기다려 멈춘다. */
export function routeCapacity(st, route){
  const bl = routeBlocks(st, route);
  if (!bl.cycle) return 1;                       // 왕복 겹침·같은 방향 중복이 있으면 한 대만
  /* 블록 수 > 열차 수가 원칙이지만, 대피선 분기 칸은 두 방향이 함께 쓰므로
     3대부터는 서로 물고 늘어지는 경우가 실측으로 나왔다 → 지금은 2대까지 (v19 안전 상한) */
  return Math.max(1, Math.min(2, bl.count - 1));
}
/* 노선이 지나는 칸 집합 (선로 공유 판정용) */
export function routeCellSet(st, route){
  const first = st.stops[route.stops[0]];
  const path = first ? routeLoopPath(st, route, [first.x, first.z]) : null;
  return new Set((path || []).map(c => key(c[0], c[1])));
}
export function canAdmitTrain(st, routeId){
  const route = st.routes[routeId || Object.keys(st.routes)[0]];
  if (!route) return { ok:false, reason:'먼저 노선을 만들어 주세요' };
  /* 다른 노선 열차와 선로를 공유하면 마주 보고 영구 정지한다 → 투입 단계에서 거부 (부이 #3696) */
  const mineCells = routeCellSet(st, route);
  for (const t of st.trains){
    if (t.routeId === route.id) continue;
    const other = st.routes[t.routeId];
    if (!other) continue;
    const oc = routeCellSet(st, other);
    for (const k of mineCells){
      if (oc.has(k)) return { ok:false, reason:'다른 노선 열차와 선로를 함께 써서 지금은 투입할 수 없습니다. 선로를 따로 깔아 주세요' };
    }
  }
  const cap = routeCapacity(st, route);
  const here = st.trains.filter(t => t.routeId === route.id).length;
  if (here >= cap){
    const bl = routeBlocks(st, route);
    if (!bl.cycle) return { ok:false, reason:'단선이라 한 대만 다닐 수 있어요. 선로를 순환으로 이어 두면 두 대까지 됩니다' };
    if (bl.count <= 1) return { ok:false, reason:'단선이라 한 대만 다닐 수 있어요. 복선(대피선)을 깔면 두 대까지 됩니다' };
    return { ok:false, reason:'이 순환로는 열차 ' + cap + '대까지입니다 (블록 ' + bl.count + '개)' };
  }
  return { ok:true, capacity:cap, blocks:routeBlocks(st, route).count };
}

export function dispatchTrain(st, routeId){
  const rid = routeId || Object.keys(st.routes)[0];
  const route = st.routes[rid];
  if (!route) return { ok:false, reason:'먼저 노선을 만들어 주세요' };
  if (st.money < COST.train) return { ok:false, reason:'자금 부족' };
  const gate = canAdmitTrain(st, rid);
  if (!gate.ok) return gate;
  const first = st.stops[route.stops[0]];
  if (!first) return { ok:false, reason:'노선의 정류장이 사라졌습니다' };
  const path = routeLoopPath(st, route, [first.x, first.z]);
  if (!path || !path.length) return { ok:false, reason:'노선이 선로로 이어지지 않았습니다' };
  /* 이미 열차가 선 자리는 건너뛰고 빈 칸에서 투입한다 (여러 대 운행) */
  const taken = new Set(), takenBlocks = new Set();
  const bl = routeBlocks(st, route);
  for (const t of st.trains){
    for (const k of [key(t.x, t.z)].concat(t.hist || [])){
      taken.add(k);
      const b = bl.blockOf.get(k);
      if (b !== undefined) takenBlocks.add(b);
    }
  }
  let startIdx = -1;
  for (let i=0;i<path.length;i++){
    const k = key(path[i][0], path[i][1]);
    const b = bl.blockOf.get(k);
    if (taken.has(k)) continue;
    if (b !== undefined && takenBlocks.has(b)) continue;   // 같은 블록에 두 대를 넣지 않는다
    startIdx = i; break;
  }
  if (startIdx < 0) return { ok:false, reason:'선로가 열차로 가득 찼습니다' };
  const startCell = path[startIdx];
  st.money -= COST.train;
  const prevCells = [];
  if (path.length >= 2){
    for (let k = Math.min(2, path.length - 1); k >= 1; k--){
      const idx = (startIdx - k + path.length) % path.length;
      prevCells.push([path[idx][0], path[idx][1]]);
    }
  }
  const tr = {
    id: st.nextTrainId++, routeId: rid,
    x: startCell[0], z: startCell[1], path: path.slice(startIdx+1), t: 0.5, dir: null,   // 칸 가운데에서 출발
    hist: [], prev: prevCells, len: TRAIN_LEN,
    cargo: null, pax: 0, paxFrom: null, dwell: DWELL, stalled: false,
    waitT: 0, waitAlert: false,
    deliveries: 0, cargoCount: 0,
  };
  if (tr.path.length){
    tr.dir = [Math.sign(tr.path[0][0]-tr.x), Math.sign(tr.path[0][1]-tr.z)];
  }
  st.trains.push(tr);
  return { ok:true, train: tr.id, cost: COST.train };
}

export function removeTrain(st, id){
  const i = st.trains.findIndex(t => t.id === id);
  if (i < 0) return { ok:false };
  st.trains.splice(i, 1);
  return { ok:true, refund: COST.train };
}

/* 정류장 도착 처리: 노선 타입에 따라 화물/여객을 실고 내린다 */
/* 이 노선으로 돈을 벌 수 있는 정류장이 하나라도 있는가 */
function routeCanEarn(st, route){
  if (!route) return true;
  return route.stops.some(id=>{
    const sp = st.stops[id], def = sp && STOP_KINDS[sp.kind];
    if (!def) return false;
    return route.type === 'freight'
      ? !!(def.produces || (def.accepts && def.accepts.length))
      : !!(def.paxAccepts || def.paxDemand > 0);
  });
}


function checkMilestone(st, events){
  const goals = [
    { n: 5, bonus: 250, label: '수송 5회 달성' },
    { n: 12, bonus: 400, label: '수송 12회 달성' },
    { n: 25, bonus: 700, label: '수송 25회 달성' },
  ];
  st.milestones = st.milestones || {};
  for (const g of goals){
    if (st.deliveries >= g.n && !st.milestones[g.n]){
      st.milestones[g.n] = true;
      st.money += g.bonus;
      st.incomeTotal = (st.incomeTotal || 0) + g.bonus;
      events.push({ type:'milestone', n:g.n, bonus:g.bonus, label:g.label });
    }
  }
}

function handleStop(st, tr, stop, events){
  const route = st.routes[tr.routeId];
  const def = STOP_KINDS[stop.kind];
  if (!def) return;
  /* 정차했는데 이 노선으로는 수익이 날 수 없으면 그 자리에서 이유를 알린다 (뮤즈 #3782-1) */
  if (route && !tr.noIncomeWarned && !routeCanEarn(st, route)){
    tr.noIncomeWarned = true;
    events.push({ type:'no_income', train:tr.id, route:route.id, routeType:route.type });
  }
  if (route.type === 'freight'){
    let earned = 0;
    if (tr.cargo && def.accepts.includes(tr.cargo)){
      const lvMult = (stop.lv || 1) >= 3 ? 1.75 : ((stop.lv || 1) === 2 ? 1.35 : 1);
      earned += Math.round((REWARD[tr.cargo] || 0) * lvMult);
      st.money += earned;
      st.incomeTotal = (st.incomeTotal || 0) + earned;
      st.deliveries += 1;
      tr.deliveries += 1;
      if (def.requiresInput && tr.cargo === 'coal'){
        stop.bufferCoal = (stop.bufferCoal || 0) + 1;
      }
      stop.xp = (stop.xp || 0) + 1;
      const oldLv = stop.lv || 1;
      const newLv = stop.xp >= 8 ? 3 : (stop.xp >= 3 ? 2 : 1);
      if (newLv > oldLv){
        stop.lv = newLv;
        const bonus = newLv === 2 ? 80 : 160;
        st.money += bonus;
        st.incomeTotal += bonus;
        events.push({ type:'stop_levelup', stop:stop.id, kind:stop.kind, lv:newLv, bonus });
      }
      events.push({ type:'unload', train:tr.id, cargo:tr.cargo, money:earned, stop:stop.id });
      checkMilestone(st, events);
      tr.cargo = null;
    }
    if (!tr.cargo && def.produces && (!def.requiresInput || (stop.bufferCoal || 0) > 0)){
      if (def.requiresInput) stop.bufferCoal = Math.max(0, (stop.bufferCoal || 0) - 1);
      tr.cargo = def.produces;
      tr.cargoCount += 1;
      events.push({ type:'load', train:tr.id, cargo:tr.cargo, stop:stop.id });
    }
  } else {
    let earned = 0;
    if (tr.pax > 0 && def.paxAccepts){
      let unitFare = PAX_FARE;
      if (Array.isArray(tr.paxFrom) && tr.paxFrom.length === 2){
        const d = Math.hypot(stop.x - tr.paxFrom[0], stop.z - tr.paxFrom[1]);
        unitFare = Math.max(4, Math.round(PAX_FARE * (0.4 + d * 0.2)));
      }
      const lvMult = (stop.lv || 1) >= 3 ? 1.75 : ((stop.lv || 1) === 2 ? 1.35 : 1);
      earned = Math.round(tr.pax * unitFare * lvMult);
      st.money += earned;
      st.incomeTotal = (st.incomeTotal || 0) + earned;
      st.paxTotal += tr.pax;
      st.deliveries += 1;
      stop.xp = (stop.xp || 0) + 1;
      const oldLv = stop.lv || 1;
      const newLv = stop.xp >= 8 ? 3 : (stop.xp >= 3 ? 2 : 1);
      if (newLv > oldLv){
        stop.lv = newLv;
        const bonus = newLv === 2 ? 80 : 160;
        st.money += bonus;
        st.incomeTotal += bonus;
        events.push({ type:'stop_levelup', stop:stop.id, kind:stop.kind, lv:newLv, bonus });
      }
      events.push({ type:'unload_pax', train:tr.id, pax:tr.pax, money:earned, stop:stop.id });
      checkMilestone(st, events);
      tr.pax = 0;
      tr.paxFrom = null;
    }
    if (def.paxDemand > 0 && tr.pax === 0){
      tr.pax = def.paxDemand;
      tr.paxFrom = [stop.x, stop.z];
      events.push({ type:'load_pax', train:tr.id, pax:tr.pax, stop:stop.id });
    }
  }
}

function holdTrain(tr, dt, events){
  tr.waitT = (tr.waitT || 0) + dt;
  if (tr.waitT >= WAIT_ALERT && !tr.waitAlert){
    tr.waitAlert = true;
    events.push({ type:'waiting', train:tr.id, sec:Math.round(tr.waitT) });
  }
}

export function tick(st, dt){
  const events = [];
  normalizeState(st);
  if (!Array.isArray(st.trains)) st.trains = [];   // trains 키가 없는 저장도 죽지 않게 (부이 #3677 필수 2)
  /* 점유 지도: 머리 칸 + 꼬리 칸(편성 길이) + 블록 */
  const cellOwner = new Map();    // "x,z" → trainId
  const blockOwner = new Map();   // "rid:block" → trainId
  for (const tr of st.trains){
    const route = st.routes[tr.routeId];
    const bl = route ? routeBlocks(st, route) : null;
    /* 칸 점유는 머리 + 꼬리(편성 길이) 전부 — 물리적 겹침 방지 */
    for (const k of [key(tr.x, tr.z)].concat(tr.hist || [])){
      if (!cellOwner.has(k)) cellOwner.set(k, tr.id);
    }
    /* 블록 점유는 머리 칸 기준. 꼬리는 칸 점유가 막아 주므로 블록을 오래 쥐지 않는다
       (블록을 꼬리까지 쥐면 3블록 순환로에서 두 대가 서로를 기다려 멈춘다) */
    if (!bl) continue;
    const b = bl.blockOf.get(key(tr.x, tr.z));
    if (b === undefined) continue;
    const bk = tr.routeId + ':' + b;
    if (!blockOwner.has(bk)) blockOwner.set(bk, tr.id);
  }
  for (const tr of st.trains){
    if (tr.stalled){
      tr._retryT = (tr._retryT || 0) + dt;
      if (tr._retryT >= 0.5){
        tr._retryT = 0;
        const r = st.routes && st.routes[tr.routeId];
        const cur = cellAt(st, tr.x, tr.z);
        if (r && cur && cur.kind === 'track'){
          const din0 = stopAt(st, tr.x, tr.z) ? null : trainDin(tr);
          const next = resumeRoutePath(st, r, [tr.x, tr.z], din0);
          if (next && next.length){
            tr.path = next;
            if (!din0) tr.dir = [Math.sign(next[0][0] - tr.x), Math.sign(next[0][1] - tr.z)];
            tr.t = 0;
            tr.stalled = false;
          }
        }
      }
      if (tr.stalled) continue;
    }
    if (tr.dwell > 0){
      tr.dwell -= dt;
      if (tr.dwell > 0) continue;
      tr.dwell = 0;
    }
    if (!tr.path.length){
      const route = st.routes[tr.routeId];
      if (!route){ tr.stalled = true; events.push({ type:'stall', train:tr.id }); continue; }
      const din0 = stopAt(st, tr.x, tr.z) ? null : trainDin(tr);
      const next = resumeRoutePath(st, route, [tr.x, tr.z], din0);
      if (!next || !next.length){ tr.stalled = true; events.push({ type:'stall', train:tr.id }); continue; }
      tr.path = next;
      if (!din0) tr.dir = [Math.sign(next[0][0]-tr.x), Math.sign(next[0][1]-tr.z)];
    }
    const [nx,nz] = tr.path[0];
    const nk = key(nx, nz);
    const nextCell = cellAt(st, nx, nz);
    const curCell = cellAt(st, tr.x, tr.z);
    const cpCheck = (curCell && nextCell && curCell.kind === 'track' && nextCell.kind === 'track')
      ? cellPorts(tr, nx, nz, st) : null;
    if (!curCell || !nextCell || curCell.kind !== 'track' || nextCell.kind !== 'track' || !cpCheck || !cpCheck.entryPort || !cpCheck.exitPort){
      const route2 = st.routes[tr.routeId];
      const din0 = stopAt(st, tr.x, tr.z) ? null : trainDin(tr);
      const reroute = route2 ? resumeRoutePath(st, route2, [tr.x, tr.z], din0) : null;
      if (reroute && reroute.length){
        tr.path = reroute;
        if (!din0) tr.dir = [Math.sign(reroute[0][0] - tr.x), Math.sign(reroute[0][1] - tr.z)];
      } else {
        tr.path = [];
        tr.stalled = true;
        events.push({ type:'stall', train:tr.id });
      }
      continue;
    }
    const owner = cellOwner.get(nk);
    if (owner !== undefined && owner !== tr.id){ holdTrain(tr, dt, events); continue; }
    const route = st.routes[tr.routeId];
    const bl = route ? routeBlocks(st, route) : null;
    if (bl){
      const nb = bl.blockOf.get(nk);
      const bo = nb === undefined ? undefined : blockOwner.get(tr.routeId + ':' + nb);
      if (bo !== undefined && bo !== tr.id){ holdTrain(tr, dt, events); continue; }
    }
    tr.waitT = 0; tr.waitAlert = false;
    /* v21: 칸 안 실제 레일 길이로 나눠 모든 조각에서 세계 속도가 같다 */
    const cp = cellPorts(tr, nx, nz, st);
    const geoLen = (cp.entryPort && cp.exitPort) ? railLen(cp.entryPort, cp.exitPort) : (Math.abs(nx-tr.x)+Math.abs(nz-tr.z) > 1 ? Math.SQRT2 : 1);
    const prevT = tr.t;
    tr.t += SPEED * dt / geoLen;
    /* 정류장은 칸 가운데(t=0.5)에서 선다 — 진입 즉시 서면 승강장 밖에 선다 */
    if (tr.pendingStop && prevT < 0.5 && tr.t >= 0.5){
      const sp = st.stops[tr.pendingStop.id];
      tr.t = 0.5;
      if (sp){ handleStop(st, tr, sp, events); events.push({ type:'stop', train:tr.id, stop:sp.id, kind:sp.kind }); }
      tr.pendingStop = null;
      tr.dwell = DWELL;
      continue;
    }
    if (tr.t >= 1){
      tr.dir = [nx - tr.x, nz - tr.z];
      tr.hist = [key(tr.x, tr.z)].concat(tr.hist || []).slice(0, 2);   // 꼬리 2칸
      tr.x = nx; tr.z = nz; tr.path.shift(); tr.t = 0;
      events.push({ type:'step', train:tr.id, x:nx, z:nz });
      cellOwner.set(nk, tr.id);
      if (bl){
        const b = bl.blockOf.get(nk);
        if (b !== undefined) blockOwner.set(tr.routeId + ':' + b, tr.id);
      }
      const stop = stopAt(st, nx, nz);
      if (stop && route && route.stops.includes(stop.id)){
        tr.pendingStop = { id:stop.id };      // 칸 가운데에서 정차한다
      } else {
        tr.pendingStop = null;
      }
      /* 도착 즉시 다음 경로를 채운다 — tick 과 tick 사이에 path 가 비면
         trainWorld 가 칸 중심을 돌려줘 기관차가 0.5칸 튄다 (v21 실측 0.525) */
      if (!tr.path.length && route){
        const came = [tr.x, tr.z], back = tr.hist && tr.hist[0] ? tr.hist[0].split(',').map(Number) : null;
        const nx2 = routeLoopPath(st, route, came, back);
        /* dir 은 건드리지 않는다 — 방금 들어온 방향이어야 칸 안 진입 포트가 맞다 */
        if (nx2 && nx2.length){ tr.path = nx2; }
      }
    }
  }
  return events;
}

/* 기차 월드 좌표 */
export function trainWorld(st, tr){
  /* 단순·등속: 칸 중심 → 다음 칸 중심 직선 보간. 꺾임·각도 점프·뒤로 밀림 없음.
     (곡선 원호·sin 혼합은 방장님 지시 #59198 로 제거 — 코너 겹침은 허용) */
  const cx = tr.x - GRID/2 + 0.5, cz = tr.z - GRID/2 + 0.5;
  if (!tr.path.length) return { x:cx, z:cz };
  const [nx,nz] = tr.path[0];
  const t = Math.max(0, Math.min(1, tr.t || 0));
  const cp = cellPorts(tr, nx, nz, st);
  if (!cp.entryPort || !cp.exitPort) return { x:cx, z:cz };
  const p = railPos(cp.entryPort, cp.exitPort, t);
  return { x: cx + p[0], z: cz + p[1] };
}

/* ---------- 저장 (v2) ---------- */
export function serialize(st){
  return JSON.parse(JSON.stringify({
    schema_version: SCHEMA_VERSION,
    money: st.money, day: st.day, deliveries: st.deliveries, paxTotal: st.paxTotal || 0,
    cells: st.cells, stops: st.stops, routes: st.routes,
    nextStopId: st.nextStopId, nextRouteId: st.nextRouteId, nextTrainId: st.nextTrainId,
    trains: st.trains.map(t=>({ id:t.id, routeId:t.routeId, x:t.x, z:t.z, path:t.path, t:t.t,
                                dir: Array.isArray(t.dir) ? t.dir.slice() : null,
                                hist: Array.isArray(t.hist) ? t.hist.slice() : [],
                                cargo:t.cargo, pax:t.pax, paxFrom: Array.isArray(t.paxFrom) ? t.paxFrom.slice() : null,
                                dwell:t.dwell, stalled:!!t.stalled, pendingStop:t.pendingStop||null,
                                deliveries:t.deliveries, cargoCount:t.cargoCount })),
  }));
}

const CELL_KINDS = ['track'];
export function validateSave(obj){
  const bad = (m)=>{ throw new Error(m); };
  const num = (v)=> typeof v === 'number' && isFinite(v);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) bad('저장 데이터가 아닙니다');
  if (obj.schema_version !== SCHEMA_VERSION) bad('지원하지 않는 저장 버전: ' + obj.schema_version);
  if (!num(obj.money) || obj.money < 0) bad('자금 값이 올바르지 않습니다');
  if (!num(obj.day) || obj.day < 1) bad('일자 값이 올바르지 않습니다');
  const cells = obj.cells;
  if (!cells || typeof cells !== 'object' || Array.isArray(cells)) bad('선로 데이터가 없습니다');
  for (const k of Object.keys(cells)){
    const v = cells[k];
    if (!/^\d{1,3},\d{1,3}$/.test(k)) bad('칸 좌표 형식 오류: ' + k);
    if (!v || typeof v !== 'object') bad('칸 데이터 오류: ' + k);
    if (!CELL_KINDS.includes(v.kind)) bad('칸 종류 오류: ' + k);
    if (!PIECES[v.piece]) bad('선로 조각 오류: ' + k);
  }
  if (obj.stops !== undefined && (typeof obj.stops !== 'object' || Array.isArray(obj.stops))) bad('정류장 데이터가 객체가 아닙니다');
  if (obj.routes !== undefined && (typeof obj.routes !== 'object' || Array.isArray(obj.routes))) bad('노선 데이터가 객체가 아닙니다');
  if (obj.stops && typeof obj.stops === 'object'){
    for (const id of Object.keys(obj.stops)){
      const s = obj.stops[id];
      if (!s || !STOP_KINDS[s.kind]) bad('정류장 종류 오류: ' + id);
      if (!cells[key(s.x, s.z)]) bad('정류장이 선로 위에 있지 않습니다: ' + id);
    }
  }
  if (obj.trains !== undefined){
    if (!Array.isArray(obj.trains)) bad('열차 데이터가 배열이 아닙니다');
    for (const t of obj.trains){
      if (!t || typeof t !== 'object') bad('열차 데이터 오류');
      if (!num(t.x) || !num(t.z)) bad('열차 좌표 오류');
      if (!Array.isArray(t.path)) bad('열차 경로 오류');
    }
  }
  if (obj.routes && typeof obj.routes === 'object'){
    for (const id of Object.keys(obj.routes)){
      const r = obj.routes[id];
      if (!r || !Array.isArray(r.stops) || r.stops.length < 2) bad('노선 정류장 오류: ' + id);
    }
  }
  return true;
}

/* ---------- v1 → v2 마이그레이션 (설계안 v5 §5.1) ---------- */
/* 순수 함수: 같은 입력이면 항상 같은 결과. 자금은 줄지 않는다(환불만 더한다). */

/* v2(4방향) 저장 → v3(8방향). 조각은 45° 회전까지 인정하되 이름/rot은 그대로 두고,
   t는 0~1로 클램프한다. 데이터 손실 없음 (부이 #3865 · 피클 #3871) */
export function migrateV2(old){
  const out = newState();
  if (!old || typeof old !== 'object') return { state: out, report: { cells:0, trains:0, clamped:0 } };
  const report = { cells:0, trains:0, clamped:0 };
  out.money = Math.max(0, Number(old.money) || 0);
  out.day = Math.max(1, Number(old.day) || 1);
  out.deliveries = Math.max(0, Number(old.deliveries) || 0);
  out.paxTotal = Math.max(0, Number(old.paxTotal) || 0);
  out.nextStopId = Number(old.nextStopId) || 1;
  out.nextRouteId = Number(old.nextRouteId) || 1;
  out.nextTrainId = Number(old.nextTrainId) || 1;
  for (const k of Object.keys(old.cells || {})){
    const c = old.cells[k];
    if (!c || c.kind !== 'track' || !PIECES[c.piece]) continue;
    out.cells[k] = { kind:'track', piece:c.piece, rot: (Number(c.rot) || 0) % 360 };
    report.cells++;
  }
  for (const k of Object.keys(old.stops || {})){
    const sp = old.stops[k];
    if (!sp || !STOP_KINDS[sp.kind]) continue;
    out.stops[k] = { id:sp.id || k, kind:sp.kind, x:sp.x, z:sp.z, side:sp.side || 'N' };
  }
  for (const k of Object.keys(old.routes || {})){
    const r = old.routes[k];
    if (!r || !Array.isArray(r.stops)) continue;
    out.routes[k] = { id:r.id || k, name:r.name || '노선', type: r.type === 'passenger' ? 'passenger' : 'freight',
                      stops: r.stops.slice(), loop:true };
  }
  for (const t of (Array.isArray(old.trains) ? old.trains : [])){
    if (!t || !Array.isArray(t.path)) continue;
    let tt = Number(t.t) || 0;
    if (tt < 0 || tt > 1){ tt = Math.min(1, Math.max(0, tt)); report.clamped++; }
    out.trains.push({ id: Number(t.id) || out.nextTrainId++, routeId: t.routeId, x: t.x, z: t.z,
                      path: t.path.map(c=>[c[0],c[1]]), t: tt, dir: t.dir || null,
                      cargo: t.cargo || null, pax: Number(t.pax) || 0, dwell: Number(t.dwell) || 0,
                      stalled: !!t.stalled, deliveries: Number(t.deliveries) || 0,
                      cargoCount: Number(t.cargoCount) || 0 });
    report.trains++;
  }
  return { state: out, report };
}

export function migrateV1(old){
  const out = newState();
  if (!old || typeof old !== 'object') return { state: out, report: { moved:0, removed:0, refund:0, trains:0 } };
  out.money = Math.max(0, Number(old.money) || 0);
  out.day = Math.max(1, Number(old.day) || 1);
  out.deliveries = Math.max(0, Number(old.deliveries) || 0);
  const report = { moved:0, removed:0, refund:0, trains:0 };
  /* v1의 기차는 v2에서 경로를 되살릴 수 없으므로 대당 200냥 환불한다 (부이 #3677 필수 1) */
  const oldTrains = Array.isArray(old.trains) ? old.trains : [];
  if (oldTrains.length){
    report.trains = oldTrains.length;
    const back = oldTrains.length * COST.train;
    out.money += back;
    report.refund += back;
  }

  const cells = (old.cells && typeof old.cells === 'object') ? old.cells : {};
  const keys = Object.keys(cells).sort((a,b)=>{
    const [ax,az] = a.split(',').map(Number); const [bx,bz] = b.split(',').map(Number);
    return ax - bx || az - bz;                       // 결정적 처리 순서 (x, 그다음 z)
  });
  for (const k of keys){
    const v = cells[k];
    if (!v || typeof v !== 'object') continue;
    const [x,z] = k.split(',').map(Number);
    if (v.kind === 'track' && PIECES[v.piece]) out.cells[k] = { kind:'track', piece:v.piece, rot:v.rot || 0 };
  }
  const taken = new Set(Object.keys(out.cells).filter(k=>false));   // 정류장이 차지한 칸
  for (const k of keys){
    const v = cells[k];
    if (!v || typeof v !== 'object') continue;
    if (v.kind !== 'station' && v.kind !== 'mine' && v.kind !== 'house') continue;
    const [x,z] = k.split(',').map(Number);
    const kind = v.kind === 'station' ? 'station' : (v.kind === 'mine' ? 'mine' : null);
    if (!kind) continue;                                            // 집은 장식이라 버린다
    // 인접 선로: 결정적 순서 W → N → E → S
    let target = null;
    for (const p of ['W','N','E','S']){
      const [dx,dz] = STEP[p];
      const nk = key(x+dx, z+dz);
      if (out.cells[nk] && !taken.has(nk)){ target = nk; break; }
    }
    if (!target){
      report.removed += 1;
      const def = STOP_KINDS[kind];
      out.money += def ? def.cost : 0;
      report.refund += def ? def.cost : 0;
      continue;
    }
    taken.add(target);
    const [tx,tz] = target.split(',').map(Number);
    const id = 's' + out.nextStopId++;
    const side = autoSide(out, tx, tz);
    out.stops[id] = { id, kind, x:tx, z:tz, side };
    report.moved += 1;
  }
  return { state: out, report };
}

export function isEmptySave(st){
  return !Object.keys(st.cells).length && !Object.keys(st.stops).length;
}
