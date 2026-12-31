// SR20DET Redtop + FS5W71C 5MT + VLSD drift physics (+Z fwd, +Y up, +X left).
import { getSurfaceMu } from './surface.js';
import { createTireState, stepTire } from './tires.js';
import { resolveTrackCollisions } from '../game/track.js';
import { SUSPENSION_SPEC, calcWheelRateNm } from './suspension.js';

const DEG = Math.PI / 180, RAD2DEG = 180 / Math.PI, clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v)), LABELS = ['FL', 'FR', 'RL', 'RR'];

export const VEHICLE_SPEC = {
  engine: 'SR20DET (2.0L 16V Turbo, 205 PS / 151 kW)', diffType: 'VLSD',
  mass: 1170, yawInertia: 1800, cgHeight: 0.53, frontBias: 0.55,
  wheelbase: 2.475, trackF: 1.465, trackR: 1.46, groundClearance: 0.145, gravity: 9.81,
  spring: 68000, springRate: 68000, travel: 0.14,
  muF: 1.1, muR: 0.93, rearToeRad: 0.1 * DEG, wheelRadius: 0.3135,
  gears: [3.321, 1.902, 1.308, 1.0, 0.759], reverseGear: -3.382, finalDrive: 4.083, driveLoss: 0.14,
  peakTorque: 274.6, peakRpm: 4000, redline: 7000, fuelCutRpm: 7150, idleRpm: 780,
  boostBarMax: 0.5, turboLag: 0.34, fuelTankL: 60, speedLimiterKmh: 180,
  handbrakeMuScale: 0.52, handbrakeTorque: 900, brakeTorqueRear: 1350,
  wheelInertiaR: 2.8, flywheelInertia: 0.16,
};

const baseTelemetry = () => ({ mafV: 1.1, tpsV: 0.45, fuelPressureBar: 2.5, ectC: 84, o2V: 0.45, ignitionDeg: 15, fuelCut: false });

function makeWheel(label, i, trackF, trackR, lF, lR, fzF, fzR) {
  const isFront = i < 2, isLeft = i % 2 === 0, fz = isFront ? fzF : fzR;
  const tire = createTireState();
  return {
    label, id: label.toLowerCase(), isFront, isLeft, key: label.toLowerCase(),
    lx: (isLeft ? 1 : -1) * (isFront ? trackF : trackR) * 0.5, lz: isFront ? lF : -lR,
    toe: isFront ? 0 : (isLeft ? -VEHICLE_SPEC.rearToeRad : VEHICLE_SPEC.rearToeRad),
    fz, load: fz, comp: fz / VEHICLE_SPEC.spring, compression: 0, compVel: 0, steer: 0, spin: 0,
    tire, temp: tire.tempC, fx: 0, fy: 0, fyLag: 0, alpha: 0, kappa: 0, combinedSlip: 0, slipEnergy: 0,
  };
}

export function createVehicle(chassis = {}) {
  const mass = Number.isFinite(chassis.massOverride)
    ? chassis.massOverride
    : Number.isFinite(chassis.mass)
      ? chassis.mass
      : VEHICLE_SPEC.mass;
  const frontBias = Number.isFinite(chassis.frontBias) ? chassis.frontBias : VEHICLE_SPEC.frontBias;
  const wheelbase = Number.isFinite(chassis.wheelbase) ? chassis.wheelbase * 0.001 : VEHICLE_SPEC.wheelbase;
  const trackF = Number.isFinite(chassis.trackF) ? chassis.trackF * 0.001 : VEHICLE_SPEC.trackF;
  const trackR = Number.isFinite(chassis.trackR) ? chassis.trackR * 0.001 : VEHICLE_SPEC.trackR;
  const lF = wheelbase * (1 - frontBias), lR = wheelbase * frontBias;
  const fzF = mass * VEHICLE_SPEC.gravity * frontBias * 0.5, fzR = mass * VEHICLE_SPEC.gravity * (1 - frontBias) * 0.5;
  const wheels = LABELS.map((label, i) => makeWheel(label, i, trackF, trackR, lF, lR, fzF, fzR));
  return {
    spec: { ...VEHICLE_SPEC, mass, frontBias, wheelbase, trackF, trackR, lF, lR },
    x: 0, y: 0, z: 0, vx: 0, vz: 0, yaw: 0, yawRate: 0,
    axLocal: 0, azLocal: 0, ax: 0, ay: 0, rollDeg: 0, diveDeg: 0, pitch: 0, roll: 0,
    steerAngle: 0, steer: 0, steerLimitRad: 40 * DEG, gear: 1, rpm: VEHICLE_SPEC.idleRpm,
    turboSpool: 0, boostBar: 0, fuelL: VEHICLE_SPEC.fuelTankL, telemetry: baseTelemetry(),
    omegaR: 0, rearWheelOmega: 0, rearOmega: 0, wheelSpin: [0, 0, 0, 0], shiftCooldown: 0, feintTimer: 0, hbHoldTime: 0,
    speed: 0, vLong: 0, vLat: 0, slipAngle: 0, lastBarrierImpact: 0, lastTyreImpact: 0,
    wheelLoads: { fl: fzF, fr: fzF, rl: fzR, rr: fzR },
    slipDeg: { fl: 0, fr: 0, rl: 0, rr: 0, front: 0, rear: 0 },
    tires: { fl: wheels[0].tire, fr: wheels[1].tire, rl: wheels[2].tire, rr: wheels[3].tire },
    wheels,
  };
}

