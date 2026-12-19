import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, 'data');
const LEADERBOARD_FILE = path.join(DATA_DIR, 'leaderboard.json');

interface LeaderboardEntry {
  id: string;
  playerName: string;
  mode: string;
  wave: number;
  score: number;
  kills: number;
  bossesDefeated: number;
  timestamp: string;
}

interface RoomPlayer {
  id: string;
  name: string;
  ws: WebSocket;
  score: number;
  kills: number;
  health: number;
  isHost: boolean;
  ready: boolean;
  x: number;
  z: number;
  yaw: number;
}

interface ServerEnemy {
  id: string;
  type: 'normal' | 'fast' | 'heavy' | 'mutant' | 'boss';
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  stage: 1 | 2 | 3;
}

interface GameRoom {
  code: string;
  name: string;
  mode: 'multiplayer' | 'coop';
  isPrivate: boolean;
  status: 'waiting' | 'playing';
  wave: number;
  players: Map<string, RoomPlayer>;
  enemies: Map<string, ServerEnemy>;
  enemySeq: number;
  chat: { id: string; sender: string; text: string; ts: number }[];
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadLeaderboard(): LeaderboardEntry[] {
  ensureDataDir();
  try {
    if (!fs.existsSync(LEADERBOARD_FILE)) {
      return [];
    }
    const raw = fs.readFileSync(LEADERBOARD_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLeaderboard(entries: LeaderboardEntry[]) {
  ensureDataDir();
  fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(entries.slice(0, 50), null, 2), 'utf-8');
}

let leaderboard = loadLeaderboard();

const rooms = new Map<string, GameRoom>();

function sanitizeText(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[<>]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return rooms.has(code) ? makeRoomCode() : code;
}

function buildWaveEnemies(room: GameRoom, wave: number): ServerEnemy[] {
  const spawned: ServerEnemy[] = [];
  const addEnemy = (type: ServerEnemy['type']) => {
    room.enemySeq += 1;
    const angle = Math.random() * Math.PI * 2;
    const dist = 8.5 + Math.random() * 4.0;
    const scale = 1 + (wave - 1) * 0.14;
    const baseHp: Record<ServerEnemy['type'], number> = {
      normal: 90,
      fast: 65,
      heavy: 240,
      mutant: 190,
      boss: 1100,
    };
    const maxHp = Math.round(baseHp[type] * scale);
    spawned.push({
      id: `z_${wave}_${room.enemySeq}`,
      type,
      hp: maxHp,
      maxHp,
      x: Number((Math.cos(angle) * dist).toFixed(2)),
      z: Number((Math.sin(angle) * dist).toFixed(2)),
      stage: 1,
    });
  };

  if (wave === 1) {
    for (let i = 0; i < 3; i++) addEnemy('normal');
  } else if (wave === 2) {
    for (let i = 0; i < 5; i++) addEnemy('normal');
  } else if (wave === 3) {
    for (let i = 0; i < 8; i++) addEnemy('normal');
  } else if (wave % 10 === 0) {
    addEnemy('boss');
    const escort = Math.min(6, 2 + Math.floor(wave / 5));
    for (let i = 0; i < escort; i++) {
      addEnemy(i % 2 === 0 ? 'fast' : 'normal');
    }
  } else {
    const total = Math.min(18, 4 + wave * 2);
    for (let i = 0; i < total; i++) {
      const r = Math.random();
      if (wave >= 7 && r < 0.18) addEnemy('mutant');
      else if (wave >= 5 && r < 0.36) addEnemy('heavy');
      else if (wave >= 4 && r < 0.62) addEnemy('fast');
      else addEnemy('normal');
    }
  }
  return spawned;
}

function serializeRoom(room: GameRoom) {
  return {
    code: room.code,
    name: room.name,
    mode: room.mode,
    isPrivate: room.isPrivate,
    status: room.status,
    wave: room.wave,
    playerCount: room.players.size,
    maxPlayers: 4,
    players: Array.from(room.players.values()).map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      kills: p.kills,
      health: p.health,
      isHost: p.isHost,
      ready: p.ready,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
    })),
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcast(room: GameRoom, payload: unknown, exceptPlayerId?: string) {
  const data = JSON.stringify(payload);
  for (const player of room.players.values()) {
    if (exceptPlayerId && player.id === exceptPlayerId) continue;
    if (player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(data);
    }
  }
}

function leaveCurrentRoom(playerId: string, currentCode: string | null) {
  if (!currentCode) return;
  const room = rooms.get(currentCode);
  if (!room) return;
  const leaving = room.players.get(playerId);
  room.players.delete(playerId);
  if (room.players.size === 0) {
    rooms.delete(currentCode);
    return;
  }
  if (leaving?.isHost) {
    const next = room.players.values().next().value;
    if (next) next.isHost = true;
  }
  broadcast(room, { type: 'room:update', room: serializeRoom(room) });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/leaderboard', (_req, res) => {
    res.json({ entries: leaderboard });
  });

