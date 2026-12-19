import { useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Layers,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { FloatingDamageEvent, GameMode, GameSettings, HudSnapshot, WeaponId } from '../types/game';
import { getWeaponById, QUICK_SLOT_WEAPON_IDS, WEAPONS } from '../game/catalog';
import { WeaponArmory } from './WeaponArmory';

interface GameHudProps {
  hud: HudSnapshot;
  popups: FloatingDamageEvent[];
  unlockedWeapons: WeaponId[];
  settings: GameSettings;
  onFire: () => void;
  onFireHeld: (held: boolean) => void;
  onReload: () => void;
  onEquipWeapon: (id: WeaponId) => void;
  onTogglePause: () => void;
  onToggleAr: () => void;
  onPlaceObstacle: () => void;
  onTogglePointerLock: () => void;
  onToggleAudio: () => void;
  onReturnLobby: () => void;
  onRestart: (mode: GameMode) => void;
  onSubmitLeaderboard: () => void;
  leaderboardSubmitted: boolean;
  onVirtualMove: (x: number, y: number) => void;
  onSendChat: (text: string) => void;
  onArmoryOpenChange?: (open: boolean) => void;
}

const MODE_LABELS: Record<GameMode, string> = {
  survival: 'Zombie Survival',
  endless: 'Endless Waves',
  boss_challenge: 'Boss Challenge',
  drone_battle: 'Drone Survival',
  drone_vs_zombie: 'Drone vs Zombie',
  multiplayer: 'Multiplayer Survival',
  coop: 'Friends Co-op',
};

export function GameHud({
  hud,
  popups,
  unlockedWeapons,
  settings,
  onFire,
  onFireHeld,
  onReload,
  onEquipWeapon,
  onTogglePause,
  onToggleAr,
  onPlaceObstacle,
  onTogglePointerLock,
  onToggleAudio,
  onReturnLobby,
  onRestart,
  onSubmitLeaderboard,
  leaderboardSubmitted,
  onVirtualMove,
  onSendChat,
  onArmoryOpenChange,
}: GameHudProps) {
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [armoryOpen, setArmoryOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');

  const setArmoryVisible = (next: boolean) => {
    setArmoryOpen(next);
    onArmoryOpenChange?.(next);
  };

  const weapon = getWeaponById(hud.weaponId);
  const hpPct = Math.max(0, Math.min(100, (hud.health / hud.maxHealth) * 100));
  const bossPct = hud.boss ? Math.max(0, Math.min(100, (hud.boss.hp / hud.boss.maxHp) * 100)) : 0;
  const muted = settings.sfxVolume <= 0.01 && settings.musicVolume <= 0.01;

  const spreadPx = Math.min(22, 8 + hud.spreadFactor * 1.4);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* Damage edge vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="fixed inset-0 transition-opacity duration-75"
          style={{
            opacity: settings.lowIntensity ? hud.damageFlash * 0.3 : hud.damageFlash * 0.65,
            background: settings.bloodFree
              ? 'radial-gradient(circle, transparent 48%, rgba(20,184,166,0.55) 100%)'
              : 'radial-gradient(circle, transparent 48%, rgba(220,38,38,0.68) 100%)',
          }}
        />
      )}

      {/* Floating damage popups */}
      {popups.map((p) => (
        <div
          key={p.id}
          className="fixed -translate-x-1/2 -translate-y-1/2 font-mono-num text-sm font-bold tracking-tight transition-opacity"
          style={{
            left: p.x,
            top: p.y,
            color: p.isKill ? '#f59e0b' : p.isHeadshot ? '#facc15' : '#f8fafc',
            textShadow: '0 2px 6px rgba(0,0,0,0.9)',
          }}
        >
          {p.isHeadshot ? `${p.amount}!` : p.amount}
        </div>
      ))}

      {/* Minimal Top Status Row */}
      <div className="flex items-start justify-between gap-4 px-5 pt-4">
        <div className="rounded-lg border border-white/10 bg-[#0b0e14]/88 px-4 py-2.5">
          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span className="font-medium text-slate-200">{MODE_LABELS[hud.mode]}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-amber-400">Wave {hud.wave}</span>
            {hud.roomCode && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-teal-400">Room {hud.roomCode}</span>
              </>
            )}
          </div>
          <div className="mt-1 flex items-center gap-4 text-xs text-slate-300">
            <span>
              Score <strong className="font-mono-num text-white">{hud.score.toLocaleString()}</strong>
            </span>
            <span>
              Kills <strong className="font-mono-num text-white">{hud.kills}</strong>
            </span>
            {hud.combo > 1 && (
              <span className="font-mono-num font-semibold text-amber-400">{hud.combo}x Combo</span>
            )}
          </div>
        </div>

        {/* Center Boss Health Bar (Desktop) */}
        {hud.boss && (
          <div className="hidden w-full max-w-md rounded-lg border border-red-500/40 bg-[#0b0e14]/90 px-4 py-2.5 md:block">
            <div className="flex items-center justify-between text-xs">
              <span className="font-display font-semibold tracking-wide text-red-400">{hud.boss.name}</span>
              <span className="font-mono-num text-slate-300">
                Stage {hud.boss.stage}/3 · {Math.ceil(hud.boss.hp)} HP
              </span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-sm bg-slate-800">
              <div
                className="h-full bg-red-500 transition-[width] duration-100"
                style={{ width: `${bossPct}%` }}
              />
            </div>
            {hud.boss.abilityLabel && (
              <p className="mt-1 text-center text-[11px] font-medium text-amber-300">{hud.boss.abilityLabel}</p>
            )}
          </div>
        )}

        {/* Top-Right Remaining Counter & Pause */}
        <div className="pointer-events-auto flex items-center gap-2">
          <div className="rounded-lg border border-white/10 bg-[#0b0e14]/88 px-3.5 py-2 text-right">
            <div className="text-[11px] text-slate-400">
              {hud.mode === 'drone_battle' ? 'Drones left' : 'Hostiles'}
            </div>
            <div className="font-mono-num text-base font-bold text-white">
              {hud.mode === 'drone_battle' ? hud.dronesRemaining : hud.enemiesRemaining + hud.dronesRemaining}
            </div>
          </div>
          <button
            type="button"
            onClick={onTogglePause}
            aria-label={hud.phase === 'paused' ? 'Resume game' : 'Pause game'}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-[#0b0e14]/90 text-slate-200 transition-colors hover:border-amber-500/50 hover:text-white"
          >
            {hud.phase === 'paused' ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Compact Boss Health Bar (Mobile) */}
      {hud.boss && (
        <div className="pointer-events-none mx-auto mt-2 max-w-[92vw] rounded-lg border border-red-500/40 bg-[#0b0e14]/90 px-3 py-1.5 md:hidden">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-display font-semibold text-red-400">{hud.boss.name}</span>
            <span className="font-mono-num text-slate-300">S{hud.boss.stage} · {Math.ceil(hud.boss.hp)}</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-sm bg-slate-800">
            <div className="h-full bg-red-500 transition-[width] duration-100" style={{ width: `${bossPct}%` }} />
          </div>
        </div>
      )}

      {/* Wave / Boss Intro Banner */}
      {(hud.bossIntroTitle || hud.waveBanner) && hud.phase !== 'paused' && hud.phase !== 'gameover' && (
        <div className="pointer-events-none fixed inset-x-0 top-24 flex justify-center px-4">
          <div className="rounded-lg border border-amber-500/35 bg-[#090b0f]/92 px-6 py-3 text-center">
            <div className="font-display text-2xl font-bold tracking-wide text-white">
              {hud.bossIntroTitle ?? hud.waveBanner}
            </div>
            {hud.bossIntroTitle && (
              <div className="mt-0.5 text-xs text-red-400">Target high-value armored weakspots</div>
            )}
          </div>
        </div>
      )}

      {/* Center Dynamic Reticle */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="relative h-12 w-12">
            <span
              className="absolute left-1/2 h-2.5 w-[2px] -translate-x-1/2 bg-white/90"
              style={{ top: `calc(50% - ${spreadPx + 10}px)` }}
            />
            <span
              className="absolute left-1/2 h-2.5 w-[2px] -translate-x-1/2 bg-white/90"
              style={{ top: `calc(50% + ${spreadPx}px)` }}
            />
            <span
              className="absolute top-1/2 h-[2px] w-2.5 -translate-y-1/2 bg-white/90"
              style={{ left: `calc(50% - ${spreadPx + 10}px)` }}
            />
            <span
              className="absolute top-1/2 h-[2px] w-2.5 -translate-y-1/2 bg-white/90"
              style={{ left: `calc(50% + ${spreadPx}px)` }}
            />
            <span
              className={`absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                hud.hitmarkerKind === 'kill'
                  ? 'bg-red-500 scale-150'
                  : hud.hitmarkerKind === 'headshot'
                    ? 'bg-amber-400 scale-150'
                    : hud.hitmarkerKind === 'hit'
                      ? 'bg-white scale-125'
                      : 'bg-amber-400/85'
              }`}
            />
          </div>
          {hud.reloading && (
            <div className="mt-1 h-1 w-16 overflow-hidden rounded-full bg-slate-800/90">
              <div
                className="h-full bg-amber-400"
                style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Mobile Touch Movement & Fire Controls */}
      {hud.phase === 'playing' && (
        <div className="pointer-events-auto fixed bottom-32 left-3 flex touch-none items-center gap-2 sm:hidden">
          <div className="grid grid-cols-3 gap-1">
            <div />
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onVirtualMove(0, 1);
              }}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerCancel={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="flex h-11 w-11 touch-none items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/88 text-xs font-semibold text-white active:bg-amber-500/30"
            >
              W
            </button>
            <div />
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onVirtualMove(-1, 0);
              }}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerCancel={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="flex h-11 w-11 touch-none items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/88 text-xs font-semibold text-white active:bg-amber-500/30"
            >
              A
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onVirtualMove(0, -1);
              }}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerCancel={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="flex h-11 w-11 touch-none items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/88 text-xs font-semibold text-white active:bg-amber-500/30"
            >
              S
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                onVirtualMove(1, 0);
              }}
              onPointerUp={() => onVirtualMove(0, 0)}
              onPointerCancel={() => onVirtualMove(0, 0)}
              onPointerLeave={() => onVirtualMove(0, 0)}
              className="flex h-11 w-11 touch-none items-center justify-center rounded-lg border border-white/15 bg-[#0b0e14]/88 text-xs font-semibold text-white active:bg-amber-500/30"
            >
              D
            </button>
          </div>
        </div>
      )}

      {hud.phase === 'playing' && (
        <div className="pointer-events-auto fixed bottom-32 right-3 flex touch-none flex-col items-center gap-2 sm:hidden">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onReload();
            }}
            className="flex h-10 w-10 touch-none items-center justify-center rounded-full border border-white/20 bg-[#0b0e14]/88 text-[10px] font-semibold text-slate-200 active:bg-slate-700"
            aria-label="Reload weapon"
          >
            R
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onFireHeld(true);
            }}
            onPointerUp={() => onFireHeld(false)}
            onPointerCancel={() => onFireHeld(false)}
            onPointerLeave={() => onFireHeld(false)}
            className="flex h-15 w-15 touch-none items-center justify-center rounded-full border border-amber-400/70 bg-amber-500/92 text-slate-950 font-bold active:scale-95"
            aria-label="Fire weapon"
          >
            <Crosshair className="h-6 w-6" />
          </button>
        </div>
      )}

      {/* Multiplayer Mini Chat Feed */}
      {hud.roomCode && hud.phase === 'playing' && (
        <div className="pointer-events-auto fixed bottom-28 left-4 hidden w-64 rounded-lg border border-white/10 bg-[#0b0e14]/85 p-2.5 lg:block">
          <div className="max-h-24 space-y-1 overflow-y-auto text-[11px] text-slate-300">
            {hud.roomChat.length === 0 ? (
              <p className="text-slate-500">Squad channel ready · {hud.teammates.length + 1} connected</p>
            ) : (
              hud.roomChat.slice(-5).map((m) => (
                <div key={m.id}>
                  <span className="font-semibold text-teal-400">{m.sender}: </span>
                  <span>{m.text}</span>
                </div>
              ))
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = chatInput.trim();
              if (!clean) return;
              onSendChat(clean);
              setChatInput('');
            }}
            className="mt-2 flex gap-1"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ping squad..."
              maxLength={120}
              className="w-full rounded border border-white/10 bg-slate-900/90 px-2 py-1 text-[11px] text-white outline-none focus:border-teal-500"
            />
          </form>
        </div>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div className="pointer-events-auto fixed bottom-4 left-1/2 z-30 flex w-full max-w-[min(940px,94vw)] -translate-x-1/2 flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="mb-1 flex items-center gap-1 rounded-t-md border border-b-0 border-white/10 bg-[#0b0e14]/90 px-3 py-1 text-[11px] text-slate-300 transition-colors hover:text-white"
        >
          {dockCollapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          <span>{dockCollapsed ? 'Show HUD' : 'Hide HUD'}</span>
        </button>

        {!dockCollapsed && (
          <div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border border-white/12 bg-[#0b0e14]/92 px-4 py-2.5">
            {/* Health Bar */}
            <div className="flex min-w-[140px] flex-1 items-center gap-3">
              <div className="w-full max-w-[180px]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400">Integrity</span>
                  <span className={`font-mono-num font-semibold ${hpPct < 30 ? 'text-red-400' : 'text-white'}`}>
                    {Math.round(hud.health)}/{hud.maxHealth}
                  </span>
                </div>
                <div className="mt-1 h-2 w-full overflow-hidden rounded-sm bg-slate-800">
                  <div
                    className={`h-full transition-[width] duration-150 ${
                      hpPct < 30 ? 'bg-red-500' : hpPct < 60 ? 'bg-amber-500' : 'bg-teal-400'
                    }`}
                    style={{ width: `${hpPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Quick Weapon Selector (keys 1-5 shown compactly) + Full 42-Weapon Inventory button */}
            <div className="flex items-center gap-1">
              {QUICK_SLOT_WEAPON_IDS.slice(0, 5).map((wid, idx) => {
                const w = getWeaponById(wid);
                const active = hud.weaponId === wid;
                return (
                  <button
                    key={wid}
                    type="button"
                    onClick={() => onEquipWeapon(wid)}
                    title={`${w.name} (${idx + 1})`}
                    className={`hidden whitespace-nowrap rounded-md px-2 py-1.5 text-xs font-medium transition-colors sm:block ${
                      active
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'bg-slate-800/80 text-slate-200 hover:bg-slate-700'
                    }`}
                  >
                    <span className="font-mono-num mr-1">{idx + 1}</span>
                    <span className="hidden lg:inline">{w.shortName}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setArmoryVisible(true)}
                className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-teal-400/50 bg-teal-500/20 px-2.5 py-1.5 text-xs font-semibold text-teal-200 transition-colors hover:bg-teal-500/30"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Weapons ({WEAPONS.length})</span>
              </button>
            </div>

            {/* Ammo & Actions */}
            <div className="flex items-center gap-2">
              <div className="mr-1 text-right">
                <div className="font-mono-num text-base font-bold leading-none text-white">
                  {hud.reloading ? 'Reload' : `${hud.ammo}/${hud.magSize}`}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-400">{weapon.name}</div>
              </div>

              <button
                type="button"
                onClick={onReload}
                className="rounded-md border border-white/10 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap"
              >
                Reload
              </button>

              <button
                type="button"
                onClick={onToggleAr}
                title={hud.arActive ? 'Switch to 3D Arena' : 'Enable AR Camera'}
                className={`flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                  hud.arActive
                    ? 'border-teal-400/60 bg-teal-500/20 text-teal-300'
                    : 'border-white/10 bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                <Camera className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{hud.arActive ? 'AR On' : 'AR Cam'}</span>
              </button>

              <button
                type="button"
                onClick={onPlaceObstacle}
                title="Place virtual obstacle ahead (B)"
                className="hidden items-center gap-1 rounded-md border border-white/10 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 whitespace-nowrap sm:flex"
              >
                <Square className="h-3 w-3" />
                <span>Mark Wall</span>
              </button>

              <button
                type="button"
                onClick={onTogglePointerLock}
                title="Lock mouse cursor for FPS aiming"
                className={`hidden rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap lg:block ${
                  hud.pointerLocked
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
                    : 'border-white/10 bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {hud.pointerLocked ? 'Cursor Locked' : 'FPS Look'}
              </button>

              <button
                type="button"
                onClick={onToggleAudio}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-8 w-8 items-center justify-center rounded-md border border-white/10 bg-slate-800 text-slate-200 hover:bg-slate-700"
              >
                {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live In-Game 42-Weapon Inventory Modal */}
      {armoryOpen && (
        <div className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-[#090b0f]/86 p-4">
          <div className="w-full max-w-5xl">
            <WeaponArmory
              equippedWeaponId={hud.weaponId}
              onSelectWeapon={(id) => onEquipWeapon(id)}
              compactModal
              onClose={() => setArmoryVisible(false)}
            />
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {hud.phase === 'paused' && !armoryOpen && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#090b0f]/82 p-4">
          <div className="w-full max-w-sm rounded-xl border border-white/12 bg-[#12161f] p-6">
            <h2 className="font-display text-2xl font-bold text-white">Match Paused</h2>
            <p className="mt-1 text-xs text-slate-400">
              {MODE_LABELS[hud.mode]} · Wave {hud.wave} · Drag screen to aim, click to fire, WASD to move
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-amber-400"
              >
                Resume Match
              </button>
              <button
                type="button"
                onClick={() => onRestart(hud.mode)}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/10 bg-slate-800 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                Restart Wave 1
              </button>
              <button
                type="button"
                onClick={onReturnLobby}
                className="w-full rounded-lg border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Return to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Summary */}
      {hud.phase === 'gameover' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#090b0f]/88 p-4">
          <div className="w-full max-w-md rounded-xl border border-red-500/30 bg-[#12161f] p-7">
            <div className="flex items-center gap-2 text-xs font-medium text-red-400">
              <ShieldAlert className="h-4 w-4" />
              <span>Run Ended · {MODE_LABELS[hud.mode]}</span>
            </div>
            <h2 className="mt-2 font-display text-3xl font-bold text-white">Sector Overrun</h2>

            <div className="mt-5 grid grid-cols-2 gap-3 border-y border-white/10 py-4 text-sm">
              <div>
                <div className="text-xs text-slate-400">Final Score</div>
                <div className="font-mono-num text-xl font-bold text-amber-400">{hud.score.toLocaleString()}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Wave Reached</div>
                <div className="font-mono-num text-xl font-bold text-white">{hud.wave}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Eliminations</div>
                <div className="font-mono-num text-lg font-semibold text-white">{hud.kills}</div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Rewards Earned</div>
                <div className="font-mono-num text-lg font-semibold text-teal-400">
                  +{hud.coinsEarned} Coins · +{hud.xpEarned} XP
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              {hud.score > 0 && (
                <button
                  type="button"
                  disabled={leaderboardSubmitted}
                  onClick={onSubmitLeaderboard}
                  className={`w-full rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors ${
                    leaderboardSubmitted
                      ? 'border-teal-500/40 bg-teal-500/15 text-teal-300'
                      : 'border-white/15 bg-slate-800 text-white hover:bg-slate-700'
                  }`}
                >
                  {leaderboardSubmitted ? 'Score Saved to Leaderboard' : 'Post Score to Global Leaderboard'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onRestart(hud.mode)}
                className="w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={onReturnLobby}
                className="w-full rounded-lg border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Back to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
