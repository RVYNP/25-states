<script lang="ts">
	import '@fontsource/archivo/latin-400.css';
	import '@fontsource/archivo/latin-600.css';
	import '@fontsource/archivo/latin-900.css';
	import '@fontsource/archivo-narrow/latin-700.css';
	import '@fontsource-variable/geist';
	import { onMount, tick } from 'svelte';
	import { replaceState } from '$app/navigation';
	import { crossovers } from '#lib/crossovers.ts';
	import { EVERYTHING, FACETS, isEverything, KEYS, type Rule } from '#lib/rules.ts';
	import { DEFAULT_SCHEME, SCHEME_CSS, SCHEME_NAMES, SCHEMES, type Scheme } from '#lib/colours.ts';
	import { isCompact, stickers, UNIT, type Arrangement, type Effect } from '#lib/stickers.ts';
	import Filters, { EFFECTS } from '#lib/components/Filters.svelte';
	import Ground from '#lib/components/Ground.svelte';
	import StickerTable from '#lib/components/StickerTable.svelte';
	import type { Portrait } from '#lib/components/Portrait.svelte';
	import StateCard from '#lib/components/StateCard.svelte';
	import StickerIntro from '#lib/components/StickerIntro.svelte';

	const KEY_HEIGHT = 40;
	const COLOURS = 'stickers-scheme';
	const ARRANGEMENTS: [Arrangement, string][] = [
		['sheet', 'Sheet'],
		['map', 'Map'],
		['move', 'Biggest move']
	];

	let arrangement: Arrangement = $state('sheet');
	let rule: Rule = $state({ ...EVERYTHING });
	let show: Effect = $state('highlight');
	let selected: string | null = $state(null);
	let loose = $state(false);
	/** Whether the filters are open. An open card closes them, and they come back as the reader left them. */
	let picking: boolean | null = $state(null);
	let usual = false;
	/** Whether the key and the notes are open. They and the filters take turns, so there is room for a card. */
	let reading = $state(false);
	/** One screen with a bar at its foot. The filters, the notes and a card are panels over the table, one at a time. */
	let compact = $state(false);
	let filters: HTMLElement | null = $state(null);
	let notes: HTMLElement | null = $state(null);
	let panel: HTMLElement | null = $state(null);
	const over = $derived(!compact ? null : picking ? filters : reading ? notes : selected ? panel : null);
	let scheme: Scheme = $state(DEFAULT_SCHEME);
	const nextScheme = $derived(SCHEME_NAMES[(SCHEME_NAMES.indexOf(scheme) + 1) % SCHEME_NAMES.length]);
	let unit = $state(0);
	/** One district in the key. On a phone's small table it is a square, or it would be a sliver. */
	const area = $derived(UNIT * unit * unit);
	const tall = $derived(compact ? Math.min(KEY_HEIGHT, Math.sqrt(area)) : KEY_HEIGHT);
	let table: StickerTable;
	let card: StateCard | undefined = $state();
	/** By district, from the first time a card opens. The card waits for them, so it opens at its full height. */
	let portraits: Record<string, Portrait> | null = $state.raw(null);
	/** Read out when a state opens without the keyboard moving to it */
	let said = $state('');
	const SEEN = 'stickers-intro-seen';
	let introducing = $state(false);
	let still = $state(false);
	let askBox: HTMLInputElement = $state()!;
	let request = $state('');
	/** Whether this host answers typed requests */
	let canAsk = $state(false);
	let asking = $state(false);
	let answer = $state('');

	const top = Math.floor(Math.max(...crossovers.map((d) => d.shift!)));
	const sticker = $derived(stickers.find((s) => s.state === selected));
	const title = `${stickers.length} states backed Trump somewhere, then elected a Democrat there`;

	/** The address carries the state and the filters, so a view can be shared. */
	function save() {
		const url = new URL(location.href);
		const set = (key: string, value: string, usual: string) =>
			value === usual ? url.searchParams.delete(key) : url.searchParams.set(key, value);
		set('state', selected ?? '', '');
		set('show', show, 'highlight');
		set('colours', scheme, DEFAULT_SCHEME);
		set('move', String(rule.move), '0');
		for (const k of KEYS) set(k, rule[k], 'any');
		replaceState(url, {});
	}

	async function loadPortraits() {
		if (portraits) return;
		const file = await import('#lib/data/portraits.json').catch(() => null);
		portraits = (file?.default ?? {}) as unknown as Record<string, Portrait>;
	}

	/** Open a state's card. From the keyboard, the focus goes with it. */
	async function open(state: string, byKey: boolean) {
		const { name, districts } = stickers.find((s) => s.state === state)!;
		selected = state;
		picking = reading = false;
		said = byKey ? '' : `${name} is open, with ${districts.length} ${districts.length === 1 ? 'district' : 'districts'}`;
		save();
		await loadPortraits();
		await tick();
		if (selected !== state) return;
		if (byKey) card!.focus();
	}

	function close() {
		const state = selected!;
		selected = null;
		picking = usual && !reading;
		said = '';
		save();
		table.focus(state);
	}

	function escape(e: KeyboardEvent) {
		if (e.key !== 'Escape' || introducing || e.isComposing) return;
		if (selected && picking) picking = false;
		else if (compact && reading) reading = false;
		else if (selected) close();
		else if (compact) picking = false;
	}

	/** A tap on the ground puts away the panel over the table. */
	function dismiss() {
		if (picking) picking = false;
		else if (reading) reading = false;
		else if (selected) close();
	}

	/** Fill in the filters from a sentence. A state named in it opens as well. */
	async function ask(e: SubmitEvent) {
		e.preventDefault();
		const text = request.trim();
		if (!text || asking) return;
		asking = true;
		answer = '';
		try {
			const response = await fetch('/api/ask', { method: 'POST', body: text });
			const found = await response.json();
			if (!response.ok) throw new Error(found.error);
			const named = stickers.find((s) => text.toLowerCase().includes(s.name.toLowerCase()));
			if (named) delete found.region;
			rule = { ...EVERYTHING, ...found, move: Number(found.move ?? 0) };
			if (isEverything(rule) && !named) answer = 'These filters do not cover that. Try margins, new members, redrawn lines or a region.';
			if (named) await open(named.state, false);
			else save();
		} catch {
			answer = 'That did not work. Try again, or use the filters above.';
		}
		asking = false;
	}

	function toggle() {
		picking = !picking;
		reading = false;
		if (!selected && !compact) usual = picking;
	}

	function read() {
		reading = !reading;
		picking = !reading && !selected && usual;
	}

	function recolour(to: Scheme) {
		scheme = to;
		localStorage.setItem(COLOURS, to);
		save();
	}

	$effect(() => {
		document.documentElement.dataset.scheme = scheme;
		return () => delete document.documentElement.dataset.scheme;
	});

	function introduced() {
		introducing = false;
		localStorage.setItem(SEEN, '1');
	}

	onMount(() => {
		if (import.meta.env.DEV) fetch('/api/ask').then((r) => (canAsk = r.status === 204), () => {});
		const query = new URL(location.href).searchParams;
		still = matchMedia('(prefers-reduced-motion: reduce)').matches;
		introducing = !localStorage.getItem(SEEN);
		compact = isCompact();
		usual = !compact;
		const state = query.get('state')?.toUpperCase();
		if (stickers.some((s) => s.state === state)) {
			selected = state!;
			loadPortraits();
		}
		picking = usual && !selected;
		const colours = query.get('colours') ?? localStorage.getItem(COLOURS);
		if (colours && Object.hasOwn(SCHEMES, colours)) scheme = colours as Scheme;
		const wanted = EFFECTS.find(([value]) => value === query.get('show'));
		if (wanted) show = wanted[0];
		const move = Number(query.get('move'));
		if (move > 0 && move <= top) rule.move = Math.floor(move);
		for (const k of KEYS) {
			const value = query.get(k);
			if (value && Object.hasOwn(FACETS[k].options, value)) rule[k] = value;
		}
	});
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content="A sticker for each state with a district that voted for Trump in 2024 and elected a Democrat in 2026." />
	<!-- Remove when the counts are final and the page is ready to be found. -->
	<meta name="robots" content="noindex" />
	<meta name="theme-color" content={SCHEMES[scheme].ground} />
	{@html `<style>${SCHEME_CSS}</style>`}
