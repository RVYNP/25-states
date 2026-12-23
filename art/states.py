"""The sticker art, in the shapes of the states. Also writes sheet.svg and states/*.svg.

`npm run stickers` runs it, through scripts/build-stickers.py. Needs shapely.
"""
import json
import math
from pathlib import Path

import numpy as np
import shapely
from shapely import affinity
from shapely.geometry import MultiPolygon, box, shape

import lettering
from lettering import BLACK, BOLD, FACES, FAT, PINK, SLIM, THIN, UNIT, WHITE, f, fit, group, rect, text, width

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
RED = '#FF1F0D'
CUT = 5  # the white edge

# Type settings: tracking in em, line spacing (`lead`) as a part of the figure size.
# Figures sit almost solid: a lead of .72 would make their lines touch.
# `bleed` is how much of the name's box may run off the state, where it is cropped.
# `drop` ties the figures to the name: their first baseline is that far below the name's. `over` starts them that far
# into the name from above. `tail` keeps room for a letter that hangs below the line. `line` draws the name in outline. `band` prints them on a black foot that many units tall. With none of these, the figures go
# wherever they fit closest to the name, in one of the column counts in `cols`.
SPECS = {
    'NC': dict(word='NC', face=FAT, track=-.09, size=19, cols=(2, 4), lead=.78, bleed=.16, fill=BLACK, ink=PINK, small=WHITE),
    'TX': dict(word='TEXAS', face=FAT, track=-.109, size=18, cols=(3,), lead=.78, bleed=.06, drop=4, line=3, fill=PINK, ink=BLACK),
    'OH': dict(word='OHIO', face=SLIM, track=-.06, size=16, cols=(2,), lead=.78, bleed=.03, over=14, fill=PINK, ink=RED, small=BLACK),
    'FL': dict(word='Florida', face=FAT, track=-.06, size=13, cols=(2, 1), lead=.78, bleed=.05, turn=-109, fill=PINK, ink=BLACK),
    'MI': dict(word='MI', face=FAT, track=-.05, size=15, cols=(2, 1), lead=.78, bleed=.05, fill=BLACK, ink=PINK, small=WHITE),
    'CO': dict(word='Colorado', face=FAT, track=-.056, size=14, cols=(3,), lead=.78, drop=9, line=2, fill=PINK, ink=BLACK, small=RED),
    'IA': dict(word='IOWA', track=-.06, size=14, fill=WHITE, ink=RED, small=BLACK, tilt=-7),
    'NJ': dict(word='NJ', face=FAT, track=-.11, size=14, cols=(1,), lead=.78, bleed=.1, fill=WHITE, ink=RED),
    'PA': dict(word='PA', face=SLIM, track=-.05, size=15, cols=(3,), lead=.78, band=33, fill=WHITE, ink=BLACK, small=WHITE),
    'AZ': dict(word='AZ', face=FAT, track=-.05, size=13.5, cols=(1, 2), lead=.78, bleed=.06, fill=BLACK, ink=PINK),
    'NV': dict(word='NV', face=FAT, track=-.08, size=13, cols=(1,), lead=.78, bleed=.02, fill=PINK, ink=RED, small=BLACK),
    'VA': dict(word='Virginia', face=FAT, track=-.079, size=13, cols=(2, 1), lead=.78, bleed=.02, tail=.2, fill=WHITE, ink=BLACK),
    'WI': dict(word='WI', face=FAT, track=-.05, size=13, cols=(1, 2), lead=.78, bleed=.03, fill=WHITE, ink=BLACK),
    'AL': dict(word='AL', face=FAT, track=-.05, bleed=.06, fill=BLACK, ink=PINK),
    'CA': dict(word='California', face=FAT, track=-.05, size=13, turn=52, bleed=.05, fill=PINK, ink=BLACK),
    'IN': dict(word='IN', face=FAT, track=-.05, bleed=.05, fill=WHITE, ink=RED),
    'KY': dict(word='KY', face=SLIM, track=-.04, bleed=.1, fill=BLACK, ink=PINK),
    'MN': dict(word='MN', face=SLIM, track=-.05, size=14, band=30, bleed=.04, fill=PINK, ink=BLACK, small=PINK),
    'MO': dict(word='Mo', face=FAT, track=-.07, bleed=.05, fill=PINK, ink=RED, small=BLACK),
    'MT': dict(word='Montana', face=SLIM, track=-.079, bleed=.03, fill=BLACK, ink=WHITE),
    'NM': dict(word='NM', face=FAT, track=-.05, size=14, fill=BLACK, ink=WHITE),
    'NY': dict(word='New York', face=FAT, track=-.05, size=13, bleed=.03, fill=BLACK, ink=WHITE, small=PINK),
    'SC': dict(word='SC', face=FAT, track=-.03, bleed=.05, line=2, fill=WHITE, ink=BLACK, tilt=-6),
    'TN': dict(word='Tenn', face=SLIM, track=-.03, bleed=.04, fill=WHITE, ink=RED),
    'WA': dict(word='Wa', face=FAT, track=-.06, bleed=.05, fill=PINK, ink=RED, small=BLACK),
}


