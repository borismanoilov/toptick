# Generates TOP TICK's sound effects from scratch (pure synthesis, no samples). Run: python scripts/make-sfx.py
import math, struct, wave, os, random
SR = 22050
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sfx')

def tone(f0, f1, dur, wave_='sq', vol=0.5, attack=0.004, decay=None):
    n = int(SR * dur); out = []; ph = 0.0
    for i in range(n):
        t = i / n
        f = f0 * (f1 / f0) ** t
        ph += f / SR
        x = ph % 1.0
        s = (1 if x < 0.5 else -1) if wave_ == 'sq' else (4 * abs(x - 0.5) - 1) if wave_ == 'tri' else math.sin(2 * math.pi * x)
        env = min(1, i / (attack * SR + 1)) * ((1 - t) ** (decay or 2))
        out.append(s * env * vol)
    return out

def noise(dur, vol=0.3):
    n = int(SR * dur); return [(random.random() * 2 - 1) * vol * (1 - i / n) ** 4 for i in range(n)]

def mix(*parts):
    n = max(len(p) for p in parts); return [sum(p[i] for p in parts if i < len(p)) for i in range(n)]

def seq(*notes, gap=0.0):
    out = []
    for nt in notes:
        out += nt + [0.0] * int(gap * SR)
    return out

def save(name, s):
    peak = max(1e-6, max(abs(x) for x in s)); k = min(1.0, 0.9 / peak)
    with wave.open(os.path.join(OUT, name + '.wav'), 'w') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, x * k)) * 32767)) for x in s))

N = lambda m: 440 * 2 ** ((m - 69) / 12)  # midi note -> Hz
random.seed(7)
save('tick', tone(1600, 1500, 0.035, 'tri', 0.5, decay=3))
save('go', seq(tone(N(76), N(76), 0.07, 'sq', 0.3), tone(N(83), N(83), 0.16, 'sq', 0.3, decay=1.5)))
save('buy', mix(tone(180, 420, 0.11, 'sq', 0.35, decay=1.5), noise(0.03, 0.25)))
save('sell', mix(tone(N(88), N(88), 0.05, 'tri', 0.5), [0.0] * int(0.045 * SR) + tone(N(93), N(93), 0.12, 'tri', 0.5)))
# reveal, by score tier
save('r0', seq(tone(N(57), N(57), 0.14, 'tri', 0.5), tone(N(52), N(45), 0.38, 'tri', 0.5, decay=1.2)))
save('r25', tone(N(69), N(69), 0.2, 'tri', 0.5))
save('r50', seq(tone(N(72), N(72), 0.09, 'sq', 0.25), tone(N(79), N(79), 0.22, 'sq', 0.25, decay=1.5)))
save('r75', seq(tone(N(72), N(72), 0.08, 'sq', 0.25), tone(N(76), N(76), 0.08, 'sq', 0.25), tone(N(79), N(79), 0.08, 'sq', 0.25), tone(N(84), N(84), 0.3, 'sq', 0.25, decay=1.3)))
arp = seq(*[tone(N(m), N(m), 0.065, 'sq', 0.22) for m in (72, 76, 79, 84, 88, 91)])
save('r100', arp + mix(tone(N(96), N(96), 0.6, 'sq', 0.2, decay=1.2), tone(N(84), N(84), 0.6, 'tri', 0.3, decay=1.2), noise(0.25, 0.08)))
print('ok')
