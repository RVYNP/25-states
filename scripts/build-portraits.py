# /// script
# requires-python = ">=3.12"
# dependencies = [
#   "numpy==2.5.5",
#   "pillow==13.0.0",
#   "scipy==1.18.1",
#   "opencv-python-headless==5.1.0.95",
#   "pyobjc-framework-Vision==13.1",
#   "pyobjc-framework-Quartz==13.1",
#   "pyoxipng==9.1.1",
# ]
# ///
"""Writes src/lib/data/portraits.json: a dithered portrait for each crossover winner, or the outline of their district.

Run with: npm run portraits. It needs a Mac, because Apple's Vision framework finds the face and cuts out the person.
Reads data/portraits/sources.csv. Only rows with status `ready` are used; their photos and credits are copied to
data/portraits/. Look at data/portraits/check.png after every run.
"""
import base64
import csv
import io
import json
import re
import shutil
import sys
import tempfile
from pathlib import Path

import cv2
import numpy as np
import oxipng
from PIL import Image, ImageOps
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'src/lib/data'
SOURCES = ROOT / 'data/portraits/sources.csv'
KEPT = ROOT / 'data/portraits'

TILE, LARGE = 64, 84  # dots across, shown at 1 px and 2 px a dot
STATE_BOX = 336, 300  # most CSS pixels a state shape may take, at 2 px a dot
REACH, EYES = .35, .45  # of a square: eye line to chin, and eye line from the top
SHARPEN = 1.0  # keeps thin glasses and eyes in small pictures

# Photos that are free to use but do not work at this size. These winners get their district's outline until there is
# a better photo: replace it, then take the line out.
HELD = {
    'AZ-06': 'the photo is cropped tight on one side and tilted',
    'IN-05': 'the face is small and turned away',
    'NC-11': 'a cap shades the eyes and someone stands in front',
    'PA-08': 'the face is turned away, behind a microphone',
    'TX-35': 'a hat shades the eyes, which look down',
    'WI-03': 'hard sunlight leaves half the face in shadow',
}

# Portraits inside a state's own shape, placed by eye: (eye line to chin, middle of the face, eye line).
# The first two are parts of the state's width, the last of its height.
STATES = {
    'NM': (.36, .50, .44),
    'AL': (.42, .49, .44),
    'NY': (.225, .635, .415),
    'WA': (.27, .655, .47),
    'KY': (.172, .639, .535),
    'MN': (.34, .36, .45),
    'MO': (.31, .50, .48),
    'MT': (.21, .363, .458),
}

# What every finished face must pass, measured between the eye line and the jaw.
LIGHT = .35, .75  # share of light dots
BLOCK = .30  # tallest square of one colour, as a part of the face
DEPTH = .10  # difference between the light and dark parts of the face
MATCH = .90  # how closely the dots follow the shading from brow to chin
INSIDE = .995  # part of the face, brow to chin, that must lie inside a state's shape
SMALLEST = 60  # pixels from eye line to chin in the photo

# The photo is first laid out on this canvas: middle of the eyes, and eye line to chin.
CANVAS, MIDDLE, CHIN = (1440, 1640), (720, 620), 336


def stop(who, why):
    sys.exit(f'Stopped. {who}: {why} Nothing was written.')


