<script lang="ts">
	import '@fontsource-variable/geist';
	import { onMount, tick } from 'svelte';
	import { crossovers } from '#lib/crossovers.ts';
	import { points } from '#lib/format.ts';
	import { stickers, type Sticker } from '#lib/stickers.ts';

	let { onclose, still }: { onclose: () => void; /** Reduced motion */ still: boolean } = $props();

	const LAST = 3;
	const TIME = 240;
	const FADE = 300;
	/** The ends of the scale, in points. Democratic margins are positive. */
	const FROM = -26;
	const TO = 9;
	/** A bump on the scale every five points, as on the page's slider */
	const BUMPS = [-20, -15, -10, -5, 5];

	/** Width and height of a sticker, which is centred on 0,0 */
	function measure(s: Sticker) {
		const n = s.outline.match(/-?[\d.]+/g)!.map(Number);
		const reach = (odd: number) => 2 * Math.max(...n.filter((_, i) => i % 2 === odd).map(Math.abs));
		return { w: reach(0), h: reach(1) };
	}

	/** The page has the same clip paths, so these need names of their own. */
	const art = (s: Sticker) => s.art.replaceAll('cut-', 'intro-cut-');
	const box = ({ w, h }: { w: number; h: number }) => `${-w / 2} ${-h / 2} ${w} ${h}`;
	const at = (m: number) => `${((m - FROM) / (TO - FROM)) * 100}%`;

	const tn = stickers.find((s) => s.state === 'TN')!;
	const nc = stickers.find((s) => s.state === 'NC')!;
	const small = measure(tn);
	const large = measure(nc);
	const district = tn.districts[0];
	const shift = district.shift;
	const winner = district.winnerName.split(' ').at(-1);
	/** The district's line on the sticker, which screen 2 prints larger */
	const plain = art(tn).replace(`${district.id} ${points(shift)}`, district.id);
	/** The marker moves in tenths of a point. */
	const END = Math.round(shift * 10);

	let dialog: HTMLDialogElement;
	let stage: HTMLDivElement;
	let sticker: SVGSVGElement;
	let heading: HTMLHeadingElement | undefined = $state();
	let slot: HTMLDivElement | undefined = $state();
	let screen = $state(1);
	let step = $state(0);
	let said = $state('');
	let raf = 0;
	let leaving = false;

	const moved = $derived((step / END) * shift);
	const margin = $derived(district.pres24 + moved);
	const lead = $derived(
		points(margin) === '0.0' ? 'even' : margin < 0 ? `Trump by ${points(margin)}` : `${winner} by ${points(margin)}`
	);

	/** Lay the sticker over the slot the current screen keeps for it. */
	function place(animate: boolean) {
		if (!slot) return;
		const to = slot.getBoundingClientRect();
		const from = stage.getBoundingClientRect();
		const next = `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / sticker.clientWidth})`;
		if (sticker.dataset.at === next) return;
		sticker.dataset.at = next;
		sticker.style.transition = animate && !still ? '' : 'none';
		sticker.style.transform = next;
	}

	async function go(to: number) {
		if (to > LAST) return leave();
		if (to < 1 || leaving) return;
		cancelAnimationFrame(raf);
		// The reader brings the marker from 2024 to 2026, or goes on without.
		step = to === 2 && screen === 1 ? 0 : END;
		said = '';
		screen = to;
		await tick();
		place(true);
		heading?.focus({ preventScroll: true });
		dialog.scrollTop = 0;
	}

	/** Uncover the page with a plain fade, so its colour does not flash in. */
	async function leave() {
		if (leaving) return;
		leaving = true;
		const el = dialog;
		if (!still) await el.animate({ opacity: [1, 0] }, { duration: FADE, fill: 'forwards' }).finished;
		el.close();
	}

	/** Take the marker to one of the two results. */
	function run(to: number) {
		cancelAnimationFrame(raf);
		const from = step;
		const start = performance.now();
		const frame = (now: number) => {
			const t = still ? 1 : Math.min(1, Math.max(0, now - start) / TIME);
			step = Math.round(from + (to - from) * (1 - (1 - t) ** 3));
			if (t < 1) raf = requestAnimationFrame(frame);
			else said = `${points(moved)} points toward Democrats, ${lead}`;
		};
		frame(start);
	}

	/** A tenth of a point is too fine for the arrow keys, so they move a whole one. */
	function key(e: KeyboardEvent) {
		const by = { ArrowRight: 10, ArrowUp: 10, ArrowLeft: -10, ArrowDown: -10 }[e.key];
		if (!by) return;
		e.preventDefault();
		cancelAnimationFrame(raf);
		step = Math.min(END, Math.max(0, step + by));
	}

	onMount(() => {
		const watch = new ResizeObserver(() => place(false));
		dialog.showModal();
		heading?.focus();
		watch.observe(stage);
		$effect(() => {
			if (!slot) return;
			const el = slot;
			watch.observe(el);
			return () => watch.unobserve(el);
		});
		return () => {
			watch.disconnect();
			cancelAnimationFrame(raf);
		};
	});
