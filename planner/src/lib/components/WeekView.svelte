<script lang="ts">
	import type { Week, Topic, Assignment, BankTopic, Day, Quiz } from '$lib/types.js';
	import { ASSIGNMENT_TYPES } from '$lib/types.js';
	import { weekProgress, uid, topicState, makeDay, formatShortDate } from '$lib/utils.js';
	import TopicItem from './TopicItem.svelte';
	import AssignmentCard from './AssignmentCard.svelte';
	import SlidesEditor from './SlidesEditor.svelte';
	import UbDSection from './UbDSection.svelte';
	import LessonDesign from './LessonDesign.svelte';
	import MultilingualSection from './MultilingualSection.svelte';
	import WeekMultilingualSection from './WeekMultilingualSection.svelte';
	import QuizCard from './QuizCard.svelte';

	interface Props {
		courseId: string;
		week: Week;
		weekIdx: number;
		totalWeeks: number;
		allWeeks: Week[];
		dayDates: (Date | null)[];
		topicBank: BankTopic[];
		enduringUnderstandingBank: string[];
		essentialQuestionBank: string[];
		onUpdate: (week: Week) => void;
		onUpdateUbdBanks: (euBank: string[], eqBank: string[]) => void;
		onMoveDay: (fromDayIdx: number, toWeekIdx: number, toPosition: number) => void;
		onMoveQuiz: (quizId: string, toWeekIdx: number, toDayIdx: number) => void;
		onActiveDayChange?: (dayIdx: number) => void;
	}

	let {
		courseId,
		week,
		weekIdx,
		totalWeeks,
		allWeeks,
		dayDates,
		topicBank,
		enduringUnderstandingBank,
		essentialQuestionBank,
		onUpdate,
		onUpdateUbdBanks,
		onMoveDay,
		onMoveQuiz,
		onActiveDayChange
	}: Props = $props();

	let activeDayIdx = $state(0);
	// The day actually displayed (activeDay falls back to day 0 when the index is out of range).
	const shownDayIdx = $derived(week.days[activeDayIdx] ? activeDayIdx : 0);
	$effect(() => {
		// weekIdx is read so a week switch always re-reports, even if the shown day is unchanged
		void weekIdx;
		onActiveDayChange?.(shownDayIdx);
	});
	let slidesOpen = $state(false);
	let topicsOpen = $state(true);
	let assignmentsOpen = $state(true);
	let quizzesOpen = $state(true);
	let bankPickerOpen = $state(false);

	// Slide attachment state
	let editingSlideLink = $state(false);
	let slideLinkDraft = $state('');
	let slidePdfUploading = $state(false);
	let slidePdfInput: HTMLInputElement | undefined = $state();

	let activeDay = $derived(week.days[activeDayIdx] ?? week.days[0]);
	let progress = $derived(weekProgress(week));
	let complete = $derived(progress.total > 0 && progress.done === progress.total);

	const REGULAR_ASSIGNMENT_TYPES = ASSIGNMENT_TYPES.filter((t) => t.id !== 'extra-credit');

	let assignmentFilter = $state('all');
	let visibleAssignments = $derived(
		assignmentFilter === 'all'
			? activeDay.assignments.filter((a) => a.type !== 'extra-credit')
			: activeDay.assignments.filter((a) => a.type === assignmentFilter)
	);
	let extraCreditAssignments = $derived(activeDay.assignments.filter((a) => a.type === 'extra-credit'));
	let assignmentCounts = $derived({
		all: activeDay.assignments.filter((a) => a.type !== 'extra-credit').length,
		'in-class': activeDay.assignments.filter((a) => a.type === 'in-class').length,
		lab: activeDay.assignments.filter((a) => a.type === 'lab').length,
		project: activeDay.assignments.filter((a) => a.type === 'project').length
	});

	// Topic drag state
	let topicDragId = $state<string | null>(null);
	let topicOverId = $state<string | null>(null);
	let topicOverPos = $state<'top' | 'bottom' | null>(null);

	// Assignment drag state
	let asgDragId = $state<string | null>(null);
	let asgOverId = $state<string | null>(null);
	let asgOverPos = $state<'top' | 'bottom' | null>(null);

	// Move day dialog state
	let moveDayOpen = $state(false);
	let moveTargetWeekIdx = $state(0);
	let moveTargetPosition = $state(0);

	function getMoveOptions(targetWeekIdx: number, currentDayIdx: number) {
		if (targetWeekIdx === weekIdx) {
			return week.days
				.map((d, i) => ({ value: i, label: `Day ${i + 1}` + (d.title ? ` · ${d.title}` : '') }))
				.filter((_, i) => i !== currentDayIdx);
		}
		const tw = allWeeks[targetWeekIdx];
		if (!tw) return [];
		const opts = tw.days.map((d, i) => ({
			value: i,
			label: `Day ${i + 1}` + (d.title ? ` · ${d.title}` : '')
		}));
		opts.push({ value: tw.days.length, label: tw.days.length === 0 ? 'First day' : 'After last day' });
		return opts;
	}

	let movePositionOptions = $derived(getMoveOptions(moveTargetWeekIdx, activeDayIdx));

	function openMoveDialog() {
		moveTargetWeekIdx = weekIdx;
		const opts = getMoveOptions(weekIdx, activeDayIdx);
		moveTargetPosition = opts[0]?.value ?? 0;
		moveDayOpen = true;
	}

	function onMoveWeekChange() {
		const opts = getMoveOptions(moveTargetWeekIdx, activeDayIdx);
		moveTargetPosition = opts[0]?.value ?? 0;
	}

	// Move quiz dialog state
	let moveQuizOpen = $state(false);
	let movingQuizId = $state('');
	let quizMoveTargetWeekIdx = $state(0);
	let quizMoveTargetDayIdx = $state(0);

	function getQuizDayOptions(targetWeekIdx: number) {
		const tw = allWeeks[targetWeekIdx];
		if (!tw) return [];
		return tw.days
			.map((d, i) => ({ value: i, label: `Day ${i + 1}` + (d.title ? ` · ${d.title}` : '') }))
			.filter((_, i) => !(targetWeekIdx === weekIdx && i === activeDayIdx));
	}

	let quizDayOptions = $derived(getQuizDayOptions(quizMoveTargetWeekIdx));

	function openQuizMoveDialog(quizId: string) {
		movingQuizId = quizId;
		quizMoveTargetWeekIdx = weekIdx;
		const opts = getQuizDayOptions(weekIdx);
		quizMoveTargetDayIdx = opts[0]?.value ?? 0;
		moveQuizOpen = true;
	}

	function onQuizMoveWeekChange() {
		const opts = getQuizDayOptions(quizMoveTargetWeekIdx);
		quizMoveTargetDayIdx = opts[0]?.value ?? 0;
	}

	function commitQuizMove() {
		moveQuizOpen = false;
		onMoveQuiz(movingQuizId, quizMoveTargetWeekIdx, quizMoveTargetDayIdx);
	}

	function commitMoveDay() {
		const fromIdx = activeDayIdx;
		const sameWeek = moveTargetWeekIdx === weekIdx;
		moveDayOpen = false;
		if (sameWeek) {
			activeDayIdx = moveTargetPosition;
		} else if (week.days.length > 1) {
			activeDayIdx = fromIdx > 0 ? fromIdx - 1 : 0;
		}
		onMoveDay(fromIdx, moveTargetWeekIdx, moveTargetPosition);
	}

	function selectDay(idx: number) {
		onTopicDragEnd();
		onAsgDragEnd();
		activeDayIdx = idx;
		assignmentFilter = 'all';
		editingSlideLink = false;
	}

	// Day CRUD
	function addDay() {
		const newIdx = week.days.length;
		onUpdate({ ...week, days: [...week.days, makeDay()] });
		activeDayIdx = newIdx;
	}

	function removeDay(idx: number) {
		if (week.days.length <= 1) return;
		const days = week.days.filter((_, i) => i !== idx);
		if (activeDayIdx >= days.length) activeDayIdx = days.length - 1;
		onUpdate({ ...week, days });
	}

	function updateDay(idx: number, day: Day) {
		onUpdate({ ...week, days: week.days.map((d, i) => (i === idx ? day : d)) });
	}

	// Topic CRUD
	function addTopic() {
		updateDay(activeDayIdx, { ...activeDay, topics: [...activeDay.topics, { id: uid(), title: '', done: false, expanded: true, subtopics: [] }] });
	}

	function addTopicFromBank(bt: BankTopic) {
		updateDay(activeDayIdx, { ...activeDay, topics: [...activeDay.topics, { id: uid(), title: bt.title, done: false, expanded: true, subtopics: [] }] });
		bankPickerOpen = false;
	}

	function updateTopic(id: string, topic: Topic) {
		updateDay(activeDayIdx, { ...activeDay, topics: activeDay.topics.map((t) => (t.id === id ? topic : t)) });
	}

	function deleteTopic(id: string) {
		updateDay(activeDayIdx, { ...activeDay, topics: activeDay.topics.filter((t) => t.id !== id) });
	}

	// Assignment CRUD
	function addAssignment(type: Assignment['type']) {
		updateDay(activeDayIdx, {
			...activeDay,
			assignments: [
				...activeDay.assignments,
				{ id: uid(), type, title: '', files: [{ id: uid(), name: 'README.md', language: 'markdown', content: '' }], expanded: true }
			]
		});
	}

	function updateAssignment(id: string, a: Assignment) {
		updateDay(activeDayIdx, { ...activeDay, assignments: activeDay.assignments.map((x) => (x.id === id ? a : x)) });
	}

	function deleteAssignment(id: string) {
		updateDay(activeDayIdx, { ...activeDay, assignments: activeDay.assignments.filter((a) => a.id !== id) });
	}

	// Slide attachment
	function startEditSlideLink() {
		slideLinkDraft = activeDay.slideLink ?? '';
		editingSlideLink = true;
	}

	function commitSlideLink(e: Event) {
		e.preventDefault();
		const val = slideLinkDraft.trim();
		updateDay(activeDayIdx, { ...activeDay, slideLink: val || undefined });
		editingSlideLink = false;
	}

	async function handleSlidePdfUpload(e: Event) {
		const file = (e.target as HTMLInputElement).files?.[0];
		if (!file) return;
		slidePdfUploading = true;
		try {
			const form = new FormData();
			form.append('file', file);
			const res = await fetch(`/api/courses/${courseId}/resources`, { method: 'POST', body: form });
			if (res.ok) {
				const { filename } = (await res.json()) as { filename: string };
				updateDay(activeDayIdx, { ...activeDay, slideResourceName: filename });
			}
		} finally {
			slidePdfUploading = false;
			if (slidePdfInput) slidePdfInput.value = '';
		}
	}

	// Quiz CRUD
	function addQuiz() {
		updateDay(activeDayIdx, {
			...activeDay,
			quizzes: [...(activeDay.quizzes ?? []), { id: uid(), title: '', questions: [], expanded: true }]
		});
	}

	function updateQuiz(id: string, quiz: Quiz) {
		updateDay(activeDayIdx, {
			...activeDay,
			quizzes: (activeDay.quizzes ?? []).map((q) => (q.id === id ? quiz : q))
		});
	}

	function deleteQuiz(id: string) {
		updateDay(activeDayIdx, {
			...activeDay,
			quizzes: (activeDay.quizzes ?? []).filter((q) => q.id !== id)
		});
	}

	// Topic drag
	function onTopicDragStart(id: string) {
		return (e: DragEvent) => { topicDragId = id; e.dataTransfer!.effectAllowed = 'move'; };
	}
	function onTopicDragEnd() { topicDragId = null; topicOverId = null; topicOverPos = null; }
	function onTopicDragOver(id: string) {
		return (e: DragEvent) => {
			if (!topicDragId || topicDragId === id) return;
			e.preventDefault();
			e.dataTransfer!.dropEffect = 'move';
			const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
			topicOverId = id;
			topicOverPos = e.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
		};
	}
	function onTopicDrop(targetId: string) {
		return (e: DragEvent) => {
			e.preventDefault();
			if (!topicDragId || topicDragId === targetId) { onTopicDragEnd(); return; }
			const items = [...activeDay.topics];
			const fromIdx = items.findIndex((t) => t.id === topicDragId);
			let toIdx = items.findIndex((t) => t.id === targetId);
			if (fromIdx === -1 || toIdx === -1) { onTopicDragEnd(); return; }
			if (topicOverPos === 'bottom') toIdx += 1;
			if (fromIdx < toIdx) toIdx -= 1;
			if (fromIdx !== toIdx) {
				const [moved] = items.splice(fromIdx, 1);
				items.splice(toIdx, 0, moved);
				updateDay(activeDayIdx, { ...activeDay, topics: items });
			}
			onTopicDragEnd();
		};
	}

	// Assignment drag
	function onAsgDragStart(id: string) {
		return (e: DragEvent) => { asgDragId = id; e.dataTransfer!.effectAllowed = 'move'; };
	}
	function onAsgDragEnd() { asgDragId = null; asgOverId = null; asgOverPos = null; }
	function onAsgDragOver(id: string) {
		return (e: DragEvent) => {
			if (!asgDragId || asgDragId === id) return;
			e.preventDefault();
			e.dataTransfer!.dropEffect = 'move';
			const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
			asgOverId = id;
			asgOverPos = e.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
		};
	}
	function onAsgDrop(targetId: string) {
		return (e: DragEvent) => {
			e.preventDefault();
			if (!asgDragId || asgDragId === targetId) { onAsgDragEnd(); return; }
			const items = [...activeDay.assignments];
			const fromIdx = items.findIndex((a) => a.id === asgDragId);
			let toIdx = items.findIndex((a) => a.id === targetId);
			if (fromIdx === -1 || toIdx === -1) { onAsgDragEnd(); return; }
			if (asgOverPos === 'bottom') toIdx += 1;
			if (fromIdx < toIdx) toIdx -= 1;
			if (fromIdx !== toIdx) {
				const [moved] = items.splice(fromIdx, 1);
				items.splice(toIdx, 0, moved);
				updateDay(activeDayIdx, { ...activeDay, assignments: items });
			}
			onAsgDragEnd();
		};
	}
