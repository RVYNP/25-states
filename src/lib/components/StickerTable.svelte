<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { isEverything, matches, type Rule } from '#lib/rules.ts';
	import type { Watch } from '#lib/shaders/scene.ts';
	import { isCompact, openTable, SHEET, stickers, type Arrangement, type Effect, type Table } from '#lib/stickers.ts';

	let {
		arrangement,
		rule,
		show,
		selected,
		onselect,
		over,
		closer,
		onground,
		alone = false,
		loose = $bindable(),
		unit = $bindable()
	}: {
		arrangement: Arrangement;
		/** Which districts to pick out */
		rule: Rule;
		show: Effect;
		selected: string | null;
		onselect: (state: string, byKey: boolean) => void;
		/** The panel open over the table, on a compact page */
		over: HTMLElement | null;
		/** Close in on the selected sticker while the panel is open */
		closer: boolean;
		/** A tap beside the stickers, on a compact page */
		onground: () => void;
		/** Only the table, as a picture to play with inside another page. A finger moving up or down scrolls that page. */
		alone?: boolean;
		/** Someone has moved a sticker */
		loose: boolean;
		/** CSS pixels per sheet unit, at the scale the stickers are drawn */
		unit: number;
	} = $props();

	/** Pixels a press may wander and still be a tap. A finger is less steady than a mouse. */
	const CLICK = 6;
	const TOUCH_CLICK = 10;
	/** How far beside a sticker a finger may land and still have it, in pixels */
	const REACH = 20;
	/** Pixels between the view and the panel over the table */
	const AIR = 12;
	/** The view closes in at most this much. */
	const CLOSEST = 2.2;
	/** The least height in pixels at which a district's line on a sticker is worth showing on a compact page */
	const LEGIBLE = 8.5;

	/** Fit the table to its own shape, whatever the window */
	const fitted = () => alone || isCompact();

	let frame: HTMLDivElement;
	let svg: SVGSVGElement;
	const nodes: SVGGElement[] = $state([]);
	let table: Table | null = $state.raw(null);
	let still = false;
	let raf = 0;
	let last = 0;
	let owed = 0;
	let press: { id: number; i: number; x: number; y: number; dragging: boolean; /** Another finger is down too */ pinched: boolean } | null = null;

	/** The table's own size, and the part of it the view shows now: x, y, width and height */
	let world = { w: SHEET.w, h: SHEET.h };
	let view = [0, 0, SHEET.w, SHEET.h];
	/** How often the view has changed, for the ground */
	let views = 0;
	/** The frame, the part of it that no panel covers, and the pixels to a unit that suit what it shows */
	let box = { width: 1, height: 1 };
	let clear = { x: 0, y: 0, w: 1, h: 1 };
	let zoom = 1;
	/** The size of the stickers in the current layout */
	let scale = SHEET.scale;
	/** The sticker the view stays with, or -1 for the whole table */
	let eye = -1;
	/** The height of each sticker's district lines, at scale 1 */
	const print = stickers.map((s) => Math.min(...[...s.art.matchAll(/<text data-d[^>]* font-size="([\d.]+)"/g)].map((m) => Number(m[1]))));
	const least = Math.min(...print);
	/** Which stickers' lines are too small to read, and left to the card. Over the whole table it is all of them or none. */
	let far: (i: number) => boolean = $state.raw(() => false);

	const n = stickers.length;
	const all = stickers.reduce((sum, s) => sum + s.districts.length, 0);
	const halves = [...stickers, ...stickers];
	const apart = $derived(show === 'separate' && !isEverything(rule));
	const hits = $derived(stickers.map((s) => s.districts.filter((d) => matches(rule, d)).length));
	const total = $derived(hits.reduce((a, b) => a + b, 0));
	/** Districts each sticker stands for: the matching halves, then the rest */
	const held = $derived([
		...stickers.map((s, i) => (show === 'highlight' ? s.districts.length : hits[i])),
		...stickers.map((s, i) => (apart ? s.districts.length - hits[i] : 0))
	]);
	let starts: { x: number; y: number }[] = $state([]);
	const headings = $derived([
		{ count: total, text: `${total} ${total === 1 ? 'matches' : 'match'}` },
		{ count: all - total, text: `${all - total} ${all - total === 1 ? 'other' : 'others'}` }
	]);
	/** Fade a district's figure on the half that does not stand for it. */
	const faded = $derived(
		stickers.flatMap((s) => s.districts.map((d) => `.${matches(rule, d) ? 'rest' : 'pick'} [data-d="${d.id}"]`)).join(',')
	);

	const place = (x: number, y: number, angle: number, scale: number) => `translate(${x} ${y}) rotate(${angle}) scale(${scale})`;

	function name(i: number) {
		const of = halves[i].districts.length;
		const count = i < n ? hits[i] : held[i];
		return `${halves[i].name}, ${count === of ? '' : `${count} of `}${of} ${of === 1 ? 'district' : 'districts'}`;
	}

	/** Lets a background follow the stickers. It hears from the table each time they are drawn. */
	let seen: Parameters<Watch>[0] = null;
	export const watch: Watch = (fn) => {
		seen = fn;
		if (table) report();
	};
	const report = () =>
		seen?.({ svg, view: views, stickers: halves, read: table!.read, held: press?.dragging ? press.i : -1, pale: (i) => i < n && !hits[i], starts });

	function draw() {
		for (let i = 0; i < halves.length; i++) {
			const p = table!.read(i);
			nodes[i].setAttribute('transform', place(p.x, p.y, (p.angle * 180) / Math.PI, p.scale));
		}
		report();
	}

	function tick(now: number) {
		// A frame's own time can be a little before the moment that asked for it.
		owed = Math.min(owed + Math.max(0, now - last) / 1000, 0.05);
		last = now;
		const steps = Math.floor(owed * 120);
		owed -= steps / 120;
		const moving = steps === 0 || table!.step(steps);
		const panning = glide((steps / 120) * 14);
		draw();
		raf = moving || panning ? requestAnimationFrame(tick) : 0;
	}

	function wake() {
		if (raf) return;
		last = performance.now();
		raf = requestAnimationFrame(tick);
	}

	/** The edges of a sticker on the table, at its printed angle */
	function edges(i: number) {
		const { x, y, scale } = table!.read(i);
		const turn = new DOMMatrix().rotate(halves[i].tilt);
		const ring = halves[i].parts.flatMap((p) => p.ring);
		const e = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
		for (let c = 0; c < ring.length; c += 2) {
			const px = x + (ring[c] * turn.a + ring[c + 1] * turn.c) * scale;
			const py = y + (ring[c] * turn.b + ring[c + 1] * turn.d) * scale;
			e.x0 = Math.min(e.x0, px);
			e.x1 = Math.max(e.x1, px);
			e.y0 = Math.min(e.y0, py);
			e.y1 = Math.max(e.y1, py);
		}
		return e;
	}

	/** Decide what the view shows: the whole table, or the selected sticker, in the room beside or above the panel. */
	function reframe(jump: boolean) {
		const { width: w, height: h } = (box = frame.getBoundingClientRect());
		const whole = Math.min(w / world.w, h / world.h);
		clear = { x: 0, y: 0, w, h };
		eye = -1;
		if (over) {
			const left = over.offsetLeft - frame.offsetLeft;
			// The page's heading makes way, so there is room up to the top of the page.
			const top = parseFloat(getComputedStyle(frame.closest('main')!).paddingTop) - frame.offsetTop;
			clear = left > w / 4 ? { ...clear, w: left - AIR } : { ...clear, y: top, h: over.offsetTop - frame.offsetTop - AIR - top };
			if (closer && selected) eye = showing(selected) ?? -1;
		}
		if (eye < 0) zoom = Math.min(clear.w / world.w, clear.h / world.h);
		else {
			const e = edges(eye);
			zoom = Math.min(whole * CLOSEST, (clear.w * 0.94) / (e.x1 - e.x0), (clear.h * 0.86) / (e.y1 - e.y0));
		}
		unit = zoom * scale;
		const legible = fitted() ? (alone && !isCompact() ? 7 : LEGIBLE) / unit : 0;
		const all = eye < 0;
		far = (i) => (all ? least : print[i]) < legible;
		if (jump || still) glide(Infinity);
		else wake();
	}

	/** The middle of a view `size` long, as near `at` as keeps it on a table `room` long */
	const within = (at: number, size: number, room: number) =>
		size > room ? room / 2 : Math.min(room - size / 2, Math.max(size / 2, at));

	/** Move the view `t` of the way, on a curve that never arrives early. True while it is on its way. */
	function glide(t: number) {
		let [x, y] = [world.w / 2, world.h / 2];
		if (eye >= 0) {
			// It waits while a sticker is in the hand, so the table does not slip under the finger.
			if (press) return false;
			const e = edges(eye);
			// Near an edge of the table it stops there, so the room goes to other stickers.
			x = within((e.x0 + e.x1) / 2, clear.w / zoom, world.w);
			y = within((e.y0 + e.y1) / 2, clear.h / zoom, world.h);
		}
		const to = [
			x - (clear.x + clear.w / 2) / zoom,
			y - (clear.y + clear.h / 2) / zoom,
			box.width / zoom,
			box.height / zoom
		];
		if (to.every((v, i) => v === view[i])) return false;
		const close = to.every((v, i) => Math.abs(v - view[i]) < 0.5);
		view = close ? to : view.map((v, i) => v + (to[i] - v) * (1 - Math.exp(-t)));
		svg.setAttribute('viewBox', view.join(' '));
		views++;
		return !close;
	}

	function arrange(jump: boolean) {
		const { width, height } = frame.getBoundingClientRect();
		const compact = fitted();
		// A compact table has the area of the printed sheet, in its own shape.
		const k = compact ? Math.sqrt((SHEET.w * SHEET.h) / (width * height)) : Math.max(SHEET.w / width, SHEET.h / height);
		world = { w: width * k, h: height * k };
		table!.count(held.map((k, i) => k / halves[i].districts.length));
		const split = apart ? table!.separate(world.w, world.h, compact && height > width) : null;
		scale = split?.scale ?? table!.arrange(arrangement, world.w, world.h, compact);
		starts = split?.starts ?? [];
		loose = false;
		if (jump || still) table!.land();
		reframe(jump);
		if (jump || still) {
			draw();
		} else wake();
	}

	/** Put every sticker back where the current arrangement has it. */
	export const tidy = () => arrange(false);

	/** The half last selected, for a state that is on the table twice */
	let chosen = -1;
	const showing = (state: string) => {
		const i = stickers.findIndex((s) => s.state === state);
		return [chosen, i, i + n].find((k) => halves[k]?.state === state && held[k]);
	};

	/** Move the keyboard back to a state's sticker, or to the table when a filter has hidden it. */
	export function focus(state: string) {
		const i = showing(state);
		(i === undefined ? svg : nodes[i]).focus();
	}

	onMount(() => {
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const follow = () => (still = motion.matches);
		follow();
		motion.addEventListener('change', follow);

		let width = 0;
		let height = 0;
		const watch = new ResizeObserver(() => {
			const now = frame.getBoundingClientRect();
			if (now.width === width && now.height === height) return;
			// A browser's bars come and go. That is no reason to undo what the reader has arranged.
			const keep = fitted() && now.width === width && table!.loose;
			({ width, height } = now);
			if (keep) {
				reframe(true);
				draw();
			} else arrange(true);
		});
		openTable().then((t) => {
			table = t;
			watch.observe(frame);
		});
		return () => {
			watch.disconnect();
			motion.removeEventListener('change', follow);
			cancelAnimationFrame(raf);
		};
	});

	$effect(() => {
		if (!table) return;
		void [closer, selected];
		untrack(() => reframe(false));
		if (!over) return;
		// The panel can grow, and change places when the phone is turned. The key in it changes with the view, so not at once.
		const size = new ResizeObserver(() => requestAnimationFrame(() => reframe(false)));
		size.observe(over);
		return () => size.disconnect();
	});

	let shown: string | null = null;
	$effect(() => {
		if (!table) return;
		// Read before the early return below, or the next change of filter would go unnoticed.
		const parts = held.map((k, i) => k / halves[i].districts.length);
		// Separated stickers move whenever the split changes. Otherwise a filter only changes their size.
		const next = apart ? held.join() : arrangement;
		if (shown !== null && shown !== next) {
			shown = next;
			untrack(() => arrange(false));
			return;
		}
		shown = next;
		table.count(parts);
		if (still && !table.loose) {
			table.land();
			draw();
		} else wake();
	});

	function at(e: PointerEvent) {
		const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
		return [p.x, p.y] as const;
	}

	function down(e: PointerEvent, i: number) {
		if (press) press.pinched = true;
		// Without the module nothing moves, but a sticker can still be selected.
		if (e.button !== 0 || press) return;
		beside = null;
		press = { id: e.pointerId, i, x: e.clientX, y: e.clientY, dragging: false, pinched: false };
		nodes[i].setPointerCapture(e.pointerId);
	}

	/** A finger that lands beside a small sticker has the nearest one. */
	function ground(e: PointerEvent) {
		if (e.pointerType !== 'touch' || !(e.target as Element).matches('svg, .heading')) return;
		// A second finger makes it a pinch.
		if (press) press.pinched = true;
		if (!e.isPrimary) beside = null;
		if (press || !table) return;
		const [x, y] = at(e);
		let near = { i: -1, d: REACH / svg.getScreenCTM()!.a };
		halves.forEach((s, i) => {
			const p = table!.read(i);
			if (!held[i] || p.scale < 0.02) return;
			const turn = new DOMMatrix().translate(p.x, p.y).rotate((p.angle * 180) / Math.PI).scale(p.scale);
			for (const { ring } of s.parts) {
				for (let c = 0; c < ring.length; c += 2) {
					const [a, b] = [c, (c + 2) % ring.length].map((k) => turn.transformPoint({ x: ring[k], y: ring[k + 1] }));
					const along = ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / ((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
					const t = Math.min(1, Math.max(0, along));
					const d = Math.hypot(x - a.x - t * (b.x - a.x), y - a.y - t * (b.y - a.y));
					if (d < near.d) near = { i, d };
				}
			}
		});
		if (near.i >= 0) down(e, near.i);
		else beside = e.isPrimary && isCompact() ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
	}

	/** A press on the ground */
	let beside: { id: number; x: number; y: number } | null = null;

	function move(e: PointerEvent) {
		if (!table || press?.id !== e.pointerId) return;
		if (press.dragging) table.drag(...at(e));
		else if (Math.hypot(e.clientX - press.x, e.clientY - press.y) > (e.pointerType === 'touch' ? TOUCH_CLICK : CLICK)) {
			// The page around the table has a finger that sets off up or down.
			if (alone && e.pointerType === 'touch' && Math.abs(e.clientY - press.y) > Math.abs(e.clientX - press.x)) return;
			press.dragging = true;
			table.grab(press.i, ...at(e));
			loose = true;
		} else return;
		wake();
	}

	function up(e: PointerEvent) {
		if (beside?.id === e.pointerId) {
			const { x, y } = beside;
			beside = null;
			if (e.type === 'pointerup' && Math.hypot(e.clientX - x, e.clientY - y) < TOUCH_CLICK) onground();
		}
		if (press?.id !== e.pointerId) return;
		const { dragging, pinched, i } = press;
		press = null;
		// The browser takes a finger away for a pinch. That is no throw, and no tap.
		if (dragging) table!.drop(!still && e.type === 'pointerup');
		else if (e.type === 'pointerup' && !pinched) choose(i, false);
		if (table) {
			report();
			wake();
		}
	}

	function choose(i: number, byKey: boolean) {
		chosen = i;
		onselect(halves[i].state, byKey);
	}

	/** Close in, the view goes where the keyboard does. */
	function follow(i: number) {
		if (eye < 0 || !nodes[i].matches(':focus-visible')) return;
		eye = i;
		wake();
	}

	function key(e: KeyboardEvent, i: number) {
		if (e.key !== 'Enter' && e.key !== ' ') return;
		e.preventDefault();
		choose(i, true);
	}
</script>

<div class={['frame', { waiting: !table }]} bind:this={frame}>
	<!--
		A panel can open under the finger, so the click that follows a touch must not reach it.
		svelte-ignore a11y_no_noninteractive_element_interactions (Escape and each panel's own button close it too.)
	-->
	<svg
		bind:this={svg}
		viewBox="0 0 {SHEET.w} {SHEET.h}"
		class={{ alone }}
		role={alone ? 'img' : 'group'}
		tabindex="-1"
		aria-label="Stickers, one for each state"
		onpointerdown={ground}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
		ontouchend={(e) => e.cancelable && e.preventDefault()}
	>
		{#each starts as at, k (k)}
			{#if headings[k].count}<text class="heading" x={at.x + 12} y={at.y + 48}>{headings[k].text}</text>{/if}
		{/each}
		<!-- A screen reader can send a click alone, with no press before it. Its `detail` is 0. -->
		{#each halves as s, i (i)}
			<g
				bind:this={nodes[i]}
				class={[i < n ? 'pick' : 'rest', { gone: !held[i], live: table, far: far(i % n), pale: i < n && !hits[i] }]}
				transform={place(s.sheet[0], s.sheet[1], s.tilt, i < n ? SHEET.scale : 0)}
				aria-hidden={!held[i]}
				{...alone ? {} : { role: 'button', tabindex: held[i] ? 0 : -1, 'aria-pressed': selected === s.state, 'aria-label': name(i) }}
				onpointerdown={(e) => down(e, i)}
				onclick={(e) => !alone && e.detail === 0 && choose(i, true)}
				onkeydown={(e) => key(e, i)}
				onfocus={() => follow(i)}
			>
				<path class="ring" d={s.outline} />
				<!-- Our own build output, from scripts/build-stickers.py -->
				{@html s.art}
			</g>
		{/each}
	</svg>
</div>

<!-- The figures are inside {@html}, so the faded ones are matched by a rule per district. -->
<svelte:head>
	{@html `<style>${faded}{opacity:.3}@media (max-width:899px),(max-height:500px) and (pointer:coarse){[data-d]{transition:opacity .2s}}.far [data-d]{opacity:0}</style>`}
</svelte:head>

<style>
	.frame {
		min-width: 0;
		min-height: 0;
	}

	svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
		/* It only takes the focus when a card closes and its sticker is gone, or on a click beside the stickers. */
		outline: none;
		/* Browsers ignore this on a group, so it covers the whole table. */
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}

	/* Nothing in it is reached with a key, so a thrown sticker needs no ring. */
	svg.alone,
	svg.alone g {
		outline: none;
	}

	svg.alone {
		touch-action: pan-y pinch-zoom;
		-webkit-tap-highlight-color: transparent;
		-webkit-touch-callout: none;
	}

	g[role='button'] {
		cursor: pointer;
		outline: none;
		transition: opacity 0.2s;
	}

	.live {
		cursor: grab;
	}

	.live:active {
		cursor: grabbing;
	}

	.pale {
		opacity: 0.25;
	}

	.heading {
		fill: var(--type);
		font: 900 44px Archivo, sans-serif;
		letter-spacing: -0.05em;
	}

	.gone {
		opacity: 0;
		pointer-events: none;
	}

	.ring {
		fill: none;
		stroke: #000;
		stroke-width: 0;
		stroke-linejoin: round;
	}

	[aria-pressed='true'] .ring {
		stroke-width: 12;
	}

	g:focus-visible .ring {
		stroke-width: 12;
		stroke-dasharray: 9 7;
	}

	@media (max-width: 899px), (max-height: 500px) and (pointer: coarse) {
		/* One finger moves a sticker, and two still zoom the page. */
		svg:not(.alone) {
			touch-action: pinch-zoom;
			-webkit-tap-highlight-color: transparent;
			-webkit-touch-callout: none;
		}

		/* The page is made with the wide sheet in it. Hide that until the phone's own is laid out, but not for long. */
		.waiting svg {
			opacity: 0;
			animation: show 0s 2s forwards;
		}
	}

	@keyframes show {
		to {
			opacity: 1;
		}
	}
</style>
