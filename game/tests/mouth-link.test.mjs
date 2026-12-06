// Unit tests for the WebSocket client. Run: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {createStableLabelFilter, ClockSync, MouthLink} from '../mouth-link.js';

const feed = (filter, labels) => labels.map((label, seq) => filter.push({label, seq}));

test('filter fires once per held label after minFrames', () => {
  const out = feed(createStableLabelFilter({minFrames: 3}), ['NEUTRAL', 'OPEN', 'OPEN', 'OPEN', 'OPEN', 'OPEN']);
  assert.deepEqual(out.filter(Boolean), [{action: 'jump', label: 'OPEN', firstSeq: 1}]);
  assert.ok(out[3]);   // fires on the third OPEN frame
});

test('filter ignores short blips', () => {
  const out = feed(createStableLabelFilter({minFrames: 3}), ['NEUTRAL', 'OPEN', 'OPEN', 'NEUTRAL', 'OPEN', 'OPEN']);
  assert.equal(out.filter(Boolean).length, 0);
});

test('missing face does not re-arm the same label', () => {
  const out = feed(createStableLabelFilter({minFrames: 2}), ['LEFT', 'LEFT', null, null, 'LEFT', 'LEFT', 'LEFT']);
  assert.equal(out.filter(Boolean).length, 1);
});

test('returning to NEUTRAL re-arms; direct switch fires the new label', () => {
  const out = feed(createStableLabelFilter({minFrames: 2}),
    ['LEFT', 'LEFT', 'NEUTRAL', 'NEUTRAL', 'LEFT', 'LEFT', 'RIGHT', 'RIGHT']);
  assert.deepEqual(out.filter(Boolean).map(f => f.action), ['left', 'left', 'right']);
});

test('minFrames 1 is a plain edge trigger', () => {
  const out = feed(createStableLabelFilter({minFrames: 1}), ['OPEN', 'OPEN', 'NEUTRAL', 'OPEN']);
  assert.deepEqual(out.map(f => f?.action ?? null), ['jump', null, null, 'jump']);
});

test('clock sync uses the smallest round trip', () => {
  const c = new ClockSync();
  c.add(0, 1005, 20);    // rtt 20, offset 995
  c.add(100, 1102, 102); // rtt 2, offset 1001
  c.add(200, 1300, 260); // rtt 60
  assert.equal(c.rtt, 2);
  assert.equal(c.offset, 1001);
  c.add(10, 0, 5);       // negative rtt ignored
  assert.equal(c.samples.length, 3);
});

class FakeSocket {
  static last;
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeSocket.last = this; }
  send(s) { this.sent.push(JSON.parse(s)); }
  close() { this.readyState = 3; this.onclose?.(); }
  open() { this.readyState = 1; this.onopen?.(); }
  deliver(obj) { this.onmessage?.({data: JSON.stringify(obj)}); }
}

function makeLink(overrides = {}) {
  let t = 1000;
  const frames = [], actions = [];
  const link = new MouthLink({
    url: 'ws://test', WebSocketImpl: FakeSocket, now: () => (t += 1),
    raf: cb => frames.push(cb),
    game: () => ({action: a => { actions.push(a); return true; }}),
    filter: createStableLabelFilter({minFrames: 2}), ...overrides,
  });
  return {link, frames, actions};
}

test('link applies actions and acks each prediction after the next frame', () => {
  const {link, frames, actions} = makeLink();
  link.connect();
  const ws = FakeSocket.last;
  ws.open();
  assert.equal(link.status, 'open');
  assert.equal(ws.sent[0].type, 'hello');
  ws.deliver({type: 'pong', t0: 1000, ts: 5000});
  ws.deliver({type: 'prediction', seq: 0, label: 'OPEN', confidence: 0.9, t: {sent: 1}});
  ws.deliver({type: 'prediction', seq: 1, label: 'OPEN', confidence: 0.9, t: {sent: 2}});
  assert.deepEqual(actions, ['jump']);
  assert.equal(frames.length, 1);   // one frame callback for both acks
  frames[0]();
  const acks = ws.sent.filter(m => m.type === 'ack');
  assert.equal(acks.length, 2);
  assert.equal(acks[0].action, null);
  assert.equal(acks[1].action, 'jump');
  assert.equal(acks[1].accepted, true);
  assert.equal(acks[1].first_seq, 0);
  assert.ok(acks[1].recv < acks[1].applied && acks[1].applied < acks[1].frame);
  assert.equal(typeof acks[1].offset, 'number');
  assert.equal(acks[1].min_frames, 2);
  link.close();
  assert.equal(link.status, 'closed');
});

test('link retries after the server goes away', t => {
  t.mock.timers.enable({apis: ['setTimeout', 'setInterval']});
  const {link} = makeLink();
  link.connect();
  const first = FakeSocket.last;
  first.open();
  first.onclose();   // server stopped
  assert.equal(link.status, 'retrying');
  t.mock.timers.tick(500);
  assert.notEqual(FakeSocket.last, first);
  assert.equal(link.status, 'connecting');
  link.close();
});

test('a throwing game does not break the link', () => {
  const {link, frames} = makeLink({game: () => ({action() { throw new Error('boom'); }})});
  const warn = console.warn; console.warn = () => {};
  try {
    link.connect(); FakeSocket.last.open();
    for (let seq = 0; seq < 2; seq++) FakeSocket.last.deliver({type: 'prediction', seq, label: 'LEFT', t: {}});
    frames[0]();
    const ack = FakeSocket.last.sent.filter(m => m.type === 'ack')[1];
    assert.equal(ack.accepted, false);
  } finally { console.warn = warn; link.close(); }
});

test('calibration progress is tracked and calibrate() asks the server', () => {
  const {link, actions} = makeLink();
  link.connect(); const ws = FakeSocket.last; ws.open();
  for (let seq = 0; seq < 3; seq++) ws.deliver({type: 'prediction', seq, label: null, calibration: seq / 3, t: {}});
  assert.equal(link.stats.calibration, 2 / 3);
  assert.deepEqual(actions, []);
  ws.deliver({type: 'prediction', seq: 3, label: 'NEUTRAL', calibration: null, t: {}});
  assert.equal(link.stats.calibration, null);
  link.calibrate();
  assert.equal(ws.sent.at(-1).type, 'calibrate');
  link.close();
});
