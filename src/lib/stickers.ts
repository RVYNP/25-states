import type { District } from './types.ts';
import { crossovers } from '#lib/crossovers.ts';
import raw from './data/stickers.json';
import phoneSheets from './data/phone-sheets.json';
import wasmUrl from './data/stickers.wasm?url';

export interface Sticker {
	state: string;
	name: string;
	fill: string;
	ink: string;
	/** Printed angle in degrees */
	tilt: number;
	/** Centre on the 1080 x 966 sheet */
	sheet: number[];
	/** Rough position on a US map, 0 to 1 each way */
	map: number[];
	/** Convex parts of the collision outline: x, y pairs around the centre, and which edges are on the border, as 64 bits */
	parts: { ring: number[]; rim: number[] }[];
	outline: string;
	art: string;
	districts: District[];
}

export type Arrangement = 'sheet' | 'map' | 'move';

/** What becomes of the districts that do not match */
export type Effect = 'highlight' | 'separate' | 'only';

/** Square units per district at scale 1 */
export const UNIT = raw.unit;
/** `scale` is the size of the stickers on the packed sheet. */
export const SHEET = { w: 1080, h: 966, scale: raw.scale };

export const stickers: Sticker[] = raw.stickers.map((s) => ({
	...s,
	districts: crossovers.filter((d) => d.state === s.state).sort((a, b) => b.shift - a.shift)
}));

/** Every packed sheet. The first is the one for a wide window; the rest are the same area in the shapes of a phone. */
const SHEETS = [
	{ ...SHEET, at: stickers.map((s) => s.sheet) },
	...phoneSheets.map((sheet) => ({ ...sheet, at: stickers.map((s) => sheet.places[s.state as keyof typeof sheet.places]) }))
];

/**
 * Where the page is one screen with a bar at its foot, and panels that open over the table: narrow windows, and phones
 * on their side. The styles of the page and its parts use the same rule.
 */
export const isCompact = () => matchMedia('(max-width: 899px), (max-height: 500px) and (pointer: coarse)').matches;

/** The exports of blood/stickers/wasm.blood. A slice is a pointer and a length. */
interface Engine {
	memory: WebAssembly.Memory;
	__wasm_call_ctors(): void;
	blood_alloc(size: number, align: number): number;
	stk_prepare(bodies: number, n: number, pts: number, m: number, parts: number, p: number): void;
	stk_rows(bodies: number, n: number, pts: number, m: number, order: number, k: number, w: number, h: number, gap: number, most: number): number;
	stk_near(
		bodies: number, n: number, pts: number, m: number, parts: number, p: number, goals: number, g: number, world: number, l: number,
		w: number, h: number, gap: number, fill: number
	): number;
	stk_home(bodies: number, n: number, dt: number): number;
	stk_loose(
		bodies: number, n: number, pts: number, m: number, parts: number, p: number, world: number, l: number,
		w: number, h: number, dt: number,
		held: number, atX: number, atY: number, toX: number, toY: number
	): number;
}

/** Field order of `Body` in blood/stickers/stickers.blood: 15 f64, then four u32. */
const F = { x: 0, y: 1, angle: 2, scale: 3, vx: 4, vy: 5, spin: 6, homeX: 7, homeY: 8, homeAngle: 9, size: 10, share: 11 };
const STRIDE = 17;
const NONE = 0xffffffff;
const STEP = 1 / 120;
const GAP = 10;
/** Room for the heading above each half of a separated table */
const HEADING = 64;

const byMove = stickers.map((_, i) => i).sort((a, b) => stickers[b].districts[0].shift - stickers[a].districts[0].shift);

export type Table = Awaited<ReturnType<typeof openTable>>;

/**
 * Load the Blood module and lay the stickers in its memory. Every sticker is there twice: `i` holds the districts
 * that match, and `i + stickers.length` the ones that do not, which has no size until the two are separated.
 */
