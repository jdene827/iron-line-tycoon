  var QP = new URLSearchParams(location.search);
  var USE_TILES = QP.get("tiles") === "1";
  var canvas = document.getElementById("c");
  function createRenderer() {
    const tries = [
      { canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: "default" },
      { canvas, antialias: false, powerPreference: "default" },
      { canvas }
    ];
    let lastErr = null;
    for (let i = 0; i < tries.length; i++) {
      try {
        const r = new WebGLRenderer(tries[i]);
        window.__RENDER_MODE__ = i;
        return r;
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error("WebGLRenderer \uC0DD\uC131 \uC2E4\uD328");
  }
  var renderer = null;
  try {
    renderer = createRenderer();
  } catch (e) {
    window.__RENDER_FAIL__ = String(e && e.message || e);
  }
  if (!renderer) {
    const d = document.createElement("div");
    d.style.cssText = 'position:fixed;left:10px;right:10px;top:50%;transform:translateY(-50%);z-index:9999;font:600 13px/1.5 -apple-system,"Noto Sans KR",sans-serif;padding:14px;border-radius:12px;background:rgba(20,32,42,.92);color:#fff;text-align:center;white-space:pre-wrap';
    const raw = window.__RENDER_FAIL__ || "";
    const why = /is not a function|undefined/i.test(raw) ? "WebGL \uCEE8\uD14D\uC2A4\uD2B8\uB97C \uB9CC\uB4E4 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4" : raw;
    d.textContent = "\uC774 \uD654\uBA74\uC5D0\uC11C\uB294 3D(WebGL)\uB97C \uCF24 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.\n" + why + "\n\uBE0C\uB77C\uC6B0\uC800 \uC124\uC815\uC5D0\uC11C \uD558\uB4DC\uC6E8\uC5B4 \uAC00\uC18D/WebGL\uC744 \uCF1C \uC8FC\uC138\uC694.";
    document.body.appendChild(d);
    throw new Error("WebGL \uC5C6\uC74C");
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  var scene = new Scene();
  scene.background = new Color("#B9DDEA");
  var sun = new DirectionalLight(16773590, 2.35);
  sun.position.set(20, 28, -2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -8e-4;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 80 });
  scene.add(sun);
  scene.add(sun.target);
  scene.add(new HemisphereLight(12575730, 9071432, 0.85));
  var view = { mode: "persp", fov: 24, yaw: 45, pitch: 36, dist: 14, target: new Vector3(0, 0.3, 0), follow: false, baseDist: 14, aheadP: 0.9, aheadL: 1.2 };
  var persp = new PerspectiveCamera(view.fov, 1, 0.1, 300);
  var ortho = new OrthographicCamera(-8, 8, 4.5, -4.5, 0.1, 300);
  var cam = persp;
  function applyView() {
    const yaw = MathUtils.degToRad(view.yaw), pitch = MathUtils.degToRad(view.pitch);
    const d = view.dist;
    cam.position.set(
      view.target.x + d * Math.cos(pitch) * Math.sin(yaw),
      view.target.y + d * Math.sin(pitch),
      view.target.z + d * Math.cos(pitch) * Math.cos(yaw)
    );
    cam.lookAt(view.target);
    const aspect2 = canvas.clientWidth / canvas.clientHeight;
    if (view.mode === "persp") {
      persp.fov = view.fov;
      persp.aspect = aspect2;
      persp.updateProjectionMatrix();
      cam = persp;
    } else {
      const h = d * Math.tan(MathUtils.degToRad(view.fov / 2));
      const w = h * aspect2;
      Object.assign(ortho, { left: -w, right: w, top: h, bottom: -h });
      ortho.updateProjectionMatrix();
      cam = ortho;
    }
    cam.updateProjectionMatrix();
    updateStopSpriteScale();
  }
  function fitCamera() {
    let box = null;
    const pts = [];
    for (const k of Object.keys(st.cells)) {
      const [x, z] = k.split(",").map(Number);
      pts.push([x, z]);
    }
    for (const id of Object.keys(st.stops)) {
      const sp = st.stops[id];
      pts.push([sp.x, sp.z]);
    }
    if (pts.length) {
      const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
      const m = 1.2;
      box = new Box3(
        new Vector3(Math.min(...xs) - m - GRID / 2 + 0.5, 0, Math.min(...zs) - m - GRID / 2 + 0.5),
        new Vector3(Math.max(...xs) + m - GRID / 2 + 0.5, 0.7, Math.max(...zs) + m - GRID / 2 + 0.5)
      );
    } else {
      box = new Box3().setFromCenterAndSize(new Vector3(0, 0, 0), new Vector3(8, 1, 6));
    }
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const pitch = MathUtils.degToRad(view.pitch);
    const worldW = (size.x + size.z) * 0.7071;
    const worldH = worldW * Math.sin(pitch) + size.y * Math.cos(pitch);
    const aspect2 = canvas.clientWidth / canvas.clientHeight;
    const portrait = aspect2 < 1;
    const fill = portrait ? 0.92 : 0.99;
    const vFov = MathUtils.degToRad(view.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect2);
    view.target.set(center.x, Math.max(0.2, center.y * 0.6), center.z);
    const needV = worldH / (2 * Math.tan(vFov / 2));
    const needH = worldW / (2 * Math.tan(hFov / 2));
    view.baseDist = Math.max(needV, needH) / fill;
    view.dist = view.follow ? view.baseDist * 0.7 : view.baseDist;
    const anchor = portrait ? 0.45 : 0.5;
    persp.setViewOffset(
      canvas.clientWidth,
      canvas.clientHeight,
      0,
      (0.5 - anchor) * canvas.clientHeight,
      canvas.clientWidth,
      canvas.clientHeight
    );
    applyView();
    return { dist: +view.dist.toFixed(2), worldH: +worldH.toFixed(2), portrait };
  }
  var PALETTE12 = { grass: "#93C25E", dirt: "#C68A4B", sand: "#E3C188" };
  function cellGridTexture() {
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S * 2;
    const g = c.getContext("2d");
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 === 0 ? PALETTE12.grass : "#8DBC59";
      g.fillRect(i * S, j * S, S, S);
    }
    g.strokeStyle = "rgba(58,104,46,.17)";
    g.lineWidth = 3;
    for (let i = 0; i <= 2; i++) {
      g.beginPath();
      g.moveTo(i * S, 0);
      g.lineTo(i * S, S * 2);
      g.stroke();
      g.beginPath();
      g.moveTo(0, i * S);
      g.lineTo(S * 2, i * S);
      g.stroke();
    }
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(GRID / 2, GRID / 2);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  var plate = new Mesh(
    new BoxGeometry(GRID, 0.06, GRID),
    new MeshStandardMaterial({ color: 16777215, map: cellGridTexture(), roughness: 1, metalness: 0 })
  );
  plate.position.y = -0.031;
  plate.receiveShadow = true;
  plate.name = "ground-plate";
  scene.add(plate);
  var loader = new GLTFLoader();
  var ASSET_FILES = {
    tile: "tile_solid.glb",
    house: "bld_house.glb",
    mine: "bld_mine.glb",
    station: "bld_station.glb",
    stationSide: "station_platform_side.glb",
    stationIsland: "station_platform_island.glb",
    loco: "loco_steam_v2.glb",
    straight: "track_straight.glb",
    diag: "track_diag.glb",
    curve90: "track_curve_90.glb",
    curve45: "track_curve_45.glb",
    curve45m: "track_curve_45_mirror.glb",
    tree: "prop_tree.glb",
    wagon: "wagon_coal.glb",
    junction: "track_junction_t.glb",
    junctionM: "track_junction_t_mirror.glb",
    junction45: "track_junction_45.glb",
    junction45m: "track_junction_45_mirror.glb"
  };
  var ASSETS = {};
  function b64ToBuf(b64) {
    const s = atob(b64), n = s.length, u = new Uint8Array(n);
    for (let i = 0; i < n; i++) u[i] = s.charCodeAt(i);
    return u.buffer;
  }
  function loadGLB(url) {
    const name = String(url).replace("./assets/", "");
    const b64 = ASSETS_B64[name] || null;
    return new Promise((res, rej) => {
      if (!b64) return rej(new Error("\uC5D0\uC14B \uC5C6\uC74C: " + name));
      loader.parse(b64ToBuf(b64), "", (g) => {
        g.scene.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        res(g.scene);
      }, rej);
    });
  }
  var PIECE_ASSET = {
    straight: "straight",
    diag: "diag",
    curve90: "curve90",
    curve45: "curve45",
    curve45m: "curve45m",
    junction: "junction",
    junctionM: "junctionM",
    junction45: "junction45",
    junction45m: "junction45m"
  };
  var st = newState();
  var cellWorld = (x, z) => new Vector3(x - GRID / 2 + 0.5, 0, z - GRID / 2 + 0.5);
  var worldCell = (p) => [Math.round(p.x + GRID / 2 - 0.5), Math.round(p.z + GRID / 2 - 0.5)];
  var TRAIN_SCALE = 0.6;
  var WAGON_GAP = 0.78;
  var STOP_SIDE_OFFSET = 0.6;
  /* Issue #2 — 승강장 지붕 H안(용마루 1.606 · 하면 1.500) 기준으로 역 배지(파란 원 아이콘 · `1 역` 라벨)를
     약 18% 축소하고 지붕 가장자리에 밀착시킨다. 스프라이트는 확대/축소해도 화면 크기가 일정하도록
     월드 크기가 view.dist 에 비례해 변하므로, 배지의 밑면(라벨)/윗면(아이콘)을 지붕 기준선에 고정한다. */
  var STOP_MARK_SIZE = 0.36;
  var STOP_LABEL_SIZE = 0.5;
  var STOP_MARK_CORE = 88 / 96;
  var STOP_LABEL_BOX = 96 / 132;
  /* K2 스케치 승강장 (큐 #4031): 낮은 오픈 승강장 + 뒤쪽 박공 역사(용마루 0.551 · 하면 0.50), 섬식 가스등 위 0.545 */
  var ROOF_RIDGE_Y = 0.551;
  var ROOF_UNDERSIDE_Y = 0.5;
  var ISLAND_BADGE_Y = 0.545;
  var LINK_DOT_GEO = new SphereGeometry(0.06, 10, 8);
  var LINK_DOT_OK = new MeshStandardMaterial({ color: 3129178, emissive: 1866296, roughness: 0.6 });
  var LINK_DOT_NO = new MeshStandardMaterial({ color: 15769658, emissive: 9065488, roughness: 0.6 });
  var STOP_DOT = { station: new MeshBasicMaterial({ color: 5153791 }), mine: new MeshBasicMaterial({ color: 2238513 }), refinery: new MeshBasicMaterial({ color: 8359846 }), city: new MeshBasicMaterial({ color: 16765286 }) };
  var ROUTE_COLORS = ["#e0533d", "#2f7fd6", "#2fa05a", "#c9861a", "#8a4fd0", "#0f9b9b"];
  function routeNo(rid) {
    const m = /(\d+)/.exec(String(rid));
    return m ? Number(m[1]) : String(rid);
  }
  function routeColor(n) {
    const k = Number(n) || 1;
    return ROUTE_COLORS[(k - 1) % ROUTE_COLORS.length];
  }
  function stopKindColor(kind) {
    return { station: "#4ea3ff", mine: "#2b3440", refinery: "#7f8fa6", city: "#ffd166" }[kind] || "#2fbf5a";
  }
  var _markTex = /* @__PURE__ */ new Map();
  var _labelTex = /* @__PURE__ */ new Map();
  var stopSprites = [];
  function stopMarkerTexture(kind) {
    if (_markTex.has(kind)) return _markTex.get(kind);
    const S = 96, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    g.beginPath();
    g.arc(S / 2, S / 2, 44, 0, Math.PI * 2);
    g.fillStyle = "rgba(255,255,255,0.96)";
    g.fill();
    g.lineWidth = 7;
    g.strokeStyle = "rgba(24,36,48,0.62)";
    g.stroke();
    g.beginPath();
    g.arc(S / 2, S / 2, 29, 0, Math.PI * 2);
    g.fillStyle = stopKindColor(kind);
    g.fill();
    g.save();
    g.translate(S / 2, S / 2);
    g.fillStyle = "rgba(255,255,255,0.95)";
    if (kind === "station") {
      g.beginPath();
      g.roundRect(-13, -11, 26, 17, 4);
      g.fill();
      g.fillStyle = stopKindColor(kind);
      g.fillRect(-8, -7, 6, 6);
      g.fillRect(2, -7, 6, 6);
      g.fillStyle = "rgba(255,255,255,0.95)";
      g.fillRect(-11, 8, 22, 3);
    } else if (kind === "mine") {
      g.beginPath();
      g.moveTo(-14, 10);
      g.lineTo(0, -12);
      g.lineTo(14, 10);
      g.closePath();
      g.fill();
    } else if (kind === "refinery") {
      g.fillRect(-13, -4, 8, 14);
      g.fillRect(-2, -12, 8, 22);
      g.fillRect(8, -7, 6, 17);
    } else if (kind === "city") {
      g.fillRect(-13, -2, 8, 12);
      g.fillRect(-3, -12, 8, 22);
      g.fillRect(7, -6, 7, 16);
    }
    g.restore();
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    _markTex.set(kind, t);
    return t;
  }
  function stopMarkerSprite(kind) {
    const sp = new Sprite(new SpriteMaterial({ map: stopMarkerTexture(kind), transparent: true, depthTest: false }));
    sp.scale.set(STOP_MARK_SIZE, STOP_MARK_SIZE, 1);
    sp.renderOrder = 20;
    return sp;
  }
  function updateStopSpriteScale() {
    if (!stopSprites.length) return;
    const base = view.baseDist || view.dist || 1;
    const f = Math.min(1, Math.max(0.34, (view.dist || 1) / base));
    for (const it of stopSprites) {
      const hh = (it.kind === "label" ? STOP_LABEL_SIZE : STOP_MARK_SIZE) * f;
      it.sp.scale.set(it.kind === "label" ? hh * (LABEL_W / LABEL_H) : hh, hh, 1);
      if (it.anchorBottom != null) it.sp.position.y = it.anchorBottom + hh * STOP_LABEL_BOX / 2;
      else if (it.anchorTop != null) it.sp.position.y = it.anchorTop - hh * STOP_MARK_CORE / 2;
    }
  }
  var LABEL_W = 384;
  var LABEL_H = 132;
  function stopLabelTexture(nums, kindName) {
    const key2 = nums.join(",") + "|" + kindName;
    if (_labelTex.has(key2)) return _labelTex.get(key2);
    const c = document.createElement("canvas");
    c.width = LABEL_W;
    c.height = LABEL_H;
    const g = c.getContext("2d");
    const FONT = 'bold 46px system-ui,-apple-system,"Malgun Gothic",sans-serif';
    g.textBaseline = "middle";
    g.font = FONT;
    const nameW = g.measureText(kindName).width;
    const many = nums.length >= 4;
    const chipW = many ? 40 : 54, chipH = 64, gap = many ? 6 : 8;
    const chipsW = nums.length ? nums.length * chipW + (nums.length - 1) * gap + 16 : 0;
    const boxW = Math.min(LABEL_W - 8, chipsW + nameW + 40), boxH = 96;
    const x0 = (LABEL_W - boxW) / 2, y0 = (LABEL_H - boxH) / 2, r = 20;
    g.fillStyle = "rgba(255,255,255,0.94)";
    g.strokeStyle = "rgba(24,36,48,0.42)";
    g.lineWidth = 5;
    g.beginPath();
    if (g.roundRect) g.roundRect(x0, y0, boxW, boxH, r);
    else g.rect(x0, y0, boxW, boxH);
    g.fill();
    g.stroke();
    let cx = x0 + 20;
    g.textAlign = "center";
    for (const n of nums) {
      const cy = y0 + (boxH - chipH) / 2;
      g.fillStyle = routeColor(n);
      g.beginPath();
      if (g.roundRect) g.roundRect(cx, cy, chipW, chipH, 14);
      else g.rect(cx, cy, chipW, chipH);
      g.fill();
      g.fillStyle = "#ffffff";
      g.font = FONT;
      g.fillText(String(n), cx + chipW / 2, y0 + boxH / 2 + 2);
      cx += chipW + gap;
    }
    if (nums.length) cx += 8;
    g.textAlign = "left";
    g.fillStyle = "#1c2834";
    g.font = FONT;
    g.fillText(kindName, cx, y0 + boxH / 2 + 2);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    _labelTex.set(key2, t);
    return t;
  }
  function stopLabelSprite(nums, kindName) {
    const sp = new Sprite(new SpriteMaterial({ map: stopLabelTexture(nums, kindName), transparent: true, depthTest: false }));
    const h = STOP_LABEL_SIZE;
    sp.scale.set(h * (LABEL_W / LABEL_H), h, 1);
    sp.renderOrder = 21;
    return sp;
  }
  function tintPassengerCoach(o) {
    o.traverse((m) => {
      if (!m.isMesh) return;
      const one = (src) => {
        const mm = src.clone();
        if (mm.color) mm.color.set("#3f86d8");
        if (mm.emissive) mm.emissive.set("#122c46");
        mm.needsUpdate = true;
        return mm;
      };
      m.material = Array.isArray(m.material) ? m.material.map(one) : one(m.material);
    });
  }
  var world = new Group();
  scene.add(world);
  var trainMeshes = /* @__PURE__ */ new Map();
  var wagonMeshes = /* @__PURE__ */ new Map();
  var _contactTex = null;
  function contactShadowTexture() {
    if (_contactTex) return _contactTex;
    const S = 128, c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    const gr = g.createRadialGradient(S / 2, S / 2, 6, S / 2, S / 2, S / 2);
    gr.addColorStop(0, "rgba(24,34,20,0.42)");
    gr.addColorStop(0.55, "rgba(24,34,20,0.22)");
    gr.addColorStop(1, "rgba(24,34,20,0)");
    g.fillStyle = gr;
    g.beginPath();
    g.ellipse(S / 2, S / 2, S / 2, S / 2 * 0.62, 0, 0, Math.PI * 2);
    g.fill();
    _contactTex = new CanvasTexture(c);
    return _contactTex;
  }
  function contactShadow(size) {
    const sp = new Sprite(new SpriteMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false }));
    sp.scale.set(size, size * 0.7, 1);
    sp.position.y = 4e-3;
    sp.renderOrder = 2;
    return sp;
  }
  var trainTrail = /* @__PURE__ */ new Map();
  var lastPosMap = /* @__PURE__ */ new Map();
  var lastDirMap = /* @__PURE__ */ new Map();
  var lastWagonYaw = /* @__PURE__ */ new Map();
  var lastLocoYaw = /* @__PURE__ */ new Map();
  function trailPush(id, x, z) {
    let t = trainTrail.get(id);
    if (!t) {
      t = [];
      trainTrail.set(id, t);
    }
    return trailAdd(t, x, z);
  }
  function trailPoint(id, back, fallback) {
    return trailSample(trainTrail.get(id), back, fallback);
  }
  var OPP8 = { E: "W", W: "E", N: "S", S: "N", NE: "SW", SW: "NE", NW: "SE", SE: "NW" };
  /* Issue #4 — 기차 몸체(기관차·화차)를 부드럽게 회전시킨다.
     회전 목표는 '다음 칸 중심'이 아니라 레일 접선(trainHeading)이고,
     화차 위치는 기차가 지나온 자취(trail) 0.78칸 뒤, 방향은 그 자리의 레일 접선(wp.ang)을 따른다.
     두 윤곽 모두 approachAngle 로 최단 차이 + 프레임 독립 보간 + 최대 각속도 제한을 거친다. */
  var frameDt = 1 / 60;
  function wagonPose(tr, w) {
    const th = trainHeading(st, tr);
    const dx = Math.sin(th), dz = Math.cos(th);
    const fallback = { x: w.x - dx * WAGON_GAP, z: w.z - dz * WAGON_GAP, ang: th };
    const wp = trailPoint(tr.id, WAGON_GAP, fallback);
    const wx = Math.floor(wp.x + GRID / 2), wz = Math.floor(wp.z + GRID / 2);
    const wCell = cellAt(st, wx, wz);
    if (!wCell || wCell.kind !== "track") {
      // 자취가 잔디(선로 없는 칸) 위로 벗어나면 즉시 레일 방향으로 복구
      return fallback;
    }
    const ang = isFinite(wp.ang) ? wp.ang : th;
    return { x: wp.x, z: wp.z, ang };
  }
  function placeTrainBodies(tr, dt) {
    const o = trainMeshes.get(tr.id);
    if (!o) return;
    const w = trainWorld(st, tr);
    o.position.set(w.x, 0.02, w.z);
    const wantLoco = trainHeading(st, tr) + Math.PI / 2 + Math.PI;
    const curLoco = lastLocoYaw.get(tr.id);
    const locoYaw = curLoco === void 0 ? wantLoco : approachAngle(curLoco, wantLoco, dt, YAW_SMOOTH.loco.k, YAW_SMOOTH.loco.maxRate);
    lastLocoYaw.set(tr.id, locoYaw);
    o.rotation.x = 0;
    o.rotation.y = locoYaw;
    o.rotation.z = 0;
    const existingTrail = trainTrail.get(tr.id);
    if ((!existingTrail || existingTrail.length < 2) && (Array.isArray(tr.prev) && tr.prev.length || Array.isArray(tr.hist) && tr.hist.length)) {
      const seedCells = [];
      if (Array.isArray(tr.prev) && tr.prev.length) {
        for (const pc of tr.prev) {
          if (Array.isArray(pc) && pc.length === 2) seedCells.push([pc[0], pc[1]]);
        }
      } else if (Array.isArray(tr.hist) && tr.hist.length) {
        for (let hi = tr.hist.length - 1; hi >= 0; hi--) {
          const hk = String(tr.hist[hi]).split(",").map(Number);
          if (hk.length === 2 && isFinite(hk[0]) && isFinite(hk[1])) seedCells.push([hk[0], hk[1]]);
        }
      }
      seedCells.push([tr.x, tr.z]);
      const pts = [];
      for (let i = 0; i < seedCells.length; i++) {
        const cw = cellWorld(seedCells[i][0], seedCells[i][1]);
        pts.push(i === seedCells.length - 1 ? { x: w.x, z: w.z } : { x: cw.x, z: cw.z });
      }
      // densify segments backward and keep up to ~1.2 cells so trailSample(0.78) always lands on rail
      const dense = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i], p1 = pts[i + 1];
        const segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        const steps = Math.max(1, Math.ceil(segLen / 0.05));
        for (let s = 0; s < steps; s++) {
          const u = s / steps;
          dense.push({ x: p0.x + (p1.x - p0.x) * u, z: p0.z + (p1.z - p0.z) * u });
        }
      }
      for (const dp of dense) trailPush(tr.id, dp.x, dp.z);
    }
    lastPosMap.set(tr.id, { x: w.x, z: w.z });
    trailPush(tr.id, w.x, w.z);
    const wg = wagonMeshes.get(tr.id);
    if (wg) {
      const wp = wagonPose(tr, w);
      wg.position.set(wp.x, 0.02, wp.z);
      const wantWagon = wp.ang + Math.PI / 2;
      const curWagon = lastWagonYaw.get(tr.id);
      const wagonYaw = curWagon === void 0 ? wantWagon : approachAngle(curWagon, wantWagon, dt, YAW_SMOOTH.wagon.k, YAW_SMOOTH.wagon.maxRate);
      lastWagonYaw.set(tr.id, wagonYaw);
      wg.rotation.x = 0;
      wg.rotation.y = wagonYaw;
      wg.rotation.z = 0;
      wg.visible = true;
    }
  }
  function clearWorld() {
    while (world.children.length) world.remove(world.children[0]);
    trainMeshes = /* @__PURE__ */ new Map();
    wagonMeshes.clear();
    stopSprites = [];
  }
  var PIVOT_CACHE = /* @__PURE__ */ new Map();
  function pivotOf(src) {
    let p = PIVOT_CACHE.get(src);
    if (!p) {
      const box = new Box3().setFromObject(src);
      const c = new Vector3();
      box.getCenter(c);
      p = { x: c.x, z: c.z };
      PIVOT_CACHE.set(src, p);
    }
    return p;
  }
  function addTrackPiece(src, x, z, rotY, y = 5e-3) {
    const o = src.clone(true);
    const p = pivotOf(src);
    const cw = cellWorld(x, z);
    o.position.set(cw.x, y, cw.z);
    o.rotation.y = -rotY;
    world.add(o);
    return o;
  }
  function rebuild() {
    markDirty();
    clearWorld();
    for (const [k, c] of Object.entries(st.cells)) {
      const [x, z] = k.split(",").map(Number);
      if (c.kind === "track") {
        const src = ASSETS[PIECE_ASSET[c.piece]];
        if (src) addTrackPiece(src, x, z, MathUtils.degToRad(c.rot || 0), 5e-3);
      }
    }
    const stopRoutes = {};
    for (const rid of Object.keys(st.routes || {})) {
      const n = routeNo(rid);
      for (const sid of (st.routes[rid] || {}).stops || []) (stopRoutes[sid] = stopRoutes[sid] || []).push(n);
    }
    for (const id of Object.keys(st.stops || {})) {
      const sp = st.stops[id];
      let islandDir = null;
      if (sp.kind === "station" && sp.pair) {
        islandDir = [sp.pair[0] - sp.x, sp.pair[1] - sp.z];
      }
      const platform = sp.kind === "station" ? islandDir && ASSETS.stationIsland || ASSETS.stationSide || ASSETS.station : null;
      const asset = platform || (sp.kind === "mine" ? ASSETS.mine : ASSETS.house);
      if (!asset) continue;
      const d = STEP8[sp.side] || [0, 0];
      const o = asset.clone(true);
      const cw = cellWorld(sp.x, sp.z);
      const off = platform ? 0.5 : STOP_SIDE_OFFSET;
      const od = islandDir || d;
      const olen = Math.abs(od[0]) + Math.abs(od[1]) === 2 ? Math.SQRT1_2 : 1;
      o.position.set(cw.x + od[0] * off * olen, 0, cw.z + od[1] * off * olen);
      o.rotation.y = platform ? {
        S: 0,
        E: Math.PI / 2,
        N: Math.PI,
        W: -Math.PI / 2,
        NE: -Math.PI / 4,
        SW: -Math.PI / 4,
        SE: Math.PI / 4,
        NW: Math.PI / 4
      }[sp.side] || 0 : {
        N: 0,
        E: Math.PI / 2,
        S: Math.PI,
        W: -Math.PI / 2,
        NE: 0,
        SW: 0,
        SE: Math.PI / 2,
        NW: Math.PI / 2
      }[sp.side] || 0;
      o.name = "stop-" + sp.kind;
      world.add(o);
      const mk = stopMarkerSprite(sp.kind);
      const blen = Math.abs(d[0]) + Math.abs(d[1]) === 2 ? Math.SQRT1_2 : 1;
      const mdir = islandDir || d, mlen = Math.abs(mdir[0]) + Math.abs(mdir[1]) === 2 ? Math.SQRT1_2 : 1;
      /* 승강장 배지는 지붕 용마루 바로 위(승강장 중심 = 0.5)에 올려 어느 회전 각도에서도
         지붕 가장자리(용마루 선)에 붙어 보이게 한다 (기존 0.34 는 지붕 한쪽 가장자리에 치우쳐
         반대편에서 볼 때 지붕 위로 떠 보였다). */
      const bx = platform ? mdir[0] * 0.5 * mlen : 0, bz = platform ? mdir[1] * 0.5 * mlen : 0;
      const isIsland = !!(platform && islandDir);
      const topY = isIsland ? ISLAND_BADGE_Y : ROOF_UNDERSIDE_Y;
      const botY = isIsland ? ISLAND_BADGE_Y : ROOF_RIDGE_Y;
      mk.position.set(cw.x + bx, platform ? topY - STOP_MARK_SIZE * STOP_MARK_CORE / 2 : 0.85, cw.z + bz);
      mk.name = "stop-dot";
      world.add(mk);
      stopSprites.push({ sp: mk, kind: "mark", anchorTop: platform ? topY : null });
      const nums = (stopRoutes[sp.id] || []).slice().sort((a, b) => a - b);
      const kindBase = (STOP_KINDS[sp.kind] || {}).name || sp.kind;
      const seq = Number(String(sp.id || "").replace(/\D/g, "")) || 0;
      const kindName = sp.kind === "station" && seq > 0 ? kindBase + " " + seq : kindBase;
      const lvTag = (sp.lv || 1) > 1 ? ` Lv.${sp.lv}` : "";
      const defL = STOP_KINDS[sp.kind] || {};
      const qTag = sp.bufferCoal ? ` · 석탄${sp.bufferCoal}` : (defL.paxDemand ? ` · ${defL.paxDemand}명` : "");
      const lb = stopLabelSprite(nums, kindName + lvTag + qTag);
      lb.position.set(cw.x + bx, platform ? botY + STOP_LABEL_SIZE * STOP_LABEL_BOX / 2 : 1.62, cw.z + bz);
      lb.name = "stop-label";
      world.add(lb);
      stopSprites.push({ sp: lb, kind: "label", anchorBottom: platform ? botY : null });
    }
    if (ASSETS.tree) {
      for (const [x, z, s2] of [[3, 1, 1], [4, 1, 0.85], [6, 6, 0.95], [7, 7, 1], [8, 6, 0.9], [2, 4, 0.9], [6, 9, 1], [9, 4, 0.85]]) {
        if (cellAt(st, x, z) || stopAt(st, x, z)) continue;
        const o = ASSETS.tree.clone(true);
        o.name = "prop-tree";
        o.position.set(x - GRID / 2 + 0.5, 0, z - GRID / 2 + 0.5);
        o.scale.setScalar(s2);
        o.rotation.y = (x * 37 + z * 11) % 6.28;
        world.add(o);
      }
    }
    for (const tr of st.trains) {
      if (!ASSETS.loco) break;
      if (tr.reversed) {
        trainTrail.delete(tr.id);
        tr.reversed = false;
      }
      const o = ASSETS.loco.clone(true);
      o.scale.setScalar(TRAIN_SCALE);
      o.add(contactShadow(2.4));
      world.add(o);
      trainMeshes.set(tr.id, o);
      if (ASSETS.wagon) {
        const wg = ASSETS.wagon.clone(true);
        wg.scale.setScalar(TRAIN_SCALE);
        const wroute = st.routes[tr.routeId];
        if (wroute && wroute.type === "passenger") tintPassengerCoach(wg);
        wg.add(contactShadow(2.2));
        world.add(wg);
        wagonMeshes.set(tr.id, wg);
      }
      /* Issue #4: 재건축 때도 각도를 새로 박지 않고 같은 보간 상태(lastLocoYaw·lastWagonYaw)를 이어 간다 */
      placeTrainBodies(tr, frameDt);
    }
    updateHUD();
    updateStopSpriteScale();
  }
  function updateHUD() {
    document.getElementById("money").textContent = Math.round(st.money).toLocaleString("ko-KR");
    document.getElementById("day").textContent = st.day;
    document.getElementById("locos").textContent = st.trains.length;
  }
  var toastT = 0;
  function toast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("on");
    toastT = 1.8;
  }

  var sfxOn = true;
  var audioCtx = null;
  function unlockAudio() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    }
    if (audioCtx && audioCtx.state === "suspended") {
      try { audioCtx.resume(); } catch (e) {}
    }
  }
  window.addEventListener("pointerdown", unlockAudio, { once: true, passive: true });
  function playSfx(kind) {
    if (!sfxOn) return;
    unlockAudio();
    if (!audioCtx) return;
    try {
      const now = audioCtx.currentTime;
      const tone = (f1, f2, dur, type, vol, delay) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = type || "sine";
        o.frequency.setValueAtTime(f1, now + (delay || 0));
        if (f2) o.frequency.exponentialRampToValueAtTime(f2, now + (delay || 0) + dur);
        g.gain.setValueAtTime(0.0001, now + (delay || 0));
        g.gain.linearRampToValueAtTime(vol || 0.06, now + (delay || 0) + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + (delay || 0) + dur);
        o.connect(g); g.connect(audioCtx.destination);
        o.start(now + (delay || 0));
        o.stop(now + (delay || 0) + dur + 0.02);
      };
      if (kind === "whistle") {
        tone(520, 490, 0.22, "triangle", 0.05, 0);
        tone(650, 620, 0.28, "triangle", 0.04, 0.06);
      } else if (kind === "coin") {
        tone(880, 1175, 0.12, "sine", 0.06, 0);
        tone(1319, 1568, 0.18, "sine", 0.05, 0.08);
      } else if (kind === "levelup") {
        tone(523, 523, 0.12, "triangle", 0.06, 0);
        tone(659, 659, 0.12, "triangle", 0.06, 0.1);
        tone(784, 784, 0.14, "triangle", 0.07, 0.2);
        tone(1047, 1047, 0.28, "triangle", 0.07, 0.32);
      } else if (kind === "stall") {
        tone(220, 165, 0.2, "sawtooth", 0.03, 0);
      }
    } catch (e) {}
  }
  const sfxBtn = document.getElementById("btnSfx");
  if (sfxBtn) {
    sfxBtn.addEventListener("click", () => {
      sfxOn = !sfxOn;
      sfxBtn.textContent = sfxOn ? "🔊" : "🔇";
      toast(sfxOn ? "효과음 켜짐" : "효과음 꺼짐");
    });
  }
  function spawnFloatPop(stopId, text, isLv) {
    try {
      const sp = st.stops && st.stops[stopId];
      if (!sp) return;
      const w = cellWorld(sp.x, sp.z);
      const v = new Vector3(w.x, 0.85, w.z).project(cam);
      const sx = (v.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-v.y * 0.5 + 0.5) * window.innerHeight;
      if (sx < -40 || sx > window.innerWidth + 40 || sy < -40 || sy > window.innerHeight + 40) return;
      const el = document.createElement("div");
      el.className = "float-pop" + (isLv ? " lv" : "");
      el.textContent = text;
      el.style.left = sx.toFixed(0) + "px";
      el.style.top = sy.toFixed(0) + "px";
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 1400);
    } catch (e) {}
  }
  // Steam smoke particle pool (zero external assets)
  var smokePuffs = [];
  var smokeGeo = new SphereGeometry(0.06, 8, 6);
  var smokeMatBase = new MeshStandardMaterial({ color: 0xf4f7fa, roughness: 1, transparent: true, opacity: 0.72, depthWrite: false });
  var smokeAcc = 0;
  function stepSmoke(dt) {
    smokeAcc += dt;
    if (smokeAcc >= 0.22 && st.trains.length && smokePuffs.length < 28) {
      smokeAcc = 0;
      for (const tr of st.trains) {
        if (tr.stalled || tr.dwell > 0) continue;
        const o = trainMeshes.get(tr.id);
        if (!o || !o.loco) continue;
        const m = new Mesh(smokeGeo, smokeMatBase.clone());
        m.position.set(o.loco.position.x, o.loco.position.y + 0.42, o.loco.position.z);
        scene.add(m);
        smokePuffs.push({ mesh: m, age: 0, max: 1.15, vx: (Math.random() - 0.5) * 0.14, vz: (Math.random() - 0.5) * 0.14 });
      }
    }
    for (let i = smokePuffs.length - 1; i >= 0; i--) {
      const p = smokePuffs[i];
      p.age += dt;
      if (p.age >= p.max) {
        scene.remove(p.mesh);
        p.mesh.material.dispose();
        smokePuffs.splice(i, 1);
        continue;
      }
      const k = p.age / p.max;
      p.mesh.position.y += dt * 0.42;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.z += p.vz * dt;
      const sc = 0.7 + k * 2.1;
      p.mesh.scale.setScalar(sc);
      p.mesh.material.opacity = (1 - k) * 0.58;
    }
  }

  var tool = "view";
  var stopKind = "station";
  var routeType = "passenger";
  var routeDraft = [];
  var routeMade = false;
  var dockBtns = [...document.querySelectorAll("#dock button")];
  function setTool(t) {
    const prev = tool;
    tool = t === "view" || t === tool ? "view" : t;
    if (tool === "route" && prev !== "route") {
      routeDraft = [];
      routeMade = false;
    }
    dockBtns.forEach((x) => x.classList.toggle("on", x.dataset.tool === tool));
    paintToolbar();
  }
  dockBtns.forEach((b) => b.onclick = () => setTool(b.dataset.tool));
  var toolbarEl = document.getElementById("toolbar");
  var tlStop = document.getElementById("tl-stop");
  var tlRoute = document.getElementById("tl-route");
  var rdraftEl = document.getElementById("rdraft");
  var rdoneEl = document.getElementById("rdone");
  var kindBtns = [...toolbarEl.querySelectorAll("[data-kind]")];
  var rtypeBtns = [...toolbarEl.querySelectorAll("[data-rtype]")];
  function paintToolbar() {
    const isStop = tool === "stop", isRoute = tool === "route";
    toolbarEl.classList.toggle("on", isStop || isRoute);
    tlStop.style.display = isStop ? "" : "none";
    tlRoute.style.display = isRoute ? "" : "none";
    kindBtns.forEach((b) => {
      b.style.display = isStop ? "" : "none";
      b.classList.toggle("on", b.dataset.kind === stopKind);
    });
    rtypeBtns.forEach((b) => {
      b.style.display = isRoute ? "" : "none";
      b.classList.toggle("on", b.dataset.rtype === routeType);
    });
    rdraftEl.style.display = isRoute ? "" : "none";
    rdraftEl.textContent = routeDraft.length + "\uACF3";
    rdoneEl.classList.toggle("on", isRoute && routeDraft.length >= 2);
  }
  kindBtns.forEach((b) => b.onclick = () => {
    stopKind = b.dataset.kind;
    paintToolbar();
  });
  rtypeBtns.forEach((b) => b.onclick = () => {
    routeType = b.dataset.rtype;
    paintToolbar();
  });
  rdoneEl.onclick = () => {
    if (routeDraft.length < 2) {
      toast("\uC815\uB958\uC7A5\uC744 2\uACF3 \uC774\uC0C1 \uACE8\uB77C \uC8FC\uC138\uC694");
      return;
    }
    const r = createRoute(st, routeType, routeDraft.slice());
    if (r.ok) {
      routeDraft = [];
      routeMade = false;
      toast("\uB178\uC120 " + routeNo(r.id) + " \uC644\uC131 (" + (routeType === "passenger" ? "\uC5EC\uAC1D" : "\uD654\uBB3C") + ", " + r.route.stops.length + "\uACF3)");
      {
        const fits = r.route.stops.some((id) => {
          const sp = st.stops[id], def = sp && STOP_KINDS[sp.kind];
          if (!def) return false;
          return routeType === "freight" ? !!(def.produces || def.accepts && def.accepts.length) : !!(def.paxAccepts || def.paxDemand > 0);
        });
        if (!fits) setTimeout(() => toast(routeType === "freight" ? "\uC774 \uB178\uC120\uC5D4 \uD654\uBB3C \uC815\uB958\uC7A5\uC774 \uC5C6\uC2B5\uB2C8\uB2E4 \u2014 \uC5EC\uAC1D\uC73C\uB85C \uBC14\uAFB8\uBA74 \uC6B4\uC784\uC744 \uBC1B\uC2B5\uB2C8\uB2E4" : "\uC774 \uB178\uC120\uC5D4 \uC5EC\uAC1D \uC815\uB958\uC7A5\uC774 \uC5C6\uC2B5\uB2C8\uB2E4 \u2014 \uC5ED\xB7\uB3C4\uC2DC\uAC00 \uD544\uC694\uD569\uB2C8\uB2E4"), 2400);
      }
      rebuild();
    } else toast(r.reason || "\uB178\uC120\uC744 \uB9CC\uB4E4 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4");
    paintToolbar();
  };
  var ray = new Raycaster();
  var ndc = new Vector2();
  var groundPlane = new Plane(new Vector3(0, 1, 0), 0);
  function cellFromEvent(ev) {
    const r = canvas.getBoundingClientRect();
    ndc.x = (ev.clientX - r.left) / r.width * 2 - 1;
    ndc.y = -((ev.clientY - r.top) / r.height) * 2 + 1;
    ray.setFromCamera(ndc, cam);
    const p = new Vector3();
    if (!ray.ray.intersectPlane(groundPlane, p)) return null;
    const [x, z] = worldCell(p);
    if (x < 0 || z < 0 || x >= GRID || z >= GRID) return null;
    return [x, z];
  }
  var ORTH2 = ["E", "W", "N", "S"];
  function connectedPorts(x, z, extra) {
    const hereStop = stopAt(st, x, z);
    const ports = new Set();
    for (const ep of extra || []) {
      if (hereStop && !hereStop.pair && hereStop.side === ep) continue;
      ports.add(ep);
    }
    for (const p of PORTS) {
      if (hereStop && !hereStop.pair && hereStop.side === p) continue;
      const d = STEP8[p];
      const nx = x + d[0], nz = z + d[1];
      const n = cellAt(st, nx, nz);
      if (!n || n.kind !== "track") continue;
      const nbStop = stopAt(st, nx, nz);
      if (nbStop && !nbStop.pair && nbStop.side === OPP8[p]) continue;
      const np = piecePorts(n.piece, n.rot) || [];
      if (np.includes(OPP8[p])) ports.add(p);
    }
    return [...ports];
  }
  function choosePiece(x, z, extra) {
    const hereStop = stopAt(st, x, z);
    const curCell = cellAt(st, x, z);
    if (hereStop && curCell && curCell.kind === "track" && (curCell.piece === "straight" || curCell.piece === "diag")) {
      return { piece: curCell.piece, rot: curCell.rot };
    }
    const ports = connectedPorts(x, z, extra);
    if (ports.length >= 3) {
      const j = findJunction(ports);
      if (j) return j;
    }
    if (ports.length === 2) {
      const p = pieceForPorts(ports[0], ports[1]);
      if (p) return p;
      return null;
    }
    if (ports.length === 1) {
      const p = pieceForPorts(ports[0], OPP8[ports[0]]);
      if (p) return p;
    }
    return autoPiece(x, z);
  }
  function upgradeCell(x, z, port) {
    const cur = cellAt(st, x, z);
    if (!cur || cur.kind !== "track") return;
    const pick = choosePiece(x, z, [port]);
    if (pick) {
      cur.piece = pick.piece;
      cur.rot = pick.rot;
    }
  }
  function refreshCell(x, z) {
    const cur = cellAt(st, x, z);
    if (!cur || cur.kind !== "track") return;
    const pick = choosePiece(x, z);
    if (pick && (pick.piece !== cur.piece || pick.rot !== cur.rot)) {
      cur.piece = pick.piece;
      cur.rot = pick.rot;
    }
  }
  function refreshAround(cells) {
    for (let pass = 0; pass < 2; pass++) {
      const seen = /* @__PURE__ */ new Set();
      for (const [x, z] of cells) {
        for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
          const k = x + dx + "," + (z + dz);
          if (seen.has(k)) continue;
          seen.add(k);
          refreshCell(x + dx, z + dz);
        }
      }
    }
  }
  function settleTracks() {
    const keys = Object.keys(st.cells).filter((k) => st.cells[k] && st.cells[k].kind === "track");
    for (let pass = 0; pass < 4; pass++) {
      for (const k of keys) {
        const [x, z] = k.split(",").map(Number);
        const cur = st.cells[k];
        if (!cur || cur.kind !== "track") continue;
        const pick = choosePiece(x, z);
        if (pick && (pick.piece !== cur.piece || pick.rot !== cur.rot)) {
          cur.piece = pick.piece;
          cur.rot = pick.rot;
        }
      }
    }
    for (const k of keys) {
      const [x, z] = k.split(",").map(Number);
      const cur = st.cells[k];
      if (!cur || cur.kind !== "track") continue;
      const hereStop = stopAt(st, x, z);
      if (hereStop && (cur.piece === "straight" || cur.piece === "diag")) continue;
      const ports = piecePorts(cur.piece, cur.rot) || [];
      let linked = 0, only = null;
      for (const p of ports) {
        const [dx, dz] = STEP8[p];
        const n = cellAt(st, x + dx, z + dz);
        const ok = n && n.kind === "track";
        if (ok) {
          linked++;
          only = p;
        }
      }
      if (linked < 2) {
        const pick = linked === 1 ? pieceForPorts(only, OPP8[only]) || { piece: "straight", rot: 0 } : { piece: "straight", rot: 0 };
        cur.piece = pick.piece;
        cur.rot = pick.rot;
      }
    }
    for (const k of keys) {
      const [x, z] = k.split(",").map(Number);
      const cur = st.cells[k];
      if (!cur || cur.kind !== "track") continue;
      const ports = piecePorts(cur.piece, cur.rot) || [];
      for (const p of ports) {
        const [dx, dz] = STEP8[p];
        const n = cellAt(st, x + dx, z + dz);
        if (!n || n.kind !== "track") continue;
        const np = piecePorts(n.piece, n.rot) || [];
        if (np.includes(OPP8[p])) continue;
        const rest = ports.filter((q) => q !== p);
        const alt = rest.length === 2 ? pieceForPorts(rest[0], rest[1]) : rest.length === 1 ? pieceForPorts(rest[0], OPP8[rest[0]]) : null;
        if (alt) {
          cur.piece = alt.piece;
          cur.rot = alt.rot;
          break;
        }
      }
    }
  }
  function diagCrossAt(x, z) {
    const cellOf = (cx, cz) => {
      const c = cellAt(st, cx, cz);
      return c && c.kind === "track" ? c : null;
    };
    const portsOf = (c) => piecePorts(c.piece, c.rot) || [];
    const conn = (p, q) => {
      const cp = cellOf(p[0], p[1]), cq = cellOf(q[0], q[1]);
      if (!cp || !cq) return false;
      const dx = q[0] - p[0], dz = q[1] - p[1];
      const dir = dx === 1 && dz === 1 ? "SE" : dx === 1 && dz === -1 ? "NE" : dx === -1 && dz === 1 ? "SW" : dx === -1 && dz === -1 ? "NW" : null;
      if (!dir) return false;
      const opp = { SE: "NW", NW: "SE", NE: "SW", SW: "NE" }[dir];
      return portsOf(cp).includes(dir) && portsOf(cq).includes(opp);
    };
    for (const [ox, oz] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const A = [x + ox, z + oz], B = [x + ox + 1, z + oz], C = [x + ox, z + oz + 1], D = [x + ox + 1, z + oz + 1];
      if (conn(A, D) && conn(B, C)) return true;
    }
    return false;
  }
  function anyDiagCross() {
    for (const k of Object.keys(st.cells)) {
      if (!st.cells[k] || st.cells[k].kind !== "track") continue;
      const [x, z] = k.split(",").map(Number);
      if (diagCrossAt(x, z)) return true;
    }
    return false;
  }
  function blockDiagCross(x, z, prevCell) {
    if (!diagCrossAt(x, z)) return false;
    const k = x + "," + z;
    if (prevCell) st.cells[k] = prevCell;
    else if (st.cells[k]) delete st.cells[k];
    st.money += COST.track;
    toast("\uB300\uAC01\uC120\uC740 \uBAA8\uC11C\uB9AC\uC5D0\uC11C \uAD50\uCC28\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4 \u2014 \uD55C \uCE78 \uB744\uC6CC \uC8FC\uC138\uC694");
    return true;
  }
  function snapCell(x, z) {
    const c = st.cells[x + "," + z];
    return c ? JSON.parse(JSON.stringify(c)) : null;
  }
  function warnTightUTurn() {
    for (const k of Object.keys(st.cells)) {
      const c = st.cells[k];
      if (!c || c.kind !== "track") continue;
      if (c.piece !== "junction" && c.piece !== "junctionM") continue;
      const [x, z] = k.split(",").map(Number);
      const nb = [];
      for (const p of PORTS) {
        const [dx, dz] = STEP8[p];
        const n = cellAt(st, x + dx, z + dz);
        if (n && n.kind === "track") nb.push([x + dx, z + dz]);
      }
      for (let i = 0; i < nb.length; i++) for (let j = i + 1; j < nb.length; j++) {
        if (Math.abs(nb[i][0] - nb[j][0]) + Math.abs(nb[i][1] - nb[j][1]) === 1) {
          toast("1\uCE78 \uD3ED U\uD134\uC740 \uC120\uB85C \uC870\uAC01\uC774 \uACB9\uCE69\uB2C8\uB2E4 \u2014 \uD55C \uCE78 \uB354 \uBC8C\uB824 \uC8FC\uC138\uC694");
          return true;
        }
      }
    }
    return false;
  }
  function autoPiece(x, z) {
    const entries = [];
    for (const p of PORTS) {
      const st8 = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1], NE: [1, -1], NW: [-1, -1], SE: [1, 1], SW: [-1, 1] }[p];
      const n = cellAt(st, x + st8[0], z + st8[1]);
      if (!n || n.kind !== "track") continue;
      const np = piecePorts(n.piece, n.rot) || [];
      const opp = { E: "W", W: "E", N: "S", S: "N", NE: "SW", SW: "NE", NW: "SE", SE: "NW" }[p];
      const hereStop = stopAt(st, x, z);
      if (hereStop && !hereStop.pair && hereStop.side === p) continue;
      if (np.includes(opp)) entries.push(p);
    }
    if (entries.length >= 3) {
      const j = findJunction(entries);
      if (j) return j;
    }
    if (entries.length >= 2) return pieceForPorts(entries[0], entries[1]) || { piece: "straight", rot: 0 };
    if (entries.length === 1) {
      const opp = { E: "W", W: "E", N: "S", S: "N", NE: "SW", SW: "NE", NW: "SE", SE: "NW" }[entries[0]];
      return pieceForPorts(entries[0], opp) || { piece: "straight", rot: 0 };
    }
    return { piece: "straight", rot: 0 };
  }
  function autoDiag(x, z) {
    for (const p of ["NE", "NW", "SE", "SW"]) {
      const st8 = { NE: [1, -1], NW: [-1, -1], SE: [1, 1], SW: [-1, 1] }[p];
      const n = cellAt(st, x + st8[0], z + st8[1]);
      if (!n || n.kind !== "track") continue;
      const np = piecePorts(n.piece, n.rot) || [];
      const opp = { NE: "SW", SW: "NE", NW: "SE", SE: "NW" }[p];
      if (np.includes(opp)) return pieceForPorts(opp, p) || { piece: "diag", rot: 0 };
    }
    return { piece: "diag", rot: 0 };
  }
  var STEP8 = { E: [1, 0], W: [-1, 0], N: [0, -1], S: [0, 1], NE: [1, -1], NW: [-1, -1], SE: [1, 1], SW: [-1, 1] };
  function portToward(a, b) {
    const dx = Math.sign(b[0] - a[0]), dz = Math.sign(b[1] - a[1]);
    for (const [p, [sx, sz]] of Object.entries(STEP8)) if (sx === dx && sz === dz) return p;
    return null;
  }
  function placePath(cells) {
    let placed = 0, failed = 0, specificToast = false;
    const guard = snapshotTrackGuard(st);
    const forced = [];
    const firstKey = cells.length ? cells[0][0] + "," + cells[0][1] : "";
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const ports = [];
      if (i > 0) ports.push(portToward(c, cells[i - 1]));
      if (i < cells.length - 1) ports.push(portToward(c, cells[i + 1]));
      if (ports.length === 1) {
        let side = null;
        for (const pp of ORTH2) {
          if (pp === ports[0]) continue;
          const [sx, sz] = STEP8[pp];
          const nb = cellAt(st, c[0] + sx, c[1] + sz);
          if (!nb || nb.kind !== "track") continue;
          const nk = c[0] + sx + "," + (c[1] + sz);
          if (!(i === 0 || nk === firstKey)) continue;
          side = pp;
          forced.push([c[0] + sx, c[1] + sz, OPP8[pp]]);
          break;
        }
        ports.push(side || OPP8[ports[0]]);
      }
      const pick = choosePiece(c[0], c[1], ports);
      if (!pick) {
        failed++;
        continue;
      }
      const prevCell = snapCell(c[0], c[1]);
      const r = placeTrack(st, c[0], c[1], pick.piece, pick.rot);
      if (r.ok || r.unchanged) {
        if (blockDiagCross(c[0], c[1], prevCell)) {
          failed++;
          continue;
        }
        placed++;
      } else failed++;
    }
    for (const [fx, fz, fp] of forced) upgradeCell(fx, fz, fp);
    refreshAround(cells);
    settleTracks();
    warnTightUTurn();
    if (anyDiagCross()) {
      restoreTrackGuard(st, guard);
      toast("\uB300\uAC01\uC120\uC740 \uBAA8\uC11C\uB9AC\uC5D0\uC11C \uAD50\uCC28\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4 \u2014 \uD55C \uCE78 \uB744\uC6CC \uC8FC\uC138\uC694");
      failed = Math.max(failed, 1);
      specificToast = true;
    } else if (hasNewTightUTurn(st, guard)) {
      restoreTrackGuard(st, guard);
      toast("1\uCE78 \uD3ED U\uD134\uC740 \uCC28\uB7C9\uC774 \uD06C\uAC8C \uAEBE\uC785\uB2C8\uB2E4 \u2014 \uD55C \uCE78 \uC774\uC0C1 \uBC8C\uB824 \uC8FC\uC138\uC694");
      failed = Math.max(failed, 1);
      specificToast = true;
    }
    if (failed && !specificToast) toast(failed + "\uCE78\uC744 \uB193\uC9C0 \uBABB\uD588\uC2B5\uB2C8\uB2E4");
    rebuild();
    return { placed, failed };
  }
  function fillPath(cells, from, to) {
    let [x, z] = from;
    while (x !== to[0] || z !== to[1]) {
      const dx = to[0] - x, dz = to[1] - z;
      if (Math.abs(dx) >= Math.abs(dz) && dx !== 0) x += Math.sign(dx);
      else if (dz !== 0) z += Math.sign(dz);
      else break;
      const c = [x, z];
      if (c[0] >= 0 && c[1] >= 0 && c[0] < GRID && c[1] < GRID) cells.push(c);
    }
  }
  var dragging = false;
  var dragStart = null;
  var dragCells = [];
  var tapCell = null;
  var pointers = /* @__PURE__ */ new Map();
  var gesture = null;
  function camBasis() {
    const right = new Vector3().setFromMatrixColumn(cam.matrix, 0).setY(0).normalize();
    const fwd = new Vector3().setFromMatrixColumn(cam.matrix, 2).setY(0).normalize();
    return { right, fwd };
  }
  function panBy(dx, dy) {
    const { right, fwd } = camBasis();
    const k = view.dist / 520;
    view.target.addScaledVector(right, -dx * k);
    view.target.addScaledVector(fwd, -dy * k * 1.6);
    applyView();
  }
  function zoomBy(ratio) {
    view.dist = MathUtils.clamp(view.dist * ratio, 4, 60);
    applyView();
  }
  function rotateBy(deg) {
    view.yaw = ((view.yaw + deg) % 360 + 360) % 360;
    applyView();
  }
  function tiltBy(deg) {
    view.pitch = MathUtils.clamp(view.pitch + deg, 18, 72);
    applyView();
  }
  canvas.addEventListener("pointerdown", (ev) => {
    if (canvas.setPointerCapture) {
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch (e) {
      }
    }
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.size >= 2) {
      dragging = false;
      dragCells = [];
      tapCell = null;
      const ps = [...pointers.values()];
      const a = ps[0], b = ps[1];
      gesture = {
        d: Math.hypot(a.x - b.x, a.y - b.y),
        ang: Math.atan2(b.y - a.y, b.x - a.x),
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2
      };
      return;
    }
    if (tool === "view") {
      gesture = { pan: true, x: ev.clientX, y: ev.clientY };
      return;
    }
    const cell = cellFromEvent(ev);
    if (!cell) return;
    if (tool === "track" || tool === "diag") {
      dragging = true;
      dragStart = cell;
      dragCells = [cell];
    } else tapCell = cell;
  });
  canvas.addEventListener("pointermove", (ev) => {
    if (!pointers.has(ev.pointerId)) return;
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.size >= 2 && gesture && gesture.d !== void 0) {
      const ps = [...pointers.values()];
      const a = ps[0], b = ps[1];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (d > 1) zoomBy(gesture.d / d);
      panBy(mx - gesture.mx, my - gesture.my);
      gesture.d = d;
      gesture.ang = ang;
      gesture.mx = mx;
      gesture.my = my;
      return;
    }
    if (dragging) {
      const cell = cellFromEvent(ev);
      if (!cell) return;
      const last2 = dragCells[dragCells.length - 1];
      if (cell[0] === last2[0] && cell[1] === last2[1]) return;
      fillPath(dragCells, last2, cell);
      if (dragCells.length > 400) dragging = false;
      return;
    }
    if (gesture && gesture.pan) {
      const dx = ev.clientX - gesture.x, dy = ev.clientY - gesture.y;
      gesture.x = ev.clientX;
      gesture.y = ev.clientY;
      rotateBy(-dx * 0.35);
      tiltBy(dy * 0.25);
    }
  });
  function endDrag() {
    if (!dragging) return;
    dragging = false;
    if (dragCells.length === 1) {
      const [x, z] = dragCells[0];
      applyAt([x, z], true);
    } else {
      placePath(dragCells);
      save();
    }
    dragCells = [];
  }
  function releasePointer(ev) {
    pointers.delete(ev.pointerId);
    if (pointers.size < 2 && gesture && gesture.d !== void 0) gesture = null;
    if (pointers.size > 0) return;
    if (dragging) endDrag();
    else if (tapCell) {
      const c = tapCell;
      tapCell = null;
      applyAt(c, true);
    }
    gesture = null;
  }
  canvas.addEventListener("pointerup", releasePointer);
  canvas.addEventListener("pointercancel", releasePointer);
  function applyAt(cell, first) {
    const [x, z] = cell;
    if (tool === "track") {
      const prevCell = snapCell(x, z);
      const guard = snapshotTrackGuard(st);
      const extra = [], forced = [];
      for (const pp of ORTH2) {
        const [sx, sz] = STEP8[pp];
        const nb = cellAt(st, x + sx, z + sz);
        if (nb && nb.kind === "track") {
          extra.push(pp);
          forced.push([x + sx, z + sz, OPP8[pp]]);
        }
      }
      const auto = choosePiece(x, z, extra);
      if (!auto) {
        toast("\uC774 \uBC29\uD5A5\uC73C\uB85C\uB294 \uC120\uB85C \uC870\uAC01\uC774 \uC5C6\uC2B5\uB2C8\uB2E4 \u2014 \uD55C \uCE78 \uB744\uC6CC \uC8FC\uC138\uC694");
        return;
      }
      const r = placeTrack(st, x, z, auto.piece, auto.rot);
      if (!r.ok && !r.unchanged) toast(r.reason || "\uB193\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4");
      else {
        if (blockDiagCross(x, z, prevCell)) {
          rebuild();
          return;
        }
        for (const [fx, fz, fp] of forced) upgradeCell(fx, fz, fp);
        refreshAround([[x, z]]);
        settleTracks();
        warnTightUTurn();
        if (anyDiagCross()) {
          restoreTrackGuard(st, guard);
          toast("\uB300\uAC01\uC120\uC740 \uBAA8\uC11C\uB9AC\uC5D0\uC11C \uAD50\uCC28\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4 \u2014 \uD55C \uCE78 \uB744\uC6CC \uC8FC\uC138\uC694");
          rebuild();
          return;
        }
        if (hasNewTightUTurn(st, guard)) {
          restoreTrackGuard(st, guard);
          toast("1\uCE78 \uD3ED U\uD134\uC740 \uCC28\uB7C9\uC774 \uD06C\uAC8C \uAEBE\uC785\uB2C8\uB2E4 \u2014 \uD55C \uCE78 \uC774\uC0C1 \uBC8C\uB824 \uC8FC\uC138\uC694");
          rebuild();
          return;
        }
      }
    } else if (tool === "diag") {
      const prevCell = snapCell(x, z);
      const auto = autoDiag(x, z);
      const r = placeTrack(st, x, z, auto.piece, auto.rot);
      if (!r.ok && !r.unchanged) toast(r.reason || "\uB193\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4");
      else {
        if (blockDiagCross(x, z, prevCell)) {
          rebuild();
          return;
        }
        rebuild();
      }
    } else if (tool === "remove") {
      const tr = st.trains.find((t) => t.x === x && t.z === z);
      if (tr) {
        const rr = removeTrain(st, tr.id);
        if (rr.ok) {
          toast("\uAE30\uCC28 \uD68C\uC218 +" + rr.refund);
          rebuild();
          return;
        }
      }
      const r = removeAt(st, x, z);
      if (!r.ok) toast(r.reason || "\uCCA0\uAC70\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4");
      else {
        if (r.refund) st.money += r.refund;
        settleTracks();
      }
    } else if (tool === "stop") {
      const here = cellAt(st, x, z);
      const existing = stopAt(st, x, z);
      if (existing) {
        const fr = flipStopSide(st, existing.id);
        toast(fr.ok ? "\uC2B9\uAC15\uC7A5 \uBC29\uD5A5 \u2192 " + existing.side : fr.reason || "\uBC29\uD5A5\uC744 \uBC14\uAFC0 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4");
      } else if (!here || here.kind !== "track") {
        toast("\uBA3C\uC800 \uC120\uB85C\uB97C \uAE54\uC544 \uC8FC\uC138\uC694");
      } else {
        const r = placeStop(st, x, z, stopKind);
        toast(r.ok ? STOP_KINDS[stopKind].name + " \u2212" + r.cost : r.reason || "\uB193\uC744 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4");
      }
    } else if (tool === "route") {
      const sp = stopAt(st, x, z);
      if (!sp) {
        toast("\uC815\uB958\uC7A5\uC744 \uB20C\uB7EC \uC8FC\uC138\uC694");
      } else {
        const i = routeDraft.indexOf(sp.id);
        if (i >= 0) routeDraft.splice(i, 1);
        else routeDraft.push(sp.id);
        toast(routeDraft.length < 2 ? "\uC815\uB958\uC7A5 " + routeDraft.length + "\uACF3 \uC120\uD0DD (2\uACF3 \uC774\uC0C1)" : "\uC815\uB958\uC7A5 " + routeDraft.length + "\uACF3 \uC120\uD0DD \u2014 [\uB178\uC120 \uC644\uC131]\uC744 \uB20C\uB7EC \uC8FC\uC138\uC694");
        paintToolbar();
      }
    } else if (tool === "train") {
      const rid = Object.keys(st.routes)[0];
      const r = dispatchTrain(st, rid);
      toast(r.ok ? "\uAE30\uCC28 \uD22C\uC785 \u2212" + r.cost : r.reason || "\uD22C\uC785\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4");
      if (r.ok) { playSfx("whistle"); setTool("view"); }
    }
    rebuild();
  }
  var last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1e3);
    last = now;
    frameDt = dt > 0 ? dt : 1 / 60;
    const ev = tick(st, dt);
    if (ev.length) {
      if (ev.some((e) => e.type === "stall")) {
        toast("\uC120\uB85C\uAC00 \uB04A\uACA8 \uAE30\uCC28\uAC00 \uBA48\uCDC4\uC2B5\uB2C8\uB2E4");
        playSfx("stall");
      }
      if (ev.some((e) => e.type === "waiting")) toast("\uC55E \uC5F4\uCC28\uAC00 \uC9C0\uB098\uAC08 \uB54C\uAE4C\uC9C0 \uAE30\uB2E4\uB9BD\uB2C8\uB2E4");
      for (const m of ev) {
        if (m.type === "unload") {
          toast("\uD654\uBB3C \uD558\uC5ED +" + m.money + "\uB0E5");
          spawnFloatPop(m.stop, "+" + m.money + "\uB0E5", false);
          playSfx("coin");
        } else if (m.type === "unload_pax") {
          toast("\uC5EC\uAC1D \uC6B4\uC784 +" + m.money + "\uB0E5 (" + m.pax + "\uBA85)");
          spawnFloatPop(m.stop, "+" + m.money + "\uB0E5", false);
          playSfx("coin");
        } else if (m.type === "stop_levelup") {
          toast("Lv." + m.lv + " \uC2B9\uACA9! \uBCF4\uB108\uC2A4 +" + m.bonus + "\uB0E5");
          spawnFloatPop(m.stop, "Lv." + m.lv + " +" + m.bonus + "\uB0E5", true);
          playSfx("levelup");
        } else if (m.type === "milestone") {
          toast(m.label + "! \uBCF4\uB108\uC2A4 +" + m.bonus + "\uB0E5");
          playSfx("levelup");
        }
      }
      if (ev.some((e) => e.type === "no_income")) {
        const m = ev.find((e) => e.type === "no_income");
        toast(m.routeType === "freight" ? "\uC774 \uB178\uC120\uC740 \uC218\uC775\uC774 \uC5C6\uC2B5\uB2C8\uB2E4 \u2014 \uC5EC\uAC1D\uC73C\uB85C \uBC14\uAFB8\uBA74 \uC6B4\uC784\uC744 \uBC1B\uC2B5\uB2C8\uB2E4" : "\uC774 \uB178\uC120\uC740 \uC218\uC775\uC774 \uC5C6\uC2B5\uB2C8\uB2E4 \u2014 \uC5ED\xB7\uB3C4\uC2DC\uAC00 \uD544\uC694\uD569\uB2C8\uB2E4");
      }
      rebuild();
    } else if (st.trains.length) {
      for (const tr of st.trains) {
        const o = trainMeshes.get(tr.id);
        if (!o) continue;
        if (tr.reversed) {
          trainTrail.delete(tr.id);
          tr.reversed = false;
        }
        placeTrainBodies(tr, dt);
      }
    }
    if (view.follow && st.trains.length) {
      const tr = st.trains[0];
      const w = trainWorld(st, tr);
      let fx = 0, fz = 0;
      if (tr.path && tr.path.length) {
        const tw = cellWorld(tr.path[0][0], tr.path[0][1]);
        fx = tw.x - w.x;
        fz = tw.z - w.z;
        const L = Math.hypot(fx, fz) || 1;
        fx /= L;
        fz /= L;
      }
      const ahead = window.innerWidth < window.innerHeight ? view.aheadP : view.aheadL;
      const tx = w.x + fx * ahead, tz = w.z + fz * ahead;
      view.target.x += (tx - view.target.x) * Math.min(1, dt * 3);
      view.target.z += (tz - view.target.z) * Math.min(1, dt * 3);
      view.target.y = 0.35;
      applyView();
    }
    stepSmoke(dt);
    autosave(now);
    if (toastT > 0) {
      toastT -= dt;
      if (toastT <= 0) document.getElementById("toast").classList.remove("on");
    }
    renderer.render(scene, cam);
    requestAnimationFrame(loop);
  }
  var SAVE_KEY = "ironline.m2.save";
  var SAVE_KEY_V1 = "ironline.m1.save";
  var MIGRATED_KEY = "ironline.m2.migrated";
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(serialize(st)));
    } catch (e) {
    }
  }
  function migrated() {
    try {
      return localStorage.getItem(MIGRATED_KEY) === "1";
    } catch (e) {
      return false;
    }
  }
  function markMigrated() {
    try {
      localStorage.setItem(MIGRATED_KEY, "1");
    } catch (e) {
    }
  }
  function repairLoadedSave() {
    let fixed = 0;
    const perp = {
      N: ["E", "W"], S: ["E", "W"],
      E: ["N", "S"], W: ["N", "S"],
      NE: ["NW", "SE"], SW: ["NW", "SE"],
      NW: ["NE", "SW"], SE: ["NE", "SW"]
    };
    for (const id of Object.keys(st.stops || {})) {
      const sp = st.stops[id];
      if (!sp || sp.pair) continue;
      const c = cellAt(st, sp.x, sp.z);
      if (!c || c.kind !== "track") continue;
      if (c.piece !== "straight" && c.piece !== "diag") {
        const pair = perp[sp.side] || ["E", "W"];
        const want = pieceForPorts(pair[0], pair[1]);
        if (want) {
          c.piece = want.piece;
          c.rot = want.rot;
          fixed++;
        }
      }
    }
    settleTracks();
    trainTrail.clear();
    lastDirMap.clear();
    lastPosMap.clear();
    lastWagonYaw.clear();
    lastLocoYaw.clear();
    for (const tr of st.trains || []) {
      const route = st.routes && st.routes[tr.routeId];
      if (!route) continue;
      const cur = cellAt(st, tr.x, tr.z);
      if (!cur || cur.kind !== "track") {
        tr.path = [];
        tr.stalled = true;
        continue;
      }
      const cameFrom = tr.hist && tr.hist[0] ? tr.hist[0].split(",").map(Number) : null;
      const next = routeLoopPath(st, route, [tr.x, tr.z], cameFrom);
      if (next && next.length) {
        tr.path = next;
        tr.stalled = false;
      }
    }
    if (fixed > 0) {
      save();
      setTimeout(() => toast("\uAE30\uC874 \uC800\uC7A5\uC758 \uC5ED \uC120\uB85C " + fixed + "\uACF3\uC744 \uC790\uB3D9 \uC815\uB9AC\uD588\uC2B5\uB2C8\uB2E4"), 400);
    }
  }
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const obj = JSON.parse(raw);
        if (obj && obj.schema_version === 2) {
          try {
            localStorage.setItem(SAVE_KEY + ".v2.bak", raw);
          } catch (e) {
          }
          const out = migrateV2(obj);
          st = out.state;
          save();
          const r = out.report;
          setTimeout(() => toast("\uC800\uC7A5\uC744 v21 \uD615\uC2DD\uC73C\uB85C \uC62E\uACBC\uC2B5\uB2C8\uB2E4 \xB7 \uC120\uB85C " + r.cells + "\uCE78, \uC5F4\uCC28 " + r.trains + "\uB300"), 400);
          return true;
        }
        if (validateSave(obj)) {
          st = obj;
          st.paxTotal = st.paxTotal || 0;
          repairLoadedSave();
          return true;
        }
      }
    } catch (e) {
    }
    if (!migrated()) {
      try {
        const raw1 = localStorage.getItem(SAVE_KEY_V1);
        if (raw1) {
          const old = JSON.parse(raw1);
          const out = migrateV1(old);
          st = out.state;
          markMigrated();
          save();
          const r = out.report;
          setTimeout(() => toast("M1 \uC800\uC7A5\uC744 \uC62E\uACBC\uC2B5\uB2C8\uB2E4 \xB7 \uC815\uB958\uC7A5 " + r.moved + "\uAC1C \uC774\uB3D9" + (r.removed ? ", " + r.removed + "\uAC1C \uC815\uB9AC(+" + r.refund + ")" : "")), 400);
          return true;
        }
        markMigrated();
      } catch (e) {
      }
    }
    return false;
  }
  function resetGame() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (e) {
    }
    markMigrated();
    st = newState();
    trainTrail.clear();
    lastDirMap.clear();
    lastPosMap.clear();
    lastWagonYaw.clear();
    lastLocoYaw.clear();
    routeDraft = [];
    routeMade = false;
    rebuild();
    save();
  }
  var dirty = false;
  var lastAuto = 0;
  function markDirty() {
    dirty = true;
  }
  function autosave(now) {
    if (!dirty || now - lastAuto < 2500) return;
    lastAuto = now;
    dirty = false;
    save();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      save();
      dirty = false;
    }
  });
  window.addEventListener("pagehide", () => {
    save();
    dirty = false;
  });
  document.getElementById("btnFollow").onclick = () => {
    view.follow = !view.follow;
    document.getElementById("btnFollow").classList.toggle("on", view.follow);
    if (view.follow) view.dist = view.baseDist * 0.7;
    else fitCamera();
    applyView();
    toast(view.follow ? "\uAE30\uCC28 \uCD94\uC801 \uCF2C" : "\uAE30\uCC28 \uCD94\uC801 \uB054");
  };
  document.getElementById("btnSave").onclick = () => {
    save();
    toast("\uC800\uC7A5\uD588\uC2B5\uB2C8\uB2E4");
  };
  document.getElementById("btnReset").onclick = () => {
    if (!confirm("\uC0C8 \uAC8C\uC784\uC73C\uB85C \uC2DC\uC791\uD560\uAE4C\uC694? \uC9C0\uAE08 \uC9C4\uD589\uC740 \uC0AC\uB77C\uC9D1\uB2C8\uB2E4.")) return;
    if (window.__CLEAR_MEM_SAVE__) window.__CLEAR_MEM_SAVE__();
    resetGame();
    view.follow = false;
    document.getElementById("btnFollow").classList.remove("on");
    rebuild();
    fitCamera();
    save();
    toast("\uC0C8 \uAC8C\uC784\uC744 \uC2DC\uC791\uD588\uC2B5\uB2C8\uB2E4 (\uC790\uAE08 " + Math.round(st.money).toLocaleString("ko-KR") + "\uB0E5)");
  };
  document.getElementById("btnExport").onclick = () => {
    const blob = new Blob([JSON.stringify(serialize(st), null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "ironline-save.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
    toast("\uBC31\uC5C5 \uD30C\uC77C\uC744 \uB0B4\uBCF4\uB0C8\uC2B5\uB2C8\uB2E4");
  };
  document.getElementById("file").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      if (obj && obj.schema_version === 1) {
        const out = migrateV1(obj);
        st = out.state;
        markMigrated();
        rebuild();
        save();
        toast("M1 \uBC31\uC5C5\uC744 \uC62E\uACA8 \uBD88\uB7EC\uC654\uC2B5\uB2C8\uB2E4 \xB7 \uC815\uB958\uC7A5 " + out.report.moved + "\uAC1C");
        return;
      }
      if (obj && obj.schema_version === 2) {
        const out = migrateV2(obj);
        st = out.state;
        rebuild();
        save();
        toast("v20 \uBC31\uC5C5\uC744 v21 \uD615\uC2DD\uC73C\uB85C \uC62E\uACBC\uC2B5\uB2C8\uB2E4 \xB7 \uC120\uB85C " + out.report.cells + "\uCE78");
        return;
      }
      validateSave(obj);
      st = obj;
      rebuild();
      save();
      toast("\uBD88\uB7EC\uC654\uC2B5\uB2C8\uB2E4");
    } catch (err) {
      toast("\uBD88\uB7EC\uC624\uAE30 \uC2E4\uD328: " + err.message);
    }
  };
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    persp.aspect = w / h;
    fitCamera();
  }
  window.addEventListener("resize", resize);
  window.M1 = {
    ready: false,
    state() {
      return st;
    },
    cellAt,
    placeTrack(x, z, piece, rot) {
      const r = placeTrack(st, x, z, piece, rot);
      rebuild();
      return r;
    },
    autoTrack(x, z) {
      const a = autoPiece(x, z);
      const r = placeTrack(st, x, z, a.piece, a.rot);
      rebuild();
      return { ...r, ...a };
    },
    stop(x, z, kind) {
      const r = placeStop(st, x, z, kind || "station");
      rebuild();
      return r;
    },
    flipStop(id) {
      const r = flipStopSide(st, id);
      rebuild();
      return r;
    },
    route(type, ids) {
      const r = createRoute(st, type || "freight", ids);
      rebuild();
      return r;
    },
    stopAt(x, z) {
      return stopAt(st, x, z);
    },
    stops() {
      return st.stops;
    },
    routes() {
      return st.routes;
    },
    migrate(oldObj) {
      const out = migrateV1(oldObj);
      return { report: out.report, state: out.state };
    },
    migrateTwice(oldObj) {
      const a = JSON.stringify(migrateV1(oldObj).state);
      const b = JSON.stringify(migrateV1(oldObj).state);
      return a === b;
    },
    seedDemo() {
      st = newState();
      rebuild();
      return true;
    },
    train(rid) {
      const r = dispatchTrain(st, rid);
      rebuild();
      return r;
    },
    remove(x, z) {
      const r = removeAt(st, x, z);
      rebuild();
      return r;
    },
    tick(sec) {
      const ev = [];
      for (let i = 0; i < Math.ceil(sec / 0.05); i++) ev.push(...tick(st, 0.05));
      rebuild();
      return ev;
    },
    path(from, to) {
      return findPath(st, from, to);
    },
    save,
    loadSave,
    serialize() {
      return serialize(st);
    },
    reset() {
      st = newState();
      trainTrail.clear();
      lastDirMap.clear();
      lastPosMap.clear();
      lastWagonYaw.clear();
      lastLocoYaw.clear();
      routeDraft = [];
      routeMade = false;
      rebuild();
    },
    setView(o = {}) {
      Object.assign(view, o);
      applyView();
      return { ...view };
    },
    fitRule: fitCamera,
    follow(on) {
      view.follow = !!on;
      document.getElementById("btnFollow").classList.toggle("on", view.follow);
      if (view.follow) view.dist = view.baseDist * 0.7;
      applyView();
    },
    clearToast() {
      document.getElementById("toast").classList.remove("on");
      toastT = 0;
    },
    hideHUD() {
      document.body.classList.add("clean");
    },
    showHUD() {
      document.body.classList.remove("clean");
    },
    stats() {
      return { tris: renderer.info.render.triangles, calls: renderer.info.render.calls };
    },
    probe() {
      const tr = st.trains[0];
      if (!tr) return null;
      const w = trainWorld(st, tr);
      const v = new Vector3(w.x, 0.25, w.z).project(cam);
      return { x: +((v.x + 1) / 2).toFixed(3), y: +((1 - v.y) / 2).toFixed(3), dist: +view.dist.toFixed(2), ahead: view.aheadP };
    },
    setAhead(p, l) {
      view.aheadP = p;
      view.aheadL = l;
      return { ...view };
    },
    pivots() {
      const out = {};
      for (const k of Object.keys(ASSETS)) {
        const a = ASSETS[k];
        if (!a) continue;
        const p = pivotOf(a);
        out[k] = [+p.x.toFixed(3), +p.z.toFixed(3)];
      }
      return out;
    },
    bboxRel() {
      return world.children.map((o) => {
        const b = new Box3().setFromObject(o);
        const c = new Vector3();
        b.getCenter(c);
        return { n: o.name || "(none)", dx: +(c.x - o.position.x).toFixed(2), dz: +(c.z - o.position.z).toFixed(2), rot: +o.rotation.y.toFixed(2) };
      });
    },
    meshes() {
      return world.children.map((o) => [o.name || "(none)", +o.position.x.toFixed(2), +o.position.z.toFixed(2), o.children.length]);
    },
    piecePorts(piece, rot) {
      return piecePorts(piece, rot);
    },
    trainWorld(tr) {
      return trainWorld(st, tr);
    },
    railLen(a, b) {
      return railLen(a, b);
    },
    railPos(a, b, t) {
      return railPos(a, b, t);
    },
    wagonPos(id) {
      const wg = wagonMeshes.get(id);
      return wg ? [+wg.position.x.toFixed(2), +wg.position.z.toFixed(2)] : null;
    },
    wagonVisible(id) {
      const wg = wagonMeshes.get(id);
      return wg ? !!wg.visible : null;
    },
    trail(id) {
      const t = trainTrail.get(id);
      return t ? t.map((p) => [+p.x.toFixed(2), +p.z.toFixed(2)]) : null;
    },
    wagonRot(id) {
      const wg = wagonMeshes.get(id);
      return wg ? +wg.rotation.y.toFixed(3) : null;
    },
    /* Issue #4 검증용: 기관차·화차 두 몸체의 현재 자세(라디안 원값) */
    trainRot(id) {
      const o = trainMeshes.get(id);
      return o ? o.rotation.y : null;
    },
    bodies() {
      const out = [];
      for (const [id, o] of trainMeshes) out.push({ id, kind: "loco", rot: o.rotation.y, x: o.position.x, z: o.position.z, rx: o.rotation.x, rz: o.rotation.z, visible: !!o.visible });
      for (const [id, wg] of wagonMeshes) out.push({ id, kind: "wagon", rot: wg.rotation.y, x: wg.position.x, z: wg.position.z, rx: wg.rotation.x, rz: wg.rotation.z, visible: !!wg.visible });
      return out;
    },
    focus(x, z, dist) {
      const w = cellWorld(x, z);
      view.target.set(w.x, 0.3, w.z);
      if (dist) view.dist = dist;
      applyView();
      return { ...view };
    },
    cellAtScreenXY(cx, cy) {
      return cellFromEvent({ clientX: cx, clientY: cy });
    },
    project(x, z) {
      const v = new Vector3(x - GRID / 2 + 0.5, 0.3, z - GRID / 2 + 0.5).project(cam);
      return { x: +((v.x + 1) / 2).toFixed(3), y: +((1 - v.y) / 2).toFixed(3), onScreen: Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1 };
    },
    tool(t) {
      setTool(t);
    },
    click(x, z) {
      applyAt([x, z], true);
    },
    placePath(cells) {
      return placePath(cells);
    }
  };
  (async () => {
    const entries = await Promise.all(Object.entries(ASSET_FILES).map(async ([k, f]) => {
      try {
        return [k, await loadGLB("./assets/" + f)];
      } catch (e) {
        return [k, null];
      }
    }));
    for (const [k, v] of entries) ASSETS[k] = v;
    if (!loadSave()) {
    }
    resize();
    rebuild();
    fitCamera();
    requestAnimationFrame(loop);
    window.M1.ready = true;
  })();
