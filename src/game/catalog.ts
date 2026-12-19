import { DroneType, EnvironmentDef, MissionDef, ZombieSkinDef, ZombieType } from '../types/game';
export { ALL_WEAPON_IDS, getWeaponById, QUICK_SLOT_WEAPON_IDS, WEAPON_CATEGORIES, WEAPONS } from './weaponCatalog';

export const ENVIRONMENTS: EnvironmentDef[] = [
  {
    id: 'courtyard',
    name: 'Quarantine Courtyard',
    subtitle: 'Foggy urban perimeter · Amber sodium lamps',
    price: 0,
    fogColor: '#10151d',
    fogDensity: 0.034,
    skyTop: '#0b1019',
    skyBottom: '#1c2430',
    keyColor: '#ffd29d',
    keyIntensity: 2.1,
    hemiSky: '#6e86a8',
    hemiGround: '#1a1f24',
    hemiIntensity: 0.85,
    rimColor: '#5eead4',
    accentHex: '#f59e0b',
    previewImage: '/src/assets/images/zombie_survival_banner_1797689544477.jpg',
  },
  {
    id: 'biohazard_lab',
    name: 'Biohazard Lab',
    subtitle: 'Underground containment · Emergency teal lighting',
    price: 450,
    fogColor: '#0b171b',
    fogDensity: 0.038,
    skyTop: '#071115',
    skyBottom: '#132a30',
    keyColor: '#a7f3d0',
    keyIntensity: 1.9,
    hemiSky: '#5eead4',
    hemiGround: '#0e171a',
    hemiIntensity: 0.9,
    rimColor: '#38bdf8',
    accentHex: '#14b8a6',
    previewImage: '/src/assets/images/env_biohazard_lab_1797689546141.jpg',
  },
  {
    id: 'night_street',
    name: 'Sector 04 Dusk',
    subtitle: 'Ruined concrete plaza · Steel-blue twilight',
    price: 700,
    fogColor: '#141923',
    fogDensity: 0.03,
    skyTop: '#0d1422',
    skyBottom: '#2a3345',
    keyColor: '#cbd5e1',
    keyIntensity: 2.0,
    hemiSky: '#94a3b8',
    hemiGround: '#1e1b18',
    hemiIntensity: 0.95,
    rimColor: '#f59e0b',
    accentHex: '#fb923c',
    previewImage: '/src/assets/images/drone_battle_banner_1797689544377.jpg',
  },
  {
    id: 'warehouse',
    name: 'Cargo Foundry',
    subtitle: 'Heavy industrial bay · Tungsten work lamps',
    price: 950,
    fogColor: '#161210',
    fogDensity: 0.036,
    skyTop: '#0f0c0b',
    skyBottom: '#281f1b',
    keyColor: '#ffbe7b',
    keyIntensity: 2.35,
    hemiSky: '#7c6f64',
    hemiGround: '#181210',
    hemiIntensity: 0.8,
    rimColor: '#ef4444',
    accentHex: '#ef4444',
    previewImage: '/src/assets/images/boss_arena_banner_1797689545775.jpg',
  },
];

