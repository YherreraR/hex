/*
 * Servidor del juego Hex online (dos jugadores).
 * Sin dependencias: sólo módulos nativos de Node (http, os, fs, path, crypto).
 *
 *   node web/server.js            -> http://localhost:8080
 *   PORT=3000 node web/server.js
 *
 * Arquitectura:
 *  - El servidor es la autoridad: guarda el estado de cada sala y valida cada jugada.
 *  - Salas identificadas por un código de 6 caracteres (sin caracteres ambiguos).
 *  - Cada jugador recibe un token secreto (slot 1 = anfitrión, slot 2 = invitado).
 *  - Tiempo real por Server-Sent Events (GET /api/events?code=...&token=...).
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const HexEngine = require('./engine.js');

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '0.0.0.0';
const WEB_DIR = __dirname;
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;       // salas vacías: 2 h
const SSE_HEARTBEAT_MS = 15000;
const MAX_BODY_BYTES = 16 * 1024;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I
const VALID_SIZES = [7, 9, 11, 13];
const MAX_NAME = 20;

/** @type {Map<string, any>} */
const rooms = new Map();

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function randomCode() {
  for (let attempt = 0; attempt < 50; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    if (!rooms.has(code)) return code;
  }
  throw new Error('No se pudo generar un código de sala');
}

function randomToken() {
  return crypto.randomBytes(18).toString('hex');
}

function sanitizeName(raw) {
  if (typeof raw !== 'string') return '';
  // Quita caracteres de control y recorta espacios.
  return raw.replace(/[\u0000-\u001F\u007F<>]/g, '').trim().slice(0, MAX_NAME);
}

function normalizeCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Cuerpo demasiado grande'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch (e) {
        reject(Object.assign(new Error('JSON inválido'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// Salas
// ---------------------------------------------------------------------------

function createRoom({ size, pieRule, name }) {
  const code = randomCode();
  const boardSize = VALID_SIZES.includes(Number(size)) ? Number(size) : 11;
  const room = {
    code,
    size: boardSize,
    pieRuleEnabled: pieRule !== false,
    board: new Array(boardSize * boardSize).fill(0),
    current: 1,
    starter: 1,
    moves: [],
    winner: 0,
    winningPath: [],
    pieRuleUsed: false,
    status: 'waiting', // waiting | playing | finished
    players: {
      1: { name: name || 'Jugador 1', token: randomToken() },
      2: { name: 'Jugador 2', token: null }
    },
    rematchVotes: { 1: false, 2: false },
    resignedBy: 0,
    draw: false,
    round: 1,
    createdAt: Date.now(),
    startedAt: 0,
    updatedAt: Date.now(),
    endedAt: 0,
    clients: new Set() // respuestas SSE abiertas: {slot, res, token}
  };
  rooms.set(code, room);
  return room;
}

function isOnline(room, slot) {
  for (const c of room.clients) if (c.slot === slot) return true;
  return false;
}

function publicState(room) {
  return {
    code: room.code,
    size: room.size,
    board: room.board,
    current: room.current,
    starter: room.starter,
    moves: room.moves,
    winner: room.winner,
    winningPath: room.winningPath,
    pieRuleEnabled: room.pieRuleEnabled,
    pieRuleUsed: room.pieRuleUsed,
    status: room.status,
    round: room.round,
    players: {
      1: { name: room.players[1].name, connected: isOnline(room, 1) },
      2: { name: room.players[2].name, connected: isOnline(room, 2) }
    },
    rematchVotes: { 1: room.rematchVotes[1], 2: room.rematchVotes[2] },
    resignedBy: room.resignedBy,
    draw: !!room.draw,
    createdAt: room.createdAt,
    startedAt: room.startedAt,
    updatedAt: room.updatedAt,
    endedAt: room.endedAt,
    serverTime: Date.now()
  };
}

function broadcast(room) {
  const payload = 'event: state\ndata: ' + JSON.stringify(publicState(room)) + '\n\n';
  for (const client of room.clients) {
    try {
      client.res.write(payload);
    } catch (e) {
      /* la conexión se limpiará en el evento close */
    }
  }
}

function touch(room) {
  room.updatedAt = Date.now();
  broadcast(room);
}

function playerByToken(room, token) {
  if (!token) return 0;
  if (room.players[1].token && safeEqual(room.players[1].token, token)) return 1;
  if (room.players[2].token && safeEqual(room.players[2].token, token)) return 2;
  return 0;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function resetRound(room) {
  room.board = new Array(room.size * room.size).fill(0);
  room.moves = [];
  room.winner = 0;
  room.winningPath = [];
  room.pieRuleUsed = false;
  room.rematchVotes = { 1: false, 2: false };
  room.resignedBy = 0;
  room.draw = false;
  room.endedAt = 0;
  room.starter = room.starter === 1 ? 2 : 1;
  room.current = room.starter;
  room.round += 1;
  room.status = 'playing';
  room.startedAt = Date.now();
}

function bothConnected(room) {
  return isOnline(room, 1) && isOnline(room, 2);
}

function error(message, status) {
  return Object.assign(new Error(message), { status: status || 400 });
}

// ---------------------------------------------------------------------------
// Acciones de juego (todas validan propiedad y turno)
// ---------------------------------------------------------------------------

function requireRoom(code) {
  const room = rooms.get(normalizeCode(code));
  if (!room) throw error('La sala no existe o ha caducado', 404);
  return room;
}

function requirePlayer(room, token) {
  const slot = playerByToken(room, token);
  if (!slot) throw error('Token inválido para esta sala', 403);
  return slot;
}

function actionJoin(body) {
  const room = requireRoom(body.code);
  const slot = requirePlayer(room, body.token); // reconexión / reentrada
  const name = sanitizeName(body.name);
  if (name) room.players[slot].name = name;
  // El anfitrión puede volver a entrar a su propia sala; sólo un jugador sin
  // token asignado puede convertirse en invitado (slot 2).
  return { room, slot };
}

function joinAsGuest(room, name) {
  if (room.players[2].token) throw error('La sala ya está llena', 409);
  // Si el invitado anterior abandonó una partida terminada, empezamos una nueva.
  if (room.status === 'finished') {
    room.board = new Array(room.size * room.size).fill(0);
    room.moves = [];
    room.winner = 0;
    room.winningPath = [];
    room.pieRuleUsed = false;
    room.resignedBy = 0;
    room.draw = false;
    room.rematchVotes = { 1: false, 2: false };
    room.endedAt = 0;
    room.round += 1;
    room.starter = 1;
    room.current = 1;
  }
  room.players[2].token = randomToken();
  room.players[2].name = name || 'Jugador 2';
  room.status = 'playing';
  room.startedAt = Date.now();
  return 2;
}

function actionMove(room, slot, body) {
  if (room.status === 'waiting') throw error('La partida aún no ha comenzado', 409);
  if (room.status !== 'playing') throw error('La partida ya ha terminado', 409);
  if (room.current !== slot) throw error('No es tu turno', 409);
  if (!bothConnected(room)) throw error('Esperando a que el otro jugador se conecte', 409);
  const r = Number(body.r), c = Number(body.c);
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= room.size || c >= room.size) {
    throw error('Casilla fuera del tablero', 400);
  }
  const i = r * room.size + c;
  if (room.board[i] !== 0) throw error('La casilla ya está ocupada', 409);

  room.board[i] = slot;
  room.moves.push({ r, c, player: slot, n: room.moves.length + 1 });

  const win = HexEngine.checkWin(room.board, room.size, slot);
  if (win) {
    room.winner = slot;
    room.winningPath = win;
    room.status = 'finished';
    room.endedAt = Date.now();
  } else if (HexEngine.isFull(room.board, room.size)) {
    room.status = 'finished';
    room.winner = 0;
    room.draw = true;
    room.endedAt = Date.now();
  } else {
    room.current = 3 - slot;
  }
  touch(room);
  return publicState(room);
}

function actionSwap(room, slot) {
  if (room.status !== 'playing') throw error('La partida no está en curso', 409);
  if (slot !== 2) throw error('Sólo el segundo jugador puede usar la regla del pastel', 403);
  if (room.current !== 2) throw error('No es tu turno', 409);
  if (!bothConnected(room)) throw error('Esperando a que el otro jugador se conecte', 409);
  if (!HexEngine.canUsePieRule(room.moves.length, room.pieRuleEnabled, room.pieRuleUsed)) {
    throw error('La regla del pastel ya no está disponible', 409);
  }
  const first = room.moves[0];
  room.board = new Array(room.size * room.size).fill(0);
  room.board[first.r * room.size + first.c] = 2; // la piedra inicial pasa a ser del jugador 2
  room.moves = [{ r: first.r, c: first.c, player: 2, n: 1, isSwap: true }];
  room.pieRuleUsed = true;
  room.current = 1; // el jugador 1 mueve de nuevo, ahora con el otro color
  touch(room);
  return publicState(room);
}

function actionRematch(room, slot) {
  if (room.status !== 'finished') throw error('La partida sigue en curso', 409);
  room.rematchVotes[slot] = true;
  if (room.rematchVotes[1] && room.rematchVotes[2]) resetRound(room);
  touch(room);
  return publicState(room);
}

function actionResign(room, slot) {
  if (room.status !== 'playing') throw error('No hay una partida en curso', 409);
  room.status = 'finished';
  room.winner = 3 - slot;
  room.winningPath = [];
  room.resignedBy = slot;
  room.endedAt = Date.now();
  touch(room);
  return publicState(room);
}

function actionLeave(room, slot) {
  // Sale de la sala: libera el asiento para que otro pueda ocuparlo (o para
  // que la sala se limpie si queda vacía).
  for (const c of room.clients) {
    if (c.slot === slot) {
      try { c.res.end(); } catch (e) { /* ignorar */ }
      room.clients.delete(c);
    }
  }
  room.players[slot].token = null;
  room.rematchVotes[slot] = false;
  if (slot === 1) {
    // Si se va el anfitrión, la sala se cierra para ambos.
    for (const c of room.clients) { try { c.res.write('event: closed\ndata: {}\n\n'); c.res.end(); } catch (e) { /* */ } }
    rooms.delete(room.code);
  } else {
    if (room.status === 'playing') {
      room.status = 'finished';
      room.winner = 1;
      room.resignedBy = 2;
      room.endedAt = Date.now();
    }
    touch(room);
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Rutas HTTP
// ---------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  try { rel = decodeURIComponent(rel); } catch (e) { /* dejar tal cual */ }
  const filePath = path.join(WEB_DIR, path.normalize(rel).replace(/^(\.\.[/\\])+/, ''));
  if (!filePath.startsWith(WEB_DIR)) {
    res.writeHead(403); res.end('Prohibido'); return;
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('No encontrado');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

function handleEvents(req, res, url) {
  const code = normalizeCode(url.searchParams.get('code'));
  const token = url.searchParams.get('token') || '';
  const room = rooms.get(code);
  if (!room) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'La sala no existe o ha caducado' }));
    return;
  }
  const slot = playerByToken(room, token);
  if (!slot) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Token inválido para esta sala' }));
    return;
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no',
    'Access-Control-Allow-Origin': '*'
  });
  res.write('retry: 2000\n\n');

  const client = { slot, res, token };
  // Una sola conexión SSE activa por jugador: si se reconecta, cerramos la vieja.
  for (const existing of room.clients) {
    if (existing.slot === slot && existing.res !== res) {
      try { existing.res.end(); } catch (e) { /* ignorar */ }
      room.clients.delete(existing);
    }
  }
  room.clients.add(client);

  res.write('event: state\ndata: ' + JSON.stringify(publicState(room)) + '\n\n');
  broadcast(room); // notifica al otro jugador la conexión

  const heartbeat = setInterval(() => {
    try { res.write(': ping\n\n'); } catch (e) { /* ignorar */ }
  }, SSE_HEARTBEAT_MS);

  const cleanup = () => {
    clearInterval(heartbeat);
    if (room.clients.has(client)) {
      room.clients.delete(client);
      room.updatedAt = Date.now();
      if (rooms.has(room.code)) broadcast(room);
    }
  };
  req.on('close', cleanup);
  req.on('error', cleanup);
}

