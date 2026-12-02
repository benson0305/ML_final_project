# 嘴巴勇士：所有背景音樂與音效都是這支程式「合成」出來的（不用任何外部音檔，沒有版權問題）。
# 需要：python3、numpy、scipy、ffmpeg。執行：python3 tools/make-audio.py  → 輸出到 assets/audio/
# 每首背景音樂都是可以無縫循環的一段：檔案前後各多 0.5 秒（同樣的內容），遊戲裡用 loopStart / loopEnd 循環中間那段，
# 所以不管 MP3 解碼器在前面多塞了幾毫秒，接縫都是對的。
import json, os, subprocess, sys
import numpy as np
import scipy.signal as ss

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'audio')
TAIL = 6.0     # 每個音符的尾巴（含殘響）最多多長
PAD = .5       # 檔案前後多放的循環內容（秒）
rng = np.random.default_rng(7)

# ---------------- 基本工具 ----------------
NOTE = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}
def nm(s):
    if isinstance(s, (int, np.integer)): return int(s)
    return 12 * (int(s[-1]) + 1) + NOTE[s[:-1]]
def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def tt(n): return np.arange(n) / SR
def sec(x): return int(round(x * SR))

def env_adsr(n, a, d, s, r, hold):
    """n 個樣本；hold = 按住多久（秒），之後 r 秒放開"""
    t = tt(n); e = np.empty(n)
    a = max(a, 1e-4); d = max(d, 1e-4)
    e = np.where(t < a, t / a, s + (1 - s) * np.exp(-(t - a) / d * 4))
    rel = t > hold
    if rel.any():
        lvl = s + (1 - s) * np.exp(-(max(hold, a) - a) / d * 4) if hold > a else min(1, hold / a)
        e[rel] = lvl * np.exp(-(t[rel] - hold) / max(r, 1e-3) * 5)
    return e

def blep(ph, dt):
    out = np.zeros_like(ph)
    m = ph < dt; x = ph[m] / dt[m]; out[m] = x + x - x * x - 1
    m = ph > 1 - dt; x = (ph[m] - 1) / dt[m]; out[m] = x * x + x + x + 1
    return out
def phase(f, n, cents=0.0, vib=0.0, vrate=5.5, glide=None, ph0=None):
    t = tt(n); fr = np.full(n, f * 2 ** (cents / 1200))
    if glide is not None: fr = fr * 2 ** ((glide[0] * np.exp(-t / glide[1])) / 12)
    if vib: fr = fr * (1 + vib * np.sin(2 * np.pi * vrate * t) * np.clip(t / .25, 0, 1))
    p0 = rng.random() if ph0 is None else ph0
    dt = fr / SR; ph = (p0 + np.cumsum(dt)) % 1.0
    return ph, dt
def saw(f, n, **k): ph, dt = phase(f, n, **k); return 2 * ph - 1 - blep(ph, dt)
def square(f, n, pw=.5, **k):
    ph, dt = phase(f, n, **k); a = 2 * ph - 1 - blep(ph, dt); ph2 = (ph + pw) % 1; b = 2 * ph2 - 1 - blep(ph2, dt); return (a - b) * .5
def sine(f, n, **k): ph, _ = phase(f, n, ph0=0, **k); return np.sin(2 * np.pi * ph)
def tri(f, n, **k): ph, _ = phase(f, n, **k); return 2 * np.abs(2 * ph - 1) - 1

_sos = {}
def sos(kind, fc, order=2, q=None):
    key = (kind, round(fc, 1), order)
    if key not in _sos:
        fc = np.clip(fc, 20, SR / 2 * .95)
        _sos[key] = ss.butter(order, fc, kind, fs=SR, output='sos')
    return _sos[key]
def lp(x, fc, order=2): return ss.sosfilt(sos('lowpass', fc, order), x, axis=-1)
def hp(x, fc, order=2): return ss.sosfilt(sos('highpass', fc, order), x, axis=-1)
def bp(x, lo, hi, order=2):
    return ss.sosfilt(ss.butter(order, [max(lo, 20), min(hi, SR / 2 * .95)], 'bandpass', fs=SR, output='sos'), x, axis=-1)
def peak_filter(x, f0, q, gain_db):   # 共振峰（做人聲／共振用）
    b, a = ss.iirpeak(f0, q, fs=SR); return x + (10 ** (gain_db / 20) - 1) * ss.lfilter(b, a, x)

def lp_env(x, env, lo, hi, steps=6):
    """會變化的低通：先做幾個固定截止頻率的版本，再依 env(0..1) 交叉淡入"""
    cuts = np.geomspace(lo, hi, steps); vers = [lp(x, c) for c in cuts]
    pos = np.clip(env, 0, 1) * (steps - 1); i = np.clip(pos.astype(int), 0, steps - 2); fr = pos - i
    V = np.stack(vers); idx = np.arange(len(x))
    return V[i, idx] * (1 - fr) + V[i + 1, idx] * fr

def noise(n): return rng.standard_normal(n)
def pan2(x, p=0.0):   # p: -1 左 … +1 右（等功率）
    a = (p + 1) * np.pi / 4; return np.stack([x * np.cos(a), x * np.sin(a)])

# ---------------- 樂器（輸入頻率、長度秒、力度 → 單聲道） ----------------
def i_pluck(f, dur, v=1, bright=1.0, decay=.25):
    n = sec(dur + .4); x = saw(f, n) * .6 + square(f * 2, n, pw=.3) * .25
    t = tt(n); e = np.exp(-t / decay) * np.clip(t / .003, 0, 1)
    fe = np.exp(-t / (decay * .5))
    y = lp_env(x, fe * bright, 300, 9000) * e
    return y * v * .55
def i_epiano(f, dur, v=1):   # FM 電鋼琴
    n = sec(dur + 1.2); t = tt(n)
    I = 2.2 * np.exp(-t / .35) + .25
    car = np.sin(2 * np.pi * f * t + I * np.sin(2 * np.pi * f * t))
    tine = np.sin(2 * np.pi * f * 14 * t) * np.exp(-t / .03) * .15
    e = env_adsr(n, .004, .9, .35, .5, dur)
    return (car + tine) * e * v * .35
def i_bell(f, dur, v=1, ratio=3.5, idx=3.0, decay=1.2):   # FM 鐘、鋼片琴
    n = sec(dur + decay * 1.5); t = tt(n)
    I = idx * np.exp(-t / (decay * .4))
    y = np.sin(2 * np.pi * f * t + I * np.sin(2 * np.pi * f * ratio * t)) * np.exp(-t / decay) * np.clip(t / .002, 0, 1)
    return y * v * .3
def i_marimba(f, dur, v=1):
    n = sec(.9); t = tt(n)
    y = np.sin(2 * np.pi * f * t) * np.exp(-t / .28) + .35 * np.sin(2 * np.pi * f * 4 * t) * np.exp(-t / .05) + .1 * np.sin(2 * np.pi * f * 9.9 * t) * np.exp(-t / .015)
    return y * np.clip(t / .001, 0, 1) * v * .4
def i_pad(f, dur, v=1, a=.6, r=1.2, voices=5, spread=14, cut=2200, kind='saw'):
    n = sec(dur + r * 1.2); out = np.zeros(n)
    for k in range(voices):
        c = (k - (voices - 1) / 2) / max(1, (voices - 1) / 2) * spread
        out += (saw(f, n, cents=c) if kind == 'saw' else square(f, n, cents=c, pw=.4))
    out = lp(out / voices, cut)
    return out * env_adsr(n, a, 1.0, .85, r, dur) * v * .4
def i_choir(f, dur, v=1, vowel='a', a=.5, r=1.2):
    n = sec(dur + r * 1.2); x = np.zeros(n)
    for c in (-9, 0, 8): x += saw(f, n, cents=c, vib=.004)
    F = {'a': [(800, 6, 12), (1150, 8, 8), (2900, 10, 4)], 'o': [(500, 6, 12), (900, 8, 8), (2600, 10, 3)], 'u': [(350, 6, 12), (700, 8, 6), (2400, 10, 2)]}[vowel]
    y = lp(x / 3, 3500) * .15
    for f0, q, g in F: y = peak_filter(y, f0, q, g)
    return lp(y, 4000) * env_adsr(n, a, 1.0, .9, r, dur) * v * .5
