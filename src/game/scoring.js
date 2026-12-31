// Drift scoring: angle x speed x barrier proximity chain with transition grace timer.

import { BARRIER_PROXIMITY_DIST, getBarrierDistance } from './track.js';

const MIN_ANGLE_DEG = 10;
const MIN_SPEED_MS = 4.0;
const GRACE_TIME_S = 1.65;

export function computeProximityMultiplier(x, z) {
  const wallDist = getBarrierDistance(x, z);
  if (wallDist <= BARRIER_PROXIMITY_DIST) {
    // Smoothly ramps from 1.0x at 2.5m to 3.0x scraping the concrete barrier
    const closeness = 1 - Math.max(0, wallDist) / BARRIER_PROXIMITY_DIST;
    return 1.0 + closeness * 2.0;
  }
  return 1.0;
}

export function updateScoring(scoring, vehicle, dt) {
  const angleDeg = vehicle.speed > 1.5 ? Math.abs(vehicle.slipAngle) * (180 / Math.PI) : 0;
  scoring.angleDeg = angleDeg;

  const isSliding = angleDeg >= MIN_ANGLE_DEG && vehicle.speed >= MIN_SPEED_MS;
  const proximity = computeProximityMultiplier(vehicle.x, vehicle.z);
  scoring.proximity = proximity;

  if (isSliding) {
    scoring.drifting = true;
    scoring.idleTimer = 0;
    const angleFactor = Math.min(85, angleDeg) / 18;
    const speedFactor = Math.min(40, vehicle.speed) / 8;
    const rate = angleFactor * speedFactor * proximity * 18;
    scoring.chain += rate * dt;
    scoring.multiplier = Math.min(5.0, (1.0 + Math.floor(scoring.chain / 250) * 0.5) * Math.max(1.0, proximity * 0.85));
    return { bankedNow: 0 };
  }

  if (scoring.drifting) {
    scoring.idleTimer += dt;
    if (scoring.idleTimer >= GRACE_TIME_S) {
      const bankedNow = Math.round(scoring.chain * scoring.multiplier);
      scoring.banked += bankedNow;
      if (bankedNow > scoring.bestChain) scoring.bestChain = bankedNow;
      scoring.chain = 0;
      scoring.multiplier = 1.0;
      scoring.drifting = false;
      scoring.idleTimer = 0;
      return { bankedNow };
    }
  }
  return { bankedNow: 0 };
}

export function resetScoring(scoring) {
  scoring.angleDeg = 0;
  scoring.chain = 0;
  scoring.multiplier = 1.0;
  scoring.drifting = false;
  scoring.idleTimer = 0;
  scoring.proximity = 1.0;
}