</script>

<div>
	<div class="week-header">
		<div style="flex: 1; min-width: 0;">
			<div class="eyebrow">Week {String(weekIdx + 1).padStart(2, '0')} of {totalWeeks}</div>
			<input
				class="week-title-input"
				value={week.title}
				placeholder="Untitled week — name this topic block"
				oninput={(e) => onUpdate({ ...week, title: (e.target as HTMLInputElement).value })}
			/>
		</div>
		<div class="week-meta">
			{#if complete}
				<div class="pill complete">✓ Complete</div>
			{:else if progress.total > 0}
				<div class="pill">{progress.done}/{progress.total} done</div>
			{:else}
				<div class="pill" style="color: var(--ink-4)">Empty</div>
			{/if}
		</div>
	</div>

	<UbDSection
		enduringUnderstandings={week.enduringUnderstandings ?? []}
		essentialQuestions={week.essentialQuestions ?? []}
		performanceTasks={week.performanceTasks ?? ''}
		otherEvidence={week.otherEvidence ?? ''}
		{enduringUnderstandingBank}
		{essentialQuestionBank}
		onUpdate={(eu, eq, pt, oe) =>
			onUpdate({ ...week, enduringUnderstandings: eu, essentialQuestions: eq, performanceTasks: pt, otherEvidence: oe })}
		onUpdateBanks={onUpdateUbdBanks}
	/>

	<WeekMultilingualSection
		support={week.multilingualSupport ?? {}}
		onUpdate={(ml) => onUpdate({ ...week, multilingualSupport: ml })}
	/>

	<!-- Day tabs -->
	<div class="day-tabs">
		{#each week.days as day, i}
			{@const date = dayDates[i]}
			<button class={'day-tab' + (activeDayIdx === i ? ' active' : '')} onclick={() => selectDay(i)}>
				Day {i + 1}{#if day.title}<span class="day-tab-subtitle">· {day.title}</span>{/if}
				{#if date}<span class="day-tab-date">· {formatShortDate(date)}</span>{/if}
			</button>
		{/each}
		<button class="add-day-btn" onclick={addDay}>+ Day</button>
	</div>

	{#if activeDay}
		<div class="day-header">
			<input
				class="day-title-input"
				value={activeDay.title}
				placeholder="Day {activeDayIdx + 1} — optional title (e.g. Variables &amp; Types)"
				oninput={(e) => updateDay(activeDayIdx, { ...activeDay, title: (e.target as HTMLInputElement).value })}
			/>
			<a
				href="/{courseId}/export/lesson/{weekIdx}/{activeDayIdx}"
				target="_blank"
				class="remove-day-btn"
				style="text-decoration:none;"
			>Print lesson plan</a>
			<button class="move-day-btn" onclick={openMoveDialog}>Move day…</button>
			{#if week.days.length > 1}
				<button class="remove-day-btn" onclick={() => removeDay(activeDayIdx)}>Remove day</button>
			{/if}
		</div>

		{#if moveDayOpen}
			<div
				class="move-day-overlay"
				role="presentation"
				onclick={() => (moveDayOpen = false)}
				onkeydown={(e) => e.key === 'Escape' && (moveDayOpen = false)}
			>
				<div
					class="move-day-dialog"
					role="dialog"
					aria-modal="true"
					aria-label="Move day"
					tabindex="-1"
					onclick={(e) => e.stopPropagation()}
					onkeydown={(e) => e.stopPropagation()}
				>
					<div class="move-day-title">Move Day {activeDayIdx + 1}{activeDay.title ? ` · ${activeDay.title}` : ''}</div>
					<div class="move-day-field">
						<label for="move-week-select">Target week</label>
						<select id="move-week-select" bind:value={moveTargetWeekIdx} onchange={onMoveWeekChange}>
							{#each allWeeks as w, i}
								<option value={i}>Week {i + 1}{w.title ? ` — ${w.title}` : ''}{i === weekIdx ? ' (this week)' : ''}</option>
							{/each}
						</select>
					</div>
					<div class="move-day-field">
						<label for="move-pos-select">Position in target week</label>
						{#if movePositionOptions.length === 0}
							<p class="move-day-empty">No valid positions — this is the only day in the selected week.</p>
						{:else}
							<select id="move-pos-select" bind:value={moveTargetPosition}>
								{#each movePositionOptions as opt}
									<option value={opt.value}>{opt.label}</option>
								{/each}
							</select>
						{/if}
					</div>
					<div class="move-day-actions">
						<button class="move-day-cancel" onclick={() => (moveDayOpen = false)}>Cancel</button>
						<button
							class="move-day-confirm"
							onclick={commitMoveDay}
							disabled={movePositionOptions.length === 0}
						>Move day</button>
					</div>
				</div>
			</div>
		{/if}

		{#if moveQuizOpen}
			<div
				class="move-day-overlay"
				role="presentation"
				onclick={() => (moveQuizOpen = false)}
				onkeydown={(e) => e.key === 'Escape' && (moveQuizOpen = false)}
			>
				<div
					class="move-day-dialog"
					role="dialog"
					aria-modal="true"
					aria-label="Move quiz"
					tabindex="-1"
					onclick={(e) => e.stopPropagation()}
					onkeydown={(e) => e.stopPropagation()}
				>
					<div class="move-day-title">Move quiz to another day</div>
					<div class="move-day-field">
						<label for="move-quiz-week-select">Target week</label>
						<select id="move-quiz-week-select" bind:value={quizMoveTargetWeekIdx} onchange={onQuizMoveWeekChange}>
							{#each allWeeks as w, i}
								<option value={i}>Week {i + 1}{w.title ? ` — ${w.title}` : ''}{i === weekIdx ? ' (this week)' : ''}</option>
							{/each}
						</select>
					</div>
					<div class="move-day-field">
						<label for="move-quiz-day-select">Target day</label>
						{#if quizDayOptions.length === 0}
							<p class="move-day-empty">No other days available in this week.</p>
						{:else}
							<select id="move-quiz-day-select" bind:value={quizMoveTargetDayIdx}>
								{#each quizDayOptions as opt}
									<option value={opt.value}>{opt.label}</option>
								{/each}
							</select>
						{/if}
					</div>
					<div class="move-day-actions">
						<button class="move-day-cancel" onclick={() => (moveQuizOpen = false)}>Cancel</button>
						<button
							class="move-day-confirm"
							onclick={commitQuizMove}
							disabled={quizDayOptions.length === 0}
						>Move quiz</button>
					</div>
				</div>
			</div>
		{/if}

		<!-- Slides -->
		<section class="section">
			<div class="section-head">
				<div style="display: flex; align-items: center; gap: 10px;">
					<h2>Slides</h2>
					<span class="sub">{#if activeDay.title}{activeDay.title}{:else}Reveal.js{/if} · Day {activeDayIdx + 1}</span>
				</div>
				<button class="slides-toggle-btn" onclick={() => (slidesOpen = !slidesOpen)}>
					{#if slidesOpen}
						<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
						Close
					{:else}
						<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 5h6M5 2v6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
						Edit slides
					{/if}
				</button>
			</div>
			{#if slidesOpen}
				<SlidesEditor {courseId} {weekIdx} dayIdx={activeDayIdx} />
			{/if}

			<!-- External slides attachment -->
			<div class="slide-attach">
				<span class="slide-attach-label">External slides</span>
				<div class="slide-attach-items">
					{#if activeDay.slideLink}
						<a class="slide-attach-chip" href={activeDay.slideLink} target="_blank" rel="noopener noreferrer">
							<svg width="11" height="11" viewBox="0 0 12 12" fill="none">
								<path d="M7 1h4v4M11 1 5.5 6.5M2 4H1v7h7V9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							{activeDay.slideLink.replace(/^https?:\/\//, '').slice(0, 44)}{activeDay.slideLink.length > 51 ? '…' : ''}
						</a>
						<button class="slide-attach-remove" onclick={() => updateDay(activeDayIdx, { ...activeDay, slideLink: undefined })} title="Remove link">×</button>
					{/if}
					{#if activeDay.slideResourceName}
						<a class="slide-attach-chip" href="/api/courses/{courseId}/resources/{activeDay.slideResourceName}" target="_blank" rel="noopener noreferrer">
							<svg width="11" height="11" viewBox="0 0 12 12" fill="none">
								<path d="M2 1h6l3 3v7H2V1zM8 1v3h3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							{activeDay.slideResourceName.replace(/^\d+-/, '')}
						</a>
						<button class="slide-attach-remove" onclick={() => updateDay(activeDayIdx, { ...activeDay, slideResourceName: undefined })} title="Remove file">×</button>
					{/if}
					{#if !activeDay.slideLink}
						{#if editingSlideLink}
							<form class="slide-link-form" onsubmit={commitSlideLink}>
								<input
									class="slide-link-input"
									bind:value={slideLinkDraft}
									placeholder="https://slides.google.com/…"
									type="url"
								/>
								<button type="submit" class="slide-link-save-btn">Save</button>
								<button type="button" class="slide-link-cancel-btn" onclick={() => (editingSlideLink = false)}>Cancel</button>
							</form>
						{:else}
							<button class="slide-attach-add-btn" onclick={startEditSlideLink}>
								<svg width="10" height="10" viewBox="0 0 12 12" fill="none">
									<path d="M7 1h4v4M11 1 5.5 6.5M2 4H1v7h7V9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
								</svg>
								Link slides
							</button>
						{/if}
					{/if}
					{#if !activeDay.slideResourceName}
						<input bind:this={slidePdfInput} type="file" accept=".pdf" onchange={handleSlidePdfUpload} style="display:none" />
						<button class="slide-attach-add-btn" onclick={() => slidePdfInput?.click()} disabled={slidePdfUploading}>
							<svg width="10" height="10" viewBox="0 0 12 12" fill="none">
								<path d="M6 8V2M3.5 4.5L6 2l2.5 2.5M2 10h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							{slidePdfUploading ? 'Uploading…' : 'Upload PDF'}
						</button>
					{/if}
				</div>
			</div>
		</section>

		<LessonDesign
			itinerary={activeDay.itinerary ?? []}
			learningObjectives={activeDay.learningObjectives ?? []}
			activities={activeDay.activities ?? []}
			differentiation={activeDay.differentiation ?? {}}
			onUpdate={(itin, objectives, acts, diff) =>
				updateDay(activeDayIdx, { ...activeDay, itinerary: itin, learningObjectives: objectives, activities: acts, differentiation: diff })}
		/>

		<MultilingualSection
			support={activeDay.multilingualSupport ?? {}}
			onUpdate={(ml) => updateDay(activeDayIdx, { ...activeDay, multilingualSupport: ml })}
		/>

		<!-- Topics -->
		<section class="section">
			<div class="section-head">
				<div style="display: flex; align-items: center; gap: 10px;">
					<h2>Topics</h2>
					<span class="sub">
						{activeDay.topics.length} {activeDay.topics.length === 1 ? 'topic' : 'topics'}
						{#if activeDay.topics.length > 0}· {activeDay.topics.filter((t) => topicState(t) === 'done').length}/{activeDay.topics.length} complete{/if}
					</span>
				</div>
				<button class="slides-toggle-btn" onclick={() => (topicsOpen = !topicsOpen)}>
					{#if topicsOpen}
						<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
						Collapse
					{:else}
						<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 5h6M5 2v6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
						Expand
					{/if}
				</button>
			</div>

			{#if topicsOpen}
				{#if activeDay.topics.length === 0}
					<div class="empty-state">No topics yet. Add the first concept you'll cover this day.</div>
				{/if}

				<div class="topic-list">
					{#each activeDay.topics as topic (topic.id)}
						<TopicItem
							{topic}
							weekId={week.id}
							dragging={topicDragId === topic.id}
							dragOverPos={topicOverId === topic.id ? topicOverPos : null}
							onUpdate={(updated) => updateTopic(topic.id, updated)}
							onDelete={() => deleteTopic(topic.id)}
							onDragStart={onTopicDragStart(topic.id)}
							onDragEnd={onTopicDragEnd}
							onDragOver={onTopicDragOver(topic.id)}
							onDrop={onTopicDrop(topic.id)}
						/>
					{/each}
				</div>

				<div style="display: flex; gap: 8px; align-items: stretch;">
					<button class="add-row" style="flex: 1;" onclick={addTopic}>
						<span class="plus">+</span>
						<span>Add topic</span>
					</button>
					{#if topicBank.length > 0}
						<div class="bank-picker-wrap">
							<button
								class="add-row"
								style="flex: 0 0 auto; white-space: nowrap;"
								onclick={() => (bankPickerOpen = !bankPickerOpen)}
							>
								<span>Add from bank</span>
							</button>
							{#if bankPickerOpen}
								<div class="bank-picker-dropdown">
									{#each topicBank as bt (bt.id)}
										<button class="bank-picker-item" onclick={() => addTopicFromBank(bt)}>
											<span class="pi-plus">+</span>
											<span>{bt.title}</span>
										</button>
									{/each}
								</div>
							{/if}
						</div>
					{/if}
				</div>
			{/if}
		</section>

		<!-- Assignments -->
		<section class="section">
			<div class="section-head">
				<div style="display: flex; align-items: center; gap: 10px;">
					<h2>Assignments</h2>
					<span class="sub">
						{activeDay.assignments.filter((a) => a.type !== 'extra-credit').length} {activeDay.assignments.filter((a) => a.type !== 'extra-credit').length === 1 ? 'item' : 'items'}
						{#if extraCreditAssignments.length > 0}· {extraCreditAssignments.length} extra credit{/if}
					</span>
				</div>
				<button class="slides-toggle-btn" onclick={() => (assignmentsOpen = !assignmentsOpen)}>
					{#if assignmentsOpen}
						<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
						Collapse
					{:else}
						<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 5h6M5 2v6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
						Expand
					{/if}
				</button>
			</div>

			{#if assignmentsOpen}
				<div class="assignment-tabs">
					<button class={assignmentFilter === 'all' ? 'active' : ''} onclick={() => (assignmentFilter = 'all')}>
						All <span class="count">{assignmentCounts.all}</span>
					</button>
					{#each REGULAR_ASSIGNMENT_TYPES as t}
						<button class={assignmentFilter === t.id ? 'active' : ''} onclick={() => (assignmentFilter = t.id)}>
							{t.label} <span class="count">{assignmentCounts[t.id as keyof typeof assignmentCounts]}</span>
						</button>
					{/each}
				</div>

				{#if visibleAssignments.length === 0}
					<div class="empty-state">
						{#if assignmentFilter === 'all'}
							No assignments yet. Add an in-class exercise, lab, or project below.
						{:else}
							No {ASSIGNMENT_TYPES.find((t) => t.id === assignmentFilter)?.label.toLowerCase()} items on this day.
						{/if}
					</div>
				{/if}

				<div class="assignment-list">
					{#each visibleAssignments as assignment (assignment.id)}
						<AssignmentCard
							{assignment}
							dragging={asgDragId === assignment.id}
							dragOverPos={asgOverId === assignment.id ? asgOverPos : null}
							onUpdate={(updated) => updateAssignment(assignment.id, updated)}
							onRemove={() => deleteAssignment(assignment.id)}
							onDragStart={onAsgDragStart(assignment.id)}
							onDragEnd={onAsgDragEnd}
							onDragOver={onAsgDragOver(assignment.id)}
							onDrop={onAsgDrop(assignment.id)}
						/>
					{/each}
				</div>

				<div class="add-assignment-row">
					{#each REGULAR_ASSIGNMENT_TYPES as t}
						<button onclick={() => addAssignment(t.id as Assignment['type'])}>
							<svg width="11" height="11" viewBox="0 0 11 11" fill="none">
								<path d="M5.5 1.5v8M1.5 5.5h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
							</svg>
							Add {t.label}
						</button>
					{/each}
				</div>

				<!-- Extra Credit section -->
				<div class="extra-credit-section">
					<div class="extra-credit-header">
						<span class="extra-credit-label">Extra Credit</span>
						<span class="extra-credit-count">{extraCreditAssignments.length}</span>
						<button class="add-extra-credit-btn" onclick={() => addAssignment('extra-credit')}>
							<svg width="10" height="10" viewBox="0 0 11 11" fill="none">
								<path d="M5.5 1.5v8M1.5 5.5h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
							</svg>
							Add
						</button>
					</div>
					{#if extraCreditAssignments.length > 0}
						<div class="assignment-list">
							{#each extraCreditAssignments as assignment (assignment.id)}
								<AssignmentCard
									{assignment}
									dragging={asgDragId === assignment.id}
									dragOverPos={asgOverId === assignment.id ? asgOverPos : null}
									onUpdate={(updated) => updateAssignment(assignment.id, updated)}
									onRemove={() => deleteAssignment(assignment.id)}
									onDragStart={onAsgDragStart(assignment.id)}
									onDragEnd={onAsgDragEnd}
									onDragOver={onAsgDragOver(assignment.id)}
									onDrop={onAsgDrop(assignment.id)}
								/>
							{/each}
						</div>
					{/if}
				</div>

				{#if activeDay.assignments.length > 0}
					<div class="hint">
						Tip: drag the <span class="kbd">⋮⋮</span> handle to reorder. Click the chevron on any card to collapse code &amp; spec.
					</div>
				{/if}
			{/if}
		</section>
		<!-- Quizzes -->
		<section class="section">
			<div class="section-head">
				<div style="display: flex; align-items: center; gap: 10px;">
					<h2>Quizzes</h2>
					<span class="sub">
						{(activeDay.quizzes ?? []).length} {(activeDay.quizzes ?? []).length === 1 ? 'quiz' : 'quizzes'}
					</span>
				</div>
				<button class="slides-toggle-btn" onclick={() => (quizzesOpen = !quizzesOpen)}>
					{#if quizzesOpen}
						<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
						Collapse
					{:else}
						<svg width="10" height="10" viewBox="0 0 10 10" fill="none"><path d="M2 5h6M5 2v6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
						Expand
					{/if}
				</button>
			</div>

			{#if quizzesOpen}
				{#if (activeDay.quizzes ?? []).length === 0}
					<div class="empty-state">No quizzes yet. Add a quiz to build questions or attach an existing one.</div>
				{/if}

				<div class="quiz-list">
					{#each activeDay.quizzes ?? [] as quiz (quiz.id)}
						<QuizCard
							{quiz}
							{courseId}
							onUpdate={(updated) => updateQuiz(quiz.id, updated)}
							onRemove={() => deleteQuiz(quiz.id)}
							onMove={() => openQuizMoveDialog(quiz.id)}
						/>
					{/each}
				</div>

				<button class="add-quiz-btn" onclick={addQuiz}>
					<svg width="11" height="11" viewBox="0 0 11 11" fill="none">
						<path d="M5.5 1.5v8M1.5 5.5h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
					</svg>
					Add Quiz
				</button>
			{/if}
		</section>
	{/if}
</div>