def find_face(photo, who):
    """The middle of each eye, the jaw line, and a mask of the person, from Apple's Vision framework."""
    import Quartz
    import Vision
    from Foundation import NSDictionary, NSURL
    w, h = photo.size
    with tempfile.NamedTemporaryFile(suffix='.png') as f:
        photo.save(f.name)
        handler = Vision.VNImageRequestHandler.alloc().initWithURL_options_(NSURL.fileURLWithPath_(f.name), NSDictionary.dictionary())
        marks = Vision.VNDetectFaceLandmarksRequest.alloc().init()
        person = Vision.VNGeneratePersonSegmentationRequest.alloc().initWithCompletionHandler_(None)
        person.setQualityLevel_(Vision.VNGeneratePersonSegmentationRequestQualityLevelAccurate)
        person.setOutputPixelFormat_(Quartz.kCVPixelFormatType_OneComponent8)
        people = Vision.VNGeneratePersonInstanceMaskRequest.alloc().init()
        done, error = handler.performRequests_error_([marks, person, people], None)
    if not done:
        stop(who, f'the photo could not be read ({error}).')
    faces = [f for f in marks.results() or [] if f.landmarks() and f.landmarks().faceContour()]
    if not faces:
        stop(who, 'no face was found in the photo.')
    face = max(faces, key=lambda f: f.boundingBox().size.width)
    box = face.boundingBox()

    def points(region):
        p = region.normalizedPoints()
        return np.array([[(box.origin.x + p[i].x * box.size.width) * w, (1 - box.origin.y - p[i].y * box.size.height) * h] for i in range(region.pointCount())])
    left, right = sorted((points(e).mean(0) for e in (face.landmarks().leftEye(), face.landmarks().rightEye())), key=lambda p: p[0])

    mask = pixels_of(person.results()[0].pixelBuffer())
    jaw = points(face.landmarks().faceContour())
    # Leave out anyone else in the photo: keep what is nearest to the person this face belongs to.
    found = people.results()
    if found and found[0].allInstances().count() > 1:
        each = pixels_of(found[0].instanceMask())
        x, y = (left + right + jaw.mean(0)) / 3 / (w, h) * each.shape[::-1]
        mine = each[int(y), int(x)]
        if mine:
            to_mine, to_others = (cv2.distanceTransform((~q).astype(np.uint8), cv2.DIST_L2, 5) for q in (each == mine, (each > 0) & (each != mine)))
            near = cv2.resize((to_mine <= to_others).astype(np.float32), mask.shape[::-1], interpolation=cv2.INTER_LINEAR)
            mask = (mask * near).astype(np.uint8)
    return left, right, jaw, cv2.resize(mask, (w, h), interpolation=cv2.INTER_CUBIC)


def pixels_of(buf):
    import Quartz
    Quartz.CVPixelBufferLockBaseAddress(buf, 1)
    rows, cols, stride = Quartz.CVPixelBufferGetHeight(buf), Quartz.CVPixelBufferGetWidth(buf), Quartz.CVPixelBufferGetBytesPerRow(buf)
    out = np.frombuffer(Quartz.CVPixelBufferGetBaseAddress(buf).as_buffer(stride * rows), np.uint8).reshape(rows, stride)[:, :cols].copy()
    Quartz.CVPixelBufferUnlockBaseAddress(buf, 1)
    return out


def even_out(light, face):
    """Lightness from 0 to 1, evened out by what lies between the eye line and the jaw.

    The middle of the skin moves only part of the way to a common value, so skin tones stay in order, and
    highlights sit a fixed step above it, so dark skin is not bleached. It never goes below .42, or eyes and mouths
    in the darkest photos sink into shadow.
    """
    middle = max(.42, .56 + .6 * (np.median(light[face]) - .60))

    def blur(a):
        return cv2.blur(a, (81, 81), borderType=cv2.BORDER_REFLECT)
    mean = blur(light)
    spread = blur(light * light) - mean * mean
    slope = spread / (spread + .01)
    base = blur(slope) * light + blur(mean - slope * mean)
    detailed = np.clip(base + 1.5 * (light - base), 0, 1)
    dark, mid, bright = np.percentile(detailed[face], [4, 50, 97])
    return np.interp(detailed, [0, dark, mid, bright, 1], [0, .12, middle, min(.92, middle + .46), 1]).astype(np.float32)


