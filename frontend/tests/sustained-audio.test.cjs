const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
function engine() {
  const oscillators = [], curves = [];
  class Context {
    currentTime = 10;
    state = 'running';
    destination = {};
    createOscillator() {
      const stops = [];
      const o = { frequency: { setValueAtTime() {} }, connect() {}, disconnect() {}, addEventListener() {}, start() {}, stop(t) { stops.push(t); }, stops };
      oscillators.push(o); return o;
    }
    createGain() { return { gain: { setValueCurveAtTime(curve, start, duration) { curves.push({ curve, start, duration }); } }, connect() {}, disconnect() {} }; }
  }
  const module = load('src/lib/audioEngine.ts', { window: { AudioContext: Context } });
  return { audio: new module.AudioEngine(), oscillators, curves, ...module };
}
test('long notes sustain through full duration, with strength-proportional gain', () => {
  const { audio, curves, oscillators } = engine();
  audio.playNote('C5', 3, 0.8);
  audio.playNote('G3', 3, 0.4);
  assert.equal(curves[0].duration, 3);
  assert.equal(oscillators[0].stops[0], 13);
  const middle = Math.floor(curves[0].curve.length / 2);
  assert.ok(curves[0].curve[middle] > 0.07);
  assert.ok(Math.abs(curves[0].curve[middle] / curves[1].curve[middle] - 2) < 0.001);
  assert.equal(curves[0].curve[0], 0);
  assert.equal(curves[0].curve.at(-1), 0);
});
test('zero strength is silent; retrigger stops previous same pitch; stop cancels all', () => {
  const { audio, oscillators } = engine();
  audio.playNote('C5', 2, 0);
  assert.equal(oscillators.length, 0);
  audio.playNote('C5', 2, 0.8);
  audio.playNote('C5', 0.06, 0.8);
  assert.equal(oscillators[0].stops.at(-1), undefined);
  assert.equal(oscillators[1].stops[0], 10.06);
  audio.stopAll();
  assert.equal(oscillators[1].stops.at(-1), undefined);
});

test('preview mute immediately cuts voices, blocks new audio, and unmutes future notes', async () => {
  const { audio, oscillators } = engine();
  audio.playNote('C5', 2, .8);
  audio.setMuted(true);
  assert.equal(oscillators[0].stops.length, 2);
  await audio.ensureReady();
  audio.playNote('D5', 1, .8);
  assert.equal(oscillators.length, 1);
  audio.setMuted(false);
  audio.playNote('E5', 1, .8);
  assert.equal(oscillators.length, 2);
});

test('decoded instrumental retries errors, reuses one tempo and stops the correct source on seek or mute', async () => {
  const sources = [], gains = [], requests = [];
  class Context {
    currentTime = 42;
    destination = {};
    async decodeAudioData() { return {duration:280}; }
    createBufferSource() {
      const source = {connect(){}, disconnect(){}, start(...args){this.started = args;}, stop(){this.stopped = true;}};
      sources.push(source);
      return source;
    }
    createGain() {
      const gain = {gain:{value:0}, connect(){}, disconnect(){}};
      gains.push(gain);
      return gain;
    }
  }
  const fetch = async path => {
    requests.push(path);
    return {ok:requests.length > 1, arrayBuffer:async () => new ArrayBuffer(1)};
  };
  const {AudioEngine} = load('src/lib/audioEngine.ts', {window:{AudioContext:Context}, fetch});
  const audio = new AudioEngine();
  await assert.rejects(audio.prepareInstrumental('normal.m4a'), /could not load/);
  const play = await audio.prepareInstrumental('normal.m4a');
  play(158, .18);
  assert.deepEqual(sources[0].started, [42,158]);
  assert.equal(gains[0].gain.value, .18);
  audio.setInstrumentalLevel(.09);
  assert.equal(gains[0].gain.value, .09);
  const resume = await audio.prepareInstrumental('normal.m4a');
  assert.equal(requests.length, 2);
  audio.stopAll();
  resume(160, .09);
  sources[0].onended();
  assert.equal(sources[0].stopped, true);
  audio.setMuted(true);
  assert.equal(sources[1].stopped, true);
  play(162, .09);
  assert.equal(sources.length, 2);
  await audio.prepareInstrumental('slower.m4a');
  assert.deepEqual(requests, ['normal.m4a', 'normal.m4a', 'slower.m4a']);
});

test('bamboo lead sustains two shaped tube resonances and cancels both on retrigger or mute', () => {
  const voices = [], curves = [], waves = [];
  class Context {
    currentTime = 10;
    destination = {};
    createPeriodicWave(real, imaginary) {
      waves.push(Array.from(imaginary));
      return {};
    }
    createOscillator() {
      const voice = {
        frequency: {}, stops: [],
        setPeriodicWave(wave) { this.wave = wave; },
        connect() {}, disconnect() {}, start() {}, stop(at) { this.stops.push(at); },
      };
      voices.push(voice);
      return voice;
    }
    createGain() {
      return {gain: {setValueCurveAtTime(curve) { curves.push(curve); }}, connect() {}, disconnect() {}};
    }
  }
  const { AudioEngine } = load('src/lib/audioEngine.ts', {window: {AudioContext: Context}});
  const audio = new AudioEngine();
  audio.playNote('A4', 1, .7, 'bamboo');
  assert.equal(voices[0].frequency.value, 440);
  assert.ok(voices[1].frequency.value > 880 && voices[1].frequency.value < 883);
  assert.equal(waves.length, 1);
  assert.equal(waves[0].length, 5);
  assert.ok(waves[0][1] > 5 * waves[0][3]);
  for (const curve of curves) {
    assert.equal(curve[0], 0);
    assert.equal(curve.at(-1), 0);
    assert.ok(Math.min(...curve.slice(16, -16)) > .01);
  }
  assert.ok(curves[0][1] < curves[0][12] / 4, 'soft onset');
  assert.ok(curves[1][10] > curves[1][90], 'octave bloom settles');
  assert.deepEqual(voices.map(voice => voice.stops[0]), [11,11]);
  audio.playNote('A4', .2, .7, 'bamboo');
  assert.equal(waves.length, 1);
  assert.deepEqual(voices.slice(0, 2).map(voice => voice.stops.at(-1)), [undefined,undefined]);
  audio.setMuted(true);
  assert.deepEqual(voices.slice(2).map(voice => voice.stops.at(-1)), [undefined,undefined]);
  audio.playNote('C5', 1, .7, 'bamboo');
  assert.equal(voices.length, 4);
});
