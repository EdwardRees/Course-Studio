<script lang="ts">
	import { untrack } from 'svelte';
	import type { PageData } from './$types';
	import type { CourseInfo } from '$lib/types.js';

	const NODE_W = 168;
	const NODE_H = 60;
	const COL_STEP = 260;
	const ROW_STEP = 96;
	const PAD = 72;

	let { data }: { data: PageData } = $props();

	let courses: CourseInfo[] = $state(untrack(() => data.courses));
	let editMode = $state(false);
	let pendingSource = $state<string | null>(null);
	let hoveredEdge = $state<{ from: string; to: string } | null>(null);
	let errorMsg = $state('');

	// ── Layout ────────────────────────────────────────────────────────────────

	function computeLayout(list: CourseInfo[]): Map<string, { x: number; y: number }> {
		const validIds = new Set(list.map((c) => c.id));
		const prereqOf = new Map<string, string[]>(); // prereqOf[A] = courses that A is prereq of
		const inDegree = new Map<string, number>();
		for (const c of list) {
			inDegree.set(c.id, 0);
			prereqOf.set(c.id, []);
		}
		for (const c of list) {
			for (const p of (c.prerequisites ?? []).filter((id) => validIds.has(id))) {
				inDegree.set(c.id, (inDegree.get(c.id) ?? 0) + 1);
				prereqOf.get(p)!.push(c.id);
			}
		}

		const col = new Map<string, number>();
		const queue: string[] = [];
		for (const [id, deg] of inDegree) {
			if (deg === 0) {
				queue.push(id);
				col.set(id, 0);
			}
		}
		while (queue.length) {
			const cur = queue.shift()!;
			const c = col.get(cur) ?? 0;
			for (const dep of prereqOf.get(cur) ?? []) {
				col.set(dep, Math.max(col.get(dep) ?? 0, c + 1));
				inDegree.set(dep, (inDegree.get(dep) ?? 0) - 1);
				if (inDegree.get(dep) === 0) queue.push(dep);
			}
		}
		const maxCol = Math.max(0, ...col.values());
		for (const c of list) {
			if (!col.has(c.id)) col.set(c.id, maxCol + 1);
		}

		const byCol = new Map<number, string[]>();
		for (const [id, c] of col) {
			if (!byCol.has(c)) byCol.set(c, []);
			byCol.get(c)!.push(id);
		}

		const pos = new Map<string, { x: number; y: number }>();
		for (const [c, ids] of byCol) {
			ids.forEach((id, i) => {
				pos.set(id, { x: PAD + c * COL_STEP, y: PAD + i * ROW_STEP });
			});
		}
		return pos;
	}

	let layout = $derived(computeLayout(courses));

	let svgWidth = $derived(
		Math.max(640, PAD * 2 + NODE_W + Math.max(0, ...[...layout.values()].map((p) => p.x)))
	);
	let svgHeight = $derived(
		Math.max(400, PAD * 2 + NODE_H + Math.max(0, ...[...layout.values()].map((p) => p.y)))
	);

	// ── Edges ─────────────────────────────────────────────────────────────────

	interface Edge {
		from: string;
		to: string;
		path: string;
		midX: number;
		midY: number;
	}

	let edges = $derived.by(() => {
		const result: Edge[] = [];
		const validIds = new Set(courses.map((c) => c.id));
		for (const c of courses) {
			for (const p of (c.prerequisites ?? []).filter((id) => validIds.has(id))) {
				const from = layout.get(p);
				const to = layout.get(c.id);
				if (!from || !to) continue;
				const x1 = from.x + NODE_W;
				const y1 = from.y + NODE_H / 2;
				const x2 = to.x;
				const y2 = to.y + NODE_H / 2;
				const cx = (x2 - x1) * 0.45;
				const path = `M ${x1} ${y1} C ${x1 + cx} ${y1}, ${x2 - cx} ${y2}, ${x2} ${y2}`;
				result.push({ from: p, to: c.id, path, midX: (x1 + x2) / 2, midY: (y1 + y2) / 2 });
			}
		}
		return result;
	});

	// ── Edit actions ──────────────────────────────────────────────────────────

	function toggleEdit() {
		editMode = !editMode;
		pendingSource = null;
		errorMsg = '';
	}

	async function savePrereqs(courseId: string, prereqs: string[]) {
		const res = await fetch(`/api/courses/${courseId}/prerequisites`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ prerequisites: prereqs })
		});
		if (!res.ok) {
			const body = (await res.json().catch(() => ({}))) as { message?: string };
			errorMsg = body.message ?? 'Could not save — this would create a cycle.';
			return false;
		}
		errorMsg = '';
		return true;
	}

	async function handleNodeClick(id: string) {
		if (!editMode) return;
		errorMsg = '';

		if (pendingSource === null) {
			pendingSource = id;
			return;
		}
		if (pendingSource === id) {
			pendingSource = null;
			return;
		}

		// pendingSource → id (pendingSource is prereq of id)
		const src = pendingSource;
		pendingSource = null;

		const target = courses.find((c) => c.id === id)!;
		const current = target.prerequisites ?? [];
		const alreadyConnected = current.includes(src);
		const newPrereqs = alreadyConnected
			? current.filter((p) => p !== src)
			: [...current, src];

		// Optimistic update
		courses = courses.map((c) => (c.id === id ? { ...c, prerequisites: newPrereqs } : c));
		const ok = await savePrereqs(id, newPrereqs);
		if (!ok) {
			// Roll back
			courses = courses.map((c) => (c.id === id ? { ...c, prerequisites: current } : c));
		}
	}

	async function removeEdge(edge: Edge) {
		const target = courses.find((c) => c.id === edge.to)!;
		const current = target.prerequisites ?? [];
		const newPrereqs = current.filter((p) => p !== edge.from);
		courses = courses.map((c) => (c.id === edge.to ? { ...c, prerequisites: newPrereqs } : c));
		await savePrereqs(edge.to, newPrereqs);
	}

	function label(c: CourseInfo) {
		return c.code || c.name || 'Untitled';
	}
	function sublabel(c: CourseInfo) {
		return c.code && c.name ? c.name : '';
	}
