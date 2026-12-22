<script lang="ts">
	import { untrack } from 'svelte';
	import type { PageData } from './$types';
	import type { BankTopic } from '$lib/types.js';

	const NODE_W = 160;
	const NODE_H = 52;
	const COL_STEP = 250;
	const ROW_STEP = 90;
	const PAD = 72;
	const DRAG_THRESHOLD = 4;

	let { data }: { data: PageData } = $props();
	let topics: BankTopic[] = $state(untrack(() => data.course.topicBank ?? []));
	let courseId = untrack(() => data.courseId);
	let courseName = untrack(() => data.course.name || data.course.code || 'course');

	type Edge = { from: string; to: string };
	let edges = $state<Edge[]>(untrack(() => data.conceptEdges));

	// Node positions — stored positions win, fallback to computed layout for new nodes
	let storedPositions = $state<Record<string, { x: number; y: number }>>(
		untrack(() => data.conceptNodePositions ?? {})
	);

	let editMode = $state(false);
	let pendingSource = $state<string | null>(null);
	let hoveredEdge = $state<{ from: string; to: string } | null>(null);

	// Multi-select (drag-to-reposition mode only)
	let selectedIds = $state<Set<string>>(new Set());

	// ── Layout (seed/fallback for nodes without stored positions) ────────────────

	function computeLayout(list: BankTopic[], edgeList: Edge[]): Map<string, { x: number; y: number }> {
		const validIds = new Set(list.map((t) => t.id));
		const successors = new Map<string, string[]>();
		const inDegree = new Map<string, number>();

		for (const t of list) {
			inDegree.set(t.id, 0);
			successors.set(t.id, []);
		}
		for (const { from, to } of edgeList) {
			if (!validIds.has(from) || !validIds.has(to) || from === to) continue;
			successors.get(from)!.push(to);
			inDegree.set(to, (inDegree.get(to) ?? 0) + 1);
		}

		const col = new Map<string, number>();
		const queue: string[] = [];
		for (const [id, deg] of inDegree) {
			if (deg === 0) { queue.push(id); col.set(id, 0); }
		}
		while (queue.length) {
			const cur = queue.shift()!;
			const c = col.get(cur) ?? 0;
			for (const dep of successors.get(cur) ?? []) {
				const prev = col.get(dep) ?? 0;
				if (c + 1 > prev) col.set(dep, c + 1);
				inDegree.set(dep, (inDegree.get(dep) ?? 0) - 1);
				if (inDegree.get(dep) === 0) queue.push(dep);
			}
		}
		const maxCol = col.size ? Math.max(...col.values()) : 0;
		for (const t of list) {
			if (!col.has(t.id)) col.set(t.id, maxCol + 1);
		}
		const byCol = new Map<number, string[]>();
		for (const t of list) {
			const c = col.get(t.id)!;
			if (!byCol.has(c)) byCol.set(c, []);
			byCol.get(c)!.push(t.id);
		}
		const pos = new Map<string, { x: number; y: number }>();
		for (const [c, ids] of byCol) {
			ids.forEach((id, i) => { pos.set(id, { x: PAD + c * COL_STEP, y: PAD + i * ROW_STEP }); });
		}
		return pos;
	}

	let seedLayout = $derived(computeLayout(topics, edges));

	// Merged positions: stored positions take priority over computed layout
	let positions = $derived.by(() => {
		const merged = new Map<string, { x: number; y: number }>();
		for (const t of topics) {
			merged.set(t.id, storedPositions[t.id] ?? seedLayout.get(t.id) ?? { x: PAD, y: PAD });
		}
		return merged;
	});

	let svgWidth = $derived(
		Math.max(800, PAD * 2 + NODE_W + Math.max(0, ...[...positions.values()].map((p) => p.x)))
	);
	let svgHeight = $derived(
		Math.max(500, PAD * 2 + NODE_H + Math.max(0, ...[...positions.values()].map((p) => p.y)))
	);

	// ── Rendered edges ─────────────────────────────────────────────────────────

	interface RenderedEdge {
		from: string;
		to: string;
		path: string;
		midX: number;
		midY: number;
	}

	function edgePath(fp: { x: number; y: number }, tp: { x: number; y: number }): { path: string; midX: number; midY: number } {
		// Pick anchor sides based on relative position
		const fcx = fp.x + NODE_W / 2;
		const fcy = fp.y + NODE_H / 2;
		const tcx = tp.x + NODE_W / 2;
		const tcy = tp.y + NODE_H / 2;

		const dx = tcx - fcx;
		const dy = tcy - fcy;

		let x1: number, y1: number, x2: number, y2: number;

		if (Math.abs(dx) >= Math.abs(dy)) {
			// Primarily horizontal
			if (dx >= 0) {
				x1 = fp.x + NODE_W; y1 = fp.y + NODE_H / 2;
				x2 = tp.x; y2 = tp.y + NODE_H / 2;
			} else {
				x1 = fp.x; y1 = fp.y + NODE_H / 2;
				x2 = tp.x + NODE_W; y2 = tp.y + NODE_H / 2;
			}
		} else {
			// Primarily vertical
			if (dy >= 0) {
				x1 = fp.x + NODE_W / 2; y1 = fp.y + NODE_H;
				x2 = tp.x + NODE_W / 2; y2 = tp.y;
			} else {
				x1 = fp.x + NODE_W / 2; y1 = fp.y;
				x2 = tp.x + NODE_W / 2; y2 = tp.y + NODE_H;
			}
		}

		const adx = Math.abs(x2 - x1);
		const ady = Math.abs(y2 - y1);
		const curve = Math.max(adx, ady) * 0.45 + 20;
		const cdx = (x2 - x1 === 0 ? 0 : Math.sign(x2 - x1)) * curve;
		const cdy = (y2 - y1 === 0 ? 0 : Math.sign(y2 - y1)) * curve;

		const path = `M ${x1} ${y1} C ${x1 + cdx * 0.6} ${y1 + cdy * 0.1}, ${x2 - cdx * 0.6} ${y2 - cdy * 0.1}, ${x2} ${y2}`;
		return { path, midX: (x1 + x2) / 2, midY: (y1 + y2) / 2 };
	}

	let renderedEdges = $derived.by(() => {
		const result: RenderedEdge[] = [];
		const validIds = new Set(topics.map((t) => t.id));
		for (const { from, to } of edges) {
			if (!validIds.has(from) || !validIds.has(to)) continue;
			const fp = positions.get(from);
			const tp = positions.get(to);
			if (!fp || !tp) continue;
			const { path, midX, midY } = edgePath(fp, tp);
			result.push({ from, to, path, midX, midY });
		}
		return result;
	});

	// ── Drag state ─────────────────────────────────────────────────────────────

	let draggingId = $state<string | null>(null);
	let dragStartClient = { x: 0, y: 0 };
	let dragStartPos = { x: 0, y: 0 };
	let dragGroupStart = new Map<string, { x: number; y: number }>();
	let dragMoved = false;

	function onNodePointerDown(e: PointerEvent, id: string) {
		if (e.button !== 0) return;
		e.stopPropagation();
		const el = e.currentTarget as SVGElement;
		el.setPointerCapture(e.pointerId);

		if (!editMode && (e.shiftKey || e.metaKey || e.ctrlKey)) {
			// Toggle highlight only — don't start a drag
			const next = new Set(selectedIds);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			selectedIds = next;
			return;
		}

		if (!editMode && !selectedIds.has(id)) {
			selectedIds = new Set([id]);
		}

		draggingId = id;
		dragStartClient = { x: e.clientX, y: e.clientY };
		dragStartPos = positions.get(id) ?? { x: PAD, y: PAD };
		dragMoved = false;

		// In drag-to-reposition mode, a multi-node selection moves together
		const group = !editMode && selectedIds.size > 1 && selectedIds.has(id) ? selectedIds : new Set([id]);
		dragGroupStart = new Map([...group].map((nid) => [nid, positions.get(nid) ?? { x: PAD, y: PAD }]));
	}

	function onSvgPointerMove(e: PointerEvent) {
		if (!draggingId) return;
		const dx = e.clientX - dragStartClient.x;
		const dy = e.clientY - dragStartClient.y;
		if (!dragMoved && Math.hypot(dx, dy) > DRAG_THRESHOLD) dragMoved = true;
		if (!dragMoved) return;

		const next = { ...storedPositions };
		for (const [nid, start] of dragGroupStart) {
			next[nid] = { x: Math.max(0, start.x + dx), y: Math.max(0, start.y + dy) };
		}
		storedPositions = next;
	}

	async function onSvgPointerUp(e: PointerEvent) {
		if (!draggingId) return;
		const id = draggingId;
		const moved = dragMoved;
		draggingId = null;
		dragMoved = false;
		dragGroupStart = new Map();

		if (moved) {
			await savePositions(storedPositions);
		} else {
			// Treat as click for edge editing
			await handleNodeClick(id);
		}
	}

	function onCanvasPointerDown(e: PointerEvent) {
		// Click on empty canvas clears the highlight
		if (!editMode && e.button === 0) selectedIds = new Set();
	}

	// ── Persistence ────────────────────────────────────────────────────────────

	async function saveEdges(newEdges: Edge[]) {
		await fetch(`/api/courses/${courseId}/concept-edges`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(newEdges)
		});
	}

	async function savePositions(pos: Record<string, { x: number; y: number }>) {
		await fetch(`/api/courses/${courseId}/concept-node-positions`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(pos)
		});
	}

	// ── Edit interactions ──────────────────────────────────────────────────────

	function toggleEdit() {
		editMode = !editMode;
		pendingSource = null;
		selectedIds = new Set();
	}

	async function handleNodeClick(id: string) {
		if (!editMode) return;
		if (pendingSource === null) { pendingSource = id; return; }
		if (pendingSource === id) { pendingSource = null; return; }
		const src = pendingSource;
		pendingSource = null;
		const alreadyLinked = edges.some((e) => e.from === src && e.to === id);
		const newEdges = alreadyLinked
			? edges.filter((e) => !(e.from === src && e.to === id))
			: [...edges, { from: src, to: id }];
		edges = newEdges;
		await saveEdges(newEdges);
	}

	async function removeEdge(edge: RenderedEdge) {
		const newEdges = edges.filter((e) => !(e.from === edge.from && e.to === edge.to));
		edges = newEdges;
		hoveredEdge = null;
		await saveEdges(newEdges);
	}

	// ── SVG Export ─────────────────────────────────────────────────────────────

	function exportSvg() {
		const svgEl = document.querySelector<SVGSVGElement>('.map-svg');
		if (!svgEl) return;

		const rootStyle = getComputedStyle(document.documentElement);
		const varNames = [
			'--bg', '--surface', '--surface-2',
			'--ink', '--ink-2', '--ink-3', '--ink-4',
			'--line', '--line-strong',
			'--accent', '--accent-soft', '--accent-ink',
			'--font'
		];
		const vars: Record<string, string> = {};
		for (const name of varNames) vars[name] = rootStyle.getPropertyValue(name).trim();

		function resolve(str: string): string {
			return str.replace(/var\(\s*(--[^,)]+?)(?:\s*,\s*[^)]+)?\s*\)/g, (_, name) => vars[name] ?? _);
		}
		function walkResolve(el: Element) {
			for (const attr of el.attributes) {
				const resolved = resolve(attr.value);
				if (resolved !== attr.value) el.setAttribute(attr.name, resolved);
			}
			for (const child of el.children) walkResolve(child);
		}

		const clone = svgEl.cloneNode(true) as SVGSVGElement;
		clone.querySelectorAll('[data-edit-only]').forEach((el) => el.remove());
		walkResolve(clone);

		const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
		bg.setAttribute('width', String(svgWidth));
		bg.setAttribute('height', String(svgHeight));
		bg.setAttribute('fill', vars['--bg'] || '#141312');
		clone.insertBefore(bg, clone.firstChild);
		clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

		const svgStr = new XMLSerializer().serializeToString(clone);
		const blob = new Blob([svgStr], { type: 'image/svg+xml' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = `${courseName.toLowerCase().replace(/\s+/g, '-')}-concept-map.svg`;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	}

	// ── Reset layout ───────────────────────────────────────────────────────────

	async function resetLayout() {
		storedPositions = {};
		await savePositions({});
	}
</script>

<div class="shell">
	<header class="topbar">
		<a href="/{courseId}" class="back-link" title="Back to course">
			<svg width="16" height="16" viewBox="0 0 16 16" fill="none">
				<path d="M10 12L6 8l4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
			</svg>
		</a>
		<a href="/{courseId}" class="brand">
			<span class="dot"></span>{courseName}
		</a>
		<span class="sep">/</span>
		<span class="page-title">Concept Map</span>
		<div class="spacer"></div>
		<button class="btn-action" onclick={resetLayout} title="Reset to auto layout">
			<svg width="12" height="12" viewBox="0 0 12 12" fill="none">
				<path d="M1.5 6a4.5 4.5 0 1 0 1-2.8M1.5 1v3h3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
			</svg>
			Reset layout
		</button>
		<button class="btn-action" onclick={exportSvg}>
			<svg width="12" height="12" viewBox="0 0 12 12" fill="none">
				<path d="M6 1v7M3.5 5.5L6 8l2.5-2.5M2 10h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
			</svg>
			Export SVG
		</button>
		<button class="btn-edit" class:active={editMode} onclick={toggleEdit}>
			{editMode ? 'Done' : 'Connect'}
		</button>
	</header>

	{#if editMode}
		<div class="hint" data-edit-only="1">
			{#if pendingSource}
				{@const src = topics.find((t) => t.id === pendingSource)}
				Click another concept to connect or disconnect from <strong>{src?.title ?? ''}</strong>. Click the same concept to cancel.
			{:else}
				Drag concepts to reposition. Click a concept to select it as source, then click another to draw or remove a connection.
			{/if}
		</div>
	{:else}
		<div class="hint-quiet">
			Drag to reposition &middot; Shift-click to highlight multiple and drag them together &middot; <button class="link-btn" onclick={toggleEdit}>Edit connections</button>
		</div>
	{/if}

	<div class="canvas-wrap">
		{#if topics.length === 0}
			<div class="empty">
				<p>No concepts in the Topic Bank yet.</p>
				<p class="sub">Add topics to the bank in the course sidebar, then come back to map their connections.</p>
				<a href="/{courseId}" class="btn-primary">Go to course</a>
			</div>
		{:else}
			<svg
				width={svgWidth}
				height={svgHeight}
				class="map-svg"
				class:dragging={!!draggingId}
				role="img"
				aria-label="Concept map for {courseName}"
				onpointerdown={onCanvasPointerDown}
				onpointermove={onSvgPointerMove}
				onpointerup={onSvgPointerUp}
			>
				<defs>
					<marker id="arrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
						<path d="M0,0 L0,6 L8,3 z" fill="var(--accent)" />
					</marker>
					<marker id="arrow-dim" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
						<path d="M0,0 L0,6 L8,3 z" fill="var(--ink-4)" />
					</marker>
					<filter id="node-shadow" x="-20%" y="-20%" width="140%" height="140%">
						<feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="oklch(0 0 0 / 0.25)" />
					</filter>
				</defs>

				<!-- Edges -->
				{#each renderedEdges as edge (edge.from + '-' + edge.to)}
					{@const hovered = hoveredEdge?.from === edge.from && hoveredEdge?.to === edge.to}
					<g
						onmouseenter={() => (hoveredEdge = { from: edge.from, to: edge.to })}
						onmouseleave={() => (hoveredEdge = null)}
						role="graphics-symbol"
						aria-label="{topics.find((t) => t.id === edge.from)?.title ?? edge.from} → {topics.find((t) => t.id === edge.to)?.title ?? edge.to}"
					>
						<path
							d={edge.path}
							fill="none"
							stroke="transparent"
							stroke-width="16"
							style="cursor: {editMode ? 'pointer' : 'default'}"
							data-edit-only="1"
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
								data-edit-only="1"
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
				{#each topics as topic (topic.id)}
					{@const pos = positions.get(topic.id) ?? { x: PAD, y: PAD }}
					{@const isPending = pendingSource === topic.id}
					{@const isTarget = editMode && pendingSource !== null && pendingSource !== topic.id}
					{@const alreadyLinked = pendingSource !== null && edges.some((e) => e.from === pendingSource && e.to === topic.id)}
					{@const isDragging = draggingId === topic.id}
					{@const isSelected = !editMode && selectedIds.has(topic.id)}
					<g
						transform="translate({pos.x},{pos.y})"
						style="cursor: grab; user-select: none; outline: none;"
						class:node-dragging={isDragging}
						role="button"
						aria-label="{topic.title}"
						tabindex="0"
						onpointerdown={(e) => onNodePointerDown(e, topic.id)}
						onkeydown={(e) => e.key === 'Enter' && handleNodeClick(topic.id)}
					>
						{#if isSelected}
							<rect
								x="-4" y="-4"
								width={NODE_W + 8}
								height={NODE_H + 8}
								rx="15"
								fill="none"
								stroke="var(--accent)"
								stroke-width="2"
								stroke-dasharray="4 3"
								opacity="0.7"
								data-edit-only="1"
							/>
						{/if}
						<rect
							width={NODE_W}
							height={NODE_H}
							rx="12"
							fill={isSelected ? 'var(--accent-soft)' : 'var(--surface)'}
							stroke={isPending
								? 'var(--accent)'
								: isTarget && alreadyLinked
									? 'oklch(0.65 0.18 25)'
									: isTarget
										? 'var(--accent-ink)'
										: isDragging
											? 'var(--accent)'
											: isSelected
												? 'var(--accent)'
												: 'var(--line-strong)'}
							stroke-width={isPending || isDragging || isTarget || isSelected ? 2 : 1}
							filter={isDragging ? 'url(#node-shadow)' : undefined}
						/>
						<text
							x={NODE_W / 2}
							y={NODE_H / 2}
							text-anchor="middle"
							dominant-baseline="central"
							font-size="13"
							font-weight="500"
							fill={isPending ? 'var(--accent-ink)' : 'var(--ink)'}
							style="font-family:var(--font);pointer-events:none;user-select:none"
						>
							{topic.title.length > 20 ? topic.title.slice(0, 19) + '…' : topic.title}
						</text>
						{#if editMode && isPending}
							<text
								x={NODE_W / 2}
								y={NODE_H + 14}
								text-anchor="middle"
								font-size="10"
								fill="var(--accent-ink)"
								style="font-family:var(--font);pointer-events:none;user-select:none"
								data-edit-only="1"
							>source</text>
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
		padding: 0 20px;
		background: var(--surface);
		border-bottom: 1px solid var(--line);
		flex-shrink: 0;
	}

	.back-link {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 6px;
		color: var(--ink-3);
		text-decoration: none;
		flex-shrink: 0;
		transition: color 0.12s, background 0.12s;
	}
	.back-link:hover { color: var(--ink); background: var(--surface-2); }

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
		flex-shrink: 0;
	}
	.brand:hover { color: var(--accent-ink); }

	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--accent);
		display: inline-block;
		flex-shrink: 0;
	}

	.sep { color: var(--ink-4); font-size: 18px; line-height: 1; }

	.page-title { font-size: 14px; font-weight: 500; color: var(--ink-2); }

	.spacer { flex: 1; }

	.btn-action {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 5px 12px;
		border: 1px solid var(--line-strong);
		border-radius: 6px;
		background: transparent;
		color: var(--ink-3);
		font-size: 12px;
		font-weight: 500;
		cursor: pointer;
		transition: all 0.15s;
		flex-shrink: 0;
	}
	.btn-action:hover {
		border-color: var(--accent);
		color: var(--accent-ink);
		background: var(--accent-soft);
	}

	.btn-edit {
		background: transparent;
		border: 1px solid var(--line-strong);
		border-radius: 6px;
		padding: 5px 12px;
		font-size: 13px;
		color: var(--ink-2);
		cursor: pointer;
		transition: border-color 0.12s, color 0.12s, background 0.12s;
		flex-shrink: 0;
	}
	.btn-edit:hover { border-color: var(--accent); color: var(--accent-ink); }
	.btn-edit.active {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent-ink);
	}

	.hint {
		background: var(--accent-soft);
		border-bottom: 1px solid oklch(0.3 0.06 195);
		color: var(--accent-ink);
		padding: 8px 24px;
		font-size: 13px;
		flex-shrink: 0;
	}
	.hint strong { font-weight: 600; color: var(--ink); }

	.hint-quiet {
		padding: 6px 24px;
		font-size: 12px;
		color: var(--ink-4);
		border-bottom: 1px solid var(--line);
		flex-shrink: 0;
		background: var(--surface);
	}

	.link-btn {
		background: none;
		border: none;
		padding: 0;
		color: var(--ink-3);
		font-size: 12px;
		cursor: pointer;
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	.link-btn:hover { color: var(--accent-ink); }

	.canvas-wrap {
		flex: 1;
		overflow: auto;
	}

	.map-svg {
		display: block;
	}

	.map-svg.dragging {
		cursor: grabbing;
	}

	:global(.node-dragging) {
		opacity: 0.9;
	}

	.empty {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		height: 400px;
		color: var(--ink-3);
		font-size: 15px;
		text-align: center;
		padding: 0 24px;
	}
	.empty .sub {
		font-size: 13px;
		color: var(--ink-4);
		max-width: 360px;
	}

	.btn-primary {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		background: var(--accent);
		color: var(--ink);
		border: none;
		border-radius: var(--radius);
		padding: 7px 14px;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		text-decoration: none;
		transition: opacity 0.12s;
		margin-top: 6px;
	}
	.btn-primary:hover { opacity: 0.85; }
</style>
