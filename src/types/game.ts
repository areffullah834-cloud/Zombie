export type GameMode =
  | 'survival'
  | 'endless'
  | 'boss_challenge'
  | 'drone_battle'
  | 'drone_vs_zombie'
  | 'multiplayer'
  | 'coop';

export type ZombieType = 'normal' | 'fast' | 'heavy' | 'mutant' | 'boss';

export type DroneType = 'scout' | 'striker' | 'heavy' | 'boss_drone';

export type EnvironmentId = 'courtyard' | 'biohazard_lab' | 'night_street' | 'warehouse';

export type ZombieSkinId = 'classic' | 'frostbite' | 'hazmat' | 'scorched';

export type WeaponCategory =
  | 'pistols'
  | 'smg'
  | 'assault_rifles'
  | 'shotguns'
  | 'snipers'
  | 'machine_guns'
  | 'sci_fi'
  | 'special';

export type WeaponFinish =
  | 'gunmetal'
  | 'polymer'
  | 'tan_fde'
  | 'walnut'
  | 'carbon'
  | 'chrome'
  | 'titanium'
  | 'olive'
  | 'crimson'
  | 'sci_fi';

export type WeaponEffectType =
  | 'ballistic'
  | 'heavy_ballistic'
  | 'laser'
  | 'plasma'
  | 'electric'
  | 'ice'
  | 'fire'
  | 'photon'
  | 'alien'
  | 'rail';

export type WeaponAudioProfile =
  | 'pistol'
  | 'deagle'
  | 'revolver'
  | 'smg'
  | 'rifle'
  | 'ak'
  | 'shotgun'
  | 'heavy_shotgun'
  | 'sniper'
  | 'heavy_sniper'
  | 'lmg'
  | 'laser'
  | 'plasma'
  | 'energy_cannon'
  | 'electric'
  | 'ice'
  | 'fire'
  | 'photon'
  | 'alien'
  | 'experimental';

export type WeaponArchetype =
  | 'm9'
  | 'deagle'
  | 'glock'
  | 'revolver'
  | 'tac_pistol'
  | 'burst_pistol'
  | 'vector'
  | 'mp5'
  | 'uzi'
  | 'p90'
  | 'compact_smg'
  | 'ak47'
  | 'm4a1'
  | 'scar'
  | 'aug'
  | 'famas'
  | 'adv_rifle'
  | 'pump_shotgun'
  | 'double_barrel'
  | 'tac_shotgun'
  | 'combat_shotgun'
  | 'heavy_shotgun'
  | 'bolt_sniper'
  | 'tac_sniper'
  | 'heavy_sniper'
  | 'precision_rifle'
  | 'lmg'
  | 'hmg'
  | 'compact_lmg'
  | 'laser_rifle'
  | 'plasma_blaster'
  | 'energy_cannon'
  | 'electric_rifle'
  | 'ice_blaster'
  | 'fire_blaster'
  | 'photon_gun'
  | 'helios_rifle'
  | 'rail_carbine'
  | 'flame_blaster'
  | 'freeze_gun'
  | 'alien_blaster'
  | 'experimental_rifle';

export type WeaponId = WeaponArchetype;

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  category: WeaponCategory;
  role: string;
  archetype: WeaponArchetype;
  finish: WeaponFinish;
  effectType: WeaponEffectType;
  audioProfile: WeaponAudioProfile;
  damage: number;
  headshotMultiplier: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number; // seconds
  spread: number;
  pellets: number;
  range: number;
  recoil: number;
  auto: boolean;
  price: number; // Always 0 — all weapons permanently unlocked
  color: string;
  accentColor: string;
  muzzleColor: string;
  tracerSpeed: number;
  tracerWidth: number;
  muzzleScale: number;
  description: string;
}

export interface EnvironmentDef {
  id: EnvironmentId;
  name: string;
  subtitle: string;
  price: number;
  fogColor: string;
  fogDensity: number;
  skyTop: string;
  skyBottom: string;
  keyColor: string;
  keyIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  accentHex: string;
  previewImage?: string;
}

