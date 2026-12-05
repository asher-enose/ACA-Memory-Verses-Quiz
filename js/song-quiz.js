/* Song questions use numbered stanzas from the booklet and the existing quiz UI. */
(() => {
  'use strict';

  const data = window.SONG_DATA;
  const types = ['songFill', 'songFinish', 'songNext', 'songTitle', 'songLyric',
    'songMeaning', 'songFromMeaning', 'songOrder', 'songFlash'];
  const eventTypes = types.filter((type) => type !== 'songFlash');
  const all = {};
  const banks = {};
  const clean = (text) => text.replace(/[^\p{L}\p{M}\p{N}\s]/gu, '').trim().toLowerCase();
  const words = (line) => line.trim().split(/\s+/);
  const optionText = (option) => typeof option === 'string' ? option : option.text;

  function shuffle(items, random) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function seedRandom(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeBank(songs) {
    const lyrics = songs.flatMap((song) => song.stanzas.flatMap((stanza) =>
      stanza.map(([text, meaning], targetLine) => ({
        song, text, meaning, stanza, targetLine, lyricKey: clean(text), meaningKey: clean(meaning),
      }))));
    const vocabulary = [...new Set(lyrics.flatMap(({ text }) => words(text).map(clean)))];
    const meanings = lyrics.filter(({ meaningKey, lyricKey }) => meaningKey && meaningKey !== lyricKey);
    const bank = new Map();
    const songLines = new Map(songs.map((song) =>
      [song, new Set(song.stanzas.flatMap((stanza) => stanza.map(([text]) => clean(text))))]));
    const safeLyrics = (song, lyricKey) => lyrics.filter((line) => line.song !== song &&
      !songLines.get(song).has(line.lyricKey) && !songLines.get(line.song).has(lyricKey));

    for (const song of songs) {
      const ownTitle = `${song.n}. ${song.ref}`;
      song.stanzas.forEach((stanza, si) => {
        if (!stanza.length) return;
        const stanzaText = stanza.map(([text]) => text);
        const part = si ? `${song.stanzaLabel} ${si}` : song.refrainLabel;
        const ref = `${ownTitle} · ${part}`;
        const opening = stanzaText[0];
        const stanzaCue = `${ownTitle} · ${opening}`;
        const base = { n: song.n, ref, text: stanzaText.join('\n'), lines: stanzaText, video: song.video };
        const add = (type, li, v, props) => bank.set(`${song.n}:${type}:${si}:${li}`, { type, v, ...props });
        add('songFlash', 0, { ...base, ref: stanzaCue }, { detail: ownTitle, prompt: opening });
        if (stanzaText.length >= 2 && new Set(stanzaText).size === stanzaText.length) {
          add('songOrder', 0, base, { order: stanzaText });
        }
        stanza.forEach(([text, meaning], li) => {
          const lyricKey = clean(text);
          const meaningKey = clean(meaning);
          const v = { ...base, text, meaning, targetLine: li };
          const choices = (type, prompt, correct, wrong, detail = '', target = v) => {
            const used = new Set([clean(optionText(correct)), '']);
            const distinct = [];
            const offset = (song.n * 31 + si * 13 + li * 7) % wrong.length;
            for (let i = 0; i < wrong.length && distinct.length < 24; i++) {
              const item = wrong[(offset + i) % wrong.length];
              const key = clean(optionText(item));
              if (used.has(key)) continue;
              used.add(key);
              distinct.push(item);
            }
            if (distinct.length >= 3) add(type, li, target, { prompt, correct, wrong: distinct, detail });
          };
          const otherSongs = safeLyrics(song, lyricKey);
          const parts = words(text);
          if (parts.length >= 2) {
            const wi = parts.findIndex((word, i) => i > 0 && clean(word).length >= 4);
            if (wi > 0) {
              const answer = parts[wi];
              const prompt = {
                lines: stanzaText,
                targetLine: li,
                before: parts.slice(0, wi).join(' '),
                after: parts.slice(wi + 1).join(' '),
              };
              choices('songFill', prompt, answer,
                vocabulary.filter((word) => Math.abs(word.length - clean(answer).length) <= 2), ownTitle);
            }
            const split = Math.ceil(parts.length / 2);
            const start = parts.slice(0, split).join(' ');
            if (stanzaText.filter((line) => line.startsWith(`${start} `)).length === 1) {
              const endings = stanzaText.filter((line) => line !== text)
                .concat(otherSongs.map((line) => line.text))
                .map((line) => words(line).slice(-(parts.length - split)).join(' '));
              const prompt = { lines: stanzaText, targetLine: li, before: start, after: '' };
              choices('songFinish', prompt, parts.slice(split).join(' '), endings, ownTitle);
            }
          }
          if (li + 1 < stanza.length && stanzaText.filter((line) => clean(line) === lyricKey).length === 1) {
            const [next, nextMeaning] = stanza[li + 1];
            const prompt = stanzaText.map((line, i) => i === li + 1 ? null : line);
            const alternatives = stanzaText.concat(safeLyrics(song, clean(next)).map((line) => line.text));
            choices('songNext', prompt, next, alternatives.filter((line) => clean(line) !== lyricKey), ownTitle,
              { ...base, ref: stanzaCue, text: next, meaning: nextMeaning, targetLine: li + 1 });
          }
          choices('songTitle', base.text, ownTitle, songs.filter((other) => other !== song && !songLines.get(other).has(lyricKey))
            .map((other) => `${other.n}. ${other.ref}`), '', base);
          const lineInStanza = { text, stanza, targetLine: li };
          choices('songLyric', ownTitle, lineInStanza, otherSongs);
          if (meaningKey && meaningKey !== lyricKey) {
            choices('songMeaning', { lines: stanzaText, targetLine: li }, meaning,
              meanings.filter((line) => line.lyricKey !== lyricKey).map((line) => line.meaning), ownTitle);
            choices('songFromMeaning', meaning, lineInStanza,
              meanings.filter((line) => line.meaningKey !== meaningKey), ref);
          }
        });
      });
    }
    return bank;
  }

  for (const code of ['en', 'ta']) {
    all[code] = data.titles.map((titles, i) => ({ n: i + 1, ref: titles[code === 'ta' ? 1 : 0],
      stanzas: data[code][i + 1] || [], stanzaLabel: code === 'ta' ? 'சரணம்' : 'Stanza',
      refrainLabel: code === 'ta' ? 'பல்லவி' : 'Refrain', video: data.videos[i + 1] }));
  }

  function build(code, from, to, count, selected, seed) {
    const random = seed === undefined ? Math.random : seedRandom(seed);
    const bank = banks[code] ||= makeBank(all[code]);
    const other = code === 'en' ? 'ta' : 'en';
    const common = seed === undefined ? null : (banks[other] ||= makeBank(all[other]));
    const canonical = common ? (code === 'en' ? bank : common) : bank;
    const bySong = new Map();
    for (const [id, q] of canonical) {
      if (q.v.n < from || q.v.n > to || !selected.includes(q.type) || !bank.has(id) || (common && !common.has(id))) continue;
      if (!bySong.has(q.v.n)) bySong.set(q.v.n, []);
      bySong.get(q.v.n).push(id);
    }
    const ids = [];
    const used = new Set();
    if (!bySong.size) return [];
    while (ids.length < count) {
      for (const pool of shuffle([...bySong.values()], random)) {
        if (ids.length === count) break;
        let candidates = pool.filter((id) => !used.has(id));
        if (!candidates.length) candidates = pool;
        const id = candidates[Math.floor(random() * candidates.length)];
        ids.push(id);
        used.add(id);
      }
    }
    return ids.map((id) => {
      // Draw once per ID so different choice pool sizes cannot desynchronize group events.
      const localRandom = seedRandom(Math.floor(random() * 4294967296));
      const { wrong, correct, order, ...q } = bank.get(id);
      if (order) {
        const chips = shuffle(order, localRandom);
        if (chips.every((line, i) => line === order[i])) chips.push(chips.shift());
        return { ...q, chips, answer: order, placed: [] };
      }
      if (!wrong) return q;
      const selectedOptions = shuffle([correct, ...shuffle(wrong, localRandom).slice(0, 3)], localRandom);
      const result = { ...q, options: selectedOptions.map(optionText), answer: selectedOptions.indexOf(correct) };
      if (typeof correct !== 'string') {
        result.optionStanzas = selectedOptions.map(({ stanza, targetLine }) => ({
          lines: stanza.map(([text]) => text),
          targetLine,
        }));
      }
      return result;
    });
  }

  window.SongQuiz = { all, types, eventTypes, build };
})();
