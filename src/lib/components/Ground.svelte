<!--
	The page's background. It is the flat colour until the shader has loaded, and stays flat where the browser cannot
	draw one. The address can name another look (`?ground=cloth`, or `flat`), and `?debug` opens a menu to tune it.
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import type { Watch } from '#lib/shaders/scene.ts';
	import type GroundCanvas from './GroundCanvas.svelte';
	import type GroundMenu from './GroundMenu.svelte';

	let { watch }: { watch: Watch } = $props();

	let store = $state.raw<typeof import('#lib/shaders/ground.svelte.ts') | null>(null);
	let Canvas = $state.raw<typeof GroundCanvas | null>(null);
	let Menu = $state.raw<typeof GroundMenu | null>(null);
	let open = $state(false);
	/** D opens the menu too, but not for a visitor who presses it by chance. */
	let tuning = import.meta.env.DEV;
	const shows = $derived(!!store && store.ground.look !== 'flat' && !store.ground.failed);

	async function start() {
		if (store) return;
		const module = await import('#lib/shaders/ground.svelte.ts');
		module.load(new URL(location.href).searchParams);
		store = module;
	}

	async function menu() {
		open = tuning = true;
		await start();
		Menu ??= (await import('./GroundMenu.svelte')).default;
	}

	async function toggle() {
		if (open) open = false;
		else await menu();
		store!.save(open);
	}

	const typing = (el: Element | null) =>
		!!el?.closest('select, textarea, [contenteditable], input:not([type=range], [type=radio], [type=checkbox])');

	function key(e: KeyboardEvent) {
		if (!tuning || e.key.toLowerCase() !== 'd' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
		if (typing(document.activeElement) || document.querySelector('dialog[open]')) return;
		toggle();
	}

	onMount(() => {
		start();
		if (new URL(location.href).searchParams.has('debug')) menu();
	});

	$effect(() => {
		if (shows && !Canvas) import('./GroundCanvas.svelte').then((m) => (Canvas = m.default));
	});
</script>

<svelte:window onkeydown={key} />

{#if shows && Canvas}<Canvas {watch} />{/if}
{#if open && Menu}<Menu onclose={toggle} />{/if}
