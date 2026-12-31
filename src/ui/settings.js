import {
  DEFAULT_CAMERA_MODE_SETTINGS,
  getActiveCameraSettings,
  updateActiveCameraSetting,
} from '../core/state.js';

export const DEFAULT_CAMERA_SETTINGS = {
  ...DEFAULT_CAMERA_MODE_SETTINGS.chase,
};

export function initSettingsHub({ onOpenCameraMenu, initialControlMode = 'arrows', onControlModeChange } = {}) {
  const btnConfig = document.getElementById('btn-settings');
  const hubPanel = document.getElementById('settings-panel');
  const btnCloseHub = document.getElementById('btn-settings-close');
  const btnOpenCam = document.getElementById('btn-open-camera-settings');
  const tabBtns = Array.from(hubPanel?.querySelectorAll('[data-tab-target]') || []);
  const tabPanels = Array.from(hubPanel?.querySelectorAll('.tab-panel') || []);
  const modeRadios = Array.from(hubPanel?.querySelectorAll('input[name="carControlMode"]') || []);

  function setActiveTab(targetId) {
    for (const btn of tabBtns) {
      const active = btn.dataset.tabTarget === targetId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    }
    for (const panel of tabPanels) {
      panel.style.display = panel.id === targetId ? '' : 'none';
    }
  }

  for (const btn of tabBtns) {
    btn.addEventListener('click', (e) => {
      e.currentTarget.blur();
      setActiveTab(btn.dataset.tabTarget);
    });
  }

  function syncControlMode(mode) {
    for (const radio of modeRadios) {
      radio.checked = radio.value === mode;
    }
  }
  syncControlMode(initialControlMode);

  for (const radio of modeRadios) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      onControlModeChange?.(radio.value);
    });
  }

  function setHubOpen(open) {
    const next = Boolean(open);
    if (hubPanel) hubPanel.hidden = !next;
    if (btnConfig) btnConfig.setAttribute('aria-expanded', String(next));
  }

  btnConfig?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    const isHidden = hubPanel ? hubPanel.hidden : false;
    setHubOpen(isHidden);
  });

  btnCloseHub?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    setHubOpen(false);
  });

  btnOpenCam?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    setHubOpen(false);
    onOpenCameraMenu?.();
  });

  return {
    setOpen: setHubOpen,
    syncControlMode,
    isOpen: () => Boolean(hubPanel && !hubPanel.hidden),
  };
}

