"""Measures and writes the lettering: advance widths, ink bounds and kerning from the font files, and SVG text."""
import os
import struct
from functools import lru_cache
from xml.sax.saxutils import escape

HERE = os.path.dirname(os.path.abspath(__file__))
UNIT = 11700  # square px per district


class Face:
    """Advance widths, ink bounds and GPOS pair kerning from a TTF, so lines can be justified without a browser."""

    def __init__(self, name):
        self.b = b = open(f'{HERE}/fonts/{name}.ttf', 'rb').read()
        self.t = {b[12 + 16 * i:16 + 16 * i].decode(): struct.unpack('>II', b[20 + 16 * i:28 + 16 * i])
                  for i in range(self.u16(4))}
        head, hhea, os2 = (self.t[k][0] for k in ('head', 'hhea', 'OS/2'))
        self.em = self.u16(head + 18)
        self.longloca = self.u16(head + 50)
        self.nh = self.u16(hhea + 34)
        self.cap = self.i16(os2 + 88) / self.em
        self.cmap = self._cmap()
        self.pairs = self._kern()

    def u16(self, o): return struct.unpack_from('>H', self.b, o)[0]
    def i16(self, o): return struct.unpack_from('>h', self.b, o)[0]
    def u32(self, o): return struct.unpack_from('>I', self.b, o)[0]

    def _cmap(self):
        c = self.t['cmap'][0]
        for i in range(self.u16(c + 2)):
            s = c + self.u32(c + 8 + 8 * i)
            if self.u16(s) == 4:
                break
        n, m = self.u16(s + 6), {}
        for i in range(0, n, 2):
            end, start = self.u16(s + 14 + i), self.u16(s + 16 + n + i)
            delta, ro = self.u16(s + 16 + 2 * n + i), s + 16 + 3 * n + i
            r = self.u16(ro)
            for ch in range(start, min(end, 0x2FFF) + 1):
                g = (ch + delta) & 65535
                if r:
                    g = self.u16(ro + r + 2 * (ch - start))
                    g = (g + delta) & 65535 if g else 0
                m[ch] = g
        return m

    def _cov(self, o):
        n = self.u16(o + 2)
        if self.u16(o) == 1:
            return {self.u16(o + 4 + 2 * i): i for i in range(n)}
        d = {}
        for i in range(n):
            a, z, k = struct.unpack_from('>HHH', self.b, o + 4 + 6 * i)
            d.update({g: k + g - a for g in range(a, z + 1)})
        return d

    def _cls(self, o):
        if self.u16(o) == 1:
            a = self.u16(o + 2)
            return {a + i: self.u16(o + 6 + 2 * i) for i in range(self.u16(o + 4))}
        d = {}
        for i in range(self.u16(o + 2)):
            a, z, k = struct.unpack_from('>HHH', self.b, o + 4 + 6 * i)
            d.update({g: k for g in range(a, z + 1)})
        return d

    def _kern(self):
        if 'GPOS' not in self.t:
            return []
        g = self.t['GPOS'][0]
        feats, looks = g + self.u16(g + 6), g + self.u16(g + 8)
        idx = set()
        for i in range(self.u16(feats)):
            if self.b[feats + 2 + 6 * i:feats + 6 + 6 * i] == b'kern':
                f = feats + self.u16(feats + 6 + 6 * i)
                idx |= {self.u16(f + 4 + 2 * j) for j in range(self.u16(f + 2))}
        out = []
        for i in sorted(idx):
            l, subs = looks + self.u16(looks + 2 + 2 * i), []
            for j in range(self.u16(l + 4)):
                s, kind = l + self.u16(l + 6 + 2 * j), self.u16(l)
                if kind == 9:
                    kind, s = self.u16(s + 2), s + self.u32(s + 4)
                if kind != 2 or not self.u16(s + 4) & 4:
                    continue
                f1, f2 = self.u16(s + 4), self.u16(s + 6)
                n1, n2, xo = bin(f1).count('1'), bin(f2).count('1'), 2 * bin(f1 & 3).count('1')
                cov = self._cov(s + self.u16(s + 2))
                if self.u16(s) == 1:
                    subs.append((1, s, cov, 2 + 2 * (n1 + n2), xo))
                else:
                    subs.append((2, s, cov, 2 * (n1 + n2), xo, self._cls(s + self.u16(s + 8)),
                                 self._cls(s + self.u16(s + 10)), self.u16(s + 14)))
            out.append(subs)
        return out

    @lru_cache(None)
    def kern(self, a, b):
        k = 0
        for subs in self.pairs:
            for s in subs:
                if a not in s[2]:
                    continue
                if s[0] == 1:
                    p = s[1] + self.u16(s[1] + 10 + 2 * s[2][a])
                    hit = next((r for r in range(p + 2, p + 2 + self.u16(p) * s[3], s[3]) if self.u16(r) == b), None)
                    if hit is None:
                        continue
                    k += self.i16(hit + 2 + s[4])
                else:
                    k += self.i16(s[1] + 16 + (s[5].get(a, 0) * s[7] + s[6].get(b, 0)) * s[3] + s[4])
                break
        return k

    def adv(self, g): return self.u16(self.t['hmtx'][0] + 4 * min(g, self.nh - 1))

    def box(self, g):
        l, s = self.t['loca'][0], self.t['glyf'][0]
        a, z = ((self.u32(l + 4 * g), self.u32(l + 4 * g + 4)) if self.longloca
                else (2 * self.u16(l + 2 * g), 2 * self.u16(l + 2 * g + 2)))
        return struct.unpack_from('>4h', self.b, s + a + 2) if z > a else None

    @lru_cache(None)
    def ink(self, s):
        """(advance, ink left, ink right) in em, without tracking."""
        x, lo, hi, prev = 0, None, 0, None
        for ch in s:
            g = self.cmap[ord(ch)]
            if prev is not None:
                x += self.kern(prev, g)
            b = self.box(g)
            if b:
                lo = x + b[0] if lo is None else lo
                hi = x + b[2]
            x, prev = x + self.adv(g), g
        return x / self.em, (lo or 0) / self.em, hi / self.em