async function handleApi(req, res, url) {
  const route = url.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  if (route === '/api/events' && req.method === 'GET') {
    handleEvents(req, res, url);
    return;
  }

  if (route === '/api/state' && req.method === 'GET') {
    const room = requireRoom(url.searchParams.get('code'));
    const slot = requirePlayer(room, url.searchParams.get('token'));
    return sendJson(res, 200, { ok: true, slot, state: publicState(room) });
  }

  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Método no permitido' });
  }

  const body = await readJsonBody(req);

  if (route === '/api/create') {
    const name = sanitizeName(body.name) || 'Jugador 1';
    const room = createRoom({ size: body.size, pieRule: body.pieRule, name });
    return sendJson(res, 201, {
      ok: true,
      code: room.code,
      token: room.players[1].token,
      slot: 1,
      state: publicState(room)
    });
  }

  if (route === '/api/join') {
    const room = requireRoom(body.code);
    if (body.token) {
      const slot = requirePlayer(room, body.token);
      const name = sanitizeName(body.name);
      if (name) room.players[slot].name = name;
      touch(room);
      return sendJson(res, 200, { ok: true, code: room.code, token: room.players[slot].token, slot, state: publicState(room) });
    }
    if (!room.players[2].token) {
      const name = sanitizeName(body.name) || 'Jugador 2';
      const slot = joinAsGuest(room, name);
      touch(room);
      return sendJson(res, 200, { ok: true, code: room.code, token: room.players[2].token, slot, state: publicState(room) });
    }
    // Sala llena: si quien pide entrar es el anfitrión que perdió su token no
    // hay forma de demostrarlo, así que se rechaza.
    throw error('La sala ya está llena', 409);
  }

  if (route === '/api/room') {
    // Consulta pública ligera para previsualizar una sala antes de entrar.
    const room = rooms.get(normalizeCode(body.code));
    if (!room) throw error('La sala no existe o ha caducado', 404);
    return sendJson(res, 200, {
      ok: true,
      code: room.code,
      size: room.size,
      status: room.status,
      full: !!room.players[2].token,
      host: room.players[1].name
    });
  }

  // ---- acciones que requieren ser jugador de la sala ----
  const room = requireRoom(body.code);
  const slot = requirePlayer(room, body.token);

  switch (route) {
    case '/api/move':
      return sendJson(res, 200, { ok: true, state: actionMove(room, slot, body) });
    case '/api/swap':
      return sendJson(res, 200, { ok: true, state: actionSwap(room, slot) });
    case '/api/rematch':
      return sendJson(res, 200, { ok: true, state: actionRematch(room, slot) });
    case '/api/resign':
      return sendJson(res, 200, { ok: true, state: actionResign(room, slot) });
    case '/api/leave':
      return sendJson(res, 200, actionLeave(room, slot));
    case '/api/name': {
      const name = sanitizeName(body.name);
      if (name) room.players[slot].name = name;
      touch(room);
      return sendJson(res, 200, { ok: true, state: publicState(room) });
    }
    default:
      throw error('Ruta no encontrada', 404);
  }
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch (e) {
    res.writeHead(400); res.end('URL inválida'); return;
  }
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, url.pathname);
    } else {
      res.writeHead(405); res.end('Método no permitido');
    }
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error('[error]', err);
    if (!res.headersSent) sendJson(res, status, { error: err.message || 'Error interno' });
    else { try { res.end(); } catch (e) { /* */ } }
  }
});

// Limpieza periódica de salas vacías / antiguas.
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const empty = room.clients.size === 0;
    const stale = now - room.updatedAt > ROOM_TTL_MS;
    const abandonedLobby = room.status === 'waiting' && empty && now - room.createdAt > 30 * 60 * 1000;
    if ((empty && stale) || abandonedLobby) {
      rooms.delete(code);
      console.log('[salas] eliminada ' + code + ' (inactiva)');
    }
  }
}, 5 * 60 * 1000).unref();

function lanAddresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const info of ifaces[name] || []) {
      if (info.family === 'IPv4' && !info.internal) out.push(info.address);
    }
  }
  return out;
}

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log('');
    console.log('  HEX online — servidor listo');
    console.log('  ---------------------------------------------');
    console.log('  Local:   http://localhost:' + PORT);
    for (const ip of lanAddresses()) console.log('  Red:     http://' + ip + ':' + PORT + '   (compártelo con el otro jugador)');
    console.log('');
  });
}

module.exports = { server, rooms };
