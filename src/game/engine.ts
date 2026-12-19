import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  BossHudState,
  DroneType,
  EnvironmentDef,
  FloatingDamageEvent,
  GameMode,
  GameSettings,
  HudSnapshot,
  NetworkEnemyState,
  RemotePlayerSummary,
  WeaponDef,
  WeaponId,
  ZombieSkinDef,
  ZombieType,
} from '../types/game';
import { ALL_WEAPON_IDS, buildWavePlan, ENVIRONMENTS, getWeaponById, QUICK_SLOT_WEAPON_IDS, ZOMBIE_SKINS } from './catalog';
import { AudioEngine } from './audio';
import {
  ArenaObstacle,
  ArticulatedDroneRig,
  ArticulatedZombieRig,
  createArenaObstacle,
  createDroneRig,
  createZombieRig,
} from './models';
import { buildDetailedWeapon3D, BuiltWeapon3D } from './weaponGeometry';
import { createFloorTextureSet } from './textures';

interface ZombieEntity {
  id: string;
  type: ZombieType;
  rig: ArticulatedZombieRig;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackRange: number;
  attackCooldown: number;
  attackTimer: number;
  walkPhase: number;
  footstepTimer: number;
  growlTimer: number;
  hitFlashTimer: number;
  staggerTimer: number;
  attackAnimTimer: number;
  dying: boolean;
  deathTimer: number;
  stage: 1 | 2 | 3;
  abilityTimer: number;
  shockwaveTimer: number;
  activeAbilityLabel: string | null;
  abilityLabelTimer: number;
}

interface DroneEntity {
  id: string;
  droneType: DroneType;
  rig: ArticulatedDroneRig;
  hp: number;
  maxHp: number;
  orbitAngle: number;
  orbitRadius: number;
  altitude: number;
  strafeDir: 1 | -1;
  strafeTimer: number;
  fireTimer: number;
  attackCharge: number;
  fireRate: number;
  damage: number;
  moveSpeed: number;
  baseAccentHex: string;
  stage: 1 | 2 | 3;
  activeAbilityLabel: string | null;
  abilityLabelTimer: number;
  hitFlashTimer: number;
  dying: boolean;
  deathTimer: number;
  isAlly: boolean;
}

interface TracerFX {
  mesh: THREE.Object3D;
  life: number;
  maxLife: number;
}

interface ParticleFX {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface ProjectileFX {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  damage: number;
  fromEnemy: boolean;
}

interface RemoteAvatar {
  id: string;
  group: THREE.Group;
  targetX: number;
  targetZ: number;
  targetYaw: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onDamagePopup: (popup: FloatingDamageEvent) => void;
  onMissionEvent: (metric: 'kills' | 'headshots' | 'waves' | 'fast_kills' | 'boss_kills' | 'drone_kills', amount?: number) => void;
  onRunEnded: (summary: {
    mode: GameMode;
    wave: number;
    score: number;
    kills: number;
    headshots: number;
    bossesDefeated: number;
    coinsEarned: number;
    xpEarned: number;
  }) => void;
  onArStreamReady?: (stream: MediaStream | null) => void;
  onNetworkFire?: (payload: {
    from: [number, number, number];
    to: [number, number, number];
    color: string;
    enemyId: string | null;
    damage: number;
  }) => void;
  onNetworkPose?: (payload: { x: number; z: number; yaw: number; health: number }) => void;
}

// Reusable module-scope math temporaries (zero per-frame GC allocation)
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();
const SAFE_ARENA_RADIUS = 13.4;

export class ZombieArEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private audio = new AudioEngine();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private isSoftwareGl = false;
  private isMobile = false;
  private resizeObserver: ResizeObserver | null = null;
  private frameId = 0;
  private disposed = false;
  private clock = new THREE.Clock();

  // Environment groups & lights
  private arenaGroup = new THREE.Group();
  private floorMesh!: THREE.Mesh;
  private arGridHelper!: THREE.GridHelper;
  private perimeterRing!: THREE.Mesh;
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private muzzleLight!: THREE.PointLight;
  private weaponAnchor = new THREE.Group();
  private weaponModel: THREE.Group | null = null;
  private activeWeaponRig: BuiltWeapon3D | null = null;
  private slideKick = 0;
  private weaponSwitchDip = 0;
  private muzzleSprite!: THREE.Sprite;
  private muzzleFlashTimer = 0;

  // Entities
  private obstacles: ArenaObstacle[] = [];
  private zombies: ZombieEntity[] = [];
  private drones: DroneEntity[] = [];
  private tracers: TracerFX[] = [];
  private particles: ParticleFX[] = [];
  private projectiles: ProjectileFX[] = [];
  private remoteAvatars = new Map<string, RemoteAvatar>();

  // State
  private mode: GameMode = 'survival';
  private phase: HudSnapshot['phase'] = 'lobby';
  private env: EnvironmentDef = ENVIRONMENTS[0];
  private skin: ZombieSkinDef = ZOMBIE_SKINS[0];
  private weapon: WeaponDef = getWeaponById('m4a1');
  private unlockedWeapons: WeaponId[] = [...ALL_WEAPON_IDS];
  private settings: GameSettings = {
    bloodFree: false,
    lowIntensity: false,
    sfxVolume: 0.75,
    musicVolume: 0.35,
    sensitivity: 1.0,
    reloadSpeed: 1.5,
    autoFireOnTarget: false,
    arCameraPreferred: false,
    pointerLockPreferred: false,
  };

  private wave = 1;
  private score = 0;
  private kills = 0;
  private headshots = 0;
  private bossesDefeated = 0;
  private combo = 0;
  private comboTimer = 0;
  private coinsEarned = 0;
  private xpEarned = 0;
  private health = 100;
  private maxHealth = 100;
  private ammo = 30;
  private reloading = false;
  private reloadTimer = 0;
  private activeReloadDuration = 0.65;
  private fireCooldown = 0;
  private recoilOffset = 0;
  private damageFlash = 0;
  private screenShake = 0;
  private hitmarkerKind: HudSnapshot['hitmarkerKind'] = 'none';
  private hitmarkerTimer = 0;
  private waveBanner: string | null = null;
  private waveBannerTimer = 0;
  private bossIntroTitle: string | null = null;
  private bossIntroTimer = 0;
  private waveClearTimer = 0;
  private pendingSpawns: { type: ZombieType; timer: number }[] = [];
  private entitySeq = 0;
  private popupSeq = 0;

  // Player camera & controls
  private playerX = 0;
  private playerZ = 4.2;
  private yaw = 0;
  private pitch = 0.04;
  private keys = new Set<string>();
  private virtualMoveX = 0;
  private virtualMoveY = 0;
  private isFiringHeld = false;
  private isDraggingLook = false;
  private lookPointerId: number | null = null;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerPos = { x: 0, y: 0 };
  private pointerMovedDist = 0;
  private aimNdc = { x: 0, y: 0 };
  private pointerLocked = false;
  private poseSendTimer = 0;
  private hudEmitTimer = 0;
  private thunderTimer = 7;

  // AR camera
  private arStream: MediaStream | null = null;
  private arActive = false;
  private arStatus: HudSnapshot['arStatus'] = 'off';
  private arRequestSeq = 0;

  // Multiplayer summary state
  private teammates: RemotePlayerSummary[] = [];
  private roomCode: string | null = null;
  private roomChat: HudSnapshot['roomChat'] = [];
  private isMultiplayer = false;