export function resetVehicle(v, pose = null) {
  v.x = pose ? pose.x : 0; v.y = 0; v.z = pose ? pose.z : 0; v.yaw = pose ? pose.yaw : 0;
  v.vx = 0; v.vz = 0; v.yawRate = 0; v.axLocal = 0; v.azLocal = 0; v.ax = 0; v.ay = 0;
  v.rollDeg = 0; v.diveDeg = 0; v.pitch = 0; v.roll = 0; v.steerAngle = 0; v.steer = 0;
  v.gear = 1; v.rpm = VEHICLE_SPEC.idleRpm; v.turboSpool = 0; v.boostBar = 0;
  v.fuelL = v.spec.fuelTankL;
  if (!v.telemetry) {
    v.telemetry = baseTelemetry();
  } else {
    Object.assign(v.telemetry, baseTelemetry());
  }
  v.omegaR = 0; v.rearWheelOmega = 0; v.rearOmega = 0; v.wheelSpin.fill(0); v.shiftCooldown = 0; v.feintTimer = 0; v.hbHoldTime = 0;
  v.speed = 0; v.vLong = 0; v.vLat = 0; v.slipAngle = 0; v.lastBarrierImpact = 0; v.lastTyreImpact = 0;
  const fzF = v.spec.mass * v.spec.gravity * v.spec.frontBias * 0.5, fzR = v.spec.mass * v.spec.gravity * (1 - v.spec.frontBias) * 0.5;
  v.wheelLoads = { fl: fzF, fr: fzF, rl: fzR, rr: fzR };
  v.slipDeg = { fl: 0, fr: 0, rl: 0, rr: 0, front: 0, rear: 0 };
  for (const w of v.wheels) {
    w.fz = w.isFront ? fzF : fzR; w.load = w.fz;
    w.comp = w.fz / v.spec.spring; w.compression = 0; w.compVel = 0; w.steer = 0; w.spin = 0;
    w.tire = createTireState(); w.temp = w.tire.tempC; v.tires[w.key] = w.tire;
    w.fx = 0; w.fy = 0; w.fyLag = 0; w.alpha = 0; w.kappa = 0; w.combinedSlip = 0; w.slipEnergy = 0;
  }
}

export function engineTorqueAt(rpm, boostBar = 0) {
  if (rpm <= VEHICLE_SPEC.idleRpm) return 78;
  // Tuned to hit 274.6 Nm (28.0 kgf·m) @ 4000 rpm and ~240.9 Nm (~205 PS / 151 kW) @ 6000 rpm
  const d = (rpm - VEHICLE_SPEC.peakRpm) / 3500;
  const shape = clamp(0.56 + 0.44 * Math.exp(-d * d), 0.52, 1.0);
  const boostGain = 0.74 + 0.26 * clamp(boostBar / VEHICLE_SPEC.boostBarMax, 0, 1);
  const cut = rpm >= VEHICLE_SPEC.fuelCutRpm ? 0.08 : rpm > VEHICLE_SPEC.redline ? Math.max(0.25, 1 - (rpm - VEHICLE_SPEC.redline) / 200) : 1;
  return VEHICLE_SPEC.peakTorque * shape * boostGain * cut;
}

