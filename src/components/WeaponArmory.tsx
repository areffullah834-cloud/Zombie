import { useEffect, useMemo, useState } from 'react';
import { Check, Crosshair, Search, Sparkles, X } from 'lucide-react';
import { WeaponCategory, WeaponDef, WeaponId } from '../types/game';
import { WEAPON_CATEGORIES, WEAPONS } from '../game/weaponCatalog';
import { weaponThumbRenderer } from '../game/weaponThumbRenderer';
import { WeaponPreview3D } from './WeaponPreview3D';

interface WeaponArmoryProps {
  equippedWeaponId: WeaponId;
  onSelectWeapon: (id: WeaponId) => void;
  compactModal?: boolean;
  onClose?: () => void;
}

function WeaponThumbCard({
  weapon,
  isEquipped,
  isSelected,
  onClick,
}: {
  weapon: WeaponDef;
  isEquipped: boolean;
  isSelected: boolean;
  onClick: () => void;
}) {
  const [thumb, setThumb] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const id = window.setTimeout(() => {
      const url = weaponThumbRenderer.getThumb(weapon);
      if (active && url) setThumb(url);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(id);
    };
  }, [weapon]);

  const totalDmg = weapon.damage * weapon.pellets;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
        isEquipped
          ? 'border-amber-500/80 bg-[#1a202c] shadow-[0_0_0_1px_rgba(245,158,11,0.3)]'
          : isSelected
            ? 'border-teal-400/70 bg-[#161c26]'
            : 'border-white/10 bg-[#11151d] hover:border-white/25 hover:bg-[#151a24]'
      }`}
    >
      <div className="relative flex h-28 w-full items-center justify-center overflow-hidden border-b border-white/8 bg-gradient-to-b from-[#171d29] to-[#0e1118]">
        {thumb ? (
          <img
            src={thumb}
            alt={weapon.name}
            className="h-full w-full object-contain p-2 transition-transform duration-200 group-hover:scale-105"
          />
        ) : (
          <Crosshair className="h-6 w-6 text-slate-600" />
        )}
        {isEquipped && (
          <span className="absolute right-2 top-2 rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
            Equipped
          </span>
        )}
        <span
          className="absolute bottom-2 left-2 h-2 w-2 rounded-full"
          style={{ backgroundColor: weapon.accentColor, boxShadow: `0 0 8px ${weapon.accentColor}` }}
          aria-hidden="true"
        />
      </div>

      <div className="flex flex-1 flex-col p-3">
        <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">{weapon.role}</div>
        <div className="mt-0.5 truncate font-display text-sm font-semibold text-white">{weapon.name}</div>
        <div className="mt-2 flex items-center justify-between border-t border-white/6 pt-2 font-mono-num text-[11px] text-slate-300">
          <span>DMG {totalDmg}</span>
          <span>{weapon.magSize} rd</span>
        </div>
      </div>
    </button>
  );
}

export function WeaponArmory({ equippedWeaponId, onSelectWeapon, compactModal = false, onClose }: WeaponArmoryProps) {
  const [category, setCategory] = useState<'all' | WeaponCategory>('all');
  const [search, setSearch] = useState('');
  const [inspectedId, setInspectedId] = useState<WeaponId>(equippedWeaponId);

  useEffect(() => {
    setInspectedId(equippedWeaponId);
  }, [equippedWeaponId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return WEAPONS.filter((w) => {
      if (category !== 'all' && w.category !== category) return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.role.toLowerCase().includes(q) ||
        w.category.replace('_', ' ').toLowerCase().includes(q)
      );
    });
  }, [category, search]);

  const inspected = useMemo(
    () => WEAPONS.find((w) => w.id === inspectedId) ?? WEAPONS[0],
    [inspectedId]
  );

  const isInspectedEquipped = inspected.id === equippedWeaponId;
  const totalDmg = inspected.damage * inspected.pellets;
  const rpm = Math.round(inspected.fireRate * 60);

  return (
    <div className={compactModal ? 'flex h-full max-h-[90vh] flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#0c1017] shadow-2xl' : 'space-y-6'}>
      {/* Header */}
      <div className={`flex flex-wrap items-center justify-between gap-3 ${compactModal ? 'border-b border-white/10 px-6 py-4' : ''}`}>
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-2xl font-bold text-white">Mega Weapon Collection</h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-teal-400/40 bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-teal-300">
              <Sparkles className="h-3 w-3" />
              ALL {WEAPONS.length} WEAPONS UNLOCKED
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Zero coins required · Instant switching during lobby or live combat · Custom 3D models &amp; effects
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search weapons..."
              className="w-44 rounded-lg border border-white/12 bg-[#12161f] py-1.5 pl-8 pr-3 text-xs text-white outline-none focus:border-amber-500 sm:w-52"
            />
          </div>
          {compactModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close weapon inventory"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/12 bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Category Filter Row */}
      <div className={`flex items-center gap-2 overflow-x-auto pb-1 ${compactModal ? 'border-b border-white/8 px-6 py-3' : ''}`}>
        <button
          type="button"
          onClick={() => setCategory('all')}
          className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            category === 'all'
              ? 'bg-amber-500 text-slate-950 font-semibold'
              : 'border border-white/10 bg-[#12161f] text-slate-300 hover:text-white'
          }`}
        >
          All ({WEAPONS.length})
        </button>
        {WEAPON_CATEGORIES.map((cat) => {
          const count = WEAPONS.filter((w) => w.category === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                category === cat.id
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'border border-white/10 bg-[#12161f] text-slate-300 hover:text-white'
              }`}
            >
              {cat.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className={compactModal ? 'flex-1 overflow-y-auto px-6 py-5 space-y-6' : 'space-y-6'}>
        {/* Hero Live Interactive 3D Weapon Showcase */}
        <div className="grid gap-5 rounded-xl border border-white/10 bg-[#11151d] p-4 lg:grid-cols-12">
          <div className="h-56 overflow-hidden rounded-lg border border-white/8 bg-gradient-to-br from-[#171d2a] via-[#10141c] to-[#0a0d12] lg:col-span-7 lg:h-64">
            <WeaponPreview3D weapon={inspected} className="h-full w-full" />
          </div>

          <div className="flex flex-col justify-between lg:col-span-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span className="capitalize">{inspected.category.replace('_', ' ')}</span>
                <span aria-hidden="true">·</span>
                <span>{inspected.role}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize" style={{ color: inspected.accentColor }}>
                  {inspected.effectType.replace('_', ' ')} FX
                </span>
              </div>
              <h3 className="mt-1 font-display text-2xl font-bold text-white">{inspected.name}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{inspected.description}</p>

              {/* Spec Bars */}
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5 font-mono-num text-[11px]">
                <div>
                  <div className="flex justify-between text-slate-400">
                    <span>Damage</span>
                    <span className="text-white">{totalDmg}{inspected.pellets > 1 ? ` (${inspected.damage}×${inspected.pellets})` : ''}</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, (totalDmg / 330) * 100)}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-slate-400">
                    <span>Fire Rate</span>
                    <span className="text-white">{rpm} RPM</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-teal-400" style={{ width: `${Math.min(100, (rpm / 900) * 100)}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-slate-400">
                    <span>Magazine</span>
                    <span className="text-white">{inspected.magSize} rd · {inspected.reloadTime.toFixed(1)}s</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-sky-400" style={{ width: `${Math.min(100, (inspected.magSize / 120) * 100)}%` }} />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-slate-400">
                    <span>Range / Crit</span>
                    <span className="text-white">{inspected.range}m · {inspected.headshotMultiplier}×</span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className="h-full bg-purple-400" style={{ width: `${Math.min(100, (inspected.range / 105) * 100)}%` }} />
                  </div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onSelectWeapon(inspected.id);
                if (compactModal && onClose) onClose();
              }}
              className={`mt-4 flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                isInspectedEquipped
                  ? 'border border-amber-500/50 bg-amber-500/20 text-amber-300'
                  : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
              }`}
            >
              {isInspectedEquipped ? (
                <>
                  <Check className="h-4 w-4" />
                  Equipped — Active Weapon
                </>
              ) : (
                'Select Weapon'
              )}
            </button>
          </div>
        </div>

        {/* All 42 Weapons Grid */}
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-[#11151d] px-6 py-10 text-center text-sm text-slate-400">
            No weapons match "{search}". Try another keyword or select All.
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {filtered.map((w) => (
              <WeaponThumbCard
                key={w.id}
                weapon={w}
                isEquipped={w.id === equippedWeaponId}
                isSelected={w.id === inspectedId}
                onClick={() => setInspectedId(w.id)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
