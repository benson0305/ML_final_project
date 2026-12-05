// Mouth link: receive mouth-shape predictions from the Python server over WebSocket
// and turn them into game actions through window.mouthWarrior.action().
//
// Off by default. Turn it on with a URL parameter:
//   ?ws                      connect to ws://127.0.0.1:8765
//   ?ws=ws://HOST:PORT       connect elsewhere
//   ?wsN=3                   frames a label must hold before it fires (default 3)
//   ?wsHud=0                 hide the connection badge
//
// The filter below is only a minimal debounce so one held mouth shape gives one action.
// Noise filtering is member C's part: replace it with window.mouthLink.setFilter(filter),
// where filter.push(prediction) returns {action, firstSeq} or null.
//
// Member B's model needs each player's relaxed (NEUTRAL) face as a baseline. The server
// collects it for ~3 s when the camera starts; predictions then carry `calibration`
// progress and no label. window.mouthLink.calibrate() asks for it again (new player).
//
// Every prediction is acknowledged back to the server with browser timestamps
// (received, action applied, first animation frame after it), which the latency
// analysis joins with the server timestamps.

export const DEFAULT_URL = 'ws://127.0.0.1:8765';
export const LABEL_TO_ACTION = {OPEN: 'jump', LEFT: 'left', RIGHT: 'right'};
export const nowMs = () => performance.timeOrigin + performance.now();

// Fire once when a label has been seen minFrames times in a row and differs from the
// last stable label. A missing face (label null) breaks the streak but does not count
// as NEUTRAL, so holding OPEN through a dropout does not jump twice.
export function createStableLabelFilter({minFrames = 3} = {}) {
  let streak = null, count = 0, firstSeq = null, stable = null;
  return {
    minFrames,
    push({label, seq}) {
      if (label == null) { streak = null; count = 0; return null; }
      if (label === streak) count++; else { streak = label; count = 1; firstSeq = seq; }
      if (count < minFrames || label === stable) return null;
      stable = label;
      const action = LABEL_TO_ACTION[label];
      return action ? {action, label, firstSeq} : null;
    },
    reset() { streak = null; count = 0; firstSeq = null; stable = null; },
  };
}

// NTP-style estimate of offset = serverClock - clientClock, taken from the sample with
// the smallest round trip among the most recent ones.
export class ClockSync {
  constructor(size = 16) { this.size = size; this.samples = []; }
  add(t0, ts, t1) {
    const rtt = t1 - t0;
    if (!Number.isFinite(rtt) || rtt < 0 || !Number.isFinite(ts)) return;
    this.samples.push({rtt, offset: ts - (t0 + t1) / 2});
    if (this.samples.length > this.size) this.samples.shift();
  }
  get best() { return this.samples.reduce((b, s) => (b && b.rtt <= s.rtt ? b : s), null); }
  get offset() { return this.best?.offset ?? null; }
  get rtt() { return this.best?.rtt ?? null; }
}

const defaultRaf = cb => (globalThis.requestAnimationFrame ? globalThis.requestAnimationFrame(cb) : setTimeout(cb, 16));

export class MouthLink {
  constructor({url = DEFAULT_URL, filter = createStableLabelFilter(), WebSocketImpl = globalThis.WebSocket,
    game = () => globalThis.mouthWarrior, now = nowMs, raf = defaultRaf, onStatus = () => {}} = {}) {
    Object.assign(this, {url, filter, WebSocketImpl, game, now, raf, onStatus});
    this.clock = new ClockSync();
    this.status = 'idle';
    this.ws = null;
    this.retryMs = 500;
    this.timers = [];
    this.pending = [];
    this.flushScheduled = false;
    this.closedByUser = false;
    this.stats = {received: 0, fired: 0, fps: 0, lastLabel: null, lastConfidence: null, transitMs: null, source: null, calibration: null};
    this._lastRecv = null;
  }

  setFilter(filter) { this.filter = filter; }

  // Ask the server to record a new NEUTRAL baseline (e.g. when another player sits down).
  calibrate() { this._send({type: 'calibrate'}); }

  connect() {
    this.closedByUser = false;
    this._setStatus('connecting');
    let ws;
    try { ws = new this.WebSocketImpl(this.url); } catch (err) { console.warn('[mouth-link]', err); this._retry(); return; }
    this.ws = ws;
    ws.onopen = () => {
      this.retryMs = 500;
      this._setStatus('open');
      this._send({type: 'hello', client: 'game', min_frames: this.filter.minFrames ?? null, user_agent: globalThis.navigator?.userAgent ?? null});
      // A quick burst gives a good clock estimate early; then keep it fresh.
      for (let i = 0; i < 5; i++) this.timers.push(setTimeout(() => this._ping(), i * 60));
      this.timers.push(setInterval(() => this._ping(), 2000));
    };
    ws.onmessage = ev => this._onMessage(ev.data);
    ws.onclose = () => {
      this._clearTimers();
      this.ws = null;
      if (this.closedByUser) { this._setStatus('closed'); return; }
      this._retry();
    };
    ws.onerror = () => {};   // onclose follows and handles the retry
  }

