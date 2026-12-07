/* The owner's preferred chart for the existing My Help song. */
(() => {
  'use strict';
  const catalogue = window.BassSongReferenceData;
  const song = catalogue?.songs.find(entry => entry.id === 288);
  const chartId = 'my-help-f-rc438';
  if (!song || song.preferredChart === chartId) return;

  function section(part, lines) {
    return {
      part: 'Preferred · ' + part, source: 'user', sourceKey: 'F', chartId,
      pairedCues: true,
      cue: lines.map(([cue]) => cue).join('\n'),
      chords: lines.map(([, chord]) => chord).join('\n')
    };
  }
  const preferred = [
    section('Verse', [
      ['Lead-in', '(4 5) 1'],
      ['Help', '5'],
      ['Help', '1'],
      ['From', '1(7)'],
      ['Lord', '4'],
      ['The Lord', '2m7'],
      ['Earth', '5 sus4 x 2']
    ]),
    section('Bridge', [
      ['For the', '(4, 3maj 7)'],
      ['Lord', '6'],
      ['Lord', '4m'],
      ['Shade', '1'],
      ['Upon', '2M7'],
      ['Hand', '5'],
      ['Upon', '5M7'],
      ['Hand', '4']
    ]),
    section('Chorus', [
      ['Lead-in', '(4, 2 dim, 1)'],
      ['My help', '1'],
      ['My help', '6, 4min'],
      ['My help', '1 6'],
      ['All of my help', '2m7'],
      ['cometh from', '5maj7']
    ]),
    section('Ending', [
      ['Lift up my eyes', '5'],
      ['Unto the', '4'],
      ['All of my help', '2 m7'],
      ['From the Lord', '1 5 1']
    ]),
    { part: 'Preferred · Nor the sun', chords: '(M3 4)', source: 'user', sourceKey: 'F', chartId }
  ];
  const originalSections = song.sections || [];
  const originalKey = song.key || song.source?.key || '';

  function setChart(target, previous, previousKey) {
    const alternatives = previous.filter(row => row.chartId !== chartId).map(row => {
      const part = row.part || 'Section';
      return {
        ...row, part: part.startsWith('Alternative · ') ? part : 'Alternative · ' + part,
        ...(previousKey && !row.sourceKey ? { sourceKey: previousKey } : {})
      };
    });
    target.sections = [...preferred.map(row => ({ ...row })), ...alternatives];
    target.preferredChart = chartId;
    target.key = 'F';
  }

  setChart(song, originalSections, originalKey);
  catalogue.version = 'RC438';
  // An earlier device save can have its own chords and key. Keep those as its alternative.
  window.BassSongArrangements = {
    updateSaved(target, saved) {
      if (target.id !== song.id || saved.preferredChart === chartId) return;
      setChart(target, target.sections || originalSections, saved.key || saved.source?.key || originalKey);
      delete target._referenceUpdate.sections;
    }
  };
})();
