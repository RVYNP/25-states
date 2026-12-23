<script lang="ts">
	import { paint } from '#lib/colours.ts';
	import { margin, points } from '#lib/format.ts';
	import { matches, type Rule } from '#lib/rules.ts';
	import type { Sticker } from '#lib/stickers.ts';
	import type { District } from '#lib/types.ts';
	import PortraitTile, { type Portrait } from './Portrait.svelte';

	let {
		sticker,
		rule,
		portraits,
		brief,
		onclose,
		element = $bindable()
	}: {
		sticker: Sticker;
		rule: Rule;
		/** By district. Empty when they could not be loaded. */
		portraits: Record<string, Portrait>;
		/** The filters are open. It goes without portraits on a wide window, and out of sight on a compact page. */
		brief: boolean;
		onclose: () => void;
		element?: HTMLElement | null;
	} = $props();

	/** The winner, in a state with one */
	const only = $derived(sticker.districts.length === 1 ? sticker.districts[0] : null);
	const shapes = $derived(sticker.districts.some((d) => portraits[d.id]?.kind === 'district'));
	/** The photos shown, with one line for each credit. A Creative Commons credit names its licence, which is linked. */
	const credits = $derived.by(() => {
		const lines = new Map<string, { by: string; licence: string; deed?: string; rest: string; people: { name: string; page: string }[] }>();
		for (const d of sticker.districts) {
			const p = portraits[d.id];
			if (p?.kind !== 'photo') continue;
			const key = p.credit + p.licence;
			if (!lines.has(key)) {
				const [licence, note] = p.licence.split(/ \((.*)\)$/);
				const credit = p.credit.replace(/^Photo: /, '');
				const at = credit.indexOf(licence);
				lines.set(key, {
					by: at < 0 ? `${credit}. ` : credit.slice(0, at),
					licence,
					deed: note?.startsWith('https:') ? note : undefined,
					rest: at < 0 ? '' : credit.slice(at + licence.length),
					people: []
				});
			}
			lines.get(key)!.people.push({ name: d.winnerName, page: p.page });
		}
		return [...lines.values()];
	});
	let heading: HTMLHeadingElement;

	/** Move the keyboard, and a screen reader, to the state's name. */
	export const focus = () => heading.focus({ preventScroll: true });
</script>

