# Hex — versión web con modo online para dos jugadores

Versión web jugable del proyecto Hex (Android/Kotlin) con tres modos:

- **2 jugadores** en el mismo dispositivo (pass & play).
- **Contra la IA** (Fácil / Medio / Avanzado).
- **Online**: dos personas en distintos dispositivos, cada una con su navegador, sincronizadas en tiempo real mediante un servidor Node sin dependencias.

## Arrancar

Requisitos: [Node.js](https://nodejs.org) 18 o superior. No hay que instalar nada (`npm install` no es necesario).

```bash
node web/server.js
```

Verás algo como:

```
  HEX online — servidor listo
  ---------------------------------------------
  Local:   http://localhost:8080
  Red:     http://192.168.1.50:8080   (compártelo con el otro jugador)
```

- **Mismo equipo / prueba rápida:** abre `http://localhost:8080`.
- **Dos personas en la misma red (Wi-Fi/LAN):** cada una abre la URL `http://<IP-del-servidor>:8080` que imprime el servidor. Si no conecta, permite el puerto 8080 en el firewall del sistema anfitrión.
- **Internet:** despliega el servidor en cualquier hosting que ejecute Node (Railway, Render, Fly.io, un VPS…) o expón el puerto con un túnel (por ejemplo `cloudflared tunnel --url http://localhost:8080` o `ngrok http 8080`). El servidor usa `process.env.PORT` si está definido.

También puedes abrir `web/index.html` directamente con doble clic: funcionan los modos local y vs IA; para el modo online hace falta el servidor arrancado en `http://localhost:8080` (el cliente lo usa automáticamente).

## Cómo jugar online

1. En la pantalla de inicio elige **Online**, escribe tu nombre, elige tamaño de tablero y pulsa **Crear sala**.
2. Se te muestra un **código de 6 caracteres** y un enlace `http://…/?room=CODIGO`. Pulsa **Copiar enlace** y mándaselo a la otra persona (WhatsApp, Telegram, etc.). Mientras tanto verás «Esperando rival…».
3. La otra persona abre el enlace, escribe su nombre y pulsa **Unirse**.
4. La partida empieza automáticamente. Cada jugada se envía al servidor, que la valida y la difunde a ambos jugadores al instante (Server-Sent Events).
5. Reglas y opciones:
   - **Regla del pastel (pie rule):** tras la primera jugada de Rojo, Azul puede pulsar **Intercambiar (pastel)**: la piedra inicial pasa a ser suya y Rojo mueve de nuevo. Se decide en la pantalla, con el tablero a la vista.
   - **Rendirse:** da la victoria al rival.
   - **Revancha:** al terminar, ambos deben pedirla; el tablero se reinicia y el turno inicial se alterna (quien empezó como Rojo pasa a Azul).
   - **Salir de la sala:** libera tu asiento. Si sale el anfitrión, la sala se cierra.
6. **Reconexión:** la sesión (sala + token) se guarda en el navegador. Si recargas o cierras y vuelves a abrir el enlace de la sala, recuperas tu asiento. En Inicio aparece la opción **Retomar** mientras la sala siga viva.

### Comportamiento de red

- El servidor es la autoridad: valida turno, propiedad de la casilla, regla del pastel, rendición, revancha y fin de partida. Un cliente no puede hacer trampas modificando su estado local.
- Cada jugador recibe un **token secreto**; sin él la API responde `403`.
- Si un jugador se desconecta, la partida queda en pausa (no se puede mover) hasta que vuelva. El rival ve el aviso «Tu rival se ha desconectado».
- Las salas vacías se eliminan a las 2 horas; los lobbies sin invitado, a los 30 minutos.

## Modos y funciones

- **Tableros:** 7×7, 9×9, 11×11 (estándar) y 13×13.
- **IA:** Fácil, Medio (distancia de camino mínimo) y Avanzado (búsqueda de 2 jugadas + defensa de puentes). La IA también usa la regla del pastel si la apertura es central.
- **Local:** deshacer, rehacer, pista, regla del pastel y cronómetro.
- **Temas:** Clásico, Neón Dark, Madera Rústica y Selva & Coral (los mismos colores que la app Android).
- **Tablero SVG** con zoom (rueda del ratón o botones ＋/－) y arrastre para mover la vista; ruta ganadora resaltada y última jugada marcada.
- **Sonidos** generados con WebAudio (se pueden desactivar en Ajustes).
- **Estadísticas e historial** guardados en `localStorage` (victorias/derrotas contra la IA, racha, historial de partidas).
- **Tutorial** con reglas, estrategia básica y tablero de práctica 5×5.
- **Atajos:** `Z` deshacer, `Y` rehacer, `H` pista, `Esc` cerrar el resultado.

## Estructura

| Archivo | Contenido |
| --- | --- |
| `engine.js` | Motor puro del juego: `checkWin` (BFS), `shortestPathDistance` (0-1 BFS), regla del pastel, IA. Funciona en navegador (`window.HexEngine`) y en Node (`require`). |
| `server.js` | Servidor HTTP sin dependencias: sirve los archivos estáticos y la API de salas (`/api/create`, `/api/join`, `/api/move`, `/api/swap`, `/api/rematch`, `/api/resign`, `/api/leave`, `/api/state`, `/api/events` SSE). |
| `index.html` | Estructura de la interfaz (pantallas Inicio, Juego, Tutorial, Estadísticas, Ajustes). |
| `styles.css` | Estilos y temas (variables CSS). |
| `ui.js` | Temas, `BoardView` (tablero SVG, zoom/pan, pista animada), sonido y utilidades. |
| `app.js` | Lógica de partida local y vs IA, pantallas, estadísticas, tutorial y preferencias. |
| `online.js` | Cliente online: salas, `EventSource` (SSE), acciones, reconexión y render del estado del servidor. |
| `test.js` | Pruebas del motor y del flujo completo del servidor (`node web/test.js`). |
| `e2e.js` | Prueba de extremo a extremo en Chrome/Edge headless con dos pestañas (`node web/e2e.js`). |

### Representación del tablero

`board` es un array plano de `size * size`: `0` vacío, `1` Rojo (conecta arriba↔abajo), `2` Azul (conecta izquierda↔derecha). Índice `r * size + c`. Vecinos: `(-1,-1), (-1,0), (0,-1), (0,1), (1,-1), (1,0)`.

## Pruebas

```bash
node web/test.js   # 31 pruebas: motor + API + SSE + victoria + pastel + revancha
node web/e2e.js    # 35 comprobaciones en Chrome headless (local, IA, tutorial, ajustes y online con 2 pestañas)
```

`e2e.js` busca Chrome o Edge instalado; puedes indicar otra ruta con la variable de entorno `CHROME_PATH`.

## Notas y limitaciones

- No hay empates en Hex (si se llena el tablero alguien ha conectado sus bordes); el código contempla el empate de forma defensiva.
- El cronómetro online se basa en la hora del servidor (`startedAt`/`endedAt`).
- El estado online se guarda en memoria del servidor: si se reinicia, las salas abiertas se pierden.
- No hay espectadores ni chat; la reconexión depende de conservar el token en `localStorage`.

## Mejoras propuestas

1. **Persistencia del servidor** (SQLite/JSON) para sobrevivir reinicios y permitir torneos o historial entre sesiones.
2. **Reloj por jugada** (por ejemplo 10 min + 5 s de incremento), como en Hex profesional.
3. **WebSocket** en lugar de SSE para menores latencias y reconexión con reanudación de eventos.
4. **IA más fuerte**: MCTS o búsqueda alfa-beta con evaluaciones de caminos virtuales y librería de aperturas.
5. **Análisis post-partida**: resaltar errores, caminos virtuales y puntos de inflexión.
6. **Variantes**: tablero con handicap (piedras iniciales), Hex swap2, tableros hexagonales de otra forma.
7. **Accesibilidad**: modo daltónico con patrones en las piedras y navegación por teclado casilla a casilla.
8. **PWA**: instalación en móvil y funcionamiento offline para los modos local/IA.
