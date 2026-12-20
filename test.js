/*
 * Pruebas del motor y del flujo online del servidor.
 *   node web/test.js
 */
'use strict';

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const E = require(path.join(__dirname, 'engine.js'));
const { server, rooms } = require(path.join(__dirname, 'server.js'));

let passed = 0;
function ok(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (err) { console.error('  ✗ ' + name + '\n    ' + err.message); process.exitCode = 1; }
}

// ------------------------------------------------------------------ MOTOR
console.log('Motor:');

ok('P1 gana conectando arriba con abajo', () => {
  const size = 7;
  const b = new Array(size * size).fill(0);
  for (let r = 0; r < size; r++) b[r * size + 3] = 1;
  const win = E.checkWin(b, size, 1);
  assert.ok(win && win.length === size, 'ruta de 7 casillas');
  assert.strictEqual(E.checkWin(b, size, 2), null);
});

ok('P2 gana conectando izquierda con derecha', () => {
  const size = 7;
  const b = new Array(size * size).fill(0);
  for (let c = 0; c < size; c++) b[2 * size + c] = 2;
  const win = E.checkWin(b, size, 2);
  assert.ok(win && win.length === size);
  assert.strictEqual(E.checkWin(b, size, 1), null);
});

ok('P1 también gana conectando izquierda con derecha', () => {
  const size = 7;
  const b = new Array(size * size).fill(0);
  for (let c = 0; c < size; c++) b[3 * size + c] = 1;
  const win = E.checkWin(b, size, 1);
  assert.ok(win && win.length === size, 'ruta horizontal de 7 casillas');
  assert.strictEqual(E.winDirection(size, win), 'LR');
  assert.strictEqual(E.checkWin(b, size, 2), null);
});

ok('P2 también gana conectando arriba con abajo', () => {
  const size = 7;
  const b = new Array(size * size).fill(0);
  for (let r = 0; r < size; r++) b[r * size + 3] = 2;
  const win = E.checkWin(b, size, 2);
  assert.ok(win && win.length === size, 'ruta vertical de 7 casillas');
  assert.strictEqual(E.winDirection(size, win), 'TB');
  assert.strictEqual(E.checkWin(b, size, 1), null);
});

ok('Los vértices (esquinas) pertenecen a ambos lados', () => {
  const size = 7;
  // La fila superior completa toca izquierda por (0,0) y derecha por (0,6):
  // conecta izquierda↔derecha usando los vértices, aunque no toque la fila inferior.
  const top = new Array(size * size).fill(0);
  for (let c = 0; c < size; c++) top[c] = 1;
  const winTop = E.checkWin(top, size, 1);
  assert.ok(winTop, 'la fila superior conecta izquierda y derecha por las esquinas');
  assert.strictEqual(E.winDirection(size, winTop), 'LR');

  // Ruta de la esquina superior izquierda (0,0) a la inferior derecha (6,6):
  // toca los cuatro lados, así que gana en ambas direcciones.
  const diag = new Array(size * size).fill(0);
  for (let r = 0; r < size; r++) diag[r * size] = 2;
  for (let c = 1; c < size; c++) diag[(size - 1) * size + c] = 2;
  const winDiag = E.checkWin(diag, size, 2);
  assert.ok(winDiag, 'une dos esquinas opuestas');
  assert.ok(E.winDirection(size, winDiag) === 'TB' || E.winDirection(size, winDiag) === 'LR');

  // Tocar dos lados contiguos (arriba e izquierda) no es ganar.
  const corner = new Array(size * size).fill(0);
  corner[0] = 1; corner[1] = 1; corner[size] = 1;
  assert.strictEqual(E.checkWin(corner, size, 1), null);
});

ok('shortestPathDistance elige la mejor de las dos direcciones', () => {
  const size = 5;
  const b = new Array(size * size).fill(0);
  for (let c = 0; c < size; c++) b[2 * size + c] = 2; // fila 2 de P2: bloquea arriba↔abajo para P1
  assert.strictEqual(E.shortestPathDistance(b, size, 1), 5); // a P1 le queda cruzar en horizontal
  assert.strictEqual(E.shortestPathDistance(b, size, 2), 0); // P2 ya conectó izquierda↔derecha
});

