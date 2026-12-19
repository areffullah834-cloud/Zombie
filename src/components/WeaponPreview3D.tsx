import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { WeaponDef } from '../types/game';
import { buildDetailedWeapon3D, BuiltWeapon3D } from '../game/weaponGeometry';

interface WeaponPreview3DProps {
  weapon: WeaponDef;
  className?: string;
}

export function WeaponPreview3D({ weapon, className = '' }: WeaponPreview3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rigRef = useRef<BuiltWeapon3D | null>(null);
  const pivotRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0, rotY: -Math.PI / 2 + 0.35, rotX: 0.08 });

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const width = Math.max(240, el.clientWidth || 420);
    const height = Math.max(180, el.clientHeight || 260);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.cursor = 'grab';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0xb8cde6, 0x161920, 0.95));
    const key = new THREE.DirectionalLight(0xffe0b8, 2.5);
    key.position.set(4, 5, 4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x5eead4, 1.3);
    rim.position.set(-4, 2.5, -3);
    scene.add(rim);

    // Subtle brushed studio pedestal glow disc
    const disc = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.72, 36),
      new THREE.MeshBasicMaterial({ color: '#1e293b', transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -0.24;
    scene.add(disc);

    const pivot = new THREE.Group();
    scene.add(pivot);
    pivotRef.current = pivot;

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.04, 12);
    cameraRef.current = camera;

    const onResize = () => {
      if (!el) return;
      const w = Math.max(200, el.clientWidth);
      const h = Math.max(160, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(el);

    const onDown = (e: PointerEvent) => {
      dragRef.current.active = true;
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      renderer.domElement.style.cursor = 'grabbing';
    };
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      dragRef.current.rotY += dx * 0.011;
      dragRef.current.rotX = THREE.MathUtils.clamp(dragRef.current.rotX + dy * 0.008, -0.55, 0.65);
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
    };
    const onUp = () => {
      dragRef.current.active = false;
      renderer.domElement.style.cursor = 'grab';
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    let raf = 0;
    const clock = new THREE.Clock();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, clock.getDelta());
      const t = clock.elapsedTime;
      if (!dragRef.current.active) {
        dragRef.current.rotY += dt * 0.35;
      }
      pivot.rotation.y = dragRef.current.rotY;
      pivot.rotation.x = dragRef.current.rotX;
      pivot.position.y = Math.sin(t * 1.8) * 0.014;
      if (rigRef.current?.spinGroup) {
        rigRef.current.spinGroup.rotation.z += dt * 2.2;
      }
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.dispose();
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Swap 3D weapon model cleanly when selection changes
  useEffect(() => {
    const pivot = pivotRef.current;
    const camera = cameraRef.current;
    if (!pivot || !camera) return;

    while (pivot.children.length > 0) {
      pivot.remove(pivot.children[0]);
    }
    const built = buildDetailedWeapon3D(weapon);
    const holder = new THREE.Group();
    holder.add(built.group);

    // Center bounding box cleanly inside the orbit pivot
    const box = new THREE.Box3().setFromObject(holder);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);
    built.group.position.sub(center);
    pivot.add(holder);
    rigRef.current = built;

    dragRef.current.rotY = -Math.PI / 2 + 0.34;
    dragRef.current.rotX = 0.08;

    const maxDim = Math.max(size.z, size.x * 1.6, size.y * 1.7);
    const dist = Math.max(0.55, maxDim * 1.55);
    camera.position.set(0, maxDim * 0.08, dist);
    camera.lookAt(0, 0, 0);
  }, [weapon]);

  return (
    <div ref={containerRef} className={`relative select-none overflow-hidden ${className}`}>
      <div className="pointer-events-none absolute bottom-2 right-3 text-[10px] font-medium text-slate-400">
        Drag to rotate 3D model
      </div>
    </div>
  );
}
