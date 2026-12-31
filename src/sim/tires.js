const RAD2DEG = 180 / Math.PI;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createTireState() {
  return { tempC: 55, latForce: 0, longForce: 0 };
}

function pacejka(slipRad, B, C, E, peak) {
  const x = B * slipRad;
  return peak * Math.sin(C * Math.atan(x - E * (x - Math.atan(x))));
}

function slipMult(absDeg) {
  const peak = 11;
  const plateau = 0.78;
  const span = 18;
  if (absDeg <= peak) return 1;
  if (absDeg >= peak + span) return plateau;
  const t = (absDeg - peak) / span;
  return plateau + (1 - plateau) * 0.5 * (1 + Math.cos(Math.PI * t));
}

export function stepTire(state, opts) {
  const {
    dt, vLong, vLat, fz, muBase = 1.0, surfaceMu = 1.0,
    speedKmh = 0, isRear = false, kappa = 0, tauLat = 0.12, handbrake = false,
  } = opts;

  const load = Math.max(0, fz);
  if (load < 1) {
    state.latForce *= 0.8;
    state.longForce *= 0.8;
    return { fx: 0, fy: 0, alphaDeg: 0 };
  }

  const heatDrop = 1 - 0.08 * clamp((state.tempC - 65) / 100, 0, 1.2);
  const rawMu = muBase * surfaceMu * heatDrop;
  const muEff = handbrake ? Math.max(0.15, rawMu) : Math.max(0.65, rawMu);
  const peak = muEff * load;

  const denom = Math.max(Math.abs(vLong), 3.0);
  const alphaRad = Math.atan2(vLat, denom);
  const alphaDeg = alphaRad * RAD2DEG;

  // Lateral force strictly opposes vLat so it never feeds a spin
  const fyTarget = -pacejka(alphaRad, 8.0, 1.5, 0.96, peak * slipMult(Math.abs(alphaDeg)));
  const fxTarget = pacejka(clamp(kappa, -1, 1), 11.0, 1.65, 0.96, peak);

  const tau = isRear && Math.abs(fyTarget) < Math.abs(state.latForce) ? 0.06 : tauLat;
  state.latForce += (fyTarget - state.latForce) * (1 - Math.exp(-dt / Math.max(tau, 1e-3)));
  state.longForce += (fxTarget - state.longForce) * (1 - Math.exp(-dt / 0.07));

  const fx = clamp(state.longForce, -peak, peak);
  const fy = clamp(state.latForce, -peak * 1.1, peak * 1.1);

  const heat = (Math.abs(fy * vLat) + Math.abs(fx * kappa * 6)) * 0.00004;
  const cool = (0.4 + speedKmh * 0.025) * Math.max(0, state.tempC - 25) * 0.05;
  state.tempC = clamp(state.tempC + (heat - cool) * dt, 20, 165);

  return { fx, fy, alphaDeg };
}