FACES = {('Archivo', w): Face(f'Archivo-{w}') for w in (400, 600, 900)} | \
        {('Archivo Narrow', w): Face(f'ArchivoNarrow-{w}') for w in (700,)}
FAT, SLIM, BOLD, THIN = ('Archivo', 900), ('Archivo Narrow', 700), ('Archivo', 600), ('Archivo', 400)
PINK, BLACK, WHITE = '#FFA6D6', '#000000', '#FFFFFF'
CREDIT = 'Results: Call the Map, civicAPI, state election offices. 2024 margins: The Downballot.'


def f(v): return f'{v:.2f}'.rstrip('0').rstrip('.')


def width(s, face, size, track=0):
    _, lo, hi = FACES[face].ink(s)
    return (hi - lo) * size + track * size * (len(s) - 1)


def fit(s, face, w, track=0):
    """Font size at which the ink of s is exactly w wide."""
    return w / width(s, face, 1, track)


def text(x, y, s, size, face=BOLD, fill=BLACK, track=-0.02, at='l', extra=''):
    """One live text line. x is the ink edge (or centre), y the baseline."""
    w = width(s, face, size, track)
    x -= {'l': 0, 'c': w / 2, 'r': w}[at] + FACES[face].ink(s)[1] * size
    return (f'<text x="{f(x)}" y="{f(y)}" font-family="{face[0]}" font-weight="{face[1]}" font-size="{f(size)}" '
            f'letter-spacing="{track * size:.3f}" fill="{fill}"{extra}>{escape(s)}</text>')


def rect(x, y, w, h, fill, extra=''):
    return f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" fill="{fill}"{extra}/>'


def group(name, parts, extra=''):
    return f'<g id="{name}"{extra}>\n' + '\n'.join(parts) + '\n</g>'


def save(name, w, h, parts):
    with open(f'{HERE}/{name}', 'w') as out:
        out.write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">\n'
                  + '\n'.join(parts) + '\n</svg>\n')


# ---------------------------------------------------------------- 01 poster
