"""Writes src/lib/data/stickers.json: the 25 state stickers, each drawn upright around its own centre.

Run by build-stickers.sh, with shapely.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'src/lib/data'
ART = ROOT / 'art'

sys.dont_write_bytecode = True  # keep the art folder clean
sys.path.insert(0, str(ART))
import lettering  # noqa: E402
import states as art  # noqa: E402

crossovers = sorted(json.loads((DATA / 'crossovers.json').read_text()), key=lambda d: d['id'])
states = {}
for d in crossovers:
    states.setdefault(d['state'], []).append(d)
made = art.stickers(states)
order = sorted(states, key=lambda st: (-len(states[st]), st))
names = {st: rows[0]['name'].rsplit(' ', 1)[0] for st, rows in states.items()}


def middle(path):
    """Mean corner of a map shape written as absolute M and relative l commands."""
    xs, ys = [], []
    for part in re.findall(r'M[^M]+', path):
        nums = [float(v) for v in re.findall(r'-?\d*\.?\d+', part)]
        x = y = 0
        for dx, dy in zip(nums[::2], nums[1::2]):
            x, y = x + dx, y + dy
            xs.append(x)
            ys.append(y)
    return sum(xs) / len(xs), sum(ys) / len(ys)


def mark(drawing, rows):
    """Tag each figure with its district so the page can dim it."""
    by_move = {f'{r["shift"]:.1f}': r['id'] for r in rows}

    def tag(m):
        words = m[2].split()
        d = words[0] if re.fullmatch(r'[A-Z]{2}-\w\w', words[0]) else by_move.get(m[2])
        return f'<text data-d="{d}"{m[1]}>{m[2]}</text>' if d else m[0]
    return re.sub(r'<text([^>]*)>([^<]*)</text>', tag, drawing)


land = json.loads((ROOT / 'data/district-outlines.json').read_text())
places = {st: [sum(v) / len(rows) for v in zip(*(middle(land[r['id']]) for r in rows))] for st, rows in states.items()}
x0, x1 = (fn(p[0] for p in places.values()) for fn in (min, max))
y0, y1 = (fn(p[1] for p in places.values()) for fn in (min, max))

# Where pack-stickers.ts put them. A new count changes the sizes, so it needs a new packing.
packed = json.loads((ART / 'places.json').read_text())
counts = {st: len(states[st]) for st in order}
fresh = packed['counts'] == counts
if not fresh:
    print('The sheet needs packing again: npm run stickers:pack')

stickers = []
for st in order:
    s = made[st]
    stickers.append({
        'state': st,
        'name': names[st],
        'fill': s['fill'],
        'ink': s['ink'],
        'tilt': s['tilt'],
        'districts': len(states[st]),
        'sheet': packed['places'].get(st, [540, 483]),
        'map': [round((places[st][0] - x0) / (x1 - x0), 4), round((places[st][1] - y0) / (y1 - y0), 4)],
        'parts': [{'ring': [round(v, 2) for p in part['ring'] for v in p], 'rim': [part['rim'] & 0xffffffff, part['rim'] >> 32]} for part in s['parts']],
        'outline': s['outline'],
        'art': mark(s['art'], states[st]),
    })
tagged = sum(s['art'].count('data-d=') for s in stickers)
assert tagged >= len(crossovers), f'only {tagged} figures tagged for {len(crossovers)} districts'
(DATA / 'stickers.json').write_text(json.dumps({'unit': lettering.UNIT, 'scale': packed['scale'], 'stickers': stickers}, separators=(',', ':')))
print(f'{len(stickers)} stickers, {len(crossovers)} districts, {sum(len(s["parts"]) for s in stickers)} collision parts')
if fresh:
    art.write_sheet(made, order, packed)