def i_bass(f, dur, v=1, cut=600, drive=1.0, kind='saw', decay=.25):
    n = sec(dur + .15); t = tt(n)
    x = saw(f, n) if kind == 'saw' else square(f, n, pw=.5)
    x = x * .8 + np.sin(2 * np.pi * f * t) * .35
    fe = .3 + .7 * np.exp(-t / decay)
    y = lp_env(x, fe, cut * .4, cut * 2.5)
    if drive > 1: y = np.tanh(y * drive) / np.tanh(drive)
    return y * env_adsr(n, .004, .3, .8, .05, dur) * v * .55
def i_reese(f, dur, v=1, cut=700):
    n = sec(dur + .15); x = saw(f, n, cents=-14) + saw(f, n, cents=14) + np.sin(2 * np.pi * f * tt(n)) * 1.2
    return lp(x, cut) * env_adsr(n, .01, .3, .9, .08, dur) * v * .38
def i_sub(f, dur, v=1):
    n = sec(dur + .2); return np.sin(2 * np.pi * f * tt(n)) * env_adsr(n, .01, .5, .9, .12, dur) * v * .6
def i_lead(f, dur, v=1, kind='saw', vib=.006, cut=4500, glide=None):
    n = sec(dur + .25)
    x = (saw(f, n, vib=vib, glide=glide) * .6 + saw(f, n, cents=9, vib=vib, glide=glide) * .4) if kind == 'saw' else square(f, n, pw=.5, vib=vib, glide=glide)
    return lp(x, cut) * env_adsr(n, .01, .4, .75, .15, dur) * v * .3
def i_whistle(f, dur, v=1):
    n = sec(dur + .2); t = tt(n); x = sine(f, n, vib=.008) + .08 * sine(f * 2, n) + lp(noise(n), 3000) * .01
    return x * env_adsr(n, .03, .3, .85, .12, dur) * v * .3
def i_stab(f, dur, v=1, cut=3000):
    n = sec(dur + .3); x = saw(f, n, cents=-8) + saw(f, n, cents=8); t = tt(n)
    y = lp_env(x * .5, np.exp(-t / .12), 400, cut)
    return y * env_adsr(n, .003, .15, .3, .1, dur) * v * .4
def i_brass(f, dur, v=1):
    n = sec(dur + .3); t = tt(n); x = saw(f, n, cents=-6, vib=.004) + saw(f, n, cents=6, vib=.004)
    fe = np.clip(t / .08, 0, 1) * (.65 + .35 * np.exp(-t / .3))
    return lp_env(x * .5, fe, 300, 4200) * env_adsr(n, .04, .4, .8, .15, dur) * v * .4
def i_strings_stacc(f, dur, v=1):
    n = sec(dur + .2); x = sum(saw(f, n, cents=c) for c in (-10, -3, 4, 11)) / 4; t = tt(n)
    return lp(x, 3200) * np.exp(-t / .12) * np.clip(t / .006, 0, 1) * v * .45

# ---------------- 鼓 ----------------
def d_kick(v=1, f0=150, f1=54, decay=.3, click=1.0, drive=1.6):
    n = sec(decay + .1); t = tt(n)
    fr = f1 + (f0 - f1) * np.exp(-t / .035); ph = np.cumsum(fr) / SR
    body = np.sin(2 * np.pi * ph) * np.exp(-t / decay * 2.2)
    cl = hp(noise(n), 2000) * np.exp(-t / .003) * .35 * click
    y = np.tanh((body + cl) * drive) / np.tanh(drive)
    return y * v * .9
def d_snare(v=1, tone=185, decay=.18, bright=1.0):
    n = sec(decay + .15); t = tt(n)
    body = (np.sin(2 * np.pi * tone * t) + .5 * np.sin(2 * np.pi * tone * 1.8 * t)) * np.exp(-t / .05) * .5
    nz = bp(noise(n), 1200, 9000 * bright) * np.exp(-t / decay * 2) * .8
    return (body + nz) * v * .6
def d_clap(v=1):
    n = sec(.4); t = tt(n); nz = bp(noise(n), 900, 5000); e = np.zeros(n)
    for k, o in enumerate((0, .011, .022, .032)):
        m = t >= o; e[m] += np.exp(-(t[m] - o) / (.008 if k < 3 else .12))
    return nz * e * v * .5
_hatmetal = None
def d_hat(v=1, open_=False):
    global _hatmetal
    n = sec(.45 if open_ else .09); t = tt(n)
    fs = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0]
    m = sum(square(f * 1.9, n, ph0=.1 * k) for k, f in enumerate(fs)) / 6 + noise(n) * .35
    y = hp(bp(m, 6000, 14000), 7000) * np.exp(-t / (.12 if open_ else .022))
    return y * v * .55
def d_shaker(v=1):
    n = sec(.08); t = tt(n); return hp(noise(n), 6000) * np.clip(t / .012, 0, 1) * np.exp(-t / .03) * v * .25
def d_rim(v=1):
    n = sec(.08); t = tt(n); return (np.sin(2 * np.pi * 1700 * t) * .6 + bp(noise(n), 2000, 6000) * .4) * np.exp(-t / .012) * v * .5
def d_tom(v=1, f=110, decay=.5):
    n = sec(decay + .1); t = tt(n); fr = f * (1 + .5 * np.exp(-t / .04)); ph = np.cumsum(fr) / SR
    y = np.sin(2 * np.pi * ph) * np.exp(-t / decay * 2) + lp(noise(n), 1200) * np.exp(-t / .03) * .3
    return np.tanh(y * 1.3) * v * .7
def d_crash(v=1, decay=1.8):
    n = sec(decay + .2); t = tt(n)
    m = sum(square(f * 3.1, n) for f in (205.3, 304.4, 369.6, 522.7, 540.0, 800.0)) / 6 * .4 + noise(n)
    return hp(m, 4500) * np.exp(-t / decay * 1.6) * np.clip(t / .002, 0, 1) * v * .35
def d_clang(v=1, f=180, decay=.7):   # 工業金屬敲擊
    n = sec(decay + .2); t = tt(n)
    y = np.sin(2 * np.pi * f * t + 4 * np.exp(-t / .1) * np.sin(2 * np.pi * f * 2.76 * t)) + .5 * np.sin(2 * np.pi * f * 1.41 * t + 2 * np.sin(2 * np.pi * f * 3.9 * t))
    y = y * np.exp(-t / decay) + bp(noise(n), 2000, 8000) * np.exp(-t / .01) * .5
    return hp(y, 150) * v * .35
def d_blip(f, v=1, dur=.06):
    n = sec(dur + .02); t = tt(n); return square(f, n) * np.exp(-t / (dur * .4)) * v * .18
def fx_riser(dur, v=1, f0=300, f1=6000):
    n = sec(dur); t = tt(n); k = t / dur
    x = noise(n); y = lp_env(x, k, f0, f1) * k ** 2
    return y * v * .4
def fx_sweep_down(dur, v=1):
    n = sec(dur); t = tt(n); k = t / dur
    return lp_env(noise(n), 1 - k, 200, 8000) * (1 - k) ** 1.5 * v * .35

def sw(fr):   # 頻率會變的正弦（fr 是每個樣本的頻率）
    return np.sin(2 * np.pi * np.cumsum(fr) / SR)
def mix(*xs):   # 長度不同的聲音加在一起
    n = max(len(x) for x in xs); y = np.zeros(n)
    for x in xs: y[:len(x)] += x
    return y

