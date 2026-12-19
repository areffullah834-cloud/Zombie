import { PlayerProfile, WeaponId } from '../types/game';
import { ALL_WEAPON_IDS, generateDailyMissions, WEAPONS } from './catalog';

const STORAGE_KEY = 'dead_sector_ar_profile_v1';

const LEGACY_WEAPON_MAP: Record<string, WeaponId> = {
  pistol: 'm9',
  shotgun: 'pump_shotgun',
  smg: 'vector',
  pulse_rifle: 'm4a1',
  rail_cannon: 'helios_rifle',
};

function sanitizeWeaponId(raw?: string): WeaponId {
  if (!raw) return 'm9';
  if (WEAPONS.some((w) => w.id === raw)) return raw as WeaponId;
  return LEGACY_WEAPON_MAP[raw] ?? 'm9';
}

export function getTodayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function createDefaultProfile(): PlayerProfile {
  const dateKey = getTodayKey();
  return {
    callsign: 'Survivor-01',
    coins: 400,
    xp: 0,
    level: 1,
    totalKills: 0,
    bossesDefeated: 0,
    highestWave: 0,
    bestScore: 0,
    // Every weapon in the 42-weapon collection is unlocked permanently from the beginning
    unlockedWeapons: [...ALL_WEAPON_IDS],
    unlockedEnvironments: ['courtyard'],
    unlockedSkins: ['classic'],
    equippedWeapon: 'm4a1',
    equippedEnvironment: 'courtyard',
    equippedSkin: 'classic',
    missionsDate: dateKey,
    missions: generateDailyMissions(dateKey),
    settings: {
      bloodFree: false,
      lowIntensity: false,
      sfxVolume: 0.75,
      musicVolume: 0.35,
      sensitivity: 1.0,
      reloadSpeed: 1.5,
      autoFireOnTarget: false,
      arCameraPreferred: false,
      pointerLockPreferred: false,
    },
  };
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProfile();
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    const defaults = createDefaultProfile();
    const today = getTodayKey();
    const missions =
      parsed.missionsDate === today && Array.isArray(parsed.missions) && parsed.missions.length > 0
        ? parsed.missions
        : generateDailyMissions(today);
    return {
      ...defaults,
      ...parsed,
      // Always guarantee all 42 weapons remain unlocked with zero restrictions
      unlockedWeapons: [...ALL_WEAPON_IDS],
      equippedWeapon: sanitizeWeaponId(parsed.equippedWeapon),
      missionsDate: today,
      missions,
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
        reloadSpeed:
          typeof parsed.settings?.reloadSpeed === 'number' && Number.isFinite(parsed.settings.reloadSpeed)
            ? Math.max(0.8, Math.min(2.5, parsed.settings.reloadSpeed))
            : defaults.settings.reloadSpeed,
      },
    };
  } catch {
    return createDefaultProfile();
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...profile, unlockedWeapons: [...ALL_WEAPON_IDS] }));
  } catch {
    // Ignore storage quota issues
  }
}

export function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.sqrt(Math.max(0, xp) / 140)) + 1);
}