export const ZOMBIE_SKINS: ZombieSkinDef[] = [
  {
    id: 'classic',
    name: 'Infected Classic',
    subtitle: 'Pale necrotic tone · Torn street fatigues',
    price: 0,
    skinColor: '#7f8c79',
    fleshColor: '#5c2b29',
    clothColor: '#2d333b',
    eyeColor: '#facc15',
    armorColor: '#3f444a',
    veinColor: '#ef4444',
  },
  {
    id: 'frostbite',
    name: 'Frostbite Cadaver',
    subtitle: 'Glacial slate skin · Cryo fissure glow',
    price: 350,
    skinColor: '#7f99a8',
    fleshColor: '#304959',
    clothColor: '#1f2933',
    eyeColor: '#38bdf8',
    armorColor: '#4b5563',
    veinColor: '#67e8f9',
  },
  {
    id: 'hazmat',
    name: 'Bio-Hazard Hazmat',
    subtitle: 'Contaminated yellow suit · Toxic amber eyes',
    price: 550,
    skinColor: '#6f8564',
    fleshColor: '#365314',
    clothColor: '#a16207',
    eyeColor: '#84cc16',
    armorColor: '#292524',
    veinColor: '#4ade80',
  },
  {
    id: 'scorched',
    name: 'Scorched Iron',
    subtitle: 'Charred volcanic hide · Molten ember veins',
    price: 800,
    skinColor: '#4a4341',
    fleshColor: '#7f1d1d',
    clothColor: '#1f1c1b',
    eyeColor: '#fb923c',
    armorColor: '#2c2523',
    veinColor: '#f97316',
  },
];

export interface WaveSpawnPlan {
  type: ZombieType;
  delay: number;
}

export function buildWavePlan(
  wave: number,
  mode: string
): { zombies: WaveSpawnPlan[]; drones: number; droneTypes: DroneType[]; allies: number } {
  const zombies: WaveSpawnPlan[] = [];
  if (mode === 'drone_battle') {
    const droneTypes: DroneType[] = [];
    if (wave === 1) {
      droneTypes.push('scout', 'scout', 'scout', 'striker');
    } else if (wave === 2) {
      droneTypes.push('scout', 'scout', 'striker', 'striker', 'heavy');
    } else if (wave % 3 === 0) {
      droneTypes.push('boss_drone');
      const escorts = Math.min(6, 2 + Math.floor(wave / 2));
      for (let i = 0; i < escorts; i++) {
        droneTypes.push(i % 3 === 0 ? 'heavy' : i % 2 === 0 ? 'striker' : 'scout');
      }
    } else {
      const count = Math.min(12, 4 + wave * 2);
      for (let i = 0; i < count; i++) {
        const r = Math.random();
        if (wave >= 4 && r < 0.28) droneTypes.push('heavy');
        else if (r < 0.65) droneTypes.push('striker');
        else droneTypes.push('scout');
      }
    }
    return {
      zombies: [],
      drones: droneTypes.length,
      droneTypes,
      allies: 0,
    };
  }

  if (mode === 'boss_challenge') {
    zombies.push({ type: 'boss', delay: 0.4 });
    const support = Math.min(8, 2 + wave);
    for (let i = 0; i < support; i++) {
      zombies.push({
        type: i % 3 === 0 ? 'mutant' : i % 2 === 0 ? 'fast' : 'normal',
        delay: 2.8 + i * 1.4,
      });
    }
    return { zombies, drones: 0, droneTypes: [], allies: 0 };
  }

  if (mode === 'drone_vs_zombie') {
    const count = Math.min(16, 4 + wave * 2);
    for (let i = 0; i < count; i++) {
      const r = Math.random();
      const type: ZombieType =
        wave >= 5 && r < 0.16 ? 'mutant' : wave >= 3 && r < 0.34 ? 'heavy' : wave >= 2 && r < 0.62 ? 'fast' : 'normal';
      zombies.push({ type, delay: i * 0.75 });
    }
    if (wave % 5 === 0) zombies.push({ type: 'boss', delay: 2.0 });
    const droneCount = Math.min(5, 1 + Math.floor(wave / 2));
    const droneTypes: DroneType[] = Array.from({ length: droneCount }, (_, i) =>
      wave >= 4 && i === 0 ? 'heavy' : i % 2 === 0 ? 'scout' : 'striker'
    );
    return {
      zombies,
      drones: droneTypes.length,
      droneTypes,
      allies: 2,
    };
  }

  // Standard Survival & Endless
  const speedScale = mode === 'endless' ? 0.65 : 1.0;
  if (wave === 1) {
    for (let i = 0; i < 3; i++) zombies.push({ type: 'normal', delay: i * 1.15 * speedScale });
  } else if (wave === 2) {
    for (let i = 0; i < 5; i++) zombies.push({ type: 'normal', delay: i * 0.95 * speedScale });
  } else if (wave === 3) {
    for (let i = 0; i < 8; i++) zombies.push({ type: 'normal', delay: i * 0.8 * speedScale });
  } else if (wave === 4) {
    for (let i = 0; i < 6; i++) zombies.push({ type: 'normal', delay: i * 0.75 * speedScale });
    for (let i = 0; i < 3; i++) zombies.push({ type: 'fast', delay: (1.8 + i * 1.2) * speedScale });
  } else if (wave === 5) {
    for (let i = 0; i < 5; i++) zombies.push({ type: 'normal', delay: i * 0.7 * speedScale });
    for (let i = 0; i < 3; i++) zombies.push({ type: 'fast', delay: (1.4 + i * 1.1) * speedScale });
    for (let i = 0; i < 2; i++) zombies.push({ type: 'heavy', delay: (2.8 + i * 2.1) * speedScale });
  } else if (wave % 10 === 0) {
    const bosses = Math.min(2, Math.floor(wave / 10));
    for (let b = 0; b < bosses; b++) {
      zombies.push({ type: 'boss', delay: 0.4 + b * 5.0 });
    }
    const escort = Math.min(10, 4 + Math.floor(wave / 3));
    for (let i = 0; i < escort; i++) {
      zombies.push({
        type: i % 3 === 0 ? 'mutant' : i % 2 === 0 ? 'fast' : 'normal',
        delay: (2.4 + i * 1.0) * speedScale,
      });
    }
  } else {
    const total = Math.min(24, (mode === 'endless' ? 6 : 4) + wave * 2);
    for (let i = 0; i < total; i++) {
      const r = Math.random();
      let type: ZombieType = 'normal';
      if (wave >= 7 && r < 0.16) type = 'mutant';
      else if (wave >= 5 && r < 0.34) type = 'heavy';
      else if (wave >= 4 && r < 0.62) type = 'fast';
      zombies.push({ type, delay: i * Math.max(0.32, 0.78 - wave * 0.025) * speedScale });
    }
  }

  return { zombies, drones: 0, droneTypes: [], allies: 0 };
}

