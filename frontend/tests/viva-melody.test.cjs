const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const arrangement = require('../public/songs/arrangements/viva_la_vida.json');
const { buildScheduleFromBuiltInSong } = load('src/lib/scheduleBuilder.ts');

test('Viva keeps the repeated lead at 2:38 and reserves the offbeat piano notes for the accompaniment', async () => {
  const song = await load('src/lib/songLoader.ts', {
    fetch: async () => ({ ok: true, json: async () => arrangement }),
  }).loadSongArrangement({ id: arrangement.id, title: arrangement.title, path: '/score' });
  const beforeAndAfter = [
    [287.5, 'A5'], [288, 'A5'], [289, 'A5'], [290, 'A5'], [291, 'A5'], [291.5, 'G5'],
    [292.5, 'B4'], [293.5, 'C5'], [294.5, 'G5'], [295.5, 'G5'], [296, 'G5'],
  ];
  for (const speakerBacking of [false, true]) {
    const schedule = buildScheduleFromBuiltInSong(song, {
      tempo: 'normal', mode: 'melody', strength: 0.6, speakerBacking,
    });
    assert.equal(schedule.song.tempo_bpm, 110);
    const time = beat => beat * 60 / 110;
    const actual = schedule.commands.filter(command =>
      command.start_time_seconds > time(287.25) && command.start_time_seconds < time(296.25));
    assert.equal(actual.length, beforeAndAfter.length);
    beforeAndAfter.forEach(([beat, note], index) => {
      assert.equal(actual[index].note, note);
      assert.ok(Math.abs(actual[index].start_time_seconds - time(beat)) < 0.002);
    });
  }
  const backingOffbeats = arrangement.notes.filter(note =>
    note.beat > 288 && note.beat < 291 && note.role === 'accompaniment' && !Number.isInteger(note.beat));
  assert.deepEqual(backingOffbeats.map(note => [note.beat, note.note]), [[288.5, 'B3'], [289.5, 'B3'], [290.5, 'B3']]);
});