  // Shared particle geometry
  private particleGeo = new THREE.BoxGeometry(0.09, 0.09, 0.09);
  private projGeo = new THREE.SphereGeometry(0.16, 8, 8);

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.initRenderer();
    this.bindEvents();
    this.buildEnvironment(this.env);
    this.spawnLobbyShowcase();
    this.startLoop();
  }

  private updateCameraFov(width: number, height: number) {
    const aspect = width / Math.max(1, height);
    this.camera.aspect = aspect;
    // Guarantee wide horizontal FOV (>= 72 deg) on portrait mobile phones so zombies are never clipped off-screen
    if (aspect < 1) {
      const targetHfvRad = THREE.MathUtils.degToRad(72);
      const vFov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(targetHfvRad / 2) / aspect));
      this.camera.fov = THREE.MathUtils.clamp(vFov, 70, 96);
    } else {
      this.camera.fov = 68;
    }
    this.camera.updateProjectionMatrix();
  }

  private initRenderer() {
    this.isMobile =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '') ||
      (window.matchMedia?.('(pointer: coarse)').matches ?? false);

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(280, this.container.clientWidth || window.innerWidth);
    const height = Math.max(240, this.container.clientHeight || window.innerHeight);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(68, width / height, 0.1, 140);
    this.camera.rotation.order = 'YXZ';
    this.updateCameraFov(width, height);
    this.camera.position.set(this.playerX, 1.65, this.playerZ);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isMobile,
      alpha: true,
      powerPreference: this.isMobile ? 'default' : 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.5 : 2)
    );
    const useShadows = !this.isSoftwareGl && !this.isMobile;
    this.renderer.shadowMap.enabled = useShadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    // Studio IBL reflections via RoomEnvironment
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      // Fallback safely on constrained mobile GPUs
    }

    // Lighting rig
    this.hemiLight = new THREE.HemisphereLight(0x6e86a8, 0x1a1f24, this.isMobile ? 1.05 : 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffd29d, this.isMobile ? 2.25 : 2.1);
    this.keyLight.position.set(9, 16, 10);
    this.keyLight.castShadow = useShadows;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 1;
    this.keyLight.shadow.camera.far = 42;
    this.keyLight.shadow.camera.left = -16;
    this.keyLight.shadow.camera.right = 16;
    this.keyLight.shadow.camera.top = 16;
    this.keyLight.shadow.camera.bottom = -16;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x5eead4, 0.9);
    this.rimLight.position.set(-10, 7, -12);
    this.scene.add(this.rimLight);

    // Floor (standard PBR concrete / lab / foundry)
    this.floorMesh = new THREE.Mesh(
      new THREE.CircleGeometry(42, 48),
      new THREE.MeshStandardMaterial({ color: '#1c2026', roughness: 0.85, metalness: 0.1 })
    );
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.receiveShadow = true;
    this.scene.add(this.floorMesh);

    // AR floor scanning grid & safe boundary ring
    this.arGridHelper = new THREE.GridHelper(28, 28, '#14b8a6', '#1e3a3f');
    this.arGridHelper.position.y = 0.015;
    this.arGridHelper.visible = false;
    this.scene.add(this.arGridHelper);

    this.perimeterRing = new THREE.Mesh(
      new THREE.RingGeometry(SAFE_ARENA_RADIUS - 0.1, SAFE_ARENA_RADIUS + 0.08, 64),
      new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.28, side: THREE.DoubleSide })
    );
    this.perimeterRing.rotation.x = -Math.PI / 2;
    this.perimeterRing.position.y = 0.02;
    this.scene.add(this.perimeterRing);

    this.scene.add(this.arenaGroup);

    // Weapon viewmodel attached to camera
    this.weaponAnchor.position.set(0.28, -0.25, -0.46);
    this.camera.add(this.weaponAnchor);

    this.muzzleLight = new THREE.PointLight('#f59e0b', 0, 8);
    this.muzzleLight.position.set(0, 0.05, -0.45);
    this.weaponAnchor.add(this.muzzleLight);

    const flashCanvas = document.createElement('canvas');
    flashCanvas.width = 64;
    flashCanvas.height = 64;
    const fctx = flashCanvas.getContext('2d')!;
    const fg = fctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    fg.addColorStop(0, 'rgba(255,250,210,1)');
    fg.addColorStop(0.4, 'rgba(245,158,11,0.85)');
    fg.addColorStop(1, 'rgba(245,158,11,0)');
    fctx.fillStyle = fg;
    fctx.fillRect(0, 0, 64, 64);
    const flashTex = new THREE.CanvasTexture(flashCanvas);
    this.muzzleSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.muzzleSprite.scale.set(0.38, 0.38, 1);
    this.muzzleSprite.position.set(0, 0.05, -0.52);
    this.muzzleSprite.visible = false;
    this.weaponAnchor.add(this.muzzleSprite);

    this.scene.add(this.camera);
    this.equipWeapon(this.weapon.id);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.buildEnvironment(this.env);
      this.onResize();
    });
  }

  private buildEnvironment(env: EnvironmentDef) {
    this.env = env;

    // Clear previous arena props
    while (this.arenaGroup.children.length > 0) {
      this.arenaGroup.remove(this.arenaGroup.children[0]);
    }
    this.obstacles = this.obstacles.filter((o) => o.isVirtualAr);

    if (!this.arActive) {
      this.scene.background = new THREE.Color(env.fogColor);
      this.scene.fog = new THREE.FogExp2(env.fogColor, env.fogDensity);
      this.renderer.setClearAlpha(1);
    } else {
      this.scene.background = null;
      this.scene.fog = null;
      this.renderer.setClearAlpha(0);
    }

    this.keyLight.color.set(env.keyColor);
    this.keyLight.intensity = env.keyIntensity;
    this.hemiLight.color.set(env.hemiSky);
    this.hemiLight.groundColor.set(env.hemiGround);
    this.hemiLight.intensity = env.hemiIntensity;
    this.rimLight.color.set(env.rimColor);
    this.perimeterRing.material = new THREE.MeshBasicMaterial({
      color: this.arActive ? '#14b8a6' : env.accentHex,
      transparent: true,
      opacity: this.arActive ? 0.55 : 0.25,
      side: THREE.DoubleSide,
    });

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { map, roughnessMap } = createFloorTextureSet(env.id, maxAniso);
    const floorMat = this.floorMesh.material as THREE.MeshStandardMaterial;
    floorMat.map = map;
    floorMat.roughnessMap = roughnessMap;
    floorMat.roughness = 0.85;
    floorMat.needsUpdate = true;
    this.floorMesh.visible = !this.arActive;
    this.arGridHelper.visible = this.arActive;

    if (this.arActive) {
      // Keep only virtual player-placed AR obstacles in camera passthrough
      return;
    }

    // Physical cover obstacles inside safe AR boundary
    const layout: Array<{ kind: 'barrier' | 'crate' | 'pillar'; x: number; z: number; rot: number }> = [
      { kind: 'barrier', x: -5.2, z: -3.2, rot: 0.45 },
      { kind: 'barrier', x: 5.4, z: -2.6, rot: -0.5 },
      { kind: 'crate', x: -4.6, z: 3.4, rot: 0.25 },
      { kind: 'crate', x: 4.8, z: 3.8, rot: -0.35 },
      { kind: 'pillar', x: -9.5, z: -7.5, rot: 0 },
      { kind: 'pillar', x: 9.5, z: -7.5, rot: 0 },
      { kind: 'pillar', x: -9.8, z: 6.2, rot: 0 },
      { kind: 'pillar', x: 9.8, z: 6.2, rot: 0 },
    ];
    for (const item of layout) {
      const obs = createArenaObstacle(item.kind, item.x, item.z, item.rot);
      this.arenaGroup.add(obs.mesh);
      this.obstacles.push(obs);
    }

    // Distant perimeter atmosphere (lamp posts & low ruined silhouettes so outdoor arenas never look boxed in)
    const lampMat = new THREE.MeshStandardMaterial({ color: '#272c35', roughness: 0.5, metalness: 0.7 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: env.accentHex });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const lx = Math.cos(a) * 16.5;
      const lz = Math.sin(a) * 16.5;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 5.2, 8), lampMat);
      pole.position.set(lx, 2.6, lz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.18, 0.28), lampMat);
      head.position.set(lx - Math.cos(a) * 0.35, 5.15, lz - Math.sin(a) * 0.35);
      head.lookAt(0, 5.15, 0);
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.18), bulbMat);
      bulb.position.set(lx - Math.cos(a) * 0.35, 5.05, lz - Math.sin(a) * 0.35);
      bulb.lookAt(0, 5.05, 0);
      this.arenaGroup.add(pole, head, bulb);
    }

    // Horizon skyline silhouettes
    const bldgMat = new THREE.MeshStandardMaterial({ color: '#0e1218', roughness: 0.95, metalness: 0.05 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const dist = 26 + (i % 3) * 4;
      const h = 6 + (i * 7) % 14;
      const w = 4 + (i % 3) * 2.2;
      const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), bldgMat);
      bldg.position.set(Math.cos(a) * dist, h / 2 - 0.1, Math.sin(a) * dist);
      bldg.rotation.y = a;
      this.arenaGroup.add(bldg);
    }
  }

  private spawnLobbyShowcase() {
    this.clearEntities();
    this.phase = 'lobby';
    this.playerX = 0;
    this.playerZ = 4.6;
    this.yaw = 0;
    this.pitch = 0.06;
    // Showcase all 5 distinct sculpted humanoid zombie archetypes (tighter spread on portrait mobile)
    const isPortrait = this.camera.aspect < 1;
    const demoTypes: Array<{ type: ZombieType; x: number; z: number }> = isPortrait
      ? [
          { type: 'boss', x: 0, z: -4.2 },
          { type: 'heavy', x: -1.65, z: -2.2 },
          { type: 'mutant', x: 1.65, z: -2.2 },
          { type: 'fast', x: -2.45, z: -0.9 },
          { type: 'normal', x: 2.35, z: -0.9 },
        ]
      : [
          { type: 'boss', x: 0, z: -3.6 },
          { type: 'heavy', x: -2.4, z: -1.8 },
          { type: 'mutant', x: 2.4, z: -1.8 },
          { type: 'fast', x: -4.2, z: -0.7 },
          { type: 'normal', x: 4.1, z: -0.8 },
        ];
    for (const d of demoTypes) {
      const z = this.spawnZombie(d.type, d.x, d.z);
      z.rig.hpBarGroup.visible = false;
    }
    this.emitHud();
  }

  public configure(opts: {
    environmentId: string;
    skinId: string;
    weaponId: WeaponId;
    unlockedWeapons: WeaponId[];
    settings: GameSettings;
  }) {
    const nextEnv = ENVIRONMENTS.find((e) => e.id === opts.environmentId) ?? ENVIRONMENTS[0];
    const nextSkin = ZOMBIE_SKINS.find((s) => s.id === opts.skinId) ?? ZOMBIE_SKINS[0];
    this.settings = opts.settings;
    this.unlockedWeapons = opts.unlockedWeapons;
    this.audio.setVolumes(opts.settings.sfxVolume, opts.settings.musicVolume);
    if (nextEnv.id !== this.env.id) {
      this.buildEnvironment(nextEnv);
    }
    this.skin = nextSkin;
    this.equipWeapon(opts.weaponId);
  }

  public equipWeapon(weaponId: WeaponId) {
    const def = getWeaponById(weaponId);
    const changed = def.id !== this.weapon.id || !this.weaponModel;
    this.weapon = def;
    this.ammo = def.magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = Math.min(this.fireCooldown, 0.04);

    if (this.weaponModel) {
      this.weaponAnchor.remove(this.weaponModel);
    }
    const built = buildDetailedWeapon3D(def);
    // Slight ergonomic scaling so compact pistols and massive cannons both sit nicely in the FPS frame
    const vmScale =
      def.category === 'pistols'
        ? 1.15
        : def.category === 'snipers' || def.category === 'machine_guns'
          ? 0.88
          : def.category === 'sci_fi' || def.category === 'special'
            ? 0.94
            : 1.0;
    built.group.scale.setScalar(vmScale);
    this.activeWeaponRig = built;
    this.weaponModel = built.group;
    this.weaponAnchor.add(built.group);

    // Position muzzle flash light & sprite at exact barrel tip
    const scaledTip = built.muzzleOffset.clone().multiplyScalar(vmScale);
    this.muzzleLight.color.set(def.muzzleColor);
    this.muzzleLight.position.copy(scaledTip);
    this.muzzleSprite.position.copy(scaledTip);
    this.muzzleSprite.material.color.set(def.muzzleColor);
    this.muzzleSprite.scale.set(0.32 * def.muzzleScale, 0.32 * def.muzzleScale, 1);

    if (changed && this.phase === 'playing') {
      this.weaponSwitchDip = 0.16;
      this.audio.playWeaponSwitch();
    }
    this.emitHud();
  }

  public setPausedForOverlay(paused: boolean) {
    if (paused && this.phase === 'playing' && !this.isMultiplayer) {
      this.phase = 'paused';
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.emitHud();
    } else if (!paused && this.phase === 'paused' && !this.isMultiplayer) {
      this.phase = 'playing';
      this.clock.getDelta();
      this.emitHud();
    }
  }

  public async toggleArCamera(force?: boolean): Promise<boolean> {
    const target = force !== undefined ? force : !this.arActive;
    const reqId = ++this.arRequestSeq;

    if (!target) {
      if (this.arStream) {
        this.arStream.getTracks().forEach((t) => t.stop());
        this.arStream = null;
      }
      this.arActive = false;
      this.arStatus = 'off';
      this.callbacks.onArStreamReady?.(null);
      this.buildEnvironment(this.env);
      this.emitHud();
      return false;
    }

    if (this.arActive && this.arStream) {
      return true;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.arStatus = 'unavailable';
      this.emitHud();
      return false;
    }

    this.arStatus = 'requesting';
    this.emitHud();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      if (this.disposed || reqId !== this.arRequestSeq) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      if (this.arStream) {
        this.arStream.getTracks().forEach((t) => t.stop());
      }
      this.arStream = stream;
      this.arActive = true;
      this.arStatus = 'active';
      this.callbacks.onArStreamReady?.(stream);
      this.buildEnvironment(this.env);
      this.emitHud();
      return true;
    } catch {
      if (this.disposed || reqId !== this.arRequestSeq) return false;
      this.arStatus = 'unavailable';
      this.arActive = false;
      this.callbacks.onArStreamReady?.(null);
      this.emitHud();
      return false;
    }
  }

  public placeArObstacle() {
    // Place a virtual obstacle ring 4.2m straight ahead on the floor plane
    _vA.set(0, 0, -1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw);
    const ox = THREE.MathUtils.clamp(this.playerX + _vA.x * 4.2, -SAFE_ARENA_RADIUS + 2, SAFE_ARENA_RADIUS - 2);
    const oz = THREE.MathUtils.clamp(this.playerZ + _vA.z * 4.2, -SAFE_ARENA_RADIUS + 2, SAFE_ARENA_RADIUS - 2);
    const obs = createArenaObstacle('ar_marker', ox, oz, 0);
    this.scene.add(obs.mesh);
    this.obstacles.push(obs);
    this.waveBanner = 'Obstacle Marked';
    this.waveBannerTimer = 1.4;
    this.emitHud();
  }

  public startGame(mode: GameMode, opts?: { roomCode?: string | null; networkEnemies?: NetworkEnemyState[] }) {
    this.audio.unlock();
    this.clearEntities();
    this.mode = mode;
    this.isMultiplayer = mode === 'multiplayer' || mode === 'coop';
    this.roomCode = opts?.roomCode ?? null;
    this.wave = 1;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.bossesDefeated = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.coinsEarned = 0;
    this.xpEarned = 0;
    this.health = this.maxHealth;
    this.ammo = this.weapon.magSize;
    this.reloading = false;
    this.reloadTimer = 0;
    this.playerX = 0;
    this.playerZ = 3.2;
    this.yaw = 0;
    this.pitch = 0.02;
    this.damageFlash = 0;
    this.phase = 'playing';

    if (this.isMultiplayer && opts?.networkEnemies) {
      this.spawnNetworkEnemies(opts.networkEnemies, 1);
    } else {
      this.startWave(1);
    }
    this.emitHud();
  }

  public returnToLobby() {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    }
    this.isFiringHeld = false;
    this.isMultiplayer = false;
    this.roomCode = null;
    this.spawnLobbyShowcase();
  }

  public togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.clock.getDelta();
      this.emitHud();
    }
  }

  private getEffectiveReloadTime(): number {
    const mult = Math.max(0.8, Math.min(2.5, this.settings.reloadSpeed || 1.5));
    return Math.max(0.26, this.weapon.reloadTime / mult);
  }

  public triggerReload() {
    if (this.phase !== 'playing' || this.reloading || this.ammo >= this.weapon.magSize) return;
    this.reloading = true;
    this.activeReloadDuration = this.getEffectiveReloadTime();
    this.reloadTimer = this.activeReloadDuration;
    this.audio.playReload();
    this.emitHud();
  }

  public triggerFire() {
    this.audio.unlock();
    if (this.phase !== 'playing') return;
    this.fireShot(true);
  }

  public setVirtualMove(x: number, y: number) {
    this.virtualMoveX = x;
    this.virtualMoveY = y;
  }

  public setFiringHeld(held: boolean) {
    this.audio.unlock();
    this.isFiringHeld = held;
    if (held && this.phase === 'playing') {
      this.fireShot(true);
    }
  }

  public togglePointerLock() {
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock();
    } else {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  // ---- Multiplayer hooks ----
  public spawnNetworkEnemies(enemies: NetworkEnemyState[], wave: number) {
    this.wave = wave;
    for (const e of enemies) {
      if (this.zombies.some((z) => z.id === e.id)) continue;
      const ent = this.spawnZombie(e.type, e.x, e.z, e.id);
      ent.hp = e.hp;
      ent.maxHp = e.maxHp;
      ent.stage = e.stage;
    }
    this.waveBanner = wave % 10 === 0 ? `Wave ${wave} — Boss Incoming` : `Wave ${wave}`;
    this.waveBannerTimer = 2.4;
    if (wave % 10 === 0) {
      this.bossIntroTitle = 'Siege Colossus';
      this.bossIntroTimer = 2.6;
      this.audio.playBossIntro();
    }
    this.emitHud();
  }

  public applyRemoteEnemyHit(enemyId: string, hp: number, maxHp: number, stage: 1 | 2 | 3) {
    const z = this.zombies.find((e) => e.id === enemyId);
    if (!z || z.dying) return;
    z.hp = hp;
    z.maxHp = maxHp;
    z.stage = stage;
    z.hitFlashTimer = 0.1;
    z.rig.hpBarGroup.visible = true;
  }

  public applyRemoteEnemyKill(enemyId: string) {
    const z = this.zombies.find((e) => e.id === enemyId);
    if (!z || z.dying) return;
    z.hp = 0;
    z.dying = true;
    z.deathTimer = 0.9;
    this.spawnHitParticles(z.rig.root.position.clone().add(_vA.set(0, 1.2, 0)), true, false);
  }

  public applyRemoteTracer(from: [number, number, number], to: [number, number, number], color: string) {
    this.spawnTracer(new THREE.Vector3(...from), new THREE.Vector3(...to), color);
  }

  public setTeammates(players: RemotePlayerSummary[], myId: string | null) {
    this.teammates = players.filter((p) => p.id !== myId);
    const activeIds = new Set(this.teammates.map((t) => t.id));
    for (const [id, avatar] of this.remoteAvatars.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(avatar.group);
        this.remoteAvatars.delete(id);
      }
    }
    for (const t of this.teammates) {
      let avatar = this.remoteAvatars.get(t.id);
      if (!avatar) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.28, 1.35, 10),
          new THREE.MeshStandardMaterial({ color: '#14b8a6', roughness: 0.4, metalness: 0.4, transparent: true, opacity: 0.85 })
        );
        body.position.y = 0.68;
        const head = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 10, 10),
          new THREE.MeshStandardMaterial({ color: '#5eead4', emissive: '#14b8a6', emissiveIntensity: 0.8 })
        );
        head.position.y = 1.6;
        g.add(body, head);
        g.position.set(t.x, 0, t.z);
        this.scene.add(g);
        avatar = { id: t.id, group: g, targetX: t.x, targetZ: t.z, targetYaw: t.yaw };
        this.remoteAvatars.set(t.id, avatar);
      } else {
        avatar.targetX = t.x;
        avatar.targetZ = t.z;
        avatar.targetYaw = t.yaw;
      }
    }
  }

  public updateRemotePose(playerId: string, x: number, z: number, yaw: number, health: number) {
    const av = this.remoteAvatars.get(playerId);
    if (av) {
      av.targetX = x;
      av.targetZ = z;
      av.targetYaw = yaw;
    }
    const t = this.teammates.find((p) => p.id === playerId);
    if (t) {
      t.x = x;
      t.z = z;
      t.yaw = yaw;
      t.health = health;
    }
  }

  public setRoomChat(chat: HudSnapshot['roomChat']) {
    this.roomChat = chat;
    this.emitHud();
  }

  // ---- Wave & Spawning ----
  private startWave(wave: number) {
    this.wave = wave;
    const plan = buildWavePlan(wave, this.mode);
    this.pendingSpawns = plan.zombies.map((s) => ({ type: s.type, timer: s.delay }));

    const hasBossZombie = plan.zombies.some((z) => z.type === 'boss');
    const hasBossDrone = plan.droneTypes.includes('boss_drone');
    this.audio.setTenseMode(hasBossZombie || hasBossDrone || wave >= 5 || this.mode === 'endless');

    if (hasBossZombie) {
      this.waveBanner = `Wave ${wave} — Boss Encounter`;
      this.bossIntroTitle = wave >= 20 ? 'Apex Siege Titans' : 'Siege Colossus';
      this.bossIntroTimer = 2.8;
      this.audio.playBossIntro();
    } else if (hasBossDrone) {
      this.waveBanner = `Wave ${wave} — Boss Drone Detected`;
      this.bossIntroTitle = 'Dreadnought Boss Drone';
      this.bossIntroTimer = 2.8;
      this.audio.playBossIntro();
    } else if (this.mode === 'drone_battle') {
      this.waveBanner = `Wave ${wave} — ${plan.drones} Enemy Drones`;
    } else if (wave === 4) {
      this.waveBanner = 'Wave 4 — Fast Infected Detected';
    } else if (wave === 5) {
      this.waveBanner = 'Wave 5 — Heavy Infected Detected';
    } else if (wave === 7) {
      this.waveBanner = 'Wave 7 — Mutants Detected';
    } else {
      this.waveBanner = `Wave ${wave}`;
    }
    this.waveBannerTimer = 2.6;

    // Spawn hostile drones by class
    for (let i = 0; i < plan.droneTypes.length; i++) {
      this.spawnDrone(false, plan.droneTypes[i]);
    }
    // Spawn allied drones (ensure up to desired count)
    const currentAllies = this.drones.filter((d) => d.isAlly && !d.dying).length;
    for (let i = currentAllies; i < plan.allies; i++) {
      this.spawnDrone(true, 'striker');
    }
    this.phase = 'playing';
  }

  private getSafeSpawnPos(minDist = 9.0): { x: number; z: number } {
    for (let attempt = 0; attempt < 18; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const dist = minDist + Math.random() * (SAFE_ARENA_RADIUS - minDist - 1.1);
      const x = THREE.MathUtils.clamp(Math.cos(a) * dist, -SAFE_ARENA_RADIUS + 1.2, SAFE_ARENA_RADIUS - 1.2);
      const z = THREE.MathUtils.clamp(Math.sin(a) * dist, -SAFE_ARENA_RADIUS + 1.2, SAFE_ARENA_RADIUS - 1.2);
      const tooCloseToPlayer = Math.hypot(x - this.playerX, z - this.playerZ) < 6.0;
      const insideObstacle = this.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.radius + 1.1);
      if (!tooCloseToPlayer && !insideObstacle) return { x, z };
    }
    return { x: 0, z: -10.5 };
  }

  private spawnZombie(type: ZombieType, x?: number, z?: number, explicitId?: string): ZombieEntity {
    this.entitySeq += 1;
    const id = explicitId ?? `z_${this.wave}_${this.entitySeq}`;
    const pos = x !== undefined && z !== undefined ? { x, z } : this.getSafeSpawnPos(type === 'boss' ? 10.5 : 8.5);
    const rig = createZombieRig(type, this.skin, id, this.settings.lowIntensity);
    rig.root.position.set(pos.x, 0, pos.z);
    this.scene.add(rig.root);

    const waveScale = 1 + (this.wave - 1) * 0.14;
    const stats: Record<ZombieType, { hp: number; speed: number; dmg: number; range: number; cd: number }> = {
      normal: { hp: 85, speed: 1.45, dmg: 10, range: 1.65, cd: 1.25 },
      fast: { hp: 58, speed: 3.35, dmg: 8, range: 1.55, cd: 0.85 },
      heavy: { hp: 235, speed: 1.05, dmg: 20, range: 1.9, cd: 1.75 },
      mutant: { hp: 185, speed: 1.85, dmg: 15, range: 1.8, cd: 1.45 },
      boss: { hp: 1150, speed: 1.35, dmg: 26, range: 2.8, cd: 1.85 },
    };
    const st = stats[type];
    const maxHp = Math.round(st.hp * waveScale);
    const ent: ZombieEntity = {
      id,
      type,
      rig,
      hp: maxHp,
      maxHp,
      speed: st.speed * (1 + Math.min(0.45, (this.wave - 1) * 0.03)),
      damage: st.dmg,
      attackRange: st.range,
      attackCooldown: st.cd,
      attackTimer: 0.6,
      walkPhase: Math.random() * Math.PI * 2,
      footstepTimer: 0.25 + Math.random() * 0.4,
      growlTimer: 1.4 + Math.random() * 3.5,
      hitFlashTimer: 0,
      staggerTimer: 0,
      attackAnimTimer: 0,
      dying: false,
      deathTimer: 0,
      stage: 1,
      abilityTimer: type === 'boss' ? 5.2 : 4.2,
      shockwaveTimer: 0,
      activeAbilityLabel: null,
      abilityLabelTimer: 0,
    };
    this.zombies.push(ent);
    return ent;
  }

  private spawnDrone(isAlly: boolean, droneType: DroneType = 'striker') {
    this.entitySeq += 1;
    const id = `d_${this.entitySeq}`;
    const rig = createDroneRig(id, isAlly, droneType);
    const angle = Math.random() * Math.PI * 2;
    const isBoss = !isAlly && droneType === 'boss_drone';
    const isHeavy = !isAlly && droneType === 'heavy';
    const isScout = !isAlly && droneType === 'scout';

    const radius = isAlly
      ? 3.8 + Math.random() * 1.4
      : isBoss
        ? 8.5
        : isScout
          ? 5.2 + Math.random() * 3.0
          : isHeavy
            ? 8.2 + Math.random() * 2.5
            : 6.4 + Math.random() * 3.2;
    const altitude = isAlly
      ? 2.6 + Math.random() * 0.6
      : isBoss
        ? 3.55
        : isScout
          ? 1.9 + Math.random() * 1.2
          : isHeavy
            ? 2.9 + Math.random() * 0.9
            : 2.3 + Math.random() * 1.4;

    rig.root.position.set(
      this.playerX + Math.cos(angle) * radius,
      altitude,
      this.playerZ + Math.sin(angle) * radius
    );
    this.scene.add(rig.root);

    const waveScale = 1 + (this.wave - 1) * 0.14;
    const baseHp = isAlly ? 240 : isBoss ? 1280 : isHeavy ? 260 : isScout ? 72 : 120;
    const hp = Math.round(baseHp * waveScale);
    const baseAccentHex = isAlly ? '#14b8a6' : isBoss ? '#ff2a55' : isHeavy ? '#f97316' : isScout ? '#38bdf8' : '#ef4444';

    this.drones.push({
      id,
      droneType,
      rig,
      hp,
      maxHp: hp,
      orbitAngle: angle,
      orbitRadius: radius,
      altitude,
      strafeDir: Math.random() < 0.5 ? 1 : -1,
      strafeTimer: 2.4 + Math.random() * 3.0,
      fireTimer: isBoss ? 2.1 : 1.0 + Math.random() * 1.4,
      attackCharge: 0,
      fireRate: isBoss ? 1.75 : isHeavy ? 2.5 : isScout ? 1.65 : 2.1,
      damage: isBoss ? 13 : isHeavy ? 12 : isScout ? 6 : 9,
      moveSpeed: isBoss ? 0.42 : isHeavy ? 0.36 : isScout ? 0.98 : 0.64,
      baseAccentHex,
      stage: 1,
      activeAbilityLabel: null,
      abilityLabelTimer: 0,
      hitFlashTimer: 0,
      dying: false,
      deathTimer: 0,
      isAlly,
    });
  }

  // ---- Combat ----
  private fireShot(useCursorAim: boolean) {
    if (this.reloading || this.fireCooldown > 0) return;
    if (this.ammo <= 0) {
      this.triggerReload();
      return;
    }

    this.ammo -= 1;
    this.fireCooldown = 1 / this.weapon.fireRate;
    this.recoilOffset = Math.min(0.18, this.recoilOffset + this.weapon.recoil);
    this.slideKick = this.weapon.category === 'shotguns' ? 0.14 : this.weapon.category === 'pistols' ? 0.055 : 0.038;
    this.screenShake = Math.min(0.095, this.screenShake + this.weapon.recoil * 0.28);
    this.muzzleFlashTimer = this.weapon.effectType === 'fire' ? 0.095 : 0.068;
    this.muzzleLight.intensity = 4.8 * this.weapon.muzzleScale;
    this.muzzleSprite.visible = true;
    this.muzzleSprite.material.rotation = Math.random() * Math.PI * 2;
    this.audio.playWeaponFire(this.weapon.audioProfile);

    const targetMeshes: THREE.Object3D[] = [];
    for (const z of this.zombies) {
      if (!z.dying) targetMeshes.push(...z.rig.hitMeshes);
    }
    for (const d of this.drones) {
      if (!d.dying && !d.isAlly) targetMeshes.push(...d.rig.hitMeshes);
    }

    // Exact world-space muzzle tip position for tracers
    if (this.activeWeaponRig) {
      _vC.copy(this.activeWeaponRig.muzzleOffset).applyMatrix4(this.activeWeaponRig.group.matrixWorld);
    } else {
      _vC.set(0, 0.04, -0.5).applyMatrix4(this.weaponAnchor.matrixWorld);
    }

    let bestHitEnemyId: string | null = null;
    let totalDamageSent = 0;

    for (let p = 0; p < this.weapon.pellets; p++) {
      const spreadX = (Math.random() - 0.5) * this.weapon.spread * 2;
      const spreadY = (Math.random() - 0.5) * this.weapon.spread * 2;
      const baseNdcX = this.pointerLocked || !useCursorAim ? 0 : this.aimNdc.x;
      const baseNdcY = this.pointerLocked || !useCursorAim ? 0 : this.aimNdc.y;
      _ndc.set(baseNdcX + spreadX, baseNdcY + spreadY);
      _raycaster.setFromCamera(_ndc, this.camera);
      _raycaster.far = this.weapon.range;

      const hits = _raycaster.intersectObjects(targetMeshes, false);
      let endPoint = _vB.copy(_raycaster.ray.origin).addScaledVector(_raycaster.ray.direction, 32).clone();

      if (hits.length > 0) {
        const hit = hits[0];
        endPoint = hit.point.clone();
        const { entityKind, entityId, hitPart } = hit.object.userData as {
          entityKind: 'zombie' | 'drone';
          entityId: string;
          hitPart: 'head' | 'body';
        };

        if (entityKind === 'zombie') {
          const isHead = hitPart === 'head';
          const dmg = Math.round(this.weapon.damage * (isHead ? this.weapon.headshotMultiplier : 1));
          this.damageZombie(entityId, dmg, isHead, hit.point);
          bestHitEnemyId = entityId;
          totalDamageSent += dmg;
        } else if (entityKind === 'drone') {
          const dmg = this.weapon.damage;
          this.damageDrone(entityId, dmg, hit.point, true);
        }
      }

      this.spawnTracer(_vC.clone(), endPoint, this.weapon.accentColor, this.weapon.tracerWidth);
      if (p === 0 && this.isMultiplayer) {
        this.callbacks.onNetworkFire?.({
          from: [_vC.x, _vC.y, _vC.z],
          to: [endPoint.x, endPoint.y, endPoint.z],
          color: this.weapon.accentColor,
          enemyId: bestHitEnemyId,
          damage: totalDamageSent,
        });
      }
    }

    if (this.ammo <= 0) {
      this.triggerReload();
    }
    this.emitHud();
  }

  private damageZombie(id: string, dmg: number, isHead: boolean, hitPoint: THREE.Vector3) {
    const z = this.zombies.find((e) => e.id === id);
    if (!z || z.dying) return;

    z.hp = Math.max(0, z.hp - dmg);
    z.hitFlashTimer = 0.12;
    z.staggerTimer = z.type === 'boss' ? 0.08 : z.type === 'heavy' ? 0.14 : 0.24;
    z.rig.hpBarGroup.visible = true;

    // Knockback away from player
    if (z.type !== 'boss') {
      _vA.subVectors(z.rig.root.position, this.camera.position).setY(0).normalize();
      z.rig.root.position.addScaledVector(_vA, z.type === 'heavy' ? 0.08 : 0.22);
    }

    // Boss stage transitions
    if (z.type === 'boss') {
      const ratio = z.hp / z.maxHp;
      const newStage: 1 | 2 | 3 = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
      if (newStage > z.stage) {
        z.stage = newStage;
        z.speed *= 1.18;
        z.activeAbilityLabel = newStage === 2 ? 'Enraged Shell Breach' : 'Overdrive Rampage';
        z.abilityLabelTimer = 2.4;
        this.audio.playBossIntro();
        const escortCount = newStage === 3 ? 2 : 1;
        for (let i = 0; i < escortCount; i++) {
          this.spawnZombie(newStage === 3 ? 'mutant' : 'fast');
        }
      }
    }

    const isKill = z.hp <= 0;
    this.hitmarkerKind = isKill ? 'kill' : isHead ? 'headshot' : 'hit';
    this.hitmarkerTimer = 0.16;
    this.audio.playHitmarker(isHead);
    const elemColor =
      this.weapon.effectType === 'ice'
        ? '#67e8f9'
        : this.weapon.effectType === 'fire'
          ? '#fb923c'
          : this.weapon.effectType === 'electric'
            ? '#93c5fd'
            : this.weapon.effectType === 'plasma'
              ? '#c084fc'
              : this.weapon.effectType === 'alien'
                ? '#4ade80'
                : this.weapon.effectType === 'laser' || this.weapon.effectType === 'photon' || this.weapon.effectType === 'rail'
                  ? this.weapon.accentColor
                  : undefined;
    this.spawnHitParticles(hitPoint, isKill, isHead, elemColor);

    // Project floating damage number to screen coords
    const proj = hitPoint.clone().project(this.camera);
    if (proj.z >= -1 && proj.z <= 1) {
      const x = ((proj.x + 1) / 2) * this.container.clientWidth;
      const y = ((-proj.y + 1) / 2) * this.container.clientHeight;
      this.popupSeq += 1;
      this.callbacks.onDamagePopup({ id: this.popupSeq, x, y, amount: dmg, isHeadshot: isHead, isKill });
    }

    if (isKill) {
      z.dying = true;
      z.deathTimer = z.type === 'boss' ? 1.5 : 0.85;
      this.combo += 1;
      this.comboTimer = 4.2;
      const basePts =
        z.type === 'boss' ? 1500 : z.type === 'mutant' ? 320 : z.type === 'heavy' ? 260 : z.type === 'fast' ? 160 : 100;
      const pts = Math.round(basePts * (isHead ? 1.4 : 1) * (1 + Math.min(1.5, this.combo * 0.08)));
      this.score += pts;
      this.kills += 1;
      if (isHead) {
        this.headshots += 1;
        this.callbacks.onMissionEvent('headshots', 1);
      }
      if (z.type === 'fast') this.callbacks.onMissionEvent('fast_kills', 1);
      if (z.type === 'boss') {
        this.bossesDefeated += 1;
        this.coinsEarned += 220;
        this.xpEarned += 350;
        this.callbacks.onMissionEvent('boss_kills', 1);
      } else {
        this.coinsEarned += z.type === 'heavy' || z.type === 'mutant' ? 28 : 14;
        this.xpEarned += z.type === 'heavy' || z.type === 'mutant' ? 34 : 18;
      }
      this.callbacks.onMissionEvent('kills', 1);
    }
  }

  private damageDrone(id: string, dmg: number, hitPoint: THREE.Vector3, byPlayer: boolean) {
    const d = this.drones.find((e) => e.id === id);
    if (!d || d.dying) return;
    d.hp = Math.max(0, d.hp - dmg);
    d.hitFlashTimer = 0.12;
    const isBoss = !d.isAlly && d.droneType === 'boss_drone';
    const isKill = d.hp <= 0;

    // Boss Drone multi-stage transitions
    if (isBoss && !isKill) {
      const ratio = d.hp / d.maxHp;
      const newStage: 1 | 2 | 3 = ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1;
      if (newStage > d.stage) {
        d.stage = newStage;
        d.moveSpeed *= 1.22;
        d.fireRate = Math.max(1.1, d.fireRate * 0.8);
        d.activeAbilityLabel = newStage === 2 ? 'Twin Cannon Surge' : 'Overdrive Barrage';
        d.abilityLabelTimer = 2.6;
        this.audio.playBossIntro();
        const escortCount = newStage === 3 ? 2 : 1;
        for (let i = 0; i < escortCount; i++) {
          this.spawnDrone(false, newStage === 3 ? 'striker' : 'scout');
        }
      }
    }

    this.spawnHitParticles(hitPoint, isKill, isBoss, isBoss ? '#ff2a55' : '#f59e0b');

    if (byPlayer) {
      this.hitmarkerKind = isKill ? 'kill' : 'hit';
      this.hitmarkerTimer = 0.14;
      this.audio.playHitmarker(isBoss);
      const proj = hitPoint.clone().project(this.camera);
      if (proj.z >= -1 && proj.z <= 1) {
        const x = ((proj.x + 1) / 2) * this.container.clientWidth;
        const y = ((-proj.y + 1) / 2) * this.container.clientHeight;
        this.popupSeq += 1;
        this.callbacks.onDamagePopup({ id: this.popupSeq, x, y, amount: dmg, isHeadshot: isBoss, isKill });
      }
    }

    if (isKill) {
      d.dying = true;
      d.deathTimer = isBoss ? 1.25 : 0.72;
      this.audio.playDroneExplode(isBoss);
      if (byPlayer && !d.isAlly) {
        this.combo += 1;
        this.comboTimer = 4.2;
        const baseScore = isBoss ? 1800 : d.droneType === 'heavy' ? 420 : d.droneType === 'striker' ? 240 : 160;
        this.score += Math.round(baseScore * (1 + Math.min(1.5, this.combo * 0.08)));
        this.kills += 1;
        if (isBoss) {
          this.bossesDefeated += 1;
          this.coinsEarned += 260;
          this.xpEarned += 380;
          this.callbacks.onMissionEvent('boss_kills', 1);
        } else {
          this.coinsEarned += d.droneType === 'heavy' ? 42 : d.droneType === 'striker' ? 26 : 18;
          this.xpEarned += d.droneType === 'heavy' ? 48 : d.droneType === 'striker' ? 32 : 22;
        }
        this.callbacks.onMissionEvent('drone_kills', 1);
        this.callbacks.onMissionEvent('kills', 1);
      }
    }
  }

  private damagePlayer(amount: number) {
    if (this.phase !== 'playing') return;
    this.health = Math.max(0, this.health - amount);
    this.damageFlash = 0.75;
    this.screenShake = Math.min(0.14, this.screenShake + 0.06);
    this.audio.playPlayerHit();
    if (this.health <= 0) {
      this.phase = 'gameover';
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
      this.callbacks.onRunEnded({
        mode: this.mode,
        wave: this.wave,
        score: this.score,
        kills: this.kills,
        headshots: this.headshots,
        bossesDefeated: this.bossesDefeated,
        coinsEarned: this.coinsEarned,
        xpEarned: this.xpEarned,
      });
    }
    this.emitHud();
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3, colorHex: string, width = 1.0) {
    if (width >= 1.75) {
      // Glowing volumetric beam cylinder for energy, laser, plasma, ice, fire, photon & rail shots
      const dir = new THREE.Vector3().subVectors(to, from);
      const len = Math.max(0.2, dir.length());
      const radius = 0.008 * Math.min(4.2, width);
      const geo = new THREE.CylinderGeometry(radius * 0.7, radius, len, 6, 1, true);
      geo.rotateX(Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const beam = new THREE.Mesh(geo, mat);
      beam.position.copy(from).addScaledVector(dir, 0.5);
      beam.lookAt(to);
      this.scene.add(beam);
      this.tracers.push({ mesh: beam, life: 0.11, maxLife: 0.11 });
      return;
    }
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.92 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ mesh: line, life: 0.08, maxLife: 0.08 });
  }

  private spawnHitParticles(origin: THREE.Vector3, isKill: boolean, isHead: boolean, overrideColor?: string) {
    const count = isKill ? (this.settings.lowIntensity ? 6 : 12) : 5;
    const color =
      overrideColor ??
      (this.settings.bloodFree
        ? isHead
          ? '#14b8a6'
          : '#38bdf8'
        : isHead
          ? '#facc15'
          : '#b91c1c');
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.particleGeo, mat);
      m.position.copy(origin);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 5.2, 1.4 + Math.random() * 3.8, (Math.random() - 0.5) * 5.2),
        life: 0.42 + Math.random() * 0.28,
        maxLife: 0.7,
      });
    }
  }

  private spawnEnemyProjectile(from: THREE.Vector3, target: THREE.Vector3, color: string, speed: number, damage: number) {
    const mesh = new THREE.Mesh(
      this.projGeo,
      new THREE.MeshBasicMaterial({ color })
    );
    mesh.position.copy(from);
    this.scene.add(mesh);
    const vel = new THREE.Vector3().subVectors(target, from).normalize().multiplyScalar(speed);
    this.projectiles.push({ mesh, vel, life: 3.0, damage, fromEnemy: true });
  }

  private clearEntities() {
    for (const z of this.zombies) this.scene.remove(z.rig.root);
    for (const d of this.drones) this.scene.remove(d.rig.root);
    for (const t of this.tracers) {
      this.scene.remove(t.mesh);
      const obj = t.mesh as THREE.Mesh;
      obj.geometry?.dispose?.();
      if (obj.material && !Array.isArray(obj.material)) obj.material.dispose?.();
    }
    for (const p of this.particles) this.scene.remove(p.mesh);
    for (const pr of this.projectiles) this.scene.remove(pr.mesh);
    this.zombies = [];
    this.drones = [];
    this.tracers = [];
    this.particles = [];
    this.projectiles = [];
    this.pendingSpawns = [];
  }

  // ---- Obstacle-avoidance steering ----
  private applyObstacleAvoidance(pos: THREE.Vector3, radius: number, steer: THREE.Vector3) {
    for (const obs of this.obstacles) {
      const dx = pos.x - obs.x;
      const dz = pos.z - obs.z;
      const dist = Math.hypot(dx, dz);
      const minClear = obs.radius + radius + 0.55;
      if (dist < minClear && dist > 0.001) {
        const nx = dx / dist;
        const nz = dz / dist;
        const push = (minClear - dist) * 3.8;
        steer.x += nx * push;
        steer.z += nz * push;
        // Tangential slide so zombies smartly navigate around corners instead of stalling
        steer.x += -nz * 1.1;
        steer.z += nx * 1.1;
      }
      // Hard clamp outside obstacle
      const hardMin = obs.radius + radius;
      if (dist < hardMin && dist > 0.001) {
        pos.x = obs.x + (dx / dist) * hardMin;
        pos.z = obs.z + (dz / dist) * hardMin;
      }
    }
  }

  // ---- Main loop ----
  private startLoop() {
    const tick = () => {
      if (this.disposed) return;
      const dt = Math.min(0.05, this.clock.getDelta());
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.clock.getDelta();
    tick();
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private update(dt: number) {
    const elapsed = this.clock.elapsedTime;

    // Subtle atmospheric lightning flicker when not in low-intensity or AR mode
    if (!this.arActive && !this.settings.lowIntensity) {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.keyLight.intensity = this.env.keyIntensity * 2.1;
        this.thunderTimer = 8 + Math.random() * 14;
      } else {
        this.keyLight.intensity = THREE.MathUtils.damp(this.keyLight.intensity, this.env.keyIntensity, 6, dt);
      }
    }

    if (this.phase === 'lobby') {
      this.yaw = Math.sin(elapsed * 0.16) * 0.22;
      this.camera.position.set(Math.sin(elapsed * 0.2) * 0.6, 1.72, 6.2);
      this.camera.rotation.set(0.06, this.yaw, 0);
      this.weaponAnchor.visible = false;
      this.animateLobbyZombies(elapsed, dt);
      return;
    }

    this.weaponAnchor.visible = true;

    if (this.phase === 'paused') {
      return;
    }

    // Player movement (WASD + touch virtual pad)
    if (this.phase === 'playing' || this.phase === 'wave_clear') {
      let mx = this.virtualMoveX;
      let my = this.virtualMoveY;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
      const mlen = Math.hypot(mx, my);
      if (mlen > 0.01) {
        const moveSpeed = 4.6;
        const nx = mx / Math.max(1, mlen);
        const ny = my / Math.max(1, mlen);
        const sinY = Math.sin(this.yaw);
        const cosY = Math.cos(this.yaw);
        this.playerX += (nx * cosY - ny * sinY) * moveSpeed * dt;
        this.playerZ += (-ny * cosY - nx * sinY) * moveSpeed * dt;

        // Keep player inside safe AR play boundary & outside obstacles
        const pd = Math.hypot(this.playerX, this.playerZ);
        if (pd > SAFE_ARENA_RADIUS - 1.1) {
          this.playerX = (this.playerX / pd) * (SAFE_ARENA_RADIUS - 1.1);
          this.playerZ = (this.playerZ / pd) * (SAFE_ARENA_RADIUS - 1.1);
        }
        for (const obs of this.obstacles) {
          const dx = this.playerX - obs.x;
          const dz = this.playerZ - obs.z;
          const d = Math.hypot(dx, dz);
          const minD = obs.radius + 0.55;
          if (d < minD && d > 0.001) {
            this.playerX = obs.x + (dx / d) * minD;
            this.playerZ = obs.z + (dz / d) * minD;
          }
        }
      }
    }

    // Apply camera shake & smooth weapon bob/recoil
    this.screenShake = THREE.MathUtils.damp(this.screenShake, 0, 12, dt);
    const sx = (Math.random() - 0.5) * this.screenShake;
    const sy = (Math.random() - 0.5) * this.screenShake;
    this.camera.position.set(this.playerX + sx, 1.65 + sy, this.playerZ);
    this.camera.rotation.set(this.pitch + this.recoilOffset * 0.45, this.yaw, 0);

    this.recoilOffset = THREE.MathUtils.damp(this.recoilOffset, 0, 12, dt);
    this.slideKick = THREE.MathUtils.damp(this.slideKick, 0, 20, dt);
    this.weaponSwitchDip = THREE.MathUtils.damp(this.weaponSwitchDip, 0, 22, dt);

    const reloadT = this.reloading
      ? Math.min(1, Math.max(0, 1 - this.reloadTimer / Math.max(0.26, this.activeReloadDuration)))
      : 0;
    const reloadTilt = this.reloading ? -0.68 * Math.sin(reloadT * Math.PI) : 0;
    this.weaponAnchor.position.set(
      0.27 + Math.sin(elapsed * 2.1) * 0.004,
      -0.24 + Math.cos(elapsed * 4.2) * 0.004 + reloadTilt * 0.14 - this.weaponSwitchDip * 0.28,
      -0.44 + this.recoilOffset * 0.65
    );
    this.weaponAnchor.rotation.set(
      this.recoilOffset * 1.25 + reloadTilt - this.weaponSwitchDip * 0.6,
      0,
      reloadTilt * 0.35 + this.weaponSwitchDip * 0.25
    );

    // Animate moving weapon sub-parts: blowback slide/bolt, dropping reload mag, spinning cores/cylinders
    if (this.activeWeaponRig) {
      if (this.activeWeaponRig.slideGroup) {
        this.activeWeaponRig.slideGroup.position.z = this.slideKick;
      }
      if (this.activeWeaponRig.magGroup) {
        this.activeWeaponRig.magGroup.position.y =
          this.activeWeaponRig.magGroup.userData.baseY ?? (this.activeWeaponRig.magGroup.userData.baseY = this.activeWeaponRig.magGroup.position.y);
        const drop = this.reloading ? Math.sin(reloadT * Math.PI) * 0.18 : 0;
        this.activeWeaponRig.magGroup.position.y = this.activeWeaponRig.magGroup.userData.baseY - drop;
      }
      if (this.activeWeaponRig.spinGroup) {
        const spinSpeed = this.weapon.archetype === 'revolver' ? this.slideKick * 14 : 2.2 + this.recoilOffset * 18;
        this.activeWeaponRig.spinGroup.rotation.z += dt * spinSpeed;
      }
    }

    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleLight.intensity = 0;
        this.muzzleSprite.visible = false;
      }
    }

    // Cooldowns & guaranteed-completion fast reload
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloading = false;
        this.reloadTimer = 0;
        this.ammo = this.weapon.magSize;
        this.emitHud();
      }
    }
    if (this.isFiringHeld && this.weapon.auto && this.phase === 'playing' && !this.reloading && this.fireCooldown <= 0) {
      this.fireShot(true);
    }

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.hitmarkerKind = 'none';
    }
    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) this.waveBanner = null;
    }
    if (this.bossIntroTimer > 0) {
      this.bossIntroTimer -= dt;
      if (this.bossIntroTimer <= 0) this.bossIntroTitle = null;
    }

    // Spawn queue
    if (this.phase === 'playing' && this.pendingSpawns.length > 0) {
      for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
        this.pendingSpawns[i].timer -= dt;
        if (this.pendingSpawns[i].timer <= 0) {
          this.spawnZombie(this.pendingSpawns[i].type);
          this.pendingSpawns.splice(i, 1);
        }
      }
    }

    // Update zombies
    this.updateZombies(dt, elapsed);
    // Update drones
    this.updateDrones(dt, elapsed);
    // Update projectiles / tracers / particles
    this.updateEffects(dt);
    // Smooth remote players
    for (const av of this.remoteAvatars.values()) {
      av.group.position.x = THREE.MathUtils.damp(av.group.position.x, av.targetX, 8, dt);
      av.group.position.z = THREE.MathUtils.damp(av.group.position.z, av.targetZ, 8, dt);
      av.group.rotation.y = THREE.MathUtils.damp(av.group.rotation.y, av.targetYaw, 8, dt);
    }

    // Network pose sync
    if (this.isMultiplayer && this.phase === 'playing') {
      this.poseSendTimer -= dt;
      if (this.poseSendTimer <= 0) {
        this.poseSendTimer = 0.12;
        this.callbacks.onNetworkPose?.({ x: this.playerX, z: this.playerZ, yaw: this.yaw, health: this.health });
      }
    }

    // Check wave completion (single-player modes)
    if (!this.isMultiplayer && this.phase === 'playing') {
      const aliveZombies = this.zombies.filter((z) => !z.dying).length;
      const aliveEnemyDrones = this.drones.filter((d) => !d.isAlly && !d.dying).length;
      if (aliveZombies === 0 && aliveEnemyDrones === 0 && this.pendingSpawns.length === 0) {
        this.phase = 'wave_clear';
        this.waveClearTimer = 2.6;
        this.coinsEarned += 60 + this.wave * 18;
        this.xpEarned += 90 + this.wave * 24;
        this.health = Math.min(this.maxHealth, this.health + 20);
        this.waveBanner = `Wave ${this.wave} Cleared`;
        this.waveBannerTimer = 2.5;
        this.audio.playWaveClear();
        this.callbacks.onMissionEvent('waves', 1);
      }
    } else if (this.phase === 'wave_clear') {
      this.waveClearTimer -= dt;
      if (this.waveClearTimer <= 0) {
        this.startWave(this.wave + 1);
      }
    }

    // Throttle HUD emissions to ~20Hz for smooth React performance
    this.hudEmitTimer -= dt;
    if (this.hudEmitTimer <= 0) {
      this.hudEmitTimer = 0.05;
      this.emitHud();
    }
  }

  private animateLobbyZombies(elapsed: number, dt: number) {
    for (let i = 0; i < this.zombies.length; i++) {
      const z = this.zombies[i];
      const rig = z.rig;
      z.walkPhase += dt * (z.type === 'fast' ? 3.2 : 1.75);
      const breath = Math.sin(z.walkPhase + i * 1.4);

      // Subtle heavy breathing & eerie menace posture
      rig.bodyGroup.position.y = rig.basePelvisY - (z.type === 'fast' ? 0.08 : 0.02) + breath * 0.015;
      rig.spineGroup.rotation.x = (z.type === 'fast' ? 0.34 : z.type === 'mutant' ? 0.2 : 0.1) + breath * 0.04;
      rig.spineGroup.rotation.y = Math.sin(elapsed * 0.6 + i * 1.8) * 0.14;
      rig.spineGroup.rotation.z = Math.sin(elapsed * 0.45 + i) * 0.04;

      rig.headGroup.rotation.x = -0.06 + Math.sin(elapsed * 0.8 + i) * 0.08;
      rig.headGroup.rotation.y = Math.sin(elapsed * 0.75 + i * 2) * 0.22;
      rig.headGroup.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.09;
      rig.jaw.rotation.x = 0.16 + Math.max(0, Math.sin(elapsed * 1.3 + i)) * 0.34;

      // Natural raised predatory arms with bent elbows
      rig.leftArm.rotation.set(-0.55 + breath * 0.12, 0.15, 0.22);
      rig.rightArm.rotation.set(-0.68 - breath * 0.12, -0.15, -0.24);
      rig.leftElbow.rotation.x = -0.78 + Math.sin(z.walkPhase + 0.5) * 0.12;
      rig.rightElbow.rotation.x = -0.92 - Math.sin(z.walkPhase) * 0.14;
      rig.leftHand.rotation.x = 0.22 + Math.sin(elapsed * 2 + i) * 0.12;
      rig.rightHand.rotation.x = 0.26 - Math.sin(elapsed * 2.2 + i) * 0.12;

      // Grounded wide stance knees
      rig.leftLeg.rotation.x = z.type === 'fast' ? -0.28 : -0.06;
      rig.rightLeg.rotation.x = z.type === 'fast' ? 0.14 : 0.06;
      rig.leftKnee.rotation.x = z.type === 'fast' ? 0.38 : 0.12;
      rig.rightKnee.rotation.x = z.type === 'fast' ? 0.2 : 0.08;

      // Gentle cloth tatter sway
      for (let t = 0; t < rig.tatterMeshes.length; t++) {
        rig.tatterMeshes[t].rotation.x = 0.08 + Math.sin(elapsed * 1.8 + t + i) * 0.07;
      }

      if (rig.coreMesh) {
        rig.coreMesh.rotation.y += dt * 1.6;
      }

      rig.root.lookAt(this.camera.position.x, 0, this.camera.position.z);
    }
  }

  private updateZombies(dt: number, elapsed: number) {
    for (let i = this.zombies.length - 1; i >= 0; i--) {
      const z = this.zombies[i];
      const rig = z.rig;
      const pos = rig.root.position;

      if (z.dying) {
        z.deathTimer -= dt;
        const duration = z.type === 'boss' ? 1.55 : 0.95;
        const t = Math.max(0, Math.min(1, 1 - z.deathTimer / duration));
        // Realistic two-stage collapse: knee buckle first, then full torso sprawl flush with floor
        const buckle = Math.min(1, t * 2.2);
        const fall = Math.max(0, (t - 0.15) / 0.85);
        const easeFall = fall * fall * (3 - 2 * fall);

        rig.leftKnee.rotation.x = buckle * 1.15;
        rig.rightKnee.rotation.x = buckle * 0.95;
        rig.leftLeg.rotation.x = -buckle * 0.65;
        rig.rightLeg.rotation.x = -buckle * 0.45;
        rig.spineGroup.rotation.x = buckle * 0.38 - easeFall * 0.3;
        rig.leftArm.rotation.set(-buckle * 0.2, 0.3, 0.85 * easeFall);
        rig.rightArm.rotation.set(-buckle * 0.2, -0.3, -0.85 * easeFall);
        rig.leftElbow.rotation.x = -0.3 * (1 - easeFall);
        rig.rightElbow.rotation.x = -0.3 * (1 - easeFall);
        rig.jaw.rotation.x = 0.55;

        rig.bodyGroup.position.y = THREE.MathUtils.lerp(rig.basePelvisY, 0.2, easeFall);
        rig.root.rotation.x = -easeFall * (Math.PI * 0.46);
        pos.y = 0;

        if (z.deathTimer <= 0) {
          this.scene.remove(rig.root);
          this.zombies.splice(i, 1);
        }
        continue;
      }

      // Hit flash feedback
      if (z.hitFlashTimer > 0) {
        z.hitFlashTimer -= dt;
        for (const mat of rig.bodyMaterials) {
          mat.emissive.set('#ffffff');
          mat.emissiveIntensity = z.hitFlashTimer > 0 ? 0.65 : 0;
        }
      }
      if (z.staggerTimer > 0) z.staggerTimer -= dt;
      if (z.attackAnimTimer > 0) z.attackAnimTimer -= dt;

      // Health bar billboard
      if (rig.hpBarGroup.visible) {
        const ratio = Math.max(0.001, z.hp / z.maxHp);
        rig.hpBarFill.scale.x = ratio;
        rig.hpBarFill.position.x = -((1 - ratio) * (z.type === 'boss' ? 0.6 : 0.34));
        rig.hpBarGroup.lookAt(this.camera.position);
      }

      // Steering toward player with smart obstacle avoidance & separation
      const toPlayerX = this.playerX - pos.x;
      const toPlayerZ = this.playerZ - pos.z;
      const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);

      _vA.set(distToPlayer > 0.01 ? toPlayerX / distToPlayer : 0, 0, distToPlayer > 0.01 ? toPlayerZ / distToPlayer : 0);

      for (let j = 0; j < this.zombies.length; j++) {
        if (i === j || this.zombies[j].dying) continue;
        const other = this.zombies[j].rig.root.position;
        const sx = pos.x - other.x;
        const sz = pos.z - other.z;
        const sd = Math.hypot(sx, sz);
        if (sd < 1.3 && sd > 0.001) {
          _vA.x += (sx / sd) * (1.3 - sd) * 1.45;
          _vA.z += (sz / sd) * (1.3 - sd) * 1.45;
        }
      }

      const zRadius = z.type === 'boss' ? 0.95 : z.type === 'heavy' ? 0.6 : 0.42;
      this.applyObstacleAvoidance(pos, zRadius, _vA);
      _vA.normalize();

      // Advance position
      const speedMult = z.staggerTimer > 0 ? 0.16 : z.attackAnimTimer > 0.15 ? 0.3 : 1.0;
      if (distToPlayer > z.attackRange - 0.25) {
        pos.x += _vA.x * z.speed * speedMult * dt;
        pos.z += _vA.z * z.speed * speedMult * dt;
      }

      // Clamp strictly inside safe AR boundary
      const boundaryDist = Math.hypot(pos.x, pos.z);
      if (boundaryDist > SAFE_ARENA_RADIUS - 0.8) {
        pos.x = (pos.x / boundaryDist) * (SAFE_ARENA_RADIUS - 0.8);
        pos.z = (pos.z / boundaryDist) * (SAFE_ARENA_RADIUS - 0.8);
      }

      // Smoothly turn toward player
      const targetAngle = Math.atan2(toPlayerX, toPlayerZ);
      let deltaAngle = targetAngle - rig.root.rotation.y;
      while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
      while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;
      rig.root.rotation.y += deltaAngle * Math.min(1, dt * (z.type === 'fast' ? 8.5 : 5.5));

      // ---- Full Multi-Joint Skeletal Locomotion ----
      const freq = z.type === 'fast' ? 11.2 : z.type === 'boss' ? 3.5 : z.type === 'heavy' ? 4.4 : z.type === 'mutant' ? 6.8 : 5.6;
      z.walkPhase += dt * freq * (z.staggerTimer > 0 ? 0.3 : 1.0);
      const wp = z.walkPhase;
      const sinW = Math.sin(wp);
      const cosW = Math.cos(wp);

      const isFast = z.type === 'fast';
      const isHeavy = z.type === 'heavy' || z.type === 'boss';
      const stride = isFast ? 0.86 : isHeavy ? 0.42 : 0.56;
      const limpOffset = z.type === 'normal' ? Math.max(0, -sinW) * 0.16 : 0;

      // Pelvis vertical bounce + lateral weight shift
      const bob = Math.abs(sinW) * (isFast ? 0.065 : isHeavy ? 0.048 : 0.042);
      rig.bodyGroup.position.y = rig.basePelvisY - (isFast ? 0.08 : 0.025) + bob - limpOffset * 0.25;
      rig.bodyGroup.rotation.y = sinW * (isFast ? 0.14 : 0.09);
      rig.bodyGroup.rotation.z = cosW * (isHeavy ? 0.06 : 0.045) + (z.type === 'normal' ? 0.04 : 0);

      // Hip + Knee articulation (bend knee forward during swing phase)
      rig.leftLeg.rotation.x = sinW * stride;
      rig.rightLeg.rotation.x = -sinW * stride * (z.type === 'normal' ? 0.72 : 1.0);
      rig.leftKnee.rotation.x = Math.max(0.06, -cosW * (isFast ? 0.92 : 0.55) + 0.16);
      rig.rightKnee.rotation.x = Math.max(0.06, cosW * (isFast ? 0.92 : 0.55) + 0.16);

      // Spine hunch, counter-rotation & hit stagger snap
      const staggerBack = z.staggerTimer > 0 ? Math.sin((z.staggerTimer / 0.24) * Math.PI) * 0.38 : 0;
      const baseLean = isFast ? 0.46 : z.type === 'mutant' ? 0.28 : isHeavy ? 0.16 : 0.2;
      rig.spineGroup.rotation.x = baseLean - staggerBack;
      rig.spineGroup.rotation.y = -sinW * (isFast ? 0.18 : 0.12);
      rig.spineGroup.rotation.z = -cosW * (isHeavy ? 0.055 : 0.04);

      // Head tracks player with menacing tilt
      rig.headGroup.rotation.x = -baseLean * 0.58 + staggerBack * 0.65;
      rig.headGroup.rotation.y = Math.sin(wp * 0.5) * 0.12;
      rig.headGroup.rotation.z = (z.type === 'normal' || z.type === 'mutant' ? 0.12 : 0.04) * Math.sin(elapsed * 1.4 + i);

      // Arms: base chase pose vs lunging attack swipe
      if (z.attackAnimTimer > 0) {
        const at = 1 - z.attackAnimTimer / 0.48;
        const swing = Math.sin(at * Math.PI);
        rig.spineGroup.rotation.y += (at < 0.38 ? -0.35 : 0.42) * swing;
        rig.spineGroup.rotation.x += 0.26 * swing;
        rig.rightArm.rotation.set(-1.95 * swing - 0.5, -0.35 * swing, -0.25);
        rig.rightElbow.rotation.x = -0.35 - (1 - swing) * 0.8;
        rig.leftArm.rotation.set(-1.55 * swing - 0.35, 0.28 * swing, 0.22);
        rig.leftElbow.rotation.x = -0.42;
        rig.jaw.rotation.x = 0.62 * swing;
      } else {
        const lArmBase = isFast ? -0.85 : isHeavy ? -0.78 : -1.05;
        const rArmBase = isFast ? -0.9 : z.type === 'mutant' ? -0.72 : -1.12;
        rig.leftArm.rotation.set(
          lArmBase - sinW * (isFast ? 0.52 : 0.24) + staggerBack * 0.5,
          0.12,
          0.18 + Math.abs(sinW) * 0.08
        );
        rig.rightArm.rotation.set(
          rArmBase + sinW * (isFast ? 0.52 : 0.24) + staggerBack * 0.5,
          -0.12,
          -0.18 - Math.abs(sinW) * 0.08
        );
        rig.leftElbow.rotation.x = isFast ? -1.08 + sinW * 0.22 : -0.68 - cosW * 0.16;
        rig.rightElbow.rotation.x = isFast ? -1.08 - sinW * 0.22 : -0.74 + cosW * 0.16;
        rig.leftHand.rotation.x = 0.28 + Math.sin(wp) * 0.18;
        rig.rightHand.rotation.x = 0.28 - Math.sin(wp) * 0.18;
        rig.jaw.rotation.x = THREE.MathUtils.damp(
          rig.jaw.rotation.x,
          0.14 + Math.max(0, Math.sin(elapsed * 2.2 + i)) * (isFast ? 0.28 : 0.16),
          6,
          dt
        );
      }

      // Secondary fluttering motion on tattered garment strips
      for (let t = 0; t < rig.tatterMeshes.length; t++) {
        rig.tatterMeshes[t].rotation.x = (isFast ? 0.34 : 0.14) + Math.sin(wp + t * 1.1) * 0.14;
      }

      // Audio cues (footsteps + creepy growls)
      z.footstepTimer -= dt;
      if (z.footstepTimer <= 0 && distToPlayer < 16) {
        this.audio.playFootstep(isHeavy, distToPlayer);
        z.footstepTimer = isFast ? 0.26 : z.type === 'boss' ? 0.72 : 0.54;
      }
      z.growlTimer -= dt;
      if (z.growlTimer <= 0 && distToPlayer < 18) {
        this.audio.playZombieGrowl(z.type, distToPlayer);
        z.growlTimer = z.type === 'boss' ? 4.2 : 3.5 + Math.random() * 4.5;
      }

      // Mutant special bio-spit attack
      if (z.type === 'mutant' && distToPlayer > 4.2 && distToPlayer < 14) {
        z.abilityTimer -= dt;
        if (z.abilityTimer <= 0) {
          z.abilityTimer = 4.6;
          rig.jaw.rotation.x = 0.65;
          const mouthPos = pos.clone().add(_vB.set(0, 1.95, 0));
          this.spawnEnemyProjectile(mouthPos, this.camera.position.clone(), '#22c55e', 9.5, 10);
        }
      }

      // Boss special shockwave stomp
      if (z.type === 'boss') {
        if (z.abilityLabelTimer > 0) {
          z.abilityLabelTimer -= dt;
          if (z.abilityLabelTimer <= 0) z.activeAbilityLabel = null;
        }
        if (rig.coreMesh) {
          rig.coreMesh.rotation.y += dt * (1.8 + z.stage);
        }
        z.abilityTimer -= dt;
        if (z.abilityTimer <= 0) {
          z.abilityTimer = z.stage === 3 ? 4.4 : 6.2;
          z.shockwaveTimer = 0.85;
          z.activeAbilityLabel = z.stage >= 2 ? 'Seismic Shockwave' : 'Ground Slam';
          z.abilityLabelTimer = 1.6;
          this.audio.playBossIntro();
          if (distToPlayer < 8.5) {
            this.damagePlayer(14);
          }
        }
        if (z.shockwaveTimer > 0 && rig.shockwaveRing) {
          z.shockwaveTimer -= dt;
          const t = 1 - z.shockwaveTimer / 0.85;
          rig.shockwaveRing.scale.setScalar(1 + t * 5.8);
          (rig.shockwaveRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.75;
        } else if (rig.shockwaveRing) {
          (rig.shockwaveRing.material as THREE.MeshBasicMaterial).opacity = 0;
        }
      }

      // Melee attack trigger
      z.attackTimer -= dt;
      if (distToPlayer <= z.attackRange && z.attackTimer <= 0) {
        z.attackTimer = z.attackCooldown;
        z.attackAnimTimer = 0.48;
        this.damagePlayer(z.damage);
      }
    }
  }

  private updateDrones(dt: number, elapsed: number) {
    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      const isBoss = !d.isAlly && d.droneType === 'boss_drone';
      if (d.dying) {
        d.deathTimer -= dt;
        d.rig.root.position.y -= dt * (isBoss ? 2.4 : 4.5);
        d.rig.chassis.rotation.z += dt * 7.5;
        d.rig.chassis.rotation.x += dt * 2.8;
        if (Math.random() < 0.25) {
          this.spawnHitParticles(d.rig.root.position.clone(), false, isBoss, '#fb923c');
        }
        if (d.deathTimer <= 0) {
          this.scene.remove(d.rig.root);
          this.drones.splice(i, 1);
        }
        continue;
      }

      // Spin ducted turbines & Boss Drone shield ring
      for (const r of d.rig.rotors) r.rotation.y += dt * (isBoss ? 22 : 30);
      if (d.rig.shieldRing) {
        d.rig.shieldRing.rotation.z += dt * (1.2 + d.stage * 0.6);
        d.rig.shieldRing.rotation.x = Math.PI / 2 + Math.sin(elapsed * 2.2) * 0.14;
      }

      // Hit flash feedback on accent glow
      if (d.hitFlashTimer > 0) {
        d.hitFlashTimer -= dt;
        d.rig.accentMat.emissive.set('#ffffff');
        d.rig.accentMat.emissiveIntensity = d.hitFlashTimer > 0 ? 3.2 : 2.1;
      } else if (d.attackCharge > 0) {
        d.rig.accentMat.emissive.set(d.baseAccentHex);
        d.rig.accentMat.emissiveIntensity = 2.1 + Math.sin(elapsed * 28) * 1.4;
      } else {
        d.rig.accentMat.emissive.set(d.baseAccentHex);
        d.rig.accentMat.emissiveIntensity = 2.1;
      }

      if (d.abilityLabelTimer > 0) {
        d.abilityLabelTimer -= dt;
        if (d.abilityLabelTimer <= 0) d.activeAbilityLabel = null;
      }

      // Intelligent strafing, direction reversal & player-tracking flight AI
      d.strafeTimer -= dt;
      if (d.strafeTimer <= 0) {
        d.strafeDir = d.strafeDir === 1 ? -1 : 1;
        d.strafeTimer = d.droneType === 'scout' ? 1.8 + Math.random() * 2.0 : 2.8 + Math.random() * 3.2;
      }
      d.orbitAngle += dt * d.moveSpeed * d.strafeDir;

      const anchorX = this.playerX;
      const anchorZ = this.playerZ;
      const radiusBob = d.droneType === 'scout' ? Math.sin(elapsed * 1.8 + i) * 1.3 : Math.sin(elapsed * 0.9 + i) * 0.65;
      const desiredX = THREE.MathUtils.clamp(
        anchorX + Math.cos(d.orbitAngle) * (d.orbitRadius + radiusBob),
        -SAFE_ARENA_RADIUS + 1.4,
        SAFE_ARENA_RADIUS - 1.4
      );
      const desiredZ = THREE.MathUtils.clamp(
        anchorZ + Math.sin(d.orbitAngle) * (d.orbitRadius + radiusBob),
        -SAFE_ARENA_RADIUS + 1.4,
        SAFE_ARENA_RADIUS - 1.4
      );
      const desiredY = d.altitude + Math.sin(elapsed * (d.droneType === 'scout' ? 3.2 : 1.9) + i) * 0.34;

      d.rig.root.position.x = THREE.MathUtils.damp(d.rig.root.position.x, desiredX, isBoss ? 1.6 : 2.8, dt);
      d.rig.root.position.z = THREE.MathUtils.damp(d.rig.root.position.z, desiredZ, isBoss ? 1.6 : 2.8, dt);
      d.rig.root.position.y = THREE.MathUtils.damp(d.rig.root.position.y, desiredY, 3.0, dt);

      const barHalf = isBoss ? 0.855 : d.droneType === 'heavy' ? 0.47 : 0.36;
      const ratio = Math.max(0.001, d.hp / d.maxHp);
      d.rig.hpBarFill.scale.x = ratio;
      d.rig.hpBarFill.position.x = -((1 - ratio) * barHalf);
      d.rig.hpBarGroup.lookAt(this.camera.position);

      d.fireTimer -= dt;
      if (d.isAlly) {
        const targetZombie = this.zombies.find((z) => !z.dying);
        if (targetZombie) {
          d.rig.chassis.lookAt(targetZombie.rig.root.position.x, 1.4, targetZombie.rig.root.position.z);
          if (d.fireTimer <= 0) {
            d.fireTimer = 1.1;
            const aimPt = targetZombie.rig.root.position.clone().add(_vB.set(0, 1.4, 0));
            this.spawnTracer(d.rig.root.position.clone(), aimPt, '#14b8a6');
            this.damageZombie(targetZombie.id, 30, false, aimPt);
          }
        }
      } else {
        const zombieTarget = this.mode === 'drone_vs_zombie' ? this.zombies.find((z) => !z.dying) : undefined;
        if (zombieTarget) {
          d.rig.chassis.lookAt(zombieTarget.rig.root.position.x, 1.3, zombieTarget.rig.root.position.z);
          if (d.fireTimer <= 0) {
            d.fireTimer = d.fireRate;
            const aimPt = zombieTarget.rig.root.position.clone().add(_vB.set(0, 1.3, 0));
            this.spawnTracer(d.rig.root.position.clone(), aimPt, d.baseAccentHex);
            this.damageZombie(zombieTarget.id, 22, false, aimPt);
          }
        } else {
          d.rig.chassis.lookAt(this.camera.position);
          d.attackCharge = d.fireTimer < 0.45 ? 1 : 0;
          if (d.fireTimer <= 0) {
            d.attackCharge = 0;
            d.fireTimer = Math.max(isBoss ? 1.05 : 1.25, d.fireRate - this.wave * 0.08);
            this.audio.playDroneFire(isBoss);
            const from = d.rig.root.position.clone();
            const target = this.camera.position.clone();
            if (isBoss) {
              // Boss Dreadnought fires twin spread plasma bolts
              const rightOffset = new THREE.Vector3(0.65, -0.2, 0).applyQuaternion(d.rig.chassis.quaternion);
              this.spawnEnemyProjectile(from.clone().add(rightOffset), target, '#ff2a55', 14.5, d.damage);
              this.spawnEnemyProjectile(from.clone().sub(rightOffset), target, '#ff2a55', 14.5, d.damage);
            } else {
              this.spawnEnemyProjectile(from, target, d.baseAccentHex, d.droneType === 'scout' ? 14.5 : 12.5, d.damage);
            }
          }
        }
      }
    }
  }

  private updateEffects(dt: number) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      const obj = t.mesh as THREE.Mesh;
      if (obj.material && !Array.isArray(obj.material)) {
        (obj.material as THREE.Material & { opacity: number }).opacity = Math.max(0, t.life / t.maxLife);
      }
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        obj.geometry?.dispose?.();
        if (obj.material && !Array.isArray(obj.material)) obj.material.dispose?.();
        this.tracers.splice(i, 1);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= 12 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      const s = Math.max(0.01, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.mesh.position.addScaledVector(pr.vel, dt);
      if (pr.fromEnemy && pr.mesh.position.distanceTo(this.camera.position) < 0.85) {
        this.damagePlayer(pr.damage);
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }
      if (pr.life <= 0 || pr.mesh.position.y < 0.05) {
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private emitHud() {
    const aliveZombies = this.zombies.filter((z) => !z.dying);
    const activeBoss = aliveZombies.find((z) => z.type === 'boss');
    const activeBossDrone = this.drones.find((d) => !d.isAlly && !d.dying && d.droneType === 'boss_drone');
    const boss: BossHudState | null = activeBoss
      ? {
          name: activeBoss.stage === 3 ? 'Siege Colossus · Overdrive' : activeBoss.stage === 2 ? 'Siege Colossus · Breached' : 'Siege Colossus',
          hp: activeBoss.hp,
          maxHp: activeBoss.maxHp,
          stage: activeBoss.stage,
          abilityLabel: activeBoss.activeAbilityLabel,
        }
      : activeBossDrone
        ? {
            name:
              activeBossDrone.stage === 3
                ? 'Dreadnought Drone · Overdrive'
                : activeBossDrone.stage === 2
                  ? 'Dreadnought Drone · Shield Surge'
                  : 'Dreadnought Boss Drone',
            hp: activeBossDrone.hp,
            maxHp: activeBossDrone.maxHp,
            stage: activeBossDrone.stage,
            abilityLabel: activeBossDrone.activeAbilityLabel,
          }
        : null;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      wave: this.wave,
      score: this.score,
      kills: this.kills,
      headshots: this.headshots,
      combo: this.combo,
      coinsEarned: this.coinsEarned,
      xpEarned: this.xpEarned,
      health: this.health,
      maxHealth: this.maxHealth,
      enemiesRemaining: aliveZombies.length + this.pendingSpawns.length,
      dronesRemaining: this.drones.filter((d) => !d.isAlly && !d.dying).length,
      alliedDronesActive: this.drones.filter((d) => d.isAlly && !d.dying).length,
      weaponId: this.weapon.id,
      ammo: this.ammo,
      magSize: this.weapon.magSize,
      reloading: this.reloading,
      reloadProgress: this.reloading
        ? Math.min(1, Math.max(0, 1 - this.reloadTimer / Math.max(0.26, this.activeReloadDuration)))
        : 0,
      hitmarkerKind: this.hitmarkerKind,
      damageFlash: this.damageFlash,
      boss,
      bossIntroTitle: this.bossIntroTitle,
      arActive: this.arActive,
      arStatus: this.arStatus,
      obstacleCount: this.obstacles.length,
      waveBanner: this.waveBanner,
      pointerLocked: this.pointerLocked,
      spreadFactor: this.weapon.spread * 100 + this.recoilOffset * 40,
      bossesDefeated: this.bossesDefeated,
      teammates: this.teammates,
      roomCode: this.roomCode,
      roomChat: this.roomChat,
    });
  }

  // ---- Input Binding ----
  private onResize = () => {
    const w = Math.max(280, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.updateCameraFov(w, h);
    this.renderer.setSize(w, h);
  };

  private onKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);
    if (this.phase === 'playing') {
      if (e.code === 'KeyR') this.triggerReload();
      if (e.code === 'Space') {
        e.preventDefault();
        this.fireShot(false);
      }
      if (e.code === 'KeyB') this.placeArObstacle();
      const idx = [
        'Digit1',
        'Digit2',
        'Digit3',
        'Digit4',
        'Digit5',
        'Digit6',
        'Digit7',
        'Digit8',
        'Digit9',
      ].indexOf(e.code);
      if (idx >= 0) {
        const wId = QUICK_SLOT_WEAPON_IDS[idx];
        if (wId) {
          this.equipWeapon(wId);
        }
      }
    }
    if (e.code === 'Escape' && (this.phase === 'playing' || this.phase === 'paused')) {
      this.togglePause();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onPointerDown = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    this.audio.unlock();
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.aimNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.aimNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.lookPointerId = e.pointerId;
    this.isDraggingLook = true;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.lastPointerPos = { x: e.clientX, y: e.clientY };
    this.pointerMovedDist = 0;

    if (this.pointerLocked || this.weapon.auto) {
      this.isFiringHeld = true;
      this.fireShot(!this.pointerLocked);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.phase !== 'playing') return;
    const sens = 0.0034 * this.settings.sensitivity;
    if (this.pointerLocked) {
      this.yaw -= e.movementX * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens, -0.58, 0.72);
      return;
    }

    if (this.lookPointerId !== null && e.pointerId !== this.lookPointerId) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.aimNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.aimNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    if (this.isDraggingLook) {
      const dx = e.clientX - this.lastPointerPos.x;
      const dy = e.clientY - this.lastPointerPos.y;
      this.pointerMovedDist += Math.hypot(dx, dy);
      this.yaw -= dx * sens * 1.15;
      this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * 1.15, -0.58, 0.72);
      this.lastPointerPos = { x: e.clientX, y: e.clientY };
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.lookPointerId !== null && e.pointerId !== this.lookPointerId) return;
    if (this.phase === 'playing' && !this.pointerLocked && this.isDraggingLook) {
      if (this.pointerMovedDist < 10 && !this.weapon.auto) {
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.aimNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.aimNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        this.fireShot(true);
      }
    }
    this.lookPointerId = null;
    this.isDraggingLook = false;
    this.isFiringHeld = false;
  };

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.onResize());
      this.resizeObserver.observe(this.container);
    }
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    if (this.arStream) {
      this.arStream.getTracks().forEach((t) => t.stop());
    }
    this.clearEntities();
    this.audio.dispose();
    this.renderer.dispose();
    if (el.parentNode) el.parentNode.removeChild(el);
  }
}