# ---------------- 音軌與混音 ----------------
class Song:
    def __init__(self, name, bpm, bars, beats=4):
        self.name, self.bpm, self.bars, self.beats = name, bpm, bars, beats
        self.spb = 60.0 / bpm; self.L = sec(bars * beats * self.spb)
        self.bus = {}; self.kicks = []
    def b2s(self, beat): return beat * self.spb
    def put(self, bus, beat, sig, p=0.0, gain=1.0):
        """把一個聲音放到 bus 上（會自動環繞回開頭，做出無縫循環）"""
        if bus not in self.bus: self.bus[bus] = np.zeros((2, self.L + sec(TAIL)))
        st = sec(self.b2s(beat)) % self.L
        s2 = pan2(sig * gain, p) if sig.ndim == 1 else sig * gain
        n = min(s2.shape[1], self.bus[bus].shape[1] - st)
        self.bus[bus][:, st:st + n] += s2[:, :n]
    def note(self, bus, inst, beat, dur_beats, m, v=1.0, p=0.0, **kw):
        self.put(bus, beat, inst(hz(nm(m)), self.b2s(dur_beats), v, **kw), p)
    def kick(self, beat, **kw): self.kicks.append(beat); self.put('drums', beat, d_kick(**kw))
    def fold(self, x):
        L = self.L; y = x[:, :L].copy(); k = L
        while k < x.shape[1]:
            seg = x[:, k:k + L]; y[:, :seg.shape[1]] += seg; k += L
        return y
    def sidechain(self, depth=.6, rel=.16):
        g = np.ones(self.L); idx = np.arange(self.L)
        for b in set(self.kicks):
            s0 = sec(self.b2s(b)) % self.L; dtc = ((idx - s0) % self.L) / SR
            g = np.minimum(g, 1 - depth * np.exp(-dtc / rel))
        return g

def circ_conv(x, ir, L):
    y = np.stack([ss.fftconvolve(x[c], ir[c]) for c in range(2)])
    out = y[:, :L].copy(); k = L
    while k < y.shape[1]: seg = y[:, k:k + L]; out[:, :seg.shape[1]] += seg; k += L
    return out
_irs = {}
def reverb_ir(decay=2.2, bright=6000, pre=.018, size=1.0):
    key = (decay, bright, pre)
    if key in _irs: return _irs[key]
    n = sec(decay * 1.3); t = tt(n); ir = np.zeros((2, n))
    for c in range(2):
        x = noise(n); lo = lp(x, bright * .25); hi = lp(x, bright)
        mix = hi * np.exp(-t / (decay * .25)) + lo * (1 - np.exp(-t / (decay * .25)))
        ir[c] = mix * np.exp(-6.9 * t / decay)
    ir = np.concatenate([np.zeros((2, sec(pre))), ir], axis=1)
    ir /= np.sqrt((ir ** 2).sum() / 2) * 1.0
    _irs[key] = ir; return ir
def delay(x, L, d_sec, fb=.35, n=6, pingpong=True):
    D = sec(d_sec); y = np.zeros_like(x)
    for k in range(1, n + 1):
        sh = np.roll(x, k * D, axis=1) * fb ** k
        if pingpong and k % 2: sh = sh[::-1]
        y += sh
    return y

# 每一種聲部的目標音量（dB RMS）：自動把各聲部調到平衡的比例，旋律在前、鼓不會蓋過一切
TARGET = {'drums': -19, 'bass': -21, 'lead': -22, 'lead2': -29, 'pad': -28, 'choir': -27, 'keys': -24, 'arp': -28, 'mar': -24, 'bell': -25, 'cel': -26,
          'stab': -28, 'brass': -25, 'str': -26, 'snare': -24, 'clap': -25, 'hats': -35, 'metal': -30, 'toms': -27, 'fx': -32, 'glitch': -36, 'siren': -34,
          'piano': -28, 'drone': -20}
def mixdown(S, spec, master_gain=1.0):
    """spec: {bus: dict(gain, rev, rev_decay, delay, sc, hp, lp, width)}"""
    L = S.L; out = np.zeros((2, L)); wet_sum = np.zeros((2, L))
    sc = S.sidechain() if S.kicks else np.ones(L)
    for b, x in S.bus.items():
        o = spec.get(b, {}); y = S.fold(x)
        if o.get('hp'): y = hp(y, o['hp'])
        if o.get('lp'): y = lp(y, o['lp'])
        if o.get('delay'):
            d, fb = o['delay']; y = y + delay(y, L, d * S.spb, fb) * o.get('delay_mix', .35)
        if o.get('sc'): y = y * (1 - o['sc'] * (1 - sc))
        r = np.sqrt(np.mean(y ** 2)) + 1e-12
        y = y * (10 ** ((o.get('tgt', TARGET.get(b, -26))) / 20) / r if b in TARGET or 'tgt' in o else o.get('gain', 1.0))
        if os.environ.get('MIXDBG'): print('   ', b, round(20 * np.log10(np.sqrt(np.mean(y ** 2)) + 1e-12), 1))
        out += y
        if o.get('rev'): wet_sum += y * o['rev']
    if np.abs(wet_sum).max() > 0:
        ir = reverb_ir(spec.get('_rev_decay', 2.2), spec.get('_rev_bright', 6000))
        out += circ_conv(hp(wet_sum, 180), ir, L) * .5
    out = hp(out, 35)
    out = out - .55 * lp(out, 110) + .3 * hp(out, 3500)   # 少一點低頻、多一點亮度（筆電喇叭也聽得清楚旋律）
    # 主控：簡單的壓縮（環狀處理，避免接縫）＋柔和削峰
    lvl = np.sqrt(np.maximum(lp(np.tile(np.mean(out ** 2, axis=0), 3), 8), 0))[L:2 * L]
    thr = 10 ** (-14 / 20); g = np.where(lvl > thr, (thr / np.maximum(lvl, 1e-9)) ** (1 - 1 / 2.5), 1.0)
    out = out * g * master_gain
    rms = np.sqrt(np.mean(out ** 2)); out = out * (10 ** (-17 / 20) / max(rms, 1e-9))
    out = np.tanh(out * 1.15) / 1.15
    pk = np.abs(out).max();
    if pk > .95: out *= .95 / pk
    return out

def write_loop(S, x, name):
    L = S.L; p = sec(PAD)
    full = np.concatenate([x[:, L - p:], x, x[:, :p]], axis=1)
    write_mp3(full, name, 128)
    return {'file': f'audio/{name}.mp3', 'loopStart': PAD, 'loopEnd': PAD + L / SR, 'bpm': S.bpm}
def write_mp3(x, name, kbps=128, mono=False):
    os.makedirs(OUT, exist_ok=True)
    x = np.asarray(x); x = x[None] if x.ndim == 1 else x
    if mono and x.shape[0] == 2: x = x.mean(0, keepdims=True)
    pcm = (np.clip(x.T, -1, 1) * 32767).astype('<i2').tobytes()
    ch = x.shape[0]
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-c:a', 'libmp3lame', '-b:a', f'{kbps}k', os.path.join(OUT, name + '.mp3')], input=pcm, check=True)

# ---------------- 和弦工具 ----------------
QUAL = {'': (0, 4, 7), 'm': (0, 3, 7), '7': (0, 4, 7, 10), 'm7': (0, 3, 7, 10), 'maj7': (0, 4, 7, 11), 'sus2': (0, 2, 7), 'dim': (0, 3, 6)}
def chord_parse(c):
    root = c[:2] if len(c) > 1 and c[1] in '#b' else c[:1]; return NOTE[root], QUAL[c[len(root):]]
def voicing(c, lo=55, hi=72):
    r, q = chord_parse(c); best = None
    for base in range(lo - 12, hi):
        if base % 12 != r: continue
        for inv in range(len(q)):
            ns = sorted(base + iv + (12 if k < inv else 0) for k, iv in enumerate(q))
            if ns[0] >= lo and ns[-1] <= hi:
                sc = abs(np.mean(ns) - (lo + hi) / 2)
                if best is None or sc < best[0]: best = (sc, ns)
    return best[1]
def root(c, octv=2): r, _ = chord_parse(c); return 12 * (octv + 1) + r
def tones(c, base=60, n=4):   # 由下往上的和弦音（琶音用）
    r, q = chord_parse(c); out = []; o = 0
    while len(out) < n:
        for iv in q:
            m = base - (base % 12) + r + iv + o
            if m >= base and len(out) < n: out.append(m)
        o += 12
    return out
def mel(S, bus, inst, start_beat, notes, v=1.0, p=0.0, legato=.92, **kw):
    b = start_beat
    for m, d in notes:
        if m is not None: S.note(bus, inst, b, d * legato, m, v, p, **kw)
        b += d
    return b
def parse_mel(s):
    """'E5:1.5 D5:.5 -:1' → [(E5,1.5),(D5,.5),(None,1)]"""
    out = []
    for tok in s.split():
        n, d = tok.split(':'); out.append((None if n == '-' else n, float(d)))
    return out