ok('Los vecinos coinciden con la geometría dibujada (filas desplazadas a la derecha)', () => {
  const size = 7;
  const at = (r, c) => r * size + c;
  const nbrs = E.neighborIndices(size).map((list) => list.slice().sort((a, b) => a - b));
  // (3,3): arriba-izq (2,3), arriba-der (2,4), izq (3,2), der (3,4), abajo-izq (4,2), abajo-der (4,3)
  const expected = [at(2, 3), at(2, 4), at(3, 2), at(3, 4), at(4, 2), at(4, 3)].sort((a, b) => a - b);
  assert.deepStrictEqual(nbrs[at(3, 3)], expected);
});

ok('Captura real: la cadena roja A5–B5–C4–D4–E3–F3–G2 gana de izquierda a derecha', () => {
  const size = 7;
  const b = new Array(size * size).fill(0);
  // Rojas (P1): A5, B5, C4, D4, E3, F3, G2
  [[4, 0], [4, 1], [3, 2], [3, 3], [2, 4], [2, 5], [1, 6]].forEach(([r, c]) => { b[r * size + c] = 1; });
  // Azules (P2): D2, D3, E4, F4, D5, E5, D6, A7
  [[1, 3], [2, 3], [3, 4], [3, 5], [4, 3], [4, 4], [5, 3], [6, 0]].forEach(([r, c]) => { b[r * size + c] = 2; });
  const win = E.checkWin(b, size, 1);
  assert.ok(win, 'Rojo debe ganar: une el lado izquierdo (A5) con el derecho (G2)');
  assert.strictEqual(E.winDirection(size, win), 'LR');
  assert.strictEqual(win[0].c, 0, 'empieza en la columna izquierda');
  assert.strictEqual(win[win.length - 1].c, size - 1, 'termina en la columna derecha');
  assert.strictEqual(E.checkWin(b, size, 2), null, 'Azul no tiene conexión');
});

ok('Cadena rota no gana', () => {
  const size = 7;
  const b = new Array(size * size).fill(0);
  for (let r = 0; r < size; r++) if (r !== 3) b[r * size + 3] = 1;
  assert.strictEqual(E.checkWin(b, size, 1), null);
  assert.strictEqual(E.shortestPathDistance(b, size, 1), 1);
});

ok('Distancia 0 si ya conectado, y bloqueo total por el rival', () => {
  const size = 7;
  const b = new Array(size * size).fill(0);
  // P2 ocupa toda la fila 0 (conecta izquierda↔derecha por las esquinas) y toda
  // la columna 0 (conecta arriba↔abajo): él ya ha ganado y a P1 le bloquea ambas direcciones.
  for (let c = 0; c < size; c++) b[c] = 2;
  for (let r = 0; r < size; r++) b[r * size] = 2;
  assert.strictEqual(E.shortestPathDistance(b, size, 2), 0);
  assert.strictEqual(E.shortestPathDistance(b, size, 1), 999);

  const c2 = new Array(25).fill(0);
  c2[2 * 5 + 2] = 1;
  // desde (2,2) hay que rellenar (0,2), (1,2), (3,2) y (4,2): 4 casillas
  assert.strictEqual(E.shortestPathDistance(c2, 5, 1), 4);
});

ok('Regla del pastel sólo con 1 jugada', () => {
  assert.strictEqual(E.canUsePieRule(1, true, false), true);
  assert.strictEqual(E.canUsePieRule(2, true, false), false);
  assert.strictEqual(E.canUsePieRule(1, true, true), false);
  assert.strictEqual(E.canUsePieRule(1, false, false), false);
});

