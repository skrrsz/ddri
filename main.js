// Bootstraps data, state, Three.js evening scene, 400x400 track, parametric vehicle,
// cosmetic spring-damped body roll (4.5°) / brake dive (2°), input, camera shake, scoring, HUD, and 1/240s loop.

import { createLoop } from './src/core/loop.js';
import { state, DEFAULT_CHASSIS, loadSavedState, saveState, applyLoadedData, getActiveCameraSettings } from './src/core/state.js';
import { createVehicle, resetVehicle, stepVehicle } from './src/sim/vehicle.js';
import { createScene } from './src/render/scene.js';
import { createGlbCarRig } from './src/render/body.js';
import { createGarageScene } from './src/render/garage-scene.js';
import { createGaragePlacement } from './src/render/garage-placement.js';
import { dumpCarMeshes } from './src/render/seats.js';
import { createSmokeSystem } from './src/render/smoke.js';
import { createInput } from './src/game/input.js';
import { createCameraRig } from './src/game/camera.js';
import { createGarageOrbitCamera } from './src/game/garage-camera.js';
import { updateScoring, resetScoring } from './src/game/scoring.js';
import { findNearestGate, resetTrackProps, getBarrierDistance } from './src/game/track.js';
import { createHud } from './src/ui/hud.js';
import { createGarage } from './src/ui/garage.js';
import { createSettingsMenu, initSettingsHub } from './src/ui/settings.js';

const CAMERA_MODES = ['chase', 'locked', 'cockpit'];
const MAX_ROLL_RAD = 0;
const MAX_DIVE_RAD = 0;
const S13_MODEL_URL = window.__LOCAL_ASSETS__ ? './models/sileighty.glb' : (window.__S13_MODEL_URL__ || './models/sileighty.glb');

async function loadJsonSafe(url, fallback) {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return fallback;
    return await res.json();
  } catch {
    return fallback;
  }
}