# ================== 曲子 ==================
def song_home():   # 主頁：A 小調、合成器波浪風，溫暖但有一點期待
    S = Song('home', 100, 16)
    prog = ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'E7']
    lead = parse_mel('E5:1.5 D5:.5 C5:1 A4:1  C5:1.5 A4:.5 F4:1 A4:1  G4:1 C5:1 E5:1.5 D5:.5  D5:2 B4:1 G4:1 '
                     'E5:1.5 D5:.5 C5:1 E5:1  F5:1.5 E5:.5 C5:1 A4:1  G5:1 E5:1 C5:1 E5:1  D5:1 B4:1 G#4:1 B4:1')
    for bar in range(16):
        c = prog[bar % 8]; b0 = bar * 4; full = bar >= 8
        for k, m in enumerate(voicing(c, 57, 72)):
            S.note('keys', i_epiano, b0, 1.9, m, .8, p=(-.3, 0, .3, .1)[k % 4]); S.note('keys', i_epiano, b0 + 2.5, 1.4, m, .55, p=(-.3, 0, .3, .1)[k % 4])
        for k, m in enumerate(voicing(c, 52, 67)): S.note('pad', i_pad, b0, 4, m, .55, p=(-.6, .6, 0, .3)[k % 4], cut=1600, a=.4)
        ar = tones(c, 64, 4) + tones(c, 76, 2)
        seq = [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 1, 3, 2, 4, 5, 4]
        for s in range(16): S.note('arp', i_pluck, b0 + s * .25, .2, ar[seq[s] % len(ar)], .5 + .2 * (s % 4 == 0), p=.5 * np.sin(s * .7), decay=.14, bright=.7)
        rt = root(c, 2)
        for e in range(8): S.note('bass', i_bass, b0 + e * .5, .4, rt + (12 if e in (3, 7) else 0), .9 if e % 2 == 0 else .7, cut=500)
        for q in range(4):
            if q in (0, 2) or (q == 3 and bar % 2): S.kick(b0 + q + (.5 if q == 3 else 0), v=.9)
            if q in (1, 3) and bar >= 2: S.put('snare', b0 + q, d_snare(.9, tone=200, decay=.25))
            S.put('drums', b0 + q + .5, d_hat(.5)); S.put('drums', b0 + q, d_hat(.25))
        if bar % 8 == 7: S.put('fx', b0 + 2, fx_riser(S.b2s(2), .5))
        if bar % 8 == 0: S.put('fx', b0, d_crash(.5))
    mel(S, 'lead', i_lead, 32, lead, .8, 0, kind='square', vib=.007, cut=3000)
    mel(S, 'lead2', i_bell, 32, [(nm(m) + 12 if m else None, d) for m, d in lead], .25, .3, legato=1, ratio=2, idx=1.5, decay=.6)
    spec = {'keys': dict(gain=1.12, rev=.35, sc=.3), 'pad': dict(gain=0.7, rev=.5, sc=.6), 'arp': dict(gain=0.63, delay=(.75, .35), rev=.3, sc=.4, hp=300),
            'bass': dict(gain=0.77, sc=.45), 'drums': dict(gain=0.72), 'snare': dict(gain=0.8, rev=.6), 'lead': dict(gain=0.84, rev=.4, delay=(.75, .3), delay_mix=.25),
            'lead2': dict(gain=0.7, rev=.5), 'fx': dict(gain=0.6, rev=.4), '_rev_decay': 2.6}
    return S, mixdown(S, spec)

def song_tutorial():   # 教學：C 大調、輕快的木琴
    S = Song('tutorial', 112, 16)
    prog = ['C', 'G', 'Am', 'F'] * 3 + ['C', 'G', 'Am', 'F']
    lead = parse_mel('E5:.5 G5:.5 C6:1 B5:.5 G5:.5 E5:1  D5:1 G5:1 B5:.5 A5:.5 G5:1  C6:1 A5:.5 E5:.5 A5:1 C6:1  A5:1.5 G5:.5 F5:1 C5:1 '
                     'E5:.5 G5:.5 C6:1 D6:.5 C6:.5 G5:1  B5:1 D6:1 B5:.5 A5:.5 G5:1  A5:1 C6:.5 B5:.5 A5:1 E5:1  F5:1 A5:1 B5:1 D6:1')
    for bar in range(16):
        c = prog[bar]; b0 = bar * 4
        ar = tones(c, 60, 3) + tones(c, 72, 3)
        for s in range(8):
            if s in (0, 3, 4, 6, 7): S.note('mar', i_marimba, b0 + s * .5, .4, ar[(s * 2 + bar) % len(ar)], .8 if s % 2 == 0 else .55, p=-.3 + .6 * (s % 2))
        for m in voicing(c, 55, 69): S.note('pad', i_pad, b0, 4, m, .35, cut=1400, a=.3, voices=3)
        rt = root(c, 2)
        for e, (o, l) in enumerate([(0, .4), (1, .3), (1.5, .3), (2.5, .4), (3, .3)]): S.note('bass', i_bass, b0 + o, l, rt + (7 if e == 3 else 0), .85, cut=700, kind='square')
        for q in range(4):
            S.kick(b0 + q, v=.75, f0=130, decay=.3)
            if q in (1, 3): S.put('clap', b0 + q, d_clap(.8))
        for s in range(16): S.put('drums', b0 + s * .25, d_shaker(.6 if s % 2 else .35))
    mel(S, 'lead', i_whistle, 32, lead, .9)
    spec = {'mar': dict(gain=1.12, rev=.25), 'pad': dict(gain=0.7, rev=.4, sc=.5), 'bass': dict(gain=0.68, sc=.3), 'drums': dict(gain=0.68), 'clap': dict(gain=0.7, rev=.35),
            'lead': dict(gain=0.91, rev=.35, delay=(.5, .25), delay_mix=.2), '_rev_decay': 1.8}
    return S, mixdown(S, spec)

def song_factory():   # 第 1 章：E 小調、工業感、四四拍一路往前衝
    S = Song('factory', 128, 32)
    progA = ['Em', 'Em', 'C', 'D']; progC = ['Am', 'Am', 'C', 'B']
    lead = parse_mel('E5:.75 E5:.25 G5:.5 E5:.5 B5:1 A5:.5 G5:.5  F#5:1 G5:.5 F#5:.5 E5:1 B4:1  E5:.75 E5:.25 G5:.5 E5:.5 C6:1 B5:.5 G5:.5  A5:1 F#5:1 D5:1 F#5:.5 A5:.5 '
                     'E5:.75 E5:.25 G5:.5 E5:.5 B5:1 A5:.5 G5:.5  F#5:1 G5:.5 A5:.5 B5:1 G5:1  E5:.75 E5:.25 G5:.5 E5:.5 C6:1 B5:.5 G5:.5  A5:1 F#5:1 D5:.5 E5:.5 F#5:1')
    for bar in range(32):
        sect = bar // 8; c = (progC if sect == 2 else progA)[bar % 4]; b0 = bar * 4
        brk = sect == 2 and bar % 8 < 4
        rt = root(c, 1) + 12
        # 低音：十六分音符推進（失真）
        pat = [1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 0]
        for s in range(16):
            if pat[s] and not (brk and s % 4): S.note('bass', i_bass, b0 + s * .25, .2, rt + (12 if s in (6, 14) else 0), .95 if s % 4 == 0 else .75, cut=650, drive=2.5, decay=.08)
        for q in range(4):
            if not brk: S.kick(b0 + q, v=1.0, f0=160, decay=.32)
            if q in (1, 3) and not brk: S.put('snare', b0 + q, mix(d_snare(.9, tone=180, decay=.2), d_clap(.5)))
            S.put('hats', b0 + q + .5, d_hat(.65)); S.put('hats', b0 + q + .25, d_hat(.25)); S.put('hats', b0 + q + .75, d_hat(.3))
        S.put('metal', b0 + 3.5, d_clang(.6, f=310, decay=.4), p=.4)
        if bar % 2 == 0: S.put('metal', b0, d_clang(.7, f=95, decay=.9), p=-.3)
        if sect >= 1:
            for e in range(8):
                if e % 2 == 1: [S.note('stab', i_stab, b0 + e * .5, .2, m, .6, p=(-.4, .4, 0)[k % 3]) for k, m in enumerate(voicing(c, 55, 70))]
        if sect == 2:
            ar = tones(c, 64, 4) + tones(c, 76, 3)
            for s in range(16): S.note('arp', i_pluck, b0 + s * .25, .2, ar[[0, 2, 4, 1, 3, 5, 2, 6][s % 8] % len(ar)], .6, p=.5 * np.sin(s), decay=.1, bright=.9)
            for m in voicing(c, 52, 67): S.note('pad', i_pad, b0, 4, m, .55, cut=1800)
            if bar == 23:
                for s in range(16): S.put('snare', b0 + s * .25, d_snare(.25 + s / 22, tone=190, decay=.08))
                S.put('fx', b0, fx_riser(S.b2s(4), .7))
        if bar % 8 == 0: S.put('fx', b0, d_crash(.7))
    mel(S, 'lead', i_lead, 32, lead, .85, kind='saw', vib=.005, cut=3800)
    mel(S, 'lead', i_lead, 96, lead, .85, kind='saw', vib=.005, cut=3800)
    mel(S, 'lead2', i_lead, 96, [(nm(m) - 12 if m else None, d) for m, d in lead], .4, kind='square', cut=2000)
    # 警報：兩音交替的鳴笛（低音量，增加緊張）
    for bar in (0, 1, 2, 3):
        for h in range(2): S.note('siren', i_lead, bar * 4 + h * 2, 1.9, ('B4', 'E5')[h], .35, kind='square', vib=.0, cut=2500)
    spec = {'bass': dict(gain=0.72, sc=.5), 'drums': dict(gain=0.77), 'snare': dict(gain=0.75, rev=.3), 'hats': dict(gain=0.55, hp=5000), 'metal': dict(gain=0.55, rev=.4),
            'stab': dict(gain=0.7, rev=.25, sc=.5, delay=(.75, .25), delay_mix=.2), 'arp': dict(gain=0.63, delay=(.75, .3), sc=.4), 'pad': dict(gain=0.63, rev=.5, sc=.6),
            'lead': dict(gain=0.77, rev=.3, delay=(.75, .25), delay_mix=.2), 'lead2': dict(gain=0.49), 'siren': dict(gain=0.35, rev=.5), 'fx': dict(gain=0.55, rev=.3), '_rev_decay': 2.0}
    return S, mixdown(S, spec)

