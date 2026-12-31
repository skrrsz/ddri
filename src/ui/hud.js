// Minimal DOM HUD updater: speed, gear, RPM bar, chassis label, and top action buttons.

export async function enterLandscapeFullscreen() {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen?.();
      screen.orientation?.unlock?.();
      return;
    }
    await document.documentElement.requestFullscreen?.();
    await screen.orientation?.lock?.('landscape');
  } catch {
    // Graceful fallback: mobile browsers/iframes may block fullscreen or orientation lock.
  }
}

export function createHud({ onReset, onCycleCamera, onToggleGarage }) {
  const elSpeed = document.getElementById('hud-speed');
  const elGear = document.getElementById('hud-gear');
  const elRpm = document.getElementById('hud-rpm');
  const elRpmBar = document.getElementById('hud-rpm-bar');
  const elChassis = document.getElementById('hud-chassis-label');
  const btnCam = document.getElementById('btn-camera');
  const btnReset = document.getElementById('btn-reset');
  const btnGarage = document.getElementById('btn-garage');
  const btnFull = document.getElementById('btn-fullscreen');

  const elSpeedometer = document.querySelector('.hud-bottom-left');
  let resetHandler = null;
  let isActive = true;

  const last = { speed: -1, gear: '', rpm: -1, chassis: '' };

  function disableDrivingHudAndReset() {
    isActive = false;

    if (btnReset) {
      btnReset.style.display = 'none';
      btnReset.disabled = true;
      if (resetHandler) {
        btnReset.removeEventListener('click', resetHandler);
      }
    }

    if (elSpeedometer) {
      elSpeedometer.style.display = 'none';
    }
    if (elSpeed) {
      elSpeed.textContent = '';
    }
  }

  function enableDrivingHudAndReset(onResetCallback = onReset) {
    isActive = true;

    if (btnReset) {
      if (resetHandler) {
        btnReset.removeEventListener('click', resetHandler);
      }
      resetHandler = (e) => {
        e.currentTarget.blur();
        onResetCallback?.();
      };
      btnReset.disabled = false;
      btnReset.style.display = '';
      btnReset.addEventListener('click', resetHandler);
    }

    if (elSpeedometer) {
      elSpeedometer.style.display = '';
    }

    last.speed = -1;
    last.gear = '';
    last.rpm = -1;
    last.chassis = '';
  }

  if (btnCam) btnCam.addEventListener('click', (e) => { e.currentTarget.blur(); onCycleCamera?.(); });
  if (btnGarage) btnGarage.addEventListener('click', (e) => { e.currentTarget.blur(); onToggleGarage?.(); });
  if (btnFull) {
    btnFull.addEventListener('click', (e) => { e.currentTarget.blur(); enterLandscapeFullscreen(); });
    document.addEventListener('fullscreenchange', () => {
      const active = Boolean(document.fullscreenElement);
      btnFull.classList.toggle('active', active);
      btnFull.setAttribute('aria-pressed', String(active));
    });
  }

  enableDrivingHudAndReset(onReset);

  function update(vehicle, _scoring, chassis) {
    if (!isActive) return;

    const speed = Math.round(vehicle.speed * 3.6);
    if (speed !== last.speed && elSpeed) {
      last.speed = speed;
      elSpeed.textContent = String(speed);
    }

    const gearLabel = vehicle.gear === -1 ? 'R' : (speed === 0 && vehicle.rpm < 1100 ? 'N' : String(vehicle.gear));
    if (gearLabel !== last.gear && elGear) {
      last.gear = gearLabel;
      elGear.textContent = gearLabel;
    }

    const rpm = Math.round(vehicle.rpm);
    if (Math.abs(rpm - last.rpm) >= 25 && elRpm) {
      last.rpm = rpm;
      elRpm.textContent = `${rpm} rpm`;
    }

    if (elRpmBar) {
      const frac = Math.max(0.06, Math.min(1, vehicle.rpm / vehicle.spec.redline));
      elRpmBar.style.transform = `scaleX(${frac.toFixed(3)})`;
      elRpmBar.classList.toggle('redline', vehicle.rpm >= 7150);
      elRpmBar.classList.toggle('high', vehicle.rpm >= 5800 && vehicle.rpm < 7150);
    }

    const cname = chassis?.name || "Silvia S13 K's";
    if (cname !== last.chassis && elChassis) {
      last.chassis = cname;
      elChassis.textContent = cname;
    }
  }

  return {
    update,
    disableDrivingHudAndReset,
    enableDrivingHudAndReset,
  };
}
