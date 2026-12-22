<script lang="ts">
	import { browser } from '$app/environment';
	import { untrack } from 'svelte';
	import type { PageData } from './$types';
	import type { Course, Week, Quiz } from '$lib/types.js';
	import { weekProgress, makeWeek, getScheduleDates } from '$lib/utils.js';
	import Sidebar from '$lib/components/Sidebar.svelte';
	import WeekView from '$lib/components/WeekView.svelte';
	import CourseOverview from '$lib/components/CourseOverview.svelte';
	import CalendarView from '$lib/components/CalendarView.svelte';
	import { createHeartbeat } from '$lib/wakatime.js';

	let { data }: { data: PageData } = $props();

	// untrack: we want the initial server value only, not reactive re-initialization
	let course: Course = $state(untrack(() => data.course));
	let courseId = untrack(() => data.courseId);
	let activeIdx = $state(0);
	// Day last reported by WeekView, tagged with the week it was reported for. Cleared outside
	// week view so a remounted WeekView (which starts at day 0) is never paired with a stale day.
	let shown: { weekIdx: number; dayIdx: number } | null = $state(null);
	const heartbeat = createHeartbeat(courseId);
	const SIDEBAR_COLLAPSED_KEY = 'sidebar-collapsed';

	function readSidebarCollapsed(): boolean {
		if (!browser) return false;
		try {
			return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
		} catch {
			return false;
		}
	}

	let sidebarCollapsed = $state(readSidebarCollapsed());
	let saveTimeout: ReturnType<typeof setTimeout> | null = null;

	let done = $derived(course.weeks.reduce((acc, w) => acc + weekProgress(w).done, 0));
	let total = $derived(course.weeks.reduce((acc, w) => acc + weekProgress(w).total, 0));
	let ratio = $derived(total ? done / total : 0);
	let scheduleDates = $derived(getScheduleDates(course));

	$effect(() => {
		try {
			localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(sidebarCollapsed));
		} catch {
			// localStorage may be unavailable (private mode, sandboxed iframe, etc.) — non-critical preference, ignore
		}
	});

	// Heartbeat context for what is actually on screen: course-level in overview/calendar,
	// week + displayed day once WeekView has reported for the active week.
	function beatCtx(write: boolean) {
		if (activeIdx < 0) return { write };
		if (shown && shown.weekIdx === activeIdx) {
			return { weekIdx: activeIdx, dayIdx: shown.dayIdx, write };
		}
		return { weekIdx: activeIdx, write };
	}

	// WakaTime: record which week/day is being viewed. Skips the moment between a week switch and
	// WeekView's report so a stale day is never sent.
	$effect(() => {
		if (!browser) return;
		if (activeIdx < 0) {
			untrack(() => (shown = null));
			heartbeat({ write: false });
			return;
		}
		if (!shown || shown.weekIdx !== activeIdx) return;
		heartbeat({ weekIdx: activeIdx, dayIdx: shown.dayIdx, write: false });
	});

	function scheduleSave() {
		if (saveTimeout) clearTimeout(saveTimeout);
		saveTimeout = setTimeout(async () => {
			try {
				const res = await fetch(`/api/courses/${courseId}`, {
					method: 'PUT',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(course)
				});
				if (!res.ok) {
					const detail = await res.text().catch(() => '');
					console.error('Save failed:', res.status, detail);
				} else if (browser) heartbeat(beatCtx(true));
			} catch (e) {
				console.error('Save failed:', e);
			}
		}, 600);
	}

	function updateCourse(updated: Course) {
		course = updated;
		scheduleSave();
	}

	function setWeeksCount(n: number) {
		n = Math.max(1, Math.min(40, n));
		const weeks = [...course.weeks];
		while (weeks.length < n) weeks.push(makeWeek());
		while (weeks.length > n) weeks.pop();
		if (activeIdx >= n) activeIdx = n - 1;
		updateCourse({ ...course, weeksCount: n, weeks });
	}

	function updateWeek(idx: number, week: Week) {
		const weeks = course.weeks.map((w, i) => (i === idx ? week : w));
		updateCourse({ ...course, weeks });
	}

	function updateUbdBanks(euBank: string[], eqBank: string[]) {
		updateCourse({ ...course, enduringUnderstandingBank: euBank, essentialQuestionBank: eqBank });
	}

	function moveQuiz(quizId: string, toWeekIdx: number, toDayIdx: number) {
		let moved: Quiz | undefined;
		const weeks = course.weeks.map((w) => ({
			...w,
			days: w.days.map((d) => {
				const quiz = (d.quizzes ?? []).find((q) => q.id === quizId);
				if (quiz) moved = quiz;
				return { ...d, quizzes: (d.quizzes ?? []).filter((q) => q.id !== quizId) };
			})
		}));
		if (!moved) return;
		weeks[toWeekIdx].days[toDayIdx] = {
			...weeks[toWeekIdx].days[toDayIdx],
			quizzes: [...(weeks[toWeekIdx].days[toDayIdx].quizzes ?? []), moved]
		};
		updateCourse({ ...course, weeks });
	}

	async function moveDay(fromDayIdx: number, toWeekIdx: number, toPosition: number) {
		try {
			const res = await fetch(`/api/courses/${courseId}/moveDay`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ fromWeekIdx: activeIdx, fromDayIdx, toWeekIdx, toPosition })
			});
			if (res.ok) course = (await res.json()) as Course;
		} catch (e) {
			console.error('Move day failed:', e);
		}
	}
