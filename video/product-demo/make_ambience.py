"""Generates an original, subtle salon ambience bed for the product demo (no samples, no third-party audio).

Layers, all quiet and distant: room tone, a hairdryer that comes and goes in another chair, scissor snips,
small tool clinks, and a faint murmur with no intelligible words. Deterministic (fixed seed).

Output: work/ambience.wav, 48 kHz mono 16-bit. Usage (repo root): python3 video/product-demo/make_ambience.py [seconds]
"""
import os, sys, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "work", "ambience.wav")
SR = 48000
DUR = float(sys.argv[1]) if len(sys.argv) > 1 else 150.0
N = int(DUR * SR)
rng = np.random.default_rng(218)


def band(x, lo, hi):
    """Zero-phase band-pass by FFT masking with soft edges."""
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    m = np.clip((f - lo * 0.8) / (lo * 0.2 + 1e-9), 0, 1) * np.clip((hi * 1.25 - f) / (hi * 0.25), 0, 1)
    return np.fft.irfft(X * m, len(x))


def db(x, target):
    r = np.sqrt(np.mean(x ** 2)) + 1e-12
    return x * (10 ** (target / 20) / r)


def env_fade(n, a, r):
    e = np.ones(n); a, r = int(a * SR), int(r * SR)
    e[:a] = np.linspace(0, 1, a) ** 2; e[n - r:] = np.linspace(1, 0, r) ** 2
    return e


t = np.arange(N) / SR
mix = np.zeros(N)

# 1. Room tone: soft, low, steady.
room = band(np.cumsum(rng.standard_normal(N)) * 0.02 + rng.standard_normal(N) * 0.3, 40, 900)
mix += db(room, -52)

# 2. Hairdryer at another station: two or three long passes with gentle fades, muffled by distance.
for start, length in [(9.0, 13.0), (47.0, 11.0), (96.0, 15.0)]:
    if start >= DUR: continue
    n = int(min(length, DUR - start) * SR); s = int(start * SR)
    tt = np.arange(n) / SR
    air = band(rng.standard_normal(n), 500, 4200)
    motor = sum(np.sin(2 * np.pi * 232 * h * tt + rng.uniform(0, 6)) / h for h in range(1, 6))
    wob = 1 + 0.08 * np.sin(2 * np.pi * 0.6 * tt) + 0.05 * np.sin(2 * np.pi * 1.7 * tt)   # someone moving the dryer
    dryer = band(air * wob + 0.15 * motor, 300, 3200)          # distance: top end rolled off
    mix[s:s + n] += db(dryer, -43) * env_fade(n, 1.2, 1.5)

# 3. Scissor snips: quick pairs of small metallic clicks, irregular.
def snip():
    n = int(0.03 * SR); tt = np.arange(n) / SR
    return (band(rng.standard_normal(n), 3000, 9000) * np.exp(-tt * 260) + 0.4 * np.sin(2 * np.pi * 4300 * tt) * np.exp(-tt * 180))
at = 2.0
while at < DUR - 1:
    for k in range(rng.integers(2, 5)):
        s = int((at + k * rng.uniform(0.16, 0.28)) * SR); c = snip()
        if s + len(c) < N: mix[s:s + len(c)] += c * 10 ** (-41 / 20) * rng.uniform(0.6, 1.0)
    at += rng.uniform(3.5, 8.0)

# 4. Tool clinks: a comb or bowl set down on a tray, now and then.
def clink():
    n = int(0.5 * SR); tt = np.arange(n) / SR
    return sum(a * np.sin(2 * np.pi * f * tt) * np.exp(-tt * d) for f, a, d in [(2100, 1, 9), (5300, .5, 16), (8100, .25, 25)]) * (1 - np.exp(-tt * 3000))
at = 6.0
while at < DUR - 1:
    s = int(at * SR); c = clink()
    if s + len(c) < N: mix[s:s + len(c)] += c * 10 ** (-47 / 20)
    at += rng.uniform(9.0, 17.0)

# 5. Faint murmur: a few distant "voices" (speech-shaped noise, no words), low and wide.
murmur = np.zeros(N)
for v in range(3):
    base = band(rng.standard_normal(N), 250, 2400)
    syl = np.zeros(N); pos = rng.uniform(0, 2)
    while pos < DUR:
        phrase = rng.uniform(1.2, 3.5)
        k = int(phrase * SR); s = int(pos * SR)
        tt = np.arange(min(k, N - s)) / SR
        syl[s:s + len(tt)] = (0.5 + 0.5 * np.sin(2 * np.pi * rng.uniform(3.5, 5.0) * tt + rng.uniform(0, 6))) ** 2 * env_fade(len(tt), 0.2, 0.3)
        pos += phrase + rng.uniform(0.8, 3.0)
    murmur += base * syl
mix += db(band(murmur, 200, 1400), -51)

# Gentle overall fade in and out, then write.
mix *= env_fade(N, 1.0, 1.5)
peak = np.max(np.abs(mix)); mix = mix / peak * 10 ** (-12 / 20) if peak > 10 ** (-12 / 20) else mix
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with wave.open(OUT, "wb") as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((np.clip(mix, -1, 1) * 32767).astype(np.int16).tobytes())
print(f"wrote {OUT} ({DUR:.0f} s), RMS {20 * np.log10(np.sqrt(np.mean(mix ** 2)) + 1e-12):.1f} dBFS")
