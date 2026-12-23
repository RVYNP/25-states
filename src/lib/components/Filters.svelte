<script module lang="ts">
	import type { Effect } from '#lib/stickers.ts';

	export const EFFECTS: [Effect, string][] = [
		['highlight', 'Highlight'],
		['separate', 'Separate'],
		['only', 'Show only']
	];
</script>

<script lang="ts">
	import type { Snippet } from 'svelte';
	import { crossovers } from '#lib/crossovers.ts';
	import { choices, EVERYTHING, FACETS, isEverything, KEYS, matches, phrase, type FacetKey, type Rule } from '#lib/rules.ts';

	let {
		rule = $bindable(),
		show = $bindable(),
		open,
		ontoggle,
		element = $bindable(),
		top,
		onchange,
		children
	}: {
		rule: Rule;
		show: Effect;
		/** Null until the window's width is known: open on a wide one, a bar on a narrow one */
		open: boolean | null;
		ontoggle: () => void;
		element?: HTMLElement | null;
		/** The most points any district moved, rounded down */
		top: number;
		onchange: () => void;
		/** Another way to set the filters, under them */
		children?: Snippet;
	} = $props();

	/** Points between the bumps on the slider */
	const BUMP = 5;

	const idle = $derived(isEverything(rule));
	const picked = $derived(crossovers.filter((d) => matches(rule, d)));
	const states = $derived(new Set(picked.map((d) => d.state)).size);

	/** Press an option to pick it, and again to let it go. */
	function press(key: FacetKey, value: string) {
		rule[key] = rule[key] === value ? 'any' : value;
		onchange();
	}

	function clear() {
		rule = { ...EVERYTHING };
		onchange();
	}
</script>

