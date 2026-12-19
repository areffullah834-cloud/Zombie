import { useEffect, useState } from 'react';
import { Copy, Check, Users, Play, RefreshCw, X } from 'lucide-react';
import { MultiplayerRoomInfo } from '../types/game';

interface MultiplayerLobbyProps {
  mode: 'multiplayer' | 'coop';
  playerName: string;
  activeRoom: MultiplayerRoomInfo | null;
  myPlayerId: string | null;
  connectionError: string | null;
  wsStatus: 'idle' | 'connecting' | 'connected' | 'error';
  isBusy: boolean;
  onRetryConnect: () => void;
  onCreateRoom: (roomName: string, mode: 'multiplayer' | 'coop', isPrivate: boolean) => void;
  onJoinRoom: (code: string) => void;
  onToggleReady: () => void;
  onLeaveRoom: () => void;
  onStartMatch: () => void;
  onClose: () => void;
}

function copyTextFallback(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
  }
  return new Promise((resolve) => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      resolve(ok);
    } catch {
      resolve(false);
    }
  });
}

export function MultiplayerLobby({
  mode,
  playerName,
  activeRoom,
  myPlayerId,
  connectionError,
  wsStatus,
  isBusy,
  onRetryConnect,
  onCreateRoom,
  onJoinRoom,
  onToggleReady,
  onLeaveRoom,
  onStartMatch,
  onClose,
}: MultiplayerLobbyProps) {
  const [rooms, setRooms] = useState<MultiplayerRoomInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [roomName, setRoomName] = useState(mode === 'coop' ? `${playerName}'s Squad` : 'Public Sector');
  const [joinCode, setJoinCode] = useState('');
  const [isPrivate, setIsPrivate] = useState(mode === 'coop');
  const [copied, setCopied] = useState(false);

  const fetchRooms = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/rooms');
      if (res.ok) {
        const data = (await res.json()) as { rooms: MultiplayerRoomInfo[] };
        setRooms(data.rooms ?? []);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!activeRoom) {
      void fetchRooms();
    }
  }, [activeRoom]);

  const me = activeRoom?.players.find((p) => p.id === myPlayerId);
  const isHost = Boolean(me?.isHost);
  const amReady = Boolean(me?.ready);
  const readyCount = activeRoom ? activeRoom.players.filter((p) => p.isHost || p.ready).length : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090b0f]/88 p-3 sm:p-4">
      <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-xl border border-white/12 bg-[#12161f] p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white sm:text-2xl">
              {mode === 'coop' ? 'Private Friends Co-op' : 'Multiplayer Zombie Survival'}
            </h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Real-time WebSocket rooms · Up to 4 players</span>
              <span aria-hidden="true">·</span>
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  wsStatus === 'connected'
                    ? 'text-teal-400'
                    : wsStatus === 'error'
                      ? 'text-red-400'
                      : 'text-amber-400'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    wsStatus === 'connected'
                      ? 'bg-teal-400'
                      : wsStatus === 'error'
                        ? 'bg-red-400'
                        : 'bg-amber-400 animate-pulse'
                  }`}
                />
                {wsStatus === 'connected'
                  ? 'Server Connected'
                  : wsStatus === 'connecting'
                    ? 'Connecting...'
                    : wsStatus === 'error'
                      ? 'Connection Error'
                      : 'Standby'}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lobby"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {connectionError && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
            <span>{connectionError}</span>
            <button
              type="button"
              onClick={onRetryConnect}
              className="rounded border border-red-400/40 bg-red-500/20 px-2.5 py-1 font-medium text-red-200 hover:bg-red-500/30"
            >
              Retry
            </button>
          </div>
        )}

        {activeRoom ? (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-teal-500/30 bg-teal-500/10 px-4 py-3">
              <div>
                <div className="text-xs text-teal-300">
                  {activeRoom.isPrivate ? 'Private Squad Invite Code' : 'Public Room Code'}
                </div>
                <div className="mt-0.5 flex items-center gap-2 font-mono-num text-2xl font-bold tracking-widest text-white">
                  <span>{activeRoom.code}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextFallback(activeRoom.code).then((ok) => {
                        if (ok) {
                          setCopied(true);
                          setTimeout(() => setCopied(false), 1800);
                        }
                      });
                    }}
                    className="flex items-center gap-1.5 rounded-md border border-white/15 bg-slate-900 px-2.5 py-1.5 font-sans text-xs font-medium tracking-normal text-slate-200 hover:text-white"
                    aria-label="Copy room code"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-teal-400" />
                        <span className="text-teal-300">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              <div className="text-right text-xs text-slate-300">
                <div className="font-semibold text-white">{activeRoom.name}</div>
                <div className="mt-0.5 font-mono-num">
                  {activeRoom.playerCount}/{activeRoom.maxPlayers} Connected · {readyCount}/{activeRoom.playerCount} Ready
                </div>
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-slate-400">Connected Squad</div>
              <div className="divide-y divide-white/8 rounded-lg border border-white/10 bg-[#0d1017]">
                {activeRoom.players.map((p) => {
                  const playerReady = Boolean(p.isHost || p.ready);
                  return (
                    <div key={p.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm">
                      <div className="flex items-center gap-2.5">
                        <Users className="h-4 w-4 text-teal-400" />
                        <span className="font-medium text-white">{p.name}</span>
                        <span className="text-xs text-slate-400">
                          {p.isHost ? 'Host' : 'Member'}
                          {p.id === myPlayerId ? ' · You' : ''}
                        </span>
                      </div>
                      <span
                        className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                          playerReady
                            ? 'bg-teal-500/20 text-teal-300 border border-teal-500/30'
                            : 'bg-slate-800 text-slate-400 border border-white/10'
                        }`}
                      >
                        {playerReady ? 'Ready' : 'Not Ready'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={onLeaveRoom}
                className="rounded-lg border border-white/12 px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Leave Room
              </button>
              {isHost ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onStartMatch}
                  className="flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
                >
                  <Play className="h-4 w-4" />
                  <span>{isBusy ? 'Starting...' : 'Start Match'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onToggleReady}
                  className={`rounded-lg px-5 py-2.5 text-sm font-semibold transition-colors ${
                    amReady
                      ? 'border border-teal-400/50 bg-teal-500/20 text-teal-200 hover:bg-teal-500/30'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  }`}
                >
                  {amReady ? 'Ready (Click to Unready)' : 'Mark Ready'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-5 grid gap-6 md:grid-cols-2">
            {/* Create Room */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-white">Create New Room</h3>
              <label className="block text-xs text-slate-400">
                Room Name
                <input
                  type="text"
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  maxLength={28}
                  className="mt-1 w-full rounded-lg border border-white/12 bg-[#0d1017] px-3 py-2 text-sm text-white outline-none focus:border-amber-500"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>Private room (join by code only)</span>
              </label>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onCreateRoom(roomName.trim() || 'Squad Sector', mode, isPrivate)}
                className="w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60"
              >
                {isBusy ? 'Creating Room...' : 'Create Room'}
              </button>
            </div>

            {/* Join Room / Public List */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-white">Join by Code</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Enter 5-char code"
                  maxLength={8}
                  className="w-full rounded-lg border border-white/12 bg-[#0d1017] px-3 py-2 font-mono-num text-sm uppercase text-white outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  disabled={isBusy || joinCode.trim().length < 4}
                  onClick={() => onJoinRoom(joinCode.trim().toUpperCase())}
                  className="rounded-lg border border-white/12 bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
                >
                  {isBusy ? '...' : 'Join'}
                </button>
              </div>

              <div className="pt-2">
                <div className="mb-2 flex items-center justify-between text-xs text-slate-400">
                  <span>Open Public Rooms</span>
                  <button
                    type="button"
                    onClick={() => void fetchRooms()}
                    className="flex items-center gap-1 hover:text-white"
                  >
                    <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                </div>
                <div className="max-h-36 space-y-2 overflow-y-auto">
                  {rooms.length === 0 ? (
                    <div className="rounded-lg border border-white/8 bg-[#0d1017] px-3 py-4 text-center text-xs text-slate-500">
                      No public rooms active right now. Create one to begin.
                    </div>
                  ) : (
                    rooms.map((r) => (
                      <div
                        key={r.code}
                        className="flex items-center justify-between rounded-lg border border-white/10 bg-[#0d1017] px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-medium text-white">{r.name}</div>
                          <div className="text-slate-400 font-mono-num">
                            {r.code} · {r.playerCount}/{r.maxPlayers} · Wave {r.wave}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => onJoinRoom(r.code)}
                          className="rounded-md bg-slate-800 px-3 py-1.5 font-medium text-white hover:bg-amber-500 hover:text-slate-950 disabled:opacity-40"
                        >
                          Join
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
