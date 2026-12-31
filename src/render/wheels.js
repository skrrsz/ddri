// Parametric wheel builder (banded steelie default) with front steer pivots, spin, and suspension heave.

import * as THREE from 'three';

export function buildWheels(vehicle, wheelPart = {}) {
  const radius = vehicle.spec.wheelRadius || 0.31;
  const width = Math.max(0.18, ((wheelPart.width || 8) * 0.0254) * 1.05);
  const dish = wheelPart.dish ?? 0.09;
  const centerColor = wheelPart.centerColor || '#3A3A3A';
  const finish = wheelPart.finish || 'satin';

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.9, metalness: 0.04, flatShading: true });
  const rimMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(centerColor),
    roughness: finish === 'gloss' ? 0.25 : 0.42,
    metalness: 0.65,
    flatShading: true,
  });
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xb8bec6, roughness: 0.24, metalness: 0.85, flatShading: true });
  const rotorMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.55, metalness: 0.72 });

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 16);
  tireGeo.rotateZ(Math.PI / 2);

  const lipGeo = new THREE.RingGeometry(radius * 0.54, radius * 0.69, 16);
  const discGeo = new THREE.CircleGeometry(radius * 0.55, 16);
  const hubGeo = new THREE.CylinderGeometry(radius * 0.16, radius * 0.18, 0.03, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const lugGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.025, 6);
  lugGeo.rotateZ(Math.PI / 2);

  const root = new THREE.Group();
  const rigs = [];

  for (let i = 0; i < 4; i++) {
    const w = vehicle.wheels[i];
    const pivot = new THREE.Group();
    pivot.position.set(w.lx, radius, w.lz);

    const spinGroup = new THREE.Group();
    pivot.add(spinGroup);

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinGroup.add(tire);

    const faceSign = w.isLeft ? 1 : -1;
    const outerX = faceSign * (width * 0.5 + 0.006);
    const faceRotY = w.isLeft ? Math.PI / 2 : -Math.PI / 2;

    const lip = new THREE.Mesh(lipGeo, lipMat);
    lip.position.x = outerX;
    lip.rotation.y = faceRotY;
    spinGroup.add(lip);

    const face = new THREE.Mesh(discGeo, rimMat);
    face.position.x = outerX - faceSign * 0.002;
    face.rotation.y = faceRotY;
    spinGroup.add(face);

    const hub = new THREE.Mesh(hubGeo, lipMat);
    hub.position.x = outerX + faceSign * 0.012;
    spinGroup.add(hub);

    // 4-lug pattern on visible hub face
    const boltCount = wheelPart.boltPattern || 4;
    for (let b = 0; b < boltCount; b++) {
      const a = (b / boltCount) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, lipMat);
      lug.position.set(outerX + faceSign * 0.008, Math.cos(a) * 0.068, Math.sin(a) * 0.068);
      spinGroup.add(lug);
    }

    // Brake rotor on inside edge
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.024, 12).rotateZ(Math.PI / 2),
      rotorMat
    );
    rotor.position.x = -faceSign * (width * 0.36);
    spinGroup.add(rotor);

    root.add(pivot);
    rigs.push({ pivot, spinGroup, baseY: radius });
  }

  function update(v) {
    const kSpring = v.spec.springRate || v.spec.spring || 38000;
    const staticComp = (v.spec.mass * v.spec.gravity * 0.25) / kSpring;
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i];
      const rig = rigs[i];
      const comp = Number.isFinite(w.comp) ? w.comp : staticComp;
      rig.pivot.position.x = w.lx + (w.isLeft ? 0.035 : -0.035);
      rig.pivot.position.z = w.lz;
      rig.pivot.position.y = Math.max(rig.baseY - 0.04, Math.min(rig.baseY + 0.07, rig.baseY + (comp - staticComp) * 0.55));
      rig.pivot.rotation.y = w.isFront ? v.steerAngle : 0;
      rig.spinGroup.rotation.x = v.wheelSpin[i];
    }
  }

  return { group: root, update };
}

const CORNERS = ['fl', 'fr', 'rl', 'rr'];