</svelte:head>

<svelte:window onkeydown={escape} onresize={() => (compact = isCompact())} />

<main class={['sheet', { opened: sticker && portraits, over }]}>
	<header>
		<h1>{stickers.length} states</h1>
		<p class="line">where districts Trump won elected Democrats</p>
		<div class="intro">
			{@render about()}
		</div>
	</header>

	<fieldset class="arrange">
		<legend class="sr">Arrange by</legend>
		{#if loose}
			<button class="link" onclick={() => table.tidy()}>Put them back</button>
		{:else}
			<span aria-hidden="true">Arrange by</span>
		{/if}
		{#each ARRANGEMENTS as [value, label] (value)}
			<label><input type="radio" name="arrangement" {value} bind:group={arrangement} disabled={show === 'separate' && !isEverything(rule)} />{label}</label>
		{/each}
	</fieldset>

	<div class="tools">
		<button class="link" aria-expanded={reading} aria-controls="notes" onclick={read}><span class="full">How to read this</span><span class="short">More</span></button>
		{@render colours('colours')}
	</div>

	<div class="notes" id="notes" hidden={!reading} bind:this={notes}>
		<div class="top">
			<h2>How to read this</h2>
			<button class="link" onclick={() => (reading = false)}>Close</button>
		</div>
		<div class="top">{@render colours('colours-here')}</div>
		<div class="top">
			{@render about()}
		</div>
		<div class="key">
			This area is one district
			<span style:width="{unit ? area / tall : 0}px" style:height="{tall}px"></span>
		</div>
		<p>
			Figures are the move toward Democrats in points of all votes, from the 2024 presidential margin on the 2026 lines to the
			2026 House margin. Each is rounded, so a move can be 0.1 off the margins beside it. Different candidates ran and
			different people voted.
		</p>
		<p>
			Results, checked on December 22, 2026: <a href="https://www.callthemap.com/results/data">Call the Map</a> (<a
				href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a
			>), <a href="https://civicapi.org">civicAPI</a>, state election offices. 2024 margins:
			<a href="https://the-db.co/presbycd">The Downballot</a>. Shapes: US Census Bureau. Photos: credited on each state's card.
		</p>
		<button class="link" onclick={() => (introducing = true)}>Watch the introduction again</button>
	</div>

	<div class="table">
		<StickerTable bind:this={table} {arrangement} {rule} {show} {selected} {over} closer={!picking && !reading} onground={dismiss} onselect={(s, byKey) => (s === selected ? close() : open(s, byKey))} bind:loose bind:unit />
	</div>

	<div class="slot">
		<p class="sr" role="status">{said}</p>
		{#if sticker && portraits}
			{#key sticker}<StateCard bind:this={card} bind:element={panel} {sticker} {rule} {portraits} brief={!!picking} onclose={close} />{/key}
		{/if}
	</div>

	<Filters bind:rule bind:show open={picking} ontoggle={toggle} bind:element={filters} {top} onchange={save}>
		{#if canAsk}
			<details ontoggle={(e) => e.currentTarget.open && askBox.focus()}>
				<summary>Or ask in your own words</summary>
				<form onsubmit={ask}>
					<input bind:this={askBox} aria-label="Ask for districts" type="text" maxlength="200" placeholder="close races a new member won" autocomplete="off" bind:value={request} />
					<button disabled={asking}>{asking ? 'Asking' : 'Ask'}</button>
					<p role="status">{answer || 'An AI model, Jev, reads this and sets the filters.'}</p>
				</form>
			</details>
		{/if}
	</Filters>
</main>

{#snippet about()}
	<p>One sticker for each state that had a district back Trump in 2024 and elect a Democrat in 2026.</p>
	<p class="hint">Select a sticker to see its districts.</p>
	<p>You can drag or throw them too.</p>
{/snippet}

{#snippet colours(name: string)}
	<div class="colours" role="group" aria-label="Colours">
		<button class="link" aria-label="Colours: change to {SCHEMES[nextScheme].label}" onclick={() => recolour(nextScheme)}>Colours</button>
		{#each SCHEME_NAMES as s (s)}
			<label title={SCHEMES[s].label}>
				<input type="radio" {name} value={s} aria-label={SCHEMES[s].label} checked={s === scheme} onchange={() => recolour(s)} />
				<i style:background={SCHEMES[s].ground} style:border-color={SCHEMES[s].tint}></i>
			</label>
		{/each}
	</div>
{/snippet}

<Ground watch={(seen) => table?.watch(seen)} />

{#if introducing}<StickerIntro onclose={introduced} {still} />{/if}

<style>
	:global(body:has(.sheet)) {
		padding: 0;
		background: var(--ground);
	}

	.sheet {
		--navy: var(--type);
		display: grid;
		grid-template: auto minmax(0, 1fr) repeat(4, auto) / minmax(0, 1fr) 23rem;
		grid-template-areas: 'table header' 'table slot' 'table notes' 'table arrange' 'table filters' 'table tools';
		column-gap: 1.5rem;
		height: 100dvh;
		min-height: 40rem;
		padding: 1.25rem;
		overflow: hidden;
		color: var(--type);
		font: 500 1rem/1.15 'Geist Variable', system-ui, sans-serif;
		letter-spacing: -0.015em;
	}

	header {
		grid-area: header;
	}

	.intro {
		letter-spacing: -0.03em;
	}

	/* The first thing to do, so the largest words after the title */
	.hint {
		margin: 0.75rem 0 0.1rem;
		font-size: 1.375rem;
		font-weight: 700;
		letter-spacing: -0.04em;
	}

	/* Only on a compact page */
	.line,
	.top,
	.short {
		display: none;
	}

	.table {
		grid-area: table;
		display: grid;
		min-width: 0;
		min-height: 0;
	}

	/* The controls stay at the foot of the window. A card fills what is left above them. */
	.slot {
		grid-area: slot;
		display: flex;
		flex-direction: column;
		min-height: 0;
	}

	h1 {
		margin: -0.1em 0 0.15em -0.03em;
		font-family: Archivo, sans-serif;
		font-size: 4.4rem;
		font-weight: 900;
		line-height: 1;
		letter-spacing: -0.138em;
		white-space: nowrap;
	}

	fieldset {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	/* Plain words on the ground. The one in use is a block of the same ink. */
	.arrange {
		grid-area: arrange;
		display: grid;
		/* The first option starts where the menu's options do: its padding, labels and gap make 6.1rem, less this gap. */
		grid-template-columns: calc(6.1rem - 4px) auto auto auto;
		align-items: center;
		column-gap: 4px;
		margin-block: 0.6rem 0.5rem;
	}

	.arrange label {
		position: relative;
		display: grid;
		place-items: center;
		min-height: 2.25rem;
		padding: 0 0.6rem;
		border-radius: var(--round);
		white-space: nowrap;
		cursor: pointer;
	}

	.arrange label:has(:checked) {
		background: var(--type);
		color: var(--ground);
	}

	:is(.arrange, .colours) input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}

	/* Two lines, no taller than the options beside it */
	.arrange .link {
		line-height: 1.05;
		text-align: left;
	}

	.arrange label:has(:disabled),
	.arrange :disabled {
		cursor: default;
	}

	.arrange label:has(:disabled) {
		opacity: 0.45;
	}

	:is(.arrange, .colours) label:has(:focus-visible) {
		outline: 3px solid var(--type);
		outline-offset: 2px;
	}

	summary {
		width: fit-content;
		padding: 0.4rem 0;
		cursor: pointer;
		list-style: none;
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	form {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 4px;
	}

	form p {
		grid-column: 1 / -1;
		font-size: 0.8125rem;
		font-weight: 400;
	}

	form input {
		min-width: 0;
		height: 2.5rem;
		padding: 0 0.6rem;
		border: 0;
		border-radius: var(--round);
		box-shadow: inset 0 0 0 2px var(--dark);
		background: #fff;
		color: var(--dark);
	}

	form input::placeholder {
		color: #6b6b6b;
	}

	form button {
		width: 4.5rem;
		border-radius: var(--round);
		background: var(--dark);
		color: #fff;
	}

	.key {
		justify-self: stretch;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.6rem;
		font-size: 1rem;
		font-weight: 500;
	}

	.key span {
		border-radius: var(--round);
		background: var(--type);
	}

	button {
		border: 0;
	}

	.tools {
		grid-area: tools;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		margin: 0.5rem 0 -0.5rem;
	}

	.link {
		min-height: 2.25rem;
		padding: 0;
		background: none;
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}

	.colours {
		display: flex;
		align-items: center;
		margin-right: -4px;
	}

	.colours .link {
		margin-right: 0.4rem;
	}

	.colours label {
		position: relative;
		display: grid;
		place-items: center;
		width: 26px;
		height: 2.25rem;
		cursor: pointer;
	}

	.colours i {
		width: 18px;
		height: 18px;
		border: 4px solid;
		border-radius: 50%;
	}

	.colours :checked + i {
		outline: 2px solid var(--type);
		outline-offset: 2px;
	}

	.notes {
		grid-area: notes;
		display: grid;
		justify-items: start;
		gap: 0.5rem;
		margin-top: 0.75rem;
		font-size: 0.8125rem;
		font-weight: 400;
	}

	.notes[hidden] {
		display: none;
	}

	@media (min-width: 900px) and ((min-height: 501px) or (not (pointer: coarse))) {
		.opened .intro {
			display: none;
		}
	}

	@media (max-height: 820px) and (min-width: 900px) and ((min-height: 501px) or (not (pointer: coarse))) {
		.sheet {
			padding-block: 1rem;
		}

		h1 {
			font-size: 3.4rem;
		}
	}

	/*
	 * A compact page is one screen: a line of heading, the whole table, and a bar at its foot. It scrolls only when the
	 * window is too low for that. Panels open over the table, which makes room for them (see StickerTable).
	 */
	@media (max-width: 899px), (max-height: 500px) and (pointer: coarse) {
		:global(html:has(.sheet)) {
			overscroll-behavior: none;
		}

		.sheet {
			--top: max(0.75rem, env(safe-area-inset-top));
			--right: max(0.5rem, env(safe-area-inset-right));
			--foot: max(0.5rem, env(safe-area-inset-bottom));
			--left: max(0.5rem, env(safe-area-inset-left));
			--bar: 3.5rem;
			position: relative;
			grid-template: auto minmax(0, 1fr) auto var(--bar) / minmax(0, 1fr);
			grid-template-areas: 'header' 'table' 'arrange' 'filters';
			column-gap: 0.5rem;
			min-height: 27rem;
			padding: var(--top) var(--right) var(--foot) var(--left);
			overflow: clip;
			touch-action: manipulation;
		}

		header,
		.tools,
		.arrange {
			transition:
				opacity 0.2s,
				visibility 0.2s;
		}

		/* The table takes the heading's place while a panel is open. */
		.over :is(header, .tools, .arrange) {
			opacity: 0;
			visibility: hidden;
		}

		header,
		.tools {
			margin-inline: 0.5rem;
		}

		h1 {
			font-size: 2.75rem;
		}

		.line {
			display: block;
			letter-spacing: -0.03em;
		}

		.intro,
		.tools .colours,
		.full {
			display: none;
		}

		.short {
			display: inline;
		}

		.link,
		.arrange label,
		.colours label,
		summary {
			min-height: 2.5rem;
		}

		summary {
			align-content: center;
		}

		.tools {
			grid-area: header;
			place-self: start end;
			margin-block: -0.4rem 0;
		}

		.tools .link {
			min-width: 2.75rem;
			text-align: right;
		}

		.table {
			margin-top: 0.5rem;
		}

		.slot {
			display: contents;
		}

		.arrange {
			grid-template-columns: auto auto auto 1fr;
			margin-block: 0.25rem 0.4rem;
		}

		.arrange > span {
			display: none;
		}

		.arrange .link {
			order: 1;
			justify-self: end;
			margin-right: 0.5rem;
		}

		/* A white sticker, like the menu */
		.notes {
			grid-area: auto;
			--type: var(--dark);
			--navy: var(--dark);
			position: absolute;
			inset: auto var(--right) var(--foot) var(--left);
			z-index: 3;
			max-height: 58dvh;
			margin: 0;
			padding: 0 0.875rem 0.875rem;
			overflow-y: auto;
			overscroll-behavior: contain;
			border-radius: calc(var(--round) + 5px);
			background: #fff;
			color: var(--dark);
		}

		.notes .top {
			display: block;
			justify-self: stretch;
			font-size: 1rem;
			font-weight: 500;
		}

		.notes .top:first-child {
			position: sticky;
			top: 0;
			z-index: 1;
			display: flex;
			align-items: center;
			justify-content: space-between;
			min-height: var(--bar);
			background: #fff;
		}

		.notes .hint {
			margin: 0.35rem 0 0;
			font: inherit;
			letter-spacing: inherit;
		}

		.notes h2 {
			font-size: 1.125rem;
			font-weight: 700;
			letter-spacing: -0.03em;
		}

		.colours {
			justify-content: space-between;
			margin: 0;
		}

		.colours label {
			width: 2.6rem;
		}

		.colours i {
			width: 24px;
			height: 24px;
			border-width: 5px;
		}

		/* On its side: the table on the left, and everything else in a column. */
		@media (max-height: 500px) and (min-width: 560px) {
			.sheet {
				--panel: min(22.75rem, 50vw);
				grid-template: auto auto minmax(0, 1fr) var(--bar) / minmax(0, 1fr) 13.5rem;
				grid-template-areas: 'table header' 'table arrange' 'table tools' 'table filters';
				min-height: 18rem;
			}

			.table {
				margin: 0;
			}

			.arrange {
				grid-template-columns: auto 1fr;
				justify-items: start;
				margin-top: 0.5rem;
			}

			.arrange label {
				grid-column: 1;
			}

			.arrange .link {
				grid-area: 1 / 2;
			}

			.tools {
				grid-area: tools;
				place-self: end start;
				margin: 0 0.6rem;
			}

			.tools .link {
				text-align: left;
			}

			.notes {
				left: auto;
				width: var(--panel);
				max-height: calc(100% - var(--top) - var(--foot));
			}
		}
	}
</style>
