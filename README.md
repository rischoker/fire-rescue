# 🚒 Fire Rescue – English Rescue Mission

Juego multijugador EFL contrarreloj (Rischoker Arcade). Un edificio de Nueva York arde de noche; el proyector muestra la escena 3D realista y cada estudiante responde preguntas en su celular, a su ritmo.

- Cada pregunta = **una persona atrapada en una ventana**, con el nombre del estudiante. El **marco de luz de la ventana es el reloj**: se va gastando y pasa de verde a ámbar y a rojo.
- ✅ **Correcta y a tiempo:** los bomberos apuntan el chorro a esa ventana y la persona sale del edificio y se reúne en la calle con su manta térmica. Al final, todos los rescatados salen en la foto detrás de la cuadrilla.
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
4. **Start** lanza la alarma y una cuenta regresiva en la pantalla y en los celulares.
5. **P** o **Esc** pausa. En la pausa puedes terminar la partida. **F2** muestra cuadros por segundo y carga de la escena.
6. **Flashes / Soft lights**: sirenas suaves y sin destellos de pantalla.

Si un estudiante deja pasar 3 preguntas seguidas sin tocar el celular, deja de recibir personas hasta que toque **I'm back** (no le resta al equipo). Si nadie está jugando durante 90 s, la partida se cierra sola.

## Publicar en Render
New → Blueprint con este repositorio (lee `render.yaml`), o Web Service con *Build* `npm install --omit=dev` y *Start* `node server.js`.
Ranking mundial opcional: ejecuta `supabase.sql` en Supabase y agrega `SUPABASE_URL` y `SUPABASE_KEY` en Render (tabla `fire_scores`).

## Modelos
`public/assets/firefighter_anim.glb` (bombero con clips de Mixamo, animado con AnimKit), `building.glb`, `truck.glb` y `windows.json` (posición de cada ventana). `firefighter.glb` es sólo el respaldo si falla el animado.
Los clips de Mixamo van dentro del modelo del juego: mantén este repositorio privado.

## Rendimiento y datos
- Primera carga de la pantalla: unos 4 MB. Las siguientes, casi nada: los archivos se sirven en `/v/<huella>/…` y el navegador los guarda un año. Al publicar un cambio, la huella cambia sola.
- Celular: menos de 100 KB.
- Si el PC no alcanza, el juego baja solo la resolución del 3D y luego apaga el brillo. **Light** quita además sombras y 4 luces.
- Fuego, cuartos, marcos y gente a salvo van instanciados en `public/js/fx.js`.

## Sonido
Ver `docs/audio.md`.
