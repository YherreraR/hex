/*
 * Configuración de despliegue.
 *
 * apiBase: URL del servidor Node (server.js) para el modo online.
 *   - Déjalo vacío ('') si el propio servidor sirve el juego
 *     (por ejemplo en Render/Railway o en localhost con `node server.js`).
 *   - En GitHub Pages (sitio estático) escribe aquí la URL del servidor
 *     desplegado, p. ej. 'https://hex-online.onrender.com'.
 *     También puedes configurarla desde Ajustes → Servidor online.
 */
window.HEX_CONFIG = {
  apiBase: 'https://hex-online.onrender.com'
};
