"""Tempo and beat times of a music file, as JSON on stdout. Usage: beats.py <audio file>"""
import json
import sys

import librosa

y, sr = librosa.load(sys.argv[1], sr=22050, mono=True, duration=600)
tempo, frames = librosa.beat.beat_track(y=y, sr=sr)
beats = librosa.frames_to_time(frames, sr=sr)
onsets = librosa.onset.onset_detect(y=y, sr=sr, units="time", backtrack=False)
bpm = float(tempo[0]) if hasattr(tempo, "__len__") else float(tempo)
print(json.dumps({
    "bpm": round(bpm, 1),
    "duration": round(float(len(y)) / sr, 3),
    "beats": [round(float(t), 3) for t in beats],
    "onsets": [round(float(t), 3) for t in onsets],
}))
