// GLB vehicle rig loader for s13.glb (+Z fwd, +Y up, +X left).
// Keeps chassisRoot/bodyPivot intact and delegates wheel steer/spin/lock to wheels.js.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createWheelRig, syncWheelRig } from './wheels.js';
import { prepareSileightySeats } from './seats.js';

const DEG = Math.PI / 180;

export function applyBodyPaintToRig(root, paintConfig = {}) {
  if (!root || !paintConfig?.hex) return;
  const targetColor = new THREE.Color(paintConfig.hex);
  const finish = paintConfig.finish || 'gloss';
  const isMetallic = finish === 'metallic';
  const isSatin = finish === 'satin' || finish === 'matte';
  const paintTargets = new Set(['body_paint', 'body_paint2']);

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const updated = mats.map((mat) => {
      const matName = mat?.name || '';
      if (!paintTargets.has(matName) || !mat.color) return mat;

      const cloned = mat.userData?.paintCloned ? mat : mat.clone();
      cloned.userData = { ...(cloned.userData || {}), paintCloned: true };
      cloned.color.copy(targetColor);
      cloned.roughness = isMetallic ? 0.24 : isSatin ? 0.58 : 0.28;
      cloned.metalness = isMetallic ? 0.72 : isSatin ? 0.12 : 0.25;
      cloned.needsUpdate = true;
      return cloned;
    });
    obj.material = Array.isArray(obj.material) ? updated : updated[0];
  });
}

function makeContactShadow(w, l) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d'), g = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
  g.addColorStop(0, 'rgba(0,0,0,0.68)'); g.addColorStop(0.65, 'rgba(0,0,0,0.32)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.78 });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.28, l * 1.18), mat);
  plane.rotation.x = -Math.PI / 2; plane.position.y = 0.018; return plane;
}

const GLB_DEFAULTS = {
  targetLength: 4.47, tireRadius: 0.3135, yawOffset: 0,
  spinSign: 1, steerSign: 1, fallbackWheels: true,
  wheelNames: { fl: '', fr: '', rl: '', rr: '' },
};

export function auditGlbAlignment(gltfScene, wheelStates = [], targetLength = 4.47) {
  gltfScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(gltfScene);
  const size = new THREE.Vector3();
  box.getSize(size);
  const lengthAxis = size.z >= size.x ? 'z' : 'x';
  const rawLength = size[lengthAxis];
  const suggestedScale = rawLength > 0 ? targetLength / rawLength : 1;
  const wx = (w) => w.x ?? w.lx ?? 0;
  const wz = (w) => w.z ?? w.lz ?? 0;
  const byId = Object.fromEntries((wheelStates || []).map((w) => [w.id, w]));
  const report = {
    rawSize: { x: Number(size.x.toFixed(3)), y: Number(size.y.toFixed(3)), z: Number(size.z.toFixed(3)) },
    lengthAxis,
    suggestedScaleForLength: Number(suggestedScale.toFixed(4)),
    simWheelbase: byId.fl && byId.rl ? Number(Math.hypot(wx(byId.fl) - wx(byId.rl), wz(byId.fl) - wz(byId.rl)).toFixed(3)) : null,
    simFrontTrack: byId.fl && byId.fr ? Number(Math.hypot(wx(byId.fl) - wx(byId.fr), wz(byId.fl) - wz(byId.fr)).toFixed(3)) : null,
    simRearTrack: byId.rl && byId.rr ? Number(Math.hypot(wx(byId.rl) - wx(byId.rr), wz(byId.rl) - wz(byId.rr)).toFixed(3)) : null,
  };
  console.log('GLB raw size (m):', { ...report.rawSize, suggestedScaleForLength: report.suggestedScaleForLength });
  if (report.simWheelbase !== null) console.log('Physics wheelbase (m):', report.simWheelbase, 'Target: 2.475');
  if (report.simFrontTrack !== null) console.log('Physics front track (m):', report.simFrontTrack, 'Stock ref: ~1.465');
  return report;
}

