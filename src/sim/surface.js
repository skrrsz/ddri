// Surface grip multipliers and 400m x 400m pad bounds.

export const SURFACE_MU = {
  asphalt: 1.0,
  concrete: 0.94,
  paint: 0.55,
  gravel: 0.6,
  grass: 0.42,
  dirt: 0.75,
};

export const PAD_HALF_SIZE = 200; // 400m x 400m asphalt slab

export function getSurfaceType(x, z) {
  if (Math.abs(x) <= PAD_HALF_SIZE && Math.abs(z) <= PAD_HALF_SIZE) {
    return 'asphalt';
  }
  return 'grass';
}

export function getSurfaceMu(surfaceOrX, z) {
  if (typeof surfaceOrX === 'string') {
    const val = SURFACE_MU[surfaceOrX];
    return typeof val === 'number' ? val : SURFACE_MU.asphalt;
  }
  return SURFACE_MU[getSurfaceType(surfaceOrX, z)] ?? SURFACE_MU.asphalt;
}

export function getAllSurfaces() {
  return { ...SURFACE_MU };
}
