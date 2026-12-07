'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const window = {};
const context = vm.createContext({ window, document: { readyState: 'loading', addEventListener() {} } });
vm.runInContext(read('song-reference/data.js'), context);
const data = window.BassSongReferenceData;
const clone = value => JSON.parse(JSON.stringify(value));
const before = new Map(clone(data.songs).map(song => [song.id, song]));
const supplement = read('song-reference/resimalex.js');
vm.runInContext(supplement, context);
const collection = 'Resimalex Music Academy';
const pack = data.songs.filter(song => song.collections?.includes(collection));
const charts = pack.flatMap(song => song.sections.filter(section => section.lesson));
assert.equal(pack.length, 62);
assert.equal(charts.length, 67);
assert.equal(pack.filter(song => before.has(song.id)).length, 28);
assert.equal(data.songs.length, before.size + 34);
assert.equal(new Set(data.songs.map(song => song.id)).size, data.songs.length);
assert.equal(data.stats.withSectionChords, data.songs.filter(song => song.sections?.some(s => s.chords?.trim())).length);
for (const song of data.songs) {
  const original = before.get(song.id);
  if (!original) {
    assert.equal(song.key, '');
    assert.ok(song.collections.includes('Added RC437'));
  } else if (song.collections?.includes(collection)) {
    for (const field of ['title', 'artist', 'key', 'notes', 'source']) {
      assert.equal(JSON.stringify(song[field]), JSON.stringify(original[field]));
    }
    assert.equal(JSON.stringify(song.sections.filter(part => !part.lesson)), JSON.stringify(original.sections || []));
  } else {
    assert.equal(JSON.stringify(song), JSON.stringify(original));
  }
}
// This digest covers all rows in the supplied list, including notes, video links and alternative endings.
const lines = charts.map(({ lesson, chords, letterChords, cue }) => {
  assert.equal(lesson.practiceKey, 'C');
  return JSON.stringify([lesson.title, lesson.artist, lesson.label, lesson.url, chords, letterChords,
    cue, lesson.otherLabel || '', lesson.otherUrl || '']);
}).sort().join('\n');
assert.equal(crypto.createHash('sha256').update(lines).digest('hex'),
  'eec06a403222bf36c83e4cbec570d3b796f99075ea3b52e79a2cdbb92976a4f6');
const firstLoad = JSON.stringify(data);
vm.runInContext(supplement, context);
assert.equal(JSON.stringify(data), firstLoad);

// Exercise the same merge, matching and removals used by the Song Chords screen.
const ui = read('song-reference/chords.js').replace('window.BassChordLibrary={',
  'window.testSongs={currentSong,referenceSnapshot,changes,matches:(s,q,f)=>{searchTerm=q;filter=f;return fits(s);}};window.BassChordLibrary={');
vm.runInContext(ui, context);
const { currentSong, referenceSnapshot, changes, matches } = window.testSongs;
assert.ok(pack.every(song => matches(song, 'Resimalex', 'all') && matches(song, '', 'resimalex')));
assert.equal(data.songs.filter(song => matches(song, '', 'resimalex')).length, 62);
assert.ok(matches(currentSong(240), 'At the Centre of It All', 'resimalex'));
assert.ok(matches(currentSong(702), 'Tasha Cobbs Leonard', 'resimalex'));

const old = before.get(332);
const own = { part: 'My ending', chords: '1 5 4', source: 'edited' };
const prior = { ...referenceSnapshot(old), version: 'RC282' };
changes.set(old.id, { song: { ...old, sections: [own], aliases: ['My version'] }, referenceBase: prior, favourite: true });
let song = currentSong(old.id);
assert.equal(song.favourite, true);
assert.equal(song.sections.length, 2);
assert.equal(song.sections[0].chords, own.chords);
assert.equal(song.sections[1].lesson.artist, 'Chris Tomlin');
assert.ok(song.aliases.includes('My version') && song.aliases.includes('Our God'));
assert.equal(Boolean(song._referenceUpdate.sections), false);
changes.set(old.id, { song: { ...song, sections: [own] }, referenceBase: referenceSnapshot(pack.find(s => s.id === old.id)), hidden: true });
song = currentSong(old.id);
assert.equal(song.hidden, true);
assert.equal(song.sections.length, 1);
assert.ok(!matches(song, '', 'resimalex'));
changes.set(old.id, { song: old, favourite: true, referenceBase: prior });
assert.equal(currentSong(old.id).sections.length, old.sections.length + 1);

const html = read('index.html'), worker = read('sw.js');
const assets = ['./song-reference/data.js?v=rc282','./song-reference/resimalex.js?v=rc437',html.match(/src="(\.\/song-reference\/chords\.js\?v=rc\d+)"/)[1]];
assert.ok(assets.every(asset => html.includes(asset) && worker.includes(asset)));
assert.ok(html.indexOf(assets[0]) < html.indexOf(assets[1]) && html.indexOf(assets[1]) < html.indexOf(assets[2]));
assert.ok(worker.includes(html.match(/href="(\.\/song-reference\/chords\.css\?v=rc\d+)"/)[1]));
console.log('PASS: 62 songs, 67 verified lesson rows, preserved references and device edits, source search and offline assets.');
