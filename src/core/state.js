// Single mutable application state object + safe localStorage save/load.

const STORAGE_KEY = 'apex_pad_state_v1';

export const DEFAULT_CHASSIS = {
  id: 's13',
  name: "Silvia S13 K's",
  bodyType: 'coupe',
  length: 4470,
  width: 1690,
  height: 1290,
  wheelbase: 2475,
  trackF: 1465,
  trackR: 1460,
  mass: 1170,
  frontBias: 0.55,
  turningRadiusM: 4.7,
  lightStyle: 'fixed',
  archStyle: 'flat',
};

export const DEFAULT_PAINT = {
  id: 'p_white',
  hex: '#E8E8E4',
  finish: 'gloss',
};

export const DEFAULT_WHEELS = {
  id: 'w_steelie',
  diameter: 15,
  width: 8,
  dish: 0.09,
  spokes: 0,
  lipDepth: 0.07,
  finish: 'satin',
  centerColor: '#3A3A3A',
  boltPattern: 4,
};

export const DEFAULT_EQUIPPED_PARTS = {
  wheels: 'w_steelie',
  seat: 's_oem_sport',
  wheel_rim: 'r_flat3',
};

export const DEFAULT_CAMERA_MODE_SETTINGS = {
  chase: { height: 1.9, distance: 0, fov: 58, angleXDeg: 0, angleYDeg: 0 },
  locked: { height: 1.9, distance: 0, fov: 58, angleXDeg: 0, angleYDeg: 0 },
  cockpit: { height: 1.07, distance: 0, fov: 65, angleXDeg: 0, angleYDeg: 0 },
};

export function getActiveCameraSettings(state) {
  const mode = state.cameraMode || 'chase';
  state.cameraSettingsByMode = state.cameraSettingsByMode || {};
  if (!state.cameraSettingsByMode[mode]) {
    state.cameraSettingsByMode[mode] = {
      ...(DEFAULT_CAMERA_MODE_SETTINGS[mode] || DEFAULT_CAMERA_MODE_SETTINGS.chase),
      ...(state.cameraSettings || {}),
    };
  }
  return state.cameraSettingsByMode[mode];
}

export function updateActiveCameraSetting(state, key, value, onSave) {
  const cfg = getActiveCameraSettings(state);
  cfg[key] = value;
  state.cameraSettings = cfg;
  onSave?.();
}

export function isPartCompatible(part, chassisId) {
  if (!part) return false;
  if (!Array.isArray(part.fit) || part.fit.length === 0) return true;
  return part.fit.includes('*') || part.fit.includes(chassisId);
}

export function syncEquippedPartState(state, slot, partId) {
  state.equippedParts = { ...DEFAULT_EQUIPPED_PARTS, ...(state.equippedParts || {}) };
  if (partId) state.equippedParts[slot] = partId;

  const part = state.data.parts.find((p) => p.id === state.equippedParts[slot]);
  if (slot === 'wheels' && part?.params) {
    state.activeWheels = { id: part.id, ...DEFAULT_WHEELS, ...part.params };
  }
}

export const state = {
  activeChassisId: 's13',
  cameraMode: 'chase', // 'chase' | 'locked' | 'cockpit'
  controlMode: 'arrows', // 'arrows' | 'tilt'
  cameraSettings: { ...DEFAULT_CAMERA_MODE_SETTINGS.chase },
  cameraSettingsByMode: {
    chase: { ...DEFAULT_CAMERA_MODE_SETTINGS.chase },
    locked: { ...DEFAULT_CAMERA_MODE_SETTINGS.locked },
    cockpit: { ...DEFAULT_CAMERA_MODE_SETTINGS.cockpit },
  },
  equippedParts: { ...DEFAULT_EQUIPPED_PARTS },
  garageOpen: false,
  bestChain: 0,
  totalPoints: 0,
  data: {
    chassisList: [DEFAULT_CHASSIS],
    parts: [],
    partsSchema: null,
  },
  activeChassis: DEFAULT_CHASSIS,
  paint: { ...DEFAULT_PAINT },
  activePaint: { ...DEFAULT_PAINT },
  activeWheels: DEFAULT_WHEELS,
  input: {
    steerTarget: 0,
    throttle: 0,
    brake: 0,
    handbrake: false,
    resetRequested: false,
    cameraCycleRequested: false,
    shiftDelta: 0,
  },
  vehicle: null,
  prevVehiclePose: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 },
  scoring: {
    angleDeg: 0,
    chain: 0,
    bestChain: 0,
    multiplier: 1.0,
    banked: 0,
    drifting: false,
    idleTimer: 0,
    proximity: 1.0,
  },
};

