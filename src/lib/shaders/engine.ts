import type { Scene } from './scene.ts';
import { lookOf, type LookName, type Values } from './looks.ts';
import { readings } from './ground.svelte.ts';
import { shapes } from './shapes.ts';
import common from './common.glsl?raw';
import fieldVertex from './field.vert.glsl?raw';
import fieldFragment from './field.glsl?raw';
import bayer from './bayer.glsl?raw';
import cloth from './cloth.glsl?raw';
import dither from './dither.glsl?raw';
import halftone from './halftone.glsl?raw';
import paper from './paper.glsl?raw';
import relief from './relief.glsl?raw';
import sheets from './sheets.glsl?raw';
import stipple from './stipple.glsl?raw';
import well from './well.glsl?raw';

const LOOK_CODE: Record<Exclude<LookName, 'flat'>, string> = {
	relief: sheets + relief,
	stipple: sheets + bayer + stipple,
	dither: bayer + dither,
	halftone,
	cloth,
	well,
	paper
};

/** One triangle over the whole canvas */
const COVER = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;

/** At most this many pixels, whatever the screen */
const MOST = 6e6;
/** Pixels of the sticker field per CSS pixel. It is soft, so it needs few. */
const FIELD = 0.5;
/** Floats for each sticker in the field's buffer */
const STRIDE = 15;
/** CSS pixels from the lamp to the ground, and from a resting sticker to its shadow */
const LAMP = 420;
const REST = 5;
/** Contrast to keep between the ground and the text on it, with a little over 4.5 for rounding */
const CONTRAST = 4.65;
/** Seconds a sticker takes to rise and to settle */
const RISE = 0.07;
const SETTLE = 0.16;

export interface Settings {
	look: Exclude<LookName, 'flat'>;
	own: Values;
	shared: Values;
}

const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const parse = (hex: string) => [1, 3, 5].map((at) => linear(parseInt(hex.slice(at, at + 2), 16) / 255));
const luminance = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** The same noise every time, so a look with the same settings is the same picture. */
function speckle(count: number) {
	let seed = 7;
	return Uint8Array.from({ length: count }, () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let v = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
		return (v ^ (v >>> 14)) >>> 24;
	});
}

export type Engine = NonNullable<ReturnType<typeof openGround>>;