def prepare(path, who):
    """The photo on the canvas, eyes level: shading, person and lower face. `stretched` is the person with clothes run on past the photo's edges."""
    photo = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
    left, right, jaw, person = find_face(photo, who)
    eyes = (left + right) / 2
    along = (right - left) / np.linalg.norm(right - left)
    down = np.array([-along[1], along[0]])
    chin = ((jaw - eyes) @ down).max()
    if chin < SMALLEST:
        stop(who, f'the face is too small in the photo ({chin:.0f} pixels from eyes to chin, at least {SMALLEST} needed).')
    # Halfway between the eyes and the jaw, so a turned head is not pushed to one side.
    middle = eyes + along * ((jaw.mean(0) - eyes) @ along) / 2
    scale = float(CHIN / chin)
    pixels = np.asarray(photo)
    if scale < 1:  # soften a large photo first, or shrinking it leaves grain
        pixels = cv2.GaussianBlur(pixels, (0, 0), .4 / scale)
    move = cv2.getRotationMatrix2D(tuple(map(float, middle)), float(np.degrees(np.arctan2(along[1], along[0]))), scale)
    move[:, 2] += np.array(MIDDLE) - middle

    def lay(a, edge):
        return cv2.warpAffine(a, move, CANVAS, flags=cv2.INTER_CUBIC, borderMode=edge)
    face = np.zeros(photo.size[::-1], np.uint8)
    cv2.fillConvexPoly(face, cv2.convexHull(jaw.astype(np.int32)), 255)
    face = lay(face, cv2.BORDER_CONSTANT) > 127
    light = cv2.cvtColor(lay(pixels, cv2.BORDER_REPLICATE).astype(np.float32) / 255, cv2.COLOR_RGB2LAB)[..., 0] / 100
    # Clothes may run on past the sides and foot of a narrow photo, but hair must not.
    inside = lay(person, cv2.BORDER_CONSTANT) / np.float32(255)
    stretched = lay(person, cv2.BORDER_REPLICATE) / np.float32(255)
    below = MIDDLE[1] + CHIN
    stretched[:below] = inside[:below]
    return {
        'shade': even_out(light, face),
        'person': inside,
        'stretched': stretched,
        'face': face.astype(np.float32),
    }


def bayer():
    m = np.array([[0]])
    while len(m) < 8:
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]])
    return (m + .5) / 64


def oval(cols, rows, reach, x, y, fine=1):
    """The face from brow to chin, a little wider than it is, with the middle of the eyes at x, y"""
    out = np.zeros((rows * fine, cols * fine), np.uint8)
    cv2.ellipse(out, (round(x * fine), round((y + .36 * reach) * fine)), (round(.58 * reach * fine), round(.66 * reach * fine)), 0, 0, 360, 1, -1)
    return out > 0


