/* Resimalex Music Academy lessons. Chord names are practice examples in C major. */
(() => {
  'use strict';
  const collection = 'Resimalex Music Academy';
  const catalogue = window.BassSongReferenceData;
  if (!catalogue || catalogue.statistics.resimalexProgressions) return;

  const videos = {
    "IABnuMkRj4A": {"label": "Spiritual worship songs", "url": "https://www.youtube.com/watch?v=IABnuMkRj4A"},
    "ajL1OucEGdU": {"label": "Adullam with a 6 ending", "url": "https://www.youtube.com/shorts/ajL1OucEGdU"},
    "gbcks4eyaf8": {"label": "Adullam in F sharp", "url": "https://www.youtube.com/shorts/gbcks4eyaf8"},
    "GkVz54HOVlI": {"label": "Alade Ogo", "url": "https://www.youtube.com/shorts/GkVz54HOVlI"},
    "mrDT1nNF0kA": {"label": "GUC, Theophilus and Ebuka songs", "url": "https://www.youtube.com/watch?v=mrDT1nNF0kA"},
    "1432470055281748": {"label": "First Facebook reel", "url": "https://www.facebook.com/reel/1432470055281748", "otherLabel": "Same chart on YouTube", "otherUrl": "https://www.youtube.com/watch?v=FQiWn-rCyyU"},
    "UXSURgh64Us": {"label": "Worship songs in C sharp", "url": "https://www.youtube.com/watch?v=UXSURgh64Us"},
    "A1RuNvXWHmQ": {"label": "12 worship songs in G", "url": "https://www.youtube.com/watch?v=A1RuNvXWHmQ", "otherLabel": "Same chart on Facebook", "otherUrl": "https://www.facebook.com/reel/1717883766413691/?s=fb_shorts_profile&stack_idx=0"},
    "2ssakbf3wb0": {"label": "Anchor of My Strength", "url": "https://www.youtube.com/shorts/2ssakbf3wb0"},
    "": {"label": "At the Centre of It All, bass", "url": "https://www.facebook.com/reel/1094772160262331/?s=fb_shorts_profile&stack_idx=0"},
    "JnEz1Datx_U": {"label": "Seven worship songs", "url": "https://www.youtube.com/watch?v=JnEz1Datx_U"},
    "15Y93T_2V5Y": {"label": "Worship songs", "url": "https://www.youtube.com/watch?v=15Y93T_2V5Y"},
    "tv98LJtJonU": {"label": "Makossa lesson", "url": "https://www.youtube.com/shorts/tv98LJtJonU"},
    "qBmezcpy_rU": {"label": "Favour, Lawrence Oyor", "url": "https://www.youtube.com/shorts/qBmezcpy_rU"},
    "op3ZmovHbRo": {"label": "Praise medley", "url": "https://www.youtube.com/shorts/op3ZmovHbRo"},
    "x5rhD-Qd_gE": {"label": "I Will Pray, Ebuka Songs", "url": "https://www.youtube.com/shorts/x5rhD-Qd_gE"},
    "gA44eb7ry_I": {"label": "Ariaria praise lesson", "url": "https://www.youtube.com/shorts/gA44eb7ry_I"},
    "3ZyCaHu7PJg": {"label": "Owo Oluwa Be", "url": "https://www.youtube.com/shorts/3ZyCaHu7PJg"},
    "6X6qiqIFUS4": {"label": "Stay with Me", "url": "https://www.youtube.com/shorts/6X6qiqIFUS4"},
    "-2": {"label": "The Old Rugged Cross, chorus", "url": "https://www.facebook.com/reel/1784341885974046/?s=fb_shorts_profile&stack_idx=0", "otherLabel": "YouTube version", "otherUrl": "https://www.youtube.com/watch?v=uz808cCdP6c"},
    "8ENvD-oIXl4": {"label": "Way Maker, bass lesson", "url": "https://www.youtube.com/watch?v=8ENvD-oIXl4"},
    "2F_HcOkjyik": {"label": "We Have Come to Praise the Lord", "url": "https://www.youtube.com/shorts/2F_HcOkjyik"},
    "2Q993NHdtaI": {"label": "We Lift You High", "url": "https://www.youtube.com/shorts/2Q993NHdtaI"},
    "1RnXVPeMc84": {"label": "All the Glory Belongs to You", "url": "https://www.youtube.com/shorts/1RnXVPeMc84"},
    "BqvAX1AKfgQ": {"label": "Yahweh Rapha, bass lesson", "url": "https://www.youtube.com/shorts/BqvAX1AKfgQ"},
  };

  const lessons = [
    { id: 5994, title: "Adullam", artist: "Theophilus Sunday", charts: [
      { video: "IABnuMkRj4A", numbers: "4 1 5 2", inC: "F C G Dm" },
      { video: "ajL1OucEGdU", numbers: "4 1 5 6", inC: "F C G Am" },
      { video: "gbcks4eyaf8", numbers: "2 4 1 5", inC: "Dm F C G" },
    ] },
    { id: 5995, title: "Alade Ogo", charts: [
      { video: "GkVz54HOVlI", numbers: "4 6 1 5", inC: "F Am C G" },
    ] },
    { id: 2033, title: "All That Matters", artist: "Minister GUC", charts: [
      { video: "mrDT1nNF0kA", numbers: "4 1 5 6 4 1 5 1", inC: "F C G Am F C G C" },
    ] },
    { id: 15, title: "Alpha and Omega", artist: "Israel & New Breed", charts: [
      { video: "1432470055281748", numbers: "6 5 4 1\nthen 4 2 1 5 1", inC: "Am G F C\nthen F Dm C G C" },
      { video: "UXSURgh64Us", numbers: "6 5 4 1/3 4 2 1/5 5 1", inC: "Am G F C/E F Dm C/G G C", note: "The C/E and C/G chords specify E and G in the bass." },
    ] },
    { id: 5996, title: "Amen Hallelujah", charts: [
      { video: "A1RuNvXWHmQ", numbers: "1 4 5 1", inC: "C F G C" },
    ] },
    { id: 5997, title: "Anchor of My Strength", artist: "Gerald Bishung", charts: [
      { video: "2ssakbf3wb0", numbers: "2 4 1 5", inC: "Dm F C G" },
    ] },
    { id: 240, title: "At the Centre of It All", artist: "Eben", charts: [
      { video: "", numbers: "(1 5 4 [654]) ×2\nthen 1 5 6 4\nthen 1 5 4 [654]\nthen 4 1 5 6", inC: "(C G F [A G F]) ×2\nthen C G Am F\nthen C G F [A G F]\nthen F C G Am", note: "[654] is a bass run. The final line is the “You are bigger” section." },
    ] },
    { id: 286, title: "Awesome (My God Is Awesome)", artist: "Charles Jenkins & Fellowship Chicago", charts: [
      { video: "1432470055281748", numbers: "1 5 6 4", inC: "C G Am F" },
    ] },
    { id: 5998, title: "Baba O", charts: [
      { video: "JnEz1Datx_U", numbers: "4 1 5 6 4 1 5 1", inC: "F C G Am F C G C" },
    ] },
    { id: 702, title: "Break Every Chain", artist: "Tasha Cobbs Leonard", charts: [
      { video: "15Y93T_2V5Y", numbers: "6 4 1 5", inC: "Am F C G" },
    ] },
    { id: 5999, title: "Calling My Name (I’m a Soldier)", artist: "Ebuka Songs", charts: [
      { video: "mrDT1nNF0kA", numbers: "2 6 1 5", inC: "Dm Am C G" },
    ] },
    { id: 6000, title: "Carry Me Holy Ghost", artist: "1Spirit & Theophilus Sunday", charts: [
      { video: "mrDT1nNF0kA", numbers: "1 5 2 4", inC: "C G Dm F" },
    ] },
    { id: 3, title: "Casting Crowns", artist: "Nathaniel Bassey", charts: [
      { video: "15Y93T_2V5Y", numbers: "2 4 1 5", inC: "Dm F C G" },
    ] },
    { id: 6001, title: "Desperate", artist: "Minister GUC", charts: [
      { video: "1432470055281748", numbers: "6 5 4 1", inC: "Am G F C" },
    ] },
    { id: 6002, title: "Don’t Leave Me Alone", charts: [
      { video: "mrDT1nNF0kA", numbers: "6 4 1 5 4 1", inC: "Am F C G F C" },
    ] },
    { id: 6003, title: "Earthen Vessel", artist: "Theophilus Sunday", charts: [
      { video: "IABnuMkRj4A", numbers: "6 5 4 2\nthen 1 5 2 4 1 5 4 2", inC: "Am G F Dm\nthen C G Dm F C G F Dm" },
    ] },
    { id: 6004, title: "Elohim Adonai", charts: [
      { video: "UXSURgh64Us", numbers: "4 5 6", inC: "F G Am" },
    ] },
    { id: 69, title: "Everybody Look and See What the Lord Has Done for Me", charts: [
      { video: "tv98LJtJonU", numbers: "1 4 5 4", inC: "C F G F" },
    ] },
    { id: 78, title: "Father, to You Be All the Glory", charts: [
      { video: "A1RuNvXWHmQ", numbers: "1 5 6 5 4 5 1", inC: "C G Am G F G C" },
    ] },
    { id: 6005, title: "Favour (Favour Surrounds Me Like a Shield)", artist: "Lawrence Oyor", charts: [
      { video: "qBmezcpy_rU", numbers: "2 6 1 5", inC: "Dm Am C G" },
    ] },
    { id: 6006, title: "Glorified", artist: "Esther Oji", charts: [
      { video: "1432470055281748", numbers: "6 3 4 5", inC: "Am Em F G" },
    ] },
    { id: 108, title: "God of Vengeance", artist: "Minister GUC", charts: [
      { video: "mrDT1nNF0kA", numbers: "4 1 5 6", inC: "F C G Am" },
    ] },
    { id: 6007, title: "I Have a Reason to Praise the Lord", charts: [
      { video: "A1RuNvXWHmQ", numbers: "4 3 2 5 4 3 4 3 2 5 1", inC: "F Em Dm G F Em F Em Dm G C" },
    ] },
    { id: 198, title: "I Will Enter His Gate with Singing Hallelujah", charts: [
      { video: "op3ZmovHbRo", numbers: "6 2 6 5", inC: "Am Dm Am G" },
    ] },
    { id: 6008, title: "I Will Pray", artist: "Ebuka Songs", charts: [
      { video: "x5rhD-Qd_gE", numbers: "2 6 1 5", inC: "Dm Am C G" },
    ] },
    { id: 209, title: "Iba", artist: "Nathaniel Bassey", charts: [
      { video: "1432470055281748", numbers: "2 6 5 6\nor 2 6 3M 6", inC: "Dm Am G Am\nor Dm Am E Am" },
    ] },
    { id: 859, title: "Imela", artist: "Nathaniel Bassey", charts: [
      { video: "15Y93T_2V5Y", numbers: "1 5/7 2 4", inC: "C G/B Dm F" },
    ] },
    { id: 6009, title: "Jesus (You Are Able)", artist: "Ada Ehi", charts: [
      { video: "15Y93T_2V5Y", numbers: "1 5 2 4 6 5 4", inC: "C G Dm F Am G F" },
    ] },
    { id: 6010, title: "Jesus, You Are My Saviour", charts: [
      { video: "gA44eb7ry_I", numbers: "1 6 2 5", inC: "C Am Dm G", note: "Identified by the words on screen in the Ariaria praise lesson." },
    ] },
    { id: 258, title: "Kadosh", charts: [
      { video: "IABnuMkRj4A", numbers: "4 1 5 2", inC: "F C G Dm" },
    ] },
    { id: 548, title: "Living Hope", artist: "Phil Wickham", charts: [
      { video: "1432470055281748", numbers: "(4 1 5 6) ×3\nthen 4 5 1", inC: "(F C G Am) ×3\nthen F G C" },
    ] },
    { id: 284, title: "My Eyes Have Seen, My Ears Have Heard", charts: [
      { video: "A1RuNvXWHmQ", numbers: "1 4 1 5 1 4 1 5 1", inC: "C F C G C F C G C" },
    ] },
    { id: 6011, title: "New Generation", artist: "Ebuka Songs & Moses Bliss", charts: [
      { video: "mrDT1nNF0kA", numbers: "2 6 1 5", inC: "Dm Am C G" },
    ] },
    { id: 598, title: "Oceans (Where Feet May Fail)", artist: "Hillsong UNITED", charts: [
      { video: "1432470055281748", numbers: "6 4 1 5\nthen 2 6 1 5", inC: "Am F C G\nthen Dm Am C G" },
    ] },
    { id: 6012, title: "On Fire (Set My Heart on Fire)", artist: "Victoria Orenze", charts: [
      { video: "UXSURgh64Us", numbers: "6 4 1 5", inC: "Am F C G" },
    ] },
    { id: 6013, title: "On the Mountain, Down the Valley", charts: [
      { video: "A1RuNvXWHmQ", numbers: "4 1 5 1", inC: "F C G C" },
    ] },
    { id: 327, title: "Open the Floodgates of Heaven", charts: [
      { video: "JnEz1Datx_U", numbers: "1 5/7 6 4", inC: "C G/B Am F" },
    ] },
    { id: 332, title: "Our God", artist: "Chris Tomlin", charts: [
      { video: "15Y93T_2V5Y", numbers: "(6 4 1) ×2 2 5 [×2]\nthen 6 4 1 5", inC: "(Am F C) ×2 Dm G [×2]\nthen Am F C G", note: "The brackets follow the repeats in the lesson." },
    ] },
    { id: 6014, title: "Owo Oluwa Be", charts: [
      { video: "3ZyCaHu7PJg", numbers: "2 4 1 5", inC: "Dm F C G" },
    ] },
    { id: 6015, title: "Smile, Jesus Loves You", charts: [
      { video: "A1RuNvXWHmQ", numbers: "1 2 5 1", inC: "C Dm G C" },
    ] },
    { id: 6016, title: "Spirit Chant (Eyaya)", artist: "Victoria Orenze", charts: [
      { video: "1432470055281748", numbers: "4 5 6 3", inC: "F G Am Em" },
    ] },
    { id: 6017, title: "Stay with Me", artist: "Resimalex", charts: [
      { video: "6X6qiqIFUS4", numbers: "4 1 5", inC: "F C G", note: "These three changes are visible together in the clip." },
    ] },
    { id: 6018, title: "Tamuno Eh", charts: [
      { video: "A1RuNvXWHmQ", numbers: "1 3 4 2 5 5 1", inC: "C Em F Dm G G C" },
    ] },
    { id: 6019, title: "The Most Excellency Is Jesus", charts: [
      { video: "A1RuNvXWHmQ", numbers: "1 5 1 6 5 1", inC: "C G C Am G C", note: "Title as given in the lesson." },
    ] },
    { id: 536, title: "The Old Rugged Cross", charts: [
      { video: "-2", numbers: "5 1 4 1 3 4 2 1 5 1", inC: "G C F C Em F Dm C G C", note: "The complete chorus shown in the Facebook reel." },
    ] },
    { id: 6020, title: "The Things That Are Impossible", charts: [
      { video: "A1RuNvXWHmQ", numbers: "1 1/3 4 6 5 2 2 5 1", inC: "C C/E F Am G Dm Dm G C" },
    ] },
    { id: 6021, title: "To Your Glory", charts: [
      { video: "IABnuMkRj4A", numbers: "1 5 2 4", inC: "C G Dm F" },
    ] },
    { id: 6022, title: "Today, You Are the Miracle in My Life", charts: [
      { video: "A1RuNvXWHmQ", numbers: "1 4 5 1", inC: "C F G C", note: "Title as given in the lesson." },
    ] },
    { id: 6023, title: "Unquestionable You Are the Lord", charts: [
      { video: "A1RuNvXWHmQ", numbers: "(4 1 5 1) ×2", inC: "(F C G C) ×2" },
    ] },
    { id: 416, title: "Way Maker", artist: "Sinach", charts: [
      { video: "8ENvD-oIXl4", numbers: "4 1 5 6", inC: "F C G Am", note: "The video title says B flat. The bass chart on the board shows B." },
    ] },
    { id: 6024, title: "We Hail You, We Worship You", charts: [
      { video: "UXSURgh64Us", numbers: "4 5 [654] 2 3M 6", inC: "F G [A G F] Dm E Am", note: "The creator groups 654 together. The letters in brackets show the three notes." },
    ] },
    { id: 6025, title: "We Have Come to Praise the Lord", charts: [
      { video: "2F_HcOkjyik", numbers: "1 3 4 2 5 1", inC: "C Em F Dm G C", note: "The screen gives the chord roots as doh, mi, fa, re, sol, doh." },
    ] },
    { id: 427, title: "We Lift You High (Yahweh, Yahweh)", charts: [
      { video: "2Q993NHdtaI", numbers: "1 4 6 5", inC: "C F Am G" },
    ] },
    { id: 546, title: "What a Beautiful Name", artist: "Hillsong Worship", charts: [
      { video: "JnEz1Datx_U", numbers: "(1 5 6 5 4) ×2", inC: "(C G Am G F) ×2" },
    ] },
    { id: 450, title: "Wide as the Sky (Hands Up, Hearts Open Wide)", artist: "Matt Redman", charts: [
      { video: "JnEz1Datx_U", numbers: "4 1 6 5", inC: "F C Am G" },
    ] },
    { id: 604, title: "Worthy (Worthy Is Your Name)", artist: "Elevation Worship", charts: [
      { video: "UXSURgh64Us", numbers: "4 5 3 6", inC: "F G Em Am" },
    ] },
    { id: 6026, title: "Yahweh (All the Glory Belongs to You)", artist: "Mali Music", charts: [
      { video: "1RnXVPeMc84", numbers: "1 5 4 3 4", inC: "C G F Em F" },
    ] },
    { id: 464, title: "Yahweh Sabaoth", artist: "Nathaniel Bassey", charts: [
      { video: "IABnuMkRj4A", numbers: "1 2 3M 6 6 4 5 6", inC: "C Dm E Am Am F G Am" },
    ] },
    { id: 2958, title: "Yahweh Will Manifest Himself", artist: "Oasis Ministry", charts: [
      { video: "1432470055281748", numbers: "4 5 3 6", inC: "F G Em Am" },
      { video: "BqvAX1AKfgQ", numbers: "4 5 3\nthen 6 4 5\nthen 6", inC: "F G Em\nthen Am F G\nthen Am", note: "The three lines match the three phrases in the bass lesson." },
    ] },
    { id: 468, title: "Yeshua", artist: "Jesus Image", charts: [
      { video: "1432470055281748", numbers: "2 4 6 3\nor 2 4 6 5", inC: "Dm F Am Em\nor Dm F Am G" },
      { video: "UXSURgh64Us", numbers: "2 4 6 3/5", inC: "Dm F Am Em/G?", note: "This lesson writes 3/5. Em/G is the literal slash chord. The Facebook reel gives Em or G as two endings." },
    ] },
    { id: 465, title: "You Are Glorious, So Glorious", charts: [
      { video: "UXSURgh64Us", numbers: "4 5 6", inC: "F G Am" },
    ] },
    { id: 6027, title: "You’ve Been Faithful, Lord", charts: [
      { video: "A1RuNvXWHmQ", numbers: "2 5 1 6 2 [345] 1", inC: "Dm G C Am Dm [E F G] C", note: "The creator groups 345 together. The letters in brackets show the three notes." },
    ] },
  ];

  const byId = new Map(catalogue.songs.map(song => [song.id, song]));
  let added = 0;
  let filled = 0;
  let progressions = 0;
  for (const entry of lessons) {
    let song = byId.get(entry.id);
    if (!song) {
      song = {
        id: entry.id, title: entry.title, artist: entry.artist || 'Not confirmed',
        category: 'Music lesson', collections: ['Added RC437'], key: '',
        sections: [], notes: { lines: [] },
        source: { name: collection, url: videos[entry.charts[0].video].url }
      };
      catalogue.songs.push(song);
      byId.set(song.id, song);
      added++;
    } else if (!song.sections?.some(section => section.chords?.trim())) {
      filled++;
    }
    song.collections = [...new Set([...(song.collections || []), collection])];
    if (entry.title !== song.title && !song.aliases?.includes(entry.title)) {
      song.aliases = [...(song.aliases || []), entry.title];
    }
    if (entry.artist && entry.artist !== song.artist) song.lessonArtist = entry.artist;
    song.sections ||= [];
    for (const chart of entry.charts) {
      const video = videos[chart.video];
      song.sections.push({
        part: 'Resimalex · ' + video.label, chords: chart.numbers, letterChords: chart.inC,
        cue: chart.note || '', source: 'community',
        lesson: { title: entry.title, artist: entry.artist || '', practiceKey: 'C', ...video }
      });
      progressions++;
    }
  }

  catalogue.version = 'RC437';
  const stats = catalogue.stats;
  stats.total = stats.entries = catalogue.songs.length;
  stats.withSectionChords += added + filled;
  stats.sectionProgressions = stats.withSectionChords;
  stats.newSongsWithoutProgressions = stats.needsProgression = stats.total - stats.withSectionChords;
  stats.latestSongsAdded = added;
  stats.latestSectionProgressionsAdded = progressions;
  stats.latestMissingProgressionsFilled = filled;
  stats.latestLetterChordSongs = stats.latestCommunityChartSongs = added;
  stats.latestSimplifiedPracticeSongs = 0;
  Object.assign(catalogue.statistics, {
    storedSongs: stats.total, missingSongs: stats.needsProgression,
    newSongsRC437: added, progressionsCompletedRC437: filled,
    resimalexSongs: lessons.length, resimalexProgressions: progressions
  });
})();
