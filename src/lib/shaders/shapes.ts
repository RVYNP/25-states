import type { Sticker } from '#lib/stickers.ts';

const CELL = 192;
/** Room around each shape, in the sticker's units */
const ROOM = 70;
const FAR = 1e9;

/** One line of the exact squared distance transform of Felzenszwalb and Huttenlocher */
function pass(grid: Float64Array, start: number, stride: number, f: Float64Array, v: Int32Array, z: Float64Array) {
	for (let q = 0; q < CELL; q++) f[q] = grid[start + q * stride];
	let k = 0;
	v[0] = 0;
	z[0] = -FAR;
	z[1] = FAR;
	for (let q = 1; q < CELL; q++) {
		let s: number;
		do {
			const r = v[k];
			s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2;
		} while (s <= z[k] && --k > -1);
		v[++k] = q;
		z[k] = s;
		z[k + 1] = FAR;
	}
	k = 0;
	for (let q = 0; q < CELL; q++) {
		while (z[k + 1] < q) k++;
		grid[start + q * stride] = f[v[k]] + (q - v[k]) ** 2;
	}
}

/** How far every point near a sticker is from its edge, in the sticker's units and negative inside. One cell each. */
export function shapes(stickers: Sticker[]) {
	const across = Math.ceil(Math.sqrt(stickers.length));
	const down = Math.ceil(stickers.length / across);
	const data = new Float32Array(across * down * CELL * CELL);
	const halves: number[] = [];
	const pen = new OffscreenCanvas(CELL, CELL).getContext('2d', { willReadFrequently: true })!;
	const outside = new Float64Array(CELL * CELL);
	const inside = new Float64Array(CELL * CELL);
	const f = new Float64Array(CELL);
	const v = new Int32Array(CELL);
	const z = new Float64Array(CELL + 1);

	stickers.forEach((s, i) => {
		const half = Math.max(...s.parts.flatMap((p) => p.ring.map(Math.abs))) + ROOM;
		const k = CELL / 2 / half;
		halves.push(half);
		pen.setTransform(1, 0, 0, 1, 0, 0);
		pen.clearRect(0, 0, CELL, CELL);
		pen.setTransform(k, 0, 0, k, CELL / 2, CELL / 2);
		pen.fill(new Path2D(s.outline));
		const { data: pixels } = pen.getImageData(0, 0, CELL, CELL);
		for (let p = 0; p < CELL * CELL; p++) {
			// A pixel the edge crosses starts part of the way there.
			const a = pixels[p * 4 + 3] / 255;
			outside[p] = a === 1 ? 0 : a === 0 ? FAR : Math.max(0, 0.5 - a) ** 2;
			inside[p] = a === 1 ? FAR : a === 0 ? 0 : Math.max(0, a - 0.5) ** 2;
		}
		for (const grid of [outside, inside]) {
			for (let x = 0; x < CELL; x++) pass(grid, x, CELL, f, v, z);
			for (let y = 0; y < CELL; y++) pass(grid, y * CELL, 1, f, v, z);
		}
		const left = (i % across) * CELL;
		const top = Math.floor(i / across) * CELL;
		for (let y = 0; y < CELL; y++)
			for (let x = 0; x < CELL; x++) {
				const p = y * CELL + x;
				data[(top + y) * across * CELL + left + x] = (Math.sqrt(outside[p]) - Math.sqrt(inside[p])) / k;
			}
	});
	return { data, halves, across, down, width: across * CELL, height: down * CELL };
}