export interface ZombieSkinDef {
  id: ZombieSkinId;
  name: string;
  subtitle: string;
  price: number;
  skinColor: string;
  fleshColor: string;
  clothColor: string;
  eyeColor: string;
  armorColor: string;
  veinColor: string;
}

export interface MissionDef {
  id: string;
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardXp: number;
  metric: 'kills' | 'headshots' | 'waves' | 'fast_kills' | 'boss_kills' | 'drone_kills';
  claimed: boolean;
}

export interface GameSettings {
  bloodFree: boolean;
  lowIntensity: boolean;
  sfxVolume: number;
  musicVolume: number;
  sensitivity: number;
  reloadSpeed: number; // multiplier: 1.0x - 2.5x
  autoFireOnTarget: boolean;
  arCameraPreferred: boolean;
  pointerLockPreferred: boolean;
}

export interface PlayerProfile {
  callsign: string;
  coins: number;
  xp: number;
  level: number;
  totalKills: number;
  bossesDefeated: number;
  highestWave: number;
  bestScore: number;
  unlockedWeapons: WeaponId[];
  unlockedEnvironments: EnvironmentId[];
  unlockedSkins: ZombieSkinId[];
  equippedWeapon: WeaponId;
  equippedEnvironment: EnvironmentId;
  equippedSkin: ZombieSkinId;
  missionsDate: string;
  missions: MissionDef[];
  settings: GameSettings;
}

export interface LeaderboardEntry {
  id: string;
  playerName: string;
  mode: GameMode;
  wave: number;
  score: number;
  kills: number;
  bossesDefeated: number;
  timestamp: string;
}

export interface FloatingDamageEvent {
  id: number;
  x: number; // viewport px
  y: number; // viewport px
  amount: number;
  isHeadshot: boolean;
  isKill: boolean;
}

export interface BossHudState {
  name: string;
  hp: number;
  maxHp: number;
  stage: 1 | 2 | 3;
  abilityLabel: string | null;
}

export interface HudSnapshot {
  phase: 'lobby' | 'playing' | 'paused' | 'wave_clear' | 'boss_intro' | 'gameover' | 'victory';
  mode: GameMode;
  wave: number;
  score: number;
  kills: number;
  headshots: number;
  combo: number;
  coinsEarned: number;
  xpEarned: number;
  health: number;
  maxHealth: number;
  enemiesRemaining: number;
  dronesRemaining: number;
  alliedDronesActive: number;
  weaponId: WeaponId;
  ammo: number;
  magSize: number;
  reloading: boolean;
  reloadProgress: number;
  hitmarkerKind: 'none' | 'hit' | 'headshot' | 'kill';
  damageFlash: number;
  boss: BossHudState | null;
  bossIntroTitle: string | null;
  arActive: boolean;
  arStatus: 'off' | 'requesting' | 'active' | 'unavailable';
  obstacleCount: number;
  waveBanner: string | null;
  pointerLocked: boolean;
  spreadFactor: number;
  bossesDefeated: number;
  teammates: RemotePlayerSummary[];
  roomCode: string | null;
  roomChat: { id: string; sender: string; text: string; ts: number }[];
}

export interface RemotePlayerSummary {
  id: string;
  name: string;
  score: number;
  kills: number;
  health: number;
  isHost: boolean;
  ready?: boolean;
  x: number;
  z: number;
  yaw: number;
}

export interface MultiplayerRoomInfo {
  code: string;
  name: string;
  mode: 'multiplayer' | 'coop';
  isPrivate: boolean;
  status: 'waiting' | 'playing';
  wave: number;
  playerCount: number;
  maxPlayers: number;
  players: RemotePlayerSummary[];
}

export interface NetworkEnemyState {
  id: string;
  type: ZombieType;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  stage: 1 | 2 | 3;
}
