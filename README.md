# 🚒 Fire Rescue – English Rescue Mission

Juego multijugador EFL contrarreloj (Rischoker Arcade). Un edificio de Nueva York arde de noche; el proyector muestra la escena 3D realista y cada estudiante responde preguntas en su celular, a su ritmo.

- Cada pregunta = **una persona atrapada en una ventana**, con el nombre del estudiante y un anillo de tiempo.
- ✅ **Correcta y a tiempo:** los bomberos apuntan el chorro a esa ventana y la persona se salva.
- ❌ **Incorrecta o sin tiempo:** la ventana se llena de humo y la persona se pierde (sin nada gráfico). El celular muestra la respuesta correcta.
- ⭐ **Rescate de héroe** (preguntas escritas, opcional): salva a una familia entera y hace retroceder el fuego.
- El fuego crece con los errores y baja con los aciertos. La partida termina cuando se resuelven todas las personas del edificio.
- Se aprueba con **80% de precisión del equipo** (regla de la academia). Al final: tarjetas por estudiante con fortalezas, debilidades y consejos (clic para verlas en grande en el tablero), informe descargable en el celular y ranking mundial.

## Preguntas
Mismo banco y formato que Castle Quest (`questions/src/A1.txt … C1.txt`), más una parte temática **rescue** (inglés de emergencias: partes de la casa, preposiciones, ordinales, instrucciones, reportes de incendios). Un 35% de las preguntas sale de la parte temática (`RESCUE_SHARE` en `server.js`).
Después de editar: `python3 tools/build-questions.py`.

## Cómo se juega en clase
1. Abre la página principal en el PC del proyector → **Respond to the call**.
2. Los estudiantes escanean el QR (o entran a `tu-sitio/play`) y eligen su unidad (Engine 7, Ladder 12…).
3. Elige nivel, segundos por persona, cuántas personas hay atrapadas (15/25/40/60), rescates de héroe y gráficos (**Light** para PCs de oficina).
4. **P** o **Esc** pausa. En la pausa puedes terminar la partida.

## Publicar en Render
New → Blueprint con este repositorio (lee `render.yaml`), o Web Service con *Build* `npm install --omit=dev` y *Start* `node server.js`.
Ranking mundial opcional: ejecuta `supabase.sql` en Supabase y agrega `SUPABASE_URL` y `SUPABASE_KEY` en Render (tabla `fire_scores`).

## Modelos
`public/assets/firefighter.glb` (2.3 MB, convertido y optimizado del modelo "Realistic Male Firefighter"; los brazos se colocan en pose por código) y `public/assets/building.glb` (1.3 MB). `windows.json` guarda la posición de cada ventana.
Cuando tengas el bombero con esqueleto y animaciones (GLB), se puede reemplazar sin cambiar el resto.