def song_datacenter():   # 第 2 章：D 小調、賽博風琶音、越來越熱
    S = Song('datacenter', 132, 32)
    progA = ['Dm', 'Dm', 'Bb', 'Bb', 'F', 'F', 'C', 'C']; progC = ['Gm', 'Gm', 'Bb', 'Bb', 'Dm', 'Dm', 'A', 'A']
    lead = parse_mel('D5:.5 F5:.5 A5:1 G5:.5 F5:.5 E5:.5 F5:.5  D5:2 C5:1 A4:1  D5:.5 F5:.5 Bb5:1 A5:.5 F5:.5 D5:1  C5:1 D5:1 F5:2 '
                     'C5:.5 F5:.5 A5:1 G5:.5 F5:.5 C5:1  A4:2 C5:1 F5:1  E5:.5 G5:.5 C6:1 Bb5:.5 G5:.5 E5:1  G5:1 E5:1 D5:1 E5:1')
    R = np.random.default_rng(3)
    for bar in range(32):
        sect = bar // 8; c = (progC if sect == 2 else progA)[bar % 8]; b0 = bar * 4
        ar = tones(c, 62, 4) + tones(c, 74, 4)
        seq = [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 6, 4, 1, 3, 7, 5]
        for s in range(16): S.note('arp', i_pluck, b0 + s * .25, .18, ar[seq[s] % len(ar)], .5 + .25 * (s % 4 == 0), p=.6 * np.sin(s * 1.3), decay=.09 + .03 * (sect == 3), bright=.6 + .4 * (bar % 8) / 7)
        rt = root(c, 1) + 12
        for o, l in [(0, .7), (.75, .2), (1.5, .4), (2, .7), (2.75, .2), (3.5, .4)]: S.note('bass', i_reese, b0 + o, l, rt, .9, cut=800)
        for m in voicing(c, 53, 69): S.note('pad', i_pad, b0, 4, m, .5, cut=2600, voices=4)
        for q, k in enumerate([1, 0, 1, 0]):
            if k or (q == 2): S.kick(b0 + q, v=1, f0=170, decay=.3)
        S.kick(b0 + 2.5, v=.7, f0=170, decay=.25)
        for q in (1, 3): S.put('snare', b0 + q, d_snare(.95, tone=210, decay=.16, bright=1.2))
        for s in range(16): S.put('hats', b0 + s * .25, d_hat(.5 if s % 2 else .25, open_=(s == 14)))
        for _ in range(3):   # 資料雜訊：隨機的小嗶聲
            s = R.integers(0, 16); S.put('glitch', b0 + s * .25, d_blip(hz(R.choice([84, 88, 91, 96])), .6, .04), p=R.uniform(-.8, .8))
        if bar % 8 == 7: S.put('fx', b0, fx_riser(S.b2s(4), .55))
        if bar % 8 == 0: S.put('fx', b0, d_crash(.6))
    mel(S, 'lead', i_lead, 32, lead, .8, kind='square', vib=.005, cut=3500)
    mel(S, 'lead', i_lead, 96, lead, .8, kind='saw', vib=.005, cut=4200)
    spec = {'arp': dict(gain=0.7, delay=(.75, .35), sc=.35, hp=250, rev=.15), 'bass': dict(gain=0.68, sc=.55), 'pad': dict(gain=0.49, rev=.5, sc=.7), 'drums': dict(gain=0.77),
            'snare': dict(gain=0.75, rev=.3), 'hats': dict(gain=0.45, hp=6000), 'glitch': dict(gain=0.45, delay=(.5, .3), delay_mix=.3), 'lead': dict(gain=0.7, rev=.35, delay=(.75, .3), delay_mix=.25),
            'fx': dict(gain=0.5, rev=.3), '_rev_decay': 2.2}
    return S, mixdown(S, spec)

def song_fab():   # 第 3 章：F# 小調、無塵室、冷冷的鐘琴與人聲
    S = Song('fab', 124, 32)
    progA = ['F#m', 'F#m', 'D', 'D', 'A', 'A', 'E', 'E']; progC = ['Bm', 'Bm', 'D', 'D', 'F#m', 'F#m', 'C#', 'C#']
    lead = parse_mel('C#6:2 A5:1 F#5:1  E5:1.5 F#5:.5 A5:2  F#5:2 A5:1 D6:1  C#6:1.5 A5:.5 F#5:2  E6:2 C#6:1 A5:1  B5:1.5 C#6:.5 E6:2  B5:2 G#5:1 E5:1  F#5:1 G#5:1 B5:2')
    for bar in range(32):
        sect = bar // 8; c = (progC if sect == 2 else progA)[bar % 8]; b0 = bar * 4
        ar = tones(c, 66, 3) + tones(c, 78, 2)
        for k, o in enumerate([0, .75, 1.5, 2, 2.75, 3.5]): S.note('bell', i_marimba, b0 + o, .5, ar[(k + bar) % len(ar)], .7, p=(-.5, .5)[k % 2])
        for m in voicing(c, 54, 69): S.note('choir', i_choir, b0, 4, m, .55, vowel='o' if sect % 2 else 'a')
        rt = root(c, 1) + 12
        for o, l in [(0, 1.4), (1.75, .25), (2.5, 1.3)]: S.note('bass', i_sub, b0 + o, l, rt, .95)
        if not (sect == 2 and bar % 8 < 2):
            S.kick(b0, v=1, f0=140, decay=.4); S.kick(b0 + 2.5, v=.8, f0=140, decay=.35)
            if bar % 2: S.kick(b0 + 1.75, v=.6, f0=140, decay=.3)
        for q in (1, 3): S.put('snare', b0 + q, mix(d_rim(.9), d_snare(.4, tone=240, decay=.1, bright=1.3)))
        for s in range(16): S.put('hats', b0 + s * .25, d_hat(.45 if s % 4 == 2 else .2))
        if bar % 4 == 0: S.put('fx', b0, fx_sweep_down(S.b2s(4), .35), p=-.4)
        if bar % 8 == 0: S.put('fx', b0, d_crash(.45))
        if bar % 8 == 7: S.put('fx', b0, fx_riser(S.b2s(4), .5))
    mel(S, 'lead', i_bell, 32, lead, .9, legato=1, ratio=3.5, idx=2.5, decay=1.0)
    mel(S, 'lead', i_bell, 96, lead, .9, legato=1, ratio=3.5, idx=2.5, decay=1.0)
    mel(S, 'lead2', i_lead, 96, lead, .45, kind='saw', vib=.004, cut=2500)
    spec = {'bell': dict(gain=0.84, rev=.35, delay=(.75, .3), delay_mix=.25, sc=.2), 'choir': dict(gain=0.77, rev=.6, sc=.5), 'bass': dict(gain=0.72, sc=.4), 'drums': dict(gain=0.77),
            'snare': dict(gain=0.65, rev=.35), 'hats': dict(gain=0.45, hp=6000), 'fx': dict(gain=0.45, rev=.4), 'lead': dict(gain=0.77, rev=.55), 'lead2': dict(gain=0.49, rev=.4), '_rev_decay': 3.0}
    return S, mixdown(S, spec)

