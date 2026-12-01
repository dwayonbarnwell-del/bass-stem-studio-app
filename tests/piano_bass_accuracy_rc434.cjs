const assert = require('node:assert/strict');
const recovery = require('../chord-source/recovery.js');
global.window = global;
global.document = {};
require('../fretflow-source/practice-stems.js');
require('../fretflow-source/bass-evidence.js');

function recording(seconds, play) {
  const sampleRate = 22050;
  const data = Float32Array.from({ length: Math.round(seconds * sampleRate) }, (_, i) => play(i / sampleRate));
  return { sampleRate, length: data.length, duration: data.length / sampleRate, numberOfChannels: 1, getChannelData: () => data };
}

function stringTone(midi, age) {
  const phase = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) * age;
  let sum = 0;
  for (let h = 1; h <= 10; h++) sum += Math.sin(h * phase) / h;
  return .35 * sum * Math.min(1, age / .005);
}

(async () => {
  for (const midi of [23, 28, 36, 43]) {
    const audio = recording(2, t => stringTone(midi, t));
    assert.equal((await recovery.scan(audio)).added.length, 0, 'A single ringing bass string suggested a chord');
  }

  const movingBass = [34, 41, 38, 41, 34, 36, 38, 41];
  const band = recording(4, t => {
    const step = Math.min(movingBass.length - 1, Math.floor(t * 2));
    const bass = stringTone(movingBass[step], t - step / 2) * .45;
    const chord = [58, 62, 65].reduce((sum, midi) => {
      const phase = 2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) * t;
      return sum + Math.sin(phase) + .22 * Math.sin(2 * phase);
    }, 0);
    return bass + chord * .09 * Math.exp(-.65 * (t % 2));
  });
  const { added } = await recovery.scan(band);
  for (const time of [.7, 1.5, 2.6, 3.4]) {
    const chord = added.find(c => c.start <= time && c.end > time);
    assert(chord && chord.rootPc === 10 && chord.quality === 'maj', 'Moving bass changed the B flat major piano chord');
  }

  const pitches = [36, 40, 43, 36, 40, 43, 36, 40, 43, 36];
  const reference = pitches.map((midi, i) => ({ midi, start: .22 + i * .38, end: .50 + i * .38 }));
  const audio = recording(4.2, t => {
    const note = reference.find(n => n.start <= t && n.end > t);
    if (!note) return 0;
    const age = t - note.start;
    return Math.exp(-6 * age) * Math.min(1, (note.end - t) / .02) * stringTone(note.midi, age);
  });

  const missed = reference[4];
  const initial = reference.filter(n => n !== missed);
  const review = (notes, active, filter) => BassNoteEvidence.reviewPlucks(audio, notes, reference, active, filter);
  const result = await review(initial, () => true, () => true);
  assert.deepEqual(result.map(n => n.midi), pitches);
  assert(Math.abs(result[4].start - missed.start) < .05);
  assert(result.every((n, i) => !i || n.start >= result[i - 1].end));
  assert.deepEqual((await review(initial, () => true, () => false)).map(n => n.midi), initial.map(n => n.midi));
  assert.equal(await review(initial, () => false, () => true), initial);
  const manual = initial.map(n => ({ ...n, manual: true }));
  assert.equal(await review(manual, () => true, () => true), manual);
  console.log('PASS: separate bass overtones from chords, recover an omitted pluck and respect edits, cancellation and filtering.');
})().catch(error => { console.error(error); process.exitCode = 1; });
