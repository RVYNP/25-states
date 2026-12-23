<!-- Tunes the page's background. Neutral on purpose, so it does not change how the colours beside it look. -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { choose, ground, readings, reset, save, settings } from '#lib/shaders/ground.svelte.ts';
	import { LOOK_NAMES, lookOf, LOOKS, SHARED, type LookName, type Setting, type Values } from '#lib/shaders/looks.ts';

	let { onclose }: { onclose: () => void } = $props();

	let box: HTMLElement;
	/** From the bottom right corner, in CSS pixels */
	let at = $state({ x: 0, y: 0 });
	let small = $state(false);
	let stats = $state('');
	let copied = $state('');
	/** The settings as text, when the browser will not let a page copy */
	let text = $state('');

	const look = $derived(lookOf(ground.look));
	const flat = $derived(ground.look === 'flat');
	const groups = $derived<[string, Record<string, Setting>, Values][]>([
		[look.label, look.settings, ground.own[ground.look]],
		['Shadow, light and grain', SHARED, ground.shared[ground.look]]
	]);

	const step = (by: number) => choose(LOOK_NAMES[(LOOK_NAMES.indexOf(ground.look) + by + LOOK_NAMES.length) % LOOK_NAMES.length]);

	/** Whether this setting does anything to the look that shows */
	const idle = (key: string) => key === 'speed' && !look.alive;

	async function copy() {
		const json = JSON.stringify(settings(), null, '\t');
		try {
			await navigator.clipboard.writeText(json);
			copied = 'Copied';
		} catch {
			text = json;
			copied = 'Copy the text below';
		}
		setTimeout(() => (copied = ''), 2000);
	}

	function key(e: KeyboardEvent) {
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if ((e.target as Element).closest?.('select, textarea, input:not([type=range], [type=radio], [type=checkbox])')) return;
		if (document.querySelector('dialog[open]')) return;
		const k = e.key.toLowerCase();
		if (k === '[') step(-1);
		else if (k === ']') step(1);
		else if (k === 'f' && !flat) ground.bare = !ground.bare;
		else if (k === 'p') ground.paused = !ground.paused;
	}

	/** Escape closes this and not the state card under it. */
	function escape(e: KeyboardEvent) {
		if (e.key !== 'Escape') return;
		e.stopPropagation();
		onclose();
	}

	/** Keep the whole menu in the window. */
	function place(x: number, y: number) {
		const { width, height } = box.getBoundingClientRect();
		const gap = 16;
		at = { x: Math.min(0, Math.max(x, width + gap - innerWidth)), y: Math.min(0, Math.max(y, height + gap - innerHeight)) };
	}

	let grip: { x: number; y: number } | null = null;

	function grab(e: PointerEvent) {
		if (e.button !== 0) return;
		(e.currentTarget as Element).setPointerCapture(e.pointerId);
		grip = { x: e.clientX - at.x, y: e.clientY - at.y };
	}

	function nudge(e: KeyboardEvent) {
		const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
		if (!by) return;
		e.preventDefault();
		const far = e.shiftKey ? 80 : 20;
		place(at.x + by[0] * far, at.y + by[1] * far);
	}

	$effect(() => {
		JSON.stringify(settings());
		const later = setTimeout(() => save(true), 250);
		return () => clearTimeout(later);
	});

	onMount(() => {
		readings.wanted = true;
		let frames = readings.frames;
		let last = performance.now();
		const timer = setInterval(() => {
			const now = performance.now();
			const drawn = readings.frames - frames;
			const fps = Math.round((drawn * 1000) / (now - last));
			frames = readings.frames;
			last = now;
			const size = `${readings.width} x ${readings.height}`;
			const gpu = Number.isNaN(readings.gpu) ? '' : `GPU ${readings.gpu.toFixed(1)} ms, `;
			if (ground.failed) stats = 'This browser cannot draw this look, so the page is flat.';
			else if (flat || ground.bare) stats = 'Nothing to draw';
			else if (drawn > 2) stats = `${fps} fps, ${gpu}CPU ${readings.cpu.toFixed(1)} ms, ${size}`;
			else stats = `At rest, no frames drawn. ${size}`;
		}, 500);
		return () => {
			readings.wanted = false;
			clearInterval(timer);
			ground.bare = false;
			ground.paused = false;
		};
	});
</script>

