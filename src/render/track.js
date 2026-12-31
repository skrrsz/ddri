// 400x400 evening asphalt pad, worn patches, 3m painted lane lines, 0.9m concrete barriers,
// 60 cones, 14 tyre stacks, 6 cone gates, 4 corner floodlight masts, and low seating banks.

import * as THREE from 'three';
import { TRACK_SIZE, TRACK_HALF, BARRIER_HEIGHT, BARRIER_THICKNESS, trackData } from '../game/track.js';

function createAsphaltTexture(maxAnisotropy) {
  const size = 512; // Represents 12m x 12m world tile -> 4 lines = exact 3m spacing
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#2d3138';
  ctx.fillRect(0, 0, size, size);

  let seed = 4242;
  const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  // Worn rubbered-in patches and aggregate speckle
  for (let i = 0; i < 16; i++) {
    const px = rand() * size, py = rand() * size;
    const rad = 28 + rand() * 72;
    const dark = rand() > 0.38;
    const g = ctx.createRadialGradient(px, py, 4, px, py, rad);
    g.addColorStop(0, dark ? 'rgba(18,20,24,0.34)' : 'rgba(66,72,82,0.22)');
    g.addColorStop(1, 'rgba(45,49,56,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  for (let i = 0; i < 12000; i++) {
    const x = Math.floor(rand() * size), y = Math.floor(rand() * size);
    const lum = 36 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${lum},${lum + 2},${lum + 5})`;
    ctx.fillRect(x, y, rand() > 0.72 ? 2 : 1, rand() > 0.72 ? 2 : 1);
  }

  // Old faded painted lane lines at exact 3 m spacing (4 lines per 12 m tile)
  for (let l = 0; l < 4; l++) {
    const lx = (l * size) / 4;
    ctx.fillStyle = 'rgba(218, 214, 198, 0.24)';
    for (let seg = 0; seg < size; seg += 32) {
      if (rand() > 0.14) {
        const w = 3 + rand() * 1.5;
        ctx.fillRect(lx, seg, w, 24);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(TRACK_SIZE / 12, TRACK_SIZE / 12);
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  return tex;
}

function addBarriers(group) {
  const mat = new THREE.MeshStandardMaterial({ color: 0x858b94, roughness: 0.9, metalness: 0.04, flatShading: true });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd97706, emissive: 0x78350f, emissiveIntensity: 0.2, roughness: 0.7, flatShading: true });

  const wallGeoX = new THREE.BoxGeometry(TRACK_SIZE, BARRIER_HEIGHT, BARRIER_THICKNESS);
  const wallGeoZ = new THREE.BoxGeometry(BARRIER_THICKNESS, BARRIER_HEIGHT, TRACK_SIZE);

  for (const s of [-1, 1]) {
    const wx = new THREE.Mesh(wallGeoX, mat);
    wx.position.set(0, BARRIER_HEIGHT * 0.5, s * TRACK_HALF);
    wx.receiveShadow = true; wx.castShadow = true;
    group.add(wx);

    const wz = new THREE.Mesh(wallGeoZ, mat);
    wz.position.set(s * TRACK_HALF, BARRIER_HEIGHT * 0.5, 0);
    wz.receiveShadow = true; wz.castShadow = true;
    group.add(wz);
  }

  // Hazard marker blocks along inner barrier face so proximity reads crisply at dusk
  const markGeo = new THREE.BoxGeometry(2.4, 0.22, 0.08);
  const countPerSide = 25;
  const marks = new THREE.InstancedMesh(markGeo, stripeMat, countPerSide * 4);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let i = 0; i < countPerSide; i++) {
    const p = -180 + i * 15;
    const edge = TRACK_HALF - BARRIER_THICKNESS * 0.5 - 0.04;
    for (const [x, z, ry] of [[p, -edge, 0], [p, edge, 0], [-edge, p, Math.PI / 2], [edge, p, Math.PI / 2]]) {
      dummy.position.set(x, 0.62, z);
      dummy.rotation.set(0, ry, 0);
      dummy.updateMatrix();
      marks.setMatrixAt(idx++, dummy.matrix);
    }
  }
  marks.instanceMatrix.needsUpdate = true;
  marks.computeBoundingSphere();
  group.add(marks);
}

function addSeatingBanks(group) {
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x3a404a, roughness: 0.94, metalness: 0.02, flatShading: true });
  const tierGeoH = new THREE.BoxGeometry(TRACK_SIZE + 16, 2.2, 6);
  const tierGeoV = new THREE.BoxGeometry(6, 2.2, TRACK_SIZE + 16);

  for (let tier = 0; tier < 3; tier++) {
    const offset = TRACK_HALF + 8 + tier * 5.8;
    const y = 1.1 + tier * 1.9;
    for (const s of [-1, 1]) {
      const bh = new THREE.Mesh(tierGeoH, bankMat);
      bh.position.set(0, y, s * offset);
      group.add(bh);
      const bv = new THREE.Mesh(tierGeoV, bankMat);
      bv.position.set(s * offset, y, 0);
      group.add(bv);
    }
  }
}

function addFloodlights(group) {
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.5, metalness: 0.72, flatShading: true });
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff8e7, emissive: 0xffe4b5, emissiveIntensity: 2.8, roughness: 0.2 });

  const poleGeo = new THREE.CylinderGeometry(0.28, 0.48, 22, 6);
  const headGeo = new THREE.BoxGeometry(4.6, 1.4, 0.9);

  // Mantém apenas 2 PointLights para aliviar a GPU no mobile sem apagar o clima noturno
  trackData.floodlights.forEach((fl, idx) => {
    const mast = new THREE.Group();
    mast.position.set(fl.x, 0, fl.z);

    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.y = 11;
    mast.add(pole);

    const head = new THREE.Mesh(headGeo, lampMat);
    head.position.set(0, 22.2, 0);
    head.lookAt(0, 0, 0);
    mast.add(head);

    if (idx < 2) {
      const light = new THREE.PointLight(0xffebc8, 3200, 280, 1.5);
      light.position.set(fl.x * 0.88, 22, fl.z * 0.88);
      group.add(light);
    }

    group.add(mast);
  });
}

function addGates(group) {
  const pylonGeo = new THREE.CylinderGeometry(0.14, 0.22, 1.6, 6);
  pylonGeo.translate(0, 0.8, 0);
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0x92400e, emissiveIntensity: 0.55, roughness: 0.45, flatShading: true });

  for (const g of trackData.gates) {
    const cx = Math.cos(g.yaw), sx = Math.sin(g.yaw);
    for (const side of [-4.2, 4.2]) {
      const p = new THREE.Mesh(pylonGeo, pylonMat);
      p.position.set(g.x + side * cx, 0, g.z - side * sx);
      group.add(p);
    }
  }
}

export function buildTrack(scene, maxAnisotropy) {
  const group = new THREE.Group();

  // 400 x 400 m flat-shaded asphalt slab (mu 1.0)
  const tex = createAsphaltTexture(maxAnisotropy);
  const slab = new THREE.Mesh(
    new THREE.PlaneGeometry(TRACK_SIZE, TRACK_SIZE),
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.9, metalness: 0.04, flatShading: true })
  );
  slab.rotation.x = -Math.PI / 2;
  slab.receiveShadow = true;
  group.add(slab);

  // Subtle center skidpad guide circle (32m radius)
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(31.78, 32.22, 64),
    new THREE.MeshStandardMaterial({ color: 0xd8d3c4, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.015;
  group.add(ring);

  // 60 instanced clipping cones (sem castShadow para aliviar GPU no mobile)
  const coneGeo = new THREE.ConeGeometry(0.24, 0.62, 6);
  coneGeo.translate(0, 0.31, 0);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, emissive: 0x7c2d12, emissiveIntensity: 0.25, roughness: 0.55, flatShading: true });
  const coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, trackData.cones.length);
  coneMesh.frustumCulled = false;
  coneMesh.castShadow = false;
  group.add(coneMesh);

  // 14 instanced tyre stacks (sem castShadow/receiveShadow redundantes)
  const tyreGeo = new THREE.TorusGeometry(0.46, 0.24, 6, 12);
  tyreGeo.rotateX(Math.PI / 2);
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.92, metalness: 0.04, flatShading: true });
  const tyreMesh = new THREE.InstancedMesh(tyreGeo, tyreMat, trackData.tyreStacks.length * 3);
  tyreMesh.castShadow = false;
  tyreMesh.receiveShadow = false;
  const dummy = new THREE.Object3D();
  let tIdx = 0;
  for (const s of trackData.tyreStacks) {
    for (let h = 0; h < 3; h++) {
      dummy.position.set(s.x, 0.24 + h * 0.44, s.z);
      dummy.rotation.set(0, h * 0.4, 0);
      dummy.updateMatrix();
      tyreMesh.setMatrixAt(tIdx++, dummy.matrix);
    }
  }
  tyreMesh.instanceMatrix.needsUpdate = true;
  tyreMesh.computeBoundingSphere();
  group.add(tyreMesh);

  addBarriers(group);
  addSeatingBanks(group);
  addFloodlights(group);
  addGates(group);
  scene.add(group);

  function updateCones(dt) {
    for (let i = 0; i < trackData.cones.length; i++) {
      const c = trackData.cones[i];
      if (c.knocked) {
        c.x += c.vx * dt; c.z += c.vz * dt;
        const damp = 1 - Math.min(1, dt * 3.8);
        c.vx *= damp; c.vz *= damp;
      }
      dummy.position.set(c.x, c.knocked ? 0.14 : 0, c.z);
      dummy.rotation.set(c.tilt * Math.cos(c.tiltDir), 0, -c.tilt * Math.sin(c.tiltDir));
      dummy.updateMatrix();
      coneMesh.setMatrixAt(i, dummy.matrix);
    }
    coneMesh.instanceMatrix.needsUpdate = true;
  }
  updateCones(0);

  return { group, updateCones };
}