export function extractGlbWheels(model, root) {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const toRoot = new THREE.Matrix4();
  const nMat = new THREE.Matrix3();
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  const buckets = { fl: [], fr: [], rl: [], rr: [] };
  const tireBoxes = { fl: new THREE.Box3(), fr: new THREE.Box3(), rl: new THREE.Box3(), rr: new THREE.Box3() };
  const allBoxes = { fl: new THREE.Box3(), fr: new THREE.Box3(), rl: new THREE.Box3(), rr: new THREE.Box3() };
  const toRemove = [];

  model.traverse((obj) => {
    if (!obj.isMesh || !obj.geometry?.attributes?.position) return;
    const matName = (Array.isArray(obj.material) ? obj.material[0]?.name : obj.material?.name) || '';
    const isWheel = /^wheel_/i.test(matName) || /^wheel_/i.test(obj.name || '');
    if (!isWheel) return;
    const isTire = /tire/i.test(matName) || /tire/i.test(obj.name || '');
    const geo = obj.geometry, posAttr = geo.attributes.position, normAttr = geo.attributes.normal, uvAttr = geo.attributes.uv;
    const idx = geo.index ? geo.index.array : null;
    const triCount = (idx ? idx.length : posAttr.count) / 3;
    toRoot.multiplyMatrices(invRoot, obj.matrixWorld);
    nMat.getNormalMatrix(toRoot);

    const perCorner = { fl: { p: [], nm: [], uv: [] }, fr: { p: [], nm: [], uv: [] }, rl: { p: [], nm: [], uv: [] }, rr: { p: [], nm: [], uv: [] } };
    for (let t = 0; t < triCount; t++) {
      const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
      const pts = [i0, i1, i2].map((ii) => new THREE.Vector3(posAttr.getX(ii), posAttr.getY(ii), posAttr.getZ(ii)).applyMatrix4(toRoot));
      const cx = (pts[0].x + pts[1].x + pts[2].x) / 3, cz = (pts[0].z + pts[1].z + pts[2].z) / 3;
      const k = (cz >= 0 ? 'f' : 'r') + (cx >= 0 ? 'l' : 'r');
      const dst = perCorner[k];
      for (let j = 0; j < 3; j++) {
        const ii = j === 0 ? i0 : j === 1 ? i1 : i2, pt = pts[j];
        dst.p.push(pt.x, pt.y, pt.z); allBoxes[k].expandByPoint(pt);
        if (isTire) tireBoxes[k].expandByPoint(pt);
        if (normAttr) {
          n.set(normAttr.getX(ii), normAttr.getY(ii), normAttr.getZ(ii)).applyMatrix3(nMat).normalize();
          dst.nm.push(n.x, n.y, n.z);
        }
        if (uvAttr) dst.uv.push(uvAttr.getX(ii), uvAttr.getY(ii));
      }
    }
    for (const k of CORNERS) if (perCorner[k].p.length) buckets[k].push({ mat: obj.material, data: perCorner[k] });
    toRemove.push(obj);
  });

  if (!toRemove.length) return {};
  for (const m of toRemove) m.parent?.remove(m);

  const rigs = {};
  for (const k of CORNERS) {
    const box = tireBoxes[k].isEmpty() ? allBoxes[k] : tireBoxes[k];
    if (box.isEmpty() || !buckets[k].length) continue;
    const center = box.getCenter(v.clone());
    const pivot = new THREE.Group(); pivot.name = `wheelPivot_${k}`; pivot.position.copy(center);
    const spin = new THREE.Group(); spin.name = `wheelSpin_${k}`; pivot.add(spin);
    for (const { mat, data } of buckets[k]) {
      for (let i = 0; i < data.p.length; i += 3) {
        data.p[i] -= center.x; data.p[i + 1] -= center.y; data.p[i + 2] -= center.z;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(data.p, 3));
      if (data.nm.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(data.nm, 3));
      else g.computeVertexNormals();
      if (data.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = true; mesh.receiveShadow = true;
      spin.add(mesh);
    }
    root.add(pivot);
    rigs[k] = { pivot, spin, steerPivot: pivot, spinPivot: spin, baseY: center.y, found: true };
  }
  return rigs;
}

const WHEEL_NAMES = {
  fl: ['wheel_fl', 'front_left', 'tire_fl', 'wheel_lf', 'fl'], fr: ['wheel_fr', 'front_right', 'tire_fr', 'wheel_rf', 'fr'],
  rl: ['wheel_rl', 'rear_left', 'tire_rl', 'wheel_lr', 'rl'], rr: ['wheel_rr', 'rear_right', 'tire_rr', 'rr'],
};
const DEFAULT_CORNERS = [
  { id: 'fl', isFront: true, x: 0.7325, z: 1.148 }, { id: 'fr', isFront: true, x: -0.7325, z: 1.148 },
  { id: 'rl', isFront: false, x: 0.73, z: -1.327 }, { id: 'rr', isFront: false, x: -0.73, z: -1.327 },
];

function findWheelNode(root, aliases) {
  let match = null;
  const tests = aliases.filter(Boolean).map((s) => {
    const lo = s.toLowerCase();
    return lo.length <= 2 ? new RegExp(`(^|[_\\-\\s.])${lo}([_\\-\\s.]|$)`) : lo;
  });
  root.traverse((obj) => {
    if (match || !obj.name) return;
    const n = obj.name.toLowerCase();
    if (tests.some((t) => (typeof t === 'string' ? n === t || n.includes(t) : t.test(n)))) match = obj;
  });
  return match;
}

function makeFallbackWheel(radius = 0.3135, width = 0.205) {
  const group = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 20).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1c1f24, roughness: 0.85 }));
  tire.castShadow = true; tire.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width * 1.04, 12).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.75, roughness: 0.3 }));
  group.add(tire, rim);
  return group;
}