ok('IA gana en una si puede', () => {
  const size = 7;
  const b = new Array(size * size).fill(0);
  for (let r = 0; r < size - 1; r++) b[r * size + 2] = 1;
  b[3 * size + 5] = 2;
  const mv = E.findBestMove(b, size, 1, 'MEDIUM', 13);
  assert.ok(mv, 'devuelve jugada');
  const i = mv.r * size + mv.c;
  assert.strictEqual(b[i], 0, 'casilla vacía');
  b[i] = 1;
  assert.ok(E.checkWin(b, size, 1), 'la jugada elegida gana');
});

ok('IA bloquea la victoria inmediata del rival', () => {
  const size = 7;
  const b = new Array(size * size).fill(0);
  // P2 (fila 4, columnas 0..5) está a una jugada de conectar izquierda↔derecha.
  // Su cadena puede cerrar por (4,6) o por (3,6); P1 ya ocupa (3,6), así que la
  // única jugada que evita la victoria inmediata es (4,6).
  for (let c = 0; c < size - 1; c++) b[4 * size + c] = 2;
  b[3 * size + 6] = 1;
  b[1 * size + 1] = 1;
  b[5 * size + 5] = 1;
  const mv = E.findBestMove(b, size, 1, 'EASY', 14);
  assert.deepStrictEqual(mv, { r: 4, c: size - 1 });
  const i = mv.r * size + mv.c;
  assert.strictEqual(b[i], 0, 'casilla vacía');
  b[i] = 1; // la IA (P1) bloquea
  let oppCanWin = false;
  for (let e = 0; e < b.length; e++) {
    if (b[e] !== 0) continue;
    b[e] = 2;
    if (E.checkWin(b, size, 2)) oppCanWin = true;
    b[e] = 0;
  }
  assert.strictEqual(oppCanWin, false, 'tras la jugada, P2 ya no gana en una');
});

ok('IA devuelve null con tablero lleno', () => {
  const size = 5;
  const b = new Array(size * size).fill(0).map((_, i) => (i % 2) + 1);
  assert.strictEqual(E.findBestMove(b, size, 1, 'MEDIUM', 25), null);
});

ok('IA (HARD) responde legal en tablero 11 con pocas piedras', () => {
  const size = 11;
  const b = new Array(size * size).fill(0);
  b[5 * size + 5] = 1;
  b[4 * size + 5] = 2;
  b[6 * size + 5] = 1;
  const mv = E.findBestMove(b, size, 2, 'HARD', 3);
  assert.ok(mv && mv.r >= 0 && mv.r < size && mv.c >= 0 && mv.c < size);
  assert.strictEqual(b[mv.r * size + mv.c], 0);
});

// ------------------------------------------------------------------ SERVIDOR
const PORT = 18000 + Math.floor(Math.random() * 1000);
const BASE = 'http://127.0.0.1:' + PORT;
const streams = [];

function post(route, body) {
  return fetch(BASE + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  }).then(async (res) => ({ status: res.status, data: await res.json().catch(() => ({})) }));
}