export function autoScaleCar(mesh, wheelStates = [], targetLength = 4.47) {
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  const size = new THREE.Vector3();
  box.getSize(size);
  const lengthAxis = size.z >= size.x ? 'z' : 'x';
  const currentLength = size[lengthAxis];
  if (!currentLength || !Number.isFinite(currentLength)) return 1;

  const scaleFactor = targetLength / currentLength;
  mesh.scale.multiplyScalar(scaleFactor);
  mesh.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(mesh);
  const scaledSize = new THREE.Vector3();
  scaledBox.getSize(scaledSize);

  const wx = (w) => w.x ?? w.lx ?? 0;
  const wz = (w) => w.z ?? w.lz ?? 0;
  const byId = Object.fromEntries((wheelStates || []).map((w) => [w.id, w]));
  const wheelbase = byId.fl && byId.rl
    ? Math.hypot(wx(byId.fl) - wx(byId.rl), wz(byId.fl) - wz(byId.rl))
    : null;

  console.log('Auto-scaled S13:', {
    scaleFactor: Number(scaleFactor.toFixed(4)),
    scaledSize: {
      x: Number(scaledSize.x.toFixed(3)),
      y: Number(scaledSize.y.toFixed(3)),
      z: Number(scaledSize.z.toFixed(3)),
    },
    physicsWheelbase: wheelbase !== null ? Number(wheelbase.toFixed(3)) : 'n/a',
    targetWheelbase: 2.475,
  });

  return scaleFactor;
}

function buildFallbackBody(targetLength = 4.47, tireRadius = 0.3135) {
  const group = new THREE.Group();
  group.name = 'fallbackBody';
  const len = targetLength;
  const w = 1.69;
  const baseY = tireRadius * 0.62;

  const paintMat = new THREE.MeshStandardMaterial({
    color: 0xe8e8e4,
    roughness: 0.32,
    metalness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1a2636,
    roughness: 0.14,
    metalness: 0.85,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x20242a,
    roughness: 0.78,
    metalness: 0.15,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff3cf,
    emissive: 0xffe49e,
    emissiveIntensity: 1.4,
    roughness: 0.25,
  });
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xc81e1e,
    emissive: 0x991b1b,
    emissiveIntensity: 1.3,
    roughness: 0.3,
  });

  // Lower chassis / body shell
  const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 0.46, len), paintMat);
  lower.position.set(0, baseY + 0.26, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  group.add(lower);

  // Dark side skirt / bumper trim
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.12, len + 0.02), trimMat);
  skirt.position.set(0, baseY + 0.06, 0);
  group.add(skirt);

  // Fastback cabin greenhouse
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.42, len * 0.48), glassMat);
  cabin.position.set(0, baseY + 0.68, -len * 0.06);
  cabin.castShadow = true;
  group.add(cabin);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.05, len * 0.34), paintMat);
  roof.position.set(0, baseY + 0.89, -len * 0.04);
  group.add(roof);

  // Front headlights (+Z forward) & rear taillights (-Z)
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.05), headMat);
    hl.position.set(sx * 0.56, baseY + 0.34, len * 0.5 + 0.005);
    group.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.05), tailMat);
    tl.position.set(sx * 0.54, baseY + 0.36, -len * 0.5 - 0.005);
    group.add(tl);
  }

  return group;
}