export function createWheelRig(gltfScene, wheelStates = DEFAULT_CORNERS, { root = null, radius = 0.3135, wheelNames = {}, fallback = true } = {}) {
  const rootGroup = root || new THREE.Group();
  const extracted = extractGlbWheels(gltfScene, rootGroup);
  if (Object.keys(extracted).length) return { rootGroup, rig: extracted };
  const rig = {}, wp = new THREE.Vector3();
  rootGroup.updateMatrixWorld(true);
  for (const w of wheelStates) {
    const id = w.id, steerPivot = new THREE.Group(), spinPivot = new THREE.Group();
    steerPivot.name = `steer_${id}`; spinPivot.name = `spin_${id}`;
    steerPivot.position.set(w.x ?? w.lx ?? 0, radius, w.z ?? w.lz ?? 0); steerPivot.add(spinPivot);
    const found = findWheelNode(gltfScene, [...(wheelNames[id] ? [wheelNames[id]] : []), ...(WHEEL_NAMES[id] || [id])]);
    if (found) {
      found.getWorldPosition(wp); rootGroup.worldToLocal(wp);
      steerPivot.position.copy(wp); rootGroup.add(steerPivot);
      steerPivot.updateMatrixWorld(true); spinPivot.attach(found);
    } else if (fallback) { spinPivot.add(makeFallbackWheel(radius)); rootGroup.add(steerPivot); }
    else continue;
    rig[id] = { pivot: steerPivot, spin: spinPivot, steerPivot, spinPivot, baseY: steerPivot.position.y, found: Boolean(found) };
  }
  return { rootGroup, rig };
}

export function syncWheelRig(rig, wheelStates, { spinSign = 1, steerSign = 1 } = {}) {
  for (const w of wheelStates || []) {
    const entry = rig[w.id];
    if (!entry) continue;

    const isRear = w.id === 'rl' || w.id === 'rr';
    const pivot = entry.steerPivot || entry.pivot;
    const spin = entry.spinPivot || entry.spin;

    const wheelHeave = Number.isFinite(w.compression) ? w.compression : 0;
    pivot.position.y = entry.baseY + wheelHeave;

    const sideSign = w.isLeft ? 1 : -1;
    const halfToe = isRear
      ? (w.toe ?? sideSign * (0.25 * Math.PI / 180) * 0.5)
      : (w.toe ?? -sideSign * (0.10 * Math.PI / 180) * 0.5);

    if (!isRear) {
      const steerAngle = (w.steer || 0) * steerSign + halfToe;
      pivot.rotation.y = steerAngle;
      // Cáster nominal (~6°55') gera variação de cambagem conforme o esterço
      const casterRad = (6 + 55 / 60) * (Math.PI / 180);
      pivot.rotation.z = Math.sin(steerAngle) * Math.sin(casterRad) * 0.35;
    } else {
      pivot.rotation.y = halfToe;
      // Cambagem traseira nominal (-1°00') com leve variação pela compressão da roda
      pivot.rotation.z = sideSign * (-1.0 * (Math.PI / 180) + wheelHeave * 0.4);
    }

    spin.rotation.x = (w.spin || 0) * spinSign;
  }
}