def song_port():   # 第 4 章：C 小調、暴風雨的史詩感（鼓、弦樂、銅管）
    S = Song('port', 140, 32)
    progA = ['Cm', 'Cm', 'Ab', 'Ab', 'Eb', 'Eb', 'Bb', 'Bb']; progC = ['Fm', 'Fm', 'Ab', 'Ab', 'Cm', 'Cm', 'G', 'G']
    lead = parse_mel('G5:1.5 Eb5:.5 C5:1 G5:1  Ab5:1 G5:1 F5:1 Eb5:1  C6:1.5 Ab5:.5 Eb5:1 C6:1  Bb5:1 Ab5:1 G5:1 Eb5:1  G5:1.5 Bb5:.5 Eb6:2  D6:1 C6:1 Bb5:1 G5:1  F5:1.5 D5:.5 Bb4:1 D5:1  F5:1 Bb5:1 D6:2')
    for bar in range(32):
        sect = bar // 8; c = (progC if sect == 2 else progA)[bar % 8]; b0 = bar * 4
        rt = root(c, 2); v5 = rt + 7
        for e in range(8): S.note('str', i_strings_stacc, b0 + e * .5, .4, [rt + 12, rt + 12, v5 + 12, rt + 24][e % 4], .75 if e % 2 == 0 else .6, p=(-.4, .4)[e % 2])
        for o in (0, 1.5, 3):
            if sect != 2 or o == 0: [S.note('brass', i_brass, b0 + o, .9 if o < 3 else .7, m, .6, p=(-.3, .3, 0)[k % 3]) for k, m in enumerate(voicing(c, 55, 70))]
        for m in voicing(c, 48, 62): S.note('choir', i_choir, b0, 4, m, .5, vowel='a')
        for o, l in [(0, 1.4), (1.5, 1.4), (3, .9)]: S.note('bass', i_bass, b0 + o, l, root(c, 2), .9, cut=600, kind='saw')
        S.kick(b0, v=1.1, f0=120, decay=.5, drive=2); S.kick(b0 + 1.5, v=.8, f0=120, decay=.4); S.kick(b0 + 2.75, v=.7, f0=120, decay=.35)
        for q in (1, 3): S.put('snare', b0 + q, d_snare(1, tone=170, decay=.3))
        for s in range(8): S.put('hats', b0 + s * .5, d_hat(.4))
        if bar % 2 == 1: [S.put('toms', b0 + 3 + k * .25, d_tom(.6 + .1 * k, f=150 - k * 25), p=.4 - k * .25) for k in range(4)]
        if bar % 8 == 0: S.put('fx', b0, d_crash(.8, 2.4))
        if bar % 8 == 4: S.put('fx', b0, lp(noise(sec(6)), 300) * np.exp(-tt(sec(6)) / 1.6) * .5, p=-.5)   # 遠方的雷
    mel(S, 'lead', i_lead, 32, lead, .9, kind='saw', vib=.008, cut=4500)
    mel(S, 'lead', i_lead, 96, lead, .9, kind='saw', vib=.008, cut=4500)
    mel(S, 'lead2', i_brass, 96, [(nm(m) - 12 if m else None, d) for m, d in lead], .55)
    spec = {'str': dict(gain=0.84, rev=.4, sc=.3), 'brass': dict(gain=0.7, rev=.45, sc=.35), 'choir': dict(gain=0.63, rev=.6, sc=.4), 'bass': dict(gain=0.68, sc=.35), 'drums': dict(gain=0.85),
            'snare': dict(gain=0.8, rev=.6), 'hats': dict(gain=0.35, hp=6000), 'toms': dict(gain=0.65, rev=.5), 'fx': dict(gain=0.55, rev=.5),
            'lead': dict(gain=0.77, rev=.5, delay=(.75, .25), delay_mix=.2), 'lead2': dict(gain=0.49, rev=.5), '_rev_decay': 3.2}
    return S, mixdown(S, spec)

def song_boss():   # 第 5 章魔王：B 小調、Phrygian 的不安（C 大和弦）、合唱
    S = Song('boss', 136, 32)
    progA = ['Bm', 'G', 'Bm', 'C']; progC = ['Em', 'Em', 'G', 'G', 'Bm', 'Bm', 'F#', 'F#']
    lead = parse_mel('F#5:.5 F#5:.5 B5:1 A5:.5 F#5:.5 D5:1  D5:.5 G5:.5 B5:1 A5:.5 G5:.5 D5:1  F#5:.5 F#5:.5 B5:1 C#6:.5 D6:.5 B5:1  C6:1 G5:1 E5:1 C5:1')
    R = np.random.default_rng(11)
    for bar in range(32):
        sect = bar // 8; c = progC[bar % 8] if sect == 2 else progA[bar % 4]; b0 = bar * 4
        rt = root(c, 1) + 12
        for s in range(16):
            if s not in (3, 11): S.note('bass', i_bass, b0 + s * .25, .2, rt + (12 if s in (7, 15) else 0), .9 if s % 4 == 0 else .7, cut=750, drive=3, decay=.06)
        for m in voicing(c, 50, 66): S.note('choir', i_choir, b0, 4, m, .6, vowel='a' if sect != 1 else 'o')
        for q in range(4): S.kick(b0 + q, v=1.1, f0=170, decay=.3, drive=2.4)
        S.kick(b0 + 3.75, v=.6, f0=170, decay=.2)
        for q in (1, 3): S.put('snare', b0 + q, mix(d_snare(1, tone=200, decay=.22, bright=1.2), d_clap(.5)))
        for s in range(16): S.put('hats', b0 + s * .25, d_hat(.5 if s % 2 else .25, open_=s == 6))
        if sect >= 1:
            ar = tones(c, 71, 3) + tones(c, 83, 2)
            for s in range(16): S.note('arp', i_pluck, b0 + s * .25, .15, ar[[0, 1, 2, 3, 4, 3, 2, 1][s % 8] % len(ar)], .55, p=.6 * np.sin(s * 1.7), decay=.08, bright=1)
        if bar % 4 == 3:   # 卡頓的數位雜訊
            for k in range(6): S.put('glitch', b0 + 3 + k * .125, d_blip(hz(R.choice([95, 98, 100, 103])), .7, .05), p=R.uniform(-.7, .7))
        if bar % 8 == 0: S.put('fx', b0, mix(d_crash(.8), d_clang(.8, f=70, decay=1.4)))
        if bar % 8 == 7: S.put('fx', b0, fx_riser(S.b2s(4), .7))
    for st in (32, 48, 96, 112): mel(S, 'lead', i_lead, st, lead, .85, kind='saw', vib=.006, cut=4800)
    for st in (96, 112): mel(S, 'lead2', i_lead, st, [(nm(m) - 12 if m else None, d) for m, d in lead], .5, kind='square', cut=2200)
    spec = {'bass': dict(gain=0.72, sc=.5), 'choir': dict(gain=0.7, rev=.6, sc=.5), 'drums': dict(gain=0.85), 'snare': dict(gain=0.8, rev=.35), 'hats': dict(gain=0.45, hp=6000),
            'arp': dict(gain=0.63, delay=(.75, .3), sc=.4), 'glitch': dict(gain=0.5, delay=(.5, .3)), 'fx': dict(gain=0.6, rev=.4), 'lead': dict(gain=0.77, rev=.4, delay=(.75, .25), delay_mix=.2),
            'lead2': dict(gain=0.49), '_rev_decay': 2.4}
    return S, mixdown(S, spec)

