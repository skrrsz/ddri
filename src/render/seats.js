import * as THREE from 'three';

const SEAT_NAME_PATTERNS = [/seat/i, /bucket/i, /chair/i, /interior_seat/i];
const TARGET_SEAT_NAMES = new Set(['Object_13']);

export function prepareSileightySeats(carRoot, bucketSeatRoot = null, options = {}) {
  const {
    hideOriginalSeats = true,
    keepPassengerSeat = false,
    logNodes = true,
    driverSeatOffset = new THREE.Vector3(0.35, 0.04, 0.08), // ajusta ao teu RHD/LHD
    seatScale = 1.0,
    addBackingPanel = true,
    targetSeatNames = TARGET_SEAT_NAMES,
  } = options;

  const targetNames = targetSeatNames instanceof Set ? targetSeatNames : new Set(targetSeatNames);
  const matchedSeats = [];
  const allNames = [];

  carRoot.traverse((obj) => {
    if (obj.name) allNames.push(`${obj.type}:${obj.name}`);

    const isTargetSeat = targetNames.has(obj.name);
    const nameMatch = SEAT_NAME_PATTERNS.some((rx) => rx.test(obj.name || ''));
    const matMatch = Array.isArray(obj.material)
      ? obj.material.some((m) => SEAT_NAME_PATTERNS.some((rx) => rx.test(m?.name || '')))
      : SEAT_NAME_PATTERNS.some((rx) => rx.test(obj.material?.name || ''));

    if (obj.isMesh && (isTargetSeat || nameMatch || matMatch)) {
      matchedSeats.push(obj);
    }
  });

  if (logNodes) {
    console.log('[sileighty.glb] Nós:', allNames);
    console.log('[sileighty.glb] Bancos detetados:', matchedSeats.map((m) => m.name || '(sem nome)'));
  }

  if (hideOriginalSeats) {
    for (const seat of matchedSeats) {
      // Se quiseres manter o banco do pendura, filtra aqui por nome/posição
      if (keepPassengerSeat && /pass|right|r_/i.test(seat.name || '')) continue;
      seat.visible = false;
    }
  }

  // Opcional: anexar o novo banco baquet importado em GLB
  if (bucketSeatRoot) {
    bucketSeatRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = false; // mais leve no WebView mobile
        obj.receiveShadow = false;
        const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
        for (const mat of mats) {
          mat.roughness = Math.max(mat.roughness ?? 0.9, 0.85);
          mat.metalness = 0;
        }
      }
    });

    bucketSeatRoot.name = 'custom_driver_bucket_seat';
    carRoot.add(bucketSeatRoot);

    const carScaleX = carRoot.scale.x || 1;
    const carScaleY = carRoot.scale.y || 1;
    const carScaleZ = carRoot.scale.z || 1;

    bucketSeatRoot.scale.set(
      seatScale / carScaleX,
      seatScale / carScaleY,
      seatScale / carScaleZ
    );

    bucketSeatRoot.position.set(
      driverSeatOffset.x / carScaleX,
      driverSeatOffset.y / carScaleY,
      driverSeatOffset.z / carScaleZ
    );

    if (addBackingPanel) {
      const panel = new THREE.Mesh(
        new THREE.BoxGeometry(0.56, 0.78, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.92, metalness: 0 })
      );
      panel.name = 'driver_seat_backing_panel';
      panel.castShadow = false;
      panel.receiveShadow = false;
      panel.position.set(0, 0.42, -0.18);
      bucketSeatRoot.add(panel);
    }
  }

  return { matchedSeats, allNames };
}

export function dumpCarMeshes(carRoot) {
  const rows = [];
  carRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const box = new THREE.Box3().setFromObject(obj);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const posAttr = obj.geometry?.attributes?.position;
    const indexAttr = obj.geometry?.index;
    const tris = indexAttr ? indexAttr.count / 3 : posAttr ? posAttr.count / 3 : 0;

    const mats = (Array.isArray(obj.material) ? obj.material : [obj.material])
      .map((m) => m?.name || '(unnamed)');

    rows.push({
      name: obj.name || '(unnamed)',
      tris: Math.round(tris),
      mats: mats.join(','),
      center: center.toArray().map((n) => Number(n.toFixed(2))),
      size: size.toArray().map((n) => Number(n.toFixed(2))),
    });
  });
  console.table(rows);
  return rows;
}
