// Track layout data, deterministic prop placement (60 cones, 14 tyre stacks),
// cone reset gates, barrier proximity, and impulse collision resolution.

export const TRACK_SIZE = 400;
export const TRACK_HALF = 200;
export const BARRIER_HEIGHT = 0.9;
export const BARRIER_THICKNESS = 1.0;
export const BARRIER_PROXIMITY_DIST = 2.5;
export const CONE_RADIUS = 0.26;
export const TYRE_STACK_RADIUS = 0.72;
export const CAR_COLLISION_RADIUS = 1.25;

// 6 cone reset gates spaced across the 400x400 pad (gate 0 is spawn)
export const CONE_GATES = [
  { id: 0, x: 0, z: 0, yaw: 0 },
  { id: 1, x: 0, z: 95, yaw: Math.PI * 0.5 },
  { id: 2, x: -95, z: 95, yaw: Math.PI },
  { id: 3, x: -95, z: -95, yaw: -Math.PI * 0.5 },
  { id: 4, x: 95, z: -95, yaw: 0 },
  { id: 5, x: 95, z: 95, yaw: Math.PI },
];

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function distToAnyGate(x, z) {
  let min = Infinity;
  for (const g of CONE_GATES) {
    const d = Math.hypot(x - g.x, z - g.z);
    if (d < min) min = d;
  }
  return min;
}

function buildTrackData() {
  const rand = createRng(202602);
  const cones = [];
  const tyreStacks = [];

  // Ring of 24 clipping cones around center skidpad (radius 32m)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    cones.push({
      id: cones.length,
      x: Math.cos(a) * 32,
      z: Math.sin(a) * 32,
      knocked: false, vx: 0, vz: 0, tilt: 0, tiltDir: 0,
    });
  }

  // Sweeping outer clipping pairs along straight lines + random markers (total 60 cones)
  const corners = [
    [-145, -145], [145, -145], [145, 145], [-145, 145],
  ];
  for (const [cx, cz] of corners) {
    for (let k = -2; k <= 2; k++) {
      cones.push({
        id: cones.length,
        x: cx + (cx > 0 ? -k * 9 : k * 9),
        z: cz + (cz > 0 ? -24 : 24) + (k * k - 2) * (cz > 0 ? -1.4 : 1.4),
        knocked: false, vx: 0, vz: 0, tilt: 0, tiltDir: 0,
      });
    }
  }
  while (cones.length < 60) {
    const x = (rand() - 0.5) * 340;
    const z = (rand() - 0.5) * 340;
    if (distToAnyGate(x, z) < 16 || Math.hypot(x, z) < 26) continue;
    if (cones.some((c) => Math.hypot(c.x - x, c.z - z) < 8)) continue;
    cones.push({ id: cones.length, x, z, knocked: false, vx: 0, vz: 0, tilt: 0, tiltDir: 0 });
  }

  // 14 tyre stacks placed as apex / outer clipping blocks
  const presetStacks = [
    [-46, 0], [46, 0], [0, -46], [0, 46],
    [-125, 0], [125, 0], [0, -135], [0, 135],
    [-70, -70], [70, -70], [70, 70], [-70, 70],
    [-162, -45], [162, 45],
  ];
  for (let i = 0; i < presetStacks.length; i++) {
    const [x, z] = presetStacks[i];
    tyreStacks.push({ id: i, x, z, radius: TYRE_STACK_RADIUS, flash: 0 });
  }

  const floodlights = [
    { x: -194, z: -194 },
    { x: 194, z: -194 },
    { x: 194, z: 194 },
    { x: -194, z: 194 },
  ];

  return { cones, tyreStacks, gates: CONE_GATES, floodlights };
}

export const trackData = buildTrackData();

export function resetTrackProps() {
  for (const c of trackData.cones) {
    c.knocked = false;
    c.vx = 0; c.vz = 0;
    c.tilt = 0;
  }
  for (const t of trackData.tyreStacks) {
    t.flash = 0;
  }
}

export function getBarrierDistance(x, z) {
  const innerLimit = TRACK_HALF - BARRIER_THICKNESS * 0.5;
  return Math.max(0, innerLimit - Math.max(Math.abs(x), Math.abs(z)));
}

export function findNearestGate(x, z) {
  let best = CONE_GATES[0];
  let bestDist = Infinity;
  for (const g of CONE_GATES) {
    const d = Math.hypot(x - g.x, z - g.z);
    if (d < bestDist) {
      bestDist = d;
      best = g;
    }
  }
  return { ...best };
}

// Impulse-based barrier & obstacle collisions. Returns { barrierImpact, tyreImpact, coneHit }
export function resolveTrackCollisions(v) {
  const limit = TRACK_HALF - BARRIER_THICKNESS * 0.5 - CAR_COLLISION_RADIUS;
  let barrierImpact = 0;
  let tyreImpact = 0;
  let coneHit = false;

  const hitWall = (axis, sign) => {
    const vn = axis === 'x' ? v.vx * sign : v.vz * sign;
    v[axis] = sign * limit;
    if (vn > 0) {
      const restitution = 0.34;
      const impulse = vn * (1 + restitution);
      if (axis === 'x') {
        v.vx -= sign * impulse;
        v.vz *= 0.86;
      } else {
        v.vz -= sign * impulse;
        v.vx *= 0.86;
      }
      // Slight yaw kick from off-center corner scrape
      const scrape = axis === 'x' ? v.vz : -v.vx;
      v.yawRate += Math.max(-2.2, Math.min(2.2, scrape * 0.045 * sign));
      barrierImpact = Math.max(barrierImpact, Math.min(1.5, vn / 10));
    }
  };

  if (v.x > limit) hitWall('x', 1);
  else if (v.x < -limit) hitWall('x', -1);
  if (v.z > limit) hitWall('z', 1);
  else if (v.z < -limit) hitWall('z', -1);

  // Tyre stacks: elastic thud obstacle
  for (const stack of trackData.tyreStacks) {
    const dx = v.x - stack.x;
    const dz = v.z - stack.z;
    const minDist = CAR_COLLISION_RADIUS + stack.radius;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDist * minDist && dSq > 1e-6) {
      const d = Math.sqrt(dSq);
      const nx = dx / d, nz = dz / d;
      const overlap = minDist - d;
      v.x += nx * overlap;
      v.z += nz * overlap;
      const vn = v.vx * nx + v.vz * nz;
      if (vn < 0) {
        const j = -vn * 1.38;
        v.vx += nx * j;
        v.vz += nz * j;
        v.vx *= 0.85;
        v.vz *= 0.85;
        v.yawRate += (nx * v.vz - nz * v.vx) * 0.03;
        tyreImpact = Math.max(tyreImpact, Math.min(1.0, Math.abs(vn) / 10));
        stack.flash = 0.2;
      }
    }
  }

  // Cones: light clipping markers that tip over without stopping the car
  for (const cone of trackData.cones) {
    if (cone.knocked) continue;
    const dx = cone.x - v.x;
    const dz = cone.z - v.z;
    const minDist = CAR_COLLISION_RADIUS + CONE_RADIUS;
    if (dx * dx + dz * dz < minDist * minDist) {
      cone.knocked = true;
      cone.tiltDir = Math.atan2(dx, dz);
      cone.tilt = 1.35;
      cone.vx = v.vx * 0.45;
      cone.vz = v.vz * 0.45;
      coneHit = true;
    }
  }

  return { barrierImpact, tyreImpact, coneHit };
}