def song_gacha():   # 抽卡機：Eb 大調、夢幻的鋼片琴
    S = Song('gacha', 96, 16)
    prog = ['Ebmaj7', 'Cm7', 'Abmaj7', 'Bb'] * 4
    mot = parse_mel('G5:1 Bb5:1 D6:2  Eb6:1 D6:.5 C6:.5 G5:2  C6:1 Eb6:1 G6:2  F6:1 D6:1 Bb5:1 F5:1')
    for bar in range(16):
        c = prog[bar]; b0 = bar * 4
        ar = tones(c, 72, 4) + tones(c, 84, 3)
        for s in range(16): S.note('cel', i_bell, b0 + s * .25, .2, ar[[0, 2, 1, 3, 2, 4, 3, 5][s % 8] % len(ar)], .35 + .15 * (s % 4 == 0), p=.7 * np.sin(s * .9), ratio=4, idx=1.2, decay=.5)
        for m in voicing(c, 53, 70): S.note('pad', i_pad, b0, 4, m, .5, cut=1400, a=1.0, r=2, voices=4)
        S.note('bass', i_sub, b0, 3.5, root(c, 2), .9)
        S.kick(b0, v=.7, f0=120, decay=.45); S.kick(b0 + 2.5, v=.5, f0=120, decay=.4)
        for q in (1, 3): S.put('drums', b0 + q, d_rim(.6))
        for s in range(8): S.put('drums', b0 + s * .5, d_shaker(.5))
    mel(S, 'lead', i_bell, 32, mot, .8, legato=1, ratio=2, idx=1.8, decay=1.4); mel(S, 'lead', i_bell, 48, mot, .8, legato=1, ratio=2, idx=1.8, decay=1.4)
    spec = {'cel': dict(gain=0.77, rev=.5, delay=(.75, .35)), 'pad': dict(gain=0.7, rev=.6, sc=.4), 'bass': dict(gain=0.59, sc=.3), 'drums': dict(gain=0.55, rev=.3), 'lead': dict(gain=0.77, rev=.6), '_rev_decay': 3.4}
    return S, mixdown(S, spec)

def song_backrooms():   # 後室：沒有節拍的嗡嗡聲、遠方的走音鋼琴
    S = Song('backrooms', 60, 8)   # 32 秒
    n = S.L + sec(TAIL); t = tt(n)
    hum = (np.sin(2 * np.pi * 60 * t) * .4 + np.sin(2 * np.pi * 120 * t) * .3 + np.sin(2 * np.pi * 180 * t) * .15) * (1 + .1 * np.sin(2 * np.pi * .25 * t))
    buzz = bp(np.sign(np.sin(2 * np.pi * 120 * t)) * .5 + noise(n) * .1, 1500, 5000) * .05 * (1 + .5 * np.sin(2 * np.pi * (1 / 8) * t))
    S.put('drone', 0, (hum * .3 + buzz)[:S.L])
    S.put('drone', 0, np.stack([lp(noise(S.L), 400), lp(noise(S.L), 400)]) * .06)
    for b, m, v in [(2, 'E4', .5), (2.05, 'A#4', .35), (11, 'C5', .4), (11.1, 'F#4', .3), (19, 'D4', .45), (19.05, 'G#4', .35), (26, 'B3', .4), (26.2, 'F4', .3)]:
        S.put('piano', b, i_epiano(hz(nm(m)) * 2 ** (.25 / 12), 3, v), p=rng.uniform(-.6, .6))
    spec = {'drone': dict(gain=1.0), 'piano': dict(gain=0.6, rev=1.0, lp=3000), '_rev_decay': 5.0}
    return S, mixdown(S, spec, .9)

# ---------------- 一次性的音樂（過關、失敗） ----------------
def oneshot(name, build, dur, rev_decay=2.4, rev=.4):
    n = sec(dur + 4); x = np.zeros((2, n))
    for at, sig, p in build():
        st = sec(at); s2 = pan2(sig, p) if sig.ndim == 1 else sig; k = min(s2.shape[1], n - st); x[:, st:st + k] += s2[:, :k]
    ir = reverb_ir(rev_decay, 6000)
    wet = np.stack([ss.fftconvolve(hp(x[c], 200), ir[c])[:n] for c in range(2)])
    y = x + wet * rev; y = hp(y, 45); y = y - .5 * lp(y, 110)
    y = y[:, :sec(dur + 2)]; fade = np.ones(y.shape[1]); fade[-sec(1.2):] = np.linspace(1, 0, sec(1.2)) ** 2; y *= fade
    y = np.tanh(y / max(1e-9, np.abs(y).max()) * 1.3) / np.tanh(1.3) * .9
    write_mp3(y, name, 128); return {'file': f'audio/{name}.mp3'}
def jingle_win():
    ev = []; b = 60 / 140
    for k, m in enumerate(['C5', 'E5', 'G5', 'C6']): ev += [(k * b * .5, i_brass(hz(nm(m)), b * .45, .9), 0), (k * b * .5, i_bell(hz(nm(m) + 12), .3, .5), .3)]
    for m in ['C4', 'E4', 'G4', 'C5', 'E5', 'G5']: ev.append((2 * b, i_brass(hz(nm(m)), 2.2, .7), (nm(m) % 5 - 2) * .2))
    ev += [(2 * b, d_crash(.9, 2.5), 0), (2 * b, d_kick(1), 0), (0, d_snare(.6), 0), (b * .5, d_snare(.6), 0), (b, d_snare(.7), 0), (b * 1.5, d_snare(.8), 0)]
    for k, m in enumerate(['G6', 'C7', 'E7', 'G7']): ev.append((2 * b + .1 + k * .07, i_bell(hz(nm(m)), .3, .4, decay=.8), .5 - k * .3))
    return ev
def jingle_lose():
    ev = []
    for k, m in enumerate(['G4', 'F4', 'Eb4', 'D4']): ev.append((k * .32, i_lead(hz(nm(m)), .3, .8, kind='square', cut=2000), 0))
    for m in ['C3', 'G3', 'C4', 'Eb4']: ev.append((1.3, i_pad(hz(nm(m)), 1.8, .8, a=.05, cut=1200), 0))
    ev += [(1.3, d_kick(1, f0=90, decay=.8), 0), (1.3, fx_sweep_down(1.5, .6), 0)]
    return ev