async function boot() {
  loadSavedState();
  const [chassisRows, partsPayload] = await Promise.all([
    loadJsonSafe('./src/data/chassis.json', [DEFAULT_CHASSIS]),
    loadJsonSafe('./src/data/parts.json', { schema: null, parts: [] }),
  ]);
  applyLoadedData(chassisRows, partsPayload);

  const canvas = document.getElementById('game-canvas');
  const sceneCtx = createScene(canvas);
  const vehicle = createVehicle(state.activeChassis);
  state.vehicle = vehicle;
  let prevX = vehicle.x, prevZ = vehicle.z, prevYaw = vehicle.yaw;

  let glbRig = null;
  async function initCar(url = S13_MODEL_URL, opts = {}) {
    if (glbRig?.root) sceneCtx.scene.remove(glbRig.root);
    const rig = createGlbCarRig(sceneCtx.scene, url, {
      targetLength: 4.47,
      tireRadius: 0.3135,
      yawOffset: 0,
      wheelStates: vehicle.wheels,
      ...opts,
    });
    const ok = await rig.ready;
    if (!ok) {
      glbRig = null;
      return false;
    }
    glbRig = rig;
    glbRig?.applyBodyPaint?.(state.paint);
    glbRig?.applyParts?.(state.equippedParts, state.data.parts);
    return true;
  }

  const smoke = createSmokeSystem(sceneCtx.scene);
  const cameraRig = createCameraRig(sceneCtx.camera, () => getActiveCameraSettings(state));
  cameraRig.reset(vehicle);

  const settingsMenu = createSettingsMenu(state, {
    showToggleButton: false,
    onChange: () => saveState(),
  });
  initSettingsHub({
    onOpenCameraMenu: () => settingsMenu.setOpen(true),
    initialControlMode: state.controlMode,
    onControlModeChange(mode) {
      state.controlMode = mode === 'tilt' ? 'tilt' : 'arrows';
      input.setControlMode(state.controlMode, {
        fromUser: true,
        onFallback(fallbackMode) {
          state.controlMode = fallbackMode;
          saveState();
        },
      });
      saveState();
    },
  });

  const garageScene = createGarageScene(sceneCtx.scene, './models/garagem-qualidade.glb');
  let savedTrackPose = null;

  const garagePlacement = createGaragePlacement({
    vehicle,
    getGarageObj: () => garageScene.group,
    getCarObj: () => glbRig?.root || null,
    onTransformChange(t) {
      prevX = t.x;
      prevZ = t.z;
      prevYaw = t.rotY;
      if (!garageOrbit.isEnabled()) cameraRig.reset(vehicle);
    },
  });

  const garageOrbit = createGarageOrbitCamera({
    renderer: sceneCtx.renderer,
    camera: sceneCtx.camera,
    getGarageObj: () => garageScene.group,
  });

  function setTrackVisible(visible) {
    if (sceneCtx.track?.group) sceneCtx.track.group.visible = visible;
    if (sceneCtx.track?.root) sceneCtx.track.root.visible = visible;
    if (sceneCtx.track?.mesh) sceneCtx.track.mesh.visible = visible;
  }

  async function enterGarageEnvironment() {
    garage.setMenuOpen(false);
    hud?.disableDrivingHudAndReset?.();
    input?.setGarageControlState?.(true);

    const ok = await garageScene.load();
    if (!ok || !state.garageOpen) {
      if (!state.garageOpen) {
        hud?.enableDrivingHudAndReset?.(doReset);
        input?.setGarageControlState?.(false);
      }
      return;
    }
    if (!savedTrackPose) {
      savedTrackPose = { x: vehicle.x, z: vehicle.z, yaw: vehicle.yaw };
    }

    setTrackVisible(false);
    garageScene.setVisible(true);
    const opened = garagePlacement.onOpenGarage();
    prevX = vehicle.x;
    prevZ = vehicle.z;
    prevYaw = vehicle.yaw;
    document.body.dataset.garageOpen = 'true';
    garageOrbit.setEnabled(true, opened?.hasSavedCamera ? null : vehicle.yaw + Math.PI);
    cameraRig.reset(vehicle);
  }

  function exitGarageEnvironment() {
    document.body.dataset.garageOpen = 'false';
    garageOrbit.setEnabled(false);
    garagePlacement.onCloseGarage();
    garageScene.setVisible(false);
    setTrackVisible(true);

    if (savedTrackPose) {
      vehicle.x = savedTrackPose.x;
      vehicle.z = savedTrackPose.z;
      vehicle.yaw = savedTrackPose.yaw;
      savedTrackPose = null;
    }
    vehicle.y = 0;
    vehicle.vx = 0;
    vehicle.vz = 0;
    vehicle.yawRate = 0;
    vehicle.speed = 0;
    prevX = vehicle.x;
    prevZ = vehicle.z;
    prevYaw = vehicle.yaw;
    hud?.enableDrivingHudAndReset?.(doReset);
    input?.setGarageControlState?.(false);
    cameraRig.reset(vehicle);
  }

  const garage = createGarage(state, {
    async onToggle(open) {
      if (open) {
        if (state.cameraMode === 'cockpit') state.cameraMode = 'locked';
        await enterGarageEnvironment();
      } else {
        exitGarageEnvironment();
      }
      saveState();
    },
    onSelectChassis(chassisId) {
      const next = state.data.chassisList.find((c) => c.id === chassisId);
      if (!next) return;
      state.activeChassis = next;
      state.activeChassisId = next.id;
      const updated = createVehicle(next);
      updated.x = vehicle.x;
      updated.z = vehicle.z;
      updated.yaw = vehicle.yaw;
      Object.assign(vehicle, updated);
      state.vehicle = vehicle;
      glbRig?.applyBodyPaint?.(state.paint);
      glbRig?.applyParts?.(state.equippedParts, state.data.parts);
      saveState();
    },
    onEquipPart() {
      glbRig?.applyParts?.(state.equippedParts, state.data.parts);
      saveState();
    },
    onPaintChange(paintConfig) {
      glbRig?.applyBodyPaint?.(paintConfig);
      saveState();
    },
  });

  // Cosmetic spring-damped roll/dive (never fed back into physics!)
  const cosBody = { roll: 0, rollVel: 0, dive: 0, diveVel: 0 };

  function doReset() {
    if (state.garageOpen) return;
    const gate = findNearestGate(vehicle.x, vehicle.z);
    resetVehicle(vehicle, gate);
    resetTrackProps();
    resetScoring(state.scoring);
    smoke.clear();
    cosBody.roll = 0; cosBody.rollVel = 0; cosBody.dive = 0; cosBody.diveVel = 0;
    cameraRig.reset(vehicle);
  }

  function cycleCamera() {
    const idx = CAMERA_MODES.indexOf(state.cameraMode);
    state.cameraMode = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    if (state.cameraMode !== 'turntable' && state.garageOpen) {
      garage.setOpen(false);
      exitGarageEnvironment();
    }
    settingsMenu.sync();
    saveState();
  }

  const hud = createHud({
    onReset: doReset,
    onCycleCamera: cycleCamera,
    onToggleGarage: () => garage.toggle(),
  });
  const input = createInput({
    onToggleGarage: () => garage.toggle(),
  });
  let savedControlMode = state.controlMode;
  try {
    const storedMode = window.localStorage.getItem('car_control_mode_v1');
    if (storedMode === 'arrows' || storedMode === 'tilt') savedControlMode = storedMode;
  } catch {
    // ignore storage errors
  }
  state.controlMode = savedControlMode;
  input.setControlMode(savedControlMode, {
    fromUser: false,
    onFallback(fallbackMode) {
      state.controlMode = fallbackMode;
      saveState();
    },
  });

  const handleResize = () => sceneCtx.resize();
  window.addEventListener('resize', handleResize);
  window.addEventListener('orientationchange', () => setTimeout(handleResize, 150));
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

  const loop = createLoop({
    renderer: sceneCtx.renderer,
    isSoftwareGl: sceneCtx.isSoftwareGl,
    onStep(dt) {
      input.poll(state.input);
      if (state.input.resetRequested) doReset();
      if (state.input.cameraCycleRequested) cycleCamera();

      prevX = vehicle.x; prevZ = vehicle.z; prevYaw = vehicle.yaw;

      if (state.garageOpen) return;

      const col = stepVehicle(vehicle, state.input, dt);
      if (col.barrierImpact > 0.08) cameraRig.addImpactShake(Math.min(1, col.barrierImpact));
      else if (col.tyreImpact > 0.15) cameraRig.addImpactShake(Math.min(0.45, col.tyreImpact * 0.5));

      const { bankedNow } = updateScoring(state.scoring, vehicle, dt);
      if (bankedNow > 0) {
        state.totalPoints += bankedNow;
        if (state.scoring.bestChain > state.bestChain) state.bestChain = state.scoring.bestChain;
        saveState();
      }
    },
    onRender(alpha, frameDt) {
      const dt = Math.min(frameDt, 0.05);
      const ix = prevX + (vehicle.x - prevX) * alpha;
      const iz = prevZ + (vehicle.z - prevZ) * alpha;
      const iyaw = prevYaw + (vehicle.yaw - prevYaw) * alpha;

      // Cosmetic spring-damped roll (up to 4.5°) and brake dive (up to 2.0°)
      const targetRoll = Math.max(-MAX_ROLL_RAD, Math.min(MAX_ROLL_RAD, vehicle.axLocal * 0.0095));
      const targetDive = Math.max(-MAX_DIVE_RAD * 0.65, Math.min(MAX_DIVE_RAD, -vehicle.azLocal * 0.0042));
      const k = 75, c = 11;
      cosBody.rollVel += ((targetRoll - cosBody.roll) * k - cosBody.rollVel * c) * dt;
      cosBody.roll += cosBody.rollVel * dt;
      cosBody.diveVel += ((targetDive - cosBody.dive) * k - cosBody.diveVel * c) * dt;
      cosBody.dive += cosBody.diveVel * dt;

      if (glbRig?.isReady()) {
        glbRig.sync({
          x: ix,
          y: vehicle.y,
          z: iz,
          yaw: iyaw,
          roll: vehicle.roll,
          pitch: vehicle.pitch,
          rollDeg: vehicle.rollDeg,
          diveDeg: vehicle.diveDeg,
          wheels: vehicle.wheels,
        });
      }
      sceneCtx.track.updateCones(dt);
      smoke.update(vehicle, sceneCtx.camera, dt);
      const camState = {
        ...vehicle,
        x: ix,
        z: iz,
        yaw: iyaw,
      };
      if (state.garageOpen && garageOrbit.isEnabled() && glbRig?.root) {
        garageOrbit.update(glbRig.root);
      } else {
        cameraRig.update(camState, state.cameraMode, dt);
      }
      sceneCtx.followSun(ix, iz);
      sceneCtx.renderer.render(sceneCtx.scene, sceneCtx.camera);
      hud.update(vehicle, state.scoring, state.activeChassis);
    },
  });

  window.__APEX__ = {
    getState: () => ({
      chassisId: state.activeChassisId,
      mass: vehicle.spec.mass,
      yawInertia: vehicle.spec.yawInertia,
      triCount: glbRig?.getTriCount?.() || 0,
      x: Number(vehicle.x.toFixed(3)),
      z: Number(vehicle.z.toFixed(3)),
      yawDeg: Number((vehicle.yaw * 180 / Math.PI).toFixed(2)),
      yawRateRadS: Number(vehicle.yawRate.toFixed(3)),
      speedKmh: Number((vehicle.speed * 3.6).toFixed(2)),
      gear: vehicle.gear,
      rpm: Math.round(vehicle.rpm),
      slipDeg: Number((Math.abs(vehicle.slipAngle) * 180 / Math.PI).toFixed(2)),
      slipFrontDeg: Number((((vehicle.wheels[0].alpha + vehicle.wheels[1].alpha) * 0.5) * 180 / Math.PI).toFixed(2)),
      slipRearDeg: Number((((vehicle.wheels[2].alpha + vehicle.wheels[3].alpha) * 0.5) * 180 / Math.PI).toFixed(2)),
      wheelLoads: vehicle.wheels.map((w) => Math.round(w.fz)),
      omegaR: Number(vehicle.omegaR.toFixed(2)),
      steerDeg: Number((vehicle.steerAngle * 180 / Math.PI).toFixed(2)),
      bodyRollDeg: Number(vehicle.rollDeg.toFixed(2)),
      bodyDiveDeg: Number(vehicle.diveDeg.toFixed(2)),
      barrierDist: Number(getBarrierDistance(vehicle.x, vehicle.z).toFixed(2)),
      proximity: Number(state.scoring.proximity.toFixed(2)),
      chain: Math.round(state.scoring.chain),
      drifting: state.scoring.drifting,
      cameraMode: state.cameraMode,
      garageOpen: state.garageOpen,
    }),
    loadGlb: (url = S13_MODEL_URL, opts = {}) => initCar(url, opts),
    dumpCarMeshes: (target = glbRig?.root) => (target ? dumpCarMeshes(target) : []),
  };

  const loaded = await initCar();
  if (!loaded) return;
  loop.start();
}

boot();
