# Fire Rescue: biblia de sonido

**Identidad:** estación de bomberos de Nueva York. Campana de metal, radio con estática, cuerdas graves que empujan. Re menor / re mayor, 126 BPM.

| Momento | Sonido | Origen |
| --- | --- | --- |
| Llega un bombero | `join`, cada jugador con su nota | sintetizado |
| 3, 2, 1 / ¡salen! | `count`, `go` (campana) | sintetizado |
| Alguien se asoma | `help` | sintetizado |
| Persona a salvo | `rescued`, sube de tono con la racha | sintetizado |
| 3, 6, 9 seguidas | `streak` | sintetizado |
| Familia a salvo | `hero` | sintetizado |
| No se alcanzó | `lost`: golpe suave, sin zumbidos | sintetizado |
| Queda menos de 1/4 del tiempo | `tick`, uno por segundo como máximo | sintetizado |
| Partida | `fire`: `base` → `+drive` tras 3 respuestas → `+lead` si el incendio se sale de control o quedan pocos | compuesto con notas (sin licencias) |
| Lobby, título, victoria, derrota | canciones de Leonardo en `public/assets/music` | Leonardo |

**Reglas:** suena la pantalla grande, los celulares casi nada. La radio siempre gana: música y fuego bajan 12 dB mientras habla. Fallar suena amable.

**Para rehacer:** las recetas están en `docs/audio-src/` (`sonidos.json` para los efectos, `compose.py` para la música).
