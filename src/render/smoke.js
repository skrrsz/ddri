// Instanced slip-driven tire smoke billboards (zero-GC pre-allocated pool, procedural texture).

import * as THREE from 'three';

const POOL_SIZE = 160;

function createSmokeTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(242,244,247,0.42)');
  g.addColorStop(0.55, 'rgba(225,229,235,0.20)');
  g.addColorStop(1, 'rgba(210,214,220,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSmokeSystem(scene) {
  const geo = new THREE.PlaneGeometry(1, 1);
  const mat = new THREE.MeshBasicMaterial({
    map: createSmokeTexture(),
    transparent: true,
    depthWrite: false,
    opacity: 0.42,
    color: 0xe6e8eb,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, POOL_SIZE);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  scene.add(mesh);

  const px = new Float32Array(POOL_SIZE);
  const py = new Float32Array(POOL_SIZE);
  const pz = new Float32Array(POOL_SIZE);
  const vx = new Float32Array(POOL_SIZE);
  const vy = new Float32Array(POOL_SIZE);
  const vz = new Float32Array(POOL_SIZE);
  const age = new Float32Array(POOL_SIZE);
  const life = new Float32Array(POOL_SIZE);
  const baseSize = new Float32Array(POOL_SIZE);

  let cursor = 0;
  let emitAccum = 0;
  const _pos = new THREE.Vector3();
  const _scale = new THREE.Vector3();
  const _mat4 = new THREE.Matrix4();
  const _idQuat = new THREE.Quaternion();

  function clear() {
    emitAccum = 0;
    _scale.set(0, 0, 0);
    _mat4.compose(_pos.set(0, -10, 0), _idQuat, _scale);
    for (let i = 0; i < POOL_SIZE; i++) {
      age[i] = 99;
      life[i] = 1;
      baseSize[i] = 0;
      mesh.setMatrixAt(i, _mat4);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
  clear();

  function spawn(x, y, z, intensity) {
    const i = cursor;
    cursor = (cursor + 1) % POOL_SIZE;
    px[i] = x + (Math.random() - 0.5) * 0.22;
    py[i] = y + 0.14;
    pz[i] = z + (Math.random() - 0.5) * 0.22;
    vx[i] = (Math.random() - 0.5) * 0.9;
    vy[i] = 0.55 + Math.random() * 0.65 * intensity;
    vz[i] = (Math.random() - 0.5) * 0.9;
    age[i] = 0;
    life[i] = 0.55 + Math.random() * 0.55 + intensity * 0.28;
    baseSize[i] = 0.28 + intensity * 0.22;
  }

  function update(vehicle, camera, dt) {
    const sinY = Math.sin(vehicle.yaw);
    const cosY = Math.cos(vehicle.yaw);

    const rl = vehicle.wheels[2];
    const rr = vehicle.wheels[3];
    const slipR = Math.max(rl.combinedSlip, rr.combinedSlip);
    const speedFactor = Math.min(1.4, Math.max(0.2, vehicle.speed / 14 + Math.abs(vehicle.omegaR) / 36));
    if (slipR > 0.55 && (vehicle.speed > 1.5 || Math.abs(vehicle.omegaR) > 10)) {
      const rate = Math.min(30, (slipR - 0.48) * 24 * speedFactor);
      emitAccum += rate * dt;
      while (emitAccum >= 1) {
        emitAccum -= 1;
        for (const w of [rl, rr]) {
          if (w.combinedSlip > 0.48) {
            const wx = vehicle.x + w.lx * cosY + w.lz * sinY;
            const wz = vehicle.z - w.lx * sinY + w.lz * cosY;
            spawn(wx, 0.06, wz, Math.min(1.1, w.combinedSlip));
          }
        }
      }
    }

    let anyUpdated = false;
    const q = camera.quaternion;
    const damp = Math.max(0, 1 - dt * 1.6);

    for (let i = 0; i < POOL_SIZE; i++) {
      if (age[i] >= life[i]) {
        if (baseSize[i] > 0) {
          baseSize[i] = 0;
          _scale.set(0, 0, 0);
          _mat4.compose(_pos.set(0, -10, 0), q, _scale);
          mesh.setMatrixAt(i, _mat4);
          anyUpdated = true;
        }
        continue;
      }

      anyUpdated = true;
      age[i] += dt;
      const t = age[i] / life[i];
      if (t >= 1) {
        age[i] = life[i];
        baseSize[i] = 0;
        _scale.set(0, 0, 0);
        _mat4.compose(_pos.set(0, -10, 0), q, _scale);
        mesh.setMatrixAt(i, _mat4);
        continue;
      }

      px[i] += vx[i] * dt;
      py[i] += vy[i] * dt;
      pz[i] += vz[i] * dt;
      vx[i] *= damp;
      vz[i] *= damp;
      vy[i] += 0.12 * dt;

      const s = baseSize[i] * (1 + t * 2.0) * (1 - t * t * 0.72);
      _pos.set(px[i], py[i], pz[i]);
      _scale.set(s, s, s);
      _mat4.compose(_pos, q, _scale);
      mesh.setMatrixAt(i, _mat4);
    }

    if (anyUpdated) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  return { mesh, update, clear };
}