</script>

<dialog
	bind:this={dialog}
	{onclose}
	oncancel={(e) => {
		e.preventDefault();
		leave();
	}}
	aria-labelledby="intro-heading"
>
	<div class="stage" bind:this={stage}>
		{#if screen === 1}
			<div class="slot" bind:this={slot}></div>
			<h2 id="intro-heading" tabindex="-1" aria-describedby="intro-copy" bind:this={heading}>This sticker is {tn.name}</h2>
			<div id="intro-copy">
				<p>Its 4th district voted for Trump in 2024, then elected a Democrat to the House in 2026.</p>
				<p class="quiet">{crossovers.length} districts did this. Each of their {stickers.length} states has a sticker.</p>
			</div>
		{:else if screen === 2}
			<div class="slot" bind:this={slot}></div>
			<h2 class={['named', { still, waiting: step === 0 }]} id="intro-heading" tabindex="-1" aria-describedby="intro-copy" bind:this={heading}>
				<span class="sr">{points(shift)}.</span> Points it moved toward Democrats
			</h2>
			<div class="scale">
				<p style:left={at(district.pres24)}>2024 president<br />Trump by {points(district.pres24)}</p>
				<p class="end" style:right="calc(100% - {at(district.house26)})">2026 House<br />{winner} by {points(district.house26)}</p>
				<div class="track">
					<div class="bar" style:left={at(district.pres24)} style:width="{(moved / (TO - FROM)) * 100}%"></div>
					{#each BUMPS as m (m)}<i style:left={at(m)}></i>{/each}
					<i class="even" style:left={at(0)}></i>
					<input
						type="range"
						min="0"
						max={END}
						aria-label="Margin, from the 2024 result to the 2026 result"
						aria-valuetext="{lead}, {points(moved)} points toward Democrats"
						style:left={at(district.pres24)}
						style:width="calc({(shift / (TO - FROM)) * 100}% + var(--thumb))"
						bind:value={step}
						onpointerdown={() => cancelAnimationFrame(raf)}
						onkeydown={key}
					/>
					<div class={['marker', { still, done: step === END }]} style:left={at(margin)}></div>
					{#if step === 0}<b class="hint" aria-hidden="true" style:left={at(margin)}>Drag to 2026</b>{/if}
				</div>
				<div class="ticks" aria-hidden="true">
					{#each [-20, -10, 0, 5] as m (m)}<span style:left={at(m)}>{m === 0 ? 'Even' : Math.abs(m)}</span>{/each}
				</div>
			</div>
			<div class={['words', { still, waiting: step === 0 }]}>
				<div id="intro-copy">
					<p>From Trump by {points(district.pres24)} to {district.winnerName}, a Democrat, by {points(district.house26)}.</p>
					<p class="quiet">The two contests had different candidates and voters.</p>
				</div>
				<button class="move" onclick={() => run(step === END ? 0 : END)}>{step === END ? 'Back to 2024' : 'Move to 2026'}</button>
			</div>
		{:else}
			<div class="pair" style:--w={small.w + large.w} style:--wide={large.w} style:--tall={large.h}>
				<figure style:--n={small.w}>
					<div class="slot" bind:this={slot}></div>
					<figcaption>{tn.name}, {tn.districts.length} district</figcaption>
				</figure>
				<figure class={['other', { still }]} style:--n={large.w}>
					<svg viewBox={box(large)} aria-hidden="true">
						<!-- Our own build output, from scripts/build-stickers.py -->
						{@html art(nc)}
					</svg>
					<figcaption>{nc.name}, {nc.districts.length} districts</figcaption>
				</figure>
			</div>
			<h2 id="intro-heading" tabindex="-1" aria-describedby="intro-copy" bind:this={heading}>A bigger sticker has more districts</h2>
			<div id="intro-copy">
				<p>Drag one, or throw it.</p>
				<p class="quiet">Select one to see its districts. Arrange them as a map, or pick out districts with the filters.</p>
			</div>
		{/if}

		<nav aria-label="Introduction">
			<button class="next" onclick={() => go(screen + 1)}>{screen < LAST ? 'Next' : `See all ${stickers.length} stickers`}</button>
			{#if screen > 1}<button onclick={() => go(screen - 1)}>Back</button>{/if}
			{#if screen < LAST}<button onclick={leave}>Skip</button>{/if}
			<span>{screen} of {LAST}</span>
		</nav>

		<svg
			class={['sticker', { still, isolated: screen === 2, waiting: step === 0 }]}
			bind:this={sticker}
			viewBox={box(small)}
			style:aspect-ratio={small.w / small.h}
			aria-hidden="true"
		>
			{@html screen === LAST ? art(tn) : plain}
			<g class="figure" fill={tn.ink}>
				<text x="-94" y="20" font-size="18">{district.id}</text>
				<text class="count" x="-47" y="20" font-size="57" letter-spacing="-1.7">{points(moved)}</text>
			</g>
		</svg>
		<p class="sr" role="status">{said}</p>
	</div>
</dialog>

<style>
	:global(html:has(dialog[open] > .stage)) {
		overflow: hidden;
	}

	dialog {
		width: 100%;
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		overflow: hidden auto;
		overscroll-behavior: contain;
		background: var(--desk);
		color: #000;
		font: 500 1.5rem/1.3 'Geist Variable', system-ui, sans-serif;
		font-variant-numeric: tabular-nums;
	}

	dialog::backdrop {
		background: none;
	}

	.stage {
		--pad: clamp(1rem, 2.8vw, 2.5rem);
		--ratio: 3.664;
		/* The sticker keeps its top left corner on every screen, and its size on the first two. */
		--wide-slot: min(100vw - 2 * var(--pad), 31dvh * var(--ratio));
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
		padding: var(--pad);
	}

	.slot {
		flex: none;
		width: var(--wide-slot);
		aspect-ratio: var(--ratio);
	}

	.sticker {
		position: absolute;
		top: 0;
		left: 0;
		width: 1000px;
		overflow: visible;
		pointer-events: none;
		transform-origin: 0 0;
		transition: transform 0.24s cubic-bezier(0.3, 0, 0.1, 1);
	}

	/* On screen 2 the district and its figure stand alone on the sticker. */
	.figure {
		font-family: 'Archivo Narrow', sans-serif;
		font-weight: 700;
		opacity: 0;
	}

	.sticker :global(> text),
	.sticker :global([data-bleed]),
	.figure {
		transition: opacity 0.2s;
	}

	.sticker.still :global(*) {
		transition: none;
	}

	.isolated .figure {
		opacity: 1;
	}

	/* Until the marker moves there is no figure, only the room for it. */
	.count {
		transition: opacity 0.2s;
	}

	.waiting .count {
		opacity: 0;
	}

	.isolated :global(> text),
	.isolated :global([data-bleed]) {
		opacity: 0;
	}

	h2 {
		margin: clamp(1.25rem, 4dvh, 2.25rem) 0 0.6rem -0.05em;
		font-size: 3.25rem;
		font-weight: 750;
		line-height: 1.02;
		letter-spacing: -0.045em;
		outline: none;
	}

	.quiet {
		margin-top: 0.35rem;
		font-size: 1.25rem;
		font-weight: 400;
	}

	nav {
		position: sticky;
		bottom: 0;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-top: auto;
		padding-top: 1rem;
		background: var(--desk);
		font-size: 1.125rem;
		font-weight: 400;
	}

	nav span {
		padding: 0 0.75rem;
		white-space: nowrap;
	}

	button {
		min-height: 2.75rem;
		padding: 0 0.75rem;
		border: 0;
		border-radius: var(--round);
		background: none;
		white-space: nowrap;
		touch-action: manipulation;
	}

	.next {
		min-width: 10rem;
		min-height: 3.5rem;
		margin-right: 0.75rem;
		padding: 0 1.5rem;
		background: #000;
		color: #fff;
		font-size: 1.25rem;
		font-weight: 600;
	}

	:focus-visible {
		outline-color: #000;
		outline-offset: 3px;
	}

	.words {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
		column-gap: 2rem;
		width: var(--wide-slot);
	}

	/* The scale comes after the heading for the keyboard, and sits under the sticker to the eye. */
	.slot:has(~ .scale) {
		order: -2;
	}

	.scale {
		order: -1;
	}

	.named {
		margin-top: clamp(1rem, 3dvh, 1.75rem);
	}

	/* What the figure means can wait until there is one. Still above 5:1 on the desk. */
	.named,
	.words > :not(.move) {
		transition: opacity 0.2s;
	}

	.named.waiting,
	.words.waiting > :not(.move) {
		opacity: 0.6;
	}

	.named.still,
	.words.still > * {
		transition: none;
	}

	.move {
		background: #fff;
		font-size: 1.125rem;
		font-weight: 500;
	}

	.scale {
		--thumb: 72px;
		position: relative;
		width: var(--wide-slot);
		margin-top: clamp(1rem, 3dvh, 2rem);
		padding-top: 3.4rem;
		font-size: 1.125rem;
		font-weight: 400;
		line-height: 1.25;
	}

	.scale p {
		position: absolute;
		top: 0;
		white-space: nowrap;
	}

	.end {
		text-align: right;
	}

	/* The page's slider, in a lighter weight: a line with round ends and a bump every five points. */
	.track {
		position: relative;
		height: calc(var(--thumb) + 1rem);
	}

	.track::before,
	.bar,
	i {
		content: '';
		position: absolute;
		top: 50%;
		background: #000;
		translate: 0 -50%;
	}

	.track::before {
		width: 100%;
		height: 3px;
		border-radius: 2px;
	}

	.bar {
		height: 10px;
		border-radius: 5px;
	}

	i {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		translate: -50% -50%;
	}

	.even {
		width: 5px;
		height: calc(var(--thumb) * 0.75);
		border-radius: 2.5px;
	}

	/* The control is wider than the distance by one thumb, so the thumb's centre is on the value at both ends. */
	input {
		position: absolute;
		z-index: 1;
		appearance: none;
		height: 100%;
		margin: 0 0 0 calc(var(--thumb) / -2);
		background: none;
		opacity: 0;
		cursor: grab;
		touch-action: pan-y;
	}

	input:active {
		cursor: grabbing;
	}

	input::-webkit-slider-thumb {
		appearance: none;
		width: var(--thumb);
		height: var(--thumb);
	}

	input::-moz-range-thumb {
		width: var(--thumb);
		height: var(--thumb);
		border: 0;
	}

	/* The marker is the thing to look at until it arrives. Then it steps back for the figure. */
	.marker {
		position: absolute;
		top: 50%;
		width: calc(var(--thumb) - 4px);
		height: calc(var(--thumb) - 4px);
		border: 5px solid #fff;
		border-radius: 50%;
		background: #000;
		translate: -50% -50%;
		pointer-events: none;
		transition: scale 0.2s;
	}

	.marker.done {
		scale: 0.55;
	}

	.marker.still {
		transition: none;
	}

	input:focus-visible + .marker {
		outline: 4px solid #000;
		outline-offset: 1px;
	}

	.hint {
		position: absolute;
		bottom: calc(50% + 0.55rem);
		padding-left: 3rem;
		font-size: 2.25rem;
		font-weight: 700;
		line-height: 1;
		letter-spacing: -0.03em;
		white-space: nowrap;
		pointer-events: none;
	}

	.ticks {
		position: relative;
		height: 1.4rem;
		margin-top: -0.6rem;
	}

	.ticks span {
		position: absolute;
		translate: -50%;
	}

	.pair {
		--u: min((100vw - 2 * var(--pad) - 3rem) / var(--w), 40dvh / var(--tall));
		display: flex;
		align-items: start;
		gap: 3rem;
	}

	figure {
		width: calc(var(--n) * var(--u));
		margin: 0;
	}

	figure .slot,
	figure svg {
		display: block;
		width: 100%;
		overflow: visible;
	}

	figcaption {
		margin-top: 0.5rem;
		font-size: 1.125rem;
		font-weight: 400;
		white-space: nowrap;
	}

	.other:not(.still) {
		animation: arrive 0.2s;
	}

	@keyframes arrive {
		from {
			opacity: 0;
		}
	}

	@media (max-width: 760px) {
		dialog {
			font-size: 1.1875rem;
		}

		h2 {
			font-size: 2.1rem;
		}

		#intro-copy p {
			text-wrap: balance;
		}

		.quiet {
			font-size: 1.0625rem;
		}

		.stage {
			/* Taller phones start the sticker lower, nearer the middle. */
			padding-top: clamp(1rem, (100dvh - 600px) * 0.4, 6rem);
			padding-bottom: 0;
		}

		.words {
			grid-template-columns: minmax(0, 1fr);
			width: auto;
		}

		.move {
			justify-self: start;
			margin-top: 0.75rem;
		}

		.scale {
			--thumb: 56px;
			padding-top: 2.6rem;
			font-size: 1rem;
		}

		.hint {
			padding-left: 2.2rem;
			font-size: 1.5rem;
		}

		figcaption {
			font-size: 1rem;
		}

		nav {
			gap: 0;
			font-size: 1rem;
			padding-bottom: max(1rem, env(safe-area-inset-bottom));
		}

		nav span {
			margin-left: auto;
			padding-right: 0;
		}

		.next {
			min-width: 8rem;
			margin-right: 0.5rem;
			padding: 0 1.1rem;
			font-size: 1.125rem;
		}

		.pair {
			--u: calc((100vw - 2 * var(--pad)) / var(--wide));
			flex-direction: column;
			gap: 1.25rem;
		}
	}

	/* A phone on its side. What the figure means goes beside the scale, and the pair is smaller. */
	@media (max-height: 500px) and (max-width: 899px) and (min-width: 560px), (max-height: 500px) and (min-width: 560px) and (pointer: coarse) {
		.stage {
			padding: 1rem max(1.25rem, env(safe-area-inset-right)) 0 max(1.25rem, env(safe-area-inset-left));
		}

		.stage:has(.scale) {
			--wide-slot: min(52vw, 31dvh * var(--ratio));
			display: grid;
			grid-template: auto auto 1fr / var(--wide-slot) minmax(0, 1fr);
			column-gap: 1.75rem;
		}

		.stage:has(.scale) nav {
			grid-column: 1 / -1;
			align-self: end;
		}

		.scale {
			--thumb: 56px;
			margin-top: 0.75rem;
			padding-top: 2.6rem;
			font-size: 1rem;
		}

		.hint {
			padding-left: 2.2rem;
			font-size: 1.5rem;
		}

		h2 {
			margin-block: 0.9rem 0.4rem;
			font-size: 2rem;
		}

		.stage > .slot,
		.stage > .scale {
			grid-column: 1;
		}

		.named,
		.words {
			grid-column: 2;
		}

		.named,
		.slot:has(~ .scale) {
			grid-row: 1;
		}

		.scale,
		.words {
			grid-row: 2;
		}

		.named {
			align-self: end;
		}

		#intro-copy {
			font-size: 1.125rem;
		}

		.quiet {
			margin-top: 0.2rem;
			font-size: 1rem;
		}

		.words {
			grid-template-columns: minmax(0, 1fr);
			align-content: start;
			width: auto;
		}

		.move {
			justify-self: start;
			margin-top: 0.6rem;
		}

		.pair {
			--u: min((100vw - 6rem) / var(--w), 30dvh / var(--tall));
		}

		figcaption {
			margin-top: 0.3rem;
			font-size: 1rem;
		}

		.next {
			min-height: 3rem;
		}

		nav {
			padding-block: 0.5rem max(0.75rem, env(safe-area-inset-bottom));
		}
	}
</style>
