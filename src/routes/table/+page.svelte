<!--
	Only the table, to put inside another page with an iframe. It tells that page when the stickers are drawn, and which one
	a reader selects. That page can send `{ tidy: true }` to put them all back. `?colours=red` picks a scheme, as on
	/stickers, and `?top=60` keeps the stickers 60 pixels clear of the top, for a heading there.
-->
<script lang="ts">
	import '@fontsource/archivo/latin-400.css';
	import '@fontsource/archivo/latin-600.css';
	import '@fontsource/archivo/latin-900.css';
	import '@fontsource/archivo-narrow/latin-700.css';
	import { onMount } from 'svelte';
	import { DEFAULT_SCHEME, SCHEME_CSS, SCHEMES } from '#lib/colours.ts';
	import { EVERYTHING } from '#lib/rules.ts';
	import { stickers } from '#lib/stickers.ts';
	import Ground from '#lib/components/Ground.svelte';
	import StickerTable from '#lib/components/StickerTable.svelte';

	let table: StickerTable;
	let loose = $state(false);
	let unit = $state(0);
	let top = $state(0);

	onMount(() => {
		const query = new URL(location.href).searchParams;
		const colours = query.get('colours') ?? '';
		document.documentElement.dataset.scheme = Object.hasOwn(SCHEMES, colours) ? colours : DEFAULT_SCHEME;
		top = Math.min(200, Math.max(0, Number(query.get('top')) || 0));
		return () => delete document.documentElement.dataset.scheme;
	});

	$effect(() => {
		// `unit` has a size once the stickers are laid out.
		if (unit) document.fonts.ready.then(() => requestAnimationFrame(() => parent.postMessage({ table: 'ready' }, '*')));
	});
</script>

<svelte:head>
	<title>25 states, the table</title>
	<meta name="robots" content="noindex" />
	{@html `<style>${SCHEME_CSS}</style>`}
</svelte:head>

<svelte:window onmessage={(e) => e.source === parent && e.data?.tidy === true && table.tidy()} />

<main style:padding-top={top ? `${top}px` : null}>
	<StickerTable
		bind:this={table}
		alone
		arrangement="sheet"
		rule={EVERYTHING}
		show="highlight"
		selected={null}
		over={null}
		closer={false}
		onground={() => {}}
		onselect={(state) => parent.postMessage({ state, name: stickers.find((s) => s.state === state)!.name }, '*')}
		bind:loose
		bind:unit
	/>
</main>

<Ground watch={(seen) => table?.watch(seen)} />

<style>
	:global(html:has(.alone)),
	:global(body:has(.alone)) {
		height: 100%;
		padding: 0;
		overflow: hidden;
	}

	/* On the body alone, so it lies under the canvas */
	:global(body:has(.alone)) {
		background: var(--ground);
	}

	main {
		display: grid;
		grid-template: minmax(0, 1fr) / minmax(0, 1fr);
		height: 100dvh;
		padding: min(1.25rem, 3vw);
	}
</style>
