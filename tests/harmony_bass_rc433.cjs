// Recovery must distinguish a passing diminished chord from a minor chord,
// and a masked bass pluck from an isolated pitched drum.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const recovery = require('../chord-source/recovery.js');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const a = html.indexOf('  function bassPluckStart(');
const b = html.indexOf('  async function estimateMissingBass(', a);
assert(a >= 0 && b > a);
const context = { setTimeout };
vm.runInNewContext(html.slice(a, b), context);
function clip(seconds, play) {
  const sampleRate = 22050;
  const data = Float32Array.from({ length: Math.round(seconds * sampleRate) }, (_, i) => play(i / sampleRate));
  return { sampleRate, duration: seconds, length: data.length, numberOfChannels: 1, getChannelData: () => data };
}
function partial(midi, time) {
  return Math.sin(2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) * time);
}
(async () => {
  const chords = clip(5, t => {
    const start = t < 2 ? 0 : t < 2.3125 ? 2 : 2.3125;
    const pitches = start === 0 ? [50, 53, 57] : start === 2 ? [52, 55, 58] : [55, 58, 62];
    return pitches.reduce((s, m) => s + .16 * partial(m, t - start), 0);
  });
  const progress = [];
  const { added } = await recovery.scan(chords, { progress: n => progress.push(n) });
  const third = added.find(c => c.start <= 2.156 && c.end > 2.156);
  assert(third && third.label === 'Edim' && third.quality === 'dim' && third.shortChange);
  assert(added.filter(c => c.end - c.start > 1).every(c => !c.shortChange));
  assert(progress.every((n, i) => !i || n >= progress[i - 1]) && progress.at(-1) === 100);
  const masked = { start: 1.22, end: 1.55, midi: 43 };
  const audio = clip(3, t => t < 1.18 || t > 1.55 ? 0 : .25 * partial(43, t - 1.18) + .12 * partial(55, t - 1.18));
  const fill = (known, filter = () => true) => context.fillBassGaps(known, [masked], audio, () => true, filter, 'estimated-bass-stem');
  assert.equal((await fill([])).length, 0);
  const known = [{ start: .5, end: .95, midi: 40, manual: true }, { start: 1.7, end: 2, midi: 45, manual: true }];
  const result = await fill(known);
  assert.deepEqual(Array.from(result, n => n.midi), [40, 43, 45]);
  assert(Math.abs(result[1].start - 1.18) < .025);
  assert.equal(result[0], known[0]);
  assert.equal(result[2], known[1]);
  assert.equal((await fill(known, () => false)).length, 2);
  assert.equal((await fill([{ ...known[0], end: 1.5 }, known[1]])).length, 2);
  console.log('PASS: diminished harmony, short labels, progress, corroborated bass onset, gaps, manual edits and tone screening.');
})().catch(error => { console.error(error); process.exitCode = 1; });
