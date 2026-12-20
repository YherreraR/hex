/* ============================================================
 * Hex web — interfaz: temas, tablero SVG, zoom/pan, sonido, toasts
 * Depende de engine.js (HexEngine).
 * ============================================================ */
(function (global) {
  'use strict';

  const THEMES = {
    CLASSIC: {
      label: 'Clásico',
      bg1: '#1E1B2E', bg2: '#12101F', panel: '#28243D', panel2: '#322d4d',
      line: '#504A72', empty: '#383353',
      p1: '#FF4B5C', p1l: '#FF8591', p2: '#00E5FF', p2l: '#80F4FF',
      win: '#FFD700', text: '#F1F1F5', muted: '#9d9cb8',
      accent: '#7c5cff', accent2: '#00E5FF'
    },
    NEON: {
      label: 'Neón Dark',
      bg1: '#0D0221', bg2: '#03010A', panel: '#190E38', panel2: '#241451',
      line: '#4A269C', empty: '#261456',
      p1: '#FF007F', p1l: '#FF66B2', p2: '#00F5D4', p2l: '#7BFFE9',
      win: '#00FF66', text: '#FFFFFF', muted: '#a08bd0',
      accent: '#b026ff', accent2: '#00F5D4'
    },
    WOOD: {
      label: 'Madera Rústica',
      bg1: '#2C1E16', bg2: '#1B120D', panel: '#3E2A1E', panel2: '#4c3425',
      line: '#73523C', empty: '#543B2B',
      p1: '#E65100', p1l: '#FF9800', p2: '#0277BD', p2l: '#29B6F6',
      win: '#FFEE58', text: '#F5EBE6', muted: '#c2a894',
      accent: '#d2691e', accent2: '#29B6F6'
    },
    FOREST: {
      label: 'Selva & Coral',
      bg1: '#0D2818', bg2: '#05120A', panel: '#163824', panel2: '#1e4830',
      line: '#356E4A', empty: '#224E33',
      p1: '#FF5252', p1l: '#FF8A80', p2: '#00E676', p2l: '#69F0AE',
      win: '#FFD54F', text: '#E8F5E9', muted: '#9ec4ab',
      accent: '#22a06b', accent2: '#00E676'
    }
  };

  function applyTheme(name) {
    const t = THEMES[name] || THEMES.CLASSIC;
    const root = document.documentElement.style;
    const map = {
      bg1: '--bg1', bg2: '--bg2', panel: '--panel', panel2: '--panel2',
      line: '--line', empty: '--empty', p1: '--p1', p1l: '--p1l',
      p2: '--p2', p2l: '--p2l', win: '--win', text: '--text',
      muted: '--muted', accent: '--accent', accent2: '--accent2'
    };
    for (const k in map) root.setProperty(map[k], t[k]);
    document.body.dataset.theme = THEMES[name] ? name : 'CLASSIC';
  }

  // ---------------- Sonido ----------------
  const Sound = {
    ctx: null,
    enabled: true,
    ensure: function () {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        try { this.ctx = new AC(); } catch (e) { return null; }
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    tone: function (freq, dur, type, gain, delay) {
      const ctx = this.ensure();
      if (!ctx) return;
      const t0 = ctx.currentTime + (delay || 0);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.08, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    },
    place: function (player) {
      const base = player === 1 ? 440 : 554;
      this.tone(base, 0.12, 'triangle', 0.07);
      this.tone(base * 1.5, 0.08, 'sine', 0.03, 0.03);
    },
    swap: function () { this.tone(392, 0.1, 'sine', 0.06); this.tone(523, 0.12, 'sine', 0.06, 0.08); },
    win: function () {
      [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.07, i * 0.09));
    },
    lose: function () { this.tone(330, 0.25, 'sine', 0.07); this.tone(247, 0.35, 'sine', 0.06, 0.14); },
    error: function () { this.tone(150, 0.14, 'square', 0.035); },
    click: function () { this.tone(660, 0.05, 'sine', 0.025); }
  };

  // ---------------- Utilidades ----------------
  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function formatTime(totalSeconds) {
    const s = Math.max(0, Math.floor(totalSeconds || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    if (m >= 60) {
      const h = Math.floor(m / 60);
      return h + ':' + String(m % 60).padStart(2, '0') + ':' + String(r).padStart(2, '0');
    }
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }
  function coordLabel(size, r, c) {
    return String.fromCharCode(65 + c) + (r + 1);
  }
  /** Texto de la dirección ganadora a partir de la ruta devuelta por checkWin. */
  function winText(size, path) {
    const dir = global.HexEngine ? global.HexEngine.winDirection(size, path) : null;
    return dir === 'LR' ? 'izquierda con derecha' : 'arriba con abajo';
  }
  let toastTimer = null;
  function toast(message, ms) {
    const node = el('toast');
    if (!node) return;
    node.textContent = message;
    node.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { node.classList.add('hidden'); }, ms || 2400);
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';
  let boardSeq = 0;

  /**
   * Tablero SVG interactivo.
   * opts: { onCell(r,c), coords:boolean, animate:boolean }
   */
  class BoardView {
    constructor(svg, opts) {
      this.svg = svg;
      this.opts = opts || {};
      this.size = 0;
      this.zoom = 1;
      this.pan = { x: 0, y: 0 };
      this.cells = [];
      this.geom = null;
      this.interactive = true;
      this.lastState = null;
      this.gradId = 'goalBand' + (++boardSeq);
      this._bindEvents();
    }

    _bindEvents() {
      const svg = this.svg;
      const pointers = new Map(); // pointerId -> { x, y } (ratón o dedos activos)
      let drag = null;    // arrastre con un puntero
      let pinch = null;   // zoom con dos dedos: { dist, zoom, panX, panY, anchor }
      let gestureUsed = false; // evita que una pinza/arrastre dispare un clic al levantar el dedo

      const activePoints = () => Array.from(pointers.values());

      svg.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (pointers.size === 1) {
          drag = { x: e.clientX, y: e.clientY, panX: this.pan.x, panY: this.pan.y, moved: false, id: e.pointerId };
          gestureUsed = false;
        } else if (pointers.size === 2) {
          // Segundo dedo: empezar zoom con pinza alrededor del punto medio inicial.
          drag = null;
          svg.classList.remove('dragging');
          this._hideGhost();
          const arr = activePoints();
          const a = arr[0], b = arr[1];
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          pinch = {
            dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
            zoom: this.zoom,
            panX: this.pan.x,
            panY: this.pan.y,
            anchor: this._toSvgPoint(mid.x, mid.y)
          };
          gestureUsed = true;
          for (const id of pointers.keys()) {
            try { svg.setPointerCapture(id); } catch (err) { /* */ }
          }
        } else {
          gestureUsed = true;
          try { svg.setPointerCapture(e.pointerId); } catch (err) { /* */ }
        }
      });

      svg.addEventListener('pointermove', (e) => {
        if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (pinch && pointers.size >= 2) {
          const arr = activePoints();
          const a = arr[0], b = arr[1];
          const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
          const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const z2 = this._clampZoom(pinch.zoom * (dist / pinch.dist));
          const cur = this._toSvgPoint(mid.x, mid.y);
          const k = z2 / pinch.zoom;
          this.zoom = z2;
          this.pan.x = cur.x - (pinch.anchor.x - pinch.panX) * k;
          this.pan.y = cur.y - (pinch.anchor.y - pinch.panY) * k;
          this._applyTransform();
          return;
        }

        if (drag && drag.id === e.pointerId) {
          const dx = e.clientX - drag.x;
          const dy = e.clientY - drag.y;
          if (!drag.moved && Math.hypot(dx, dy) > 5) {
            drag.moved = true;
            svg.classList.add('dragging');
            this._hideGhost();
            try { svg.setPointerCapture(e.pointerId); } catch (err) { /* */ }
          }
          if (drag.moved) {
            const k = this._scalePerPixel();
            this.pan.x = drag.panX + dx * k;
            this.pan.y = drag.panY + dy * k;
            this._applyTransform();
          }
        }
      });

      // La piedra fantasma sólo tiene sentido con ratón/lápiz (no con el dedo).
      svg.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'touch') this._updateGhost(e);
      });
      svg.addEventListener('pointerleave', () => { this._hideGhost(); });

      const endPointer = (e) => {
        const wasTracked = pointers.has(e.pointerId);
        pointers.delete(e.pointerId);

        if (pinch) {
          pinch = null;
          drag = null;
          svg.classList.remove('dragging');
          gestureUsed = true;
        } else if (drag && drag.id === e.pointerId) {
          const wasMoved = drag.moved;
          drag = null;
          svg.classList.remove('dragging');
          if (wasTracked && !wasMoved && !gestureUsed) this._handleClick(e);
        }

        // Si tras una pinza queda un dedo apoyado, permitimos arrastrar con él
        // (sin disparar clic al levantarlo, porque gestureUsed sigue activo).
        if (pointers.size === 1 && !pinch && !drag) {
          const rest = Array.from(pointers.entries())[0];
          drag = { x: rest[1].x, y: rest[1].y, panX: this.pan.x, panY: this.pan.y, moved: false, id: rest[0] };
        }
        if (pointers.size === 0) gestureUsed = false;
      };
      svg.addEventListener('pointerup', endPointer);
      svg.addEventListener('pointercancel', endPointer);

      // En móviles antiguos (iOS) la pinza puede intentar hacer zoom o desplazar
      // la página en lugar del tablero: bloqueamos el gesto nativo sobre el SVG.
      svg.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });

      svg.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
        const q = this._toSvgPoint(e.clientX, e.clientY);
        const z2 = this._clampZoom(this.zoom * factor);
        if (z2 === this.zoom) return;
        this.pan.x = q.x - (q.x - this.pan.x) * (z2 / this.zoom);
        this.pan.y = q.y - (q.y - this.pan.y) * (z2 / this.zoom);
        this.zoom = z2;
        this._applyTransform();
      }, { passive: false });
    }

    _hideGhost() {
      if (this.ghost) this.ghost.style.display = 'none';
    }

    _clampZoom(z) {
      return Math.min(4, Math.max(0.5, z));
    }

    _handleClick(e) {
      const target = e.target.closest ? e.target.closest('.hex') : null;
      if (!target) return;
      const i = Number(target.dataset.index);
      if (!Number.isFinite(i)) return;
      const r = Math.floor(i / this.size);
      const c = i % this.size;
      if (this.opts.onCell) this.opts.onCell(r, c);
    }

    _toSvgPoint(clientX, clientY) {
      const pt = this.svg.createSVGPoint();
      pt.x = clientX; pt.y = clientY;
      const ctm = this.svg.getScreenCTM();
      if (!ctm) return { x: 0, y: 0 };
      const p = pt.matrixTransform(ctm.inverse());
      return { x: p.x, y: p.y };
    }

    _scalePerPixel() {
      const rect = this.svg.getBoundingClientRect();
      const vb = this.svg.viewBox.baseVal;
      if (!rect.width || !vb.width) return 1;
      return vb.width / rect.width / this.zoom;
    }

    zoomBy(factor) {
      this.zoom = this._clampZoom(this.zoom * factor);
      this._applyTransform();
    }

    resetView() {
      this.zoom = 1;
      this.pan = { x: 0, y: 0 };
      this._applyTransform();
    }

    _applyTransform() {
      if (this.root) this.root.setAttribute('transform', 'translate(' + this.pan.x + ' ' + this.pan.y + ') scale(' + this.zoom + ')');
    }

    /** Construye la geometría y los nodos para un tamaño dado. */
    setSize(size) {
      if (this.size === size && this.root) return;
      this.size = size;
      this.cells = [];
      this.zoom = 1;
      this.pan = { x: 0, y: 0 };

      const R = 100;
      const W = Math.sqrt(3) * R;
      const sizeN = size;
      const minX = -W / 2;
      const maxX = 1.5 * (sizeN - 1) * W + W / 2;
      const minY = -R;
      const maxY = 1.5 * (sizeN - 1) * R + R;
      const padX = W * 0.55 + 34;
      const padY = R * 0.75 + 34;
      this.geom = { R: R, W: W, minX: minX, maxX: maxX, minY: minY, maxY: maxY };

      const vbX = minX - padX, vbY = minY - padY;
      const vbW = maxX - minX + padX * 2, vbH = maxY - minY + padY * 2;
      this.svg.setAttribute('viewBox', vbX + ' ' + vbY + ' ' + vbW + ' ' + vbH);
      this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');

      while (this.svg.firstChild) this.svg.removeChild(this.svg.firstChild);

      // defs con gradientes de piedra
      const defs = document.createElementNS(SVG_NS, 'defs');
      const grad1 = document.createElementNS(SVG_NS, 'radialGradient');
      grad1.setAttribute('id', 'stoneP1');
      grad1.setAttribute('cx', '34%'); grad1.setAttribute('cy', '28%'); grad1.setAttribute('r', '78%');
      const s1a = document.createElementNS(SVG_NS, 'stop');
      s1a.setAttribute('offset', '0%'); s1a.style.stopColor = 'var(--p1l)';
      const s1b = document.createElementNS(SVG_NS, 'stop');
      s1b.setAttribute('offset', '100%'); s1b.style.stopColor = 'var(--p1)';
      grad1.appendChild(s1a); grad1.appendChild(s1b);
      const grad2 = document.createElementNS(SVG_NS, 'radialGradient');
      grad2.setAttribute('id', 'stoneP2');
      grad2.setAttribute('cx', '34%'); grad2.setAttribute('cy', '28%'); grad2.setAttribute('r', '78%');
      const s2a = document.createElementNS(SVG_NS, 'stop');
      s2a.setAttribute('offset', '0%'); s2a.style.stopColor = 'var(--p2l)';
      const s2b = document.createElementNS(SVG_NS, 'stop');
      s2b.setAttribute('offset', '100%'); s2b.style.stopColor = 'var(--p2)';
      grad2.appendChild(s2a); grad2.appendChild(s2b);
      defs.appendChild(grad1); defs.appendChild(grad2);

      // Gradiente para las bandas de los lados: cualquier jugador puede ganar
      // por cualquiera de los dos pares de lados opuestos.
      const goalGrad = document.createElementNS(SVG_NS, 'linearGradient');
      goalGrad.setAttribute('id', this.gradId);
      goalGrad.setAttribute('gradientUnits', 'userSpaceOnUse');
      goalGrad.setAttribute('x1', String(minX)); goalGrad.setAttribute('y1', String(minY));
      goalGrad.setAttribute('x2', String(maxX)); goalGrad.setAttribute('y2', String(maxY));
      const gg0 = document.createElementNS(SVG_NS, 'stop');
      gg0.setAttribute('offset', '0%'); gg0.style.stopColor = 'var(--p1l)';
      const gg1 = document.createElementNS(SVG_NS, 'stop');
      gg1.setAttribute('offset', '50%'); gg1.style.stopColor = 'var(--win)';
      const gg2 = document.createElementNS(SVG_NS, 'stop');
      gg2.setAttribute('offset', '100%'); gg2.style.stopColor = 'var(--p2l)';
      goalGrad.appendChild(gg0); goalGrad.appendChild(gg1); goalGrad.appendChild(gg2);
      defs.appendChild(goalGrad);
      this.svg.appendChild(defs);

      this.root = document.createElementNS(SVG_NS, 'g');
      this.root.setAttribute('id', 'boardRoot');
      this.svg.appendChild(this.root);

      // bandas laterales (objetivos): las cuatro sirven para ambos jugadores
      const bands = document.createElementNS(SVG_NS, 'g');
      bands.setAttribute('class', 'bands');
      bands.setAttribute('stroke-width', '14');
      bands.setAttribute('stroke-linecap', 'round');
      bands.setAttribute('opacity', '0.85');
      bands.setAttribute('pointer-events', 'none');
      const gap = 26;
      const bandStroke = 'url(#' + this.gradId + ')';
      const addLine = (x1, y1, x2, y2, stroke) => {
        const ln = document.createElementNS(SVG_NS, 'line');
        ln.setAttribute('x1', x1); ln.setAttribute('y1', y1);
        ln.setAttribute('x2', x2); ln.setAttribute('y2', y2);
        ln.style.stroke = stroke;
        bands.appendChild(ln);
      };
      addLine(0, minY - gap, (sizeN - 1) * W, minY - gap, bandStroke);
      addLine((sizeN - 1) * W / 2, maxY + gap, (sizeN - 1) * W / 2 + (sizeN - 1) * W, maxY + gap, bandStroke);
      addLine(minX - gap, 0, minX - gap + (sizeN - 1) * W / 2, (sizeN - 1) * 1.5 * R, bandStroke);
      // borde derecho: las casillas (r, size-1) se desplazan a la derecha según baja la fila
      const bx0 = (sizeN - 1) * W + W / 2 + gap;
      const bx1 = 1.5 * (sizeN - 1) * W + W / 2 + gap;
      addLine(bx0, 0, bx1, (sizeN - 1) * 1.5 * R, bandStroke);
      this.root.appendChild(bands);

      const cellsLayer = document.createElementNS(SVG_NS, 'g');
      cellsLayer.setAttribute('class', 'cells');
      this.root.appendChild(cellsLayer);

      for (let r = 0; r < sizeN; r++) {
        for (let c = 0; c < sizeN; c++) {
          const cx = c * W + r * W / 2;
          const cy = r * 1.5 * R;
          const pts = [];
          for (let k = 0; k < 6; k++) {
            const ang = (-90 + 60 * k) * Math.PI / 180;
            pts.push((cx + R * Math.cos(ang)).toFixed(2) + ',' + (cy + R * Math.sin(ang)).toFixed(2));
          }

          const g = document.createElementNS(SVG_NS, 'g');
          g.setAttribute('class', 'hex');
          g.dataset.index = String(r * sizeN + c);

          const poly = document.createElementNS(SVG_NS, 'polygon');
          poly.setAttribute('class', 'cell-shape');
          poly.setAttribute('points', pts.join(' '));
          poly.setAttribute('stroke-width', '3');
          poly.setAttribute('stroke-linejoin', 'round');
          g.appendChild(poly);

          const label = document.createElementNS(SVG_NS, 'text');
          label.setAttribute('x', cx);
          label.setAttribute('y', cy + 5);
          label.setAttribute('text-anchor', 'middle');
          label.setAttribute('font-size', '26');
          label.setAttribute('font-weight', '600');
          label.style.fill = 'rgba(255,255,255,.28)';
          label.setAttribute('pointer-events', 'none');
          label.textContent = coordLabel(sizeN, r, c);
          g.appendChild(label);

          const stone = document.createElementNS(SVG_NS, 'circle');
          stone.setAttribute('cx', cx);
          stone.setAttribute('cy', cy);
          stone.setAttribute('r', R * 0.74);
          stone.setAttribute('stroke', 'rgba(0,0,0,.28)');
          stone.setAttribute('stroke-width', '3');
          stone.setAttribute('pointer-events', 'none');
          stone.style.display = 'none';
          g.appendChild(stone);

          const dot = document.createElementNS(SVG_NS, 'circle');
          dot.setAttribute('cx', cx);
          dot.setAttribute('cy', cy);
          dot.setAttribute('r', R * 0.15);
          dot.setAttribute('fill', 'rgba(255,255,255,.9)');
          dot.setAttribute('pointer-events', 'none');
          dot.style.display = 'none';
          g.appendChild(dot);

          cellsLayer.appendChild(g);
          this.cells.push({ g: g, poly: poly, stone: stone, dot: dot, label: label, cx: cx, cy: cy });
        }
      }

      // piedra fantasma al pasar el ratón
      this.ghost = document.createElementNS(SVG_NS, 'circle');
      this.ghost.setAttribute('r', R * 0.72);
      this.ghost.setAttribute('pointer-events', 'none');
      this.ghost.setAttribute('opacity', '0.32');
      this.ghost.style.display = 'none';
      this.root.appendChild(this.ghost);

      this._applyTransform();
    }

    _updateGhost(e) {
      if (!this.ghost) return;
      const state = this.lastState;
      if (!state || !this.interactive) { this._hideGhost(); return; }
      const target = e.target.closest ? e.target.closest('.hex') : null;
      if (!target) { this.ghost.style.display = 'none'; return; }
      const i = Number(target.dataset.index);
      if (state.board[i] !== 0) { this.ghost.style.display = 'none'; return; }
      const cell = this.cells[i];
      this.ghost.setAttribute('cx', cell.cx);
      this.ghost.setAttribute('cy', cell.cy);
      this.ghost.style.fill = 'var(--p' + state.hoverPlayer + ')';
      this.ghost.style.display = '';
    }

    /** Resalta temporalmente una casilla (pista de la IA). */
    flashHint(r, c) {
      const i = r * this.size + c;
      const cell = this.cells && this.cells[i];
      if (!cell || !this.root) return;
      if (this._hintEl) { this._hintEl.remove(); this._hintEl = null; }
      const ring = document.createElementNS(SVG_NS, 'circle');
      ring.setAttribute('cx', cell.cx);
      ring.setAttribute('cy', cell.cy);
      ring.setAttribute('r', this.geom.R * 0.86);
      ring.setAttribute('fill', 'none');
      ring.setAttribute('stroke-width', '8');
      ring.setAttribute('stroke-dasharray', '18 14');
      ring.setAttribute('pointer-events', 'none');
      ring.style.stroke = 'var(--win)';
      ring.style.filter = 'drop-shadow(0 0 10px var(--win))';
      ring.innerHTML = '<animateTransform attributeName="transform" type="rotate" from="0 ' + cell.cx + ' ' + cell.cy + '" to="360 ' + cell.cx + ' ' + cell.cy + '" dur="3s" repeatCount="indefinite"/>';
      this.root.appendChild(ring);
      this._hintEl = ring;
      clearTimeout(this._hintTimer);
      this._hintTimer = setTimeout(() => {
        if (this._hintEl === ring) { ring.remove(); this._hintEl = null; }
      }, 3600);
    }

    /**
     * state: { size, board, lastMove:{r,c}|null, winningPath:[{r,c}],
     *          hoverPlayer:1|2, coords:boolean, animate:boolean }
     */
    render(state) {
      this.setSize(state.size);
      this.lastState = state;
      const size = state.size;
      const theme = THEMES[document.body.dataset.theme] || THEMES.CLASSIC;
      const showCoords = state.coords !== false;

      for (let i = 0; i < this.cells.length; i++) {
        const cell = this.cells[i];
        const v = state.board[i];
        const r = Math.floor(i / size), c = i % size;
        const isWin = state.winningPath && state.winningPath.some(function (p) { return p.r === r && p.c === c; });
        const isLast = state.lastMove && state.lastMove.r === r && state.lastMove.c === c;

        cell.poly.style.fill = 'var(--empty)';
        cell.poly.style.stroke = isWin ? 'var(--win)' : 'var(--line)';
        cell.poly.setAttribute('stroke-width', isWin ? '7' : '3');
        cell.poly.style.filter = isWin ? 'drop-shadow(0 0 14px var(--win))' : '';

        if (v === 0) {
          cell.stone.style.display = 'none';
          cell.dot.style.display = 'none';
          cell.label.style.display = showCoords ? '' : 'none';
        } else {
          cell.stone.style.display = '';
          cell.stone.style.fill = v === 1 ? 'url(#stoneP1)' : 'url(#stoneP2)';
          cell.stone.style.stroke = isWin ? 'var(--win)' : 'rgba(0,0,0,.28)';
          cell.stone.setAttribute('stroke-width', isWin ? '7' : '3');
          cell.label.style.display = 'none';
          if (isLast) {
            cell.dot.style.display = '';
            cell.dot.style.fill = 'rgba(255,255,255,.95)';
          } else {
            cell.dot.style.display = 'none';
          }
          if (state.animate && !cell.stone.classList.contains('stone-pop')) {
            cell.stone.classList.add('stone-pop');
            setTimeout(function () { cell.stone.classList.remove('stone-pop'); }, 300);
          }
        }
        cell.stone.classList.toggle('win-pulse', !!isWin);
        cell.g.classList.toggle('disabled', !this.interactive);
      }
    }

    setInteractive(on) {
      this.interactive = !!on;
      if (this.ghost) this.ghost.style.display = 'none';
      for (const cell of this.cells) cell.g.classList.toggle('disabled', !on);
    }
  }

  global.HexUI = {
    THEMES: THEMES,
    applyTheme: applyTheme,
    Sound: Sound,
    BoardView: BoardView,
    el: el,
    esc: esc,
    formatTime: formatTime,
    coordLabel: coordLabel,
    winText: winText,
    toast: toast
  };
})(typeof window !== 'undefined' ? window : globalThis);