function openSSE(code, token) {
  return new Promise((resolve, reject) => {
    const req = http.get(BASE + '/api/events?code=' + code + '&token=' + token, (res) => {
      if (res.statusCode !== 200) return reject(new Error('SSE ' + res.statusCode));
      let buf = '';
      let resolved = false;
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        if (!resolved && buf.indexOf('event: state') !== -1) { resolved = true; resolve(req); }
      });
    });
    req.on('error', (e) => { if (e.code !== 'ECONNRESET') reject(e); });
    streams.push(req);
  });
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function serverTests() {
  console.log('\nServidor online:');

  // crear / unirse / validaciones
  const created = await post('/api/create', { size: 7, name: 'Ana', pieRule: true });
  ok('crear sala devuelve código de 6 y token de anfitrión', () => {
    assert.strictEqual(created.status, 201);
    assert.strictEqual(created.data.slot, 1);
    assert.ok(/^[A-Z0-9]{6}$/.test(created.data.code));
    assert.ok(created.data.token.length >= 20);
    assert.strictEqual(created.data.state.status, 'waiting');
  });
  const code = created.data.code, t1 = created.data.token;

  const joined = await post('/api/join', { code: code, name: 'Beto' });
  ok('unirse como segundo jugador inicia la partida', () => {
    assert.strictEqual(joined.status, 200);
    assert.strictEqual(joined.data.slot, 2);
    assert.strictEqual(joined.data.state.status, 'playing');
    assert.strictEqual(joined.data.state.current, 1);
  });
  const t2 = joined.data.token;

  const third = await post('/api/join', { code: code, name: 'Intruso' });
  ok('tercer jugador rechazado (409)', () => assert.strictEqual(third.status, 409));

  const badToken = await post('/api/move', { code: code, token: 'falso', r: 0, c: 0 });
  ok('token inválido rechazado (403)', () => assert.strictEqual(badToken.status, 403));

  // conectar SSE de ambos
  await Promise.all([openSSE(code, t1), openSSE(code, t2)]);
  await sleep(60);

  const st1 = await fetch(BASE + '/api/state?code=' + code + '&token=' + t1).then((r) => r.json());
  ok('ambos jugadores figuran conectados', () => {
    assert.strictEqual(st1.state.players['1'].connected, true);
    assert.strictEqual(st1.state.players['2'].connected, true);
  });

  const wrongTurn = await post('/api/move', { code: code, token: t2, r: 3, c: 3 });
  ok('mover fuera de turno rechazado (409)', () => assert.strictEqual(wrongTurn.status, 409));

  const first = await post('/api/move', { code: code, token: t1, r: 3, c: 3 });
  ok('primer movimiento válido cambia el turno', () => {
    assert.strictEqual(first.status, 200);
    assert.strictEqual(first.data.state.board[3 * 7 + 3], 1);
    assert.strictEqual(first.data.state.current, 2);
    assert.strictEqual(first.data.state.moves.length, 1);
  });

  const occupied = await post('/api/move', { code: code, token: t2, r: 3, c: 3 });
  ok('casilla ocupada rechazada (409)', () => assert.strictEqual(occupied.status, 409));

  const swapped = await post('/api/swap', { code: code, token: t2 });
  ok('regla del pastel: la piedra pasa a P2 y P1 mueve', () => {
    assert.strictEqual(swapped.status, 200);
    const s = swapped.data.state;
    assert.strictEqual(s.board[3 * 7 + 3], 2);
    assert.strictEqual(s.current, 1);
    assert.strictEqual(s.pieRuleUsed, true);
    assert.strictEqual(s.moves.length, 1);
    assert.strictEqual(s.moves[0].isSwap, true);
    assert.strictEqual(s.moves[0].player, 2);
  });

  const swapAgain = await post('/api/swap', { code: code, token: t2 });
  ok('no se puede usar el pastel dos veces (409)', () => assert.strictEqual(swapAgain.status, 409));

  // P1 (t1) gana en la columna 0 (filas 0..6); P2 (t2) juega en la fila 6, columnas 1..6
  let lastMove;
  for (let k = 0; k <= 6; k++) {
    lastMove = await post('/api/move', { code: code, token: t1, r: k, c: 0 });
    if (k < 6) {
      const p2m = await post('/api/move', { code: code, token: t2, r: 6, c: k + 1 });
      assert.strictEqual(p2m.status, 200, 'P2 mueve en k=' + k);
    }
  }
  ok('victoria de P1 detectada por el servidor', () => {
    const s = lastMove.data.state;
    assert.strictEqual(s.status, 'finished');
    assert.strictEqual(s.winner, 1);
    assert.strictEqual(s.winningPath.length, 7);
  });

  const moveAfter = await post('/api/move', { code: code, token: t1, r: 0, c: 1 });
  ok('no se puede mover tras terminar (409)', () => assert.strictEqual(moveAfter.status, 409));

  const rm1 = await post('/api/rematch', { code: code, token: t1 });
  ok('revancha con un solo voto sigue terminada', () => {
    assert.strictEqual(rm1.data.state.status, 'finished');
    assert.strictEqual(rm1.data.state.rematchVotes['1'], true);
  });
  const rm2 = await post('/api/rematch', { code: code, token: t2 });
  ok('revancha con ambos votos reinicia y alterna el inicio', () => {
    const s = rm2.data.state;
    assert.strictEqual(s.status, 'playing');
    assert.strictEqual(s.board.every((v) => v === 0), true);
    assert.strictEqual(s.starter, 2);
    assert.strictEqual(s.current, 2);
    assert.strictEqual(s.round, 2);
    assert.strictEqual(s.moves.length, 0);
    assert.strictEqual(s.pieRuleUsed, false);
  });

  const res = await post('/api/resign', { code: code, token: t2 });
  ok('rendirse da la victoria al rival', () => {
    assert.strictEqual(res.data.state.status, 'finished');
    assert.strictEqual(res.data.state.winner, 1);
    assert.strictEqual(res.data.state.resignedBy, 2);
  });

  const rejoin = await post('/api/join', { code: code, token: t1, name: 'Ana' });
  ok('reconexión con token conserva el asiento', () => {
    assert.strictEqual(rejoin.status, 200);
    assert.strictEqual(rejoin.data.slot, 1);
    assert.strictEqual(rejoin.data.token, t1);
  });

  const leave = await post('/api/leave', { code: code, token: t2 });
  ok('salir libera el asiento del invitado', () => {
    assert.strictEqual(leave.status, 200);
    assert.strictEqual(rooms.get(code).players[2].token, null);
  });

  const newGuest = await post('/api/join', { code: code, name: 'Carla' });
  ok('un nuevo invitado puede entrar tras salir el anterior', () => {
    assert.strictEqual(newGuest.status, 200);
    assert.strictEqual(newGuest.data.slot, 2);
    assert.strictEqual(newGuest.data.state.status, 'playing');
    assert.strictEqual(newGuest.data.state.board.every((v) => v === 0), true);
  });

  // sala inexistente
  const missing = await post('/api/move', { code: 'ZZZZZZ', token: 'x', r: 0, c: 0 });
  ok('sala inexistente devuelve 404', () => assert.strictEqual(missing.status, 404));

  // archivos estáticos
  const html = await fetch(BASE + '/');
  const htmlText = await html.text();
  ok('sirve index.html en /', () => {
    assert.strictEqual(html.status, 200);
    assert.ok(htmlText.indexOf('Hex') !== -1);
  });
  const js = await fetch(BASE + '/engine.js');
  ok('sirve engine.js', () => assert.strictEqual(js.status, 200));
  // path traversal: intenta salir de la carpeta web hacia un archivo real de fuera
  const outsideFile = path.join(os.tmpdir(), 'hex-traversal-' + process.pid + '.txt');
  fs.writeFileSync(outsideFile, 'contenido-secreto');
  const relOutside = path.relative(__dirname, outsideFile).split(path.sep).map(encodeURIComponent).join('%2f');
  const traversal = await fetch(BASE + '/' + relOutside);
  const traversalBody = await traversal.text();
  try { fs.unlinkSync(outsideFile); } catch (e) { /* */ }
  ok('bloquea path traversal', () => {
    assert.ok(traversal.status === 404 || traversal.status === 403, 'estado ' + traversal.status);
    assert.ok(traversalBody.indexOf('contenido-secreto') === -1, 'no debe filtrar el archivo externo');
  });
}

server.listen(PORT, '127.0.0.1', async () => {
  try {
    await serverTests();
  } catch (err) {
    console.error('\nFallo inesperado en las pruebas del servidor:', err);
    process.exitCode = 1;
  } finally {
    for (const s of streams) { try { s.destroy(); } catch (e) { /* */ } }
    console.log('\n' + passed + ' pruebas superadas' + (process.exitCode ? ' (con fallos)' : ''));
    setTimeout(() => { server.close(); process.exit(process.exitCode || 0); }, 100);
  }
});
