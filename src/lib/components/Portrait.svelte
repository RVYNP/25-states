<script module lang="ts">
	interface Picture {
		/** Dots across. Pictures are square. */
		dots: number;
		/** A one-bit PNG: dark dots opaque, light dots clear */
		src: string;
	}

	/** An entry of portraits.json, from scripts/build-portraits.py */
	export type Portrait =
		| {
				kind: 'photo';
				credit: string;
				page: string;
				licence: string;
				tile: Picture;
				/** For a state with one winner */
				large?: Picture;
				/** The same, cut to the state's shape. Sizes are for dots of 2px. */
				state?: Picture & { path: string; w: number; h: number; x: number; y: number };
		  }
		| { kind: 'district'; path: string; w: number; h: number };
</script>

<script lang="ts">
	let { portrait, name, lead = false }: { portrait: Portrait; name: string; /** Large, for the only winner */ lead?: boolean } = $props();

	const photo = $derived(portrait.kind === 'photo' ? portrait : null);
	const cut = $derived(lead ? photo?.state : undefined);
	const picture = $derived(cut ?? (lead ? photo?.large : undefined) ?? photo?.tile);
	const shape = $derived(cut ?? (portrait.kind === 'district' ? portrait : null));
</script>

<span
	class={['portrait', { lead, cut }]}
	role={photo ? 'img' : undefined}
	aria-label={photo ? `Photo of ${name}` : undefined}
	aria-hidden={!photo}
	style:--dots={picture?.dots ?? (lead ? 84 : 64)}
	style:--w={cut?.w}
	style:--h={cut?.h}
	style:--x={cut?.x}
	style:--y={cut?.y}
>
	{#if shape}<svg viewBox="0 0 {shape.w} {shape.h}"><path d={shape.path} fill-rule="evenodd" /></svg>{/if}
	{#if picture}<i style:--src="url({picture.src})"></i>{/if}
</span>

<style>
	/* A dot must cover whole screen pixels, so its size follows the density of the screen. */
	.portrait {
		--dot: 1px;
		--pixel: 1px;
		position: relative;
		display: block;
		flex: none;
		width: calc(var(--dots) * var(--dot));
		aspect-ratio: 1;
		overflow: hidden;
		border-radius: 3px;
		background: #fff;
	}

	.lead {
		--dot: 2px;
	}

	.cut {
		width: calc(var(--w) * var(--dot) / 2);
		height: calc(var(--h) * var(--dot) / 2);
		aspect-ratio: auto;
		border-radius: 0;
		background: none;
	}

	i {
		position: absolute;
		inset: 0;
		background: #000;
		mask: var(--src) 0 0 / 100% 100%;
		image-rendering: pixelated;
	}

	.cut i {
		inset: auto;
		left: round(calc(var(--x) * var(--dot) / 2), var(--pixel));
		top: round(calc(var(--y) * var(--dot) / 2), var(--pixel));
		width: calc(var(--dots) * var(--dot));
		aspect-ratio: 1;
	}

	svg {
		position: absolute;
		width: 100%;
		height: 100%;
	}

	.cut path {
		fill: #fff;
	}

	@media (resolution: 1.25dppx) {
		.portrait {
			--dot: 0.8px;
			--pixel: 0.8px;
		}

		.lead {
			--dot: 1.6px;
		}
	}

	@media (resolution: 1.5dppx) {
		.portrait {
			--dot: 1.33333px;
			--pixel: 0.666667px;
		}

		.lead {
			--dot: 2px;
		}
	}

	@media (resolution: 1.75dppx) {
		.portrait {
			--dot: 1.142857px;
			--pixel: 0.571429px;
		}

		.lead {
			--dot: 1.714286px;
		}
	}

	/* On a phone a state's shape leaves room for the name and the figure beside it. The same rule as in the page. */
	@media (max-width: 899px), (max-height: 500px) and (pointer: coarse) {
		.lead.cut {
			--dot: 1px;
			--pixel: 1px;
		}
	}
</style>