def largest(polygon, part):
    """The polygon without pieces smaller than `part` of its area."""
    pieces = [p for p in getattr(polygon, 'geoms', [polygon]) if p.area > part * polygon.area]
    return MultiPolygon([shapely.Polygon(p.exterior) for p in pieces])


def outline(geometry, area):
    """(face, die) of a state: the printed shape and the white cut around it, whose area is exact. Centred on the die."""
    west, south, east, north = geometry.bounds
    squeeze = math.cos(math.radians((south + north) / 2))
    upright = shapely.transform(largest(geometry, .012), lambda p: p * [squeeze, -1])
    k = math.sqrt(area / upright.area)
    for _ in range(12):
        face = affinity.scale(upright, k, k, origin=(0, 0))
        face = largest(face.buffer(1.5).buffer(-1.5).simplify(.8), .012)  # close inlets thinner than a line
        die = face.buffer(CUT + 4).buffer(-4).simplify(.3)  # and join islands across narrow water
        die = shapely.Polygon(max(getattr(die, 'geoms', [die]), key=lambda p: p.area).exterior)
        k *= math.sqrt(area / die.area)
    x0, y0, x1, y1 = die.bounds
    move = lambda g: affinity.translate(g, -(x0 + x1) / 2, -(y0 + y1) / 2)
    return move(face), move(die)


def convex_parts(polygon):
    """Convex pieces that cover a polygon, for collisions, each with the bits of its edges that are on the border.

    They may stick out of the polygon by a few units.
    """
    rough = polygon.simplify(2.2)
    pieces = [t for t in shapely.constrained_delaunay_triangles(rough).geoms if t.area > 1]
    while len(pieces) > 1:
        best = None
        for i, a in enumerate(pieces):
            for j in range(i):
                b = pieces[j]
                if a.distance(b) > .01:
                    continue
                joined = shapely.union(a, b).convex_hull
                extra = joined.difference(rough).area
                if extra < .012 * rough.area and (best is None or extra < best[0]):
                    best = (extra, i, j, joined)
        if not best:
            break
        _, i, j, joined = best
        pieces = [p for k, p in enumerate(pieces) if k not in (i, j) and not joined.buffer(.1).contains(p)] + [joined]
    pieces = [p.simplify(.5) for p in pieces]
    out = []
    for i, piece in enumerate(pieces):
        ring = [(x, y) for x, y in shapely.geometry.polygon.orient(piece, 1).exterior.coords[:-1]]
        others = shapely.union_all([p for j, p in enumerate(pieces) if j != i])
        rim = 0
        for k, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])):
            # An edge is on the border when a point just outside its middle is in no other piece.
            d = math.dist(a, b)
            outside = shapely.Point((a[0] + b[0]) / 2 + 2 * (b[1] - a[1]) / d, (a[1] + b[1]) / 2 - 2 * (b[0] - a[0]) / d)
            rim |= (not others.contains(outside)) << k
        assert len(ring) <= 64 and rim, 'a collision part needs 64 corners at most and some border'
        out.append(dict(ring=ring, rim=rim))
    return out


