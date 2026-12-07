# Corta los audios largos de ElevenLabs (una voz, varias frases separadas por pausas) en un mp3 por frase.
# Uso: python3 tools/split_voices.py dispatcher.mp3 firefighter.mp3 residents_f.mp3 residents_m.mp3
# Las frases salen en public/assets/voice/<id>.mp3, en el orden en que se escribieron en ElevenLabs.
import subprocess, sys, re, os
ORDER = {
  'dispatcher': ['dispatch_1', 'dispatch_2', 'dispatch_3', 'dispatch_win', 'dispatch_lose'],
  'firefighter': ['duty_Engine', 'duty_Ladder', 'duty_Rescue', 'duty_Squad', 'duty_Hazmat', 'duty_Medic', 'ff_onscene', 'ff_gotyou', 'ff_gotone', 'ff_family', 'ff_toohot'],
  'residents_f': ['res_f_2', 'res_f_3', 'res_f_window', 'res_f_smoke', 'res_f_kids'],
  'residents_m': ['res_m_4', 'res_m_5', 'res_m_door', 'res_m_stairs'],
}
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets', 'voice')
os.makedirs(OUT, exist_ok=True)
def segments(path, min_sil):
    r = subprocess.run(['ffmpeg', '-i', path, '-af', f'silencedetect=noise=-38dB:d={min_sil}', '-f', 'null', '-'], capture_output=True, text=True).stderr
    dur = float(re.search(r'Duration: (\d+):(\d+):([\d.]+)', r).groups()[2]) + 60 * int(re.search(r'Duration: (\d+):(\d+)', r).group(2))
    starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', r)]; ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', r)]
    segs, cur = [], 0.0
    for s, e in zip(starts, ends):
        if s - cur > 0.25: segs.append((cur, s))
        cur = e
    if dur - cur > 0.25: segs.append((cur, dur))
    return segs
for path in sys.argv[1:]:
    kind = next((k for k in ORDER if k in os.path.basename(path).lower()), None)
    if not kind: print('no sé qué voz es', path, '(el nombre debe contener dispatcher, firefighter, residents_f o residents_m)'); continue
    want = len(ORDER[kind])
    for ms in (1.2, 1.0, 0.9, 0.8, 0.7, 1.5, 0.6):        # busca la pausa que dé el número exacto de frases
        segs = segments(path, ms)
        if len(segs) == want: break
    print(kind, 'frases encontradas:', len(segs), 'esperadas:', want)
    if len(segs) != want: continue
    for (a, b), name in zip(segs, ORDER[kind]):
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, '-ss', f'{max(0, a - 0.06):.2f}', '-to', f'{b + 0.12:.2f}', '-ac', '1', '-b:a', '96k', os.path.join(OUT, name + '.mp3')])
        print('  ', name, f'{b - a:.1f}s')
