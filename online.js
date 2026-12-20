/* ============================================================
 * Hex web — cliente online (salas + SSE).
 * Requiere app.js (HexApp) y ui.js (HexUI).
 * ============================================================ */
(function (global) {
  'use strict';

  const U = global.HexUI;
  const el = U.el;

  const STORE_KEY = 'hex.online.v1';
  const API_KEY = 'hex.apiBase';

  // Dominios que sólo sirven archivos estáticos (no ejecutan server.js).
  const STATIC_HOSTS = /(\.github\.io|\.pages\.dev|\.netlify\.app|\.vercel\.app|\.surge\.sh|\.web\.app)$/i;

  function normalizeBase(value) {
    if (!value) return '';
    const s = String(value).trim().replace(/\/+$/, '');
    if (!/^https?:\/\/[^\s]+$/i.test(s)) return '';
    return s;
  }
  function storedApiBase() {
    try { return normalizeBase(localStorage.getItem(API_KEY) || ''); } catch (e) { return ''; }
  }
  function saveApiBase(value) {
    const clean = normalizeBase(value);
    try {
      if (clean) localStorage.setItem(API_KEY, clean);
      else localStorage.removeItem(API_KEY);
    } catch (e) { /* */ }
    return clean;
  }
  /**
   * URL del servidor online:
   *  1. La guardada por el usuario (Ajustes) o config.js.
   *  2. En file:// o en un hosting estático, vacío si no hay nada configurado.
   *  3. En el resto, el mismo origen (el juego lo sirve server.js).
   */
  function apiBase() {
    const explicit = storedApiBase() || normalizeBase(global.HEX_CONFIG && global.HEX_CONFIG.apiBase);
    if (explicit) return explicit;
    if (location.protocol === 'file:') return 'http://localhost:8080';
    if (STATIC_HOSTS.test(location.hostname)) return '';
    return location.origin;
  }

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
    const base = apiBase();
    if (!base) {
      throw new Error('No hay servidor online configurado. Ve a Ajustes → Servidor online o despliega server.js (ver README).');
    }
    let res;
    try {
      res = await fetch(base + pathname, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      });
    } catch (e) {
      throw new Error('No se pudo conectar con el servidor (' + base + '). Comprueba que esté encendido.');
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
    const base = apiBase();
    if (!base) return location.href;
    if (base === location.origin) return base + '/?room=' + session.code;
    // Página estática (GitHub Pages) + servidor externo: el invitado necesita
    // saber también la URL del servidor, así que viaja en el parámetro `api`.
    const page = location.protocol === 'file:' ? base + '/' : location.origin + location.pathname;
    return page + '?room=' + session.code + '&api=' + encodeURIComponent(base);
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

  // ------------------------------------------------------------ QR
  /** Genera el SVG del código QR (librería qr.js, sin red). */
  function qrSvg(text) {
    if (!text || typeof global.qrcode !== 'function') return '';
    try {
      const qr = global.qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      return qr.createSvgTag({ cellSize: 4, margin: 1, scalable: true });
    } catch (e) { return ''; }
  }
  function renderQr(node, text) {
    if (!node) return;
    if (node.dataset.qr === text && node.innerHTML) return;
    node.innerHTML = qrSvg(text);
    node.dataset.qr = text;
  }
  function openQrModal() {
    if (!session.code) return;
    el('qrModalImg').innerHTML = qrSvg(inviteLink());
    el('qrModalCode').textContent = session.code;
    el('qrModal').classList.remove('hidden');
  }
  function closeQrModal() {
    const m = el('qrModal');
    if (m) m.classList.add('hidden');
  }

  // ------------------------------------------------------------ sesión
  function attach(data) {
    session.code = data.code;
    session.token = data.token;
    session.slot = data.slot;
    session.state = data.state;
    session.shownRound = data.state.round || 1;
    session.resultShown = false;
    session.wasWaiting = data.state.status === 'waiting';
    app().state.online = session;
    saveCreds();
    onlineError('');
    app().showScreen('game');
    connect();
    render();
  }

  function detach() {
    closeQrModal();
    const wq = el('waitQr');
    if (wq) { wq.innerHTML = ''; delete wq.dataset.qr; }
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
    session.wasWaiting = false;
  }

  function connect() {
    if (!session.code || !session.token) return;
    const base = apiBase();
    if (!base) { setConn('bad', 'Sin servidor'); return; }
    if (session.es) { try { session.es.close(); } catch (e) { /* */ } }
    const url = base + '/api/events?code=' + encodeURIComponent(session.code) + '&token=' + encodeURIComponent(session.token);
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
        el('turnSub').textContent = 'Conectó ' + U.winText(st.size, st.winningPath);
      }
    } else if (myTurn) {
      el('turnLabel').textContent = 'Tu turno';
      el('turnSub').textContent = (session.slot === 1 ? 'Rojo' : 'Azul') + ' · conecta arriba–abajo o izq.–der.';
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
      el('waitText').textContent = 'Que escanee el código QR o comparte el enlace con la otra persona.';
      renderQr(el('waitQr'), inviteLink());
    }
    // Al empezar la partida (el rival acaba de entrar) cerramos el QR si estaba abierto.
    if (!waiting && session.wasWaiting) closeQrModal();
    session.wasWaiting = waiting;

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
      subtitle = 'Has conectado ' + U.winText(st.size, st.winningPath) + ' antes que tu rival.';
      emoji = '🏆';
    } else {
      title = 'Gana ' + playerName(st.winner);
      subtitle = 'Tu rival conectó ' + U.winText(st.size, st.winningPath) + '. ¡Pide la revancha!';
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
    const base = apiBase();
    if (!base) return;
    try {
      const res = await fetch(base + '/api/state?code=' + encodeURIComponent(session.code) + '&token=' + encodeURIComponent(session.token));
      const data = await res.json();
      if (res.ok && data.state) applyState(data.state);
    } catch (e) { /* sin conexión */ }
  }

  async function createRoom() {
    if (!apiBase()) { promptServerConfig(); return; }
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
    if (!apiBase()) { promptServerConfig(); return; }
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

  // ------------------------------------------------------------ disponibilidad
  function updateOnlineAvailability() {
    const base = apiBase();
    const createBtn = el('btnCreateRoom');
    const joinBtn = el('btnJoinRoom');
    if (createBtn) createBtn.disabled = !base;
    if (joinBtn) joinBtn.disabled = !base;

    const notice = el('onlineNotice');
    if (notice) {
      notice.classList.toggle('hidden', !!base);
      if (!base) {
        notice.innerHTML = 'Este sitio es estático (GitHub Pages) y no puede ejecutar el servidor de salas. ' +
          'Despliega <code>server.js</code> en Render o Railway y pega su URL en ' +
          '<strong>Ajustes → Servidor online</strong>. Los modos <strong>2 jugadores</strong> y ' +
          '<strong>vs IA</strong> funcionan sin servidor.';
      }
    }

    const status = el('apiBaseStatus');
    if (status) status.textContent = base ? 'Servidor online: ' + base : 'Sin servidor online configurado.';

    const field = el('optApiBase');
    if (field && document.activeElement !== field) {
      field.value = base && base !== location.origin ? base : '';
    }
  }

  function promptServerConfig() {
    U.toast('Configura la URL del servidor online en Ajustes', 3600);
    app().showScreen('settings');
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
    el('btnShowQr').addEventListener('click', openQrModal);
    el('btnQrClose').addEventListener('click', closeQrModal);
    el('btnQrCopy').addEventListener('click', function () { copyText(inviteLink(), 'Enlace copiado'); });
    el('qrModal').addEventListener('click', function (e) {
      if (e.target === el('qrModal')) closeQrModal();
    });
    el('btnSwap').addEventListener('click', function () {
      if (session.state) swap();
    });

    const saveServer = function () {
      const raw = (el('optApiBase').value || '').trim();
      if (raw && !/^https?:\/\//i.test(raw)) {
        U.toast('La URL debe empezar por http:// o https://');
        return;
      }
      saveApiBase(raw);
      updateOnlineAvailability();
      U.toast(raw ? 'Servidor online guardado' : 'Usando el mismo servidor del juego');
    };
    el('btnSaveApi').addEventListener('click', saveServer);
    el('optApiBase').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') saveServer();
    });

    const params = new URLSearchParams(location.search);
    const apiParam = params.get('api');
    if (apiParam && saveApiBase(apiParam)) U.toast('Servidor online configurado por el enlace');

    updateOnlineAvailability();
    updateResumeBox();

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
    apiBase: apiBase,
    inviteLink: inviteLink,
    updateOnlineAvailability: updateOnlineAvailability
  };
})(typeof window !== 'undefined' ? window : globalThis);