  close() {
    this.closedByUser = true;
    this._clearTimers();
    this.ws?.close();
  }

  _retry() {
    this._setStatus('retrying');
    this.timers.push(setTimeout(() => this.connect(), this.retryMs));
    this.retryMs = Math.min(this.retryMs * 2, 5000);
  }

  _clearTimers() { for (const t of this.timers) { clearTimeout(t); clearInterval(t); } this.timers = []; }

  _setStatus(status) { this.status = status; this.onStatus(this); }

  _send(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }

  _ping() { this._send({type: 'ping', t0: this.now()}); }

  _onMessage(data) {
    const recv = this.now();
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (msg.type === 'pong') { this.clock.add(msg.t0, msg.ts, recv); return; }
    if (msg.type === 'hello') { this.stats.source = msg.source ?? null; this.onStatus(this); return; }
    if (msg.type !== 'prediction') return;

    const s = this.stats;
    s.received++;
    if (this._lastRecv != null) { const dt = recv - this._lastRecv; if (dt > 0) s.fps = s.fps ? s.fps * .9 + (1000 / dt) * .1 : 1000 / dt; }
    this._lastRecv = recv;
    s.lastLabel = msg.label; s.lastConfidence = msg.confidence; s.calibration = msg.calibration ?? null;
    const offset = this.clock.offset;
    if (offset != null && msg.t?.sent != null) s.transitMs = recv + offset - msg.t.sent;

    const fired = this.filter.push(msg);
    let applied = null, accepted = null;
    if (fired) {
      s.fired++;
      try { accepted = !!this.game()?.action(fired.action); } catch (err) { console.warn('[mouth-link]', err); accepted = false; }
      applied = this.now();
    }
    this._queueAck({seq: msg.seq, label: msg.label, recv, applied, action: fired?.action ?? null, accepted, first_seq: fired?.firstSeq ?? null});
  }

  // Acks wait for the next animation frame, so `frame` marks when the first frame that
  // includes the action has been drawn (CPU side; GPU and display scan-out come later).
  _queueAck(ack) {
    this.pending.push(ack);
    if (this.pending.length > 120) { this._flushAcks(null); return; }   // hidden tab: no frames
    if (!this.flushScheduled) { this.flushScheduled = true; this.raf(() => this._flushAcks(this.now())); }
  }

  _flushAcks(frame) {
    this.flushScheduled = false;
    const offset = this.clock.offset, rtt = this.clock.rtt, minFrames = this.filter.minFrames ?? null;
    for (const a of this.pending) this._send({type: 'ack', ...a, frame, offset, rtt, min_frames: minFrames});
    this.pending = [];
  }
}

// Small status badge in the corner; member C can restyle or move it.
function createHud() {
  const el = document.createElement('div');
  el.id = 'mouth-link-hud';
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9999;padding:4px 8px;border-radius:6px;'
    + 'background:rgba(0,0,0,.55);color:#fff;font:12px/1.4 "Segoe UI",sans-serif;pointer-events:none;white-space:nowrap';
  document.body.appendChild(el);
  let last = 0;
  return link => {
    const t = performance.now();
    if (link.status === 'open' && t - last < 250) return;
    last = t;
    const dot = {open: '#3ddc84', connecting: '#ffbe5c', retrying: '#ff5c5c', closed: '#888'}[link.status] ?? '#888';
    const label = {open: '已連線', connecting: '連線中', retrying: '未連線，重試中', closed: '已關閉'}[link.status] ?? link.status;
    const s = link.stats;
    let text = `嘴型連線 <span style="color:${dot}">●</span> ${label}`;
    if (link.status === 'open' && s.calibration != null) {
      text += ` · 校正中：請放鬆、保持自然表情 ${(s.calibration * 100).toFixed(0)}%`;
    } else if (link.status === 'open') {
      text += ` · ${s.fps ? s.fps.toFixed(0) : '–'} fps`;
      if (s.transitMs != null) text += ` · 傳輸 ${s.transitMs.toFixed(1)} ms`;
      text += ` · ${s.lastLabel ?? '沒有臉'}`;
      if (s.lastConfidence != null) text += ` ${(s.lastConfidence * 100).toFixed(0)}%`;
    }
    el.innerHTML = text;
  };
}

if (typeof window !== 'undefined' && typeof location !== 'undefined') {
  const q = new URLSearchParams(location.search);
  if (q.has('ws')) {
    const minFrames = Math.max(1, parseInt(q.get('wsN') ?? '3', 10) || 3);
    const hud = q.get('wsHud') === '0' ? () => {} : createHud();
    const link = new MouthLink({url: q.get('ws') || DEFAULT_URL, filter: createStableLabelFilter({minFrames}), onStatus: hud});
    window.mouthLink = link;
    const tick = () => { hud(link); setTimeout(tick, 250); };
    tick();
    link.connect();
  }
}