<svelte:window onkeydown={key} onresize={() => place(at.x, at.y)} />

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<section class="menu" bind:this={box} aria-label="Background" onkeydown={escape} style:translate="{at.x}px {at.y}px">
	<div class="bar">
		<button
			class="grip"
			aria-label="Move this menu with the arrow keys"
			onpointerdown={grab}
			onpointermove={(e) => grip && place(e.clientX - grip.x, e.clientY - grip.y)}
			onpointerup={() => (grip = null)}
			onpointercancel={() => (grip = null)}
			onkeydown={nudge}>Background</button
		>
		<button aria-expanded={!small} onclick={() => (small = !small)}>{small ? 'More' : 'Less'}</button>
		<button onclick={onclose} aria-keyshortcuts="D">Close <kbd>D</kbd></button>
	</div>

	<div class="look">
		<button onclick={() => step(-1)} aria-label="Previous look" aria-keyshortcuts="["><kbd>[</kbd></button>
		<select aria-label="Look" bind:value={() => ground.look, (to: LookName) => choose(to)}>
			{#each LOOK_NAMES as name (name)}<option value={name}>{LOOKS[name].label}</option>{/each}
		</select>
		<button onclick={() => step(1)} aria-label="Next look" aria-keyshortcuts="]"><kbd>]</kbd></button>
	</div>

	<div class="does">
		<button aria-pressed={ground.bare} disabled={flat} onclick={() => (ground.bare = !ground.bare)} aria-keyshortcuts="F">Flat <kbd>F</kbd></button>
		<button aria-pressed={ground.paused} disabled={!look.alive && !look.lamp} onclick={() => (ground.paused = !ground.paused)} aria-keyshortcuts="P">
			Pause <kbd>P</kbd>
		</button>
		<button disabled={flat} onclick={reset}>Reset</button>
	</div>

	{#if !small && !flat}
		<div class="settings">
			{#each groups as [name, list, values] (name)}
				<fieldset>
					<legend>{name}</legend>
					{#each Object.entries(list) as [key, s] (key)}
						<label class={{ idle: idle(key) }}>
							<span>{s.label}</span>
							<input type="range" min={s.min} max={s.max} step={s.step} disabled={idle(key)} bind:value={values[key]} />
							<output>{+values[key].toFixed(2)}{s.unit === 'px' ? ' px' : (s.unit ?? '')}</output>
						</label>
					{/each}
				</fieldset>
			{/each}
		</div>
	{/if}

	<button class="copy" onclick={copy}><span role="status">{copied || 'Copy settings'}</span></button>
	{#if text}<textarea readonly rows="4" aria-label="Settings" onfocus={(e) => e.currentTarget.select()}>{text}</textarea>{/if}
	<p>{stats}</p>
</section>

<style>
	.menu {
		position: fixed;
		right: 8px;
		bottom: 8px;
		z-index: 5;
		display: flex;
		flex-direction: column;
		gap: 8px;
		width: min(23rem, 100vw - 16px);
		max-height: min(35rem, 100dvh - 16px);
		padding: 10px;
		border-radius: 10px;
		background: #f4f4f4;
		color: #1a1a1a;
		font: 500 0.8125rem/1.2 'Geist Variable', system-ui, sans-serif;
		letter-spacing: -0.01em;
	}

	button,
	select {
		min-width: 0;
		height: 1.9rem;
		padding: 0 0.6rem;
		border: 0;
		border-radius: 6px;
		background: #dedede;
		color: inherit;
	}

	:is(button, select, input, textarea):focus-visible {
		outline: 2px solid #1a1a1a;
		outline-offset: 1px;
	}

	button:hover:enabled {
		background: #d0d0d0;
	}

	button:disabled {
		color: #6d6d6d;
		background: #e9e9e9;
		cursor: default;
	}

	button[aria-pressed='true'] {
		background: #1a1a1a;
		color: #fff;
	}

	kbd {
		font: inherit;
		opacity: 0.7;
	}

	.bar,
	.look,
	.does {
		display: flex;
		gap: 6px;
	}

	.bar .grip {
		flex: 1;
		padding: 0;
		background: none;
		font-weight: 650;
		text-align: left;
		cursor: move;
		touch-action: none;
	}

	.look select {
		flex: 1;
		background: #fff;
	}

	.look kbd {
		opacity: 1;
	}

	.does button {
		flex: 1;
	}

	.settings {
		display: grid;
		gap: 10px;
		min-height: 0;
		padding: 2px;
		margin: -2px;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	fieldset {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		padding: 0 0 2px;
		font-weight: 650;
	}

	label {
		display: grid;
		grid-template-columns: 7.6rem 1fr 3.2rem;
		align-items: center;
		gap: 8px;
		height: 1.5rem;
	}

	.idle {
		color: #6d6d6d;
	}

	input {
		width: 100%;
		margin: 0;
		accent-color: #1a1a1a;
	}

	output,
	p {
		font-variant-numeric: tabular-nums;
	}

	output {
		text-align: right;
	}

	.copy {
		flex: none;
	}

	textarea {
		resize: none;
		border: 0;
		border-radius: 6px;
		padding: 6px;
		background: #fff;
		color: inherit;
		font: inherit;
	}

	p {
		color: #555;
	}

	@media (max-width: 899px) {
		.menu {
			max-height: 45dvh;
		}
	}
</style>
