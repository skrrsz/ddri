const DEG = Math.PI / 180;
const KGF_MM_TO_N_M = 9806.65;

export const SUSPENSION_SPEC = {
  // 1. Arquitetura e dimensões básicas
  wheelbaseM: 2.475,
  trackFrontM: 1.465,
  trackRearM: 1.460,
  frontWeightShare: 0.53, // ~53% dianteira / 47% traseira
  frontArchitecture: 'MacPherson Strut',
  rearArchitecture: 'Multi-Link',

  // 2. Geometria de alinhamento (radianos)
  frontCamberNominalRad: 0,
  frontCasterNominalRad: (6 + 55 / 60) * DEG, // +6°55'
  frontToeTotalRad: (0 + 10 / 60) * DEG,     // +0°10' total
  kpiRad: (13 + 30 / 60) * DEG,              // ~13°30'

  rearCamberNominalRad: -1.0 * DEG,          // -1°00'
  rearToeTotalRad: (0 + 25 / 60) * DEG,      // +0°25' total

  // 3. Motion Ratio e taxas de mola (N/m)
  // Referência OEM: ~2,6-3,0 kgf/mm diant. / ~2,2-2,5 kgf/mm tras.
  // Referência Street/Coilover: 6 kgf/mm diant. / 4-5 kgf/mm tras.
  // Referência Drift/Track: 8 kgf/mm diant. / 6 kgf/mm tras.
  mrFront: 0.94,
  mrRear: 0.765,
  springRateFrontNm: 8.0 * KGF_MM_TO_N_M, // Drift/Track padrão (8 kgf/mm em N/m)
  springRateRearNm: 6.0 * KGF_MM_TO_N_M,  // Drift/Track padrão (6 kgf/mm em N/m)
  travelM: 0.14,
};

export function calcWheelRateNm(springRateNm, mr) {
  return springRateNm * mr * mr;
}

export function calcNaturalFreqHz(wheelRateNm, sprungMassCornerKg) {
  if (sprungMassCornerKg <= 0 || wheelRateNm <= 0) return 0;
  return (1 / (2 * Math.PI)) * Math.sqrt(wheelRateNm / sprungMassCornerKg);
}

export function calcSpringDeflectionM(forceN, springRateNm) {
  if (springRateNm <= 0) return 0;
  return forceN / springRateNm;
}

export function calcWheelHeightDeltaFromThreadM(threadDeltaM, mr) {
  if (!mr) return 0;
  return threadDeltaM / mr;
}
