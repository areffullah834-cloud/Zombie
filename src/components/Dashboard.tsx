import { useState } from 'react';
import {
  Camera,
  Crosshair,
  Play,
  Shield,
  SlidersHorizontal,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  EnvironmentId,
  GameMode,
  GameSettings,
  LeaderboardEntry,
  PlayerProfile,
  WeaponId,
  ZombieSkinId,
} from '../types/game';
import { ENVIRONMENTS, ZOMBIE_SKINS } from '../game/catalog';
import { WeaponArmory } from './WeaponArmory';

type DashboardTab = 'modes' | 'armory' | 'missions' | 'leaderboard';

interface DashboardProps {
  profile: PlayerProfile;
  leaderboard: LeaderboardEntry[];
  leaderboardLoading: boolean;
  onStartMode: (mode: GameMode) => void;
  onOpenMultiplayer: (mode: 'multiplayer' | 'coop') => void;
  onBuyOrEquipWeapon: (id: WeaponId) => void;
  onBuyOrEquipEnvironment: (id: EnvironmentId) => void;
  onBuyOrEquipSkin: (id: ZombieSkinId) => void;
  onClaimMission: (missionId: string) => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onUpdateCallsign: (name: string) => void;
  onRefreshLeaderboard: () => void;
}

const MODE_CARDS: Array<{
  mode: GameMode;
  title: string;
  subtitle: string;
  meta: string;
  image?: string;
  isMultiplayer?: boolean;
}> = [
  {
    mode: 'survival',
    title: 'Zombie Survival',
    subtitle: 'Waves 1 through 10+ with Normal, Fast, Heavy, Mutant, and Boss infected.',
    meta: 'Wave 1: 3 easy · Boss at Wave 10',
    image: '/src/assets/images/zombie_survival_banner_1797689544477.jpg',
  },
  {
    mode: 'endless',
    title: 'Endless Zombie Waves',
    subtitle: 'Relentless accelerated spawning with unlimited wave progression and combo multipliers.',
    meta: 'Unlimited waves · Fast ramp',
    image: '/src/assets/images/env_biohazard_lab_1797689546141.jpg',
  },
  {
    mode: 'boss_challenge',
    title: 'Boss Challenge',
    subtitle: 'Drop directly against the 3-stage Siege Colossus and escalating escort squads.',
    meta: '3 health stages · Bonus coins',
    image: '/src/assets/images/boss_arena_banner_1797689545775.jpg',
  },
  {
    mode: 'drone_battle',
    title: 'Drone Survival Mode',
    subtitle: 'Battle flying Scout, Striker, Heavy gunships, and the 3-stage Dreadnought Boss Drone.',
    meta: '4 drone classes · Boss every 3 waves',
    image: '/src/assets/images/drone_battle_banner_1797689544377.jpg',
  },
  {
    mode: 'drone_vs_zombie',
    title: 'Drone vs Zombie Challenge',
    subtitle: 'Allied drones cover your flanks while hostile drones and undead collide.',
    meta: '3-way arena · Allied support',
    image: '/src/assets/images/drone_battle_banner_1797689544377.jpg',
  },
  {
    mode: 'multiplayer',
    title: 'Multiplayer Zombie Survival',
    subtitle: 'Join public WebSocket rooms with up to four survivors sharing live wave state.',
    meta: 'Public rooms · Up to 4 players',
    isMultiplayer: true,
  },
  {
    mode: 'coop',
    title: 'Private Friends Co-op',
    subtitle: 'Create a private squad room with a shareable code for friends only.',
    meta: 'Invite code · Live squad chat',
    isMultiplayer: true,
  },
];

function BannerVisual({ src, alt }: { src?: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#161c28] via-[#10141c] to-[#0a0d12]">
        <Crosshair className="h-8 w-8 text-slate-600" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
    />
  );
}

