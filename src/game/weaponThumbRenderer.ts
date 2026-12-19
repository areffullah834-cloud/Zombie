import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { WeaponDef, WeaponId } from '../types/game';
import { buildDetailedWeapon3D } from './weaponGeometry';

/**
 * Offscreen singleton WebGL thumbnail renderer.
 * Renders real studio-lit 3D PNG data-URLs of every weapon using buildDetailedWeapon3D
 * without creating 42 separate WebGL contexts (avoids Chrome's 8-16 context limit).
 */
class WeaponThumbRenderer {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private cache = new Map<WeaponId, string>();

  private ensureInit() {
    if (this.renderer) return;
    const width = 280;
    const height = 148;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0xb8cde6, 0x1c2026, 0.95));
    const key = new THREE.DirectionalLight(0xffe0b8, 2.4);
    key.position.set(4, 5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x5eead4, 1.35);
    rim.position.set(-4, 2.5, -3);
    scene.add(rim);

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.05, 10);

    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
  }

  public getThumb(def: WeaponDef): string | null {
    const cached = this.cache.get(def.id);
    if (cached) return cached;

    try {
      this.ensureInit();
      const renderer = this.renderer!;
      const scene = this.scene!;
      const camera = this.camera!;

      const built = buildDetailedWeapon3D(def);
      const pivot = new THREE.Group();
      pivot.add(built.group);

      // Rotate weapon to crisp 3/4 side silhouette (muzzle pointing right-forward)
      built.group.rotation.y = -Math.PI / 2 + 0.24;
      built.group.rotation.x = 0.06;

      // Center bounding box cleanly in frame
      const box = new THREE.Box3().setFromObject(pivot);
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);
      pivot.position.sub(center);

      const maxDim = Math.max(size.x, size.y * 1.9, size.z * 1.15);
      const dist = Math.max(0.45, maxDim * 1.48);
      camera.position.set(0, maxDim * 0.14, dist);
      camera.lookAt(0, 0, 0);

      scene.add(pivot);
      renderer.render(scene, camera);
      const url = renderer.domElement.toDataURL('image/png');
      scene.remove(pivot);

      this.cache.set(def.id, url);
      return url;
    } catch {
      return null;
    }
  }
}

export const weaponThumbRenderer = new WeaponThumbRenderer();