</script>

<div class={'app' + (sidebarCollapsed ? ' sidebar-collapsed' : '')}>
	<div class="topbar">
		<a href="/" class="back-link" title="All courses">
			<svg width="16" height="16" viewBox="0 0 16 16" fill="none">
				<path d="M10 12L6 8l4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
			</svg>
		</a>
		<div class="brand"><span class="dot"></span>Course Studio</div>
		<div class="meta">
			<div class="progress-mini" title="{done}/{total} topics complete">
				<span><b>{done}</b>/<span style="color: var(--ink-3)">{total}</span> topics</span>
				<div class="bar"><i style="width: {ratio * 100}%;"></i></div>
			</div>
			<a href="/{courseId}/concept-map" class="export-btn">
				<svg width="12" height="12" viewBox="0 0 12 12" fill="none">
					<path d="M2 6h2m6 0h-2m-2-4v2m0 4v2M4.5 4.5l1 1m1 1 1 1M7.5 4.5l-1 1m-1 1-1 1" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
				</svg>
				Concept Map
			</a>
			<a href="/{courseId}/export/course" class="export-btn" download>
				<svg width="12" height="12" viewBox="0 0 12 12" fill="none">
					<path d="M6 1v7M3.5 5.5L6 8l2.5-2.5M2 10h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
				Export HTML
			</a>
		</div>
	</div>

	<Sidebar
		{courseId}
		{course}
		{activeIdx}
		collapsed={sidebarCollapsed}
		onUpdateCourse={updateCourse}
		onSelectWeek={(idx) => (activeIdx = idx)}
		onSetWeeksCount={setWeeksCount}
		onToggleCollapse={() => (sidebarCollapsed = !sidebarCollapsed)}
	/>

	<main class="main">
		<div class="main-inner">
			{#if activeIdx === -1}
				<CourseOverview {course} onSelectWeek={(idx) => (activeIdx = idx)} />
			{:else if activeIdx === -2}
				<CalendarView {course} onUpdateCourse={updateCourse} />
			{:else if course.weeks[activeIdx]}
				<WeekView
					{courseId}
					week={course.weeks[activeIdx]}
					weekIdx={activeIdx}
					totalWeeks={course.weeks.length}
					allWeeks={course.weeks}
					dayDates={scheduleDates[activeIdx] ?? []}
					topicBank={course.topicBank ?? []}
					enduringUnderstandingBank={course.enduringUnderstandingBank ?? []}
					essentialQuestionBank={course.essentialQuestionBank ?? []}
					onUpdate={(week) => updateWeek(activeIdx, week)}
					onUpdateUbdBanks={updateUbdBanks}
					onMoveDay={moveDay}
					onMoveQuiz={moveQuiz}
					onActiveDayChange={(i) => (shown = { weekIdx: activeIdx, dayIdx: i })}
				/>
			{/if}
		</div>
	</main>
</div>

<style>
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
	.back-link:hover {
		color: var(--ink);
		background: var(--surface-2);
	}
	.export-btn {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 4px 11px;
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		color: var(--ink-3);
		font-size: 12px;
		font-weight: 500;
		text-decoration: none;
		transition: all 0.15s;
		flex-shrink: 0;
	}
	.export-btn:hover {
		border-color: var(--accent);
		color: var(--accent-ink);
		background: var(--accent-soft);
	}
</style>