export function Dashboard({
  profile,
  leaderboard,
  leaderboardLoading,
  onStartMode,
  onOpenMultiplayer,
  onBuyOrEquipWeapon,
  onBuyOrEquipEnvironment,
  onBuyOrEquipSkin,
  onClaimMission,
  onUpdateSettings,
  onUpdateCallsign,
  onRefreshLeaderboard,
}: DashboardProps) {
  const [tab, setTab] = useState<DashboardTab>('modes');
  const [showSettings, setShowSettings] = useState(false);
  const [callsignDraft, setCallsignDraft] = useState(profile.callsign);

  const xpForNext = Math.pow(profile.level, 2) * 140;
  const muted = profile.settings.sfxVolume <= 0.01 && profile.settings.musicVolume <= 0.01;
  const unclaimedCount = profile.missions.filter((m) => m.progress >= m.target && !m.claimed).length;

  return (
    <div className="relative z-10 h-[100dvh] w-full overflow-y-auto bg-gradient-to-b from-[#090b0f]/86 via-[#090b0f]/80 to-[#090b0f]/94">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#090b0f]/94">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setTab('modes');
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Dead Sector AR
          </a>

          <nav className="hidden items-center gap-6 text-sm font-medium text-slate-400 md:flex">
            <button
              type="button"
              onClick={() => setTab('modes')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                tab === 'modes' ? 'text-white underline underline-offset-8 decoration-amber-500' : 'hover:text-white'
              }`}
            >
              Modes
            </button>
            <button
              type="button"
              onClick={() => setTab('armory')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                tab === 'armory' ? 'text-white underline underline-offset-8 decoration-amber-500' : 'hover:text-white'
              }`}
            >
              Armory
            </button>
            <button
              type="button"
              onClick={() => setTab('missions')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                tab === 'missions' ? 'text-white underline underline-offset-8 decoration-amber-500' : 'hover:text-white'
              }`}
            >
              Missions{unclaimedCount > 0 ? ` (${unclaimedCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('leaderboard');
                onRefreshLeaderboard();
              }}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                tab === 'leaderboard' ? 'text-white underline underline-offset-8 decoration-amber-500' : 'hover:text-white'
              }`}
            >
              Leaderboard
            </button>
          </nav>

          <button
            type="button"
            onClick={() => onStartMode('survival')}
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400 whitespace-nowrap shrink-0"
          >
            Deploy Now
          </button>
        </div>

        {/* Mobile secondary nav row */}
        <div className="flex items-center gap-4 overflow-x-auto border-t border-white/6 px-6 py-2 text-xs font-medium text-slate-400 md:hidden">
          {(['modes', 'armory', 'missions', 'leaderboard'] as DashboardTab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                if (t === 'leaderboard') onRefreshLeaderboard();
              }}
              className={`capitalize whitespace-nowrap shrink-0 ${tab === t ? 'text-amber-400' : 'hover:text-white'}`}
            >
              {t}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        {/* Quiet Player Profile Strip & Settings Trigger */}
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-300">
            <span className="font-semibold text-white">{profile.callsign}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono-num">Level {profile.level}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono-num text-amber-400">{profile.coins.toLocaleString()} Coins</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono-num text-slate-400">{profile.xp}/{xpForNext} XP</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono-num text-slate-400">Best Wave {profile.highestWave || 0}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  sfxVolume: muted ? 0.75 : 0,
                  musicVolume: muted ? 0.35 : 0,
                })
              }
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#12161f] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              <span>{muted ? 'Audio Off' : 'Audio On'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSettings((s) => !s)}
              className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#12161f] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Settings</span>
            </button>
          </div>
        </div>

        {/* Inline Expandable Settings Panel */}
        {showSettings && (
          <section className="mb-8 rounded-xl border border-white/10 bg-[#12161f] p-5">
            <div className="grid gap-5 md:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-slate-400">
                  Player Callsign
                  <div className="mt-1.5 flex gap-2">
                    <input
                      type="text"
                      value={callsignDraft}
                      maxLength={20}
                      onChange={(e) => setCallsignDraft(e.target.value)}
                      className="w-full rounded-lg border border-white/12 bg-[#090b0f] px-3 py-1.5 text-sm text-white outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => onUpdateCallsign(callsignDraft.trim() || 'Survivor-01')}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-500 hover:text-slate-950"
                    >
                      Save
                    </button>
                  </div>
                </label>
              </div>

              <div className="space-y-2.5 text-xs text-slate-300">
                <label className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <Shield className="h-3.5 w-3.5 text-teal-400" />
                    Blood-free impact effects
                  </span>
                  <input
                    type="checkbox"
                    checked={profile.settings.bloodFree}
                    onChange={(e) => onUpdateSettings({ bloodFree: e.target.checked })}
                    className="h-4 w-4 accent-teal-500"
                  />
                </label>
                <label className="flex items-center justify-between gap-3">
                  <span>Low-intensity lighting & particles</span>
                  <input
                    type="checkbox"
                    checked={profile.settings.lowIntensity}
                    onChange={(e) => onUpdateSettings({ lowIntensity: e.target.checked })}
                    className="h-4 w-4 accent-teal-500"
                  />
                </label>
                <label className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <Camera className="h-3.5 w-3.5 text-amber-400" />
                    Prefer AR camera on launch
                  </span>
                  <input
                    type="checkbox"
                    checked={profile.settings.arCameraPreferred}
                    onChange={(e) => onUpdateSettings({ arCameraPreferred: e.target.checked })}
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>
              </div>

              <div className="space-y-3 text-xs text-slate-400">
                <label className="block">
                  <div className="flex justify-between">
                    <span>SFX Volume</span>
                    <span className="font-mono-num text-white">{Math.round(profile.settings.sfxVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={profile.settings.sfxVolume}
                    onChange={(e) => onUpdateSettings({ sfxVolume: Number(e.target.value) })}
                    className="mt-1 w-full accent-amber-500"
                  />
                </label>
                <label className="block">
                  <div className="flex justify-between">
                    <span>Aim Sensitivity</span>
                    <span className="font-mono-num text-white">{profile.settings.sensitivity.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={2.0}
                    step={0.1}
                    value={profile.settings.sensitivity}
                    onChange={(e) => onUpdateSettings({ sensitivity: Number(e.target.value) })}
                    className="mt-1 w-full accent-amber-500"
                  />
                </label>
                <label className="block">
                  <div className="flex justify-between">
                    <span>Reload Speed</span>
                    <span className="font-mono-num text-white">{(profile.settings.reloadSpeed ?? 1.5).toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={1.0}
                    max={2.5}
                    step={0.1}
                    value={profile.settings.reloadSpeed ?? 1.5}
                    onChange={(e) => onUpdateSettings({ reloadSpeed: Number(e.target.value) })}
                    className="mt-1 w-full accent-teal-400"
                  />
                </label>
              </div>
            </div>
          </section>
        )}

        {/* MODES TAB */}
        {tab === 'modes' && (
          <div className="space-y-10">
            {/* Hero Spotlight */}
            <section className="grid items-stretch gap-6 lg:grid-cols-12">
              <div className="flex flex-col justify-center lg:col-span-5">
                <div className="text-xs font-medium text-amber-400">
                  Augmented Reality Combat · Zombie & Drone Modes
                </div>
                <h1 className="mt-2 font-display text-4xl font-bold leading-tight text-white [text-wrap:balance] sm:text-5xl">
                  Hold the sector against the undead
                </h1>
                <p className="mt-4 text-sm leading-relaxed text-slate-300">
                  Deploy directly into your camera space or dark atmospheric 3D arenas. Fight articulated zombie
                  waves, multi-stage bosses, and combat drones with real-time aiming, obstacle avoidance AI, and
                  co-op rooms.
                </p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onStartMode('survival')}
                    className="flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
                  >
                    <Play className="h-4 w-4" />
                    Start Zombie Survival
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMultiplayer('coop')}
                    className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#12161f] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:border-teal-500/60"
                  >
                    <Users className="h-4 w-4 text-teal-400" />
                    Friends Co-op
                  </button>
                </div>
                <div className="mt-5 text-xs text-slate-400">
                  Drag to aim · Click or Space to shoot · R to reload · WASD to move · B to mark wall
                </div>
              </div>

              <div className="group relative min-h-[260px] overflow-hidden rounded-xl border border-white/10 lg:col-span-7">
                <BannerVisual
                  src="/src/assets/images/zombie_survival_banner_1797689544477.jpg"
                  alt="Quarantine courtyard zombie survival scene"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5">
                  <div className="text-xs text-amber-400">Featured Mode</div>
                  <div className="font-display text-xl font-bold text-white">AR Zombie Survival</div>
                  <div className="mt-0.5 text-xs text-slate-300">
                    Normal · Fast · Heavy · Mutant · 3-Stage Boss at Wave 10
                  </div>
                </div>
              </div>
            </section>

            {/* Full 6+ Mode Grid */}
            <section>
              <div className="mb-4 flex items-baseline justify-between">
                <h2 className="font-display text-2xl font-bold text-white">Game Modes</h2>
                <span className="text-xs text-slate-400">Integrated scoring, weapons, and player profile</span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {MODE_CARDS.map((card) => (
                  <button
                    key={card.mode}
                    type="button"
                    onClick={() =>
                      card.isMultiplayer
                        ? onOpenMultiplayer(card.mode === 'coop' ? 'coop' : 'multiplayer')
                        : onStartMode(card.mode)
                    }
                    className="group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#12161f] text-left transition-colors hover:border-amber-500/50"
                  >
                    {card.image && (
                      <div className="h-36 w-full overflow-hidden border-b border-white/8">
                        <BannerVisual src={card.image} alt={card.title} />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col p-5">
                      <div className="text-xs text-slate-400">{card.meta}</div>
                      <h3 className="mt-1 font-display text-lg font-semibold text-white group-hover:text-amber-400 transition-colors">
                        {card.title}
                      </h3>
                      <p className="mt-2 flex-1 text-xs leading-relaxed text-slate-400">{card.subtitle}</p>
                      <div className="mt-4 text-xs font-medium text-amber-400">
                        {card.isMultiplayer ? 'Open Lobby' : 'Launch Match'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ARMORY TAB */}
        {tab === 'armory' && (
          <div className="space-y-10">
            <WeaponArmory
              equippedWeaponId={profile.equippedWeapon}
              onSelectWeapon={onBuyOrEquipWeapon}
            />

            <section>
              <h2 className="mb-4 font-display text-2xl font-bold text-white">Arena Environments</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {ENVIRONMENTS.map((env) => {
                  const owned = profile.unlockedEnvironments.includes(env.id);
                  const equipped = profile.equippedEnvironment === env.id;
                  const canAfford = profile.coins >= env.price;
                  return (
                    <div
                      key={env.id}
                      className={`overflow-hidden rounded-xl border bg-[#12161f] ${
                        equipped ? 'border-amber-500/60' : 'border-white/10'
                      }`}
                    >
                      <div className="h-28 overflow-hidden border-b border-white/8">
                        <BannerVisual src={env.previewImage} alt={env.name} />
                      </div>
                      <div className="p-4">
                        <h3 className="font-display text-base font-semibold text-white">{env.name}</h3>
                        <p className="mt-1 text-xs text-slate-400">{env.subtitle}</p>
                        <button
                          type="button"
                          disabled={!owned && !canAfford}
                          onClick={() => onBuyOrEquipEnvironment(env.id)}
                          className={`mt-4 w-full rounded-lg px-3 py-2 text-xs font-semibold ${
                            equipped
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              : owned
                                ? 'bg-slate-800 text-white hover:bg-slate-700'
                                : canAfford
                                  ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                                  : 'cursor-not-allowed bg-slate-900 text-slate-600'
                          }`}
                        >
                          {equipped ? 'Active Arena' : owned ? 'Select Arena' : `Unlock · ${env.price}`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section>
              <h2 className="mb-4 font-display text-2xl font-bold text-white">Zombie Skins</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {ZOMBIE_SKINS.map((sk) => {
                  const owned = profile.unlockedSkins.includes(sk.id);
                  const equipped = profile.equippedSkin === sk.id;
                  const canAfford = profile.coins >= sk.price;
                  return (
                    <div
                      key={sk.id}
                      className={`rounded-xl border bg-[#12161f] p-4 ${
                        equipped ? 'border-amber-500/60' : 'border-white/10'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="h-5 w-5 rounded-sm border border-white/15" style={{ background: sk.skinColor }} />
                        <span className="h-5 w-5 rounded-sm border border-white/15" style={{ background: sk.clothColor }} />
                        <span className="h-5 w-5 rounded-sm border border-white/15" style={{ background: sk.eyeColor }} />
                      </div>
                      <h3 className="mt-3 font-display text-base font-semibold text-white">{sk.name}</h3>
                      <p className="mt-1 text-xs text-slate-400">{sk.subtitle}</p>
                      <button
                        type="button"
                        disabled={!owned && !canAfford}
                        onClick={() => onBuyOrEquipSkin(sk.id)}
                        className={`mt-4 w-full rounded-lg px-3 py-2 text-xs font-semibold ${
                          equipped
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : owned
                              ? 'bg-slate-800 text-white hover:bg-slate-700'
                              : canAfford
                                ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                                : 'cursor-not-allowed bg-slate-900 text-slate-600'
                        }`}
                      >
                        {equipped ? 'Equipped' : owned ? 'Apply Skin' : `Unlock · ${sk.price}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}

        {/* MISSIONS TAB */}
        {tab === 'missions' && (
          <section className="space-y-4">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Daily Zombie Missions</h2>
              <span className="text-xs text-slate-400">Refreshes daily · {profile.missionsDate}</span>
            </div>
            <div className="divide-y divide-white/8 rounded-xl border border-white/10 bg-[#12161f]">
              {profile.missions.map((m) => {
                const done = m.progress >= m.target;
                const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
                return (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                    <div className="min-w-[240px] flex-1">
                      <div className="font-medium text-white">{m.title}</div>
                      <div className="mt-1 text-xs text-slate-400 font-mono-num">
                        {Math.min(m.progress, m.target)}/{m.target} · Reward: {m.rewardCoins} Coins · {m.rewardXp} XP
                      </div>
                      <div className="mt-2.5 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-slate-800">
                        <div className="h-full bg-amber-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!done || m.claimed}
                      onClick={() => onClaimMission(m.id)}
                      className={`rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap ${
                        m.claimed
                          ? 'border border-teal-500/30 bg-teal-500/15 text-teal-300'
                          : done
                            ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                            : 'cursor-not-allowed bg-slate-800 text-slate-500'
                      }`}
                    >
                      {m.claimed ? 'Claimed' : done ? 'Claim Reward' : 'In Progress'}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* LEADERBOARD TAB */}
        {tab === 'leaderboard' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-amber-400" />
                <h2 className="font-display text-2xl font-bold text-white">Global Survival Leaderboard</h2>
              </div>
              <button
                type="button"
                onClick={onRefreshLeaderboard}
                className="rounded-lg border border-white/10 bg-[#12161f] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
              >
                Refresh
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#12161f]">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/8 text-xs text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Rank</th>
                    <th className="px-5 py-3 font-medium">Survivor</th>
                    <th className="px-5 py-3 font-medium">Mode</th>
                    <th className="px-5 py-3 font-medium text-right">Wave</th>
                    <th className="px-5 py-3 font-medium text-right">Kills</th>
                    <th className="px-5 py-3 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {leaderboardLoading ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-400">
                        Loading global standings...
                      </td>
                    </tr>
                  ) : leaderboard.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-10 text-center text-xs text-slate-400">
                        No runs recorded yet. Complete a match and submit your score to claim #1.
                      </td>
                    </tr>
                  ) : (
                    leaderboard.map((entry, idx) => (
                      <tr key={entry.id} className="hover:bg-white/[0.02]">
                        <td className="px-5 py-3 font-mono-num text-amber-400">#{idx + 1}</td>
                        <td className="px-5 py-3 font-medium text-white">{entry.playerName}</td>
                        <td className="px-5 py-3 text-xs text-slate-400 capitalize">{entry.mode.replace(/_/g, ' ')}</td>
                        <td className="px-5 py-3 text-right font-mono-num text-slate-200">{entry.wave}</td>
                        <td className="px-5 py-3 text-right font-mono-num text-slate-200">{entry.kills}</td>
                        <td className="px-5 py-3 text-right font-mono-num font-semibold text-white">
                          {entry.score.toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
