// Unified input handler: left-half touch drag steering (220px = full lock),
// bottom-right touch pedals, desktop keyboard (arrows/space/R/C/D/G), and gamepad.

const FULL_LOCK_PX = 220;

export function createInput({ onToggleGarage, onToggleDebug } = {}) {
  const keys = new Set();
  const touchPedals = { throttle: 0, brake: 0, handbrake: false };
  const touchArrows = { left: false, right: false };
  let controlMode = 'arrows'; // 'arrows' | 'tilt'
  let inGarage = false;
  let tiltSteer = 0;
  let tiltListening = false;
  let touchSteer = 0;
  let steerPointerId = null;
  let steerOriginX = 0;
  let resetPending = false;
  let camCyclePending = false;
  let shiftDelta = 0;

  const steerZone = document.getElementById('steer-zone');
  const steerKnob = document.getElementById('steer-knob');
  const arrowControls = document.getElementById('arrow-controls');
  const btnSteerLeft = document.getElementById('btn-steer-left');
  const btnSteerRight = document.getElementById('btn-steer-right');
  const btnGas = document.getElementById('btn-throttle');
  const btnBrk = document.getElementById('btn-brake');
  const btnHb = document.getElementById('btn-handbrake');
  const tiltStatusEl = document.getElementById('tilt-status');

  function bindPedal(el, onChange) {
    if (!el) return () => {};
    const activeIds = new Set();
    const set = (on) => {
      el.classList.toggle('pressed', on);
      onChange(on);
    };
    const down = (e) => {
      e.preventDefault();
      activeIds.add(e.pointerId);
      try { el.setPointerCapture(e.pointerId); } catch {}
      set(true);
    };
    const up = (e) => {
      activeIds.delete(e.pointerId);
      if (activeIds.size === 0) set(false);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('lostpointercapture', up);
    };
  }

  function bindInstantSteerButton(btn, side) {
    if (!btn) return () => {};
    const press = (e) => {
      e.preventDefault();
      btn.classList.add('pressed');
      if (side === 'left') {
        touchArrows.left = true;
        touchArrows.right = false;
        btnSteerRight?.classList.remove('pressed');
      } else {
        touchArrows.right = true;
        touchArrows.left = false;
        btnSteerLeft?.classList.remove('pressed');
      }
    };
    const release = (e) => {
      if (e.cancelable) e.preventDefault();
      btn.classList.remove('pressed');
      if (side === 'left') touchArrows.left = false;
      else touchArrows.right = false;
    };
    const opts = { passive: false };
    btn.addEventListener('pointerdown', press, opts);
    btn.addEventListener('pointerup', release, opts);
    btn.addEventListener('pointerleave', release, opts);
    btn.addEventListener('pointercancel', release, opts);
    btn.addEventListener('lostpointercapture', release, opts);
    return () => {
      btn.removeEventListener('pointerdown', press);
      btn.removeEventListener('pointerup', release);
      btn.removeEventListener('pointerleave', release);
      btn.removeEventListener('pointercancel', release);
      btn.removeEventListener('lostpointercapture', release);
    };
  }

  const cleanGas = bindPedal(btnGas, (on) => { touchPedals.throttle = on ? 1 : 0; });
  const cleanBrk = bindPedal(btnBrk, (on) => { touchPedals.brake = on ? 1 : 0; });
  const cleanHb = bindPedal(btnHb, (on) => { touchPedals.handbrake = on; });
  const cleanLeft = bindInstantSteerButton(btnSteerLeft, 'left');
  const cleanRight = bindInstantSteerButton(btnSteerRight, 'right');

  const CONTROL_STORAGE_KEY = 'car_control_mode_v1';
  const tiltFallback = {
    orientationActive: false,
    orientationAbsListening: false,
    orientationHasRealData: false,
    motionActive: false,
    motionHasRealData: false,
    deadzone: 0.6,
    maxAcc: 5.5,
  };

  function setTiltStatus(msg) {
    if (!tiltStatusEl) return;
    tiltStatusEl.textContent = msg || '';
    tiltStatusEl.hidden = !msg;
  }

  function getScreenAngle() {
    let raw = 0;
    if (typeof screen !== 'undefined' && screen.orientation && typeof screen.orientation.angle === 'number') {
      raw = screen.orientation.angle;
    } else if (typeof window !== 'undefined' && typeof window.orientation === 'number') {
      raw = window.orientation;
    }
    return ((Math.round(raw / 90) * 90) % 360 + 360) % 360;
  }

  function getTiltAngleDeg(event) {
    const angle = getScreenAngle();
    // Em paisagem, inclinar para frente/trás (beta) corresponde à direção lateral
    if (angle === 90) return typeof event.beta === 'number' ? event.beta : 0;
    if (angle === 270) return typeof event.beta === 'number' ? -event.beta : 0;
    if (angle === 180) return typeof event.gamma === 'number' ? -event.gamma : 0;
    return typeof event.gamma === 'number' ? event.gamma : 0;
  }

  function getMotionTiltValue(event) {
    const acc = event.accelerationIncludingGravity;
    if (!acc) return null;

    const angle = getScreenAngle();
    let rawAxis = null;
    if (angle === 90) rawAxis = typeof acc.y === 'number' ? acc.y : null;
    else if (angle === 270) rawAxis = typeof acc.y === 'number' ? -acc.y : null;
    else if (angle === 180) rawAxis = typeof acc.x === 'number' ? -acc.x : null;
    else rawAxis = typeof acc.x === 'number' ? acc.x : null;

    if (rawAxis === null || !Number.isFinite(rawAxis)) return null;
    if (Math.abs(rawAxis) < tiltFallback.deadzone) return 0;

    return Math.max(-1, Math.min(1, rawAxis / tiltFallback.maxAcc));
  }

  function stopMotionFallback() {
    if (tiltFallback.motionActive) {
      window.removeEventListener('devicemotion', onDeviceMotion, false);
      tiltFallback.motionActive = false;
    }
  }

  function startMotionFallback() {
    if (tiltFallback.motionActive || tiltFallback.orientationHasRealData) return;
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) return;
    window.addEventListener('devicemotion', onDeviceMotion, false);
    tiltFallback.motionActive = true;
  }

  function applyOrientationEvent(e, isAbsolute) {
    if (controlMode !== 'tilt' || inGarage) return;
    const hasBeta = typeof e.beta === 'number' && Number.isFinite(e.beta);
    const hasGamma = typeof e.gamma === 'number' && Number.isFinite(e.gamma);
    if (!hasBeta && !hasGamma) return;

    // Se deviceorientation relativo já envia dados reais, ignora deviceorientationabsolute.
    if (isAbsolute && tiltFallback.orientationActive) return;

    const rawDeg = getTiltAngleDeg(e);
    const isNonZero =
      (hasBeta && Math.abs(e.beta) > 0.01) ||
      (hasGamma && Math.abs(e.gamma) > 0.01);

    if (isNonZero) {
      if (!isAbsolute) tiltFallback.orientationActive = true;
      tiltFallback.orientationHasRealData = true;
      // Só desliga o fallback de motion quando recebermos leituras reais (não zeros fixos de bloqueio).
      stopMotionFallback();
      setTiltStatus('');
    } else if (!tiltFallback.orientationHasRealData) {
      // Mantém motion fallback disponível caso o navegador esteja enviando zeros fixos.
      return;
    }

    const deadzoneDeg = 2;
    const maxTiltDeg = 22;

    if (!Number.isFinite(rawDeg) || Math.abs(rawDeg) < deadzoneDeg) {
      tiltSteer = 0;
      return;
    }

    const normalized = Math.max(-1, Math.min(1, rawDeg / maxTiltDeg));
    // Engine steering convention: positive = left, negative = right
    tiltSteer = -normalized;
  }

  function onDeviceOrientation(e) {
    applyOrientationEvent(e, false);
  }

  function onDeviceOrientationAbsolute(e) {
    applyOrientationEvent(e, true);
  }

  function onDeviceMotion(e) {
    if (controlMode !== 'tilt' || inGarage || tiltFallback.orientationHasRealData) return;
    const acc = e.accelerationIncludingGravity;
    if (!acc) return;
    const hasRealAcc =
      (typeof acc.x === 'number' && Number.isFinite(acc.x) && Math.abs(acc.x) > 0.01) ||
      (typeof acc.y === 'number' && Number.isFinite(acc.y) && Math.abs(acc.y) > 0.01) ||
      (typeof acc.z === 'number' && Number.isFinite(acc.z) && Math.abs(acc.z) > 0.01);
    if (!hasRealAcc) return;

    const steer = getMotionTiltValue(e);
    if (steer !== null) {
      tiltFallback.motionHasRealData = true;
      setTiltStatus('');
      tiltSteer = steer;
    }
  }

  function stopTilt() {
    stopMotionFallback();
    tiltFallback.orientationActive = false;
    tiltFallback.orientationHasRealData = false;
    tiltFallback.motionHasRealData = false;
    if (tiltListening) {
      window.removeEventListener('deviceorientation', onDeviceOrientation, false);
      tiltListening = false;
    }
    if (tiltFallback.orientationAbsListening) {
      window.removeEventListener('deviceorientationabsolute', onDeviceOrientationAbsolute, false);
      tiltFallback.orientationAbsListening = false;
    }
    tiltSteer = 0;
  }

  async function requestSensorPermissionsIfNeeded() {
    const DOE = window.DeviceOrientationEvent;
    const DME = window.DeviceMotionEvent;
    const reqs = [];
    if (DOE && typeof DOE.requestPermission === 'function') reqs.push(() => DOE.requestPermission());
    if (DME && typeof DME.requestPermission === 'function') reqs.push(() => DME.requestPermission());
    if (reqs.length === 0) return 'granted';

    const results = await Promise.allSettled(reqs.map((fn) => fn()));
    return results.some((r) => r.status === 'fulfilled' && r.value === 'granted')
      ? 'granted'
      : 'denied';
  }

  async function startTilt(requestPermission = false, onFallback) {
    if (
      typeof window === 'undefined' ||
      !(
        'DeviceOrientationEvent' in window ||
        'DeviceMotionEvent' in window ||
        'ondeviceorientationabsolute' in window
      )
    ) {
      setTiltStatus('Sensor de inclinação não disponível neste dispositivo.');
      onFallback?.();
      return false;
    }

    const DOE = window.DeviceOrientationEvent;
    const DME = window.DeviceMotionEvent;
    const needsPermission =
      (DOE && typeof DOE.requestPermission === 'function') ||
      (DME && typeof DME.requestPermission === 'function');

    if (needsPermission) {
      if (!requestPermission) {
        setTiltStatus('Selecione "Inclinação" para ativar a permissão do sensor.');
        return false;
      }
      try {
        const res = await requestSensorPermissionsIfNeeded();
        if (res !== 'granted') {
          setTiltStatus('Permissão do sensor negada. Voltando para setas.');
          onFallback?.();
          return false;
        }
      } catch {
        setTiltStatus('Não foi possível ativar o sensor. Voltando para setas.');
        onFallback?.();
        return false;
      }
    }

    stopTilt();
    // Firefox Nightly/Gecko funciona de forma mais confiável na fase de bubbling (false)
    // e pode emitir apenas deviceorientationabsolute ou devicemotion.
    window.addEventListener('deviceorientation', onDeviceOrientation, false);
    tiltListening = true;
    if ('ondeviceorientationabsolute' in window) {
      window.addEventListener('deviceorientationabsolute', onDeviceOrientationAbsolute, false);
      tiltFallback.orientationAbsListening = true;
    }

    setTiltStatus('');
    startMotionFallback();
    return true;
  }

  function applyControlModeUi() {
    const showArrows = controlMode === 'arrows' && !inGarage;
    if (arrowControls) {
      arrowControls.style.display = showArrows ? 'flex' : 'none';
    }
    if (steerZone) {
      steerZone.style.display = 'none';
    }
  }

  function setGarageControlState(nextInGarage) {
    inGarage = Boolean(nextInGarage);
    if (inGarage) {
      tiltSteer = 0;
      touchArrows.left = false;
      touchArrows.right = false;
      btnSteerLeft?.classList.remove('pressed');
      btnSteerRight?.classList.remove('pressed');
    } else if (controlMode === 'tilt' && tiltListening && !tiltFallback.orientationHasRealData) {
      startMotionFallback();
    }
    applyControlModeUi();
  }

  function setControlMode(mode, { fromUser = false, preserveStatus = false, onFallback } = {}) {
    controlMode = mode === 'tilt' ? 'tilt' : 'arrows';
    try {
      window.localStorage.setItem(CONTROL_STORAGE_KEY, controlMode);
    } catch {
      // ignore storage errors
    }
    const radio = document.querySelector(`input[name="carControlMode"][value="${controlMode}"]`);
    if (radio) radio.checked = true;

    touchSteer = 0;
    steerPointerId = null;
    if (steerKnob) steerKnob.hidden = true;
    applyControlModeUi();
    if (controlMode === 'arrows') {
      stopTilt();
      if (!preserveStatus) setTiltStatus('');
    } else {
      touchArrows.left = false;
      touchArrows.right = false;
      btnSteerLeft?.classList.remove('pressed');
      btnSteerRight?.classList.remove('pressed');
      startTilt(fromUser, () => {
        setControlMode('arrows', { fromUser: false, preserveStatus: true });
        onFallback?.('arrows');
      });
    }
  }

  applyControlModeUi();

  function onSteerDown(e) {
    if (steerPointerId !== null) return;
    steerPointerId = e.pointerId;
    steerOriginX = e.clientX;
    touchSteer = 0;
    if (steerKnob) {
      steerKnob.hidden = false;
      steerKnob.style.left = `${e.clientX}px`;
      steerKnob.style.top = `${e.clientY}px`;
    }
    try { steerZone.setPointerCapture(e.pointerId); } catch {}
  }

  function onSteerMove(e) {
    if (e.pointerId !== steerPointerId) return;
    const dx = e.clientX - steerOriginX;
    // Right drag -> negative steer (right), Left drag -> positive steer (left)
    touchSteer = Math.max(-1, Math.min(1, -dx / FULL_LOCK_PX));
    if (steerKnob) {
      const clampedDx = Math.max(-FULL_LOCK_PX, Math.min(FULL_LOCK_PX, dx));
      steerKnob.style.left = `${steerOriginX + clampedDx}px`;
    }
  }

  function onSteerUp(e) {
    if (e.pointerId !== steerPointerId) return;
    steerPointerId = null;
    touchSteer = 0;
    if (steerKnob) steerKnob.hidden = true;
  }

  if (steerZone) {
    steerZone.addEventListener('pointerdown', onSteerDown);
    steerZone.addEventListener('pointermove', onSteerMove);
    steerZone.addEventListener('pointerup', onSteerUp);
    steerZone.addEventListener('pointercancel', onSteerUp);
    steerZone.addEventListener('lostpointercapture', onSteerUp);
  }

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'KeyR') resetPending = true;
    else if (e.code === 'KeyC') camCyclePending = true;
    else if (e.code === 'KeyG' && typeof onToggleGarage === 'function') onToggleGarage();
    else if (e.code === 'KeyD' && typeof onToggleDebug === 'function') onToggleDebug();
    else if (e.code === 'KeyE') shiftDelta += 1;
    else if (e.code === 'KeyQ') shiftDelta -= 1;
  }

  function onKeyUp(e) {
    keys.delete(e.code);
  }

  function clearAll() {
    keys.clear();
    touchSteer = 0;
    tiltSteer = 0;
    steerPointerId = null;
    touchPedals.throttle = 0;
    touchPedals.brake = 0;
    touchPedals.handbrake = false;
    touchArrows.left = false;
    touchArrows.right = false;
    btnSteerLeft?.classList.remove('pressed');
    btnSteerRight?.classList.remove('pressed');
    if (steerKnob) steerKnob.hidden = true;
  }

  window.addEventListener('keydown', onKeyDown, { passive: false });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clearAll);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearAll();
  });

  function readGamepad() {
    try {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const pad = Array.from(pads || []).find((p) => p && p.connected);
      if (!pad) return null;
      const dead = (x) => (Math.abs(x) < 0.08 ? 0 : x);
      const steer = -dead(pad.axes[0] || 0);
      const gas = pad.buttons[7] ? pad.buttons[7].value : 0;
      const brk = pad.buttons[6] ? pad.buttons[6].value : 0;
      const hb = Boolean((pad.buttons[0] && pad.buttons[0].pressed) || (pad.buttons[1] && pad.buttons[1].pressed));
      if (pad.buttons[3] && pad.buttons[3].pressed) resetPending = true;
      return { steer, gas, brk, hb };
    } catch {
      return null;
    }
  }

  return {
    poll(out) {
      let kbSteer = 0;
      if (keys.has('ArrowLeft')) kbSteer += 1;
      if (keys.has('ArrowRight')) kbSteer -= 1;
      const kbGas = keys.has('ArrowUp') ? 1 : 0;
      const kbBrk = keys.has('ArrowDown') ? 1 : 0;
      const kbHb = keys.has('Space');
      const gp = readGamepad();

      const arrowSteer = (touchArrows.left ? 1 : 0) - (touchArrows.right ? 1 : 0);
      const modeSteer = controlMode === 'arrows' ? arrowSteer : tiltSteer;

      if (inGarage) {
        out.steerTarget = 0;
      } else if (gp && Math.abs(gp.steer) > 0.01) {
        out.steerTarget = gp.steer;
      } else if (kbSteer !== 0) {
        out.steerTarget = kbSteer;
      } else {
        out.steerTarget = modeSteer;
      }
      out.throttle = Math.max(kbGas, touchPedals.throttle, gp ? gp.gas : 0);
      out.brake = Math.max(kbBrk, touchPedals.brake, gp ? gp.brk : 0);
      out.handbrake = Boolean(kbHb || touchPedals.handbrake || (gp && gp.hb));
      out.resetRequested = resetPending;
      out.cameraCycleRequested = camCyclePending;
      out.shiftDelta = shiftDelta;
      resetPending = false;
      camCyclePending = false;
      shiftDelta = 0;
    },
    setControlMode,
    setGarageControlState,
    getControlMode: () => controlMode,
    requestReset() { resetPending = true; },
    requestCameraCycle() { camCyclePending = true; },
    dispose() {
      stopTilt();
      cleanGas(); cleanBrk(); cleanHb(); cleanLeft(); cleanRight();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAll);
    },
  };
}
