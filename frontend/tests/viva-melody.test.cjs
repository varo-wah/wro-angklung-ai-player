const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const arrangement = require('../public/songs/arrangements/viva_la_vida.json');
const { buildScheduleFromBuiltInSong } = load('src/lib/scheduleBuilder.ts');
const { validateMotorSafety } = load('src/lib/safetyValidator.ts');
const { ANGKLUNG_RANGE_NOTES: rack } = load('src/lib/instrumentMap.ts');

async function loadViva() {
  return load('src/lib/songLoader.ts', {
    fetch: async () => ({ ok: true, json: async () => arrangement }),
  }).loadSongArrangement({ id: arrangement.id, title: arrangement.title, path: '/score' });
}

test('Viva keeps the corrected 2:38 lead in its original rack arrangement', async () => {
  const song = await loadViva();
  const beforeAndAfter = [
    [287.5, 'A5'], [288, 'A5'], [289, 'A5'], [290, 'A5'], [291, 'A5'], [291.5, 'G5'],
    [292.5, 'B4'], [293.5, 'C5'], [294.5, 'G5'], [295.5, 'G5'], [296, 'G5'],
  ];
  const schedule = buildScheduleFromBuiltInSong(song, { tempo: 'normal', mode: 'melody', strength: 0.6 });
  assert.equal(schedule.song.tempo_bpm, 110);
  const time = beat => beat * 60 / 110;
  const actual = schedule.commands.filter(command =>
    command.start_time_seconds > time(287.25) && command.start_time_seconds < time(296.25));
  assert.equal(actual.length, beforeAndAfter.length);
  beforeAndAfter.forEach(([beat, note], index) => {
    assert.equal(actual[index].note, note);
    assert.ok(Math.abs(actual[index].start_time_seconds - time(beat)) < 0.002);
  });
  const backingOffbeats = arrangement.notes.filter(note =>
    note.beat > 288 && note.beat < 291 && note.role === 'accompaniment' && !Number.isInteger(note.beat));
  assert.deepEqual(backingOffbeats.map(note => [note.beat, note.note]), [[288.5, 'B3'], [289.5, 'B3'], [290.5, 'B3']]);
});

for (const [tempo, bpm] of [['normal', 110], ['slower', 88]]) {
  test(`Viva's instrumental demo follows its vocal phrasing at ${bpm} BPM`, async () => {
    const song = await loadViva();
    const settings = { tempo, mode: 'melody', strength: 0.6 };
    const original = buildScheduleFromBuiltInSong(song, settings);
    const lead = buildScheduleFromBuiltInSong(song, { ...settings, speakerBacking: true });
    const seconds = beats => beats * 60 / bpm;
    const score = arrangement.speaker_melody;

    assert.equal(lead.song.tempo_bpm, bpm);
    assert.equal(lead.commands.length, score.length);
    assert.ok(lead.commands.length < original.commands.length * 0.8, 'the lead drops accompaniment attacks');
    const medianHold = commands => commands.map(command => command.duration_seconds)
      .sort((a, b) => a - b)[Math.floor(commands.length / 2)];
    assert.ok(medianHold(lead.commands) > 2 * medianHold(original.commands));
    const safety = validateMotorSafety(lead);
    assert.equal(safety.overall, 'PASSED');
    assert.equal(safety.maxSimultaneousActuators, 1);

    score.forEach((note, index) => {
      const command = lead.commands[index];
      assert.equal(command.note, note.note);
      assert.equal(rack[command.actuator_channel], note.note);
      assert.ok(Math.abs(command.start_time_seconds - seconds(note.beat)) < 0.002);
      assert.ok(command.duration_seconds <= 2);
      assert.ok(command.duration_seconds <= seconds(note.duration_beats) + 0.002, 'retain the written rest');
    });
    // Leave the instrumental audible between the opening motif and the first vocal pickup,
    // and between the penultimate note and the final resolving chord.
    for (const [startBeat, endBeat] of [[13.25, 29.5], [509, 511]]) {
      assert.ok(lead.commands.every(command => command.start_time_seconds >= seconds(endBeat) - 0.002
        || command.start_time_seconds + command.duration_seconds <= seconds(startBeat) + 0.002));
    }
    const refrain = lead.commands.filter(command =>
      command.start_time_seconds > seconds(287.99) && command.start_time_seconds < seconds(291.51));
    assert.deepEqual(Array.from(refrain, command => command.note), ['A4', 'A4', 'A4', 'A4', 'G4']);
    assert.deepEqual(buildScheduleFromBuiltInSong(song, settings).commands, original.commands);
  });
}
