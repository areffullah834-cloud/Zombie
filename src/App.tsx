import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EnvironmentId,
  FloatingDamageEvent,
  GameMode,
  GameSettings,
  HudSnapshot,
  LeaderboardEntry,
  MultiplayerRoomInfo,
  NetworkEnemyState,
  PlayerProfile,
  WeaponId,
  ZombieSkinId,
} from './types/game';
import { ENVIRONMENTS, WEAPONS, ZOMBIE_SKINS } from './game/catalog';
import { computeLevelFromXp, loadProfile, saveProfile } from './game/storage';
import { ZombieArEngine } from './game/engine';
import { Dashboard } from './components/Dashboard';
import { GameHud } from './components/GameHud';
import { MultiplayerLobby } from './components/MultiplayerLobby';

const INITIAL_HUD: HudSnapshot = {
  phase: 'lobby',
  mode: 'survival',
  wave: 1,
  score: 0,
  kills: 0,
  headshots: 0,
  combo: 0,
  coinsEarned: 0,
  xpEarned: 0,
  health: 100,
  maxHealth: 100,
  enemiesRemaining: 0,
  dronesRemaining: 0,
  alliedDronesActive: 0,
  weaponId: 'm4a1',
  ammo: 30,
  magSize: 30,
  reloading: false,
  reloadProgress: 0,
  hitmarkerKind: 'none',
  damageFlash: 0,
  boss: null,
  bossIntroTitle: null,
  arActive: false,
  arStatus: 'off',
  obstacleCount: 0,
  waveBanner: null,
  pointerLocked: false,
  spreadFactor: 0,
  bossesDefeated: 0,
  teammates: [],
  roomCode: null,
  roomChat: [],
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const engineRef = useRef<ZombieArEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const myIdRef = useRef<string | null>(null);
  const roomChatRef = useRef<HudSnapshot['roomChat']>([]);

  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [popups, setPopups] = useState<FloatingDamageEvent[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardSubmitted, setLeaderboardSubmitted] = useState(false);

  // Multiplayer UI state
  const [mpLobbyMode, setMpLobbyMode] = useState<'multiplayer' | 'coop' | null>(null);
  const [activeRoom, setActiveRoom] = useState<MultiplayerRoomInfo | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);
  const [wsStatus, setWsStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [mpBusy, setMpBusy] = useState(false);

  const profileRef = useRef(profile);
  profileRef.current = profile;

  const updateProfile = useCallback((updater: (prev: PlayerProfile) => PlayerProfile) => {
    setProfile((prev) => {
      const next = updater(prev);
      saveProfile(next);
      return next;
    });
  }, []);

  const fetchLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true);
    try {
      const res = await fetch('/api/leaderboard');
      if (res.ok) {
        const data = (await res.json()) as { entries: LeaderboardEntry[] };
        setLeaderboard(data.entries ?? []);
      }
    } catch {
      // Ignore offline fetch failure
    } finally {
      setLeaderboardLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLeaderboard();
  }, [fetchLeaderboard]);

  // Mount Three.js AR Engine once
  useEffect(() => {
    if (!mountRef.current || engineRef.current) return;
    const engine = new ZombieArEngine(mountRef.current, {
      onHudUpdate: (snap) => setHud(snap),
      onDamagePopup: (popup) => {
        setPopups((prev) => [...prev.slice(-14), popup]);
        window.setTimeout(() => {
          setPopups((prev) => prev.filter((p) => p.id !== popup.id));
        }, 620);
      },
      onMissionEvent: (metric, amount = 1) => {
        updateProfile((prev) => ({
          ...prev,
          missions: prev.missions.map((m) =>
            m.metric === metric && !m.claimed ? { ...m, progress: Math.min(m.target, m.progress + amount) } : m
          ),
        }));
      },
      onRunEnded: (summary) => {
        updateProfile((prev) => {
          const nextXp = prev.xp + summary.xpEarned;
          return {
            ...prev,
            coins: prev.coins + summary.coinsEarned,
            xp: nextXp,
            level: computeLevelFromXp(nextXp),
            totalKills: prev.totalKills + summary.kills,
            bossesDefeated: prev.bossesDefeated + summary.bossesDefeated,
            highestWave: Math.max(prev.highestWave, summary.wave),
            bestScore: Math.max(prev.bestScore, summary.score),
          };
        });
      },
      onArStreamReady: (stream) => {
        const vid = videoRef.current;
        if (!vid) return;
        if (stream) {
          if (vid.srcObject === stream) return;
          vid.srcObject = stream;
          const attemptPlay = () => {
            if (vid.srcObject !== stream) return;
            const playPromise = vid.play();
            if (playPromise !== undefined) {
              playPromise.catch((err: unknown) => {
                // Ignore harmless AbortError caused by rapid AR camera toggle or unmount
                if (err instanceof DOMException && err.name === 'AbortError') return;
                if (err instanceof DOMException && err.name === 'NotAllowedError') return;
              });
            }
          };
          if (vid.readyState >= 2) {
            attemptPlay();
          } else {
            vid.onloadedmetadata = attemptPlay;
          }
        } else {
          vid.onloadedmetadata = null;
          vid.pause();
          vid.srcObject = null;
        }
      },
      onNetworkFire: (payload) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'player:fire', ...payload }));
        }
      },
      onNetworkPose: (payload) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'player:pose', ...payload }));
        }
      },
    });
    engineRef.current = engine;

    const p = profileRef.current;
    engine.configure({
      environmentId: p.equippedEnvironment,
      skinId: p.equippedSkin,
      weaponId: p.equippedWeapon,
      unlockedWeapons: p.unlockedWeapons,
      settings: p.settings,
    });

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [updateProfile]);

  // Keep engine configuration synced with profile changes
  useEffect(() => {
    engineRef.current?.configure({
      environmentId: profile.equippedEnvironment,
      skinId: profile.equippedSkin,
      weaponId: profile.equippedWeapon,
      unlockedWeapons: profile.unlockedWeapons,
      settings: profile.settings,
    });
  }, [
    profile.equippedEnvironment,
    profile.equippedSkin,
    profile.equippedWeapon,
    profile.unlockedWeapons,
    profile.settings,
  ]);

  // WebSocket helper with explicit status, timeout, and error reporting
  const ensureSocket = useCallback((): WebSocket => {
    const existing = wsRef.current;
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
      return existing;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    setWsStatus('connecting');
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
    ws.onopen = () => {
      if (wsRef.current === ws) {
        setWsStatus('connected');
        setMpError((prev) => (prev?.includes('connecting') || prev?.includes('Connection') ? null : prev));
      }
    };
    ws.onerror = () => {
      if (wsRef.current === ws) {
        setWsStatus('error');
        setMpBusy(false);
        setMpError('Connection to multiplayer server failed. Tap Retry to reconnect.');
      }
    };
    ws.onmessage = (event) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const type = String(msg.type || '');
      if (type === 'session:ready') {
        const pid = String(msg.playerId);
        myIdRef.current = pid;
        setMyPlayerId(pid);
        setWsStatus('connected');
      } else if (type === 'room:joined') {
        const room = msg.room as MultiplayerRoomInfo;
        setActiveRoom(room);
        setMpError(null);
        setMpBusy(false);
        engineRef.current?.setTeammates(room.players, myIdRef.current);
        if (Array.isArray(msg.chat)) {
          roomChatRef.current = msg.chat as HudSnapshot['roomChat'];
          engineRef.current?.setRoomChat(roomChatRef.current);
        }
      } else if (type === 'room:update') {
        const room = msg.room as MultiplayerRoomInfo;
        setActiveRoom(room);
        setMpBusy(false);
        engineRef.current?.setTeammates(room.players, myIdRef.current);
      } else if (type === 'room:error') {
        setMpBusy(false);
        setMpError(String(msg.message ?? 'Unable to join room.'));
      } else if (type === 'match:started') {
        const room = msg.room as MultiplayerRoomInfo;
        const enemies = (msg.enemies as NetworkEnemyState[]) ?? [];
        setActiveRoom(room);
        setMpLobbyMode(null);
        setMpBusy(false);
        setLeaderboardSubmitted(false);
        engineRef.current?.startGame(room.mode, { roomCode: room.code, networkEnemies: enemies });
        engineRef.current?.setTeammates(room.players, myIdRef.current);
      } else if (type === 'wave:spawned') {
        const room = msg.room as MultiplayerRoomInfo;
        const enemies = (msg.enemies as NetworkEnemyState[]) ?? [];
        setActiveRoom(room);
        engineRef.current?.spawnNetworkEnemies(enemies, Number(msg.wave) || room.wave);
      } else if (type === 'player:pose') {
        engineRef.current?.updateRemotePose(
          String(msg.playerId),
          Number(msg.x),
          Number(msg.z),
          Number(msg.yaw),
          Number(msg.health)
        );
      } else if (type === 'player:tracer') {
        engineRef.current?.applyRemoteTracer(
          msg.from as [number, number, number],
          msg.to as [number, number, number],
          String(msg.color || '#14b8a6')
        );
      } else if (type === 'enemy:hit') {
        engineRef.current?.applyRemoteEnemyHit(
          String(msg.enemyId),
          Number(msg.hp),
          Number(msg.maxHp),
          (Number(msg.stage) as 1 | 2 | 3) || 1
        );
      } else if (type === 'enemy:killed') {
        const room = msg.room as MultiplayerRoomInfo;
        setActiveRoom(room);
        engineRef.current?.applyRemoteEnemyKill(String(msg.enemyId));
      } else if (type === 'room:chat') {
        const entry = msg.entry as HudSnapshot['roomChat'][number];
        roomChatRef.current = [...roomChatRef.current, entry].slice(-25);
        engineRef.current?.setRoomChat(roomChatRef.current);
      }
    };
    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
        setWsStatus('idle');
        setMpBusy(false);
      }
    };
    wsRef.current = ws;
    return ws;
  }, []);

  const sendWs = useCallback(
    (payload: Record<string, unknown>, expectAck = false) => {
      let ws: WebSocket;
      try {
        ws = ensureSocket();
      } catch {
        setWsStatus('error');
        setMpBusy(false);
        setMpError('Unable to open multiplayer connection. Please retry.');
        return;
      }

      if (expectAck) {
        setMpBusy(true);
        setMpError(null);
      }

      const sendNow = () => {
        try {
          ws.send(JSON.stringify(payload));
        } catch {
          setMpBusy(false);
          setMpError('Failed to send request to server. Please retry.');
        }
      };

      if (ws.readyState === WebSocket.OPEN) {
        sendNow();
        if (expectAck) {
          window.setTimeout(() => {
            setMpBusy((prev) => {
              if (prev) setMpError((cur) => cur ?? 'Server took too long to respond. Please retry.');
              return false;
            });
          }, 8000);
        }
      } else {
        let settled = false;
        const timer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          setMpBusy(false);
          setWsStatus('error');
          setMpError('Timed out connecting to multiplayer server. Check connection and retry.');
        }, 8000);

        ws.addEventListener(
          'open',
          () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            sendNow();
          },
          { once: true }
        );
        ws.addEventListener(
          'close',
          () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            setMpBusy(false);
            setMpError('Connection closed before request completed. Tap Retry to reconnect.');
          },
          { once: true }
        );
      }
    },
    [ensureSocket]
  );

  const handleStartMode = useCallback(
    async (mode: GameMode) => {
      setLeaderboardSubmitted(false);
      if (profile.settings.arCameraPreferred && !hud.arActive) {
        await engineRef.current?.toggleArCamera(true);
      }
      engineRef.current?.startGame(mode);
    },
    [profile.settings.arCameraPreferred, hud.arActive]
  );

  const handleBuyOrEquipWeapon = useCallback(
    (id: WeaponId) => {
      const def = WEAPONS.find((w) => w.id === id);
      if (!def) return;
      updateProfile((prev) => ({
        ...prev,
        equippedWeapon: id,
      }));
    },
    [updateProfile]
  );

  const handleBuyOrEquipEnvironment = useCallback(
    (id: EnvironmentId) => {
      const def = ENVIRONMENTS.find((e) => e.id === id);
      if (!def) return;
      updateProfile((prev) => {
        if (prev.unlockedEnvironments.includes(id)) {
          return { ...prev, equippedEnvironment: id };
        }
        if (prev.coins < def.price) return prev;
        return {
          ...prev,
          coins: prev.coins - def.price,
          unlockedEnvironments: [...prev.unlockedEnvironments, id],
          equippedEnvironment: id,
        };
      });
    },
    [updateProfile]
  );

  const handleBuyOrEquipSkin = useCallback(
    (id: ZombieSkinId) => {
      const def = ZOMBIE_SKINS.find((s) => s.id === id);
      if (!def) return;
      updateProfile((prev) => {
        if (prev.unlockedSkins.includes(id)) {
          return { ...prev, equippedSkin: id };
        }
        if (prev.coins < def.price) return prev;
        return {
          ...prev,
          coins: prev.coins - def.price,
          unlockedSkins: [...prev.unlockedSkins, id],
          equippedSkin: id,
        };
      });
    },
    [updateProfile]
  );

  const handleClaimMission = useCallback(
    (missionId: string) => {
      updateProfile((prev) => {
        const m = prev.missions.find((x) => x.id === missionId);
        if (!m || m.claimed || m.progress < m.target) return prev;
        const nextXp = prev.xp + m.rewardXp;
        return {
          ...prev,
          coins: prev.coins + m.rewardCoins,
          xp: nextXp,
          level: computeLevelFromXp(nextXp),
          missions: prev.missions.map((x) => (x.id === missionId ? { ...x, claimed: true } : x)),
        };
      });
    },
    [updateProfile]
  );

  const handleSubmitLeaderboard = useCallback(async () => {
    if (leaderboardSubmitted || hud.score <= 0) return;
    try {
      const res = await fetch('/api/leaderboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerName: profile.callsign,
          mode: hud.mode,
          wave: hud.wave,
          score: hud.score,
          kills: hud.kills,
          bossesDefeated: hud.bossesDefeated,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { entries: LeaderboardEntry[] };
        setLeaderboard(data.entries ?? []);
        setLeaderboardSubmitted(true);
      }
    } catch {
      // Ignore network error
    }
  }, [leaderboardSubmitted, hud, profile.callsign]);

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#090b0f]">
      {/* Live AR Camera Passthrough Layer (behind transparent WebGL canvas) */}
      <video
        ref={videoRef}
        playsInline
        muted
        className={`fixed inset-0 h-full w-full object-cover ${hud.arActive ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      />

      {/* Isolated Three.js WebGL Mount Container */}
      <div ref={mountRef} className="fixed inset-0 z-0 h-full w-full" />

      {/* Dashboard Overlay (Lobby phase) */}
      {hud.phase === 'lobby' && (
        <Dashboard
          profile={profile}
          leaderboard={leaderboard}
          leaderboardLoading={leaderboardLoading}
          onStartMode={(m) => void handleStartMode(m)}
          onOpenMultiplayer={(m) => {
            setMpError(null);
            setMpLobbyMode(m);
            ensureSocket();
          }}
          onBuyOrEquipWeapon={handleBuyOrEquipWeapon}
          onBuyOrEquipEnvironment={handleBuyOrEquipEnvironment}
          onBuyOrEquipSkin={handleBuyOrEquipSkin}
          onClaimMission={handleClaimMission}
          onUpdateSettings={(partial: Partial<GameSettings>) =>
            updateProfile((prev) => ({ ...prev, settings: { ...prev.settings, ...partial } }))
          }
          onUpdateCallsign={(name) => updateProfile((prev) => ({ ...prev, callsign: name }))}
          onRefreshLeaderboard={() => void fetchLeaderboard()}
        />
      )}

      {/* Active Gameplay HUD */}
      {hud.phase !== 'lobby' && (
        <GameHud
          hud={hud}
          popups={popups}
          unlockedWeapons={profile.unlockedWeapons}
          settings={profile.settings}
          onFire={() => engineRef.current?.triggerFire()}
          onFireHeld={(held) => engineRef.current?.setFiringHeld(held)}
          onReload={() => engineRef.current?.triggerReload()}
          onEquipWeapon={(id) => {
            engineRef.current?.equipWeapon(id);
            updateProfile((prev) => ({ ...prev, equippedWeapon: id }));
          }}
          onArmoryOpenChange={(open) => engineRef.current?.setPausedForOverlay(open)}
          onTogglePause={() => engineRef.current?.togglePause()}
          onToggleAr={() => void engineRef.current?.toggleArCamera()}
          onPlaceObstacle={() => engineRef.current?.placeArObstacle()}
          onTogglePointerLock={() => engineRef.current?.togglePointerLock()}
          onToggleAudio={() =>
            updateProfile((prev) => {
              const muted = prev.settings.sfxVolume <= 0.01 && prev.settings.musicVolume <= 0.01;
              return {
                ...prev,
                settings: {
                  ...prev.settings,
                  sfxVolume: muted ? 0.75 : 0,
                  musicVolume: muted ? 0.35 : 0,
                },
              };
            })
          }
          onReturnLobby={() => {
            if (activeRoom) {
              sendWs({ type: 'room:leave' });
              setActiveRoom(null);
            }
            engineRef.current?.returnToLobby();
          }}
          onRestart={(mode) => void handleStartMode(mode)}
          onSubmitLeaderboard={() => void handleSubmitLeaderboard()}
          leaderboardSubmitted={leaderboardSubmitted}
          onVirtualMove={(x, y) => engineRef.current?.setVirtualMove(x, y)}
          onSendChat={(text) => sendWs({ type: 'room:chat', text })}
        />
      )}

      {/* Multiplayer / Co-op Lobby Modal */}
      {mpLobbyMode && (
        <MultiplayerLobby
          mode={mpLobbyMode}
          playerName={profile.callsign}
          activeRoom={activeRoom}
          myPlayerId={myPlayerId}
          connectionError={mpError}
          wsStatus={wsStatus}
          isBusy={mpBusy}
          onRetryConnect={() => {
            setMpError(null);
            if (wsRef.current) {
              wsRef.current.close();
              wsRef.current = null;
            }
            ensureSocket();
          }}
          onCreateRoom={(roomName, mode, isPrivate) =>
            sendWs({ type: 'room:create', roomName, mode, isPrivate, playerName: profile.callsign }, true)
          }
          onJoinRoom={(code) => sendWs({ type: 'room:join', code, playerName: profile.callsign }, true)}
          onToggleReady={() => sendWs({ type: 'room:ready' })}
          onLeaveRoom={() => {
            sendWs({ type: 'room:leave' });
            setActiveRoom(null);
            setMpBusy(false);
          }}
          onStartMatch={() => sendWs({ type: 'room:start' }, true)}
          onClose={() => {
            setMpBusy(false);
            setMpLobbyMode(null);
          }}
        />
      )}
    </div>
  );
}
