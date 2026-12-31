// Three.js scene — Stage 2 dark blue evening sky, fog at 180m, RoomEnvironment,
// twilight lighting rig, and 400x400 track builder integration.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildTrack } from './track.js';

export function detectSoftwareGl() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createEveningSkyDome() {
  const geo = new THREE.SphereGeometry(320, 20, 12);
  const c = document.createElement('canvas');
  c.width = 4; c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, '#0a1122');
  grad.addColorStop(0.45, '#13203b');
  grad.addColorStop(0.75, '#1e3254');
  grad.addColorStop(1.0, '#16243d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 4, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false }));
}

export function createScene(canvas) {
  const isSoftwareGl = detectSoftwareGl();
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  const mobileCap = 1.25;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, mobileCap));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const skyColor = 0x16243d;
  scene.background = new THREE.Color(skyColor);
  scene.fog = new THREE.Fog(skyColor, 65, 180);
  scene.add(createEveningSkyDome());

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / Math.max(1, window.innerHeight), 0.15, 420);
  camera.position.set(0, 1.9, -5.46);

  // Evening stadium lighting: cool blue moon/sky key + twilight hemisphere + warm rim
  const sun = new THREE.DirectionalLight(0xa6c4ee, 1.35);
  sun.position.set(36, 48, 30);
  sun.castShadow = !isSoftwareGl;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 150;
  sun.shadow.camera.left = -30;
  sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 30;
  sun.shadow.camera.bottom = -30;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  const hemi = new THREE.HemisphereLight(0x3a5b8c, 0x1e222b, 0.95);
  scene.add(hemi);

  const rim = new THREE.DirectionalLight(0xffe0b2, 0.55);
  rim.position.set(-32, 16, -34);
  scene.add(rim);

  // Extended dark earth skirt beyond the 400x400 slab & seating banks
  const skirt = new THREE.Mesh(
    new THREE.PlaneGeometry(1100, 1100),
    new THREE.MeshStandardMaterial({ color: 0x141a24, roughness: 0.98, metalness: 0 })
  );
  skirt.rotation.x = -Math.PI / 2;
  skirt.position.y = -0.08;
  scene.add(skirt);

  const track = buildTrack(scene, renderer.capabilities.getMaxAnisotropy());

  function resize() {
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    const isLandscape = w > h;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, mobileCap));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = isLandscape ? 58 : 72;
    camera.updateProjectionMatrix();
  }
  resize();

  function followSun(targetX, targetZ) {
    sun.position.set(targetX + 36, 48, targetZ + 30);
    sun.target.position.set(targetX, 0, targetZ);
  }

  return { scene, camera, renderer, sun, track, isSoftwareGl, resize, followSun };
}
