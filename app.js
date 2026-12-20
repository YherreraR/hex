/* ============================================================
 * Hex web — lógica de la app: pantallas, partida local y vs IA.
 * El modo online vive en online.js (HexOnline).
 * ============================================================ */
(function (global) {
  'use strict';

  const E = global.HexEngine;
  const U = global.HexUI;
  const el = U.el;
  const esc = U.esc;

  const PREF_KEY = 'hex.prefs.v1';
  const STATS_KEY = 'hex.stats.v1';

  const DEFAULT_PREFS = {
    name: '',
    theme: 'CLASSIC',
    sound: true,
    coords: true,
    pieDefault: true,
    animate: true,
    size: 11,
    mode: 'LOCAL',
    difficulty: 'MEDIUM',
    aiFirst: false
  };

  const S = {
    prefs: loadPrefs(),
    stats: loadStats(),
    game: null,
    gameSeq: 0,
    board: null,
    tut: null,
    tutBoard: null,
    timerId: null
  };

  // ---------------------------------------------------------------- storage
  function loadPrefs() {
    try {
      const raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      return Object.assign({}, DEFAULT_PREFS, raw || {});
    } catch (e) { return Object.assign({}, DEFAULT_PREFS); }
  }
  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(S.prefs)); } catch (e) { /* */ }
  }
  function loadStats() {
    try {
      const raw = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
      return { games: Array.isArray(raw.games) ? raw.games : [] };
    } catch (e) { return { games: [] }; }
  }
  function saveStats() {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(S.stats)); } catch (e) { /* */ }
  }

  function recordGame(info) {
    S.stats.games.unshift(Object.assign({ ts: Date.now() }, info));
    if (S.stats.games.length > 200) S.stats.games.length = 200;
    saveStats();
    renderStats();
  }

  // ---------------------------------------------------------------- pantallas
  function showScreen(name) {
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.remove('active'); });
    const target = el('screen-' + name);
    if (target) target.classList.add('active');
    document.querySelectorAll('.nav-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.screen === name);
    });
    S.screen = name;
    if (name === 'stats') renderStats();
    if (name === 'tutorial') initTutorial();
    if (name === 'home') updateHomeSummary();
  }

  function setMode(mode) {
    S.prefs.mode = mode;
    savePrefs();
    document.querySelectorAll('#modeGrid .mode-card').forEach(function (b) {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    el('aiCard').classList.toggle('hidden', mode !== 'AI');
    el('onlineCard').classList.toggle('hidden', mode !== 'ONLINE');
    updateHomeSummary();
  }

  function setSegValue(containerId, attr, value) {
    document.querySelectorAll('#' + containerId + ' button').forEach(function (b) {
      b.classList.toggle('active', String(b.dataset[attr]) === String(value));
    });
  }

  function updateHomeSummary() {
    const p = S.prefs;
    const modeLabel = p.mode === 'LOCAL' ? '2 jugadores (mismo dispositivo)' : p.mode === 'AI' ? 'Contra la IA (' + diffLabel(p.difficulty) + ')' : 'Online (2 personas)';
    el('startSummary').textContent = modeLabel + ' · Tablero ' + p.size + '×' + p.size + (p.pieDefault ? ' · Regla del pastel activada' : '');
  }

  function diffLabel(d) {
    return d === 'EASY' ? 'Fácil' : d === 'HARD' ? 'Avanzado' : 'Medio';
  }

  // ---------------------------------------------------------------- partida local
  function newLocalGame(cfg) {
    const size = cfg.size || S.prefs.size;
    const game = {
      id: ++S.gameSeq,
      mode: cfg.mode || S.prefs.mode,
      size: size,
      board: new Array(size * size).fill(0),
      current: 1,
      moves: [],
      redo: [],
      winner: 0,
      winningPath: [],
      pieRuleEnabled: cfg.pieRule !== false,
      pieRuleUsed: false,
      difficulty: cfg.difficulty || S.prefs.difficulty,
      aiPlayer: 0,
      humanPlayer: 1,
      startedAt: Date.now(),
      endedAt: 0,
      aiTimer: null,
      thinking: false,
      recorded: false
    };
    if (game.mode === 'AI') {
      if (cfg.aiFirst) { game.aiPlayer = 1; game.humanPlayer = 2; }
      else { game.aiPlayer = 2; game.humanPlayer = 1; }
    }
    S.game = game;
    if (global.HexOnline && global.HexOnline.session && global.HexOnline.session.code) global.HexOnline.detach();
    showScreen('game');
    renderGame();
    if (game.mode === 'AI' && game.current === game.aiPlayer) scheduleAi();
    return game;
  }

  function startFromHome() {
    const mode = S.prefs.mode;
    if (mode === 'ONLINE') {
      U.toast('Crea una sala o únete con un código');
      el('onlineCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    U.Sound.click();
    newLocalGame({
      mode: mode,
      size: S.prefs.size,
      pieRule: S.prefs.pieDefault,
      difficulty: S.prefs.difficulty,
      aiFirst: S.prefs.aiFirst
    });
  }

  function gamePlayerName(player) {
    const g = S.game;
    if (!g) return player === 1 ? 'Rojo' : 'Azul';
    if (g.mode === 'AI') {
      if (player === g.aiPlayer) return 'IA · ' + diffLabel(g.difficulty);
      return 'Tú';
    }
    return player === 1 ? 'Jugador 1 · Rojo' : 'Jugador 2 · Azul';
  }

  function renderGame() {
    const g = S.game;
    if (!g) return;
    el('onlineBar').classList.add('hidden');
    el('waitOverlay').classList.add('hidden');
    el('boardSizeLabel').textContent = g.size + '×' + g.size;
    el('p1Name').textContent = gamePlayerName(1);
    el('p2Name').textContent = gamePlayerName(2);
    el('p1Offline').classList.add('hidden');
    el('p2Offline').classList.add('hidden');

    const finished = !!g.winner || g.winner === 0 && g.endedAt > 0;
    const last = g.moves.length ? g.moves[g.moves.length - 1] : null;

    paintBoard({
      size: g.size,
      board: g.board,
      lastMove: last ? { r: last.r, c: last.c } : null,
      winningPath: g.winningPath,
      hoverPlayer: g.current,
      animate: S.prefs.animate,
      interactive: !g.endedAt && (g.mode !== 'AI' || g.current === g.humanPlayer) && !g.thinking
    });

    el('moveCount').textContent = String(g.moves.length);
    el('turnDot').className = 'stone-dot ' + (g.current === 1 ? 'p1' : 'p2');
    el('p1Row').classList.toggle('active', g.current === 1 && !finished);
    el('p2Row').classList.toggle('active', g.current === 2 && !finished);

    if (g.winner) {
      const name = gamePlayerName(g.winner);
      el('turnLabel').textContent = '¡Gana ' + name + '!';
      el('turnSub').textContent = g.winner === 1 ? 'Conectó arriba con abajo' : 'Conectó izquierda con derecha';
    } else if (g.endedAt) {
      el('turnLabel').textContent = 'Empate';
      el('turnSub').textContent = 'Tablero completo';
    } else {
      el('turnLabel').textContent = (g.mode === 'AI' && g.current === g.humanPlayer) ? 'Tu turno' : 'Turno de ' + gamePlayerName(g.current);
      el('turnSub').textContent = g.current === 1 ? 'Rojo · conecta arriba–abajo' : 'Azul · conecta izquierda–derecha';
      if (g.thinking) el('turnSub').textContent = 'La IA está pensando…';
    }

    // Regla del pastel (sólo si hay 1 jugada y quien debe mover es el jugador 2)
    const canPie = !g.endedAt && !g.pieRuleUsed && g.pieRuleEnabled && g.moves.length === 1 &&
      g.current === 2 && g.moves[0].player === 1;
    el('pieBox').classList.toggle('hidden', !canPie);
    if (canPie) {
      const aiWillSwap = g.mode === 'AI' && g.aiPlayer === 2;
      el('pieText').textContent = aiWillSwap
        ? 'La IA puede cambiar de color con la regla del pastel.'
        : 'Tu rival abrió en ' + U.coordLabel(g.size, g.moves[0].r, g.moves[0].c) + '. ¿Quieres cambiar de color?';
      el('btnSwap').disabled = aiWillSwap;
      el('btnNoSwap').disabled = aiWillSwap;
    }

    // Controles
    el('btnUndo').classList.toggle('hidden', g.mode === 'ONLINE');
    el('btnRedo').classList.toggle('hidden', g.mode === 'ONLINE');
    el('btnHint').classList.toggle('hidden', g.mode === 'ONLINE');
    el('btnResign').classList.add('hidden');
    el('btnLeave').classList.add('hidden');
    el('btnNew').classList.remove('hidden');
    el('btnUndo').disabled = g.moves.length === 0 || !!g.endedAt;
    el('btnRedo').disabled = g.redo.length === 0 || !!g.endedAt;
    el('btnHint').disabled = !!g.endedAt || g.thinking || (g.mode === 'AI' && g.current !== g.humanPlayer);

    el('controlHint').textContent = g.mode === 'AI'
      ? 'Deshacer retrocede tu jugada y la respuesta de la IA.'
      : 'Haz clic en una casilla vacía. Arrastra para mover el tablero, rueda del ratón para acercar.';

    updateTimer();
  }

  function paintBoard(opts) {
    if (!S.board) {
      S.board = new U.BoardView(el('boardSvg'), {
        onCell: function (r, c) { onBoardCell(r, c); }
      });
    }
    S.board.render({
      size: opts.size,
      board: opts.board,
      lastMove: opts.lastMove || null,
      winningPath: opts.winningPath || [],
      coords: S.prefs.coords,
      hoverPlayer: opts.hoverPlayer || 1,
      animate: !!opts.animate,
      interactive: opts.interactive !== false
    });
    S.board.setInteractive(opts.interactive !== false);
  }

  function onBoardCell(r, c) {
    if (global.HexOnline && global.HexOnline.session && global.HexOnline.session.code) {
      global.HexOnline.onCell(r, c);
      return;
    }
    const g = S.game;
    if (!g || g.endedAt) return;
    if (g.mode === 'AI' && (g.current === g.aiPlayer || g.thinking)) return;
    makeLocalMove(g.current, r, c);
  }

  function makeLocalMove(player, r, c) {
    const g = S.game;
    if (!g || g.endedAt) return false;
    if (player !== g.current) return false;
    const i = r * g.size + c;
    if (g.board[i] !== 0) { U.Sound.error(); return false; }

    g.board[i] = player;
    g.moves.push({ r: r, c: c, player: player, n: g.moves.length + 1 });
    g.redo = [];
    U.Sound.place(player);

    const win = E.checkWin(g.board, g.size, player);
    if (win) {
      g.winner = player;
      g.winningPath = win;
      g.endedAt = Date.now();
      finishLocalGame();
      return true;
    }
    if (E.isFull(g.board, g.size)) {
      g.winner = 0;
      g.endedAt = Date.now();
      finishLocalGame();
      return true;
    }
    g.current = 3 - player;
    renderGame();
    if (g.mode === 'AI' && g.current === g.aiPlayer) scheduleAi();
    return true;
  }

  function finishLocalGame() {
    const g = S.game;
    if (!g) return;
    renderGame();
    if (g.winner) U.Sound.win(); else U.Sound.error();

    if (!g.recorded) {
      g.recorded = true;
      const duration = Math.round(((g.endedAt || Date.now()) - g.startedAt) / 1000);
      recordGame({
        mode: g.mode,
        size: g.size,
        difficulty: g.mode === 'AI' ? g.difficulty : null,
        winner: g.winner,
        humanPlayer: g.humanPlayer,
        moves: g.moves.length,
        duration: duration
      });
    }

    let title, subtitle, emoji;
    if (!g.winner) {
      title = 'Empate'; subtitle = 'El tablero se ha llenado.'; emoji = '🤝';
    } else if (g.mode === 'AI') {
      const humanWon = g.winner === g.humanPlayer;
      title = humanWon ? '¡Has ganado!' : 'Gana la IA';
      subtitle = humanWon ? 'Buen trabajo: has conectado tus bordes.' : 'La IA conectó sus bordes. ¡La revancha es tuya!';
      emoji = humanWon ? '🏆' : '🤖';
    } else {
      title = '¡Gana ' + gamePlayerName(g.winner) + '!';
      subtitle = g.winner === 1 ? 'Rojo conectó arriba con abajo.' : 'Azul conectó izquierda con derecha.';
      emoji = '🏆';
    }

    showResult({
      emoji: emoji,
      title: title,
      subtitle: subtitle,
      stats: [
        { k: 'Jugadas', v: g.moves.length },
        { k: 'Tiempo', v: U.formatTime(((g.endedAt || Date.now()) - g.startedAt) / 1000) },
        { k: 'Tablero', v: g.size + '×' + g.size }
      ],
      online: false
    });
  }

  function scheduleAi() {
    const g = S.game;
    if (!g || g.mode !== 'AI' || g.endedAt) return;
    if (g.current !== g.aiPlayer) return;
    const myId = g.id;
    g.thinking = true;
    renderGame();
    clearTimeout(g.aiTimer);
    g.aiTimer = setTimeout(function () {
      if (!S.game || S.game.id !== myId || S.game.endedAt) return;
      const game = S.game;
      let move = null;
      try {
        move = E.findBestMove(game.board, game.size, game.aiPlayer, game.difficulty, game.moves.length);
      } catch (err) {
        console.error(err);
      }
      game.thinking = false;
      if (!move) { renderGame(); return; }
      // Regla del pastel: la IA cambia si la apertura está cerca del centro.
      if (game.moves.length === 1 && game.pieRuleEnabled && !game.pieRuleUsed &&
        game.moves[0].player === 1 && game.aiPlayer === 2) {
        const center = Math.floor(game.size / 2);
        const d = Math.hypot(game.moves[0].r - center, game.moves[0].c - center);
        if (d <= 1.5) {
          swapPie(true);
          return;
        }
      }
      makeLocalMove(game.aiPlayer, move.r, move.c);
    }, 380 + Math.random() * 320);
  }

  function swapPie(byAi) {
    const g = S.game;
    if (!g || g.pieRuleUsed || !g.pieRuleEnabled || g.moves.length !== 1) return;
    const first = g.moves[0];
    g.board = new Array(g.size * g.size).fill(0);
    g.board[first.r * g.size + first.c] = 2;
    g.moves = [{ r: first.r, c: first.c, player: 2, n: 1, isSwap: true }];
    g.redo = [];
    g.pieRuleUsed = true;
    g.current = 1;
    U.Sound.swap();
    U.toast(byAi ? 'La IA ha usado la regla del pastel' : 'Has cambiado de color');
    renderGame();
    if (g.mode === 'AI' && g.current === g.aiPlayer) scheduleAi();
  }

  function undoLocal() {
    const g = S.game;
    if (!g || g.endedAt || g.moves.length === 0) return;
    const popped = [];
    const take = function () {
      const m = g.moves.pop();
      popped.push(m);
      g.redo.push(m);
      if (m.isSwap) {
        g.board.fill(0);
        g.pieRuleUsed = false;
        g.current = 1;
      } else {
        g.board[m.r * g.size + m.c] = 0;
        g.current = m.player;
      }
      return m;
    };
    const first = take();
    if (g.mode === 'AI' && first.player === g.aiPlayer && g.moves.length > 0 && !first.isSwap) {
      take();
    }
    g.winner = 0;
    g.winningPath = [];
    g.endedAt = 0;
    g.thinking = false;
    clearTimeout(g.aiTimer);
    U.Sound.click();
    renderGame();
  }

  function redoLocal() {
    const g = S.game;
    if (!g || g.endedAt || g.redo.length === 0) return;
    const restore = function () {
      const m = g.redo.pop();
      if (m.isSwap) {
        g.board.fill(0);
        g.board[m.r * g.size + m.c] = 2;
        g.pieRuleUsed = true;
      } else {
        g.board[m.r * g.size + m.c] = m.player;
      }
      g.moves.push(m);
      g.current = m.isSwap ? 1 : 3 - m.player;
      return m;
    };
    restore();
    if (g.mode === 'AI' && g.moves.length && g.moves[g.moves.length - 1].player !== g.aiPlayer && g.redo.length) {
      // rehacer también la respuesta de la IA si estaba guardada
      const peek = g.redo[g.redo.length - 1];
      if (peek && peek.player === g.aiPlayer) restore();
    }
    const last = g.moves[g.moves.length - 1];
    const win = last ? E.checkWin(g.board, g.size, last.player) : null;
    if (win) {
      g.winner = last.player;
      g.winningPath = win;
      g.endedAt = Date.now();
      finishLocalGame();
      return;
    }
    renderGame();
  }

  function hint() {
    const g = S.game;
    if (!g || g.endedAt) return;
    const player = g.mode === 'AI' ? g.humanPlayer : g.current;
    if (g.mode === 'AI' && g.current !== g.humanPlayer) return;
    const move = E.findBestMove(g.board, g.size, player, 'HARD', g.moves.length);
    if (!move) { U.toast('No hay jugadas disponibles'); return; }
    if (S.board) S.board.flashHint(move.r, move.c);
    U.toast('Sugerencia: ' + U.coordLabel(g.size, move.r, move.c), 2600);
    U.Sound.click();
  }

  // ---------------------------------------------------------------- reloj
  function updateTimer() {
    const node = el('timer');
    if (!node) return;
    let started = 0, ended = 0, active = false;
    if (S.online && S.online.state && S.online.state.status) {
      const st = S.online.state;
      started = st.startedAt || st.createdAt || 0;
      ended = st.endedAt || Date.now();
      active = st.status !== 'waiting';
    } else if (S.game) {
      started = S.game.startedAt;
      ended = S.game.endedAt || Date.now();
      active = !!S.game.moves.length || !!S.game.endedAt;
    }
    if (!started || !active) { node.textContent = '00:00'; return; }
    node.textContent = U.formatTime((ended - started) / 1000);
  }

  function tick() {
    if (S.screen === 'game') updateTimer();
  }

  // ---------------------------------------------------------------- resultado
  function showResult(opts) {
    el('resEmoji').textContent = opts.emoji || '🏆';
    el('resTitle').textContent = opts.title || '';
    el('resSubtitle').textContent = opts.subtitle || '';
    const stats = el('resStats');
    stats.innerHTML = '';
    (opts.stats || []).forEach(function (s) {
      const d = document.createElement('div');
      d.innerHTML = '<span>' + esc(s.k) + '</span><strong>' + esc(s.v) + '</strong>';
      stats.appendChild(d);
    });
    el('btnRematch').classList.toggle('hidden', !!opts.hideRematch);
    el('btnRematch').disabled = false;
    el('btnRematch').textContent = opts.rematchLabel || 'Revancha';
    el('btnModalNew').classList.toggle('hidden', opts.online === true);
    el('rematchWait').classList.add('hidden');
    el('resultModal').classList.remove('hidden');
  }
  function hideResult() {
    el('resultModal').classList.add('hidden');
  }

  // ---------------------------------------------------------------- estadísticas
  function computeStats() {
    const games = S.stats.games;
    const aiGames = games.filter(function (g) { return g.mode === 'AI'; });
    const wins = aiGames.filter(function (g) { return g.winner === g.humanPlayer; }).length;
    const losses = aiGames.filter(function (g) { return g.winner && g.winner !== g.humanPlayer; }).length;
    const fastest = wins ? Math.min.apply(null, aiGames.filter(function (g) { return g.winner === g.humanPlayer; }).map(function (g) { return g.moves; })) : null;
    let streak = 0;
    for (let i = 0; i < games.length; i++) {
      const g = games[i];
      if (g.mode !== 'AI') continue;
      if (g.winner === g.humanPlayer) streak++;
      else break;
    }
    return {
      total: games.length,
      aiGames: aiGames.length,
      wins: wins,
      losses: losses,
      rate: aiGames.length ? Math.round((wins / aiGames.length) * 100) : 0,
      fastest: fastest,
      streak: streak
    };
  }

  function renderStats() {
    const grid = el('statsGrid');
    if (!grid) return;
    const s = computeStats();
    const cards = [
      { k: 'Partidas', v: s.total, cls: '' },
      { k: 'Victorias vs IA', v: s.wins, cls: 'win' },
      { k: 'Derrotas vs IA', v: s.losses, cls: 'loss' },
      { k: '% victorias', v: s.rate + '%', cls: '' }
    ];
    grid.innerHTML = cards.map(function (c) {
      return '<div class="stat-card ' + c.cls + '"><div class="v">' + esc(c.v) + '</div><div class="k">' + esc(c.k) + '</div></div>';
    }).join('') + '<div class="stat-card"><div class="v">' + (s.fastest === null ? '—' : s.fastest) + '</div><div class="k">Menos jugadas al ganar</div></div>' +
      '<div class="stat-card"><div class="v">' + s.streak + '</div><div class="k">Racha actual</div></div>';

    const list = el('historyList');
    if (!S.stats.games.length) {
      list.innerHTML = '<div class="empty-note">Todavía no hay partidas registradas.</div>';
      return;
    }
    list.innerHTML = S.stats.games.slice(0, 25).map(function (g) {
      let tag = 'local', tagCls = '';
      if (g.mode === 'AI') {
        const won = g.winner === g.humanPlayer;
        tag = won ? 'victoria' : 'derrota';
        tagCls = won ? 'win' : 'loss';
      } else if (g.mode === 'ONLINE') {
        tag = 'online'; tagCls = '';
      }
      const modeText = g.mode === 'AI' ? 'vs IA ' + diffLabel(g.difficulty || 'MEDIUM') : g.mode === 'ONLINE' ? 'Online' : '2 jugadores';
      const date = new Date(g.ts);
      const when = date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return '<div class="history-item">' +
        '<span class="tag ' + tagCls + '">' + esc(tag) + '</span>' +
        '<span>' + esc(modeText) + ' · ' + g.size + '×' + g.size + '</span>' +
        '<span class="goal">' + g.moves + ' jugadas · ' + U.formatTime(g.duration) + '</span>' +
        '<span class="when">' + esc(when) + '</span>' +
        '</div>';
    }).join('');
  }

  // ---------------------------------------------------------------- tutorial
  function initTutorial() {
    if (!S.tutBoard) {
      S.tutBoard = new U.BoardView(el('tutSvg'), {
        onCell: function (r, c) { tutPlay(r, c); }
      });
      S.tut = { size: 5, board: new Array(25).fill(0), current: 1, moves: [], winner: 0, path: [] };
    }
    renderTutorial();
  }

  function renderTutorial() {
    const t = S.tut;
    if (!t) return;
    S.tutBoard.render({
      size: t.size,
      board: t.board,
      lastMove: t.moves.length ? t.moves[t.moves.length - 1] : null,
      winningPath: t.path,
      coords: true,
      hoverPlayer: t.current,
      animate: true,
      interactive: !t.winner
    });
    S.tutBoard.setInteractive(!t.winner);
    el('tutUndo').disabled = t.moves.length === 0;
  }

  function tutPlay(r, c) {
    const t = S.tut;
    if (!t || t.winner) return;
    const i = r * t.size + c;
    if (t.board[i] !== 0) return;
    t.board[i] = t.current;
    t.moves.push({ r: r, c: c, player: t.current });
    U.Sound.place(t.current);
    const win = E.checkWin(t.board, t.size, t.current);
    if (win) {
      t.winner = t.current;
      t.path = win;
      U.Sound.win();
      U.toast(t.winner === 1 ? '¡Rojo conectó arriba con abajo!' : '¡Azul conectó izquierda con derecha!');
    } else {
      t.current = 3 - t.current;
    }
    renderTutorial();
  }

  function tutUndo() {
    const t = S.tut;
    if (!t || !t.moves.length) return;
    const m = t.moves.pop();
    t.board[m.r * t.size + m.c] = 0;
    t.current = m.player;
    t.winner = 0;
    t.path = [];
    renderTutorial();
  }

  function tutReset() {
    if (!S.tut) return;
    S.tut.board = new Array(25).fill(0);
    S.tut.current = 1;
    S.tut.moves = [];
    S.tut.winner = 0;
    S.tut.path = [];
    renderTutorial();
  }

  // ---------------------------------------------------------------- preferencias UI
  function applyPrefsToUI() {
    U.applyTheme(S.prefs.theme);
    U.Sound.enabled = !!S.prefs.sound;
    el('pieToggle').checked = !!S.prefs.pieDefault;
    el('optCoords').checked = !!S.prefs.coords;
    el('optSound').checked = !!S.prefs.sound;
    el('optPie').checked = !!S.prefs.pieDefault;
    el('optAnim').checked = !!S.prefs.animate;
    el('aiFirstToggle').checked = !!S.prefs.aiFirst;
    el('onlineName').value = S.prefs.name || '';
    setMode(S.prefs.mode);
    setSegValue('sizeSeg', 'size', S.prefs.size);
    setSegValue('diffSeg', 'diff', S.prefs.difficulty);
    document.querySelectorAll('#themeGrid .theme-swatch').forEach(function (b) {
      b.classList.toggle('active', b.dataset.theme === S.prefs.theme);
    });
    if (S.board) renderGame();
    if (S.tut) renderTutorial();
    updateHomeSummary();
  }

  // ---------------------------------------------------------------- eventos
  function bindEvents() {
    document.querySelectorAll('.nav-btn').forEach(function (b) {
      b.addEventListener('click', function () { showScreen(b.dataset.screen); });
    });
    el('brandBtn').addEventListener('click', function () { showScreen('home'); });

    document.querySelectorAll('#modeGrid .mode-card').forEach(function (b) {
      b.addEventListener('click', function () { U.Sound.click(); setMode(b.dataset.mode); });
    });

    document.querySelectorAll('#sizeSeg button').forEach(function (b) {
      b.addEventListener('click', function () {
        S.prefs.size = Number(b.dataset.size);
        savePrefs();
        setSegValue('sizeSeg', 'size', S.prefs.size);
        updateHomeSummary();
        U.Sound.click();
      });
    });

    document.querySelectorAll('#diffSeg button').forEach(function (b) {
      b.addEventListener('click', function () {
        S.prefs.difficulty = b.dataset.diff;
        savePrefs();
        setSegValue('diffSeg', 'diff', S.prefs.difficulty);
        updateHomeSummary();
        U.Sound.click();
      });
    });

    el('pieToggle').addEventListener('change', function (e) {
      S.prefs.pieDefault = e.target.checked;
      el('optPie').checked = e.target.checked;
      savePrefs();
      updateHomeSummary();
    });
    el('aiFirstToggle').addEventListener('change', function (e) {
      S.prefs.aiFirst = e.target.checked;
      savePrefs();
    });

    el('btnStart').addEventListener('click', startFromHome);

    el('btnNew').addEventListener('click', function () {
      if (S.game) newLocalGame({ mode: S.game.mode, size: S.game.size, pieRule: S.game.pieRuleEnabled, difficulty: S.game.difficulty, aiFirst: S.game.aiPlayer === 1 });
      else showScreen('home');
    });
    el('btnUndo').addEventListener('click', undoLocal);
    el('btnRedo').addEventListener('click', redoLocal);
    el('btnHint').addEventListener('click', hint);
    el('btnSwap').addEventListener('click', function () { swapPie(false); });
    el('btnNoSwap').addEventListener('click', function () {
      U.Sound.click();
      U.toast('Mantienes tu color');
    });
    el('btnResign').addEventListener('click', function () {
      if (S.online && global.HexOnline) global.HexOnline.resign();
    });
    el('btnLeave').addEventListener('click', function () {
      if (S.online && global.HexOnline) global.HexOnline.leave();
    });

    el('btnRematch').addEventListener('click', function () {
      if (S.online && S.online.state && S.online.state.status === 'finished' && global.HexOnline) {
        global.HexOnline.rematch();
        return;
      }
      hideResult();
      if (S.game) newLocalGame({ mode: S.game.mode, size: S.game.size, pieRule: S.game.pieRuleEnabled, difficulty: S.game.difficulty, aiFirst: S.game.aiPlayer === 1 });
    });
    el('btnModalNew').addEventListener('click', function () {
      hideResult();
      if (S.game) newLocalGame({ mode: S.game.mode, size: S.game.size, pieRule: S.game.pieRuleEnabled, difficulty: S.game.difficulty, aiFirst: S.game.aiPlayer === 1 });
    });
    el('btnModalHome').addEventListener('click', function () { hideResult(); showScreen('home'); });

    el('zoomIn').addEventListener('click', function () { if (S.board) S.board.zoomBy(1.2); });
    el('zoomOut').addEventListener('click', function () { if (S.board) S.board.zoomBy(1 / 1.2); });
    el('zoomReset').addEventListener('click', function () { if (S.board) S.board.resetView(); });

    el('tutUndo').addEventListener('click', tutUndo);
    el('tutReset').addEventListener('click', tutReset);

    document.querySelectorAll('#themeGrid .theme-swatch').forEach(function (b) {
      b.addEventListener('click', function () {
        S.prefs.theme = b.dataset.theme;
        savePrefs();
        U.applyTheme(S.prefs.theme);
        document.querySelectorAll('#themeGrid .theme-swatch').forEach(function (x) {
          x.classList.toggle('active', x.dataset.theme === S.prefs.theme);
        });
        if (S.game) renderGame();
        if (S.tut) renderTutorial();
        U.Sound.click();
      });
    });

    el('optCoords').addEventListener('change', function (e) {
      S.prefs.coords = e.target.checked; savePrefs();
      if (S.game) renderGame();
      if (S.tut) renderTutorial();
    });
    el('optSound').addEventListener('change', function (e) {
      S.prefs.sound = e.target.checked; U.Sound.enabled = e.target.checked; savePrefs();
      if (e.target.checked) U.Sound.click();
    });
    el('optPie').addEventListener('change', function (e) {
      S.prefs.pieDefault = e.target.checked; el('pieToggle').checked = e.target.checked; savePrefs(); updateHomeSummary();
    });
    el('optAnim').addEventListener('change', function (e) {
      S.prefs.animate = e.target.checked; savePrefs();
      if (S.game) renderGame();
    });
    el('btnResetAll').addEventListener('click', function () {
      if (!confirm('¿Borrar estadísticas y preferencias de este navegador?')) return;
      localStorage.removeItem(PREF_KEY);
      localStorage.removeItem(STATS_KEY);
      localStorage.removeItem('hex.online.v1');
      S.prefs = Object.assign({}, DEFAULT_PREFS);
      S.stats = { games: [] };
      applyPrefsToUI();
      renderStats();
      U.toast('Datos borrados');
    });
    el('btnClearHistory').addEventListener('click', function () {
      if (!confirm('¿Borrar el historial de partidas?')) return;
      S.stats = { games: [] };
      saveStats();
      renderStats();
      U.toast('Historial borrado');
    });

    document.addEventListener('keydown', function (e) {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); undoLocal(); }
      else if (e.key === 'y' || e.key === 'Y') { e.preventDefault(); redoLocal(); }
      else if (e.key === 'Escape') { hideResult(); }
      else if (e.key === 'h' || e.key === 'H') { if (S.screen === 'game') hint(); }
    });
  }

  // ---------------------------------------------------------------- init
  function init() {
    applyPrefsToUI();
    bindEvents();
    renderStats();
    S.timerId = setInterval(tick, 1000);
    if (global.HexOnline) global.HexOnline.init();
    showScreen('home');
    U.Sound.enabled = !!S.prefs.sound;
  }

  global.HexApp = {
    prefs: S.prefs,
    state: S,
    showScreen: showScreen,
    renderStats: renderStats,
    recordGame: recordGame,
    paintBoard: paintBoard,
    renderGame: renderGame,
    showResult: showResult,
    hideResult: hideResult,
    updateTimer: updateTimer,
    diffLabel: diffLabel,
    applyPrefsToUI: applyPrefsToUI
  };

  document.addEventListener('DOMContentLoaded', init);
})(typeof window !== 'undefined' ? window : globalThis);
