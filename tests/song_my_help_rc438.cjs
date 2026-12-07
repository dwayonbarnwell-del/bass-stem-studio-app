'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const clone = value => JSON.parse(JSON.stringify(value));
const context = vm.createContext({window: {}, document: {readyState: 'loading', addEventListener() {}}});
const run = name => vm.runInContext(read(name), context);
run('song-reference/data.js');
run('song-reference/resimalex.js');
const catalogue = context.window.BassSongReferenceData;
const song = catalogue.songs.find(entry => entry.id === 288);
const old = clone(song);
const count = catalogue.songs.length;
run('song-reference/my-help.js');
const expected = [
  ['Verse', 'Lead-in|(4 5) 1', 'Help|5', 'Help|1', 'From|1(7)', 'Lord|4', 'The Lord|2m7', 'Earth|5 sus4 x 2'],
  ['Bridge', 'For the|(4, 3maj 7)', 'Lord|6', 'Lord|4m', 'Shade|1', 'Upon|2M7', 'Hand|5', 'Upon|5M7', 'Hand|4'],
  ['Chorus', 'Lead-in|(4, 2 dim, 1)', 'My help|1', 'My help|6, 4min', 'My help|1 6', 'All of my help|2m7', 'cometh from|5maj7'],
  ['Ending', 'Lift up my eyes|5', 'Unto the|4', 'All of my help|2 m7', 'From the Lord|1 5 1']
];
for (const [i, [name, ...pairs]] of expected.entries()) {
  const row = song.sections[i], notes = row.chords.split('\n');
  assert.equal(row.part, 'Preferred · ' + name);
  assert.deepEqual(row.cue.split('\n').map((cue,j) => cue + '|' + notes[j]), pairs);
}
assert.equal(song.key, 'F');
assert.equal(song.sections[4].part, 'Preferred · Nor the sun');
assert.equal(song.sections[4].chords, '(M3 4)');
assert.deepEqual(clone(song.sections.slice(5)), old.sections.map(row => ({...row, part: 'Alternative · ' + row.part})));
assert.deepEqual(clone(song.notes), old.notes);
assert.equal(catalogue.songs.length, count);
const once = clone(song);
run('song-reference/my-help.js');
assert.deepEqual(clone(song), once);

const ui = read('song-reference/chords.js').replace('window.BassChordLibrary={',
  'window.testSongs={currentSong,referenceSnapshot,changes};window.BassChordLibrary={');
vm.runInContext(ui, context);
const {currentSong, referenceSnapshot, changes} = context.window.testSongs;
changes.set(288, {song: old, favourite: true, referenceBase: referenceSnapshot(old)});
assert.deepEqual(clone(currentSong(288).sections), once.sections);
assert.ok(currentSong(288).favourite);
const personal = {part: 'My ending', chords: '5 4 1', cue: 'Last time', source: 'edited'};
changes.set(288, {song: {...old, key: 'Eb', sections: [personal]}, referenceBase: referenceSnapshot(old)});
const merged = currentSong(288);
assert.equal(merged.key, 'F');
assert.equal(merged.sections.length, 6);
assert.deepEqual(clone(merged.sections[5]), {...personal, part: 'Alternative · My ending', sourceKey: 'Eb'});
assert.equal(merged._referenceUpdate.sections, undefined);
// A deliberate edit or removal after receiving the chart must survive reopening it.
changes.set(288, {song: {...merged, sections: [merged.sections[0]]}, referenceBase: referenceSnapshot(song), hidden: true});
assert.equal(currentSong(288).sections.length, 1);
assert.equal(currentSong(288).hidden, true);
const html = read('index.html'), sw = read('sw.js');
const scripts = ['data.js?v=rc282','resimalex.js?v=rc437','my-help.js?v=rc438','chords.js?v=rc438']
  .map(name => './song-reference/' + name);
for (let i=0; i<scripts.length; i++) {
  assert.ok(html.includes(scripts[i]) && sw.includes(scripts[i]));
  if (i) assert.ok(html.indexOf(scripts[i-1]) < html.indexOf(scripts[i]));
}
console.log('PASS My Help in F, every cue, old charts, saved keys, deliberate deletions and offline loading.');
