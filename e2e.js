/*
 * Prueba end-to-end en Chrome headless (CDP, sin dependencias).
 * Verifica: inicio, partida local, vs IA y flujo online completo entre dos pestañas.
 *   node web/e2e.js
 */
'use strict';

const path = require('path');
const os = require('os');
const fs = require('fs');
const { spawn } = require('child_process');
const { server } = require(path.join(__dirname, 'server.js'));

const PORT = 19000 + Math.floor(Math.random() * 500);
const CDP_PORT = 9400 + Math.floor(Math.random() * 300);
const BASE = 'http://127.0.0.1:' + PORT;
const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);
const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromePath) { console.error('No se encontró Chrome/Edge'); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Page {
  constructor(ws) {
    this.ws = ws; this.id = 0; this.pending = new Map(); this.errors = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params.exceptionDetails;
        this.errors.push((d.exception && d.exception.description) || d.text);
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        this.errors.push(msg.params.args.map((a) => a.value || a.description || '').join(' '));
      }
    });
  }
  send(method, params) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error('Excepción en página: ' + ((res.exceptionDetails.exception && res.exceptionDetails.exception.description) || res.exceptionDetails.text));
    }
    return res.result.value;
  }
  async waitFor(expression, timeoutMs, label) {
    const t0 = Date.now();
    for (;;) {
      try { if (await this.eval(expression)) return; } catch (e) { /* la página aún carga */ }
      if (Date.now() - t0 > (timeoutMs || 8000)) throw new Error('Timeout esperando: ' + (label || expression));
      await sleep(120);
    }
  }
  click(selector) {
    return this.eval('(function(){var el=document.querySelector(' + JSON.stringify(selector) + ');if(!el)throw new Error("No existe '+selector.replace(/"/g, '\\"')+'");el.click();return true;})()');
  }
  async cellClick(r, c, size) {
    // Simula un clic real con eventos pointer sobre el polígono de una casilla.
    const idx = r * size + c;
    return this.eval('(function(){' +
      'var g=document.querySelector(\'#boardSvg .hex[data-index="' + idx + '"]\');' +
      'if(!g)throw new Error("No existe la casilla ' + idx + '");' +
      'var t=g.querySelector("polygon");' +
      'var o={bubbles:true,cancelable:true,composed:true,pointerId:1,pointerType:"mouse",button:0,clientX:10,clientY:10};' +
      't.dispatchEvent(new PointerEvent("pointerdown",o));' +
      't.dispatchEvent(new PointerEvent("pointerup",o));' +
      'return true;})()');
  }
  async navigate(url) {
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Page.navigate', { url });
    await this.waitFor('document.readyState === "complete" && !!window.HexApp && !!window.HexOnline', 10000, 'carga de ' + url);
    await sleep(150);
  }
}

let passed = 0;
function ok(name, cond, detail) {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { console.error('  ✗ ' + name + (detail ? ' -> ' + detail : '')); process.exitCode = 1; }
}

async function newPage(url) {
  const res = await fetch('http://127.0.0.1:' + CDP_PORT + '/json/new?about:blank', { method: 'PUT' });
  const info = await res.json();
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.addEventListener('open', resolve); ws.addEventListener('error', reject); });
  const page = new Page(ws);
  await page.send('Runtime.enable');
  await page.send('Page.enable');
  // Las pruebas usan el servidor local (no el de config.js, que apunta al servidor publicado).
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: 'try{if(location.hostname==="127.0.0.1")localStorage.setItem("hex.apiBase",location.origin);}catch(e){}'
  });
  await page.send('Page.navigate', { url });
  await page.waitFor('document.readyState === "complete" && !!window.HexApp && !!window.HexOnline', 10000, 'carga inicial');
  await sleep(200);
  await page.eval('window.confirm = function(){ return true; }; window.__toasts = []; true');
  return page;
}

