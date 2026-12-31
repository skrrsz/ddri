import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const CAR_LENGTH_M = 4.47;
const RAW_CAR_TARGET_SIZE = 0.28;
const RAW_CAR_POS = { x: 0.08, y: 0, z: 0.05 };
const RAW_CAR_YAW = Math.PI / 4;

export function createGarageScene(scene, url = './models/garagem-qualidade.glb') {
  const group = new THREE.Group();
  group.name = 'garageEnvironment';
  group.visible = false;
  scene.add(group);

  let loaded = false;
  let loadPromise = null;
  const carSpawn = { x: 0, z: 0, yaw: RAW_CAR_YAW };

  function load() {
    if (loadPromise) return loadPromise;
    const loader = new GLTFLoader();
    loader.setCrossOrigin('anonymous');

    loadPromise = loader
      .loadAsync(url)
      .then((gltf) => {
        const model = gltf.scene;
        const scaleFactor = CAR_LENGTH_M / RAW_CAR_TARGET_SIZE;
        model.scale.setScalar(scaleFactor);
        model.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(model);
        model.position.set(
          -RAW_CAR_POS.x * scaleFactor,
          -box.min.y,
          -RAW_CAR_POS.z * scaleFactor
        );

        model.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.receiveShadow = true;
          obj.castShadow = false;
          if (!obj.material) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat) continue;
            mat.side = THREE.DoubleSide;
            mat.needsUpdate = true;
          }
        });

        group.add(model);
        loaded = true;
        return true;
      })
      .catch((err) => {
        console.warn('Falha ao carregar GLB da garagem:', err);
        return false;
      });

    return loadPromise;
  }

  return {
    group,
    load,
    isLoaded: () => loaded,
    getCarSpawn: () => ({ ...carSpawn }),
    setVisible(v) {
      group.visible = Boolean(v);
    },
  };
}