export function generateDailyMissions(dateKey: string): MissionDef[] {
  return [
    {
      id: `m_kills_${dateKey}`,
      title: 'Eliminate 25 infected',
      target: 25,
      progress: 0,
      rewardCoins: 180,
      rewardXp: 240,
      metric: 'kills',
      claimed: false,
    },
    {
      id: `m_head_${dateKey}`,
      title: 'Land 10 headshots',
      target: 10,
      progress: 0,
      rewardCoins: 220,
      rewardXp: 280,
      metric: 'headshots',
      claimed: false,
    },
    {
      id: `m_fast_${dateKey}`,
      title: 'Stop 6 fast zombies',
      target: 6,
      progress: 0,
      rewardCoins: 200,
      rewardXp: 260,
      metric: 'fast_kills',
      claimed: false,
    },
    {
      id: `m_waves_${dateKey}`,
      title: 'Clear 4 survival waves',
      target: 4,
      progress: 0,
      rewardCoins: 260,
      rewardXp: 320,
      metric: 'waves',
      claimed: false,
    },
    {
      id: `m_drones_${dateKey}`,
      title: 'Down 5 combat drones',
      target: 5,
      progress: 0,
      rewardCoins: 240,
      rewardXp: 300,
      metric: 'drone_kills',
      claimed: false,
    },
    {
      id: `m_boss_${dateKey}`,
      title: 'Defeat 1 Boss Zombie',
      target: 1,
      progress: 0,
      rewardCoins: 500,
      rewardXp: 650,
      metric: 'boss_kills',
      claimed: false,
    },
  ];
}