def dither(p, cols, rows, reach, x, y, person):
    """Light dots of a cols x rows picture, with the middle of the eyes at x, y. All sizes are in dots.

    The 8 x 8 pattern can start at 64 places. The start whose dots best follow the shading of the face is used,
    which matters most for eyes and mouths in small pictures.
    """
    fine = 4  # samples a dot each way
    s = reach * fine / CHIN
    move = np.array([[s, 0, x * fine - MIDDLE[0] * s], [0, s, y * fine - MIDDLE[1] * s]])

    def shrink(a, empty):
        soft = gaussian_filter(a, .4 / s) if s < 1 else a
        return cv2.resize(cv2.warpAffine(soft, move, (cols * fine, rows * fine), flags=cv2.INTER_LINEAR, borderValue=empty), (cols, rows), interpolation=cv2.INTER_AREA)
    shade = shrink(p['shade'], 1.)
    inside = shrink(p[person], 0.) > .5
    shade = np.clip(shade + SHARPEN * (shade - gaussian_filter(shade, 1)), 0, 1)
    # A one-dot line just inside the outline, or white hair and pale jackets disappear into the paper.
    core = cv2.erode(np.pad(inside, 1, mode='edge').astype(np.uint8), np.ones((3, 3), np.uint8))[1:-1, 1:-1] > 0
    shade = np.where(inside, np.where(core, shade, 0), 1)

    features = oval(cols, rows, reach, x, y)
    wanted = gaussian_filter(shade.astype(float), 1)[features]
    pattern = np.tile(bayer(), (rows // 8 + 2, cols // 8 + 2))
    tries = (shade > pattern[j:j + rows, i:i + cols] for j in range(8) for i in range(8))
    match, light = max(((np.corrcoef(gaussian_filter(t.astype(float), 1)[features], wanted)[0, 1], t) for t in tries), key=lambda t: t[0])
    return light, match, shrink(p['face'], 0.) > .5


def check(light, match, face, who, size):
    """Nobody's face may turn into a dark or a bare patch, or lose its features."""
    face = cv2.erode(face.astype(np.uint8), np.ones((3, 3), np.uint8)) > 0
    tall = np.ptp(np.flatnonzero(face.any(1))) + 1
    share = light[face].mean()
    block = max(cv2.distanceTransform((q & face).astype(np.uint8), cv2.DIST_C, 3).max() * 2 - 1 for q in (light, ~light)) / tall
    if not LIGHT[0] <= share <= LIGHT[1]:
        stop(who, f'the face is too {"dark" if share < LIGHT[0] else "light"} at {size} dots ({share:.0%} light, {LIGHT[0]:.0%} to {LIGHT[1]:.0%} allowed).')
    if block > BLOCK:
        stop(who, f'a patch of one colour covers {block:.0%} of the face at {size} dots ({BLOCK:.0%} allowed).')
    depth = gaussian_filter(light.astype(float), 1)[face].std()
    if depth < DEPTH:
        stop(who, f'the face is too flat at {size} dots ({depth:.2f}, at least {DEPTH} needed).')
    if match < MATCH:
        stop(who, f'the dots lose the shape of the face at {size} dots ({match:.2f}, at least {MATCH} needed).')
    return share, block, depth, match


def png(light):
    """A one-bit picture as a data address: dark dots solid, light dots clear."""
    im = Image.fromarray((~light).astype(np.uint8))
    im.putpalette([255, 255, 255, 0, 0, 0])
    out = io.BytesIO()
    im.save(out, 'PNG', bits=1, transparency=b'\x00\xff')
    return 'data:image/png;base64,' + base64.b64encode(oxipng.optimize_from_memory(out.getvalue(), level=6)).decode()


def rings(path):
    """Corners of each ring in a path of M, l, L, h, v and z commands."""
    out, x, y = [], 0, 0
    for command, rest in re.findall(r'([MmLlHhVvZz])([^MmLlHhVvZz]*)', path):
        nums = [float(v) for v in re.findall(r'-?\d*\.?\d+', rest)]
        if command in 'Zz':
            x, y = out[-1][0]
            continue
        if command in 'HhVv':
            pairs = [((v, 0) if command in 'Hh' else (0, v)) if command.islower() else ((v, y) if command == 'H' else (x, v)) for v in nums]
        else:
            pairs = list(zip(nums[::2], nums[1::2]))
        for k, (a, b) in enumerate(pairs):
            x, y = (x + a, y + b) if command.islower() else (a, b)
            if command in 'Mm' and k == 0:
                out.append([])
            out[-1].append((x, y))
    return [np.array(r) for r in out if len(r) > 2]


def write_path(shape):
    return ''.join('M' + 'L'.join(f'{x:g} {y:g}' for x, y in r.round(1).tolist()) + 'Z' for r in shape)


def outline(path):
    """A district in a 100 x 100 box, with a margin of 8."""
    shape = rings(path)
    corners = np.vstack(shape)
    low, size = corners.min(0), np.ptp(corners, axis=0)
    k = 84 / size.max()
    small = []
    for r in shape:
        r = ((r - low - size / 2) * k + 50).round(1)
        r = r[np.any(r != np.roll(r, 1, 0), axis=1)]
        if len(r) > 2:
            small.append(r)
    return {'kind': 'district', 'path': write_path(small), 'w': 100, 'h': 100}


def in_state(p, sticker, who):
    """The portrait inside the state's sticker shape. Its square picture has clear dots wherever the shape ends."""
    reach, x, y = STATES[sticker['state']]
    edge = rings(sticker['outline'])
    land = rings(re.findall(r'<path d="([^"]+)" fill', sticker['art'])[1])
    corners = np.vstack(edge)
    low, size = corners.min(0), np.ptp(corners, axis=0)
    k = min(STATE_BOX[0] / size[0], STATE_BOX[1] / size[1])
    w, h = (int(v) for v in np.ceil((size * k).round(3)))
    edge, land = ([(r - low) * k for r in shape] for shape in (edge, land))
    corners = np.vstack(land)
    (left, top), (lw, lh) = corners.min(0), np.ptp(corners, axis=0)

    cols, rows = w // 2, h // 2  # whole dots that fit the box
    r, ex, ey = reach * lw / 2, (left + x * lw) / 2, (top + y * lh) / 2
    light, match, face = dither(p, cols, rows, r, ex, ey, 'person')
    fine = 8
    cover = np.zeros((rows * fine, cols * fine), np.uint8)
    cv2.fillPoly(cover, [np.round(q / 2 * fine).astype(np.int32) for q in land], 1)
    held = cover[oval(cols, rows, r, ex, ey, fine)].mean()
    if held < INSIDE:
        stop(who, f'only {held:.0%} of the face lies inside the shape of {sticker["name"]}. Move it in STATES.')
    whole = cv2.resize(cover * 1., (cols, rows), interpolation=cv2.INTER_AREA) > .5
    light |= ~whole
    check(light, match, face, who, cols)

    ys, xs = np.nonzero(~light)
    dots = int(max(np.ptp(xs), np.ptp(ys))) + 1
    x0 = min(int(xs.min()), max(0, cols - dots))
    square = np.ones((dots, dots), bool)
    part = light[ys.min():ys.max() + 1, x0:x0 + dots]
    square[:part.shape[0], :part.shape[1]] = part
    return {'path': write_path(edge), 'w': w, 'h': h, 'dots': dots, 'x': x0 * 2, 'y': int(ys.min()) * 2, 'src': png(square)}


def ready(winners):
    """The rows whose photo may be used, by district."""
    found = {}
    with SOURCES.open(newline='', encoding='utf-8-sig') as f:
        for row in csv.DictReader(f):
            if row['status'].strip() != 'ready':
                continue
            d = row['district'].strip()
            who = f'{winners.get(d, row["winner"])} ({d})'
            if d not in winners:
                stop(who, 'this district is not one of the crossovers.')
            for column, what in (('credit_line', 'credit'), ('licence', 'licence'), ('page_url', 'source page'), ('file', 'file')):
                if not row[column].strip():
                    stop(who, f'the photo has no {what} in {SOURCES.name}.')
            if d in HELD:
                print(f'{who:36} held back: {HELD[d]}')
                continue
            if d in found:
                stop(who, 'there are two ready photos.')
            photo = ROOT / row['file'].strip()
            if not photo.is_file():
                stop(who, f'there is no photo at {row["file"]}.')
            credit, licence = row['credit_line'].strip(), row['licence'].strip()
            short = licence.split(' (')[0]
            if short.startswith('CC BY'):
                # These ask for the licence and the change to be named, and share-alike covers our version too.
                if short not in credit:
                    stop(who, f'the credit does not name the licence, {short}.')
                credit = credit.removesuffix(', changed') + ', dithered'
                if short.startswith('CC BY-SA'):
                    credit += f'. The dithered version is also {short}'
            found[d] = {'name': winners[d], 'credit': credit, 'licence': licence, 'page': row['page_url'].strip(), 'photo': photo}
    return found


def keep(photos):
    """Copy the photos in use and their credits, and drop copies no longer used."""
    KEPT.mkdir(exist_ok=True)
    names = {d: f'{d}{r["photo"].suffix.lower()}' for d, r in photos.items()}
    for old in KEPT.iterdir():
        if re.fullmatch(r'[A-Z]{2}-\w\w\.\w+', old.name) and old.name not in names.values():
            old.unlink()
    for d, r in photos.items():
        shutil.copyfile(r['photo'], KEPT / names[d])
    with (KEPT / 'credits.csv').open('w', newline='') as f:
        out = csv.writer(f, lineterminator='\n')
        out.writerow(['district', 'name', 'file', 'credit', 'licence', 'page'])
        out.writerows([d, r['name'], names[d], r['credit'], r['licence'], r['page']] for d, r in photos.items())


def sheet(pairs):
    """Each photo beside its finished pictures, at real size."""
    from PIL import ImageDraw
    cell, high, across = 168 * 2 + 64 + 40, 168 + 34, 3
    im = Image.new('RGB', (across * cell, -(-len(pairs) // across) * high), '#c8c8c8')
    draw = ImageDraw.Draw(im)
    for n, (who, path, large, tile) in enumerate(pairs):
        x, y = n % across * cell + 8, n // across * high + 8
        photo = ImageOps.exif_transpose(Image.open(path)).convert('RGB')
        photo.thumbnail((168, 168))
        im.paste(photo, (x, y))
        for at, light, dot in ((176, large, 2), (352, tile, 1)):
            im.paste(Image.fromarray(np.kron(light, np.ones((dot, dot), bool)).astype(np.uint8) * 255), (x + at, y))
        draw.text((x, y + 172), who, fill='black')
    im.save(KEPT / 'check.png')


def main():
    winners = {d['id']: d for d in json.loads((DATA / 'crossovers.json').read_text())}
    land = json.loads((ROOT / 'data/district-outlines.json').read_text())
    stickers = {s['state']: s for s in json.loads((DATA / 'stickers.json').read_text())['stickers']}
    alone = {st for st, s in stickers.items() if s['districts'] == 1}
    photos = ready({d: r['winnerName'] for d, r in winners.items()})

    portraits, pairs = {}, []
    for d in sorted(winners):
        if d not in photos:
            portraits[d] = outline(land[d])
            continue
        r, st = photos[d], d[:2]
        who = f'{r["name"]} ({d})'
        p = prepare(r['photo'], who)
        made, results = {}, []
        for dots in (TILE, LARGE):
            light, match, face = dither(p, dots, dots, REACH * dots, dots / 2, EYES * dots, 'stretched')
            results.append(check(light, match, face, who, dots))
            made[dots] = light
        entry = {'kind': 'photo', **{k: r[k] for k in ('credit', 'page', 'licence')}, 'tile': {'dots': TILE, 'src': png(made[TILE])}}
        if st in alone:
            entry['large'] = {'dots': LARGE, 'src': png(made[LARGE])}
            if st in STATES:
                entry['state'] = in_state(p, stickers[st], who)
        portraits[d] = entry
        pairs.append((who, r['photo'], made[LARGE], made[TILE]))
        print(f'{who:36}', '  '.join(f'{n} dots: light {a:.0%}, patch {b:.0%}, depth {c:.2f}, match {m:.2f}' for n, (a, b, c, m) in zip((TILE, LARGE), results)))

    # Everything passed, so write it all.
    keep(photos)
    if pairs:
        sheet(pairs)
    out = DATA / 'portraits.json'
    fresh = out.with_suffix('.tmp')
    fresh.write_text(json.dumps(portraits, ensure_ascii=False, separators=(',', ':')) + '\n')
    fresh.replace(out)
    print(f'{len(photos)} photos and {len(portraits) - len(photos)} district outlines, {out.stat().st_size / 1000:.0f} KB')


main()
