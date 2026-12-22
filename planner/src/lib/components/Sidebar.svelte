<script lang="ts">
	import type { Course, BankTopic } from '$lib/types.js';
	import { weekProgress, uid } from '$lib/utils.js';

	interface Resource {
		filename: string;
		displayName: string;
		size: number;
		type: 'pdf' | 'image';
	}

	interface Props {
		courseId: string;
		course: Course;
		activeIdx: number;
		collapsed: boolean;
		onUpdateCourse: (course: Course) => void;
		onSelectWeek: (idx: number) => void;
		onSetWeeksCount: (n: number) => void;
		onToggleCollapse: () => void;
	}

	let {
		courseId,
		course,
		activeIdx,
		collapsed,
		onUpdateCourse,
		onSelectWeek,
		onSetWeeksCount,
		onToggleCollapse
	}: Props = $props();

	const C = 2 * Math.PI * 8;

	let bankOpen = $state(true);
	let newBankTitle = $state('');

	// Resources
	let resourcesOpen = $state(true);
	let resources = $state<Resource[]>([]);
	let uploading = $state(false);
	let resFileInput = $state<HTMLInputElement>(null!);

	$effect(() => {
		fetch(`/api/courses/${courseId}/resources`)
			.then((r) => r.json())
			.then((data) => { resources = data; });
	});

	async function uploadResource(e: Event) {
		const files = Array.from((e.target as HTMLInputElement).files ?? []);
		if (!files.length) return;
		uploading = true;
		try {
			for (const file of files) {
				const form = new FormData();
				form.append('file', file);
				const res = await fetch(`/api/courses/${courseId}/resources`, { method: 'POST', body: form });
				if (!res.ok) { alert(`Upload failed for ${file.name}`); continue; }
				const resource = await res.json();
				resources = [...resources, { ...resource, size: file.size, type: file.type === 'application/pdf' ? 'pdf' : 'image' }];
			}
		} finally {
			uploading = false;
			resFileInput.value = '';
		}
	}

	async function deleteResource(filename: string) {
		await fetch(`/api/courses/${courseId}/resources/${filename}`, { method: 'DELETE' });
		resources = resources.filter((r) => r.filename !== filename);
	}

	function formatSize(bytes: number): string {
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	}

	function addBankTopic() {
		const title = newBankTitle.trim();
		if (!title) return;
		const bank = [...(course.topicBank ?? []), { id: uid(), title }];
		onUpdateCourse({ ...course, topicBank: bank });
		newBankTitle = '';
	}

	function deleteBankTopic(id: string) {
		onUpdateCourse({ ...course, topicBank: (course.topicBank ?? []).filter((t) => t.id !== id) });
	}

	function updateBankTopic(id: string, title: string) {
		onUpdateCourse({
			...course,
			topicBank: (course.topicBank ?? []).map((t) => (t.id === id ? { ...t, title } : t))
		});
	}

	function moveBankTopic(id: string, dir: -1 | 1) {
		const bank = [...(course.topicBank ?? [])];
		const i = bank.findIndex((t) => t.id === id);
		const j = i + dir;
		if (i === -1 || j < 0 || j >= bank.length) return;
		[bank[i], bank[j]] = [bank[j], bank[i]];
		onUpdateCourse({ ...course, topicBank: bank });
	}
</script>

