// A short triad and a moving bass note have different musical meanings.
const assert = require('node:assert/strict');
const recovery = require('../chord-source/recovery.js');

function performance(passingHarmony) {
  const sampleRate = 11025;
  const duration = 5;
  const data = new Float32Array(sampleRate * duration);
  const notes = { Am: [57, 60, 64], G: [55, 59, 62], C: [60, 64, 67] };
  for (let i = 0; i < data.length; i++) {
    const time = i / sampleRate;
    const passing = time >= 2 && time < 2.375;
    const chord = time >= 2.375 ? 'C' : passing && passingHarmony ? 'G' : 'Am';
    const onset = chord === 'C' ? 2.375 : chord === 'G' ? 2 : 0;
    const age = time - onset;
    const envelope = Math.min(1, age / .008) * Math.exp(-age * .6);
    for (const midi of notes[chord]) {
      const phase = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) * age;
      data[i] += envelope * (.18 * Math.sin(phase) + .025 * Math.sin(2 * phase));
    }
    const bassMidi = time >= 2.375 ? 36 : passing ? 31 : 33;
    data[i] += .12 * Math.sin(2 * Math.PI * 440 * 2 ** ((bassMidi - 69) / 12) * time);
  }
  return { sampleRate, duration, length: data.length, numberOfChannels: 1, getChannelData: () => data };
}

(async () => {
  const { added } = await recovery.scan(performance(true));
  assert.deepEqual(added.map(chord => chord.label), ['Am', 'G', 'C']);
  const passing = added[1];
  assert(passing.shortChange && passing.start <= 2.1875 && passing.end > 2.1875);
  assert(added.every((c, i) => c.start < c.end && (i === 0 || c.start >= added[i - 1].end)));
  assert.deepEqual(recovery.addOnlyMissing(added, [], 5).added.map(c => c.label), ['Am', 'G', 'C']);
  const correction = { ...passing, manual: true, label: 'G7' };
  const rebased = recovery.addOnlyMissing(added, [correction], 5);
  assert.deepEqual(rebased.old, [correction]);
  assert(rebased.added.every(c => c.end <= correction.start || c.start >= correction.end));
  const bassOnlyChange = await recovery.scan(performance(false));
  assert.deepEqual(bassOnlyChange.added.map(chord => chord.label), ['Am', 'C']);
  console.log('PASS: short G chord, moving bass, saved correction and automatic review.');
})().catch(error => { console.error(error); process.exitCode = 1; });