  app.post('/api/leaderboard', (req, res) => {
    const body = req.body ?? {};
    const validModes = new Set([
      'survival',
      'endless',
      'boss_challenge',
      'drone_battle',
      'drone_vs_zombie',
      'multiplayer',
      'coop',
    ]);
    const mode = typeof body.mode === 'string' && validModes.has(body.mode) ? body.mode : 'survival';
    const score = Number.isFinite(Number(body.score)) ? Math.max(0, Math.min(10_000_000, Math.floor(Number(body.score)))) : 0;
    const wave = Number.isFinite(Number(body.wave)) ? Math.max(1, Math.min(999, Math.floor(Number(body.wave)))) : 1;
    const kills = Number.isFinite(Number(body.kills)) ? Math.max(0, Math.min(100_000, Math.floor(Number(body.kills)))) : 0;
    const bossesDefeated = Number.isFinite(Number(body.bossesDefeated))
      ? Math.max(0, Math.min(1000, Math.floor(Number(body.bossesDefeated))))
      : 0;

    if (score <= 0 && kills <= 0) {
      res.status(400).json({ error: 'Run score must be greater than zero.' });
      return;
    }

    const entry: LeaderboardEntry = {
      id: crypto.randomUUID(),
      playerName: sanitizeText(body.playerName, 20, 'Survivor'),
      mode,
      wave,
      score,
      kills,
      bossesDefeated,
      timestamp: new Date().toISOString(),
    };

    leaderboard = [...leaderboard, entry]
      .sort((a, b) => b.score - a.score || b.wave - a.wave || b.kills - a.kills)
      .slice(0, 50);

    saveLeaderboard(leaderboard);
    res.status(201).json({ entry, entries: leaderboard });
  });