</script>

<div class="shell">
	<header class="topbar">
		<a href="/" class="brand">
			<span class="dot"></span>Course Studio
		</a>
		<span class="sep">/</span>
		<span class="page-title">Course Map</span>
		<div class="spacer"></div>
		<button class="btn-edit" class:active={editMode} onclick={toggleEdit}>
			{editMode ? 'Done editing' : 'Edit connections'}
		</button>
	</header>

	{#if errorMsg}
		<div class="error-bar">{errorMsg}</div>
	{/if}

	{#if editMode}
		<div class="hint">
			{#if pendingSource}
				{@const src = courses.find((c) => c.id === pendingSource)}
				Click a second course to connect or disconnect from <strong>{label(src!)}</strong>. Click
				the same course again to cancel.
			{:else}
				Click a course to select it as the prerequisite, then click another course to add or remove
				the connection.
			{/if}
		</div>
	{/if}

	<div class="canvas-wrap">
		{#if courses.length === 0}
			<div class="empty">
				<p>No courses yet.</p>
				<a href="/" class="btn-primary">Go to courses</a>
			</div>
		{:else}
			<svg width={svgWidth} height={svgHeight} class="map-svg" role="img" aria-label="Course prerequisite map">
				<rect
					width={svgWidth}
					height={svgHeight}
					fill="transparent"
					onclick={() => (pendingSource = null)}
					onkeydown={(e) => e.key === 'Escape' && (pendingSource = null)}
					role="presentation"
					style="cursor:default"
				/>
				<defs>
					<marker
						id="arrow"
						markerWidth="8"
						markerHeight="8"
						refX="7"
						refY="3"
						orient="auto"
					>
						<path d="M0,0 L0,6 L8,3 z" fill="var(--accent)" />
					</marker>
					<marker
						id="arrow-dim"
						markerWidth="8"
						markerHeight="8"
						refX="7"
						refY="3"
						orient="auto"
					>
						<path d="M0,0 L0,6 L8,3 z" fill="var(--ink-4)" />
					</marker>
				</defs>

				<!-- Edges -->
				{#each edges as edge (edge.from + '-' + edge.to)}
					{@const hovered = hoveredEdge?.from === edge.from && hoveredEdge?.to === edge.to}
					<g
						onmouseenter={() => (hoveredEdge = edge)}
						onmouseleave={() => (hoveredEdge = null)}
						role="graphics-symbol"
						aria-label="{courses.find((c) => c.id === edge.from)?.code || edge.from} → {courses.find((c) => c.id === edge.to)?.code || edge.to}"
					>
						<path
							d={edge.path}
							fill="none"
							stroke="transparent"
							stroke-width="16"
							style="cursor: {editMode ? 'pointer' : 'default'}"
						/>
						<path
							d={edge.path}
							fill="none"
							stroke={hovered && editMode ? 'oklch(0.65 0.18 25)' : 'var(--accent)'}
							stroke-width={hovered ? 2 : 1.5}
							opacity={hovered && editMode ? 1 : 0.7}
							marker-end="url(#arrow)"
						/>
						{#if editMode && hovered}
							<g
								onclick={() => removeEdge(edge)}
								style="cursor:pointer"
								role="button"
								aria-label="Remove connection"
								tabindex="0"
								onkeydown={(e) => e.key === 'Enter' && removeEdge(edge)}
							>
								<circle
									cx={edge.midX}
									cy={edge.midY}
									r="11"
									fill="var(--surface-2)"
									stroke="oklch(0.65 0.18 25)"
									stroke-width="1.5"
								/>
								<text
									x={edge.midX}
									y={edge.midY}
									text-anchor="middle"
									dominant-baseline="central"
									font-size="13"
									fill="oklch(0.65 0.18 25)"
									style="pointer-events:none;user-select:none">×</text
								>
							</g>
						{/if}
					</g>
				{/each}

				<!-- Nodes -->
				{#each courses as course (course.id)}
					{@const pos = layout.get(course.id) ?? { x: PAD, y: PAD }}
					{@const isPending = pendingSource === course.id}
					{@const isTarget =
						editMode && pendingSource !== null && pendingSource !== course.id}
					{@const alreadyLinked =
						pendingSource !== null &&
						(course.prerequisites ?? []).includes(pendingSource)}
					<g
						transform="translate({pos.x},{pos.y})"
						onclick={() => handleNodeClick(course.id)}
						style="cursor: {editMode ? 'pointer' : 'default'}"
						role="button"
						aria-label="{label(course)}{editMode ? ' (click to select)' : ''}"
						tabindex="0"
						onkeydown={(e) => e.key === 'Enter' && handleNodeClick(course.id)}
					>
						<rect
							width={NODE_W}
							height={NODE_H}
							rx="10"
							fill="var(--surface)"
							stroke={isPending
								? 'var(--accent)'
								: isTarget && alreadyLinked
									? 'oklch(0.65 0.18 25)'
									: isTarget
										? 'var(--accent-ink)'
										: 'var(--line-strong)'}
							stroke-width={isPending || isTarget ? 2 : 1}
						/>
						{#if !editMode}
							<a href="/{course.id}" style="text-decoration:none">
								<rect width={NODE_W} height={NODE_H} rx="10" fill="transparent" />
								<text
									x={NODE_W / 2}
									y={sublabel(course) ? NODE_H / 2 - 8 : NODE_H / 2}
									text-anchor="middle"
									dominant-baseline="central"
									font-size="14"
									font-weight="600"
									fill="var(--ink)"
									style="font-family:var(--font)">{label(course)}</text
								>
								{#if sublabel(course)}
									<text
										x={NODE_W / 2}
										y={NODE_H / 2 + 10}
										text-anchor="middle"
										dominant-baseline="central"
										font-size="11"
										fill="var(--ink-3)"
										style="font-family:var(--font)">{sublabel(course)}</text
									>
								{/if}
							</a>
						{:else}
							<text
								x={NODE_W / 2}
								y={sublabel(course) ? NODE_H / 2 - 8 : NODE_H / 2}
								text-anchor="middle"
								dominant-baseline="central"
								font-size="14"
								font-weight="600"
								fill="var(--ink)"
								style="font-family:var(--font)">{label(course)}</text
							>
							{#if sublabel(course)}
								<text
									x={NODE_W / 2}
									y={NODE_H / 2 + 10}
									text-anchor="middle"
									dominant-baseline="central"
									font-size="11"
									fill="var(--ink-3)"
									style="font-family:var(--font)">{sublabel(course)}</text
								>
							{/if}
							{#if isPending}
								<text
									x={NODE_W / 2}
									y={NODE_H + 14}
									text-anchor="middle"
									font-size="10"
									fill="var(--accent-ink)"
									style="font-family:var(--font)">source</text
								>
							{/if}
						{/if}
					</g>
				{/each}
			</svg>
		{/if}
	</div>
</div>

<style>
	.shell {
		min-height: 100vh;
		display: flex;
		flex-direction: column;
		background: var(--bg);
	}

	.topbar {
		height: 56px;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 24px;
		background: var(--surface);
		border-bottom: 1px solid var(--line);
		flex-shrink: 0;
	}

	.brand {
		font-family: var(--serif);
		font-weight: 600;
		font-size: 15px;
		letter-spacing: -0.005em;
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--ink);
		text-decoration: none;
	}

	.brand:hover {
		color: var(--accent-ink);
	}

	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--accent);
		display: inline-block;
		flex-shrink: 0;
	}

	.sep {
		color: var(--ink-4);
		font-size: 18px;
		line-height: 1;
	}

	.page-title {
		font-size: 14px;
		font-weight: 500;
		color: var(--ink-2);
	}

	.spacer {
		flex: 1;
	}

	.btn-edit {
		background: transparent;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		padding: 6px 14px;
		font-size: 13px;
		color: var(--ink-2);
		cursor: pointer;
		transition: border-color 0.12s, color 0.12s, background 0.12s;
	}

	.btn-edit:hover {
		border-color: var(--accent);
		color: var(--accent-ink);
	}

	.btn-edit.active {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent-ink);
	}

	.error-bar {
		background: oklch(0.18 0.04 25);
		border-bottom: 1px solid oklch(0.35 0.1 25);
		color: oklch(0.8 0.15 25);
		padding: 8px 24px;
		font-size: 13px;
	}

	.hint {
		background: var(--accent-soft);
		border-bottom: 1px solid oklch(0.3 0.06 195);
		color: var(--accent-ink);
		padding: 8px 24px;
		font-size: 13px;
	}

	.hint strong {
		font-weight: 600;
		color: var(--ink);
	}

	.canvas-wrap {
		flex: 1;
		overflow: auto;
		padding: 0;
	}

	.map-svg {
		display: block;
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 16px;
		height: 400px;
		color: var(--ink-3);
		font-size: 15px;
	}

	.btn-primary {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		background: var(--accent);
		color: #fff;
		border: none;
		border-radius: var(--radius);
		padding: 7px 14px;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		text-decoration: none;
		transition: opacity 0.12s;
	}

	.btn-primary:hover {
		opacity: 0.85;
	}
</style>
