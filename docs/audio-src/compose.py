"""Fire Rescue — 'Working Fire': loop de partida, 16 compases, re menor, 126 BPM. base / drive / lead (urgencia)."""
import os, sys
from pathlib import Path
sys.path.insert(0, str(Path(os.environ['MUSIC_SKILL']) / 'scripts'))
from musiclib.builder import Song
out = Path(sys.argv[1]); out.parent.mkdir(parents=True, exist_ok=True)
song = Song('Working Fire', bars=16, tempo=126, meter=(4, 4), tail_seconds=3, performance={'version': 2}, config=os.environ['MUSIC_SKILL_CONFIG'])
song.section('a', 8, intent='pulso de cuerdas graves: la cuadrilla trabaja concentrada')
song.section('b', 8, intent='la armonia sube y la dominante empuja de vuelta')
CH = {'Dm': ('D2', ['D3','F3','A3'], ['D4','F4','A4']), 'Bb': ('Bb1', ['D3','F3','Bb3'], ['D4','F4','Bb4']), 'F': ('F2', ['C3','F3','A3'], ['C4','F4','A4']),
      'C': ('C2', ['C3','E3','G3'], ['C4','E4','G4']), 'Gm': ('G1', ['D3','G3','Bb3'], ['D4','G4','Bb4']), 'A': ('A1', ['E3','A3','C#4'], ['C#4','E4','A4'])}
bars = ['Dm','Dm','Bb','C','Dm','Dm','Gm','A', 'Bb','C','Dm','F','Gm','Bb','A','A']
for i, c in enumerate(bars, 1): song.harmony(i, 1, c)
celli = song.part('celli', 'harmony', 'default 0:48', mix={'level_dbfs': -21, 'pan': -0.15})
bass = song.part('bass', 'bass', 'default 0:43', mix={'level_dbfs': -21})
pad = song.part('pad', 'harmony', engine='synth', synth={'preset': 'warm_pad'}, mix={'level_dbfs': -28})
drums = song.part('drums', 'drums', engine='drum_synth', kit={'style': '909'}, mix={'level_dbfs': -23})
timp = song.part('timp', 'bass', 'default 0:47', mix={'level_dbfs': -23})
brass = song.part('brass', 'melody', 'default 0:61', mix={'level_dbfs': -22, 'pan': 0.15})
high = song.part('high', 'harmony', 'default 0:48', mix={'level_dbfs': -26, 'pan': 0.25})
for i, c in enumerate(bars, 1):
    root, lo, hi = CH[c]
    # ostinato en corcheas con acentos 3+3+2
    for h in range(8):
        n = lo[[0, 1, 2, 0, 1, 2, 0, 2][h]]
        celli.note(i, 1 + h * .5, n, .32, velocity=92 if h in (0, 3, 6) else 62)
    bass.note(i, 1, root, 1.4, velocity=88); bass.note(i, 2.5, root, 1.2, velocity=76); bass.note(i, 4, root, .9, velocity=80)
    if i <= 8: pad.chord(i, 1, lo, 3.9, velocity=52)
    else:
        for j, n in enumerate(hi): pad.note(i, 1 + j * .5, n, 3.9 - j * .5, velocity=56)   # la segunda mitad abre el registro
    for b, v in [(1, 104), (2.5, 78), (4, 84)]: drums.note(i, b, 36, .25, velocity=v)
    drums.note(i, 3, 38, .25, velocity=84)
    for h in range(16): drums.note(i, 1 + h * .25, 42, .12, velocity=[58, 26, 40, 30][h % 4])
    if i % 4 == 0:
        for j, b in enumerate((4, 4.25, 4.5, 4.75)): drums.note(i, b, 38, .15, velocity=50 + j * 12)
    timp.note(i, 1, root, .8, velocity=92)
    if i % 2 == 0:
        for j, b in enumerate((3.5, 4, 4.5)): timp.note(i, b, root, .4, velocity=66 + j * 10)
    for h in range(16): high.note(i, 1 + h * .25, hi[[0, 1, 2, 1][h % 4]], .18, velocity=74 if h % 4 == 0 else 50)
M = [(1,1,'D4',1.4),(1,2.5,'F4',1.2),(2,1,'E4',.8),(2,2,'D4',2),(3,1,'F4',1.4),(3,2.5,'D4',1.2),(4,1,'E4',2.5),
     (5,1,'A4',1.4),(5,2.5,'F4',1.2),(6,1,'D4',2.5),(7,1,'Bb4',1.4),(7,2.5,'A4',.8),(7,3.5,'G4',1.2),(8,1,'A4',2.8),
     (9,1,'D4',.8),(9,2,'F4',.8),(9,3,'Bb4',1.6),(10,1,'G4',2.4),(11,1,'A4',.8),(11,2,'F4',.8),(11,3,'D4',1.6),(12,1,'C5',2.4),
     (13,1,'Bb4',1.4),(13,2.5,'G4',1.2),(14,1,'F4',.8),(14,2,'F4',.8),(14,3,'Bb4',1.6),(15,1,'A4',2.8),(16,1,'C#5',1.4),(16,2.5,'A4',.8),(16,3.5,'E4',1)]
for b, t, n, d in M: brass.note(b, t, n, d, velocity=min(104, 74 + b + (10 if t == 1 else 0)))
song.project['loop'] = {'start_bar': 0, 'layers': {'base': ['celli', 'bass', 'pad'], 'drive': ['drums', 'timp'], 'lead': ['brass', 'high']}}
song.project['mix']['dynamics'] = 'wide'; song.project['mix']['target_lufs'] = -18
song.save(out)
