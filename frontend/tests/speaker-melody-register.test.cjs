const test = require('node:test');
const assert = require('node:assert/strict');
const load = require('./load-typescript.cjs');
const catalog = require('../public/songs/catalog.json');
const { buildScheduleFromBuiltInSong } = load('src/lib/scheduleBuilder.ts');
const { buildSpeakerPart } = load('src/lib/speakerPart.ts');
const { validateMotorSafety } = load('src/lib/safetyValidator.ts');
const { ANGKLUNG_RANGE_NOTES: rack } = load('src/lib/instrumentMap.ts');

const demoRanges = {
  yellow_coldplay: ['G3', 'B4'],
  a_whole_new_world: ['G3', 'E5'],
  river_flows_in_you: ['G3', 'G5'],
};

for (const [id, expectedRange] of Object.entries(demoRanges)) {
  test(`${id} uses the lower rack for speaker-backed melody at both tempos`, async () => {
    const arrangement = require(`../public/songs/arrangements/${id}.json`);
    const entry = catalog.find(song => song.id === id);
    const song = await load('src/lib/songLoader.ts', {
      fetch: async () => ({ ok: true, json: async () => arrangement }),
    }).loadSongArrangement(entry);
    const melody = song.notes.filter(note => note.role === 'melody');

    for (const tempo of ['normal', 'slower']) {
      const settings = { mode: 'melody', strength: 0.6, tempo };
      const ordinary = buildScheduleFromBuiltInSong(song, settings);
      const backing = buildSpeakerPart(song, tempo);
      assert.ok(backing.length > 0);
      const split = buildScheduleFromBuiltInSong(song, { ...settings, speakerBacking: true });
      assert.equal(split.commands.length, melody.length);
      assert.equal(split.commands.length, ordinary.commands.length);
      assert.deepEqual(buildSpeakerPart(song, tempo), backing);
      assert.equal(validateMotorSafety(split).overall, 'PASSED');

      const originalById = new Map(ordinary.commands.map(command => [command.command_id, command]));
      for (const command of split.commands) {
        const original = originalById.get(command.command_id);
        assert.equal(command.start_time_seconds, original.start_time_seconds);
        assert.equal(command.strength, original.strength);
        assert.equal(command.note.slice(0, -1), original.note.slice(0, -1));
        assert.equal(command.note, rack[command.actuator_channel]);
      }
      const channels = split.commands.map(command => command.actuator_channel);
      assert.deepEqual([rack[Math.min(...channels)], rack[Math.max(...channels)]], expectedRange);
      assert.deepEqual(buildScheduleFromBuiltInSong(song, settings).commands, ordinary.commands);
    }
  });
}