def grid(room, n=49):
    """Points over a shape's bounding box, as two arrays."""
    x0, y0, x1, y1 = room.bounds
    xs, ys = np.meshgrid(np.linspace(x0, x1, n), np.linspace(y0, y1, n))
    return xs.ravel(), ys.ravel()


def largest_at(room, rects, bleed=0):
    """The largest size at every grid point: `rects(sizes)` lists boxes, of which the first may bleed off the shape."""
    xs, ys = grid(room)
    lo, hi = np.full(xs.shape, 1.), np.full(xs.shape, 500.)
    shapely.prepare(room)
    for _ in range(13):
        mid = (lo + hi) / 2
        ok = np.ones(xs.shape, bool)
        for n, (a, b, c, d) in enumerate(rects(mid)):
            boxes = shapely.box(a + xs, b + ys, c + xs, d + ys)
            if bleed and not n:
                ok &= shapely.area(shapely.intersection(room, boxes)) >= (1 - bleed) * shapely.area(boxes)
            else:
                ok &= shapely.contains(room, boxes)
        lo, hi = np.where(ok, mid, lo), np.where(ok, hi, mid)
    return lo, xs, ys


def best_place(room, rects, bleed=0):
    """The largest size anywhere, and where. Among near ties, the most central."""
    sizes, xs, ys = largest_at(room, rects, bleed)
    near = sizes > sizes.max() * .98
    if sizes.max() < 8:
        raise SystemExit('Nothing fits')
    i = np.argmin(np.where(near, np.hypot(xs - xs[near].mean(), ys - ys[near].mean()), np.inf))
    return sizes[i], xs[i], ys[i]


def best_pair(room, word, blocks, bleed):
    """Largest name that still leaves room for one of `blocks`, given as (columns, width, height).

    Returns the name's size and place, then the columns and the middle of the block.
    """
    sizes, xs, ys = largest_at(room, lambda k: [word(k)], bleed)
    gx, gy = grid(room, 61)
    for part in np.arange(1, .3, -.03):
        k = sizes.max() * part
        spots = np.flatnonzero(sizes >= k)
        spots = spots[np.linspace(0, len(spots) - 1, min(90, len(spots))).astype(int)]
        best = None
        for i in spots:
            a, b, c, d = word(k)
            a, b, c, d = a + xs[i], b + ys[i], c + xs[i], d + ys[i]
            free = room.difference(box(a - 5, b - 5, c + 5, d + 5))
            shapely.prepare(free)
            for cols, w, h in blocks:
                fits = shapely.contains(free, shapely.box(gx - w / 2, gy - h / 2, gx + w / 2, gy + h / 2))
                if fits.any():
                    # Close to the name, below it for choice, and lined up with its middle.
                    far = np.where(fits, np.hypot((gx - (a + c) / 2) * 1.2, gy - d - h / 2) + (gy < b) * 40, np.inf)
                    j = np.argmin(far)
                    if best is None or far[j] < best[0]:
                        best = (far[j], k, xs[i], ys[i], cols, gx[j], gy[j])
        if best:
            return best[1:]
    raise SystemExit('Nothing fits')


def path(shape_, x=0, y=0):
    rings = [p.exterior.coords[:-1] for p in getattr(shape_, 'geoms', [shape_])]
    return ''.join('M' + 'L'.join(f'{f(a + x)} {f(b + y)}' for a, b in ring) + 'Z' for ring in rings)


