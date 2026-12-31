// Right-half drag orbit camera for inspecting the car inside the 3D garage.

import * as THREE from 'three';

const DEFAULT_CFG = {
  distance: 5.5,
  minDistance: 2.6,
  maxDistance: 12.0,
  heightOffset: 0.9,
  pitch: 0.35,
  minPitch: -0.45,
  maxPitch: 1.25,
  sensitivity: 0.006,
  pinchSensitivity: 0.02,
};

function isRightHalfTouch(clientX, domElement) {
  const rect = domElement.getBoundingClientRect();
  return clientX >= rect.left + rect.width * 0.5;
}

function getPinchDistance(p1, p2) {
  return Math.hypot(p2.x - p1.x, p2.y - p1.y);
}

const DOWN = new THREE.Vector3(0, -1, 0);
const FLOOR_CLEARANCE_M = 0.22;

export function createGarageOrbitCamera({ renderer, camera, getGarageObj, ...opts }) {
  const cfg = { ...DEFAULT_CFG, ...opts };
  const state = {
    enabled: false,
    yaw: 0,
    pitch: cfg.pitch,
    distance: cfg.distance,
    heightOffset: cfg.heightOffset,
    sensitivity: cfg.sensitivity,
    activePointerId: null,
    lastX: 0,
    lastY: 0,
  };

  const activePointers = new Map();
  let lastPinchDist = null;

  const targetPos = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const raycaster = new THREE.Raycaster();
  const rayOrigin = new THREE.Vector3();

  let lastFloorX = NaN;
  let lastFloorZ = NaN;
  let cachedGroundY = 0;

  function clampCameraAboveFloor(carWorldPos) {
    const garageObj = getGarageObj?.();
    if (garageObj) {
      const moved =
        Math.abs(camera.position.x - lastFloorX) > 0.02 ||
        Math.abs(camera.position.z - lastFloorZ) > 0.02;
      if (moved) {
        lastFloorX = camera.position.x;
        lastFloorZ = camera.position.z;
        rayOrigin.set(camera.position.x, 3.0, camera.position.z);
        raycaster.set(rayOrigin, DOWN);
        const hits = raycaster.intersectObject(garageObj, true);
        const floorHit = hits.find((h) => h.point.y >= -1.0 && h.point.y <= 1.5);
        cachedGroundY = floorHit ? floorHit.point.y : 0;
      }
    } else {
      cachedGroundY = 0;
    }

    const minCamY = cachedGroundY + FLOOR_CLEARANCE_M;
    if (camera.position.y < minCamY) {
      camera.position.y = minCamY;
      camera.lookAt(carWorldPos);
    }
  }

  const domElement = renderer?.domElement || null;

  function onPointerDown(e) {
    if (!state.enabled || !domElement) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const [p1, p2] = Array.from(activePointers.values());
      lastPinchDist = getPinchDistance(p1, p2);
      state.activePointerId = null;
      return;
    }

    if (activePointers.size === 1 && isRightHalfTouch(e.clientX, domElement)) {
      state.activePointerId = e.pointerId;
      state.lastX = e.clientX;
      state.lastY = e.clientY;
    }
  }

  function onPointerMove(e) {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // Two-finger pinch zoom anywhere on the canvas
    if (activePointers.size === 2) {
      const [p1, p2] = Array.from(activePointers.values());
      const dist = getPinchDistance(p1, p2);

      if (lastPinchDist !== null) {
        const deltaDist = dist - lastPinchDist;
        state.distance = THREE.MathUtils.clamp(
          state.distance - deltaDist * cfg.pinchSensitivity,
          cfg.minDistance,
          cfg.maxDistance
        );
      }
      lastPinchDist = dist;
      return;
    }

    // Single-finger free orbit on the right half
    if (activePointers.size === 1 && e.pointerId === state.activePointerId) {
      const dx = e.clientX - state.lastX;
      const dy = e.clientY - state.lastY;
      state.lastX = e.clientX;
      state.lastY = e.clientY;

      state.yaw -= dx * state.sensitivity;
      state.pitch = THREE.MathUtils.clamp(
        state.pitch + dy * state.sensitivity,
        cfg.minPitch,
        cfg.maxPitch
      );
    }
  }

  function handlePointerEnd(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
      lastPinchDist = null;
    }
    if (e.pointerId === state.activePointerId) {
      state.activePointerId = null;
    }
  }

  if (domElement) {
    domElement.addEventListener('pointerdown', onPointerDown);
    domElement.addEventListener('pointermove', onPointerMove);
    domElement.addEventListener('pointerup', handlePointerEnd);
    domElement.addEventListener('pointercancel', handlePointerEnd);
  }

  function setEnabled(enabled, initialYaw = null) {
    state.enabled = Boolean(enabled);
    if (!state.enabled) {
      state.activePointerId = null;
      activePointers.clear();
      lastPinchDist = null;
      return;
    }
    if (typeof initialYaw === 'number' && Number.isFinite(initialYaw)) {
      state.yaw = initialYaw;
      state.pitch = cfg.pitch;
      state.distance = cfg.distance;
    }
    lastFloorX = NaN;
    lastFloorZ = NaN;
  }

  function update(targetObj) {
    if (!state.enabled || !targetObj || !camera) return;

    targetObj.getWorldPosition(targetPos);
    targetPos.y += state.heightOffset;

    const horizDist = Math.cos(state.pitch) * state.distance;
    const vertDist = Math.sin(state.pitch) * state.distance;

    offset.set(
      Math.sin(state.yaw) * horizDist,
      vertDist,
      Math.cos(state.yaw) * horizDist
    );

    camera.position.copy(targetPos).add(offset);
    camera.up.set(0, 1, 0);
    camera.lookAt(targetPos);
    clampCameraAboveFloor(targetPos);
  }

  function dispose() {
    state.enabled = false;
    state.activePointerId = null;
    activePointers.clear();
    lastPinchDist = null;
    if (domElement) {
      domElement.removeEventListener('pointerdown', onPointerDown);
      domElement.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('pointerup', handlePointerEnd);
      domElement.removeEventListener('pointercancel', handlePointerEnd);
    }
  }

  return {
    setEnabled,
    isEnabled: () => state.enabled,
    getAngles: () => ({ yaw: state.yaw, pitch: state.pitch }),
    setAngles(yaw, pitch) {
      if (Number.isFinite(yaw)) state.yaw = yaw;
      if (Number.isFinite(pitch)) {
        state.pitch = THREE.MathUtils.clamp(pitch, cfg.minPitch, cfg.maxPitch);
      }
    },
    update,
    dispose,
  };
}
