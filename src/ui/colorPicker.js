function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function normalizeHex(hex, fallback = '#E8E8E4') {
  if (typeof hex !== 'string') return fallback;
  let clean = hex.trim();
  if (!clean.startsWith('#')) clean = `#${clean}`;
  if (/^#[0-9a-fA-F]{3}$/.test(clean)) {
    const [, r, g, b] = clean;
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
    return clean.toUpperCase();
  }
  return fallback;
}

function hexToRgb(hex) {
  const norm = normalizeHex(hex);
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex(r, g, b) {
  const toByte = (n) => Math.round(clamp01(n / 255) * 255).toString(16).padStart(2, '0');
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`.toUpperCase();
}

function hueToRgb(hueDeg) {
  const h = ((hueDeg % 360) + 360) % 360;
  const x = 1 - Math.abs(((h / 60) % 2) - 1);
  let r1 = 0, g1 = 0, b1 = 0;
  if (h < 60) { r1 = 1; g1 = x; }
  else if (h < 120) { r1 = x; g1 = 1; }
  else if (h < 180) { g1 = 1; b1 = x; }
  else if (h < 240) { g1 = x; b1 = 1; }
  else if (h < 300) { r1 = x; b1 = 1; }
  else { r1 = 1; b1 = x; }
  return { r: r1 * 255, g: g1 * 255, b: b1 * 255 };
}

function rgbToHsv(r, g, b) {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = 60 * (((gn - bn) / d) % 6);
    else if (max === gn) h = 60 * ((bn - rn) / d + 2);
    else h = 60 * ((rn - gn) / d + 4);
  }
  if (h < 0) h += 360;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

// Mapeia (s, v) para coordenadas baricêntricas (wPure, wWhite, wBlack) dentro do triângulo:
// P_pure = (1, 0), P_white = (0, 0), P_black = (0, 1) no espaço (s, 1 - v)
function svToBarycentric(s, v) {
  const sat = clamp01(s);
  const val = clamp01(v);
  const wPure = sat * val;
  const wWhite = (1 - sat) * val;
  const wBlack = 1 - val;
  return { wPure, wWhite, wBlack };
}

function barycentricToSv(wPure, wWhite, wBlack) {
  const sum = wPure + wWhite + wBlack || 1;
  const p = wPure / sum;
  const w = wWhite / sum;
  const k = wBlack / sum;
  const v = clamp01(1 - k);
  const s = v > 1e-5 ? clamp01(p / v) : 0;
  return { s, v };
}

export function createColorTrianglePicker(container, { initialHex = '#E8E8E4', onChange } = {}) {
  const size = 210;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.46;
  const innerR = size * 0.36;
  const triR = innerR - 4;

  // Vértices do triângulo equilátero inscrito no anel de matiz
  const vPure = { x: cx + triR * Math.cos(-Math.PI / 2), y: cy + triR * Math.sin(-Math.PI / 2) };
  const vWhite = { x: cx + triR * Math.cos(-Math.PI / 2 + (Math.PI * 2) / 3), y: cy + triR * Math.sin(-Math.PI / 2 + (Math.PI * 2) / 3) };
  const vBlack = { x: cx + triR * Math.cos(-Math.PI / 2 + (Math.PI * 4) / 3), y: cy + triR * Math.sin(-Math.PI / 2 + (Math.PI * 4) / 3) };

  let currentHex = normalizeHex(initialHex);
  const initRgb = hexToRgb(currentHex);
  let hsv = rgbToHsv(initRgb.r, initRgb.g, initRgb.b);
  let dragMode = null; // 'ring' | 'tri' | null

  container.textContent = '';

  const wrap = document.createElement('div');
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.gap = '8px';
  wrap.style.alignItems = 'center';

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  canvas.style.width = `${size}px`;
  canvas.style.height = `${size}px`;
  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'crosshair';
  const ctx = canvas.getContext('2d');

  const hexRow = document.createElement('div');
  hexRow.style.display = 'flex';
  hexRow.style.alignItems = 'center';
  hexRow.style.gap = '8px';
  hexRow.style.width = '100%';

  const swatch = document.createElement('span');
  swatch.style.width = '28px';
  swatch.style.height = '28px';
  swatch.style.borderRadius = '6px';
  swatch.style.border = '1px solid rgba(255,255,255,0.25)';
  swatch.style.flexShrink = '0';

  const hexInput = document.createElement('input');
  hexInput.type = 'text';
  hexInput.maxLength = 7;
  hexInput.value = currentHex;
  hexInput.setAttribute('aria-label', 'Código HEX da cor');
  hexInput.style.flex = '1';
  hexInput.style.padding = '6px 8px';
  hexInput.style.borderRadius = '6px';
  hexInput.style.border = '1px solid rgba(255,255,255,0.2)';
  hexInput.style.background = 'rgba(0,0,0,0.35)';
  hexInput.style.color = '#fff';
  hexInput.style.fontFamily = 'monospace';

  hexRow.append(swatch, hexInput);
  wrap.append(canvas, hexRow);
  container.appendChild(wrap);

  function getMarkerPos() {
    const { wPure, wWhite, wBlack } = svToBarycentric(hsv.s, hsv.v);
    return {
      x: vPure.x * wPure + vWhite.x * wWhite + vBlack.x * wBlack,
      y: vPure.y * wPure + vWhite.y * wWhite + vBlack.y * wBlack,
    };
  }

  function draw() {
    ctx.clearRect(0, 0, size, size);

    // 1. Anel de matiz (0..360°)
    for (let deg = 0; deg < 360; deg += 1) {
      const a0 = ((deg - 0.8) * Math.PI) / 180;
      const a1 = ((deg + 0.8) * Math.PI) / 180;
      const c = hueToRgb(deg);
      ctx.beginPath();
      ctx.arc(cx, cy, (outerR + innerR) * 0.5, a0, a1);
      ctx.strokeStyle = rgbToHex(c.r, c.g, c.b);
      ctx.lineWidth = outerR - innerR;
      ctx.stroke();
    }

    // Marcador no anel de matiz
    const hueAngle = (hsv.h * Math.PI) / 180;
    const ringMidR = (outerR + innerR) * 0.5;
    const hx = cx + Math.cos(hueAngle) * ringMidR;
    const hy = cy + Math.sin(hueAngle) * ringMidR;
    ctx.beginPath();
    ctx.arc(hx, hy, 5, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    // 2. Triângulo de cor preenchido por varredura horizontal
    const pureRgb = hueToRgb(hsv.h);
    const pureHex = rgbToHex(pureRgb.r, pureRgb.g, pureRgb.b);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(vPure.x, vPure.y);
    ctx.lineTo(vWhite.x, vWhite.y);
    ctx.lineTo(vBlack.x, vBlack.y);
    ctx.closePath();
    ctx.clip();

    // Base em degradê da cor pura para branco e preto via composição em faixas
    ctx.fillStyle = pureHex;
    ctx.fillRect(0, 0, size, size);

    const whiteGrad = ctx.createLinearGradient(vPure.x, vPure.y, vWhite.x, vWhite.y);
    whiteGrad.addColorStop(0, 'rgba(255,255,255,0)');
    whiteGrad.addColorStop(1, 'rgba(255,255,255,1)');
    ctx.fillStyle = whiteGrad;
    ctx.fillRect(0, 0, size, size);

    const blackGrad = ctx.createLinearGradient(
      (vPure.x + vWhite.x) * 0.5,
      (vPure.y + vWhite.y) * 0.5,
      vBlack.x,
      vBlack.y
    );
    blackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    blackGrad.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.fillStyle = blackGrad;
    ctx.fillRect(0, 0, size, size);

    ctx.restore();

    // Borda sutil e marcador interno no triângulo
    ctx.beginPath();
    ctx.moveTo(vPure.x, vPure.y);
    ctx.lineTo(vWhite.x, vWhite.y);
    ctx.lineTo(vBlack.x, vBlack.y);
    ctx.closePath();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.stroke();

    const pt = getMarkerPos();
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 5, 0, Math.PI * 2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = hsv.v > 0.55 && hsv.s < 0.45 ? '#111111' : '#FFFFFF';
    ctx.stroke();

    swatch.style.background = currentHex;
    if (document.activeElement !== hexInput) {
      hexInput.value = currentHex;
    }
  }

  function updateFromHsv(emit = true) {
    const pure = hueToRgb(hsv.h);
    const { wPure, wWhite, wBlack } = svToBarycentric(hsv.s, hsv.v);
    const r = pure.r * wPure + 255 * wWhite;
    const g = pure.g * wPure + 255 * wWhite;
    const b = pure.b * wPure + 255 * wWhite;
    currentHex = rgbToHex(r, g, b);
    draw();
    if (emit) onChange?.(currentHex);
  }

  function toBarycentric(px, py) {
    const denom = (vWhite.y - vBlack.y) * (vPure.x - vBlack.x) + (vBlack.x - vWhite.x) * (vPure.y - vBlack.y);
    const wPure = ((vWhite.y - vBlack.y) * (px - vBlack.x) + (vBlack.x - vWhite.x) * (py - vBlack.y)) / denom;
    const wWhite = ((vBlack.y - vPure.y) * (px - vBlack.x) + (vPure.x - vBlack.x) * (py - vBlack.y)) / denom;
    const wBlack = 1 - wPure - wWhite;
    return { wPure, wWhite, wBlack };
  }

  function handlePointer(clientX, clientY, isStart = false) {
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * size;
    const py = ((clientY - rect.top) / rect.height) * size;

    if (isStart) {
      const distCenter = Math.hypot(px - cx, py - cy);
      dragMode = distCenter >= innerR - 4 && distCenter <= outerR + 6 ? 'ring' : 'tri';
    }

    if (dragMode === 'ring') {
      const ang = (Math.atan2(py - cy, px - cx) * 180) / Math.PI;
      hsv.h = ((ang % 360) + 360) % 360;
      updateFromHsv(true);
    } else if (dragMode === 'tri') {
      let { wPure, wWhite, wBlack } = toBarycentric(px, py);
      wPure = Math.max(0, wPure);
      wWhite = Math.max(0, wWhite);
      wBlack = Math.max(0, wBlack);
      const sum = wPure + wWhite + wBlack || 1;
      const nextSv = barycentricToSv(wPure / sum, wWhite / sum, wBlack / sum);
      hsv.s = nextSv.s;
      hsv.v = nextSv.v;
      updateFromHsv(true);
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    handlePointer(e.clientX, e.clientY, true);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragMode) return;
    handlePointer(e.clientX, e.clientY, false);
  });

  const stopDrag = () => {
    dragMode = null;
  };
  canvas.addEventListener('pointerup', stopDrag);
  canvas.addEventListener('pointercancel', stopDrag);

  hexInput.addEventListener('input', () => {
    const raw = hexInput.value.trim();
    const candidate = raw.startsWith('#') ? raw : `#${raw}`;
    if (/^#[0-9a-fA-F]{6}$/.test(candidate)) {
      currentHex = candidate.toUpperCase();
      const rgb = hexToRgb(currentHex);
      const nextHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      // Preserva o matiz anterior quando o HEX é neutro (cinza/branco/preto)
      hsv = {
        h: nextHsv.s > 0.01 ? nextHsv.h : hsv.h,
        s: nextHsv.s,
        v: nextHsv.v,
      };
      draw();
      onChange?.(currentHex);
    }
  });

  hexInput.addEventListener('blur', () => {
    currentHex = normalizeHex(hexInput.value, currentHex);
    const rgb = hexToRgb(currentHex);
    const nextHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    hsv = {
      h: nextHsv.s > 0.01 ? nextHsv.h : hsv.h,
      s: nextHsv.s,
      v: nextHsv.v,
    };
    draw();
    onChange?.(currentHex);
  });

  draw();

  return {
    setHex(nextHex) {
      currentHex = normalizeHex(nextHex, currentHex);
      const rgb = hexToRgb(currentHex);
      const nextHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      hsv = {
        h: nextHsv.s > 0.01 ? nextHsv.h : hsv.h,
        s: nextHsv.s,
        v: nextHsv.v,
      };
      draw();
    },
    getHex: () => currentHex,
  };
}
