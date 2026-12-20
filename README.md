# Hex — versión web con modo online para dos jugadores

Versión web jugable del proyecto Hex (Android/Kotlin) con tres modos:

- **2 jugadores** en el mismo dispositivo (pass & play).
- **Contra la IA** (Fácil / Medio / Avanzado).
- **Online**: dos personas en distintos dispositivos, cada una con su navegador, sincronizadas en tiempo real mediante un servidor Node sin dependencias.

## Arrancar

Requisitos: [Node.js](https://nodejs.org) 18 o superior. No hay que instalar nada (`npm install` no es necesario).

```bash
node server.js
```

> Si en tu copia el juego está dentro de una subcarpeta `web/`, ejecuta `node web/server.js` desde la raíz del proyecto.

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

También puedes abrir `index.html` directamente con doble clic: funcionan los modos local y vs IA; para el modo online hace falta el servidor arrancado en `http://localhost:8080` (el cliente lo usa automáticamente).

## Publicar en GitHub Pages

El repositorio incluye el flujo de trabajo `.github/workflows/pages.yml`, que publica automáticamente la parte estática del juego (local, vs IA, tutorial, estadísticas y ajustes) en **GitHub Pages** cada vez que se hace `push` a `main`.

1. Sube los cambios a `main`.
2. En GitHub ve a **Settings → Pages** y comprueba que la fuente es **GitHub Actions** (el propio flujo intenta habilitarla; si no, selecciónala a mano).
3. Espera a que termine la acción **Publicar en GitHub Pages** (pestaña *Actions*).
4. La URL será:

   ```
   https://yherrerar.github.io/hex/
   ```

**Importante:** GitHub Pages sólo sirve archivos estáticos, así que **no puede ejecutar `server.js`**. En esa URL funcionan los modos 2 jugadores y vs IA, pero para jugar **online** hay que desplegar el servidor Node aparte y decirle a la página dónde está:

1. Despliega el servidor en un hosting Node. La forma más rápida es [Render](https://render.com):
   - **New → Blueprint** y elige el repositorio `YherreraR/hex` (Render lee `render.yaml`).
   - O **New → Web Service**: *Runtime* Node, *Build Command* vacío, *Start Command* `node server.js`.
   - Copia la URL pública, p. ej. `https://hex-online.onrender.com`.
2. Abre `https://yherrerar.github.io/hex/`, entra en **Ajustes → Servidor online**, pega esa URL y pulsa **Guardar**.
3. Ya puedes crear salas desde GitHub Pages; el enlace de invitación incluye la URL del servidor (`?room=CODIGO&api=https://…`) para que el otro jugador no tenga que configurar nada.

> El plan gratuito de Render suspende el servicio tras un rato sin uso: la primera petición puede tardar ~30 s en despertarlo. Si prefieres evitar eso, usa Railway, Fly.io o un VPS pequeño. También puedes abrir directamente la URL de Render y jugar ahí: ese servidor sirve el juego **y** la API en el mismo origen, sin configurar nada.

## Cómo jugar online

1. En la pantalla de inicio elige **Online**, escribe tu nombre, elige tamaño de tablero y pulsa **Crear sala**.
2. Se te muestra un **código de 6 caracteres**, un **código QR** y un enlace `http://…/?room=CODIGO`. La otra persona puede **escanear el QR con la cámara del móvil** o abrir el enlace que le envíes. El botón **QR** de la barra superior vuelve a mostrar el QR en cualquier momento.
3. Al escanear o abrir el enlace, la otra persona escribe su nombre y pulsa **Unirse**. Mientras tanto verás «Esperando rival…».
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
- **Regla de victoria:** todos juegan con la misma regla básica: gana quien conecte arriba–abajo **o** izquierda–derecha; las esquinas cuentan para ambos lados (vértices en común).
- **Invitación online con QR:** al crear una sala se muestra un código QR (generado en el propio navegador) que abre el enlace de invitación con la sala ya rellena.
- **Temas:** Clásico, Neón Dark, Madera Rústica y Selva & Coral (los mismos colores que la app Android).
- **Tablero SVG** con zoom/pan: en móvil, pinza con dos dedos para acercar/alejar y arrastre con un dedo (también botones ＋/－, ↺ y rueda del ratón en escritorio); ruta ganadora resaltada y última jugada marcada.
- **Diseño maximalista:** fondo con auroras de color animadas y retícula hexagonal, tipografía display con degradados, tarjetas con marcos luminosos y animaciones (respeta `prefers-reduced-motion`).
- **Sonidos** generados con WebAudio (se pueden desactivar en Ajustes).
- **Estadísticas e historial** guardados en `localStorage` (victorias/derrotas contra la IA, racha, historial de partidas).
- **Tutorial** con reglas, estrategia básica y tablero de práctica 5×5.
- **Atajos:** `Z` deshacer, `Y` rehacer, `H` pista, `Esc` cerrar el resultado.

## Estructura

| Archivo | Contenido |
| --- | --- |
| `engine.js` | Motor puro del juego: `checkWin` (BFS en ambas direcciones), `winDirection`, `shortestPathDistance` (0-1 BFS, mejor de las dos direcciones), regla del pastel, IA. Funciona en navegador (`window.HexEngine`) y en Node (`require`). |
| `server.js` | Servidor HTTP sin dependencias: sirve los archivos estáticos y la API de salas (`/api/create`, `/api/join`, `/api/move`, `/api/swap`, `/api/rematch`, `/api/resign`, `/api/leave`, `/api/state`, `/api/events` SSE). |
| `index.html` | Estructura de la interfaz (pantallas Inicio, Juego, Tutorial, Estadísticas, Ajustes). |
| `styles.css` | Estilos y temas (variables CSS). |
| `ui.js` | Temas, `BoardView` (tablero SVG, zoom/pan con rueda, botones y pinza táctil de dos dedos, pista animada), sonido y utilidades. |
| `app.js` | Lógica de partida local y vs IA, pantallas, estadísticas, tutorial y preferencias. |
| `online.js` | Cliente online: salas, `EventSource` (SSE), acciones, reconexión, enlace de invitación, QR y render del estado del servidor. |
| `qr.js` | Generador de códigos QR (librería `qrcode-generator` 1.4.4, MIT, incluida localmente; sin peticiones de red). Se usa para el QR de invitación a la sala. |
| `test.js` | Pruebas del motor y del flujo completo del servidor (`node web/test.js`). |
| `e2e.js` | Prueba de extremo a extremo en Chrome/Edge headless con dos pestañas (`node web/e2e.js`). |

### Representación del tablero

`board` es un array plano de `size * size`: `0` vacío, `1` Rojo, `2` Azul. Índice `r * size + c`. Las filas se desplazan a la derecha al bajar (geometría del tablero dibujado), por lo que los vecinos de `(r,c)` son `(-1,0), (-1,1), (0,-1), (0,1), (1,-1), (1,0)`.

**Regla de victoria:** ambos jugadores ganan conectando **cualquiera de los dos pares de lados opuestos**: arriba↔abajo (fila 0 ↔ fila `size-1`) o izquierda↔derecha (columna 0 ↔ columna `size-1`). Da igual el color y la dirección. Las casillas de las esquinas (vértices) pertenecen a ambos lados a la vez: `(0,0)` toca arriba e izquierda; `(0,size-1)` toca arriba y derecha; `(size-1,0)` toca abajo e izquierda; `(size-1,size-1)` toca abajo y derecha. Tocar dos lados contiguos (p. ej. arriba e izquierda) no basta. `HexEngine.checkWin` devuelve la ruta y `HexEngine.winDirection` indica `'TB'` o `'LR'`; `shortestPathDistance` usa la mejor de las dos direcciones.

## Pruebas

```bash
node web/test.js   # 37 pruebas: motor (incl. regla de lados y vértices) + API + SSE + victoria + pastel + revancha
node web/e2e.js    # 43 comprobaciones en Chrome headless (local, pinza táctil, IA, tutorial, ajustes y online con 2 pestañas)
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