{#snippet who(d: District)}
	<span>
		<!-- Keeps "II" on the line of the surname -->
		<b>{d.winnerName.replace(/ (?=II$)/, '\u00a0')}</b>
		<span>{d.id}</span>
	</span>
{/snippet}

<section
	bind:this={element}
	class={{ brief }}
	aria-labelledby="state-name"
	style:background={paint(sticker.fill)}
	style:--text={sticker.fill === '#000000' ? '#fff' : 'var(--dark)'}
	style:--ink={paint(sticker.ink)}
>
	<header>
		<h2 id="state-name" tabindex="-1" bind:this={heading}>{sticker.name}</h2>
		<button onclick={onclose}>Close</button>
	</header>
	{#if only}
		{@render one(only)}
	{:else}
		<table>
			<thead>
				<tr><th>Winner</th><th>2024</th><th>2026</th><th>Move</th></tr>
			</thead>
			<tbody>
				{#each sticker.districts as d (d.id)}
					<tr class={{ out: !matches(rule, d) }}>
						<td>
							<div class="who">
								{#if portraits[d.id]}<PortraitTile portrait={portraits[d.id]} name={d.winnerName} />{/if}
								{@render who(d)}
							</div>
						</td>
						<td>{margin(d.pres24)}</td>
						<td>{margin(d.house26)}</td>
						<td>{points(d.shift)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{/if}
	{#if shapes}<p>A shape is the district, where there is no photo yet.</p>{/if}
	{#if credits.length > 2}
		<details>
			<summary>Photo credits</summary>
			{@render credited()}
		</details>
	{:else if credits.length}
		{@render credited()}
	{/if}
</section>

{#snippet credited()}
	<p>
		{#each credits as { by, licence, deed, rest, people } (people[0].name)}
			{people.length === 1 ? 'Photo of' : 'Photos of'}
			{#each people as { name, page }, i (name)}
				{i ? (i === people.length - 1 ? ' and ' : ', ') : ' '}<a href={page}>{name}</a>{/each}:
			{by}{#if deed}<a href={deed}>{licence}</a>{:else}{licence}{/if}{rest}.{' '}
		{/each}
	</p>
{/snippet}

{#snippet one(d: District)}
	<div class={['one', { out: !matches(rule, d) }]}>
		{#if portraits[d.id]}<PortraitTile portrait={portraits[d.id]} name={d.winnerName} lead />{/if}
		<div class="facts">
			{@render who(d)}
			<dl>
				<div class="move"><dt>Move</dt><dd><strong>{points(d.shift)}</strong> points</dd></div>
				<div><dt>2024</dt><dd>{margin(d.pres24)}</dd></div>
				<div><dt>2026</dt><dd>{margin(d.house26)}</dd></div>
			</dl>
		</div>
	</div>
{/snippet}

<style>
	section {
		position: relative;
		flex: 0 1 auto;
		min-height: 0;
		overflow-y: auto;
		/* Leaves 336px inside the panel, the widest a portrait gets */
		padding: 0 12px 0.75rem;
		border: 4px solid #fff;
		border-radius: calc(var(--round) + 5px);
		color: var(--text);
		font-size: 0.875rem;
		font-variant-numeric: tabular-nums;
	}

	section :focus-visible {
		outline-color: var(--text);
	}

	header {
		position: sticky;
		top: 0;
		z-index: 1;
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		padding: 0.65rem 0 0.4rem;
		background: inherit;
	}

	h2 {
		color: var(--ink);
		font-size: 1.875rem;
		font-weight: 700;
		letter-spacing: -0.045em;
	}

	button {
		margin-right: -0.4rem;
		padding: 0.4rem;
		border: 0;
		background: none;
		color: inherit;
		font-size: 1rem;
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}

	a {
		color: inherit;
	}

	b {
		display: block;
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.08;
		letter-spacing: -0.02em;
	}

	.who {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}

	table {
		width: 100%;
		border-collapse: collapse;
	}

	th {
		font-weight: 400;
	}

	th,
	td {
		padding: 0 0 4px 0.45rem;
		text-align: right;
		white-space: nowrap;
	}

	:is(th, td):first-child {
		width: 100%;
		padding-left: 0;
		text-align: left;
		white-space: normal;
	}

	tr:last-child td {
		padding-bottom: 0;
	}

	.one {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem 14px;
	}

	.facts {
		flex: 1 1 9rem;
	}

	.one b {
		font-size: 1.25rem;
		letter-spacing: -0.03em;
	}

	dl {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 0.5rem 1.25rem;
		margin: 0.6rem 0 0;
	}

	dt {
		font-weight: 400;
	}

	dd {
		margin: 0;
	}

	.move {
		margin-right: auto;
	}

	strong {
		margin-right: 0.08em;
		font-size: 3.25rem;
		font-weight: 700;
		line-height: 0.95;
		letter-spacing: -0.065em;
	}

	p,
	details {
		margin-top: 0.6rem;
		font-size: 0.8125rem;
		font-weight: 400;
	}

	p + p,
	p + details,
	summary + p {
		margin-top: 0.25rem;
	}

	summary {
		width: fit-content;
		cursor: pointer;
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}

	.out {
		opacity: 0.45;
	}

	/* Without portraits, three rows and more fit above the filters. */
	@media (min-width: 900px) and ((min-height: 501px) or (not (pointer: coarse))) {
		.brief :is(.one, .who) > :global(:not(:last-child)) {
			display: none;
		}
	}

	/* The same rule as in the page. The card is a panel over the foot of the table, and above the bar. */
	@media (max-width: 899px), (max-height: 500px) and (pointer: coarse) {
		section {
			position: absolute;
			inset: auto var(--right) calc(var(--foot) + var(--bar) + 0.5rem) var(--left);
			z-index: 2;
			max-height: 46dvh;
			overscroll-behavior: contain;
		}

		button {
			min-width: 2.75rem;
			min-height: 2.75rem;
			margin-block: -0.4rem;
		}

		/* The figure stays beside the portrait. */
		.facts {
			flex-basis: 7rem;
		}

		@media (max-width: 380px), (max-width: 700px) and (max-height: 500px) {
			.one {
				column-gap: 10px;
			}

			strong {
				font-size: 2.4rem;
			}
		}

		/* The filters are open in its place. */
		.brief {
			visibility: hidden;
		}

		/* Beside the table on a phone on its side */
		@media (max-height: 500px) and (min-width: 560px) {
			section {
				top: var(--top);
				bottom: auto;
				left: auto;
				width: var(--panel);
				max-height: calc(100% - var(--top) - var(--foot) - var(--bar) - 0.5rem);
			}
		}
	}
</style>
