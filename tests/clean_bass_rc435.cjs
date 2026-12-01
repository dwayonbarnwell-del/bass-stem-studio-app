const assert = require('node:assert/strict');
global.window = global;
global.document = {};
require('../fretflow-source/practice-stems.js');
require('../fretflow-source/clean-plucks.js');

function fixture(sampleRate, seconds = 7, offset = 0) {
  const pitches = [31, 38, 43, 36, 41, 31, 38, 43, 36, 41, 31, 38, 43, 36];
  const reference = pitches.map((midi, i) => {
    const start = offset + .22 + i * .40;
    return {start, end: start + .28, midi, source: 'estimated-bass-stem'};
  });
  const channel = new Float32Array(Math.round(seconds * sampleRate));
  for (const note of reference) {
    const pitch = 440 * 2 ** ((note.midi - 69) / 12);
    for (let i = Math.round(note.start * sampleRate); i < Math.floor(note.end * sampleRate); i++) {
      const age = Math.max(0, i / sampleRate - note.start), phase = age * pitch * 2 * Math.PI;
      const string = .7 * Math.sin(phase) + .9 * Math.sin(2 * phase) + .35 * Math.sin(3 * phase) + .2 * Math.sin(4 * phase);
      channel[i] = .32 * string * Math.min(1, age / .003, (note.end - i / sampleRate) / .012) * Math.exp(-6 * age);
    }
  }
  return {reference, audio: {sampleRate, duration: channel.length / sampleRate, numberOfChannels: 2, length: channel.length, getChannelData: () => channel}};
}

(async () => {
  for (const [rate, duration, offset] of [[22050, 7, 0], [48000, 41, 33.78]]) {
    const {reference, audio} = fixture(rate, duration, offset);
    // Two missing notes either side of the processing boundary, one early
    // estimate and an octave error. All expected pitches come from the audio.
    const omitted = [4, 5, 8];
    const initial = reference.flatMap((n, i) => omitted.includes(i) ? [] :
      [{...n, midi: i === 7 ? n.midi + 12 : n.midi, start: i === 2 ? n.start - .053 : n.start}]);
    const snapshot = JSON.stringify(initial);
    const result = await BassPluckReview.review(audio, initial, reference, () => true, () => true);
    assert.equal(result.length, reference.length);
    result.forEach((n, i) => {
      assert.equal(n.midi, reference[i].midi);
      assert(Math.abs(n.start - reference[i].start) <= .05);
      assert(n.end > n.start && (!i || n.start >= result[i - 1].end));
      if (omitted.includes(i)) assert(n.end <= reference[i].end + .07);
    });
    assert.equal(JSON.stringify(initial), snapshot);
    const blocked = await BassPluckReview.review(audio, initial, reference, () => true, () => false);
    assert.equal(blocked.length, initial.length);
    const manual = initial.map((n, i) => i === 0 ? {...n, manual: true} : n);
    assert.equal(await BassPluckReview.review(audio, manual, reference, () => true, () => true), manual);
    let calls = 0;
    assert.equal(await BassPluckReview.review(audio, initial, reference, () => ++calls < 6, () => true), initial);
  }
  console.log('PASS: measured bass attacks, missing and octave notes, stereo, sample rates, window boundaries, cancellation and manual edits.');
})().catch(error => { console.error(error); process.exitCode = 1; });