# ---------------- 音效 ----------------
def sfx_all():
    F = {}
    def put(name, x, kbps=96): F[name] = x
    n = sec(.22); t = tt(n)   # 跳：往上的哨音＋風聲
    fr = 260 + 540 * (1 - np.exp(-t / .05)); ph = np.cumsum(fr) / SR
    put('jump', np.sin(2 * np.pi * ph) * np.exp(-t / .07) * .45 + bp(noise(n), 900, 4000) * np.sin(np.pi * t / t[-1]) * .25)
    n = sec(.18); t = tt(n)   # 落地：低的悶聲
    put('land', sw(70 + 60 * np.exp(-t / .02)) * np.exp(-t / .05) * .8 + lp(noise(n), 900) * np.exp(-t / .015) * .5)
    n = sec(.16); t = tt(n)   # 換道：咻
    put('lane', lp_env(hp(noise(n), 500), t / t[-1], 900, 6000) * np.sin(np.pi * t / t[-1]) ** 1.5 * .55)
    put('gear', np.concatenate([i_bell(hz(91), .06, 1.5, ratio=3.01, idx=1.0, decay=.08)[:sec(.07)], i_bell(hz(96), .25, 1.6, ratio=2.0, idx=.9, decay=.3)]))
    x = np.zeros(sec(.9))
    for k, m in enumerate([84, 88, 91, 96]):
        s = i_bell(hz(m), .2, 1.0, ratio=4, idx=1.5, decay=.35); o = sec(k * .055); x[o:o + len(s)] += s[:len(x) - o]
    put('letter', x)
    put('sync_start', fx_riser(1.0, 1.4, 200, 9000) + np.concatenate([saw(hz(48), sec(1.0)) * np.linspace(0, .2, sec(1.0))]))
    n = sec(.12); t = tt(n); put('sync_ok', square(hz(84), n, glide=(-12, .02)) * np.exp(-t / .05) * .35 + sine(hz(96), n) * np.exp(-t / .06) * .3)
    n = sec(.3); t = tt(n); put('sync_miss', lp(square(hz(40), n, glide=(5, .05)), 900) * np.exp(-t / .12) * .6)
    x = np.zeros(sec(1.6))
    for k, m in enumerate([72, 76, 79, 84]): s = i_bell(hz(m), .8, 1, ratio=2, idx=1.2, decay=.9); o = sec(k * .06); x[o:o + len(s)] += s[:len(x) - o]
    put('sync_done', x)
    n = sec(.8); t = tt(n); put('sync_fail', lp(saw(hz(55), n, glide=(12, .2)), 1200) * np.exp(-t / .3) * .45)
    n = sec(1.6); t = tt(n)   # 變身：風聲＋強力和弦打開
    pw = sum(saw(hz(m), n, cents=c) for m in (36, 43, 48, 55) for c in (-7, 7)) / 8
    put('armor_on', lp_env(pw, np.clip(t / .7, 0, 1), 200, 6000) * env_adsr(n, .05, 1, .8, .5, 1.0) * .7 + fx_riser(1.6, 1.0, 400, 10000)[:n] * np.exp(-t / .9) * 1.5
        + np.concatenate([np.zeros(sec(.6)), i_bell(hz(96), .4, .7, decay=.5)])[:n])
    n = sec(1.0); t = tt(n); put('armor_off', lp(saw(hz(60), n, glide=(-24, .4)), 1500) * np.exp(-t / .35) * .45 + fx_sweep_down(1.0, .8))
    n = sec(.55); t = tt(n)   # 撞碎（裝甲撞到障礙）
    x = lp(noise(n), 3500) * np.exp(-t / .07) * .9 + sw(60 + 80 * np.exp(-t / .03)) * np.exp(-t / .12) * .8
    for k in range(14): o = sec(.03 + rng.uniform(0, .35)); g = bp(noise(sec(.02)), 2000, 9000) * np.exp(-tt(sec(.02)) / .004) * rng.uniform(.2, .6); x[o:o + len(g)] += g[:n - o]
    put('smash', x)
    n = sec(.6); t = tt(n)   # 受傷
    put('hurt', mix(np.tanh((sw(55 + 90 * np.exp(-t / .03)) * np.exp(-t / .15) * 1.2 + lp(noise(n), 2500) * np.exp(-t / .05)) * 2) * .7, d_clang(.6, f=220, decay=.3)[:n] * .8))
    n = sec(2.0); t = tt(n)   # 爆炸
    put('boom', np.tanh((sw(35 + 60 * np.exp(-t / .1)) * np.exp(-t / .5) + lp_env(noise(n), np.exp(-t / .25), 150, 5000) * np.exp(-t / .6) * 1.2) * 1.8) * .8)
    n = sec(1.2); t = tt(n); k = t / t[-1]   # 掉進管子、吊上船
    put('whoosh', lp_env(bp(noise(n), 200, 8000), np.sin(np.pi * k), 300, 5000) * np.sin(np.pi * k) ** 1.5 * .7)
    n = sec(.05); t = tt(n); put('click', (np.sin(2 * np.pi * 1800 * t) * .5 + hp(noise(n), 3000) * .3) * np.exp(-t / .008) * .6)
    n = sec(.14); t = tt(n); put('select', sine(hz(81), n) * np.exp(-t / .05) * .35 + sine(hz(88), n) * np.exp(-np.maximum(t - .05, 0) / .05) * (t > .05) * .35)
    n = sec(.14); t = tt(n); put('back', sine(hz(76), n) * np.exp(-t / .05) * .35 + sine(hz(69), n) * np.exp(-np.maximum(t - .05, 0) / .05) * (t > .05) * .35)
    n = sec(.7); t = tt(n)   # 心跳（快被追上）
    hb = lambda o: np.sin(2 * np.pi * 50 * np.maximum(t - o, 0)) * np.exp(-np.maximum(t - o, 0) / .06) * (t >= o)
    put('heart', lp(hb(0) + hb(.22) * .7, 200) * 1.2)
    n = sec(2.0); t = tt(n)   # 被追上：重擊＋下沉
    put('caught', np.tanh((sw(40 + 80 * np.exp(-t / .05)) * np.exp(-t / .6) + lp(noise(n), 1500) * np.exp(-t / .3)) * 2) * .7 + fx_sweep_down(2.0, .7))
    n = sec(3.5); t = tt(n)   # 雷聲
    rum = lp(noise(n), 260) * (np.exp(-t / 1.2) * (1 + .6 * np.sin(2 * np.pi * 3 * t + 3 * np.sin(2 * np.pi * .7 * t))))
    put('thunder', np.tanh((lp(noise(n), 3000) * np.exp(-t / .08) * .6 + rum * 3)) * .9)
    n = sec(1.4); t = tt(n)   # 警報聲（第 1 章開場、危險）
    put('alarm', square(hz(76), n, pw=.5) * (np.sin(2 * np.pi * 2.5 * t) > 0) * .18 + square(hz(71), n) * (np.sin(2 * np.pi * 2.5 * t) <= 0) * .18)
    n = sec(.4); t = tt(n)   # 東西掉到地上（貨箱、貨櫃）
    put('crash', mix(lp(noise(n), 2500) * np.exp(-t / .06) * .7 + sw(50 + 50 * np.exp(-t / .02)) * np.exp(-t / .1) * .9 * 1, d_clang(.5, f=140, decay=.25)[:n]))
    n = sec(.35); t = tt(n); put('laser', saw(hz(96), n, glide=(-24, .08)) * np.exp(-t / .1) * .3 + hp(noise(n), 4000) * np.exp(-t / .05) * .2)
    n = sec(.9); t = tt(n); put('lift', lp(saw(hz(40), n, glide=(-5, .3)), 400) * np.sin(np.pi * t / t[-1]) * .5 + bp(noise(n), 300, 1500) * .15)
    # 環境音：雨（第 4 章，循環）
    L = sec(6.0); x = np.stack([hp(lp(noise(L), 6000), 400), hp(lp(noise(L), 6000), 400)]) * .12
    for _ in range(260):
        o = rng.integers(0, L); d = bp(noise(sec(.015)), 2500, 9000) * np.exp(-tt(sec(.015)) / .003) * rng.uniform(.05, .25); c = rng.integers(0, 2); k = min(len(d), L - o); x[c, o:o + k] += d[:k]
    x = x * .9
    return F, x

def main():
    only = set(sys.argv[1:])
    man = {'music': {}, 'sfx': {}}
    songs = {'home': song_home, 'tutorial': song_tutorial, 'factory': song_factory, 'datacenter': song_datacenter, 'fab': song_fab, 'port': song_port, 'boss': song_boss, 'gacha': song_gacha, 'backrooms': song_backrooms}
    path = os.path.join(OUT, 'audio.json')
    if os.path.exists(path): man = json.load(open(path))
    for k, fn in songs.items():
        if only and k not in only: continue
        S, x = fn(); man['music'][k] = write_loop(S, x, 'bgm-' + k)
        print(k, f'{S.L / SR:.1f}s', 'rms', round(20 * np.log10(np.sqrt(np.mean(x ** 2))), 1), 'peak', round(float(np.abs(x).max()), 2), flush=True)
    if not only or 'jingles' in only:
        man['music']['win'] = oneshot('bgm-win', jingle_win, 3.0); man['music']['lose'] = oneshot('bgm-lose', jingle_lose, 3.0)
    if not only or 'sfx' in only:
        F, rain = sfx_all()
        for k, x in F.items():
            x = x / max(1e-9, np.abs(x).max()) * .9; write_mp3(np.concatenate([x, np.zeros(sec(.05))]), 'sfx-' + k, 96, mono=True); man['sfx'][k] = f'audio/sfx-{k}.mp3'
        p = sec(PAD); write_mp3(np.concatenate([rain[:, -p:], rain, rain[:, :p]], axis=1), 'amb-rain', 96)
        man['music']['rain'] = {'file': 'audio/amb-rain.mp3', 'loopStart': PAD, 'loopEnd': PAD + rain.shape[1] / SR}
    json.dump(man, open(path, 'w'), indent=1, ensure_ascii=False)

if __name__ == '__main__':
    main()