export function getSteerLimitRad(speedKmh, rearSlipMaxDeg = 0) {
  const curveMaxDeg = 38 - 20 * clamp(speedKmh / 115, 0, 1);
  return (rearSlipMaxDeg > 12 ? 40 : curveMaxDeg) * DEG;
}

export function stepVehicle(v, input, dt) {
  const sp = v.spec;
  const cosY = Math.cos(v.yaw), sinY = Math.sin(v.yaw);
  let vLong = v.vx * sinY + v.vz * cosY, vLat = v.vx * cosY - v.vz * sinY;
  const speed = Math.hypot(vLong, vLat), speedKmh = speed * 3.6;

  // Steering curve (38 -> 18 deg at 115 km/h, 40 deg past 12 deg rear slip) + 3.1x rate limit
  const rearSlipMax = Math.max(Math.abs(v.slipDeg.rl), Math.abs(v.slipDeg.rr));
  const limitRad = getSteerLimitRad(speedKmh, rearSlipMax);
  v.steerLimitRad = limitRad;
  const steerIn = clamp(input.steerTarget ?? input.steer ?? 0, -1, 1);
  const targetSteer = steerIn * limitRad, steerRate = 3.1 * limitRad, prevSteer = v.steerAngle;
  v.steerAngle += clamp(targetSteer - v.steerAngle, -steerRate * dt, steerRate * dt);
  v.steer = v.steerAngle;
  const flip = Math.abs(prevSteer) > 0.05 && Math.sign(targetSteer) !== 0 && Math.sign(targetSteer) !== Math.sign(prevSteer);
  // Track recent feint/swerve so a 3rd->2nd downshift + handbrake pitches like Meihan C
  v.feintTimer = Math.max(0, (v.feintTimer || 0) - dt);
  if (flip) v.feintTimer = 0.65;

  const throttleIn = clamp(input.throttle || 0, 0, 1), brakeIn = clamp(input.brake || 0, 0, 1), hb = Boolean(input.handbrake);
  v.hbHoldTime = hb ? Math.min(2.0, (v.hbHoldTime || 0) + dt) : Math.max(0, (v.hbHoldTime || 0) - dt * 4);
  const overHold = clamp((v.hbHoldTime - 0.65) / 0.65, 0, 1);
  if (input.shiftDelta) {
    const ng = v.gear + input.shiftDelta;
    if (ng >= -1 && ng <= sp.gears.length && ng !== 0) { v.gear = ng; v.shiftCooldown = 0.25; }
    input.shiftDelta = 0;
  }
  if (v.shiftCooldown > 0) v.shiftCooldown -= dt;
  if (vLong < 0.8 && brakeIn > 0.2 && throttleIn < 0.05 && v.gear >= 1) v.gear = -1;
  else if (v.gear === -1 && throttleIn > 0.2 && vLong > -0.8) v.gear = 1;

  const isRev = v.gear === -1, throttle = isRev ? brakeIn : throttleIn, brake = isRev ? throttleIn : brakeIn;
  const ratio = (isRev ? sp.reverseGear : sp.gears[clamp(v.gear - 1, 0, sp.gears.length - 1)]) * sp.finalDrive;
  const estRpm = Math.abs((vLong / sp.wheelRadius) * ratio * (30 / Math.PI));
  const drifting = rearSlipMax > 14;
  if (!isRev && v.shiftCooldown <= 0 && !hb && !drifting) {
    if (estRpm > sp.redline - 250 && v.gear < sp.gears.length && throttle > 0.2) { v.gear++; v.shiftCooldown = 0.28; }
    else if (estRpm < 2000 && v.gear > 1) { v.gear--; v.shiftCooldown = 0.28; }
  }

  // Garrett T25G spool, 0.50 bar stock boost ceiling, 7150 rpm fuel cut & 180 km/h limiter
  const spoolGoal = throttle * (v.rpm > 2100 ? 1 : 0.35);
  v.turboSpool += (spoolGoal - v.turboSpool) * (1 - Math.exp(-dt / sp.turboLag));
  v.boostBar = sp.boostBarMax * v.turboSpool * clamp((v.rpm - 1800) / 2200, 0, 1);
  const fuelCut = v.rpm >= sp.fuelCutRpm;
  const speedCut = speedKmh >= sp.speedLimiterKmh ? clamp(1 - (speedKmh - sp.speedLimiterKmh) / 6, 0, 1) : 1;
  const effThrottle = fuelCut ? 0 : throttle * speedCut;
  const axleDriveTorque = engineTorqueAt(v.rpm, v.boostBar) * effThrottle * ratio * (1 - sp.driveLoss);

  // Load transfer (+-14% long / +-18% lat in N via /g, 350 N floor) + VLSD torque split
  const totalW = sp.mass * sp.gravity;
  const dLong = clamp((sp.mass * v.ax * sp.cgHeight) / sp.wheelbase, -totalW * 0.14, totalW * 0.14);
  const fzF = Math.max(0, totalW * sp.frontBias - dLong), fzR = Math.max(0, totalW * (1 - sp.frontBias) + dLong);
  const dLatF = clamp(((fzF / sp.gravity) * sp.cgHeight * v.ay) / sp.trackF, -fzF * 0.18, fzF * 0.18);
  const dLatR = clamp(((fzR / sp.gravity) * sp.cgHeight * v.ay) / sp.trackR, -fzR * 0.18, fzR * 0.18);
  const loads = [Math.max(350, fzF * 0.5 - dLatF), Math.max(350, fzF * 0.5 + dLatF), Math.max(350, fzR * 0.5 - dLatR), Math.max(350, fzR * 0.5 + dLatR)];
  v.wheelLoads = { fl: loads[0], fr: loads[1], rl: loads[2], rr: loads[3] };
  const vlsdBias = clamp(0.5 + ((loads[3] - loads[2]) / (loads[2] + loads[3] + 1)) * 0.25, 0.35, 0.65);
  const rearSplit = [1 - vlsdBias, vlsdBias];

  let fxSum = 0, fySum = 0, mzSum = 0, rearTireTorque = 0, rearIdx = 0;
  for (let i = 0; i < 4; i++) {
    const w = v.wheels[i];
    w.fz = loads[i]; w.load = w.fz;
    const mr = w.isFront ? SUSPENSION_SPEC.mrFront : SUSPENSION_SPEC.mrRear;
    const kSpring = w.isFront ? SUSPENSION_SPEC.springRateFrontNm : SUSPENSION_SPEC.springRateRearNm;
    const kWheel = calcWheelRateNm(kSpring, mr);
    const staticFz = w.isFront
      ? sp.mass * sp.gravity * sp.frontBias * 0.5
      : sp.mass * sp.gravity * (1 - sp.frontBias) * 0.5;

    // Deslocamento da roda a partir da variação de carga dividido pela taxa na roda (k_wheel)
    const deltaForce = w.fz - staticFz;
    const wheelDispM = clamp(deltaForce / Math.max(kWheel, 1), -SUSPENSION_SPEC.travelM * 0.5, SUSPENSION_SPEC.travelM * 0.5);
    const springDispM = wheelDispM * mr;

    w.mr = mr;
    w.kWheel = kWheel;
    w.springDispM = springDispM;
    w.compression = wheelDispM;
    w.comp = clamp(staticFz / kWheel + wheelDispM, 0, SUSPENSION_SPEC.travelM);
    const surfMu = getSurfaceMu(v.x + w.lx * cosY + w.lz * sinY, v.z - w.lx * sinY + w.lz * cosY);
    const vpLong = vLong - v.yawRate * w.lx, vpLat = vLat + v.yawRate * w.lz;
    const steer = (w.isFront ? v.steerAngle : 0) + w.toe;
    const cs = Math.cos(steer), sn = Math.sin(steer);
    const wLong = vpLong * cs + vpLat * sn, wLat = -vpLong * sn + vpLat * cs;

    const frontLock = brake > 0.92 && Math.abs(vLong) < 1.2 ? 0 : 1;
    let kappa = 0, muBase = w.isFront ? sp.muF : sp.muR;
    if (w.isFront) {
      kappa = brake > 0.01 ? -Math.tanh(wLong * 2) * clamp(brake * 0.9, 0, 1) : 0;
      w.omega = (vLong * Math.cos(steer) * frontLock) / sp.wheelRadius; v.wheelSpin[i] += w.omega * dt;
    } else {
      const split = rearSplit[rearIdx++] ?? 0.5;
      const tireVel = v.rearWheelOmega * sp.wheelRadius;
      const wk = clamp((tireVel - wLong) / Math.max(Math.abs(wLong), Math.abs(tireVel), 2.5), -1, 1);
      if (hb) { muBase *= sp.handbrakeMuScale - overHold * 0.16; kappa = -0.36 * Math.tanh(Math.max(0, wLong) * 1.5); w.omega = 0; }
      else {
        kappa = effThrottle > 0.1 && !isRev ? clamp(Math.max(wk, effThrottle * 0.45) * split * 2, -1, 0.72) : wk;
        w.omega = v.rearWheelOmega; v.wheelSpin[i] += v.rearWheelOmega * dt;
      }
    }
    w.steer = steer; w.spin = v.wheelSpin[i]; v.handbrake = hb;
    const res = stepTire(w.tire, {
      dt, vLong: wLong, vLat: wLat, fz: w.fz, muBase, surfaceMu: surfMu, speedKmh, isRear: !w.isFront, kappa,
      tauLat: flip ? 0.03 : (w.isFront ? 0.06 : 0.05), handbrake: !w.isFront && hb,
    });
    const alphaRad = (res.alphaDeg ?? 0) * DEG;
    w.fx = res.fx; w.fy = res.fy; w.fyLag = w.tire.latForce; w.temp = w.tire.tempC; w.alpha = alphaRad; w.kappa = kappa;
    w.combinedSlip = Math.min(1.5, Math.hypot(Math.abs(alphaRad) / 0.22, Math.abs(kappa) / 0.25));
    w.slipEnergy = Math.abs(res.fx) * Math.abs(kappa * Math.max(Math.abs(wLong), 1)) + Math.abs(res.fy) * Math.abs(wLat);
    if (!w.isFront) rearTireTorque += res.fx * sp.wheelRadius;

    let fLongB = res.fx * cs - res.fy * sn, fLatB = res.fx * sn + res.fy * cs;
    if (!w.isFront && hb) fLongB -= 340 * Math.tanh(vLong * 2);
    else if (w.isFront && brake > 0) fLongB -= brake * 2200 * Math.tanh(vLong * 2);
    fxSum += fLongB; fySum += fLatB; mzSum += w.lz * fLatB - w.lx * fLongB;
    v.slipDeg[w.key] = res.alphaDeg ?? 0;
  }
  v.slipDeg.front = 0.5 * (v.slipDeg.fl + v.slipDeg.fr);
  v.slipDeg.rear = 0.5 * (v.slipDeg.rl + v.slipDeg.rr);

  // VLSD rear diff rotational dynamics (sole rear propulsion source)
  const brakeRear = (hb ? sp.handbrakeTorque : 0) + brake * sp.brakeTorqueRear;
  const oSign = v.rearWheelOmega === 0 ? Math.sign(axleDriveTorque || 0) : Math.sign(v.rearWheelOmega);
  const effInertia = sp.wheelInertiaR + sp.flywheelInertia * ratio * ratio * 0.6;
  const omegaLim = Math.abs(((sp.fuelCutRpm + 100) / 60) * 2 * Math.PI / ratio);
  if (hb) v.rearWheelOmega += (((vLong * 0.25) / sp.wheelRadius) - v.rearWheelOmega) * Math.min(1, dt * 11);
  else v.rearWheelOmega += ((axleDriveTorque - rearTireTorque - oSign * brakeRear) / effInertia) * dt;
  v.rearWheelOmega = clamp(v.rearWheelOmega, -omegaLim, omegaLim);
  v.omegaR = v.rearWheelOmega; v.rearOmega = v.rearWheelOmega;

  const dragX = 0.42 * speed * vLong + 55 * Math.sign(vLong || 0) * Math.min(1, speed / 12);
  const scrubLat = (hb ? 0.38 : (flip ? 1.6 : 0.7)) * vLat * sp.mass * 0.22;
  const rawAx = (fxSum - dragX) / sp.mass, rawAy = (fySum - scrubLat) / sp.mass;
  v.ax = rawAx; v.ay = rawAy; v.azLocal = v.ax; v.axLocal = v.ay;
  vLong += (rawAx + v.yawRate * vLat) * dt; vLat += (rawAy - v.yawRate * vLong) * dt;
  if (Math.hypot(vLong, vLat) < 0.12 && effThrottle < 0.02 && (brake > 0.05 || hb)) { vLong *= 0.85; vLat *= 0.85; v.yawRate *= 0.82; }
  const feintPull = hb && v.feintTimer > 0 && speedKmh > 55;
  const counterSteer = Math.abs(v.yawRate) > 0.2 && Math.sign(steerIn) !== 0 && Math.sign(steerIn) !== Math.sign(v.yawRate);
  const hbDamp = hb ? (counterSteer ? 1.15 : 0.88 - overHold * 0.28) : (counterSteer ? 1.35 : 1);
  const yawDamp = (260 + 700 * clamp(speed / 20, 0, 1)) * (feintPull ? 0.78 : hbDamp);
  mzSum -= v.yawRate * yawDamp;
  v.yawRate = clamp(v.yawRate + (mzSum / sp.yawInertia) * dt, -2.35, 2.35);
  v.yaw += v.yawRate * dt;
  v.vLong = vLong; v.vLat = vLat; v.speed = Math.hypot(vLong, vLat);
  v.slipAngle = v.speed > 0.8 ? Math.atan2(vLat, Math.max(Math.abs(vLong), 3.0)) : 0;

  const nc = Math.cos(v.yaw), ns = Math.sin(v.yaw);
  v.vx = vLong * ns + vLat * nc; v.vz = vLong * nc - vLat * ns;
  v.x += v.vx * dt; v.z += v.vz * dt;

  const rpmGoal = clamp(Math.max(sp.idleRpm, Math.abs(v.rearWheelOmega * ratio * (30 / Math.PI)), effThrottle > 0.1 ? 2600 + effThrottle * 1400 : sp.idleRpm), sp.idleRpm, sp.fuelCutRpm + 100);
  v.rpm += (rpmGoal - v.rpm) * Math.min(1, dt * 13);

  // Fuel consumption (~60 L tank) & ECU sensor telemetry
  v.fuelL = Math.max(0, v.fuelL - (0.00018 + effThrottle * 0.0028 * (0.7 + v.boostBar)) * (fuelCut ? 0.1 : 1) * dt);
  const tel = v.telemetry, boostPsi = v.boostBar * 14.5038;
  tel.ectC += (84 + (v.boostBar * 14 + Math.abs(rawAx) * 1.2) - tel.ectC) * (1 - Math.exp(-dt * 0.08));
  tel.tpsV = Number((0.45 + effThrottle * 4.05).toFixed(2));
  tel.mafV = Number(clamp(1.1 + (v.rpm / sp.redline) * (1.8 + v.boostBar * 4.4) * (0.35 + 0.65 * effThrottle), 0.45, 4.95).toFixed(2));
  tel.fuelPressureBar = Number((3.0 - 0.5 * (1 - effThrottle) + v.boostBar).toFixed(2));
  tel.o2V = effThrottle > 0.7 && v.boostBar > 0.2 ? 0.88 : effThrottle < 0.05 ? 0.12 : 0.45;
  tel.ignitionDeg = Number((15 + (v.rpm > 2500 ? 12 : 0) - boostPsi * 0.4).toFixed(1));
  tel.fuelCut = fuelCut;

  const kCos = 1 - Math.exp(-dt / 0.06);
  v.rollDeg += (clamp((rawAy / sp.gravity) * 3.4, -3.2, 3.2) - v.rollDeg) * kCos;
  v.diveDeg += (clamp((-rawAx / sp.gravity) * 1.6, -1.6, 1.6) - v.diveDeg) * kCos;
  v.roll = v.rollDeg * DEG; v.pitch = v.diveDeg * DEG;

  const col = resolveTrackCollisions(v);
  v.lastBarrierImpact = col.barrierImpact; v.lastTyreImpact = col.tyreImpact;
  return col;
}