export function loadSavedState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (typeof parsed.activeChassisId === 'string' && parsed.activeChassisId) {
      state.activeChassisId = parsed.activeChassisId;
    }
    if (parsed.cameraMode === 'chase' || parsed.cameraMode === 'locked' || parsed.cameraMode === 'cockpit' || parsed.cameraMode === 'turntable') {
      state.cameraMode = parsed.cameraMode;
    }
    if (parsed.controlMode === 'arrows' || parsed.controlMode === 'tilt') {
      state.controlMode = parsed.controlMode;
    }
    if (Number.isFinite(parsed.bestChain)) state.bestChain = Math.max(0, parsed.bestChain);
    if (Number.isFinite(parsed.totalPoints)) state.totalPoints = Math.max(0, parsed.totalPoints);
    if (parsed.equippedParts && typeof parsed.equippedParts === 'object') {
      state.equippedParts = { ...DEFAULT_EQUIPPED_PARTS, ...parsed.equippedParts };
    }
    if (parsed.paint && typeof parsed.paint === 'object' && typeof parsed.paint.hex === 'string') {
      state.paint = { ...DEFAULT_PAINT, ...parsed.paint };
      state.activePaint = state.paint;
    }
    if (parsed.cameraSettingsByMode && typeof parsed.cameraSettingsByMode === 'object') {
      for (const mode of Object.keys(DEFAULT_CAMERA_MODE_SETTINGS)) {
        const saved = parsed.cameraSettingsByMode[mode];
        if (!saved || typeof saved !== 'object') continue;
        state.cameraSettingsByMode[mode] = { ...DEFAULT_CAMERA_MODE_SETTINGS[mode] };
        for (const k of ['height', 'distance', 'fov', 'angleXDeg', 'angleYDeg']) {
          if (Number.isFinite(saved[k])) {
            state.cameraSettingsByMode[mode][k] = saved[k];
          }
        }
      }
      state.cameraSettings = getActiveCameraSettings(state);
    } else if (parsed.cameraSettings && typeof parsed.cameraSettings === 'object') {
      for (const k of ['height', 'distance', 'fov', 'angleXDeg', 'angleYDeg']) {
        if (Number.isFinite(parsed.cameraSettings[k])) {
          state.cameraSettings[k] = parsed.cameraSettings[k];
        }
      }
    }
    state.scoring.bestChain = state.bestChain;
  } catch {
    // Ignore storage errors (private browsing / quota) and keep defaults.
  }
}

export function saveState() {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        activeChassisId: state.activeChassisId,
        cameraMode: state.cameraMode,
        controlMode: state.controlMode,
        bestChain: Math.round(state.bestChain),
        totalPoints: Math.round(state.totalPoints),
        equippedParts: state.equippedParts,
        paint: state.paint,
        cameraSettings: getActiveCameraSettings(state),
        cameraSettingsByMode: state.cameraSettingsByMode,
      })
    );
  } catch {
    // Non-fatal persistence failure.
  }
}

export function applyLoadedData(chassisRows, partsPayload) {
  const validChassis = Array.isArray(chassisRows) && chassisRows.length > 0
    ? chassisRows.filter((c) => c && typeof c.id === 'string')
    : [DEFAULT_CHASSIS];
  state.data.chassisList = validChassis.length ? validChassis : [DEFAULT_CHASSIS];

  const found = state.data.chassisList.find((c) => c.id === state.activeChassisId)
    || state.data.chassisList.find((c) => c.id === 's13')
    || state.data.chassisList[0];
  state.activeChassis = found || DEFAULT_CHASSIS;
  state.activeChassisId = state.activeChassis.id;

  if (partsPayload && Array.isArray(partsPayload.parts)) {
    state.data.parts = partsPayload.parts;
    state.data.partsSchema = partsPayload.schema || null;
  }

  for (const slot of Object.keys(DEFAULT_EQUIPPED_PARTS)) {
    const currentId = state.equippedParts[slot];
    const validPart = state.data.parts.find((p) => p.id === currentId && p.slot === slot && isPartCompatible(p, state.activeChassisId))
      || state.data.parts.find((p) => p.slot === slot && isPartCompatible(p, state.activeChassisId));
    syncEquippedPartState(state, slot, validPart ? validPart.id : currentId);
  }
}
