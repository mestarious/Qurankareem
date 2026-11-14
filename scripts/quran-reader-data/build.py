#!/usr/bin/env python3
"""One-off generator for the "Online" Quran reader's data files.

Inputs (downloaded separately, NOT committed):
  --tajweed  DIR   react-native-quran-tajweed/src/data  (MIT; Quran.com text_uthmani_tajweed)
  --indopak  FILE  IndoPak v9.6 Madinah "Ayah by Ayah" text (QuranWBW / Quran.com)
  --meta     FILE  quran-meta dist/HafsLists-*.js (MIT)

Outputs (committed) in src/data/quran/:
  tajweed.json   per surah -> per ayah -> flat [start, len, rule, ...] into the
                 app's bundled Uthmani text (quran.json). Only COLOUR RULES are
                 transferred; the displayed text stays the bundled text.
  indopak.json   per surah -> per ayah IndoPak string, verbatim.
  readerMeta.json  juz / ruku start positions as [surah, ayah].
"""
import argparse, difflib, glob, json, os, re, sys, unicodedata

ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'data', 'quran')
SKIP_RULES = {17, 18}  # tafkhim / tarqiq: not part of the standard colour scheme

NORM = {'ْ': 'S', 'ۡ': 'S', 'ى': 'ي', 'ٮ': 'ي',
        'ٗ': 'ً', 'ٞ': 'ٌ', 'ٖ': 'ٍ'}
DROP = {'ـ', '‌', '>'}

def is_mark(c): return unicodedata.category(c) == 'Mn'

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tajweed', required=True); ap.add_argument('--indopak', required=True)
    ap.add_argument('--meta', required=True)
    a = ap.parse_args()

    quran = json.load(open(os.path.join(ROOT, 'quran.json'), encoding='utf-8'))
    counts = [len(s['verses']) for s in quran]
    assert sum(counts) == 6236

    # ── tajweed rule transfer ────────────────────────────────────────────────
    out, total, unmatched, spans = [], 0, 0, 0
    for s in quran:
        d = json.load(open(os.path.join(a.tajweed, 'surah_%03d.json' % s['id']), encoding='utf-8'))
        assert len(d['ayahs']) == len(s['verses'])
        surah_out = []
        for v, ta in zip(s['verses'], d['ayahs']):
            ref = v['a']
            tchars, trules = [], []
            for text, rules in ta['s']:
                r = next((x for x in rules if x not in SKIP_RULES), -1)
                for c in text:
                    if c in DROP: continue
                    tchars.append(NORM.get(c, c)); trules.append(r)
            nref = [NORM.get(c, c) for c in ref]
            rule = [None] * len(ref)
            sm = difflib.SequenceMatcher(None, nref, tchars, autojunk=False)
            for i, j, n in sm.get_matching_blocks():
                for k in range(n): rule[i + k] = trules[j + k]
            total += len(ref); unmatched += sum(1 for x in rule if x is None)
            for i in range(len(ref)):            # unmatched char: inherit from its cluster
                if rule[i] is None:
                    if is_mark(ref[i]) and i > 0 and rule[i - 1] is not None: rule[i] = rule[i - 1]
                    elif i + 1 < len(ref) and is_mark(ref[i + 1]) and rule[i + 1] is not None: rule[i] = rule[i + 1]
                    else: rule[i] = -1
            flat, i = [], 0
            while i < len(ref):
                if rule[i] < 0: i += 1; continue
                j = i
                while j < len(ref) and rule[j] == rule[i]: j += 1
                flat += [i, j - i, rule[i]]; spans += 1; i = j
            surah_out.append(flat)
        out.append(surah_out)
    print('tajweed: chars %d, unmatched %d (%.3f%%), spans %d' % (total, unmatched, 100.0 * unmatched / total, spans))
    json.dump(out, open(os.path.join(ROOT, 'tajweed.json'), 'w'), separators=(',', ':'))

    # ── IndoPak text (verbatim) ──────────────────────────────────────────────
    ip = [[] for _ in counts]
    for line in open(a.indopak, encoding='utf-8'):
        line = line.rstrip('\n').rstrip('\r')
        if not line: continue
        key, text = line.split('\t', 1)
        su, ay = map(int, key.split(':'))
        assert ay == len(ip[su - 1]) + 1, key
        ip[su - 1].append(text)
    assert [len(x) for x in ip] == counts
    json.dump(ip, open(os.path.join(ROOT, 'indopak.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))

    # ── juz / ruku starts ────────────────────────────────────────────────────
    js = open(a.meta, encoding='utf-8').read()
    def lst(name):
        body = re.search(name + r':\s*\[(.*?)\n\t\]', js, re.S).group(1)
        return [int(x) for x in re.sub(r'\s+', '', body).split(',') if x]
    def pos(gid):
        for si, c in enumerate(counts):
            if gid <= c: return [si + 1, gid]
            gid -= c
        raise ValueError
    juz = [pos(g) for g in lst('JuzList')[1:-1]]
    ruku = [pos(g) for g in lst('RukuList')[1:-1]]
    assert len(juz) == 30 and juz[0] == [1, 1] and juz[1] == [2, 142] and juz[29] == [78, 1], juz[:3]
    print('juz', len(juz), 'ruku', len(ruku))
    json.dump({'juz': juz, 'ruku': ruku}, open(os.path.join(ROOT, 'readerMeta.json'), 'w'), separators=(',', ':'))

if __name__ == '__main__':
    main()