def art(st, rows, face, die):
    """The sticker's SVG, around its own centre."""
    s = SPECS[st]
    word, face_, track, ink, bleed = s['word'], s.get('face', FAT), s['track'], s['ink'], s.get('bleed', 0)
    small, size, turn = s.get('small', ink), s.get('size', 12.5), s.get('turn', 0)
    lead = size * s.get('lead', 1)
    cap = FACES[face_].cap * (1.05 if word[1:].islower() else 1)  # l, d and k stand a little above the capitals
    labels = [f'{r["id"]} {r["shift"]:.1f}' for r in rows]
    label_w = max(width(t, SLIM, size, -.01) for t in labels)
    step = label_w + size * .65
    wide = width(word, face_, 1, track)
    turned = affinity.rotate(face, -turn, origin=(0, 0))
    room = turned.buffer(-5)
    name, figures = [], []

    def block(cols):
        lines = -(-len(labels) // cols)
        return cols, step * cols - size * .65, lead * (lines - 1) + size * .72

    def put(x, y, t, k, a=SLIM, c=None, tr=-.01, extra='', to=figures):
        to.append(text(float(x), float(y), t, float(k), a, c or small, tr, 'c', extra))

    def fill_block(cols, x, y):
        """`x` is the middle, `y` the first baseline."""
        for i, t in enumerate(labels):
            row = labels[i // cols * cols:i // cols * cols + cols]
            put(x + (i % cols - (len(row) - 1) / 2) * step, y + i // cols * lead, t, size)

    def title(x, y, k):
        extra = f' stroke="{ink}" stroke-width="{s["line"]}" stroke-linejoin="round"' if s.get('line') else ''
        put(x, y, word, k, face_, 'none' if s.get('line') else ink, track, extra, name)

    foot = ''
    if st == 'IA':  # the name three times, thin to black, each with its district beside it
        row = lambda k: k * cap + 8
        beside = label_w + 9
        k, x, y = best_place(room, lambda k: [(-(k * wide + beside) / 2, -row(k) * 1.5 + 4, (k * wide + beside) / 2, row(k) * 1.5 - 4)])
        for i, (t, a) in enumerate(zip(labels, (THIN, BOLD, FAT))):
            base = y + row(k) * (i - .5) - 4
            put(x - beside / 2, base, word, fit(word, a, k * wide, track), a, ink, track, to=name)
            put(x + (k * wide + 9) / 2, base, t, size)
    elif st == 'NM':
        k, x, y = best_place(room, lambda k: [(-k * wide / 2, -k * cap - 18, k * wide / 2, 0 * k + 21)])
        title(x, y, k)
        put(x, y - k * cap - 6, rows[0]['id'], size, tr=-.02)
        put(x, y + 18, f'{rows[0]["shift"]:.1f}', 17, tr=-.02)
    elif 'band' in s:
        x0, _, x1, y1 = face.bounds
        line = y1 - s['band']
        # A foot that a spur of the state reaches below is measured from the wide part of its edge.
        while face.intersection(box(x0, line, x1, line + 1)).area < .4 * (x1 - x0) or face.intersection(box(x0, line, x1, y1)).area < .8 * s['band'] * step * s.get('cols', (1,))[0]:
            line -= 1
        band = face.intersection(box(x0, line, x1, y1))
        foot = f'<path d="{path(largest(band, .05))}" fill="{BLACK}"/>'
        cols, w, h = block(s.get('cols', (1,))[0])
        _, x, y = best_place(band.buffer(-2), lambda k: [(-w / 2 - k + 8, -h / 2 - k / 4, w / 2 + k - 8, h / 2 + k / 4)])
        fill_block(cols, x, y - h / 2 + size * .72)
        k, x, y = best_place(face.intersection(box(x0, -999, x1, line)).buffer(-5), lambda k: [(-k * wide / 2, -k * cap, k * wide / 2, 0 * k)], bleed)
        title(x, y, k)
    elif 'drop' in s or 'over' in s:
        cols, w, h = block(s.get('cols', (1,))[0])
        top = (lambda k: 0 * k + s['drop'] - size * .72) if 'drop' in s else (lambda k: -k * cap + s['over'] - h)
        k, x, y = best_place(room, lambda k: [(-k * wide / 2, -k * cap, k * wide / 2, 0 * k), (-w / 2, top(k), w / 2, top(k) + h)], bleed)
        title(x, y, k)
        fill_block(cols, x, y + top(k) + size * .72)
    else:
        if st == 'FL':  # the name runs down the peninsula, the figures sit upright in the panhandle
            k, x, y = best_place(room, lambda k: [(-k * wide / 2, -k * cap, k * wide / 2, 0 * k)], bleed)
            taken = affinity.rotate(box(x - k * wide / 2, y - k * cap, x + k * wide / 2, y), turn, origin=(0, 0))
            cols, w, h = block(2)
            _, bx, by = best_place(face.difference(taken.buffer(5)), lambda k: [(-w / 2 - k + 8, -h / 2 - k + 8, w / 2 + k - 8, h / 2 + k - 8)])
        else:
            k, x, y, cols, bx, by = best_pair(room, lambda k: (-k * wide / 2, -k * cap, k * wide / 2, k * s.get('tail', 0)), [block(c) for c in s.get('cols', (1,))], bleed)
            _, w, h = block(cols)
        title(x, y, k)
        fill_block(cols, bx, by - h / 2 + size * .72)

    names, small_type = ''.join(name), '\n'.join(figures)
    if turn:
        names = f'<g transform="rotate({turn})">{names}</g>'
        if st != 'FL':
            small_type = f'<g transform="rotate({turn})">{small_type}</g>'
    if bleed:
        names = f'<clipPath id="cut-{st}"><path d="{path(face)}"/></clipPath>\n<g clip-path="url(#cut-{st})" data-bleed="1">{names}</g>'
    return '\n'.join(filter(None, [
        f'<path d="{path(die)}" fill="{WHITE}" data-id="{st}" data-set="stickers"/>',
        f'<path d="{path(face)}" fill="{s["fill"]}"/>', foot, names, small_type]))


def stickers(states):
    """Everything the sheet and the site need, for `states` as {state: rows}."""
    shapes = {x['properties']['state']: shape(x['geometry']) for x in json.loads((ROOT / 'data/states.geojson').read_text())['features']}
    if states.keys() != SPECS.keys():
        raise SystemExit(f'These states need a sticker added or removed in states.py: {sorted(states.keys() ^ SPECS.keys())}')
    out = {}
    for st, rows in states.items():
        face, die = outline(shapes[st], UNIT * len(rows))
        out[st] = dict(fill=SPECS[st]['fill'], ink=SPECS[st]['ink'], tilt=SPECS[st].get('tilt', 0), die=die,
                       parts=convex_parts(die), outline=path(die), art=art(st, rows, face, die))
    return out


def write_sheet(made, order, packed):
    """The brand files: 04-states.svg, laid out as on the site, and one SVG for each state."""
    (HERE / 'states').mkdir(exist_ok=True)
    size = lambda s: s['die'].bounds
    for st, s in made.items():
        x0, y0, x1, y1 = size(s)
        (HERE / f'states/{st}.svg').write_text(
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{f(x0)} {f(y0)} {f(x1 - x0)} {f(y1 - y0)}" '
            f'width="{f(x1 - x0)}" height="{f(y1 - y0)}">\n{s["art"]}\n</svg>\n')
    W, k = 1080, packed['scale']
    one = UNIT * k * k / 44
    parts = [group('Header', [
        text(18, 60, f'{len(made)} states', 58, FAT, track=-.138),
        text(300, 37, 'One sticker for each state that had a district', 17, BOLD),
        text(300, 54, 'back Trump in 2024 and elect a Democrat in 2026.', 17, BOLD),
        rect(W - 18 - one, 18, one, 44, BLACK), text(W - 18 - one / 2, 46, 'This area is one district', 17, SLIM, PINK, -.01, 'c')])]
    for st in order:
        x, y = packed['places'][st]
        parts.append(group(f'Sticker {st}', [made[st]['art']], f' transform="translate({f(x)} {f(y + 82)}) rotate({made[st]["tilt"]}) scale({k:.4f})"'))
    parts.append(group('Credit', [
        text(18, 1066, 'Figures: move toward Democrats in points, 2024 to 2026', 13, SLIM),
        text(W - 18, 1066, lettering.CREDIT, 13, SLIM, at='r')]))
    lettering.save('sheet.svg', W, W, [rect(0, 0, W, W, RED, ' id="Ground"'), *parts])
