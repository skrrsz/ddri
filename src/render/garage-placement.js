// Fixed floor-aligned car placement for the 3D garage.

import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);

const FIXED_GARAGE_POSE = {
  x: -1.318,
  z: 2.709,
  scale: 1,
  rotY: -1.5708,
};

export function createGaragePlacement({
  vehicle,
  getGarageObj,
  getCarObj,
  onTransformChange,
}) {
  const raycaster = new THREE.Raycaster();
  const origin = new THREE.Vector3();
  const box = new THREE.Box3();

  let current = { ...FIXED_GARAGE_POSE, y: 0 };

  function applyVehiclePose(x, y, z, rotY) {
    if (!vehicle) return;
    vehicle.x = x;
    vehicle.y = y;
    vehicle.z = z;
    vehicle.yaw = rotY;
    vehicle.vx = 0;
    vehicle.vz = 0;
    vehicle.yawRate = 0;
    vehicle.speed = 0;
  }

  function placeCarOnFloor(x, z, targetScale = FIXED_GARAGE_POSE.scale, rotY = FIXED_GARAGE_POSE.rotY) {
    const garageObj = getGarageObj?.();
    const carObj = getCarObj?.();
    if (!garageObj || !carObj) return current;

    carObj.scale.setScalar(targetScale);
    carObj.rotation.y = rotY;

    // Cast downward from inside the garage ceiling height to hit the floor (not the roof).
    origin.set(x, 3.0, z);
    raycaster.set(origin, DOWN);
    const hits = raycaster.intersectObject(garageObj, true);
    const floorHit = hits.find((h) => h.point.y >= -1.0 && h.point.y <= 1.5);
    const floorY = floorHit ? floorHit.point.y : 0;

    carObj.position.set(x, floorY, z);
    carObj.updateMatrixWorld(true);

    box.setFromObject(carObj);
    const offsetToBottom = carObj.position.y - box.min.y;
    const finalY = Number.isFinite(offsetToBottom) ? floorY + offsetToBottom : floorY;
    carObj.position.y = finalY;

    current = { x, y: finalY, z, scale: targetScale, rotY };
    applyVehiclePose(x, finalY, z, rotY);
    onTransformChange?.({ ...current });
    return { ...current };
  }

  function onOpenGarage() {
    const placed = placeCarOnFloor(
      FIXED_GARAGE_POSE.x,
      FIXED_GARAGE_POSE.z,
      FIXED_GARAGE_POSE.scale,
      FIXED_GARAGE_POSE.rotY
    );
    return { ...placed, hasSavedCamera: false };
  }

  function onCloseGarage() {
    const carObj = getCarObj?.();
    if (carObj) {
      carObj.scale.setScalar(1);
    }
    if (vehicle) {
      vehicle.y = 0;
    }
  }

  return {
    onOpenGarage,
    onCloseGarage,
    getTransform: () => ({ ...current }),
    dispose() {},
  };
}