<section aria-labelledby="pick" class={{ open, closed: open === false }} bind:this={element}>
	<div class="face">
		<header>
			<h2>
				<button class="fold" aria-expanded={open ?? true} aria-controls="filters" onclick={ontoggle}>
					<span id="pick">Pick out districts</span>
					<small>
						{#if idle}
							All {crossovers.length} districts
						{:else}
							{picked.length} of {crossovers.length}<span class="full">{' '}match, in {states} {states === 1 ? 'state' : 'states'}</span><span class="brief">: {phrase(rule)}</span>
						{/if}
					</small>
				</button>
			</h2>
			<button class="clear" onclick={clear} disabled={idle}>Clear</button>
			<i></i>
		</header>
		<p class="sr" role="status">{idle ? 'All' : `${picked.length} of`} {crossovers.length} districts</p>

		<div class="body" id="filters">
			<label class="slider">
				<span>Moved at least <b>{rule.move} {rule.move === 1 ? 'point' : 'points'}</b> toward Democrats</span>
				<span class="track" style:--top={top}>
					{#each { length: Math.floor(top / BUMP) } as _, i (i)}
						<i style:--at={(i + 1) * BUMP}></i>
					{/each}
					<input type="range" min="0" max={top} bind:value={rule.move} {onchange} />
				</span>
			</label>

			{#each KEYS as k (k)}
				<div class="row" role="group" aria-labelledby="facet-{k}">
					<span id="facet-{k}">{FACETS[k].label}</span>
					<div>
						{#each choices(k) as [value, o] (value)}
							<button aria-pressed={rule[k] === value} onclick={() => press(k, value)}>{o.label}</button>
						{/each}
					</div>
				</div>
			{/each}

			<fieldset class={['row', { idle }]} {onchange}>
				<legend class="sr">Matches</legend>
				<span aria-hidden="true">Matches</span>
				<div>
					{#each EFFECTS as [value, label] (value)}
						<label><input type="radio" name="show" {value} bind:group={show} />{label}</label>
					{/each}
				</div>
			</fieldset>

			{@render children?.()}
		</div>
	</div>
</section>

<style>
	section {
		grid-area: filters;
		min-width: 0;
		--label: 4.6rem;
		flex: none;
	}

	/* A white sticker. Its options are printed in the tint, and turn dark when pressed. */
	.face {
		/* Leaves the title, the first lines and the rows around it in place on a low window. */
		max-height: calc(max(100dvh, 40rem) - 17.5rem);
		overflow-y: auto;
		padding: 1rem;
		border-radius: calc(var(--round) + 5px);
		background: #fff;
		color: var(--dark);
	}

	section :focus-visible {
		outline-color: var(--dark);
	}

	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 6px;
		padding-top: 0.5rem;
	}

	header {
		position: relative;
		display: flex;
		align-items: center;
		gap: 6px;
		min-height: 2.75rem;
	}

	button {
		border: 0;
	}

	h2 {
		flex: 1;
		min-width: 0;
		font: inherit;
		letter-spacing: inherit;
	}

	/* The button is the whole bar. Clear sits on top of it. */
	.fold {
		display: grid;
		align-content: center;
		gap: 0.15rem;
		width: 100%;
		min-height: 2.5rem;
		padding: 0;
		background: none;
		text-align: left;
	}

	.fold::after {
		content: '';
		position: absolute;
		inset: -1rem -1rem -0.4rem;
		border-radius: var(--round);
	}

	.fold:focus-visible {
		outline: none;
	}

	.fold:focus-visible::after {
		outline: 3px solid var(--dark);
		outline-offset: -5px;
	}

	/* Smaller than the page's first instruction */
	#pick {
		font-size: 1.125rem;
		font-weight: 700;
		line-height: 1.1;
		letter-spacing: -0.03em;
	}

	small {
		font-size: 0.9375rem;
	}

	.clear {
		z-index: 1;
		height: 2.5rem;
		padding: 0 0.9rem;
		border-radius: var(--round);
		background: var(--dark);
		color: #fff;
	}

	/* It keeps its place, so nothing moves when a filter goes on. */
	.clear:disabled {
		visibility: hidden;
	}

	header i {
		flex: none;
		width: 0.7rem;
		height: 0.7rem;
		margin: 0.35rem 0.35rem 0 0.6rem;
		border: solid;
		border-width: 2px 0 0 2px;
		rotate: 45deg;
	}

	section:not(.closed) header i {
		margin-top: -0.35rem;
		rotate: 225deg;
	}

	.brief {
		display: none;
	}

	.closed .face {
		padding-block: 0.75rem;
	}

	.closed :is(.body, .full) {
		display: none;
	}

	.closed .brief {
		display: inline;
	}

	.row {
		display: grid;
		grid-template-columns: var(--label) 1fr;
		align-items: center;
		gap: 0.5rem;
		font-size: 0.875rem;
	}

	.row div {
		display: flex;
		gap: 4px;
	}

	.row :is(button, label) {
		position: relative;
		flex: 1 1 auto;
		min-height: 2.25rem;
		padding: 0 0.3rem;
		border-radius: var(--round);
		background: var(--tint);
		text-align: center;
		white-space: nowrap;
	}

	.row :is([aria-pressed='true'], label:has(:checked)) {
		background: var(--dark);
		color: #fff;
	}

	/* With no filter on, the way matches show is set but has nothing to show yet. */
	.row.idle label:has(:checked) {
		box-shadow: inset 0 0 0 2px var(--dark);
		background: #fff;
		color: var(--dark);
	}

	fieldset {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	.row label {
		display: grid;
		place-items: center;
		cursor: pointer;
	}

	.row input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: pointer;
	}

	.row label:has(:focus-visible) {
		outline: 3px solid var(--dark);
		outline-offset: 2px;
	}

	.slider {
		display: grid;
	}

	/* A line with round ends and a bump every five points. The thumb is 28px, so its middle stops 14px short. */
	.track {
		position: relative;
		display: block;
		height: 28px;
	}

	.track::before,
	.track i {
		content: '';
		position: absolute;
		top: 50%;
		background: var(--dark);
		translate: 0 -50%;
	}

	.track::before {
		inset-inline: 0;
		height: 2px;
		border-radius: 1px;
	}

	.track i {
		left: calc(14px + (100% - 28px) * var(--at) / var(--top));
		width: 8px;
		height: 8px;
		border-radius: 50%;
		translate: -50% -50%;
	}

	b {
		font-weight: 700;
	}

	.slider input {
		appearance: none;
		position: relative;
		width: 100%;
		height: 28px;
		margin: 0;
		background: none;
		cursor: pointer;
	}

	.slider input::-webkit-slider-thumb {
		appearance: none;
		width: 28px;
		height: 28px;
		border: 3px solid var(--dark);
		border-radius: 50%;
		background: var(--tint);
	}

	.slider input::-moz-range-thumb {
		width: 22px;
		height: 22px;
		border: 3px solid var(--dark);
		border-radius: 50%;
		background: var(--tint);
	}

	/* On a short laptop window a card needs the room. */
	@media (min-width: 900px) and (max-height: 820px) {
		.face {
			padding: 0.75rem 1rem;
		}

		.body {
			gap: 4px;
			padding-top: 0.25rem;
		}

		.row :is(button, label) {
			min-height: 2.1rem;
		}
	}

	/* The same rule as in the page. The menu is a bar at its foot, and grows into a panel over the table. */
	@media (max-width: 899px), (max-height: 500px) and (pointer: coarse) {
		section.open {
			grid-area: auto;
			position: absolute;
			inset: auto var(--right) var(--foot) var(--left);
			z-index: 3;
		}

		.face,
		.closed .face {
			max-height: 60dvh;
			padding: 0 0.875rem;
			overscroll-behavior: contain;
		}

		.open .face {
			padding-bottom: 0.875rem;
		}

		.open header {
			position: sticky;
			top: 0;
			z-index: 2;
			background: #fff;
		}

		.body {
			gap: 4px;
			padding-top: 0;
		}

		header {
			height: var(--bar);
		}

		.fold::after {
			inset: 0 -0.875rem;
		}

		small {
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}

		/* Beside the table on a phone on its side */
		@media (max-height: 500px) and (min-width: 560px) {
			section.open {
				left: auto;
				width: var(--panel);
			}

			/* The bar is as wide as a card above it. */
			:global(.opened) > section:not(.open) {
				grid-area: auto;
				position: absolute;
				right: var(--right);
				bottom: var(--foot);
				width: var(--panel);
			}

			.open header {
				height: 2.75rem;
			}

			/* A narrow bar has no room for this. It is in the open menu. */
			.closed .clear {
				display: none;
			}

			.face,
			.closed .face {
				max-height: calc(100dvh - var(--top) - var(--foot));
			}
		}

		section:not(.open) :is(.body, .full) {
			display: none;
		}

		section:not(.open) .brief {
			display: inline;
		}

		.row :is(button, label) {
			min-height: 2.5rem;
		}

		.row div {
			flex-wrap: wrap;
		}

		@media (max-width: 380px) {
			.row {
				gap: 0.35rem;
			}

			.row :is(button, label) {
				padding: 0 0.2rem;
			}
		}

		.track,
		.slider input {
			height: 2.5rem;
		}

		/* The line has room of its own above it. */
		.track {
			margin-top: -0.35rem;
		}
	}
</style>
