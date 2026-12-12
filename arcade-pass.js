/* =========================================================
   RISCHOKER ARCADE — pase de entrada para la PANTALLA DEL PROFE
   (mismo archivo en todos los juegos con servicio propio en Render)

   El hub abre el juego por https://rischoker-arcade.onrender.com/go/<juego>, revisa la llave del profe
   y lo manda aquí con ?ra=<pase>. El pase va firmado con ARCADE_PASS_SECRET (la misma en el hub y en
   este servicio), dice qué juego es y vence a las 8 horas.

   - Solo se revisa la página de entrada del profe (isTeacher). Celulares, sockets, APIs y archivos
     sueltos quedan abiertos (los estudiantes no tienen llave).
   - Sin pase válido → al hub (/go/<juego>?to=<esta página>): si el profe tiene sesión vuelve con un
     pase nuevo; si no, el hub le pide la llave primero.
   - Sin ARCADE_PASS_SECRET en Render todo sigue abierto (así se prueba en local).
   ========================================================= */
const crypto = require('crypto');

const HUB = (process.env.ARCADE_HUB_URL || 'https://rischoker-arcade.onrender.com').replace(/\/+$/, '');

function normPath(raw) {
  let p = raw;
  try { p = decodeURIComponent(raw); } catch { return null; }
  return require('path').posix.normalize(p.replace(/\\/g, '/')).replace(/\/{2,}/g, '/').toLowerCase();
}

function validPass(token, game, secret) {
  if (typeof token !== 'string' || token.length > 600) return false;
  const [p, s] = token.split('.');
  if (!p || !s) return false;
  const want = crypto.createHmac('sha256', secret).update('rapass1.' + p).digest('base64url');
  if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return false;
  try {
    const d = JSON.parse(Buffer.from(p, 'base64url').toString());
    return d.g === game && typeof d.e === 'number' && d.e * 1000 > Date.now();
  } catch { return false; }
}

/* game:      id del juego en games.js del hub (ej. "chicken")
   isTeacher: (ruta normalizada en minúsculas, query) => true si es la pantalla del profe */
function arcadePass({ game, isTeacher }) {
  const secret = process.env.ARCADE_PASS_SECRET || '';
  if (!secret) console.warn(`[pase] ARCADE_PASS_SECRET no está configurada: la pantalla del profe de "${game}" queda abierta.`);

  // true = puede seguir; false = ya se respondió (redirección al hub)
  function check(req, res) {
    if (!secret) return true;
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') return true;
    const u = new URL(req.url, 'http://x');
    const p = normPath(u.pathname);
    const query = Object.fromEntries(u.searchParams);
    if (p !== null && !isTeacher(p, query)) return true;
    if (p !== null && validPass(query.ra, game, secret)) {
      // que el navegador no guarde la pantalla del profe en caché (si no, se abriría sin pase)
      const set = res.setHeader;
      res.setHeader = function (n, v) { return set.call(this, n, String(n).toLowerCase() === 'cache-control' ? 'no-store' : v); };
      res.setHeader('Cache-Control', 'no-store');
      return true;
    }
    u.searchParams.delete('ra');
    const to = (u.pathname.startsWith('/') && !/^\/[\/\\]/.test(u.pathname) ? u.pathname : '/') + (u.search || '');
    res.statusCode = 302;
    res.setHeader('Location', `${HUB}/go/${encodeURIComponent(game)}?to=${encodeURIComponent(to)}`);
    res.setHeader('Cache-Control', 'no-store');
    res.end();
    return false;
  }

  const middleware = (req, res, next) => { if (check(req, res)) next(); };
  middleware.check = check;                       // para servidores sin Express (http.createServer)
  return middleware;
}

arcadePass.normPath = normPath;
arcadePass.validPass = validPass;
module.exports = arcadePass;
