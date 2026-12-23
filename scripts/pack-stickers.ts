// Finds tight arrangements of the stickers: the 1080 x 966 sheet, for art/places.json, and sheets of the
// same area in other shapes, for phones, in src/lib/data/phone-sheets.json. `node scripts/pack-stickers.ts 400 phone`
// makes only the phones', which takes about ten minutes. It uses the site's own Blood module, so what is packed here is
// what the page shows. Needed only when a sticker changes size or shape.
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const { stickers, unit } = JSON.parse(readFileSync(root + 'src/lib/data/stickers.json', 'utf8'));
const { instance } = await WebAssembly.instantiate(readFileSync(root + 'src/lib/data/stickers.wasm'), {});
const e = instance.exports as any;
e.__wasm_call_ctors();

const SHEET = [1080, 966];
/** Width over height of the table on a phone: upright without and with browser bars, a small tablet, and on its side */
const PHONES = [0.56, 0.66, 0.77, 0.9, 1.4, 1.65];
/** Phones' sheets are packed as tight as they go, then their stickers shrink by this in place, for room to throw. */
const EASE = 0.93;
const GAP = 7;
const TRIES = Number(process.argv[2] ?? 400);
const STRIDE = 17;
const n = stickers.length;
const parts = stickers.flatMap((s: any) => s.parts);
const m = parts.reduce((sum: number, p: any) => sum + p.ring.length / 2, 0);
const at = [n * STRIDE * 8, m * 16, parts.length * 16, n * 16, m * 16].map((bytes) => e.blood_alloc(bytes, 16) >>> 0);
const [bodies, pts, runs, goals, world] = at;
const body = new Float64Array(e.memory.buffer, bodies, n * STRIDE).fill(0);
const range = new Uint32Array(e.memory.buffer, bodies, n * STRIDE * 2);
const corner = new Float64Array(e.memory.buffer, pts, m * 2);
const run = new Uint32Array(e.memory.buffer, runs, parts.length * 4);
const goal = new Float64Array(e.memory.buffer, goals, n * 2);

let first = 0;
let part = 0;
stickers.forEach((s: any, i: number) => {
	const from = [first, part];
	for (const { ring, rim } of s.parts) {
		corner.set(ring, first * 2);
		run.set([first, ring.length / 2, ...rim], part++ * 4);
		first += ring.length / 2;
	}
	range.set([from[0], first - from[0], from[1], part - from[1]], (i * STRIDE + 15) * 2);
	body[i * STRIDE + 9] = (s.tilt * Math.PI) / 180;
	body[i * STRIDE + 11] = 1;
});
e.stk_prepare(bodies, n, pts, m, runs, parts.length);

const area = unit * stickers.reduce((sum: number, s: any) => sum + s.districts, 0);
/** With their white edges, as the module counts it */
const cut = stickers.reduce((sum: number, _: unknown, i: number) => sum + body[i * STRIDE + 12], 0);
const round = (v: number, places: number) => Math.round(v * 10 ** places) / 10 ** places;

/** A `tight` search takes longer. The wide sheet was made without it, and keeps its look. */
function pack(W: number, H: number, tight: boolean) {
	// A fixed seed, so the same stickers always give the same sheet.
	let seed = 7;
	const random = () => {
		seed = (seed * 1103515245 + 12345) % 2147483648;
		return seed / 2147483648;
	};
	const spread = () => stickers.map(() => [W * (0.08 + 0.84 * random()), H * (0.08 + 0.84 * random())]);
	const density = (tight ? cut : area) / (W * H);
	const tries = tight ? TRIES * 4 : TRIES;
	let best = { scale: 0, at: [] as number[][] };
	for (let k = 0; k < tries; k++) {
		// First look widely, then grow the best so far a little at a time, nudging or swapping stickers to make room.
		const wide = k < tries / 10;
		const nudge = 60 * random() ** 2;
		const from = wide ? spread() : best.at.map(([x, y]) => [x + (random() - 0.5) * nudge, y + (random() - 0.5) * nudge]);
		if (!wide && random() < 0.4) {
			const [i, j] = [Math.floor(random() * n), Math.floor(random() * n)];
			[from[i], from[j]] = [from[j], from[i]];
		}
		// Put one sticker somewhere else altogether.
		if (tight && !wide && random() < 0.6) from[Math.floor(random() * n)] = [W * (0.08 + 0.84 * random()), H * (0.08 + 0.84 * random())];
		goal.set(from.flat());
		const fill = wide ? 0.4 + 0.12 * random() : (best.scale * (tight ? 1.002 : 1.006)) ** 2 * density;
		const scale = e.stk_near(bodies, n, pts, m, runs, parts.length, goals, n, world, m, W, H, GAP, fill);
		if (scale <= best.scale) continue;
		best = { scale, at: stickers.map((_: unknown, i: number) => [body[i * STRIDE + 7], body[i * STRIDE + 8]]) };
		console.log(`${Math.round(W)} x ${Math.round(H)}, try ${k}: scale ${scale.toFixed(3)}`);
	}
	return { scale: round(best.scale, 4), at: best.at };
}

if (process.argv[3] !== 'phone') {
	const { scale, at } = pack(SHEET[0], SHEET[1], false);
	const counts = Object.fromEntries(stickers.map((s: any) => [s.state, s.districts]));
	const places = Object.fromEntries(stickers.map((s: any, i: number) => [s.state, at[i].map((v) => round(v, 2))]));
	writeFileSync(root + 'art/places.json', JSON.stringify({ scale, counts, places }, null, '\t') + '\n');
}

const sheets = PHONES.map((shape) => {
	const w = Math.round(Math.sqrt(SHEET[0] * SHEET[1] * shape));
	const h = Math.round(w / shape);
	const { scale, at } = pack(w, h, true);
	return { w, h, scale: round(scale * EASE, 4), places: Object.fromEntries(stickers.map((s: any, i: number) => [s.state, at[i].map((v) => round(v, 1))])) };
});
writeFileSync(root + 'src/lib/data/phone-sheets.json', JSON.stringify(sheets) + '\n');