export function createGlbCarRig(scene, url = './models/sileighty.glb', opts = {}) {
  const cfg = { ...GLB_DEFAULTS, ...opts, wheelNames: { ...GLB_DEFAULTS.wheelNames, ...(opts.wheelNames || {}) } };
  const chassisRoot = new THREE.Group();
  chassisRoot.name = 'chassisRoot';
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bodyPivot';
  const wheels = {};
  chassisRoot.add(bodyPivot);
  scene.add(chassisRoot);

  let ready = false;
  let triCount = 0;
  let alignment = null;
  let seatInfo = null;
  const _pos = new THREE.Vector3();
  const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const loader = new GLTFLoader();
  loader.setCrossOrigin('anonymous');

  const finalizeRig = (model, shadowW, shadowL, precomputedTris = null) => {
    bodyPivot.add(model);
    const { rig } = createWheelRig(model, cfg.wheelStates, {
      root: chassisRoot,
      radius: cfg.tireRadius,
      wheelNames: cfg.wheelNames,
      fallback: cfg.fallbackWheels,
    });
    Object.assign(wheels, rig);

    chassisRoot.add(makeContactShadow(shadowW, shadowL));

    // Strip any stray procedural BoxGeometry placeholder attached to chassisRoot
    for (let i = chassisRoot.children.length - 1; i >= 0; i--) {
      const child = chassisRoot.children[i];
      if (child.isMesh && child.geometry?.type === 'BoxGeometry') {
        chassisRoot.remove(child);
        child.geometry?.dispose?.();
        child.material?.dispose?.();
      }
    }

    let tris = precomputedTris;
    if (tris === null) {
      tris = 0;
      chassisRoot.traverse((obj) => {
        if (obj.isMesh && obj.geometry) {
          tris += obj.geometry.index ? obj.geometry.index.count / 3 : (obj.geometry.attributes.position?.count || 0) / 3;
        }
      });
    }
    triCount = Math.round(tris);
    chassisRoot.userData.triCount = triCount;
    ready = true;
    if (typeof cfg.onReady === 'function') cfg.onReady({ root: chassisRoot, chassisRoot, bodyPivot, wheels, triCount, alignment });
    return true;
  };

  const loadPromise = (async () => {
    try {
      const gltf = await loader.loadAsync(url);
      const model = gltf.scene;
      model.rotation.y = cfg.yawOffset;
      alignment = auditGlbAlignment(model, cfg.wheelStates, cfg.targetLength);
      autoScaleCar(model, cfg.wheelStates, cfg.targetLength);

      const box = new THREE.Box3().setFromObject(model);
      const center = _pos;
      box.getCenter(center);
      model.position.set(-center.x, -box.min.y, -center.z);

      let tris = 0;
      model.traverse((obj) => {
        if (!obj.isMesh) return;
        obj.castShadow = true;
        obj.receiveShadow = true;
        const geo = obj.geometry;
        if (geo) {
          tris += geo.index
            ? geo.index.count / 3
            : (geo.attributes.position?.count || 0) / 3;
        }
      });

      seatInfo = prepareSileightySeats(model, cfg.bucketSeatRoot || null, cfg.seatOptions || {});

      const sz = new THREE.Vector3();
      box.getSize(sz);
      return finalizeRig(model, sz.x * 0.92, sz.z * 0.96, tris);
    } catch (err) {
      console.warn('S13 GLB not available, using fallback vehicle geometry:', err);
      const fallbackModel = buildFallbackBody(cfg.targetLength, cfg.tireRadius);
      if (typeof cfg.onError === 'function') cfg.onError(err);
      return finalizeRig(fallbackModel, 1.62, cfg.targetLength * 0.96);
    }
  })();

  return {
    root: chassisRoot,
    chassisRoot,
    bodyPivot,
    wheels,
    ready: loadPromise,
    isReady: () => ready,
    getTriCount: () => triCount,
    getAlignment: () => alignment,
    getSeatInfo: () => seatInfo,
    sync(st) {
      if (!ready || !st) return;

      chassisRoot.position.set(st.x, Number.isFinite(st.y) ? st.y : 0, st.z);
      chassisRoot.rotation.y = st.yaw;

      bodyPivot.rotation.z = Number.isFinite(st.roll) ? st.roll : (st.rollDeg || 0) * (Math.PI / 180);
      bodyPivot.rotation.x = Number.isFinite(st.pitch) ? st.pitch : (st.diveDeg || 0) * (Math.PI / 180);

      if (st.wheels?.length === 4) {
        const fAvg = ((st.wheels[0].compression || 0) + (st.wheels[1].compression || 0)) * 0.5;
        const rAvg = ((st.wheels[2].compression || 0) + (st.wheels[3].compression || 0)) * 0.5;
        bodyPivot.position.y = fAvg * 0.94 + rAvg * 0.765;
      }

      syncWheelRig(wheels, st.wheels, {
        spinSign: cfg.spinSign,
        steerSign: cfg.steerSign,
      });
    },
    applyParts(equippedParts = {}, partsList = []) {
      if (!ready) return;
      const byId = new Map((partsList || []).map((p) => [p.id, p]));

      const seatPart = byId.get(equippedParts.seat);
      if (seatPart?.params) {
        const bolster = seatPart.params.bolsterDepth ?? 0.05;
        prepareSileightySeats(bodyPivot, null, {
          hideOriginalSeats: true,
          logNodes: false,
          seatScale: 1 + bolster * 0.4,
        });
      }
    },
    applyBodyPaint(paintConfig) {
      if (!ready) return;
      applyBodyPaintToRig(bodyPivot, paintConfig);
    },
  };
}