/** Draws the ground on `canvas`. Null when this browser cannot, and `onfail` is called if it finds out later. */
export function openGround(canvas: HTMLCanvasElement, onfail: () => void) {
	const context = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
	if (!context) return null;
	const gl = context;
	const fine = gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float');
	const clock = gl.getExtension('EXT_disjoint_timer_query_webgl2');

	function compile(vertex: string, fragment: string) {
		const program = gl.createProgram();
		for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
			const shader = gl.createShader(type)!;
			gl.shaderSource(shader, code);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
			const logs = gl.getAttachedShaders(program)!.map((s) => gl.getShaderInfoLog(s));
			console.warn(`The ground's shader did not compile. ${logs.join(' ')}`);
			return null;
		}
		const places = new Map<string, WebGLUniformLocation | null>();
		return {
			program,
			at(name: string) {
				if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
				return places.get(name)!;
			}
		};
	}

	function texture(filter: number) {
		const t = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, t);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		return t;
	}

	const made = compile(fieldVertex, fieldFragment);
	if (!made) return null;
	const field = made;
	const looks = new Map<string, typeof field>();
	const empty = gl.createVertexArray();
	const quads = gl.createVertexArray();
	const buffer = gl.createBuffer();
	gl.bindVertexArray(quads);
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	[4, 4, 4, 3].reduce((offset, size, i) => {
		gl.enableVertexAttribArray(i);
		gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset * 4);
		gl.vertexAttribDivisor(i, 1);
		return offset + size;
	}, 0);
	const map = texture(gl.LINEAR);
	const target = gl.createFramebuffer();
	const atlas = texture(gl.LINEAR);
	const noise = texture(gl.LINEAR);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, speckle(256 * 256));

	let shape: ReturnType<typeof shapes> | null = null;
	let settings: Settings | null = null;
	let scene: Scene | null = null;
	let floats = new Float32Array(0);
	/** For each sticker: page x and y, speed, height 0 to 1, how solid 0 to 1 */
	let state: { x: number; y: number; speed: number; up: number; solid: number }[] = [];

	/** CSS pixels: the page, the table without its text, and how the table's units land on the page */
	let page = { w: 0, h: 0 };
	/** The part of a long page the canvas covers: from where, how tall, and the window it was cut for */
	let span = { top: 0, h: 0, view: 0 };
	let table = [0, 0, 0, 0];
	let feather = [1, 1];
	let units = { k: 1, x: 0, y: 0 };
	let ratio = 1;
	let grid = { w: 0, h: 0 };
	let colours = { ground: [0, 0, 0], dark: [0, 0, 0], bounds: [0, 1] };

	let raf = 0;
	let last = 0;
	let fed = 0;
	let view = 0;
	let time = 40;
	let still = false;
	let paused = false;
	let asleep = false;
	const lamp = { x: 0, y: 0, toX: 0, toY: 0, size: 1, placed: false };
	let pointer: { x: number; y: number } | null = null;
	let busy = false;
	let query: WebGLQuery | null = null;
	let recent: number[] = [];

	const light = () => {
		const a = (settings!.shared.light * Math.PI) / 180;
		return [Math.sin(a), -Math.cos(a)];
	};

	function measure() {
		if (!scene) return;
		const main = scene.svg.closest('main')!.getBoundingClientRect();
		const box = scene.svg.parentElement!.getBoundingClientRect();
		const m = scene.svg.getScreenCTM()!;
		page = { w: Math.round(main.width), h: Math.round(main.height) };
		cut();
		units = { k: m.a, x: m.e - main.left, y: m.f - main.top };
		// A side with only a margin beside it has no text, so the look runs off the page there.
		const edges = [box.left - main.left, box.top - main.top, box.right - main.left, box.bottom - main.top];
		const margin = [edges[0], edges[1], page.w - edges[2], page.h - edges[3]];
		table = edges.map((at, i) => (margin[i] < 40 ? (i < 2 ? -1e4 : 1e4) : at));
		feather = [150, 90];
	}

	/** Cover the whole page, or on a long one the window and half as much again above and below it. */
	function cut() {
		const view = innerHeight;
		const h = page.h <= view * 2 ? page.h : view * 2;
		span = { top: Math.min(page.h - h, Math.max(0, scrollY - view / 2)), h, view };
	}

	function resize() {
		const { w } = page;
		const { h } = span;
		if (!w || !h) return false;
		ratio = Math.min(devicePixelRatio, 2) * settings!.shared.res;
		ratio = Math.min(ratio, Math.sqrt(MOST / (w * h)), gl.getParameter(gl.MAX_TEXTURE_SIZE) / Math.max(w, h));
		const width = Math.round(w * ratio);
		const height = Math.round(h * ratio);
		if (canvas.width !== width || canvas.height !== height) {
			canvas.width = width;
			canvas.height = height;
			readings.width = width;
			readings.height = height;
		}
		canvas.style.width = `${w}px`;
		canvas.style.height = `${h}px`;
		canvas.style.top = `${Math.round(span.top * ratio) / ratio}px`;
		const across = Math.ceil(w * FIELD);
		const down = Math.ceil(page.h * FIELD);
		if (grid.w !== across || grid.h !== down) {
			grid = { w: across, h: down };
			gl.bindTexture(gl.TEXTURE_2D, map);
			if (fine) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, across, down, 0, gl.RGBA, gl.HALF_FLOAT, null);
			else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, across, down, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, target);
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0);
		}
		return true;
	}

	function recolour() {
		const css = getComputedStyle(document.documentElement);
		const [ground, dark, type] = ['--ground', '--dark', '--type'].map((name) => parse(css.getPropertyValue(name).trim()));
		const t = luminance(type) + 0.05;
		const bounds = luminance(type) > luminance(ground) ? [0, t / CONTRAST - 0.05] : [t * CONTRAST - 0.05, 1];
		colours = { ground, dark, bounds };
	}

	/** Let heights, the lamp and the time move on. True while something is still on its way. */
	function advance(dt: number, now: number) {
		let moving = false;
		const ease = (from: number, to: number, seconds: number) => {
			const next = still ? to : from + (to - from) * (1 - Math.exp(-dt / seconds));
			if (Math.abs(to - next) < 0.004) return to;
			moving = true;
			return next;
		};
		state.forEach((s, i) => {
			if (now - fed > 50) s.speed = 0;
			const up = i === scene!.held ? 1 : Math.min(0.8, Math.max(0, s.speed - 60) / 1500);
			s.up = ease(s.up, up, up > s.up ? RISE : SETTLE);
			s.solid = ease(s.solid, scene!.pale(i) ? 0.12 : 1, 0.08);
		});
		const look = lookOf(settings!.look);
		if (look.lamp && !(paused && lamp.placed)) {
			// On a long page the lamp stays with the window.
			const [left, top] = [Math.max(table[0], 0), Math.max(table[1], span.h < page.h ? scrollY : 0)];
			const [w, h] = [Math.min(table[2], page.w) - left, Math.min(table[3], page.h, top + span.view) - top];
			lamp.size = Math.max(w, h);
			const [x, y] = light();
			lamp.toX = left + w * (0.5 + x * 0.2);
			lamp.toY = top + h * (0.5 + y * 0.2);
			if (pointer && !still) {
				lamp.toX += (Math.min(pointer.x, left + w) - lamp.toX) * settings!.own.follow;
				lamp.toY += (pointer.y - lamp.toY) * settings!.own.follow;
			}
			const k = still || !lamp.placed ? 1 : 1 - Math.exp(-dt / 0.35);
			lamp.placed = true;
			lamp.x += (lamp.toX - lamp.x) * k;
			lamp.y += (lamp.toY - lamp.y) * k;
			if (Math.hypot(lamp.toX - lamp.x, lamp.toY - lamp.y) > 0.3) moving = true;
		}
		if (look.alive && !still && !paused && settings!.shared.speed > 0) {
			time += dt * settings!.shared.speed;
			moving = true;
		}
		return moving;
	}

	/** Write the stickers that show into the buffer. Returns how many. */
	function gather(lift: number, soft: number, reach: number, hasLamp: boolean) {
		const [lx, ly] = light();
		let count = 0;
		state.forEach((s, i) => {
			const { angle, scale } = scene!.read(i);
			if (scale < 0.02) return;
			const cell = i % shape!.halves.length;
			const k = scale * units.k;
			const height = REST + lift * s.up;
			const larger = hasLamp ? 1 + height / LAMP : 1;
			const x = hasLamp ? (s.x - lamp.x) * (larger - 1) : -lx * height;
			const y = hasLamp ? (s.y - lamp.y) * (larger - 1) : -ly * height;
			const blur = 1.5 + soft * (13 + 0.62 * lift * s.up);
			const room = Math.max(reach * 5, Math.hypot(x, y) + blur + 60 * k);
			floats.set(
				[
					s.x, s.y, shape!.halves[cell] * k * larger + room, 0,
					Math.cos(angle), Math.sin(angle), k, shape!.halves[cell],
					x, y, larger, blur,
					s.up, s.solid, cell
				],
				count++ * STRIDE
			);
		});
		return count;
	}

	function draw() {
		if (!scene || !shape || !settings || !resize()) return;
		const { look, own, shared } = settings;
		const program = looks.get(look) ?? compile(COVER, common + LOOK_CODE[look]);
		if (!program) return onfail();
		looks.set(look, program);
		const reach = own.reach ?? 14;
		const count = gather(shared.lift, shared.soft, reach, !!lookOf(look).lamp);

		// A frame alone, after a rest, finds the graphics card half asleep and would read far too slow.
		const timed = readings.wanted && busy && clock && !query;
		if (timed) gl.beginQuery(clock.TIME_ELAPSED_EXT, (query = gl.createQuery()));

		gl.bindFramebuffer(gl.FRAMEBUFFER, target);
		gl.viewport(0, 0, grid.w, grid.h);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.useProgram(field.program);
		gl.uniform2f(field.at('uPage'), page.w, page.h);
		gl.uniform2f(field.at('uGrid'), shape.across, shape.down);
		gl.uniform1f(field.at('uReach'), reach);
		gl.bindTexture(gl.TEXTURE_2D, atlas);
		gl.bindVertexArray(quads);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, floats, gl.DYNAMIC_DRAW, 0, count * STRIDE);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
		gl.disable(gl.BLEND);

		const at = program.at;
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.useProgram(program.program);
		gl.bindTexture(gl.TEXTURE_2D, map);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, noise);
		gl.activeTexture(gl.TEXTURE0);
		gl.uniform1i(at('uNoise'), 1);
		gl.uniform2f(at('uPage'), page.w, page.h);
		gl.uniform1f(at('uRatio'), ratio);
		// The canvas counts rows from its bottom, the page from its top.
		gl.uniform1f(at('uFoot'), Math.round(span.top * ratio) + canvas.height);
		gl.uniform4fv(at('uTable'), table);
		gl.uniform2fv(at('uFeather'), feather);
		gl.uniform4fv(at('uHeads[0]'), [0, 1].flatMap((i) => {
			const from = scene!.starts[i];
			if (!from) return [-1e4, -1e4, -1e4, -1e4];
			const [x, y] = [units.x + from.x * units.k, units.y + from.y * units.k];
			return [x, y, x + 290 * units.k, y + 64 * units.k];
		}));
		gl.uniform3fv(at('uGround'), colours.ground);
		gl.uniform3fv(at('uDark'), colours.dark);
		gl.uniform2fv(at('uBounds'), colours.bounds);
		gl.uniform2fv(at('uLight'), light());
		gl.uniform3f(at('uLamp'), lamp.x, lamp.y, lamp.size);
		gl.uniform1f(at('uTime'), time);
		gl.uniform1f(at('uShadow'), shared.shadow);
		gl.uniform1f(at('uGrain'), shared.grain);
		for (const key in own) gl.uniform1f(at(key), own[key]);
		gl.bindVertexArray(empty);
		gl.drawArrays(gl.TRIANGLES, 0, 3);

		if (timed) {
			gl.endQuery(clock.TIME_ELAPSED_EXT);
			setTimeout(collect, 15);
		}
	}

	function collect() {
		if (!query || !clock || gl.isContextLost()) return;
		if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return void setTimeout(collect, 40);
		if (!gl.getParameter(clock.GPU_DISJOINT_EXT)) {
			// The middle of the last few, because other work on the graphics card gets into single ones.
			recent = [...recent.slice(-10), gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6];
			readings.gpu = recent.toSorted((a, b) => a - b)[recent.length >> 1];
		}
		gl.deleteQuery(query);
		query = null;
	}

	/** Draw now, and again while anything is on its way. */
	function frame(now: number) {
		cancelAnimationFrame(raf);
		raf = 0;
		if (asleep || !scene || !settings || gl.isContextLost()) return;
		const start = performance.now();
		// After a rest, or in a tab that was hidden, time does not jump.
		const dt = Math.min(Math.max(0, now - last) / 1000, 0.05);
		busy = now - last < 50;
		last = now;
		const moving = advance(dt, now);
		draw();
		readings.frames++;
		readings.cpu = performance.now() - start;
		if (moving) raf = requestAnimationFrame(tick);
	}

	/** While the stickers move the table asks for each frame, so the shadows never trail them. */
	function tick(now: number) {
		if (now - fed < 40) raf = requestAnimationFrame(tick);
		else frame(now);
	}

	function wake() {
		if (!raf) raf = requestAnimationFrame(frame);
	}

	function feed(next: Scene) {
		const now = performance.now();
		const first = !scene;
		scene = next;
		if (first) {
			shape = shapes(next.stickers.slice(0, next.stickers.length / 2));
			gl.bindTexture(gl.TEXTURE_2D, atlas);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, shape.width, shape.height, 0, gl.RED, gl.FLOAT, shape.data);
			floats = new Float32Array(next.stickers.length * STRIDE);
			measure();
		}
		if (next.view !== view) {
			view = next.view;
			const old = units;
			measure();
			// The stickers did not move, so they keep their places on the table.
			for (const s of state) {
				s.x = units.x + ((s.x - old.x) / old.k) * units.k;
				s.y = units.y + ((s.y - old.y) / old.k) * units.k;
			}
		}
		const gap = (now - fed) / 1000;
		next.stickers.forEach((_, i) => {
			const p = next.read(i);
			const x = units.x + p.x * units.k;
			const y = units.y + p.y * units.k;
			const s = (state[i] ??= { x, y, speed: 0, up: 0, solid: next.pale(i) ? 0.12 : 1 });
			// A long way in one frame is a new layout, not a throw.
			const far = Math.hypot(x - s.x, y - s.y);
			s.speed = gap > 0.002 && gap < 0.1 && far < 200 ? s.speed * 0.6 + (far / gap) * 0.4 : 0;
			s.x = x;
			s.y = y;
		});
		fed = now;
		frame(now);
	}

	return {
		feed,
		set(next: Settings) {
			if (next.look !== settings?.look) {
				recent = [];
				readings.gpu = NaN;
			}
			settings = next;
			wake();
		},
		/** The page changed its size or its layout. */
		layout() {
			measure();
			if (scene) feed(scene);
		},
		scroll() {
			const above = scrollY - span.top;
			const below = span.h - above - span.view;
			const near = span.view * 0.2;
			if (settings && lookOf(settings.look).lamp) wake();
			if ((above >= near || span.top === 0) && (below >= near || span.top + span.h >= page.h)) return;
			cut();
			wake();
		},
		recolour() {
			recolour();
			wake();
		},
		point(x: number, y: number) {
			pointer = { x, y };
			if (settings && lookOf(settings.look).lamp && !still && !paused) wake();
		},
		run(options: { still: boolean; paused: boolean; asleep: boolean }) {
			({ still, paused, asleep } = options);
			wake();
		},
		close() {
			cancelAnimationFrame(raf);
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		}
	};
}