export function createSettingsMenu(state, { onChange, onToggle, showToggleButton = true } = {}) {
  let isOpen = false;
  let titleEl = null;

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.textContent = 'Config';
  toggleBtn.setAttribute('aria-expanded', 'false');
  Object.assign(toggleBtn.style, {
    position: 'fixed',
    top: '62px',
    right: '16px',
    zIndex: '30',
    padding: '8px 12px',
    borderRadius: '8px',
    border: '1px solid rgba(255,255,255,0.2)',
    background: 'rgba(15, 23, 42, 0.85)',
    color: '#f8fafc',
    fontSize: '13px',
    cursor: 'pointer',
  });

  const panel = document.createElement('div');
  panel.hidden = true;
  Object.assign(panel.style, {
    position: 'fixed',
    top: showToggleButton ? '104px' : 'calc(64px + env(safe-area-inset-top, 0px))',
    right: '16px',
    width: '250px',
    maxWidth: 'calc(100vw - 24px)',
    zIndex: '30',
    padding: '12px',
    borderRadius: '10px',
    border: '1px solid rgba(255,255,255,0.16)',
    background: 'rgba(15, 23, 42, 0.92)',
    color: '#f8fafc',
    fontSize: '12px',
    display: 'none',
    flexDirection: 'column',
    gap: '10px',
    touchAction: 'auto',
    userSelect: 'none',
  });

  if (!showToggleButton) {
    const header = document.createElement('div');
    Object.assign(header.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingBottom: '6px',
      borderBottom: '1px solid rgba(255,255,255,0.12)',
    });
    const title = document.createElement('strong');
    title.textContent = `Câmera · ${state.cameraMode || 'chase'}`;
    title.style.fontSize = '13px';
    titleEl = title;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Close';
    Object.assign(closeBtn.style, {
      padding: '4px 8px',
      borderRadius: '6px',
      border: '1px solid rgba(255,255,255,0.2)',
      background: 'rgba(30, 41, 59, 0.9)',
      color: '#f8fafc',
      fontSize: '11px',
      cursor: 'pointer',
    });
    closeBtn.addEventListener('click', (e) => {
      e.currentTarget.blur();
      setOpen(false);
    });
    header.append(title, closeBtn);
    panel.append(header);
  }

  const sliders = [
    { key: 'height', label: 'Altura (m)', min: 0.8, max: 4.5, step: 0.1 },
    { key: 'distance', label: 'Distância (+/- m)', min: -2.0, max: 5.0, step: 0.1 },
    { key: 'fov', label: 'FOV (°)', min: 45, max: 95, step: 1 },
    { key: 'angleXDeg', label: 'Ângulo X (°)', min: -15, max: 15, step: 0.5 },
    { key: 'angleYDeg', label: 'Ângulo Y (°)', min: -45, max: 45, step: 1 },
  ];

  const inputs = new Map();
  const initialCfg = getActiveCameraSettings(state);

  for (const cfg of sliders) {
    const row = document.createElement('label');
    row.style.display = 'flex';
    row.style.flexDirection = 'column';
    row.style.gap = '4px';

    const top = document.createElement('div');
    top.style.display = 'flex';
    top.style.justifyContent = 'space-between';

    const nameSpan = document.createElement('span');
    nameSpan.textContent = cfg.label;

    const valSpan = document.createElement('span');
    valSpan.textContent = String(initialCfg[cfg.key]);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(cfg.min);
    input.max = String(cfg.max);
    input.step = String(cfg.step);
    input.value = String(initialCfg[cfg.key]);

    input.addEventListener('input', () => {
      const num = Number(input.value);
      valSpan.textContent = String(num);
      updateActiveCameraSetting(state, cfg.key, num, () => {
        onChange?.(getActiveCameraSettings(state));
      });
    });

    top.append(nameSpan, valSpan);
    row.append(top, input);
    panel.append(row);
    inputs.set(cfg.key, { input, valSpan });
  }

  function sync() {
    const active = getActiveCameraSettings(state);
    if (titleEl) titleEl.textContent = `Câmera · ${state.cameraMode || 'chase'}`;
    for (const cfg of sliders) {
      const entry = inputs.get(cfg.key);
      if (!entry) continue;
      entry.input.value = String(active[cfg.key]);
      entry.valSpan.textContent = String(active[cfg.key]);
    }
  }

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Resetar Câmera';
  Object.assign(resetBtn.style, {
    padding: '6px 10px',
    borderRadius: '6px',
    border: '1px solid rgba(255,255,255,0.2)',
    background: 'rgba(30, 41, 59, 0.9)',
    color: '#f8fafc',
    cursor: 'pointer',
  });

  resetBtn.addEventListener('click', () => {
    const mode = state.cameraMode || 'chase';
    const defaults = DEFAULT_CAMERA_MODE_SETTINGS[mode] || DEFAULT_CAMERA_MODE_SETTINGS.chase;
    const active = getActiveCameraSettings(state);
    Object.assign(active, defaults);
    state.cameraSettings = active;
    sync();
    onChange?.(active);
  });

  panel.append(resetBtn);

  function setOpen(next) {
    isOpen = Boolean(next);
    if (isOpen) sync();
    panel.hidden = !isOpen;
    panel.style.display = isOpen ? 'flex' : 'none';
    toggleBtn.setAttribute('aria-expanded', String(isOpen));
    onToggle?.(isOpen);
  }

  toggleBtn.addEventListener('click', (e) => {
    e.currentTarget.blur();
    setOpen(!isOpen);
  });

  if (showToggleButton) {
    document.body.append(toggleBtn, panel);
  } else {
    document.body.append(panel);
  }

  return {
    setOpen,
    sync,
    toggle: () => setOpen(!isOpen),
    isOpen: () => isOpen,
  };
}
