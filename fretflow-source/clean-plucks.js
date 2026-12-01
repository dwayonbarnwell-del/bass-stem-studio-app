// Confirm notes in exposed bass passages using the string period and the change in its overtones.
window.BassPluckReview = (() => {
  'use strict';
  const rate = 11025, hop = 55, firstMidi = 23, lastMidi = 74;
  const tones = lastMidi - firstMidi + 1;
  const periods = Array.from({length: tones}, (_, i) => rate / (3 * 440 * 2 ** ((firstMidi + i - 69) / 12)));
  const overtones = Array.from({length: 14}, (_, i) => ({
    interval: 12 * Math.log2(i + 1), weight: .58 / (i + 1) ** .65, odd: i % 2 === 0
  }));
  const pause = () => new Promise(resolve => setTimeout(resolve, 0));
  function quantile(values, fraction) {
    if (!values.length) return 0;
    const ordered = values.slice().sort((a, b) => a - b);
    const at = (ordered.length - 1) * fraction, lo = Math.floor(at);
    return ordered[lo] + (at - lo) * (ordered[Math.ceil(at)] - ordered[lo]);
  }
  async function mono(audio, active) {
    const left = audio.getChannelData(0), right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left;
    const step = audio.sampleRate / rate;
    const result = new Float32Array(Math.ceil(left.length / step));
    let peak = 0;
    for (let j = 0; j < result.length; j++) {
      if (j % 65536 === 0) { await pause(); if (!active()) return null; }
      const a = Math.floor(j * step), b = Math.min(left.length, Math.max(a + 1, Math.floor((j + 1) * step)));
      let value = 0;
      for (let i = a; i < b; i++) value += (left[i] + right[i]) * .5;
      result[j] = value / (b - a); peak = Math.max(peak, Math.abs(result[j]));
    }
    if (peak < .0001) return null;
    const gain = .9 / peak;
    for (let j = 0; j < result.length; j++) result[j] *= gain;
    return result;
  }
  function spectrumReader(signal, length, size) {
    const real = new Float64Array(size), imag = new Float64Array(size);
    const taper = Float64Array.from({length}, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (length - 1)));
    return (centre, bins) => {
      real.fill(0, length); imag.fill(0);
      const start = Math.round(centre * rate) - (length >> 1);
      for (let i = 0; i < length; i++) real[i] = (signal[start + i] || 0) * taper[i];
      window.BassStemTransforms.fftInPlace(real, imag);
      for (let i = 0; i < bins.length; i++) bins[i] = Math.hypot(real[i], imag[i]);
    };
  }
  async function findAttacks(signal, active) {
    const read = spectrumReader(signal, 243, 512);
    const bins = new Float64Array(240), history = Array.from({length: 3}, () => new Float64Array(bins.length));
    const frames = Math.ceil(signal.length / hop), flux = new Float32Array(frames);
    const cuts = [2, 12, 47, 185, bins.length];
    for (let i = 0; i < frames; i++) {
      if (!(i % 220)) { await pause(); if (!active()) return []; }
      read(i * hop / rate, bins);
      const old = history[i % 3];
      for (let band = 1; band < cuts.length; band++) {
        let change = 0;
        for (let k = cuts[band - 1]; k < cuts[band]; k++) {
          const log = Math.log1p(16 * bins[k]);
          change += Math.max(0, log - old[k]); old[k] = log;
        }
        if (i >= 3) flux[i] += .25 * change / (cuts[band] - cuts[band - 1]);
      }
    }
    const peaks = [];
    for (let i = 2; i + 1 < frames; i++) {
      if (flux[i] < .14 || flux[i - 1] > flux[i] || flux[i + 1] >= flux[i]) continue;
      const prev = peaks.at(-1);
      if (prev !== undefined && i - prev < 12) {
        if (flux[i] > flux[prev]) peaks[peaks.length - 1] = i;
      } else peaks.push(i);
    }
    if (!peaks.length || peaks[0] > 10) peaks.unshift(0);
    return peaks.map(i => {
      let edge = i;
      while (edge > Math.max(0, i - 4) && flux[edge - 1] > .20 * flux[i]) edge--;
      const background = quantile(Array.from(flux.subarray(Math.max(0, i - 17), i + 18)), .5);
      return {time: Math.max(0, edge * hop / rate - .004), flux: flux[i], rise: flux[i] / (.025 + background)};
    });
  }
  function harmonicProfile(spectrum) {
    const vote = new Float64Array(tones), support = new Float64Array(tones), fundamental = new Float64Array(tones);
    let peak = 0, total = 0;
    for (let k = 5; k < spectrum.length - 1; k++) peak = Math.max(peak, spectrum[k]);
    for (let k = 5; k < spectrum.length - 1; k++) {
      const w = spectrum[k];
      if (w < .018 * peak || w <= .0001 || spectrum[k - 1] >= w || spectrum[k + 1] > w) continue;
      const l = Math.log(spectrum[k - 1] + 1e-9), r = Math.log(spectrum[k + 1] + 1e-9), c = Math.log(w);
      const off = Math.max(-.5, Math.min(.5, .5 * (l - r) / (l + r - 2 * c || 1)));
      const pitch = 69 + 12 * Math.log2((k + off) * rate / (2048 * 440));
      total += w;
      for (const h of overtones) {
        const p = pitch - h.interval, m = Math.round(p), error = Math.abs(p - m);
        if (m < firstMidi) break;
        if (m > lastMidi || error >= .46) continue;
        const idx = m - firstMidi;
        support[idx] += w;
        vote[idx] += w * (h.weight * (1 - (error / .55) ** 2) + .29 + (error < .23 ? .06 : 0) + (h.odd ? .06 : 0));
        if (!h.interval) fundamental[idx] += w;
      }
    }
    for (let m = 0; m < tones; m++) { vote[m] = vote[m] / (total || 1) + .04 * fundamental[m] / (peak || 1);
      support[m] /= total || 1; }
    return {vote, support, peak};
  }
  function periodicReader(signal) {
    const size = Math.ceil(signal.length / 3);
    const low = new Float32Array(size), mid = new Float32Array(size);
    let a = 0, b = 0, c = 0, d = 0;
    const slow = 1 - Math.exp(-2 * Math.PI * 270 / rate), fast = 1 - Math.exp(-2 * Math.PI * 900 / rate);
    for (let i = 0; i < signal.length; i++) {
      a += slow * (signal[i] - a); b += slow * (a - b);
      c += fast * (signal[i] - c); d += fast * (c - d);
      if (i % 3 === 0) { low[i / 3] = b; mid[i / 3] = d; }
    }
    const lags = Math.ceil(periods[0]) + 1, samples = 123;
    function measure(input, time) {
      const offset = Math.max(0, Math.round(time * rate / 3)), corr = new Float64Array(lags + 1);
      if (offset + samples + lags > input.length) return corr;
      let energy = 0;
      for (let j = 0; j < samples; j++) energy += input[offset + j] ** 2;
      for (let lag = 1; lag <= lags; lag++) {
        let cross = 0, other = 0;
        for (let j = 0; j < samples; j++) {
          const shifted = input[offset + j + lag];
          cross += input[offset + j] * shifted; other += shifted * shifted;
        }
        corr[lag] = cross / (Math.sqrt(energy * other) + 1e-10);
      }
      return corr;
    }
    return (time, end) => {
      const score = new Float64Array(tones), frequency = new Float64Array(tones);
      for (const [input, weight] of [[low, .30], [mid, .70]]) {
        for (const age of [.012, .040, .078]) {
          const corr = measure(input, Math.min(time + age, Math.max(time, end - .025)));
          const at = lag => { const k = Math.floor(lag); return corr[k] + (lag - k) * (corr[k + 1] - corr[k]); };
          for (let m = 0; m < tones; m++) {
            const lag = periods[m], same = Math.max(0, at(lag));
            frequency[m] += weight * same / 3;
            score[m] += weight * (same - .23 * Math.max(0, at(lag / 2), at(lag / 3))) / 3;
          }
        }
      }
      return {score, frequency};
    };
  }
  const strongest = a => { let best = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[best]) best = i; return best; };
  async function observe(signal, active) {
    const all = await findAttacks(signal, active);
    if (!active()) return [];
    const peaks = all.filter(e => !e.time || (e.flux >= .24 && e.rise >= 2.1));
    const read = spectrumReader(signal, 827, 2048), periodic = periodicReader(signal);
    const events = [], bins = 624, duration = signal.length / rate;
    const samples = Array.from({length: 4}, () => new Float64Array(bins)), earlier = new Float64Array(bins), later = new Float64Array(bins);
    for (let i = 0; i < peaks.length; i++) {
      if (!(i % 18)) { await pause(); if (!active()) return []; }
      const e = peaks[i], time = e.time, end = peaks[i + 1]?.time ?? duration;
      if (end - time < .044 || (time && (e.flux < .22 || e.rise < 1.75))) continue;
      const [before, onset, ring, tail] = samples;
      read(time - .042, before); read(time + .034, onset);
      read(Math.min(time + .069, end - .005), ring); read(Math.min(time + .115, end - .002), tail);
      for (let k = 0; k < bins; k++) {
        earlier[k] = Math.max(0, (onset[k] + ring[k]) / 2 - .95 * before[k]);
        later[k] = Math.max(0, (ring[k] + tail[k]) / 2 - .75 * before[k]);
      }
      const attack = harmonicProfile(earlier), decay = harmonicProfile(later), full = harmonicProfile(tail);
      const s = Float64Array.from(attack.vote, (v, m) => .38 * v + .37 * decay.vote[m] + .25 * full.vote[m]);
      const m = strongest(s), ac = periodic(time, end);
      events.push({...e, end, s, ac, midi: m + firstMidi, fit: (attack.support[m] + decay.support[m]) / 2,
        level: full.peak, novelty: Math.max(attack.peak, decay.peak) / Math.max(.05, full.peak), clarity: full.support[m]});
    }
    return events;
  }
  function median(values) {
    if (!values.length) return 0;
    const sorted = values.sort((a, b) => a - b), mid = sorted.length >> 1;
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  function hasBassNotes(notes) {
    const low = notes.filter(n => n.midi <= 49);
    return low.length >= 4 && low.length >= .25 * notes.length && low.filter(n => n.midi <= 45).length >= 3;
  }
  function selectPeaks(events, raw) {
    if (!events.length) return [];
    const cutoff = Math.max(.35, .8 * quantile(events.map(e => e.flux), .75));
    const loud = events.filter(e => e.flux > cutoff && e.rise > 3);
    if (loud.length < 3) return [];
    const fit = median(loud.map(e => e.fit));
    const stable = median(loud.map(e => {
      const m = strongest(e.s.map((v, i) => v + .8 * e.ac.score[i]));
      return e.ac.frequency[m];
    }));
    if (stable < .79 || fit < .48 || median(loud.map(e => e.rise)) < 6.5) return [];
    const confirmed = [];
    let rawIndex = 0, left = 0, right = 0;
    for (const e of events) {
      while (rawIndex < raw.length && raw[rawIndex].start < e.time - .08) rawIndex++;
      while (events[left].time < e.time - 2) left++;
      while (right < events.length && events[right].time < e.time + 2) right++;
      const localLevel = quantile(events.slice(left, right).map(p => p.flux), .82);
      const attacked = e.time === 0 ? e.level > 3 && e.novelty > .54 :
        e.flux >= Math.max(.29, .44 * localLevel) && e.rise >= 2.7 && e.novelty > .26;
      if (!attacked || e.level < .55) continue;
      // A slap can have a louder overtone than its root. Natural harmonics can
      // ring above a previous string, so favour the newly struck frequencies there.
      const weight = e.midi >= 49 && fit > .77 && e.fit > .49 ? .06 : Math.max(.10, Math.min(2.75, (.90 - fit) * 7));
      const scores = e.s.map((v, i) => v + weight * e.ac.score[i]);
      for (let j = rawIndex; j < raw.length && raw[j].start < e.time + .08; j++) {
        const m = raw[j].midi, idx = m - firstMidi;
        if (idx < 0 || idx >= tones || e.ac.frequency[idx] <= .63 || (fit >= .73 && Math.abs(m - e.midi) > 2)) continue;
        scores[idx] += .14 * (1 - Math.abs(raw[j].start - e.time) / .10);
      }
      const idx = strongest(scores), period = e.ac.frequency[idx], spectrum = e.s[idx];
      if ((period < .46 && spectrum < .48) || (spectrum < .11 && period < .8) || (e.fit < .48 && period < .47)) continue;
      const changesPitch = e.rise > 3.3 && ((period > .74 && spectrum > .20) ||
        (period > .89 && spectrum > .13) || (fit > .75 && e.fit > .50 && spectrum > .46));
      confirmed.push({ ...e, midi: idx + firstMidi, changesPitch, priority: e.flux * Math.min(15, e.rise) ** .35 });
    }
    return confirmed;
  }

  function noteEnd(signal, onset, next) {
    // Follow the string's decay and stop at the next distinct pluck or silence.
    const limit = Math.min(next, signal.length / rate, onset + 4);
    let peak = 0, quiet = 0;
    for (let t = onset; t < limit; t += .016) {
      const start = Math.floor(t * rate), count = Math.min(176, signal.length - start);
      let energy = 0;
      for (let i = 0; i < count; i += 2) energy += signal[start + i] ** 2;
      peak = Math.max(peak, energy);
      quiet = peak > .00001 && energy < .010 * peak ? quiet + 1 : 0;
      if (quiet >= 3 && t - onset > .075) return Math.max(onset + .05, t - .032);
    }
    return limit;
  }

  function reconcile(signal, notes, attacks, allow) {
    const out = notes.slice(), used = new Set();
    attacks.forEach((e, i) => { e.stop = attacks[i + 1]?.time ?? signal.length / rate; });
    // Match the clearest physical attack first. One pluck can confirm only one note.
    for (const e of attacks.sort((a, b) => b.priority - a.priority)) {
      let best = -1, cost = Infinity;
      for (let j = 0; j < out.length; j++) {
        const distance = Math.abs(out[j].start - e.time);
        const c = distance - (out[j].midi === e.midi ? .012 : 0);
        if (distance < .082 && c < cost) { best = j; cost = c; }
      }
      if (used.has(best)) continue;
      const n = out[best], distance = n ? Math.abs(n.start - e.time) : Infinity;
      if (n && n.midi === e.midi) {
        if ((e.rise > 4 || e.novelty > 1) && e.time < n.end - .015) out[best] = {...n, start: e.time};
        used.add(best);
      } else if (n && distance < .070 && e.changesPitch && !n.slideDirection) {
        const note = {...n, start: e.time, end: Math.max(e.time + .052, n.end), midi: e.midi};
        if (allow(note)) { out[best] = note; used.add(best); }
      } else if (distance > .06) {
        const note = {start: e.time, end: noteEnd(signal, e.time, e.stop), midi: e.midi, source: 'estimated-bass-stem'};
        if (note.end - note.start >= .035 && allow(note)) { used.add(out.length); out.push(note); }
      }
    }
    return out;
  }
  async function review(audio, notes, raw, active, allow) {
    if (!active() || !hasBassNotes(notes) || notes.some(n => n.manual)) return notes;
    const result = [];
    let changed = false;
    // Small overlapping windows keep memory bounded on phones. Each note is
    // committed once, even if its measured attack crosses a window boundary.
    const section = 36, padding = 2;
    for (let start = 0; start < audio.duration; start += section) {
      if (!active()) return notes;
      const stop = Math.min(audio.duration, start + section);
      const from = Math.max(0, start - padding), to = Math.min(audio.duration, stop + padding);
      const first = Math.floor(from * audio.sampleRate), last = Math.ceil(to * audio.sampleRate);
      const offset = first / audio.sampleRate;
      const nearby = notes.filter(n => n.start >= from && n.start < to);
      const segment = {sampleRate: audio.sampleRate, numberOfChannels: audio.numberOfChannels,
        getChannelData: i => audio.getChannelData(i).subarray(first, last)};
      let local = nearby.map(n => ({...n, start: n.start - offset, end: n.end - offset, original: n}));
      if (hasBassNotes(nearby)) {
        const signal = await mono(segment, active);
        if (!active()) return notes;
        if (signal) {
          const observed = await observe(signal, active);
          if (!active()) return notes;
          const candidates = raw.filter(n => n.start >= from - .08 && n.start < to + .08)
            .map(n => ({midi: n.midi, start: n.start - offset}));
          const peaks = selectPeaks(observed, candidates);
          if (peaks.length) local = reconcile(signal, local, peaks,
            n => allow({...n, start: n.start + offset, end: n.end + offset}));
        }
      }
      for (const n of local) {
        const owner = n.original?.start ?? n.start + offset;
        if (owner < start || owner >= stop) continue;
        if (n.original && n.midi === n.original.midi && n.start === n.original.start - offset) {
          result.push(n.original);
        } else {
          const {original, ...note} = n;
          result.push({...note, start: note.start + offset, end: Math.min(audio.duration, note.end + offset)});
          changed = true;
        }
      }
    }
    if (!changed || !active()) return notes;
    const originals = new Set(notes);
    result.sort((a, b) => a.start - b.start);
    return result.flatMap((n, i) => {
      const next = result[i + 1];
      if (!next || next.start >= n.end || (originals.has(n) && originals.has(next))) return [n];
      return next.start - n.start >= .02 ? [{...n, end: next.start}] : [];
    });
  }
  return {review};
})();