async function run() {
  const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hex-cdp-'));
  const chrome = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--mute-audio',
    '--remote-debugging-port=' + CDP_PORT, '--user-data-dir=' + userDir,
    '--window-size=1280,900', 'about:blank'
  ], { stdio: 'ignore' });

  let A, B;
  try {
    // esperar CDP
    for (let i = 0; i < 60; i++) {
      try { const r = await fetch('http://127.0.0.1:' + CDP_PORT + '/json/version'); if (r.ok) break; } catch (e) { /* */ }
      await sleep(200);
    }
    A = await newPage(BASE + '/');
    B = await newPage(BASE + '/');

    // ---------------- LOCAL 2 JUGADORES ----------------
    console.log('Navegador — partida local:');
    const homeState = await A.eval('document.getElementById("screen-home").classList.contains("active") && document.getElementById("resumeBox").classList.contains("hidden")');
    ok('carga la pantalla de inicio sin errores', homeState === true);

    await A.click('#modeGrid .mode-card[data-mode="LOCAL"]');
    await A.click('#sizeSeg button[data-size="7"]');
    await A.click('#btnStart');
    await A.waitFor('document.getElementById("screen-game").classList.contains("active")', 4000, 'pantalla de juego');
    const cells = await A.eval('document.querySelectorAll("#boardSvg .hex").length');
    ok('tablero 7×7 con 49 casillas SVG', cells === 49, 'cells=' + cells);

    // Gesto táctil de pinza (dos dedos) para acercar/alejar y mover el tablero.
    const pinch = await A.eval('(function(){' +
      'var svg=document.getElementById("boardSvg");var r=svg.getBoundingClientRect();' +
      'var cx=r.left+r.width/2, cy=r.top+r.height/2;' +
      'function ev(type,id,x,y){svg.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:id,pointerType:"touch",clientX:x,clientY:y,button:0}));}' +
      'var before=HexApp.state.board.zoom;' +
      'ev("pointerdown",11,cx-50,cy); ev("pointerdown",12,cx+50,cy);' +
      'ev("pointermove",11,cx-100,cy); ev("pointermove",12,cx+100,cy);' +
      'var during=HexApp.state.board.zoom;' +
      'var panBefore={x:HexApp.state.board.pan.x,y:HexApp.state.board.pan.y};' +
      'ev("pointermove",11,cx-70,cy); ev("pointermove",12,cx+130,cy);' +
      'var panned=HexApp.state.board.pan.x!==panBefore.x && HexApp.state.board.zoom===during;' +
      'ev("pointermove",11,cx-10,cy); ev("pointermove",12,cx+90,cy);' +
      'var zoomOut=HexApp.state.board.zoom;' +
      'ev("pointerup",11,cx-10,cy); ev("pointerup",12,cx+90,cy);' +
      'return {before:before,during:during,panned:panned,zoomOut:zoomOut,moves:HexApp.state.game.moves.length};' +
      '})()');
    ok('pinch con dos dedos acerca el tablero al doble', pinch.before === 1 && Math.abs(pinch.during - 2) < 0.01 && pinch.moves === 0, JSON.stringify(pinch));
    ok('pinch permite desplazar y alejar sin colocar piedra', pinch.panned && Math.abs(pinch.zoomOut - 1) < 0.01 && pinch.moves === 0, JSON.stringify(pinch));
    await A.click('#zoomReset');
    ok('restablecer vista vuelve a zoom 1 y centrado', await A.eval('HexApp.state.board.zoom === 1 && HexApp.state.board.pan.x === 0 && HexApp.state.board.pan.y === 0'));

    await A.cellClick(0, 0, 7);
    await A.waitFor('HexApp.state.game && HexApp.state.game.moves.length === 1', 3000, 'jugada local');
    ok('clic real coloca piedra y cuenta la jugada', await A.eval('document.getElementById("moveCount").textContent === "1" && HexApp.state.game.board[0] === 1'));

    await A.cellClick(6, 0, 7);
    await A.waitFor('HexApp.state.game.moves.length === 2', 3000, 'segunda jugada');
    const cur = await A.eval('HexApp.state.game.current === 1 && HexApp.state.game.board[42] === 2');
    ok('turnos alternos en local', cur);

    // Deshacer
    await A.click('#btnUndo');
    await A.waitFor('HexApp.state.game.moves.length === 1', 2000, 'deshacer');
    ok('deshacer funciona', await A.eval('HexApp.state.game.board[42] === 0 && HexApp.state.game.current === 2 && !document.getElementById("btnRedo").disabled'));

    // Regla del pastel local: con 1 jugada, P2 puede cambiar
    const pieVisible = await A.eval('!document.getElementById("pieBox").classList.contains("hidden")');
    ok('se ofrece la regla del pastel tras la primera jugada', pieVisible);
    await A.click('#btnSwap');
    await A.waitFor('HexApp.state.game && HexApp.state.game.pieRuleUsed === true', 2000, 'swap pastel');
    ok('intercambio pastel: piedra pasa a P2 y P1 mueve', await A.eval('HexApp.state.game.board[0] === 2 && HexApp.state.game.current === 1 && HexApp.state.game.moves[0].isSwap === true'));

    // Regla base: P1 también gana conectando izquierda↔derecha (fila 3 completa).
    // P2 juega en la fila 1 (columnas 0..5): toca arriba e izquierda, lados contiguos, y no gana.
    await A.click('#btnNew');
    await A.waitFor('HexApp.state.game && HexApp.state.game.moves.length === 0 && HexApp.state.game.size === 7', 3000, 'nueva partida local');
    for (let k = 0; k <= 6; k++) {
      await A.cellClick(3, k, 7);
      if (k < 6) await A.cellClick(1, k, 7);
    }
    await A.waitFor('HexApp.state.game.winner === 1', 3000, 'victoria horizontal de P1');
    ok('P1 gana conectando izquierda con derecha (fila 3)', await A.eval('HexApp.state.game.winningPath.length === 7 && HexApp.state.game.current === 1'));
    ok('el texto de victoria indica la dirección real', await A.eval('document.getElementById("turnSub").textContent === "Conectó izquierda con derecha" && document.getElementById("resSubtitle").textContent.indexOf("izquierda con derecha") !== -1'));

    // ---------------- VS IA ----------------
    console.log('Navegador — vs IA:');
    await A.click('#btnNew');
    await A.click('#btnModalHome');
    await A.click('#modeGrid .mode-card[data-mode="AI"]');
    await A.click('#sizeSeg button[data-size="7"]');
    await A.click('#btnStart');
    await A.waitFor('HexApp.state.game && HexApp.state.game.mode === "AI" && document.querySelectorAll("#boardSvg .hex").length === 49', 4000, 'partida IA');
    await A.cellClick(3, 3, 7);
    // La IA puede responder colocando piedra o usar la regla del pastel (y entonces vuelve a mover el humano).
    await A.waitFor('(HexApp.state.game.moves.length === 2 || HexApp.state.game.pieRuleUsed) && HexApp.state.game.current === 1 && !HexApp.state.game.thinking', 6000, 'respuesta IA');
    if (await A.eval('HexApp.state.game.pieRuleUsed')) {
      await A.cellClick(2, 2, 7);
      await A.waitFor('HexApp.state.game.moves.length >= 3 && HexApp.state.game.current === 1 && !HexApp.state.game.thinking', 6000, 'respuesta IA tras pastel');
    }
    ok('la IA responde a la jugada humana', await A.eval('HexApp.state.game.moves.length >= 2 && HexApp.state.game.current === 1'));

    // ---------------- TUTORIAL Y AJUSTES ----------------
    console.log('Navegador — tutorial y ajustes:');
    await A.click('.nav-btn[data-screen="tutorial"]');
    await A.waitFor('document.querySelectorAll("#tutSvg .hex").length === 25', 3000, 'tutorial 5x5');
    await A.eval('(function(){var g=document.querySelector(\'#tutSvg .hex[data-index="12"]\');var t=g.querySelector("polygon");var o={bubbles:true,cancelable:true,pointerId:2,pointerType:"mouse",button:0};t.dispatchEvent(new PointerEvent("pointerdown",o));t.dispatchEvent(new PointerEvent("pointerup",o));return true;})()');
    await A.waitFor('HexApp.state.tut && HexApp.state.tut.board[12] === 1', 2500, 'jugada en tutorial');
    ok('el tutorial 5×5 permite colocar piedras', await A.eval('HexApp.state.tut.moves.length === 1 && HexApp.state.tut.current === 2'));
    await A.click('#tutReset');
    ok('el tutorial se reinicia', await A.eval('HexApp.state.tut.board[12] === 0 && HexApp.state.tut.current === 1'));

    await A.click('.nav-btn[data-screen="settings"]');
    await A.click('#themeGrid .theme-swatch[data-theme="NEON"]');
    ok('cambiar de tema actualiza la interfaz', await A.eval('document.body.dataset.theme === "NEON" && getComputedStyle(document.documentElement).getPropertyValue("--p1").trim().toUpperCase() === "#FF007F"'));
    await A.click('#themeGrid .theme-swatch[data-theme="CLASSIC"]');
    ok('se puede volver al tema clásico', await A.eval('document.body.dataset.theme === "CLASSIC"'));

    // ---------------- ONLINE ----------------
    console.log('Navegador — online (dos pestañas):');
    await A.eval('localStorage.removeItem("hex.prefs.v1"); localStorage.removeItem("hex.online.v1"); true');
    await A.navigate(BASE + '/');
    await A.eval('window.confirm = function(){ return true; }; true');
    await B.eval('localStorage.removeItem("hex.online.v1"); true');

    await A.click('#modeGrid .mode-card[data-mode="ONLINE"]');
    await A.click('#sizeSeg button[data-size="7"]');
    await A.eval('document.getElementById("onlineName").value = "Ana"; true');
    await A.click('#btnCreateRoom');
    await A.waitFor('HexOnline.session.code && HexOnline.session.state && HexOnline.session.state.status === "waiting"', 5000, 'sala creada');
    const code = await A.eval('HexOnline.session.code');
    ok('Ana crea la sala y ve el código', /^[A-Z0-9]{6}$/.test(code));
    ok('overlay de espera visible para el anfitrión', await A.eval('!document.getElementById("waitOverlay").classList.contains("hidden")'));
    ok('la sala de espera muestra el QR de invitación', await A.eval('!!document.querySelector("#waitQr svg") && document.querySelector("#waitQr").dataset.qr === HexOnline.inviteLink() && HexOnline.inviteLink().indexOf("?room=" + HexOnline.session.code) !== -1'));
    await A.click('#btnShowQr');
    ok('el botón QR abre el modal con el QR y el código', await A.eval('!document.getElementById("qrModal").classList.contains("hidden") && !!document.querySelector("#qrModalImg svg") && document.getElementById("qrModalCode").textContent === HexOnline.session.code'));
    await A.click('#btnQrClose');
    ok('el modal QR se cierra', await A.eval('document.getElementById("qrModal").classList.contains("hidden")'));

    // Beto entra mediante el enlace de invitación (limpiamos el localStorage
    // compartido por las pestañas para simular otro dispositivo).
    await B.navigate(BASE + '/');
    await B.eval('localStorage.clear(); true');
    await B.navigate(BASE + '/?room=' + code);
    await B.eval('window.confirm = function(){ return true; }; document.getElementById("onlineName").value = "Beto"; true');
    await sleep(400);
    const prefilled = await B.eval('document.getElementById("joinCode").value');
    ok('el enlace ?room= rellena el código', prefilled === code, 'valor=' + prefilled);
    await B.click('#btnJoinRoom');
    await B.waitFor('HexOnline.session.state && HexOnline.session.state.status === "playing"', 5000, 'Beto dentro');
    await A.waitFor('HexOnline.session.state && HexOnline.session.state.status === "playing"', 8000, 'Ana ve a Beto');
    ok('ambos jugadores entran en la partida', true);

    await A.waitFor('HexOnline.session.state.players["1"].connected && HexOnline.session.state.players["2"].connected', 6000, 'SSE conectado en ambos');
    ok('SSE conecta a ambos jugadores', await A.eval('document.getElementById("connState").textContent === "Conectado"'));

    // Turno de Ana (P1)
    await A.waitFor('HexOnline.session.state.current === 1 && document.getElementById("waitOverlay").classList.contains("hidden")', 4000, 'overlay oculto');
    await A.cellClick(3, 3, 7);
    await B.waitFor('HexOnline.session.state.board[3*7+3] === 1 && HexOnline.session.state.current === 2', 5000, 'Beto recibe jugada');
    ok('la jugada de Ana llega a Beto en tiempo real', await B.eval('document.getElementById("moveCount").textContent === "1"'));

    // Beto no puede mover fuera de... (es su turno). Primero comprobamos que Ana no puede mover dos veces
    await A.cellClick(2, 2, 7);
    await sleep(400);
    ok('Ana no puede mover fuera de turno', await A.eval('HexOnline.session.state.board[2*7+2] === 0'));

    // Beto usa la regla del pastel
    await B.waitFor('!document.getElementById("pieBox").classList.contains("hidden")', 4000, 'pastel visible en Beto');
    ok('Beto ve la opción de regla del pastel', true);
    await B.click('#btnSwap');
    await A.waitFor('HexOnline.session.state.pieRuleUsed === true && HexOnline.session.state.board[3*7+3] === 2', 5000, 'swap online en Ana');
    ok('el intercambio del pastel se sincroniza', await B.eval('HexOnline.session.state.current === 1'));

    // Ana gana en la columna 0 (filas 0..6); Beto juega fila 6 columnas 1..6
    try {
    for (let k = 0; k <= 6; k++) {
      await A.waitFor('HexOnline.session.state.status === "playing" && HexOnline.session.state.current === 1', 5000, 'turno de Ana k=' + k);
      await A.cellClick(k, 0, 7);
      if (k < 6) {
        // tras el pastel hay 1 jugada; cada ronda añade la de Ana y la de Beto
        await B.waitFor('HexOnline.session.state.status === "playing" && HexOnline.session.state.current === 2 && HexOnline.session.state.moves.length === ' + (2 * k + 2), 5000, 'turno de Beto k=' + k);
        await sleep(120);
        await B.cellClick(6, k + 1, 7);
      }
    }
    } catch (e) {
      console.error('DEBUG A:', await A.eval('JSON.stringify({status:HexOnline.session.state.status,current:HexOnline.session.state.current,moves:HexOnline.session.state.moves.length,connected:HexOnline.session.connected})'));
      console.error('DEBUG B:', await B.eval('JSON.stringify({status:HexOnline.session.state.status,current:HexOnline.session.state.current,moves:HexOnline.session.state.moves.length,connected:HexOnline.session.connected})'));
      throw e;
    }
    await A.waitFor('HexOnline.session.state.status === "finished"', 5000, 'fin en Ana');
    await B.waitFor('HexOnline.session.state.status === "finished"', 5000, 'fin en Beto');
    ok('victoria de Ana sincronizada en ambas pestañas', await A.eval('HexOnline.session.state.winner === 1 && HexOnline.session.state.winningPath.length === 7'));
    ok('modal de victoria para Ana', await A.eval('!document.getElementById("resultModal").classList.contains("hidden") && document.getElementById("resTitle").textContent.indexOf("Has ganado") !== -1'));
    const bTitle = await B.eval('document.getElementById("resTitle").textContent + " | modal=" + document.getElementById("resultModal").className + " | shown=" + HexOnline.session.resultShown');
    ok('modal de derrota para Beto', await B.eval('!document.getElementById("resultModal").classList.contains("hidden") && document.getElementById("resTitle").textContent.indexOf("Gana Ana") !== -1'), bTitle);
    ok('la ruta ganadora se resalta en el tablero', await A.eval('document.querySelectorAll("#boardSvg .win-pulse").length === 7'));

    // Revancha
    await A.click('#btnRematch');
    await B.waitFor('HexOnline.session.state.rematchVotes["1"] === true', 4000, 'voto de Ana');
    ok('Ana ve que espera a Beto', await A.eval('document.getElementById("btnRematch").disabled === true'));
    await B.click('#btnRematch');
    await A.waitFor('HexOnline.session.state.status === "playing" && HexOnline.session.state.round === 2', 5000, 'revancha en Ana');
    await B.waitFor('HexOnline.session.state.status === "playing" && HexOnline.session.state.round === 2', 5000, 'revancha en Beto');
    ok('revancha reinicia el tablero y empieza Beto (alterna)', await A.eval('HexOnline.session.state.board.every(function(v){return v===0;}) && HexOnline.session.state.current === 2 && document.getElementById("resultModal").classList.contains("hidden")'));
    ok('modal se cierra al empezar la revancha', await B.eval('document.getElementById("resultModal").classList.contains("hidden")'));

    // Ahora mueve Beto (P2 empieza)
    await B.waitFor('HexOnline.session.state.current === 2', 4000);
    await B.cellClick(5, 5, 7);
    await A.waitFor('HexOnline.session.state.board[5*7+5] === 2', 5000, 'jugada de Beto en revancha');
    ok('Beto mueve primero en la revancha y Ana lo ve', await A.eval('HexOnline.session.state.current === 1'));

    // Rendirse
    await A.click('#btnResign');
    await B.waitFor('HexOnline.session.state.status === "finished" && HexOnline.session.state.resignedBy === 1', 5000, 'rendición');
    ok('rendirse da la victoria al rival', await B.eval('HexOnline.session.state.winner === 2'));

    // Abandonar
    await B.click('#btnLeave');
    await B.waitFor('document.getElementById("screen-home").classList.contains("active")', 4000, 'Beto vuelve al inicio');
    await A.waitFor('HexOnline.session.state.players["2"].connected === false', 5000, 'Ana ve salir a Beto');
    ok('cuando Beto sale de la sala, Ana ve que ya no está', await A.eval('document.getElementById("p2Offline").classList.contains("hidden") === false'));
    await A.click('#btnLeave');
    await A.waitFor('document.getElementById("screen-home").classList.contains("active")', 4000, 'Ana vuelve al inicio');
    ok('al salir Ana se cierra la sala y vuelve al inicio', true);

    // Recarga en la sala de espera / reconexión: Ana crea otra sala, recarga, y retoma
    await A.click('#modeGrid .mode-card[data-mode="ONLINE"]');
    await A.eval('document.getElementById("onlineName").value = "Ana"; true');
    await A.click('#btnCreateRoom');
    await A.waitFor('HexOnline.session.code && HexOnline.session.state.status === "waiting"', 5000, 'segunda sala');
    ok('aparece la opción de retomar sesión guardada', await A.eval('!document.getElementById("resumeBox").classList.contains("hidden")'));
    const code2 = await A.eval('HexOnline.session.code');
    await A.navigate(BASE + '/?room=' + code2);
    await A.waitFor('HexOnline.session.code === "' + code2 + '" && HexOnline.session.state && HexOnline.session.state.status === "waiting"', 6000, 'reconexión automática');
    ok('al recargar con ?room= se retoma la sesión automáticamente', true);

    // Comprobación de errores JS
    const errs = [].concat(A.errors, B.errors);
    ok('sin errores de JavaScript en consola', errs.length === 0, errs.join(' | '));

    console.log('\n' + passed + ' comprobaciones de navegador superadas' + (process.exitCode ? ' (con fallos)' : ''));
  } finally {
    try { chrome.kill(); } catch (e) { /* */ }
    setTimeout(() => { try { fs.rmSync(userDir, { recursive: true, force: true }); } catch (e) { /* */ } server.close(); process.exit(process.exitCode || 0); }, 400);
  }
}

server.listen(PORT, '127.0.0.1', () => {
  run().catch((err) => {
    console.error('Fallo E2E:', err);
    process.exitCode = 1;
    try { server.close(); } catch (e) { /* */ }
    setTimeout(() => process.exit(1), 300);
  });
});
