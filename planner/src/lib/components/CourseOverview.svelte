<script lang="ts">
	import type { Course } from '$lib/types.js';
	import { weekProgress, topicState } from '$lib/utils.js';

	interface Props {
		course: Course;
		onSelectWeek: (idx: number) => void;
	}

	let { course, onSelectWeek }: Props = $props();

	let coveredTopics = $derived(
		course.weeks.flatMap((week, i) =>
			week.days.flatMap((d) => d.topics)
				.filter((t) => topicState(t) === 'done')
				.map((t) => ({ title: t.title, weekIdx: i, weekTitle: week.title }))
		)
	);

	let pendingTopics = $derived(
		course.weeks.flatMap((week, i) =>
			week.days.flatMap((d) => d.topics)
				.filter((t) => topicState(t) !== 'done')
				.map((t) => ({ title: t.title, weekIdx: i, weekTitle: week.title }))
		)
	);
</script>

<div>
	<div class="week-header" style="align-items: baseline;">
		<div>
			<div class="eyebrow">All Weeks</div>
			<h1>{course.name || 'Course Overview'}</h1>
			{#if course.code}
				<div style="color: var(--ink-3); margin-top: 4px; font-size: 13px;">{course.code}</div>
			{/if}
		</div>
	</div>

	<div class="overview-grid">
		{#each course.weeks as week, i}
			{@const { done, total, ratio } = weekProgress(week)}
			{@const isComplete = total > 0 && done === total}
			{@const totalAssignments = week.days.reduce((acc, d) => acc + d.assignments.length, 0)}
			<div
				class={'overview-card' + (isComplete ? ' complete' : '')}
				onclick={() => onSelectWeek(i)}
				role="button"
				tabindex="0"
				onkeydown={(e) => e.key === 'Enter' && onSelectWeek(i)}
			>
				<div class="num">Week {String(i + 1).padStart(2, '0')}</div>
				<div class={'title' + (!week.title ? ' empty' : '')}>{week.title || 'Untitled'}</div>
				<div class="bar"><i style="width: {ratio * 100}%;"></i></div>
				<div class="stats">
					<span>{total > 0 ? `${done}/${total} topics` : '0 topics'}</span>
					{#if totalAssignments > 0}
						<span class="dot"></span>
						<span>{totalAssignments} {totalAssignments === 1 ? 'assignment' : 'assignments'}</span>
					{/if}
				</div>
			</div>
		{/each}
	</div>

	<div class="coverage-section">
		<h2>Topic Coverage</h2>
		<div class="coverage-cols">
			<div class="coverage-col">
				<h3 class="covered-label">Covered ({coveredTopics.length})</h3>
				<div class="coverage-list">
					{#if coveredTopics.length === 0}
						<div class="coverage-empty">No topics marked complete yet.</div>
					{:else}
						{#each coveredTopics as item}
							<div class="coverage-item ci-done">
								<span class="ci-dot"></span>
								<span>{item.title || 'Untitled'}</span>
								<span class="ci-week">Wk {String(item.weekIdx + 1).padStart(2, '0')}</span>
							</div>
						{/each}
					{/if}
				</div>
			</div>
			<div class="coverage-col">
				<h3 class="pending-label">Still to cover ({pendingTopics.length})</h3>
				<div class="coverage-list">
					{#if pendingTopics.length === 0}
						<div class="coverage-empty">All scheduled topics are complete!</div>
					{:else}
						{#each pendingTopics as item}
							<div class="coverage-item ci-pending">
								<span class="ci-dot"></span>
								<span>{item.title || 'Untitled'}</span>
								<span class="ci-week">Wk {String(item.weekIdx + 1).padStart(2, '0')}</span>
							</div>
						{/each}
					{/if}
				</div>
			</div>
		</div>
	</div>
</div>
