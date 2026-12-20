/*
 * HexEngine — motor del juego Hex (reglas + IA).
 * Funciona en navegador (window.HexEngine) y en Node (module.exports).
 *
 * Tablero: Uint8Array / Array plano de size*size.
 *   0 = vacío, 1 = Jugador 1 (Rojo), 2 = Jugador 2 (Azul).
 * Regla de victoria: ambos jugadores ganan conectando CUALQUIERA de los dos
 * pares de lados opuestos (arriba↔abajo o izquierda↔derecha). Las casillas de
 * las esquinas (vértices) pertenecen a ambos lados a la vez.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HexEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Geometría del tablero dibujado en ui.js: cx = c*W + r*W/2, cy = r*1.5*R.
  // Las filas se desplazan a la derecha según baja r, por lo que los vecinos de
  // (r,c) son:
  //   arriba-izquierda (r-1,c)   arriba-derecha (r-1,c+1)
  //   izquierda        (r,c-1)   derecha        (r,c+1)
  //   abajo-izquierda  (r+1,c-1) abajo-derecha  (r+1,c)
  const NEIGHBOR_OFFSETS = [
    [-1, 0], [-1, 1],
    [0, -1], [0, 1],
    [1, -1], [1, 0]
  ];

  const nbrCache = new Map();

  function idx(size, r, c) { return r * size + c; }
  function rowOf(size, i) { return (i / size) | 0; }
  function colOf(size, i) { return i % size; }
  function toRC(size, i) { return { r: rowOf(size, i), c: colOf(size, i) }; }

  function neighborIndices(size) {
    if (nbrCache.has(size)) return nbrCache.get(size);
    const n = size * size;
    const arr = new Array(n);
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const list = [];
        for (let k = 0; k < NEIGHBOR_OFFSETS.length; k++) {
          const nr = r + NEIGHBOR_OFFSETS[k][0];
          const nc = c + NEIGHBOR_OFFSETS[k][1];
          if (nr >= 0 && nr < size && nc >= 0 && nc < size) list.push(nr * size + nc);
        }
        arr[r * size + c] = list;
      }
    }
    nbrCache.set(size, arr);
    return arr;
  }

  function neighbors(size, r, c) {
    const out = [];
    for (let k = 0; k < NEIGHBOR_OFFSETS.length; k++) {
      const nr = r + NEIGHBOR_OFFSETS[k][0];
      const nc = c + NEIGHBOR_OFFSETS[k][1];
      if (nr >= 0 && nr < size && nc >= 0 && nc < size) out.push({ r: nr, c: nc });
    }
    return out;
  }

  function emptyCells(board, size) {
    const out = [];
    const n = size * size;
    for (let i = 0; i < n; i++) if (board[i] === 0) out.push(i);
    return out;
  }

  function isFull(board, size) {
    const n = size * size;
    for (let i = 0; i < n; i++) if (board[i] === 0) return false;
    return true;
  }

  /**
   * Busca una cadena de piedras de `player` que una un par de lados opuestos.
   *   vertical = true  -> arriba (fila 0) ↔ abajo (fila size-1)
   *   vertical = false -> izquierda (columna 0) ↔ derecha (columna size-1)
   * Devuelve la ruta [{r,c},...] o null.
   * Las esquinas cuentan para ambos lados: (0,0) toca arriba e izquierda,
   * (0,size-1) toca arriba y derecha, (size-1,0) abajo e izquierda, etc.
   */
  function connectionPath(board, size, player, vertical) {
    const n = size * size;
    const start = [];
    if (vertical) {
      for (let c = 0; c < size; c++) if (board[c] === player) start.push(c);
    } else {
      for (let r = 0; r < size; r++) { const i = r * size; if (board[i] === player) start.push(i); }
    }
    if (start.length === 0) return null;

    const visited = new Uint8Array(n);
    const parent = new Int32Array(n);
    parent.fill(-1);
    const queue = new Int32Array(n);
    let head = 0, tail = 0;

    for (let k = 0; k < start.length; k++) {
      const s = start[k];
      if (!visited[s]) { visited[s] = 1; parent[s] = -1; queue[tail++] = s; }
    }

    let end = -1;
    const nbrs = neighborIndices(size);

    while (head < tail) {
      const cur = queue[head++];
      const r = rowOf(size, cur);
      const c = colOf(size, cur);
      if (vertical ? r === size - 1 : c === size - 1) { end = cur; break; }

      const list = nbrs[cur];
      for (let k = 0; k < list.length; k++) {
        const ni = list[k];
        if (visited[ni] || board[ni] !== player) continue;
        visited[ni] = 1;
        parent[ni] = cur;
        queue[tail++] = ni;
      }
    }

    if (end === -1) return null;
    const path = [];
    for (let cur = end; cur !== -1; cur = parent[cur]) path.push(toRC(size, cur));
    path.reverse();
    return path;
  }

  /**
   * Comprueba si `player` ha ganado y devuelve la ruta ganadora [{r,c},...] o null.
   * Cualquiera de los dos jugadores gana al conectar CUALQUIERA de los dos pares
   * de lados opuestos: arriba↔abajo (fila 0 ↔ fila size-1) o izquierda↔derecha
   * (columna 0 ↔ columna size-1). Da igual el color y la dirección elegida.
   * Los vértices pertenecen a ambos lados: una piedra en la esquina (0,0) toca
   * arriba y también izquierda; la esquina (size-1,size-1) toca abajo y derecha.
   */
  function checkWin(board, size, player) {
    return connectionPath(board, size, player, true) || connectionPath(board, size, player, false);
  }

  /**
   * Dirección de una ruta ganadora: 'TB' (arriba↔abajo), 'LR'
   * (izquierda↔derecha) o null si la ruta no une lados opuestos.
   */
  function winDirection(size, path) {
    if (!path || !path.length) return null;
    let top = false, bottom = false, left = false, right = false;
    for (let k = 0; k < path.length; k++) {
      const p = path[k];
      if (p.r === 0) top = true;
      if (p.r === size - 1) bottom = true;
      if (p.c === 0) left = true;
      if (p.c === size - 1) right = true;
    }
    if (top && bottom) return 'TB';
    if (left && right) return 'LR';
    return null;
  }

  /**
   * Distancia mínima en UNA dirección (vertical u horizontal): nº de casillas
   * vacías a rellenar para conectar el par de lados opuestos correspondiente.
   * Las fichas propias cuestan 0 y las vacías 1; las del rival bloquean.
   * 0-1 BFS con cubos (bucket queue).
   */
  function orientationDistance(board, size, player, vertical) {
    const n = size * size;
    const opp = 3 - player;
    const dist = new Int16Array(n);
    dist.fill(-1);
    const buckets = new Array(n + 1);
    for (let i = 0; i <= n; i++) buckets[i] = [];

    function seed(v) {
      const val = board[v];
      if (val === opp) return;
      const w = val === player ? 0 : 1;
      if (dist[v] === -1 || w < dist[v]) { dist[v] = w; buckets[w].push(v); }
    }

    if (vertical) {
      for (let c = 0; c < size; c++) seed(c);
    } else {
      for (let r = 0; r < size; r++) seed(r * size);
    }

    const nbrs = neighborIndices(size);

    for (let d = 0; d <= n; d++) {
      const bucket = buckets[d];
      for (let k = 0; k < bucket.length; k++) {
        const cur = bucket[k];
        if (dist[cur] !== d) continue;
        const r = rowOf(size, cur);
        const c = colOf(size, cur);
        if (vertical ? r === size - 1 : c === size - 1) return d;

        const list = nbrs[cur];
        for (let m = 0; m < list.length; m++) {
          const ni = list[m];
          const val = board[ni];
          if (val === opp) continue;
          const nd = d + (val === player ? 0 : 1);
          if (dist[ni] === -1 || nd < dist[ni]) { dist[ni] = nd; buckets[nd].push(ni); }
        }
      }
    }
    return 999;
  }

  /**
   * Distancia mínima para que `player` conecte cualquiera de los dos pares de
   * lados opuestos (la mejor de las dos direcciones). La usa la IA.
   */
  function shortestPathDistance(board, size, player) {
    const vertical = orientationDistance(board, size, player, true);
    if (vertical === 0) return 0;
    const horizontal = orientationDistance(board, size, player, false);
    return Math.min(vertical, horizontal);
  }

  function canUsePieRule(movesCount, pieRuleEnabled, pieRuleUsed) {
    return !!pieRuleEnabled && !pieRuleUsed && movesCount === 1;
  }

  // ---------- IA ----------

  function pick(arr) {
    return arr[(Math.random() * arr.length) | 0];
  }

  function easyMove(board, size, empties, movesCount) {
    if (movesCount <= 2) {
      const center = Math.floor(size / 2);
      const near = empties.filter(function (i) {
        return Math.abs(rowOf(size, i) - center) <= 2 && Math.abs(colOf(size, i) - center) <= 2;
      });
      if (near.length) return pick(near);
    }
    let anyStone = false;
    for (let i = 0; i < board.length; i++) if (board[i] !== 0) { anyStone = true; break; }
    if (!anyStone || Math.random() < 0.7) return pick(empties);

    const nbrs = neighborIndices(size);
    const adj = empties.filter(function (i) {
      const list = nbrs[i];
      for (let k = 0; k < list.length; k++) if (board[list[k]] !== 0) return true;
      return false;
    });
    return pick(adj.length ? adj : empties);
  }

  function mediumMove(board, size, aiPlayer, empties) {
    const opp = 3 - aiPlayer;
    const center = Math.floor(size / 2);
    let best = empties[0];
    let bestScore = -Infinity;

    for (let e = 0; e < empties.length; e++) {
      const cell = empties[e];
      board[cell] = aiPlayer;
      const aiDist = shortestPathDistance(board, size, aiPlayer);
      const oppDist = shortestPathDistance(board, size, opp);
      board[cell] = 0;

      const r = rowOf(size, cell);
      const c = colOf(size, cell);
      const centerFactor = size - Math.abs(r - center) - Math.abs(c - center);
      const score = (100 - aiDist * 10) + (oppDist * 8) + centerFactor * 2;
      if (score > bestScore) { bestScore = score; best = cell; }
    }
    return best;
  }

  function hardMove(board, size, aiPlayer, empties) {
    const opp = 3 - aiPlayer;
    const center = Math.floor(size / 2);
    const nbrs = neighborIndices(size);

    const ranked = empties.map(function (cell) {
      const list = nbrs[cell];
      let aiN = 0, oppN = 0;
      for (let k = 0; k < list.length; k++) {
        const v = board[list[k]];
        if (v === aiPlayer) aiN++;
        else if (v === opp) oppN++;
      }
      const dist = Math.hypot(rowOf(size, cell) - center, colOf(size, cell) - center);
      return { cell: cell, score: aiN * 15 + oppN * 12 - dist * 3 };
    }).sort(function (a, b) { return b.score - a.score; }).slice(0, 15);

    let best = -1;
    let bestScore = -Infinity;

    for (let a = 0; a < ranked.length; a++) {
      const cell = ranked[a].cell;
      board[cell] = aiPlayer;
      if (checkWin(board, size, aiPlayer)) { board[cell] = 0; return cell; }

      const oppRanked = empties
        .filter(function (i) { return i !== cell; })
        .map(function (oc) {
          const list = nbrs[oc];
          let oppN = 0, aiN = 0;
          for (let k = 0; k < list.length; k++) {
            const v = board[list[k]];
            if (v === opp) oppN++;
            else if (v === aiPlayer) aiN++;
          }
          const dist = Math.hypot(rowOf(size, oc) - center, colOf(size, oc) - center);
          return { cell: oc, score: oppN * 14 + aiN * 12 - dist * 2 };
        })
        .sort(function (x, y) { return y.score - x.score; })
        .slice(0, 10);

      let minOpp = Infinity;
      for (let b = 0; b < oppRanked.length; b++) {
        const om = oppRanked[b].cell;
        board[om] = opp;
        const aiDist = shortestPathDistance(board, size, aiPlayer);
        const oppDist = shortestPathDistance(board, size, opp);
        board[om] = 0;
        const value = oppDist * 12 - aiDist * 15;
        if (value < minOpp) minOpp = value;
      }

      board[cell] = 0;
      if (minOpp > bestScore) { bestScore = minOpp; best = cell; }
    }

    return best !== -1 ? best : mediumMove(board, size, aiPlayer, empties);
  }

  /**
   * Defensa de puente: dos piedras propias separadas por 2 casillas comparten
   * exactamente 2 vecinos. Si el rival ocupa uno, tomamos el otro.
   */
  function findBridgeDefenseMove(board, size, aiPlayer) {
    const opp = 3 - aiPlayer;
    const nbrs = neighborIndices(size);
    const stones = [];
    for (let i = 0; i < board.length; i++) if (board[i] === aiPlayer) stones.push(i);

    for (let a = 0; a < stones.length; a++) {
      for (let b = a + 1; b < stones.length; b++) {
        const s1 = stones[a], s2 = stones[b];
        const shared = [];
        const n1 = nbrs[s1];
        const n2 = nbrs[s2];
        for (let k = 0; k < n1.length; k++) {
          if (n2.indexOf(n1[k]) !== -1) shared.push(n1[k]);
        }
        if (shared.length !== 2) continue;
        const x = shared[0], y = shared[1];
        const bx = board[x], by = board[y];
        const xOk = bx === 0 || bx === opp;
        const yOk = by === 0 || by === opp;
        if (xOk && yOk) {
          if (bx === opp && by === 0) return y;
          if (by === opp && bx === 0) return x;
        }
      }
    }
    return -1;
  }

  /**
   * Devuelve la mejor jugada {r,c} para aiPlayer, o null si no hay casillas.
   * difficulty: 'EASY' | 'MEDIUM' | 'HARD'
   */
  function findBestMove(board, size, aiPlayer, difficulty, movesCount) {
    const empties = emptyCells(board, size);
    if (empties.length === 0) return null;
    const opp = 3 - aiPlayer;

    // 1) Ganar en una jugada
    for (let i = 0; i < empties.length; i++) {
      const cell = empties[i];
      board[cell] = aiPlayer;
      const win = checkWin(board, size, aiPlayer);
      board[cell] = 0;
      if (win) return toRC(size, cell);
    }

    // 2) Bloquear victoria inmediata del rival
    for (let i = 0; i < empties.length; i++) {
      const cell = empties[i];
      board[cell] = opp;
      const win = checkWin(board, size, opp);
      board[cell] = 0;
      if (win) return toRC(size, cell);
    }

    // 3) Defensa de puente
    const bridge = findBridgeDefenseMove(board, size, aiPlayer);
    if (bridge !== -1) return toRC(size, bridge);

    let best;
    if (difficulty === 'EASY') best = easyMove(board, size, empties, movesCount);
    else if (difficulty === 'HARD') best = hardMove(board, size, aiPlayer, empties);
    else best = mediumMove(board, size, aiPlayer, empties);

    return toRC(size, best);
  }

  return {
    NEIGHBOR_OFFSETS: NEIGHBOR_OFFSETS,
    idx: idx,
    neighbors: neighbors,
    neighborIndices: neighborIndices,
    emptyCells: emptyCells,
    isFull: isFull,
    checkWin: checkWin,
    winDirection: winDirection,
    shortestPathDistance: shortestPathDistance,
    canUsePieRule: canUsePieRule,
    findBestMove: findBestMove
  };
});
