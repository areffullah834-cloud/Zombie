import { useEffect, useState } from 'react';
import { Copy, Check, Users, Play, RefreshCw, X } from 'lucide-react';
import { MultiplayerRoomInfo } from '../types/game';

interface MultiplayerLobbyProps {
  mode: 'multiplayer' | 'coop';
  playerName: string;
  activeRoom: MultiplayerRoomInfo | null;
  myPlayerId: string | null;
  connectionError: string | null;
  onCreateRoom: (roomName: string, mode: 'multiplayer' | 'coop', isPrivate: boolean) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onStartMatch: () => void;
  onClose: () => void;
}

export function MultiplayerLobby({
  mode,
  playerName,
  activeRoom,
  myPlayerId,
  connectionError,
  onCreateRoom,
  onJoinRoom,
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

  const isHost = Boolean(activeRoom?.players.find((p) => p.id === myPlayerId)?.isHost);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#090b0f]/86 p-4">
      <div className="w-full max-w-2xl rounded-xl border border-white/12 bg-[#12161f] p-6">
        <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              {mode === 'coop' ? 'Private Friends Co-op' : 'Multiplayer Zombie Survival'}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Real-time squad rooms powered by WebSocket sync · Up to 4 players per sector
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close lobby"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {connectionError && (
          <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
            {connectionError}
          </div>
        )}

        {activeRoom ? (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-teal-500/30 bg-teal-500/10 px-4 py-3">
              <div>
                <div className="text-xs text-teal-300">
                  {activeRoom.isPrivate ? 'Private Squad Code' : 'Public Room Code'}
                </div>
                <div className="mt-0.5 flex items-center gap-2 font-mono-num text-2xl font-bold tracking-widest text-white">
                  <span>{activeRoom.code}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(activeRoom.code);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1600);
                    }}
                    className="rounded-md border border-white/15 bg-slate-900 p-1.5 text-slate-300 hover:text-white"
                    aria-label="Copy room code"
                  >
                    {copied ? <Check className="h-4 w-4 text-teal-400" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="text-right text-xs text-slate-300">
                <div className="font-semibold text-white">{activeRoom.name}</div>
                <div className="mt-0.5 font-mono-num">{activeRoom.playerCount}/{activeRoom.maxPlayers} Connected</div>
              </div>
            </div>

            <div>
              <div className="mb-2 text-xs font-medium text-slate-400">Connected Squad</div>
              <div className="divide-y divide-white/8 rounded-lg border border-white/10 bg-[#0d1017]">
                {activeRoom.players.map((p) => (
                  <div key={p.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                    <div className="flex items-center gap-2.5">
                      <Users className="h-4 w-4 text-teal-400" />
                      <span className="font-medium text-white">{p.name}</span>
                    </div>
                    <span className="text-xs text-slate-400">
                      {p.isHost ? 'Host' : 'Member'}
                      {p.id === myPlayerId ? ' · You' : ''}
                    </span>
                  </div>
                ))}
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
                  onClick={onStartMatch}
                  className="flex items-center gap-2 rounded-lg bg-amber-500 px-6 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <Play className="h-4 w-4" />
                  Launch Co-op Wave 1
                </button>
              ) : (
                <span className="text-xs text-slate-400">Waiting for host to start the wave...</span>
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
                onClick={() => onCreateRoom(roomName.trim() || 'Squad Sector', mode, isPrivate)}
                className="w-full rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400"
              >
                Create Room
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
                  disabled={joinCode.trim().length < 4}
                  onClick={() => onJoinRoom(joinCode.trim().toUpperCase())}
                  className="rounded-lg border border-white/12 bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-40"
                >
                  Join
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
                          onClick={() => onJoinRoom(r.code)}
                          className="rounded-md bg-slate-800 px-3 py-1.5 font-medium text-white hover:bg-amber-500 hover:text-slate-950"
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