  app.get('/api/rooms', (_req, res) => {
    const publicRooms = Array.from(rooms.values())
      .filter((r) => !r.isPrivate)
      .map(serializeRoom);
    res.json({ rooms: publicRooms });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const aliveSockets = new WeakMap<WebSocket, boolean>();

  // Heartbeat keepalive so mobile browsers and reverse proxies don't drop idle sockets
  const heartbeat = setInterval(() => {
    for (const client of wss.clients) {
      if (aliveSockets.get(client) === false) {
        client.terminate();
        continue;
      }
      aliveSockets.set(client, false);
      try {
        client.ping();
      } catch {
        // Ignore ping errors on closing sockets
      }
    }
  }, 25_000);
  wss.on('close', () => clearInterval(heartbeat));

  wss.on('connection', (ws) => {
    const playerId = crypto.randomUUID();
    let activeRoomCode: string | null = null;
    aliveSockets.set(ws, true);

    ws.on('pong', () => {
      aliveSockets.set(ws, true);
    });

    ws.on('error', () => {
      leaveCurrentRoom(playerId, activeRoomCode);
      activeRoomCode = null;
    });

    sendJson(ws, { type: 'session:ready', playerId });

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'room:create') {
        leaveCurrentRoom(playerId, activeRoomCode);
        const code = makeRoomCode();
        const mode = msg.mode === 'coop' ? 'coop' : 'multiplayer';
        const isPrivate = Boolean(msg.isPrivate || mode === 'coop');
        const room: GameRoom = {
          code,
          name: sanitizeText(msg.roomName, 28, isPrivate ? 'Friends Squad' : 'Public Sector'),
          mode,
          isPrivate,
          status: 'waiting',
          wave: 1,
          players: new Map(),
          enemies: new Map(),
          enemySeq: 0,
          chat: [],
        };
        const player: RoomPlayer = {
          id: playerId,
          name: sanitizeText(msg.playerName, 20, 'Survivor'),
          ws,
          score: 0,
          kills: 0,
          health: 100,
          isHost: true,
          ready: true,
          x: 0,
          z: 0,
          yaw: 0,
        };
        room.players.set(playerId, player);
        rooms.set(code, room);
        activeRoomCode = code;
        sendJson(ws, { type: 'room:joined', room: serializeRoom(room), playerId, chat: room.chat });
        return;
      }

      if (type === 'room:join') {
        const code = sanitizeText(msg.code, 8, '').toUpperCase();
        if (!code || code.length < 4) {
          sendJson(ws, { type: 'room:error', message: 'Please enter a valid 5-character room code.' });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room:error', message: `Room "${code}" was not found. Check the code and try again.` });
          return;
        }
        if (room.players.size >= 4 && !room.players.has(playerId)) {
          sendJson(ws, { type: 'room:error', message: 'Room is full (4/4 players connected).' });
          return;
        }
        if (activeRoomCode && activeRoomCode !== code) {
          leaveCurrentRoom(playerId, activeRoomCode);
        }
        const offset = room.players.size * 1.4 - 1.4;
        const player: RoomPlayer = {
          id: playerId,
          name: sanitizeText(msg.playerName, 20, 'Survivor'),
          ws,
          score: 0,
          kills: 0,
          health: 100,
          isHost: false,
          ready: false,
          x: offset,
          z: 0,
          yaw: 0,
        };
        room.players.set(playerId, player);
        activeRoomCode = code;
        sendJson(ws, {
          type: 'room:joined',
          room: serializeRoom(room),
          playerId,
          chat: room.chat,
          enemies: Array.from(room.enemies.values()),
        });
        broadcast(room, { type: 'room:update', room: serializeRoom(room) }, playerId);
        return;
      }

      if (type === 'room:leave') {
        leaveCurrentRoom(playerId, activeRoomCode);
        activeRoomCode = null;
        return;
      }

      if (!activeRoomCode) return;
      const room = rooms.get(activeRoomCode);
      if (!room) return;
      const player = room.players.get(playerId);
      if (!player) return;

      if (type === 'room:ready') {
        player.ready = typeof msg.ready === 'boolean' ? msg.ready : !player.ready;
        broadcast(room, { type: 'room:update', room: serializeRoom(room) });
        return;
      }

      if (type === 'room:start') {
        if (!player.isHost) {
          sendJson(ws, { type: 'room:error', message: 'Only the room host can start the match.' });
          return;
        }
        room.status = 'playing';
        room.wave = 1;
        room.enemies.clear();
        for (const p of room.players.values()) {
          p.score = 0;
          p.kills = 0;
          p.health = 100;
        }
        const waveEnemies = buildWaveEnemies(room, 1);
        for (const e of waveEnemies) room.enemies.set(e.id, e);
        broadcast(room, {
          type: 'match:started',
          room: serializeRoom(room),
          wave: room.wave,
          enemies: waveEnemies,
        });
        return;
      }

      if (type === 'player:pose') {
        player.x = Number.isFinite(Number(msg.x)) ? Math.max(-12, Math.min(12, Number(msg.x))) : player.x;
        player.z = Number.isFinite(Number(msg.z)) ? Math.max(-12, Math.min(12, Number(msg.z))) : player.z;
        player.yaw = Number.isFinite(Number(msg.yaw)) ? Number(msg.yaw) : player.yaw;
        player.health = Number.isFinite(Number(msg.health)) ? Math.max(0, Math.min(100, Number(msg.health))) : player.health;
        broadcast(
          room,
          {
            type: 'player:pose',
            playerId,
            x: player.x,
            z: player.z,
            yaw: player.yaw,
            health: player.health,
          },
          playerId
        );
        return;
      }

      if (type === 'player:fire') {
        broadcast(
          room,
          {
            type: 'player:tracer',
            playerId,
            from: msg.from,
            to: msg.to,
            color: sanitizeText(msg.color, 16, '#f59e0b'),
          },
          playerId
        );

        const targetId = typeof msg.enemyId === 'string' ? msg.enemyId : null;
        const dmg = Number.isFinite(Number(msg.damage)) ? Math.max(0, Math.min(1000, Number(msg.damage))) : 0;
        if (targetId && dmg > 0) {
          const enemy = room.enemies.get(targetId);
          if (enemy) {
            enemy.hp = Math.max(0, enemy.hp - dmg);
            const ratio = enemy.hp / enemy.maxHp;
            enemy.stage = enemy.type === 'boss' ? (ratio <= 0.33 ? 3 : ratio <= 0.66 ? 2 : 1) : 1;
            if (enemy.hp <= 0) {
              room.enemies.delete(targetId);
              const pts =
                enemy.type === 'boss' ? 1200 : enemy.type === 'heavy' ? 240 : enemy.type === 'mutant' ? 280 : enemy.type === 'fast' ? 150 : 100;
              player.kills += 1;
              player.score += pts;
              broadcast(room, {
                type: 'enemy:killed',
                enemyId: targetId,
                byPlayerId: playerId,
                score: player.score,
                kills: player.kills,
                room: serializeRoom(room),
              });
              if (room.enemies.size === 0 && room.status === 'playing') {
                room.wave += 1;
                const nextEnemies = buildWaveEnemies(room, room.wave);
                for (const ne of nextEnemies) room.enemies.set(ne.id, ne);
                setTimeout(() => {
                  if (rooms.has(room.code) && room.players.size > 0) {
                    broadcast(room, {
                      type: 'wave:spawned',
                      wave: room.wave,
                      enemies: nextEnemies,
                      room: serializeRoom(room),
                    });
                  }
                }, 2600);
              }
            } else {
              broadcast(room, {
                type: 'enemy:hit',
                enemyId: targetId,
                hp: enemy.hp,
                maxHp: enemy.maxHp,
                stage: enemy.stage,
                byPlayerId: playerId,
              });
            }
          }
        }
        return;
      }

      if (type === 'room:chat') {
        const text = sanitizeText(msg.text, 140, '');
        if (!text) return;
        const entry = {
          id: crypto.randomUUID(),
          sender: player.name,
          text,
          ts: Date.now(),
        };
        room.chat = [...room.chat, entry].slice(-25);
        broadcast(room, { type: 'room:chat', entry });
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(playerId, activeRoomCode);
      activeRoomCode = null;
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Dead Sector AR server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