export async function openTable() {
	const { instance } = await WebAssembly.instantiateStreaming(fetch(wasmUrl), {});
	const e = instance.exports as unknown as Engine;
	e.__wasm_call_ctors();

	const half = stickers.length;
	const n = half * 2;
	const twice = [...stickers, ...stickers];
	const corners = stickers.reduce((sum, s) => sum + s.parts.reduce((k, p) => k + p.ring.length / 2, 0), 0);
	const pieces = stickers.reduce((sum, s) => sum + s.parts.length, 0);
	const m = corners * 2;
	const alloc = (bytes: number) => {
		const at = e.blood_alloc(bytes, 16) >>> 0;
		if (!at) throw new Error('The sticker module is out of memory');
		return at;
	};
	const bodies = alloc(n * STRIDE * 8);
	const pts = alloc(m * 16);
	const world = alloc(m * 16);
	const parts = alloc(pieces * 2 * 16);
	const goals = alloc(n * 16);
	const orders = alloc(n * 4);

	// Nothing allocates after this, so the views stay valid.
	const body = new Float64Array(e.memory.buffer, bodies, n * STRIDE).fill(0);
	const range = new Uint32Array(e.memory.buffer, bodies, n * STRIDE * 2);
	const corner = new Float64Array(e.memory.buffer, pts, m * 2);
	const run = new Uint32Array(e.memory.buffer, parts, pieces * 2 * 4);
	const goal = new Float64Array(e.memory.buffer, goals, n * 2);
	const rank = new Uint32Array(e.memory.buffer, orders, n);

	let first = 0;
	let part = 0;
	twice.forEach((s, i) => {
		const start = first;
		const startPart = part;
		for (const { ring, rim } of s.parts) {
			corner.set(ring, first * 2);
			run.set([first, ring.length / 2, ...rim], part * 4);
			first += ring.length / 2;
			part++;
		}
		range.set([start, first - start, startPart, part - startPart], (i * STRIDE + 15) * 2);
		body[i * STRIDE + F.homeAngle] = (s.tilt * Math.PI) / 180;
	});
	e.stk_prepare(bodies, n, pts, m, parts, pieces * 2);

	let loose = false;
	let held = NONE;
	let at = [0, 0];
	let to = [0, 0];
	let size = { w: SHEET.w, h: SHEET.h };

	const read = (i: number) => {
		const b = i * STRIDE;
		return { x: body[b], y: body[b + F.y], angle: body[b + F.angle], scale: body[b + F.scale] };
	};

	/** Everything goes home from where it is now. A half that is not showing starts from the other one. */
	const settle = () => {
		loose = false;
		held = NONE;
		for (let i = 0; i < n; i++) {
			const other = ((i + half) % n) * STRIDE;
			if (body[i * STRIDE + F.scale] < 0.02 && body[other + F.scale] >= 0.02) body.copyWithin(i * STRIDE, other, other + F.angle + 1);
		}
	};

	const rows = (order: number[], w: number, h: number, most: number) => {
		rank.set(order);
		return e.stk_rows(bodies, n, pts, m, orders, order.length, w, h, GAP, most);
	};

	return {
		read,
		get loose() {
			return loose;
		},

		/** Choose homes on a table of this size, on one of the phones' sheets when `compact`. Returns the scale of the stickers. */
		arrange(how: Arrangement, w: number, h: number, compact: boolean) {
			settle();
			if (how === 'map') {
				stickers.forEach((s, i) => {
					goal[i * 2] = w * (0.07 + 0.86 * s.map[0]);
					goal[i * 2 + 1] = h * (0.1 + 0.8 * s.map[1]);
				});
				e.stk_near(bodies, half, pts, corners, parts, pieces, goals, half, world, corners, w, h, GAP / 2, 0.42);
			} else if (how === 'sheet') {
				const fits = SHEETS.slice(0, compact ? undefined : 1).map((sheet) => ({ sheet, k: Math.min(w / sheet.w, h / sheet.h) }));
				const { sheet, k } = fits.reduce((a, b) => (b.k * b.sheet.scale > a.k * a.sheet.scale ? b : a));
				sheet.at.forEach(([x, y], i) => {
					body[i * STRIDE + F.homeX] = w / 2 + (x - sheet.w / 2) * k;
					body[i * STRIDE + F.homeY] = h / 2 + (y - sheet.h / 2) * k;
					body[i * STRIDE + F.size] = sheet.scale * k;
				});
			} else {
				// Leave room for whole stickers, so they keep their places while the filters change.
				const shares = stickers.map((_, i) => body[i * STRIDE + F.share]);
				shares.forEach((_, i) => (body[i * STRIDE + F.share] = 1));
				rows(byMove, w, h, 1);
				shares.forEach((share, i) => (body[i * STRIDE + F.share] = share));
			}
			for (let i = 0; i < half; i++) {
				const b = i * STRIDE;
				body.copyWithin(b + half * STRIDE + F.homeX, b + F.homeX, b + F.size + 1);
			}
			size = { w, h };
			return body[F.size];
		},

		/**
		 * Put the matching districts on one side and the rest on the other, or above and below when `stacked`.
		 * Both sides use one scale. Returns where each side starts as well.
		 */
		separate(w: number, h: number, stacked: boolean) {
			settle();
			const sides = [0, half].map((from) => stickers.map((_, i) => i + from).filter((i) => body[i * STRIDE + F.share] > 0));
			const area = sides.map((side) => side.reduce((sum, i) => sum + UNIT * twice[i].districts.length * body[i * STRIDE + F.share] ** 2, 0));
			const part = !area[0] ? 0 : !area[1] ? 1 : Math.min(0.72, Math.max(0.28, area[0] / (area[0] + area[1])));
			const rooms = [part, 1 - part].map((p) => (stacked ? { w, h: h * p - HEADING } : { w: w * p, h: h - HEADING }));
			const starts = [{ x: 0, y: 0 }, stacked ? { x: 0, y: h * part } : { x: w * part, y: 0 }];

			let scale = 1;
			for (const [k, side] of sides.entries()) {
				if (!side.length) continue;
				rows(side, rooms[k].w, rooms[k].h, 1);
				scale = Math.min(scale, body[side[0] * STRIDE + F.size]);
			}
			for (const [k, side] of sides.entries()) {
				if (side.length) rows(side, rooms[k].w, rooms[k].h, scale);
				for (const i of side) {
					body[i * STRIDE + F.homeX] += starts[k].x;
					body[i * STRIDE + F.homeY] += starts[k].y + HEADING;
				}
			}
			// A half with nothing in it waits under the other one.
			for (let i = 0; i < n; i++) {
				if (body[i * STRIDE + F.share] > 0) continue;
				const other = ((i + half) % n) * STRIDE;
				body.copyWithin(i * STRIDE + F.homeX, other + F.homeX, other + F.size + 1);
			}
			size = { w, h };
			return { scale, starts };
		},

		/** Size each sticker for the districts on it, as a part of the state's. Matching ones first, then the rest. */
		count(parts: number[]) {
			parts.forEach((part, i) => (body[i * STRIDE + F.share] = Math.sqrt(part)));
		},

		/** Skip the journey home. */
		land() {
			for (let b = 0; b < body.length; b += STRIDE) {
				body.copyWithin(b, b + F.homeX, b + F.homeAngle + 1);
				body[b + F.scale] = body[b + F.size] * body[b + F.share];
				body.fill(0, b + F.vx, b + F.spin + 1);
			}
		},

		grab(i: number, x: number, y: number) {
			const p = read(i);
			const cos = Math.cos(p.angle) / p.scale;
			const sin = Math.sin(p.angle) / p.scale;
			at = [(x - p.x) * cos + (y - p.y) * sin, (y - p.y) * cos - (x - p.x) * sin];
			to = [x, y];
			held = i;
			loose = true;
		},

		drag(x: number, y: number) {
			to = [x, y];
		},

		/** Let go. A thrown sticker keeps its speed, up to a limit. */
		drop(keepSpeed: boolean) {
			if (held === NONE) return;
			const b = held * STRIDE;
			const speed = Math.hypot(body[b + F.vx], body[b + F.vy]);
			const k = keepSpeed ? Math.min(1, 2600 / speed) : 0;
			body[b + F.vx] *= k;
			body[b + F.vy] *= k;
			held = NONE;
		},

		/** Advance `steps` of 1/120 s. False once everything is still. */
		step(steps: number) {
			let moving = 0;
			for (let k = 0; k < steps; k++) {
				moving = loose
					? e.stk_loose(bodies, n, pts, m, parts, pieces * 2, world, m, size.w, size.h, STEP, held, at[0], at[1], to[0], to[1])
					: e.stk_home(bodies, n, STEP);
			}
			return moving === 1;
		}
	};
}
