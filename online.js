/* ============================================================
 * Hex web — cliente online (salas + SSE).
 * Requiere app.js (HexApp) y ui.js (HexUI).
 * ============================================================ */
(function (global) {
  'use strict';

  const U = global.HexUI;
  const el = U.el;

  const STORE_KEY = 'hex.online.v1';
  const API_BASE = (location.protocol === 'file:' || !location.origin || location.origin === 'null')
    ? 'http://localhost:8080'
    : location.origin;

  const session = {
    code: '',
    token: '',
    slot: 0,
    state: null,
    es: null,
    connected: false,
    reconnectTimer: null,
    shownRound: 0,
    resultShown: false
  };

  function app() { return global.HexApp; }

  // ------------------------------------------------------------ almacenamiento
  function saveCreds() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        code: session.code, token: session.token, slot: session.slot, ts: Date.now()
      }));
      updateResumeBox();
    } catch (e) { /* */ }
  }
  function loadCreds() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!raw || !raw.code || !raw.token) return null;
      if (Date.now() - (raw.ts || 0) > 3 * 60 * 60 * 1000) return null;
      return raw;
    } catch (e) { return null; }
  }
  function clearCreds() {
    try { localStorage.removeItem(STORE_KEY); } catch (e) { /* */ }
    updateResumeBox();
  }

  function updateResumeBox() {
    const box = el('resumeBox');
    if (!box) return;
    const creds = loadCreds();
    if (!creds) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    el('resumeText').textContent = 'Sala ' + creds.code + ' · jugador ' + creds.slot;
  }

  // ------------------------------------------------------------ API
  async function api(pathname, body) {
    let res;
    try {
      res = await fetch(API_BASE + pathname, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      });
    } catch (e) {
      throw new Error('No se pudo conectar con el servidor. Arráncalo con: node web/server.js');
    }
    let data = {};
    try { data = await res.json(); } catch (e) { /* */ }
    if (!res.ok) throw new Error(data.error || ('Error ' + res.status));
    return data;
  }

  function onlineError(message) {
    const node = el('onlineError');
    if (!node) return;
    if (!message) { node.classList.add('hidden'); node.textContent = ''; return; }
    node.textContent = message;
    node.classList.remove('hidden');
  }

  function inviteLink() {
    const base = API_BASE.replace(/\/$/, '');
    return base + '/?room=' + session.code;
  }

  async function copyText(text, okMessage) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      U.toast(okMessage || 'Copiado');
    } catch (e) {
      U.toast('Copia manualmente: ' + text, 4000);
    }
  }

  // ------------------------------------------------------------ sesión
  function attach(data) {
    session.code = data.code;
    session.token = data.token;
    session.slot = data.slot;
    session.state = data.state;
    session.shownRound = data.state.round || 1;
    session.resultShown = false;
    app().state.online = session;
    saveCreds();
    onlineError('');
    app().showScreen('game');
    connect();
    render();
  }

  function detach() {
    if (session.es) {
      try { session.es.close(); } catch (e) { /* */ }
    }
    session.es = null;
    session.connected = false;
    clearTimeout(session.reconnectTimer);
    app().state.online = null;
    session.code = '';
    session.token = '';
    session.slot = 0;
    session.state = null;
    session.resultShown = false;
  }

  function connect() {
    if (!session.code || !session.token) return;
    if (session.es) { try { session.es.close(); } catch (e) { /* */ } }
    const url = API_BASE + '/api/events?code=' + encodeURIComponent(session.code) + '&token=' + encodeURIComponent(session.token);
    let es;
    try {
      es = new EventSource(url);
    } catch (e) {
      setConn('bad', 'Sin conexión');
      return;
    }
    session.es = es;

    es.addEventListener('state', function (ev) {
      let state;
      try { state = JSON.parse(ev.data); } catch (e) { return; }
      session.connected = true;
      session.state = state;
      app().state.online = session;
      render();
    });

    es.addEventListener('closed', function () {
      U.toast('La sala se ha cerrado');
      clearCreds();
      detach();
      app().showScreen('home');
    });

    es.onopen = function () {
      session.connected = true;
      setConn('ok', 'Conectado');
    };

    es.onerror = function () {
      session.connected = false;
      setConn('bad', 'Reconectando…');
      // EventSource reintenta solo; si el servidor no existe, reintentamos
      // creando una nueva conexión cada 4 s.
      if (session.es === es) {
        try { es.close(); } catch (e) { /* */ }
        session.es = null;
        clearTimeout(session.reconnectTimer);
        session.reconnectTimer = setTimeout(function () {
          if (session.code && session.token) connect();
        }, 4000);
      }
    };
  }

  function setConn(kind, text) {
    const node = el('connState');
    if (!node) return;
    node.className = 'conn ' + kind;
    node.textContent = text;
  }

  /**
   * Aplica un estado recibido por respuesta HTTP sólo si no es más antiguo que
   * el que ya tenemos por SSE (evita que una respuesta lenta pise un estado más
   * reciente, p. ej. una revancha o una victoria).
   */
  function applyState(next) {
    if (!next) return;
    const cur = session.state;
    if (cur) {
      const nr = next.round || 1, cr = cur.round || 1;
      if (nr < cr) return;
      if (nr === cr && (next.updatedAt || 0) < (cur.updatedAt || 0)) return;
    }
    session.state = next;
    app().state.online = session;
    render();
  }

  // ------------------------------------------------------------ render
  function playerName(slot) {
    const st = session.state;
    if (!st || !st.players) return slot === 1 ? 'Jugador 1' : 'Jugador 2';
    const p = st.players[String(slot)] || st.players[slot];
    return (p && p.name) || (slot === 1 ? 'Jugador 1' : 'Jugador 2');
  }

  function isOnline(slot) {
    const st = session.state;
    if (!st || !st.players) return false;
    const p = st.players[String(slot)] || st.players[slot];
    return !!(p && p.connected);
  }

  function render() {
    const st = session.state;
    if (!st) return;
    if (app().state.screen !== 'game') app().showScreen('game');

    el('onlineBar').classList.remove('hidden');
    el('roomCode').textContent = st.code;
    el('btnCopyCode').classList.remove('hidden');
    setConn(session.connected ? 'ok' : 'wait', session.connected ? 'Conectado' : 'Conectando…');

    const finished = st.status === 'finished';
    const waiting = st.status === 'waiting';
    const myTurn = !finished && !waiting && st.current === session.slot;
    const last = st.moves && st.moves.length ? st.moves[st.moves.length - 1] : null;

    app().paintBoard({
      size: st.size,
      board: st.board,
      lastMove: last ? { r: last.r, c: last.c } : null,
      winningPath: st.winningPath || [],
      hoverPlayer: session.slot,
      animate: app().prefs.animate,
      interactive: myTurn
    });

    el('boardSizeLabel').textContent = st.size + '×' + st.size;
    el('moveCount').textContent = String(st.moves ? st.moves.length : 0);

    // nombres / conexión
    const p1 = playerName(1), p2 = playerName(2);
    el('p1Name').textContent = p1 + (session.slot === 1 ? ' (tú)' : '');
    el('p2Name').textContent = p2 + (session.slot === 2 ? ' (tú)' : '');
    el('p1Offline').classList.toggle('hidden', waiting || isOnline(1));
    el('p2Offline').classList.toggle('hidden', waiting || isOnline(2));
    el('p1Row').classList.toggle('active', !finished && !waiting && st.current === 1);
    el('p2Row').classList.toggle('active', !finished && !waiting && st.current === 2);
    el('turnDot').className = 'stone-dot ' + (st.current === 1 ? 'p1' : 'p2');

    // estado del turno
    if (waiting) {
      el('turnLabel').textContent = 'Esperando rival…';
      el('turnSub').textContent = 'Comparte el código de la sala';
    } else if (finished) {
      if (st.resignedBy) {
        el('turnLabel').textContent = playerName(3 - st.resignedBy) + ' gana';
        el('turnSub').textContent = playerName(st.resignedBy) + ' se rindió';
      } else if (!st.winner) {
        el('turnLabel').textContent = 'Empate';
        el('turnSub').textContent = 'Tablero completo';
      } else {
        el('turnLabel').textContent = '¡Gana ' + playerName(st.winner) + '!';
        el('turnSub').textContent = st.winner === 1 ? 'Conectó arriba con abajo' : 'Conectó izquierda con derecha';
      }
    } else if (myTurn) {
      el('turnLabel').textContent = 'Tu turno';
      el('turnSub').textContent = session.slot === 1 ? 'Rojo · conecta arriba–abajo' : 'Azul · conecta izquierda–derecha';
    } else {
      el('turnLabel').textContent = 'Turno de ' + playerName(st.current);
      el('turnSub').textContent = 'Esperando su jugada…';
    }

    // overlay de espera
    const overlay = el('waitOverlay');
    overlay.classList.toggle('hidden', !waiting);
    if (waiting) {
      el('waitCode').textContent = st.code;
      el('waitTitle').textContent = 'Esperando rival…';
      el('waitText').textContent = 'Comparte este enlace o el código con la otra persona.';
    }

    // pie rule
    const canPie = !finished && !waiting && st.pieRuleEnabled && !st.pieRuleUsed &&
      st.moves.length === 1 && st.current === 2 && session.slot === 2;
    el('pieBox').classList.toggle('hidden', !canPie);
    if (canPie) {
      const m = st.moves[0];
      el('pieText').textContent = 'Tu rival abrió en ' + U.coordLabel(st.size, m.r, m.c) +
        '. Puedes cambiar de color: la piedra pasa a ser tuya y tu rival mueve otra vez.';
      el('btnSwap').disabled = false;
      el('btnNoSwap').disabled = false;
    }

    // controles
    el('btnUndo').classList.add('hidden');
    el('btnRedo').classList.add('hidden');
    el('btnHint').classList.add('hidden');
    el('btnNew').classList.add('hidden');
    el('btnResign').classList.remove('hidden');
    el('btnLeave').classList.remove('hidden');
    el('btnResign').disabled = finished || waiting;
    el('controlHint').textContent = waiting
      ? 'La partida empezará cuando entre el segundo jugador.'
      : finished
        ? 'Puedes pedir la revancha o salir de la sala.'
        : myTurn ? 'Es tu turno: elige una casilla.' : 'Espera tu turno.';

    // banner informativo
    const banner = el('gameBanner');
    let bannerText = '';
    let bannerKind = 'info';
    if (waiting) bannerText = '';
    else if (!finished && !isOnline(3 - session.slot)) {
      bannerText = 'Tu rival se ha desconectado…';
      bannerKind = 'warn';
    } else if (finished) {
      bannerText = st.resignedBy ? playerName(st.resignedBy) + ' se rindió' : (st.winner ? '¡' + playerName(st.winner) + ' gana la partida!' : 'Empate');
      bannerKind = '';
    }
    banner.textContent = bannerText;
    banner.className = 'banner' + (bannerText ? '' : ' hidden') + (bannerKind ? ' ' + bannerKind : '');

    // modal de resultado
    if (finished) {
      showOnlineResult(st);
      updateRematchUI(st);
    } else if (session.resultShown) {
      session.resultShown = false;
      app().hideResult();
    }

    app().updateTimer();
  }

  function showOnlineResult(st) {
    const roundKey = (st.round || 1) + ':' + (st.endedAt || 0);
    if (session.resultShown === roundKey) return;
    session.resultShown = roundKey;

    const iWon = st.winner === session.slot;
    const draw = !st.winner;
    const resigned = !!st.resignedBy;
    let title, subtitle, emoji;
    if (draw) { title = 'Empate'; subtitle = 'El tablero se ha llenado.'; emoji = '🤝'; }
    else if (resigned) {
      title = iWon ? '¡Tu rival se rindió!' : 'Te has rendido';
      subtitle = iWon ? 'Victoria por abandono.' : 'La partida ha terminado.';
      emoji = iWon ? '🏆' : '🏳️';
    } else if (iWon) {
      title = '¡Has ganado!';
      subtitle = 'Has conectado tus bordes antes que tu rival.';
      emoji = '🏆';
    } else {
      title = 'Gana ' + playerName(st.winner);
      subtitle = 'Tu rival conectó sus bordes. ¡Pide la revancha!';
      emoji = '😅';
    }
    if (iWon) U.Sound.win(); else U.Sound.lose();

    app().showResult({
      emoji: emoji,
      title: title,
      subtitle: subtitle,
      stats: [
        { k: 'Jugadas', v: st.moves.length },
        { k: 'Tiempo', v: U.formatTime(((st.endedAt || Date.now()) - (st.startedAt || st.createdAt)) / 1000) },
        { k: 'Tablero', v: st.size + '×' + st.size }
      ],
      online: true,
      rematchLabel: 'Pedir revancha'
    });

    if (!draw) {
      app().recordGame({
        mode: 'ONLINE',
        size: st.size,
        difficulty: null,
        winner: st.winner,
        humanPlayer: session.slot,
        moves: st.moves.length,
        duration: Math.round(((st.endedAt || Date.now()) - (st.startedAt || st.createdAt)) / 1000)
      });
    }
  }

  function updateRematchUI(st) {
    const mine = !!(st.rematchVotes && st.rematchVotes[String(session.slot)]);
    const btn = el('btnRematch');
    const note = el('rematchWait');
    btn.disabled = mine;
    btn.textContent = mine ? 'Revancha pedida' : 'Pedir revancha';
    if (mine) {
      note.textContent = 'Esperando a que tu rival acepte la revancha…';
      note.classList.remove('hidden');
    } else {
      note.classList.add('hidden');
    }
  }

  // ------------------------------------------------------------ acciones
  function onCell(r, c) {
    const st = session.state;
    if (!st || st.status !== 'playing') return;
    if (st.current !== session.slot) { U.toast('No es tu turno'); return; }
    if (st.board[r * st.size + c] !== 0) return;
    // Actualización optimista para que se sienta inmediato.
    st.board[r * st.size + c] = session.slot;
    st.moves.push({ r: r, c: c, player: session.slot });
    st.current = 3 - session.slot;
    U.Sound.place(session.slot);
    render();
    api('/api/move', { code: session.code, token: session.token, r: r, c: c })
      .then(function (data) { applyState(data.state); })
      .catch(function (err) {
        U.Sound.error();
        U.toast(err.message);
        refreshState();
      });
  }

  async function refreshState() {
    try {
      const res = await fetch(API_BASE + '/api/state?code=' + encodeURIComponent(session.code) + '&token=' + encodeURIComponent(session.token));
      const data = await res.json();
      if (res.ok && data.state) applyState(data.state);
    } catch (e) { /* sin conexión */ }
  }

  async function createRoom() {
    const name = (el('onlineName').value || '').trim();
    const prefs = app().prefs;
    app().state.prefs.name = name;
    try {
      const data = await api('/api/create', { size: prefs.size, pieRule: prefs.pieDefault, name: name });
      attach(data);
      U.toast('Sala creada: ' + data.code, 3200);
    } catch (err) {
      onlineError(err.message);
      U.toast(err.message, 3600);
    }
  }

  async function joinRoom(code) {
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length !== 6) { onlineError('El código debe tener 6 caracteres'); return; }
    const name = (el('onlineName').value || '').trim();
    app().state.prefs.name = name;
    try {
      const data = await api('/api/join', { code: clean, name: name });
      attach(data);
      U.toast('Te has unido a la sala ' + data.code);
    } catch (err) {
      onlineError(err.message);
      U.toast(err.message, 3600);
    }
  }

  async function resume() {
    const creds = loadCreds();
    if (!creds) { U.toast('No hay ninguna sala guardada'); return; }
    try {
      const data = await api('/api/join', { code: creds.code, token: creds.token, name: app().state.prefs.name || '' });
      attach(data);
    } catch (err) {
      onlineError(err.message);
      clearCreds();
      U.toast('No se pudo retomar: ' + err.message, 4000);
    }
  }

  function forget() {
    clearCreds();
    U.toast('Sala olvidada');
  }

  function leave() {
    if (!session.code) return;
    if (!confirm('¿Salir de la sala? La partida se cerrará para ti.')) return;
    const code = session.code, token = session.token;
    api('/api/leave', { code: code, token: token }).catch(function () { /* */ });
    clearCreds();
    detach();
    app().hideResult();
    app().showScreen('home');
    U.toast('Has salido de la sala');
  }

  function resign() {
    const st = session.state;
    if (!st || st.status !== 'playing') return;
    if (!confirm('¿Seguro que quieres rendirte?')) return;
    api('/api/resign', { code: session.code, token: session.token })
      .then(function (data) { applyState(data.state); })
      .catch(function (err) { U.toast(err.message); });
  }

  function rematch() {
    const st = session.state;
    if (!st || st.status !== 'finished') return;
    el('btnRematch').disabled = true;
    api('/api/rematch', { code: session.code, token: session.token })
      .then(function (data) {
        applyState(data.state);
        if (session.state && session.state.status === 'playing') {
          U.toast('¡Revancha! Empieza ' + playerName(session.state.current));
        }
      })
      .catch(function (err) {
        U.toast(err.message);
        el('btnRematch').disabled = false;
      });
  }

  function swap() {
    api('/api/swap', { code: session.code, token: session.token })
      .then(function (data) {
        applyState(data.state);
        U.Sound.swap();
      })
      .catch(function (err) { U.toast(err.message); });
  }

  // ------------------------------------------------------------ init
  function init() {
    el('btnCreateRoom').addEventListener('click', createRoom);
    el('btnJoinRoom').addEventListener('click', function () { joinRoom(el('joinCode').value); });
    el('joinCode').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') joinRoom(el('joinCode').value);
    });
    el('onlineName').addEventListener('change', function () {
      app().state.prefs.name = el('onlineName').value.trim();
      try { localStorage.setItem('hex.prefs.v1', JSON.stringify(app().state.prefs)); } catch (e) { /* */ }
    });
    el('btnResume').addEventListener('click', resume);
    el('btnForget').addEventListener('click', forget);
    el('btnCopyLink').addEventListener('click', function () { copyText(inviteLink(), 'Enlace copiado'); });
    el('btnCopyLink2').addEventListener('click', function () { copyText(inviteLink(), 'Enlace copiado'); });
    el('btnCopyCode').addEventListener('click', function () { copyText(session.code, 'Código copiado'); });
    el('btnSwap').addEventListener('click', function () {
      if (session.state) swap();
    });

    updateResumeBox();

    const params = new URLSearchParams(location.search);
    const room = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    const creds = loadCreds();
    if (room) {
      app().state.prefs.mode = 'ONLINE';
      app().applyPrefsToUI();
      el('joinCode').value = room;
      if (creds && creds.code === room) {
        resume();
      } else {
        U.toast('Sala ' + room + ': escribe tu nombre y pulsa Unirse', 4200);
        setTimeout(function () {
          const card = el('onlineCard');
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 300);
      }
    }
  }

  global.HexOnline = {
    init: init,
    onCell: onCell,
    attach: attach,
    detach: detach,
    leave: leave,
    resign: resign,
    rematch: rematch,
    swap: swap,
    createRoom: createRoom,
    joinRoom: joinRoom,
    session: session,
    API_BASE: API_BASE
  };
})(typeof window !== 'undefined' ? window : globalThis);
