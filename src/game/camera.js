import * as THREE from 'three';

const CHASE_BACK_FROM_BUMPER = 3.2;
const CHASE_UP = 1.9;
const FOV_LANDSCAPE = 58;
const FOV_PORTRAIT = 72;
const getBaseFov = () => (window.innerWidth > window.innerHeight ? FOV_LANDSCAPE : FOV_PORTRAIT);
const DEG = Math.PI / 180;

function shortestAngleDiff(from, to) {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

export function createCameraRig(camera, getSettings = null) {
  const pos = new THREE.Vector3(0, CHASE_UP, -5.46);
  const vel = new THREE.Vector3();
  const target = new THREE.Vector3(0, 0.78, 1.4);

  let camYaw = 0;
  let initialized = false;

  function readCfg() {
    const s = typeof getSettings === 'function' ? getSettings() : (getSettings || {});
    return {
      height: Number.isFinite(s.height) ? s.height : CHASE_UP,
      extraDist: Number.isFinite(s.distance) ? s.distance : 0,
      fov: Number.isFinite(s.fov) ? s.fov : getBaseFov(),
      angleXRad: (Number.isFinite(s.angleXDeg) ? s.angleXDeg : 0) * DEG,
      angleYRad: (Number.isFinite(s.angleYDeg) ? s.angleYDeg : 0) * DEG,
    };
  }

  function chaseDist(vehicle, extraDist = 0) {
    return (vehicle.spec?.wheelbase ? vehicle.spec.wheelbase * 0.91 : 2.26) + CHASE_BACK_FROM_BUMPER + extraDist;
  }

  function addImpactShake(_strength = 1.0) {
    // Sem tremor de impacto
  }

  function applyFov(targetFov) {
    if (Math.abs(camera.fov - targetFov) > 0.01) {
      camera.fov = targetFov;
      camera.updateProjectionMatrix();
    }
  }

  function reset(vehicle) {
    const cfg = readCfg();
    const dist = Math.max(1.5, chaseDist(vehicle, cfg.extraDist));
    camYaw = vehicle.yaw;
    initialized = true;

    const dirX = Math.sin(camYaw + cfg.angleYRad);
    const dirZ = Math.cos(camYaw + cfg.angleYRad);
    const pitchLift = Math.tan(cfg.angleXRad) * dist;

    pos.set(
      vehicle.x - dirX * dist,
      vehicle.y + cfg.height,
      vehicle.z - dirZ * dist
    );
    vel.set(0, 0, 0);
    target.set(
      vehicle.x + dirX * 1.45,
      vehicle.y + 0.78 + pitchLift,
      vehicle.z + dirZ * 1.45
    );

    applyFov(cfg.fov);
    camera.position.copy(pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
  }

  function update(vehicle, mode, dt) {
    const safeDt = Math.max(0.0005, Math.min(dt, 0.05));
    const cfg = readCfg();

    if (!initialized) {
      reset(vehicle);
      return;
    }

    if (mode === 'cockpit') {
      const sinY = Math.sin(vehicle.yaw + cfg.angleYRad);
      const cosY = Math.cos(vehicle.yaw + cfg.angleYRad);
      const bodySin = Math.sin(vehicle.yaw);
      const bodyCos = Math.cos(vehicle.yaw);
      const ex = vehicle.x + 0.34 * bodyCos - 0.05 * bodySin;
      const ez = vehicle.z - 0.34 * bodySin - 0.05 * bodyCos;
      const ey = vehicle.y + 1.07;

      camera.position.set(ex, ey, ez);
      camera.up.set(0, 1, 0);
      camera.lookAt(ex + sinY * 12, ey - 0.08 - vehicle.pitch * 3, ez + cosY * 12);
      if (cfg.angleXRad) camera.rotation.x += cfg.angleXRad;
      applyFov(cfg.fov);
      return;
    }

    if (mode === 'locked') {
      // Modo travado: acompanha diretamente a guinada e os ajustes do menu
      const yawBlend = 1 - Math.exp(-safeDt * 18);
      camYaw += shortestAngleDiff(camYaw, vehicle.yaw) * yawBlend;

      const dirX = Math.sin(camYaw + cfg.angleYRad);
      const dirZ = Math.cos(camYaw + cfg.angleYRad);
      const dist = Math.max(1.5, chaseDist(vehicle, cfg.extraDist));
      const pitchLift = Math.tan(cfg.angleXRad) * dist;

      pos.set(
        vehicle.x - dirX * dist,
        vehicle.y + cfg.height,
        vehicle.z - dirZ * dist
      );
      target.set(
        vehicle.x + dirX * 1.45,
        vehicle.y + 0.78 + pitchLift,
        vehicle.z + dirZ * 1.45
      );

      applyFov(cfg.fov);
      camera.position.copy(pos);
      camera.up.set(0, 1, 0);
      camera.lookAt(target);
      return;
    }

    // Modo principal ('chase'): segue a direção do movimento (moveYaw),
    // deixando o carro girar livremente dentro do enquadramento no drift
    let desiredYaw = camYaw;
    if (vehicle.speed > 1.2) {
      const moveYaw = Math.atan2(vehicle.vx, vehicle.vz);
      desiredYaw = moveYaw;
    } else {
      // Quase parado: volta suavemente a alinhar com a frente do carro
      desiredYaw = vehicle.yaw;
    }

    // Quanto menor o multiplicador (ex: 3.2 a 4.5), mais "solto" o carro fica na tela
    const yawRate = vehicle.speed > 1.2 ? 3.8 : 2.5;
    const yawSmooth = 1 - Math.exp(-safeDt * yawRate);
    camYaw += shortestAngleDiff(camYaw, desiredYaw) * yawSmooth;

    const dirX = Math.sin(camYaw + cfg.angleYRad);
    const dirZ = Math.cos(camYaw + cfg.angleYRad);
    const dist = Math.max(1.5, chaseDist(vehicle, cfg.extraDist));
    const pitchLift = Math.tan(cfg.angleXRad) * dist;

    // Distância fixa sem atraso elástico na aceleração
    pos.set(
      vehicle.x - dirX * dist,
      vehicle.y + cfg.height,
      vehicle.z - dirZ * dist
    );
    target.set(
      vehicle.x + dirX * 1.45,
      vehicle.y + 0.78 + pitchLift,
      vehicle.z + dirZ * 1.45
    );

    applyFov(cfg.fov);
    camera.position.copy(pos);
    camera.up.set(0, 1, 0);
    camera.lookAt(target);
  }

  return { reset, update, addImpactShake };
}