<aside class={'sidebar' + (collapsed ? ' collapsed' : '')}>
	<button
		class="sidebar-toggle"
		onclick={onToggleCollapse}
		aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
		title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
	>
		<svg
			width="10"
			height="10"
			viewBox="0 0 10 10"
			fill="none"
			style={collapsed ? 'transform: rotate(180deg)' : ''}
		>
			<path
				d="M6.5 1.5L2.5 5l4 3.5"
				stroke="currentColor"
				stroke-width="1.4"
				stroke-linecap="round"
				stroke-linejoin="round"
			/>
		</svg>
	</button>

	{#if !collapsed}
		<div class="course-block">
			<div class="label">Course</div>
			<input
				class="course-name-input"
				value={course.name}
				placeholder="Untitled Course"
				oninput={(e) => onUpdateCourse({ ...course, name: (e.target as HTMLInputElement).value })}
			/>
			<input
				class="course-code-input"
				value={course.code}
				placeholder="e.g. CS 245 — Data Structures"
				oninput={(e) => onUpdateCourse({ ...course, code: (e.target as HTMLInputElement).value })}
			/>
		</div>

		<div class="weeks-config">
			<span>Weeks</span>
			<div class="stepper">
				<button onclick={() => onSetWeeksCount(course.weeksCount - 1)} aria-label="Fewer weeks">−</button>
				<input
					type="number"
					min="1"
					max="40"
					value={course.weeksCount}
					onchange={(e) => {
						const v = parseInt((e.target as HTMLInputElement).value || '0', 10);
						if (!isNaN(v)) onSetWeeksCount(v);
					}}
				/>
				<button onclick={() => onSetWeeksCount(course.weeksCount + 1)} aria-label="More weeks">+</button>
			</div>
		</div>
	{/if}

	<div class="weeks-list">
		<!-- Course overview item -->
		<div
			class={'week-item' + (activeIdx === -1 ? ' active' : '')}
			onclick={() => onSelectWeek(-1)}
			style="margin-bottom: 6px;"
			role="button"
			tabindex="0"
			title={collapsed ? 'Course Overview' : undefined}
			onkeydown={(e) => e.key === 'Enter' && onSelectWeek(-1)}
		>
			<div class="ring">
				<svg width="22" height="22">
					<rect x="3" y="3" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.2" style="color: var(--ink-3)" />
					<rect x="6" y="6" width="4" height="4" fill="currentColor" style="color: var(--ink-3)" />
					<rect x="12" y="6" width="4" height="4" fill="currentColor" style="color: var(--ink-3)" />
					<rect x="6" y="12" width="4" height="4" fill="currentColor" style="color: var(--ink-3)" />
					<rect x="12" y="12" width="4" height="4" fill="currentColor" style="color: var(--ink-3)" />
				</svg>
			</div>
			<div class="title">Course Overview</div>
		</div>

		<div
			class={'week-item' + (activeIdx === -2 ? ' active' : '')}
			onclick={() => onSelectWeek(-2)}
			style="margin-bottom: 6px;"
			role="button"
			tabindex="0"
			title={collapsed ? 'Calendar' : undefined}
			onkeydown={(e) => e.key === 'Enter' && onSelectWeek(-2)}
		>
			<div class="ring">
				<svg width="22" height="22" viewBox="0 0 22 22" fill="none">
					<rect
						x="4"
						y="5"
						width="14"
						height="13"
						rx="2"
						stroke="currentColor"
						stroke-width="1.2"
						style="color: var(--ink-3)"
					/>
					<path d="M4 9h14" stroke="currentColor" stroke-width="1.2" style="color: var(--ink-3)" />
					<path
						d="M7.5 3.5v3M14.5 3.5v3"
						stroke="currentColor"
						stroke-width="1.3"
						stroke-linecap="round"
						style="color: var(--ink-3)"
					/>
				</svg>
			</div>
			<div class="title">Calendar</div>
		</div>

		{#each course.weeks as week, i}
			{@const { done, total, ratio } = weekProgress(week)}
			{@const isComplete = total > 0 && done === total}
			<div
				class={'week-item' + (i === activeIdx ? ' active' : '')}
				onclick={() => onSelectWeek(i)}
				role="button"
				tabindex="0"
				title={collapsed ? (week.title || 'Untitled') : undefined}
				onkeydown={(e) => e.key === 'Enter' && onSelectWeek(i)}
			>
				<div class={'ring' + (isComplete ? ' complete' : '')}>
					<svg width="22" height="22">
						<circle cx="11" cy="11" r="8" fill="none" stroke-width="2" class="ring-bg" />
						<circle
							cx="11"
							cy="11"
							r="8"
							fill="none"
							stroke-width="2"
							class="ring-fg"
							stroke-dasharray={C}
							stroke-dashoffset={C * (1 - ratio)}
							stroke-linecap="round"
						/>
					</svg>
					{#if isComplete}<span class="check">✓</span>{/if}
				</div>
				<div>
					<div class="num">Week {String(i + 1).padStart(2, '0')}</div>
					<div class={'title' + (!week.title ? ' empty-title' : '')}>{week.title || 'Untitled'}</div>
				</div>
				<div class="week-count" style="font-size: 10.5px; color: var(--ink-4); font-family: var(--mono); font-variant-numeric: tabular-nums;">
					{total > 0 ? `${done}/${total}` : '—'}
				</div>
			</div>
		{/each}
	</div>

	{#if !collapsed}
	<!-- Resources -->
	<div class="bank-section">
		<button class="bank-toggle" onclick={() => (resourcesOpen = !resourcesOpen)}>
			<span class="bank-label">Resources</span>
			<span class="bank-count">{resources.length}</span>
			<svg class={'bank-chevron' + (resourcesOpen ? ' open' : '')} viewBox="0 0 12 12" fill="none" width="10" height="10">
				<path d="M4 2 L8 6 L4 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</button>

		{#if resourcesOpen}
			<div class="bank-body res-body">
				{#each resources as res (res.filename)}
					<div class="res-item">
						{#if res.type === 'pdf'}
							<svg class="res-icon res-icon-pdf" viewBox="0 0 14 14" fill="none" width="14" height="14">
								<rect x="1.5" y="1" width="9" height="12" rx="1" stroke="currentColor" stroke-width="1.2"/>
								<path d="M4 1v3.5h4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
								<path d="M3.5 7.5h4M3.5 9.5h3" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>
								<rect x="8" y="8" width="4.5" height="3.5" rx="0.6" fill="currentColor" style="color: var(--accent)"/>
								<text x="8.2" y="11" font-size="2.5" fill="white" font-weight="700">PDF</text>
							</svg>
						{:else}
							<svg class="res-icon res-icon-img" viewBox="0 0 14 14" fill="none" width="14" height="14">
								<rect x="1" y="2.5" width="12" height="9" rx="1.2" stroke="currentColor" stroke-width="1.2"/>
								<circle cx="4.5" cy="5.5" r="1" fill="currentColor" style="color: var(--ink-3)"/>
								<path d="M1 9.5l3-2.5 3 2.5 2.5-3 3.5 3.5" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/>
							</svg>
						{/if}
						<a
							class="res-name"
							href="/api/courses/{courseId}/resources/{res.filename}"
							target="_blank"
							rel="noopener noreferrer"
							title="{res.displayName} ({formatSize(res.size)})"
						>{res.displayName}</a>
						<button class="icon-btn danger" onclick={() => deleteResource(res.filename)} aria-label="Remove resource">
							<svg width="11" height="11" viewBox="0 0 14 14" fill="none">
								<path d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4M6 6.5v3.5M8 6.5v3.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
							</svg>
						</button>
					</div>
				{/each}

				<input bind:this={resFileInput} type="file" accept=".pdf,image/*" multiple onchange={uploadResource} style="display:none" />
				<button class="res-upload-btn" onclick={() => resFileInput.click()} disabled={uploading}>
					{#if uploading}
						Uploading…
					{:else}
						<span>+</span> Upload PDF or image
					{/if}
				</button>
			</div>
		{/if}
	</div>

	<!-- Topic Bank -->
	<div class="bank-section">
		<button class="bank-toggle" onclick={() => (bankOpen = !bankOpen)}>
			<span class="bank-label">Topic Bank</span>
			<span class="bank-count">{(course.topicBank ?? []).length}</span>
			<svg class={'bank-chevron' + (bankOpen ? ' open' : '')} viewBox="0 0 12 12" fill="none" width="10" height="10">
				<path d="M4 2 L8 6 L4 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</button>

		{#if bankOpen}
			<div class="bank-body">
				{#each course.topicBank ?? [] as bt, i (bt.id)}
					{@const total = (course.topicBank ?? []).length}
					<div class="bank-item">
						<div class="bank-item-order">
							<button
								class="bank-order-btn"
								onclick={() => moveBankTopic(bt.id, -1)}
								disabled={i === 0}
								aria-label="Move up"
								title="Move up"
							>
								<svg width="9" height="9" viewBox="0 0 10 10" fill="none">
									<path d="M2 6.5L5 3.5L8 6.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
								</svg>
							</button>
							<button
								class="bank-order-btn"
								onclick={() => moveBankTopic(bt.id, 1)}
								disabled={i === total - 1}
								aria-label="Move down"
								title="Move down"
							>
								<svg width="9" height="9" viewBox="0 0 10 10" fill="none">
									<path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
								</svg>
							</button>
						</div>
						<input
							class="bank-item-input"
							value={bt.title}
							placeholder="Topic name"
							onchange={(e) => updateBankTopic(bt.id, (e.target as HTMLInputElement).value)}
						/>
						<button class="icon-btn danger" onclick={() => deleteBankTopic(bt.id)} aria-label="Remove">
							<svg width="11" height="11" viewBox="0 0 14 14" fill="none">
								<path d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4M6 6.5v3.5M8 6.5v3.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
							</svg>
						</button>
					</div>
				{/each}

				<form
					class="bank-add-row"
					onsubmit={(e) => { e.preventDefault(); addBankTopic(); }}
				>
					<input
						class="bank-add-input"
						bind:value={newBankTitle}
						placeholder="Add topic to bank…"
					/>
					<button type="submit" class="bank-add-btn" aria-label="Add">+</button>
				</form>
			</div>
		{/if}
	</div>
	{/if}
</aside>
