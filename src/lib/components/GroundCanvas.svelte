<script lang="ts">
	import { onMount } from 'svelte';
	import type { Watch } from '#lib/shaders/scene.ts';
	import { ground, settings } from '#lib/shaders/ground.svelte.ts';
	import { openGround, type Engine, type Settings } from '#lib/shaders/engine.ts';

	let { watch }: { watch: Watch } = $props();

	let canvas: HTMLCanvasElement;
	let engine: Engine | null = $state.raw(null);
	let still = $state(false);

	onMount(() => {
		const lost = () => void (ground.failed = true);
		const opened = openGround(canvas, lost);
		if (!opened) return lost();
		canvas.addEventListener('webglcontextlost', lost);

		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		const follow = () => (still = motion.matches);
		follow();
		motion.addEventListener('change', follow);

		const point = (e: PointerEvent) => e.pointerType !== 'touch' && opened.point(e.pageX, e.pageY);
		addEventListener('pointermove', point, { passive: true });

		const scroll = () => opened.scroll();
		addEventListener('scroll', scroll, { passive: true });

		opened.recolour();
		opened.set(settings() as Settings);
		const layout = new ResizeObserver(() => opened.layout());
		let watching = false;
		watch((scene) => {
			opened.feed(scene);
			if (watching) return;
			watching = true;
			layout.observe(scene.svg);
			layout.observe(scene.svg.closest('main')!);
		});
		const scheme = new MutationObserver(() => opened.recolour());
		scheme.observe(document.documentElement, { attributeFilter: ['data-scheme'] });
		engine = opened;

		return () => {
			watch(null);
			layout.disconnect();
			scheme.disconnect();
			motion.removeEventListener('change', follow);
			removeEventListener('pointermove', point);
			removeEventListener('scroll', scroll);
			canvas.removeEventListener('webglcontextlost', lost);
			opened.close();
		};
	});

	$effect(() => engine?.set(settings() as Settings));
	$effect(() => engine?.run({ still, paused: ground.paused, asleep: ground.bare }));
</script>

<canvas bind:this={canvas} class={{ bare: ground.bare }} aria-hidden="true"></canvas>

<style>
	canvas {
		position: absolute;
		top: 0;
		left: 0;
		z-index: -1;
		pointer-events: none;
	}

	.bare {
		visibility: hidden;
	}
</style>
