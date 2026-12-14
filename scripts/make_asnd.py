"""Build assets/bibles/ASND.json.gz from Biblica's free "Open Tagalog Contemporary Bible 2025" download
(the folder of RTF files, one per book, named by USFM code: GEN.rtf … REV.rtf).

The text is Copyright Biblica, Inc. under Creative Commons Attribution-ShareAlike 4.0 (CC BY-SA 4.0),
so the converted file stays under that same license (see assets/bibles/ASND-LICENSE.txt).

usage: python3 -I scripts/make_asnd.py <folder with the .rtf files> <output .json.gz>
Section headings, cross references and footnotes are left out; footnote marks (*) are taken out of the verses.
"""
import gzip
import json
import os
import re
import sys

CODES = ('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO '
         'OBA JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE '
         '1JN 2JN 3JN JUD REV').split()
END = r'\\par\\pard\\plain\\hyphpar\}'


def uni(m):
    n = int(m.group(1))
    return chr(n + 65536 if n < 0 else n)


def plain(s):
    s = re.sub(r'\\u(-?\d+)\?', uni, s)
    s = re.sub(r"\\'([0-9a-fA-F]{2})", lambda m: bytes([int(m.group(1), 16)]).decode('cp1252'), s)
    s = re.sub(r'\\[a-zA-Z]+-?\d* ?', ' ', s)          # other RTF control words
    s = s.replace('{', '').replace('}', '')
    s = s.replace('*', '')                              # footnote marks
    s = (s.replace('\u02bc', '\u2019').replace('\u00a0', ' ').replace('\u202f', '').replace('\u2009', '')
          .replace('\u2011', '-'))
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'\s+([,.;:!?”’)])', r'\1', s)
    return s


def book(text):
    text = re.sub(r'\{\\s6 .*?' + END + END, ' ', text, flags=re.S)                           # section headings
    text = re.sub(r'\{\{\\b \} \{\\b \d+:[^}]*\}.*?' + END, ' ', text, flags=re.S)             # footnotes
    parts = re.split(r'\{\\s2 \\afs21\{\\b [^{}]*?(\d+)' + END + END, text)
    chapters = {}
    for i in range(1, len(parts), 2):
        ch = int(parts[i])
        body = re.sub(r'\{\\b (\d+)(?:-(\d+))?\}', lambda m: f'\x01{m.group(1)}-{m.group(2) or m.group(1)}\x02', parts[i + 1])
        verses = {}
        for seg in body.split('\x01')[1:]:
            rng, _, words = seg.partition('\x02')
            a, b = (int(x) for x in rng.split('-'))
            t = plain(words)
            if a in verses:
                verses[a] += ' ' + t
            else:
                verses[a] = t
            for v in range(a + 1, b + 1):
                verses.setdefault(v, '')                # joined verses: the words are under the first number
        chapters[ch] = verses
    out = []
    for ch in range(1, max(chapters) + 1):
        vs = chapters.get(ch, {})
        out.append([vs.get(v, '') for v in range(1, (max(vs) if vs else 0) + 1)])
    return out


def main(src, dst):
    books = []
    for code in CODES:
        with open(os.path.join(src, code + '.rtf'), encoding='latin-1') as f:
            books.append(book(f.read()))
    data = {
        'abbr': 'ASND', 'name': 'Ang Salita ng Diyos (2025)', 'lang': 'Tagalog',
        'license': 'Ang Salita ng Diyos © 2009, 2011, 2014, 2025 Biblica, Inc. · CC BY-SA 4.0 · free at open.bible',
        'books': books,
    }
    with gzip.open(dst, 'wt', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print('books', len(books), 'chapters', sum(len(b) for b in books), 'verses', sum(len(c) for b in books for c in b))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
