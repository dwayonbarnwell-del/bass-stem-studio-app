const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const start = html.indexOf('  async function refineBassAttacks(');
const end = html.indexOf('  async function estimateMissingBass(', start);
assert(start >= 0 && end > start);
const context = { setTimeout };
vm.runInNewContext(html.slice(start, end), context);

(async () => {
  const sampleRate = 22050;
  const data = Float32Array.from({ length: sampleRate }, (_, i) =>
    i / sampleRate >= .2 ? .3 * Math.sin(2 * Math.PI * 73.42 * i / sampleRate) : 0);
  const audio = { sampleRate, numberOfChannels: 1, getChannelData: () => data };
  const original = { midi: 38, start: .228, end: .4 };
  const run = events => context.refineBassAttacks(events, audio, () => true);
  const [corrected] = await run([original]);
  assert(Math.abs(corrected.start - .2) < .01);
  assert.equal(corrected.midi, original.midi);
  assert.equal(corrected.end, original.end);
  assert.equal(original.start, .228);
  const manual = { ...original, manual: true };
  assert.equal((await run([manual]))[0], manual);
  const sustained = { ...original, start: .8, end: .9 };
  assert.equal((await run([sustained]))[0], sustained);
  const previous = { start: 0, end: .22, midi: 35 };
  assert((await run([previous, original]))[1].start >= previous.end);
  const events = [original];
  assert.equal(await context.refineBassAttacks(events, audio, () => false), events);
  console.log('PASS: pluck timing, pitch, note endings, previous notes, manual edits and cancellation.');
})().catch(error => { console.error(error); process.exitCode = 1; });
