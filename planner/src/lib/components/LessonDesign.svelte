<script lang="ts">
	import type { Differentiation, Activity, ItineraryItem } from '$lib/types.js';
	import { ACTIVITY_TYPES } from '$lib/types.js';
	import { uid } from '$lib/utils.js';

	interface Props {
		itinerary: ItineraryItem[];
		learningObjectives: string[];
		activities: Activity[];
		differentiation: Differentiation;
		onUpdate: (itinerary: ItineraryItem[], objectives: string[], activities: Activity[], diff: Differentiation) => void;
	}

	let { itinerary, learningObjectives, activities, differentiation, onUpdate }: Props = $props();

	let open = $state(false);
	let expandedActivities = $state(new Set<string>());

	// Activity drag state
	let actDragId = $state<string | null>(null);
	let actOverId = $state<string | null>(null);
	let actOverPos = $state<'top' | 'bottom' | null>(null);

	function onActDragStart(id: string) {
		return (e: DragEvent) => { actDragId = id; e.dataTransfer!.effectAllowed = 'move'; };
	}
	function onActDragEnd() { actDragId = null; actOverId = null; actOverPos = null; }
	function onActDragOver(id: string) {
		return (e: DragEvent) => {
			if (!actDragId || actDragId === id) return;
			e.preventDefault();
			e.dataTransfer!.dropEffect = 'move';
			const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
			actOverId = id;
			actOverPos = e.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
		};
	}
	function onActDrop(targetId: string) {
		return (e: DragEvent) => {
			e.preventDefault();
			if (!actDragId || actDragId === targetId) { onActDragEnd(); return; }
			const items = [...activities];
			const fromIdx = items.findIndex((a) => a.id === actDragId);
			let toIdx = items.findIndex((a) => a.id === targetId);
			if (fromIdx === -1 || toIdx === -1) { onActDragEnd(); return; }
			if (actOverPos === 'bottom') toIdx += 1;
			if (fromIdx < toIdx) toIdx -= 1;
			if (fromIdx !== toIdx) {
				const [moved] = items.splice(fromIdx, 1);
				items.splice(toIdx, 0, moved);
				onUpdate(itinerary, learningObjectives, items, differentiation);
			}
			onActDragEnd();
		};
	}

	let hasContent = $derived(
		itinerary.length > 0 ||
			learningObjectives.length > 0 ||
			activities.length > 0 ||
			!!(differentiation.engagement || differentiation.representation || differentiation.expression)
	);

	// Itinerary
	function addStep() {
		const newStep: ItineraryItem = { id: uid(), duration: '', label: '' };
		onUpdate([...itinerary, newStep], learningObjectives, activities, differentiation);
		open = true;
	}
	function updateStep(id: string, patch: Partial<ItineraryItem>) {
		onUpdate(
			itinerary.map((s) => (s.id === id ? { ...s, ...patch } : s)),
			learningObjectives,
			activities,
			differentiation
		);
	}
	function removeStep(id: string) {
		onUpdate(itinerary.filter((s) => s.id !== id), learningObjectives, activities, differentiation);
	}

	// Learning objectives
	function updateObjective(i: number, val: string) {
		const updated = [...learningObjectives];
		updated[i] = val;
		onUpdate(itinerary, updated, activities, differentiation);
	}
	function addObjective() {
		onUpdate(itinerary, [...learningObjectives, ''], activities, differentiation);
		open = true;
	}
	function removeObjective(i: number) {
		onUpdate(itinerary, learningObjectives.filter((_, j) => j !== i), activities, differentiation);
	}

	// Activities
	function addActivity() {
		const newActivity: Activity = { id: uid(), title: '', type: 'discussion' };
		const updated = [...activities, newActivity];
		onUpdate(itinerary, learningObjectives, updated, differentiation);
		expandedActivities = new Set([...expandedActivities, newActivity.id]);
		open = true;
	}
	function updateActivity(id: string, patch: Partial<Activity>) {
		onUpdate(
			itinerary,
			learningObjectives,
			activities.map((a) => (a.id === id ? { ...a, ...patch } : a)),
			differentiation
		);
	}
	function removeActivity(id: string) {
		onUpdate(itinerary, learningObjectives, activities.filter((a) => a.id !== id), differentiation);
		const next = new Set(expandedActivities);
		next.delete(id);
		expandedActivities = next;
	}
	function toggleExpanded(id: string) {
		const next = new Set(expandedActivities);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		expandedActivities = next;
	}

	// Differentiation
	function updateDiff(key: keyof Differentiation, val: string) {
		onUpdate(itinerary, learningObjectives, activities, { ...differentiation, [key]: val });
	}

	function activityTypeLabel(type: string): string {
		return ACTIVITY_TYPES.find((t) => t.id === type)?.label ?? type;
	}
</script>

<section class="section">
	<div class="section-head">
		<div style="display: flex; align-items: center; gap: 10px;">
			<h2>Lesson Design</h2>
			{#if hasContent}
				<span class="ubd-badge">
					{[
						itinerary.length > 0 ? `${itinerary.length} steps` : '',
						learningObjectives.length > 0 ? `${learningObjectives.length} obj.` : '',
						activities.length > 0 ? `${activities.length} act.` : ''
					]
						.filter(Boolean)
						.join(' · ') || 'UDL'}
				</span>
			{:else}
				<span class="sub">objectives, activities &amp; UDL · optional</span>
			{/if}
		</div>
		<button class="slides-toggle-btn" onclick={() => (open = !open)}>
			{#if open}
				<svg width="10" height="10" viewBox="0 0 10 10" fill="none">
					<path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
				</svg>
				Close
			{:else}
				<svg width="10" height="10" viewBox="0 0 10 10" fill="none">
					<path d="M2 5h6M5 2v6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
				</svg>
				{hasContent ? 'Edit lesson design' : 'Add lesson design'}
			{/if}
		</button>
	</div>

	{#if open}
		<div class="ubd-body">
			<!-- Lesson Itinerary -->
			<div class="ubd-subsection">
				<div class="ubd-sublabel">Lesson Itinerary</div>
				<div class="itinerary-list">
					{#each itinerary as step, i (step.id)}
						<div class="itinerary-row">
							<span class="itinerary-num">{i + 1}</span>
							<input
								class="itinerary-duration-input"
								value={step.duration}
								placeholder="— min"
								title="Duration"
								oninput={(e) => updateStep(step.id, { duration: (e.target as HTMLInputElement).value })}
							/>
							<input
								class="itinerary-label-input"
								value={step.label}
								placeholder="e.g. Hook — warm-up question"
								oninput={(e) => updateStep(step.id, { label: (e.target as HTMLInputElement).value })}
							/>
							<button class="icon-btn danger" onclick={() => removeStep(step.id)} aria-label="Remove step">
								<svg width="13" height="13" viewBox="0 0 14 14" fill="none">
									<path d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4M6 6.5v3.5M8 6.5v3.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
								</svg>
							</button>
						</div>
					{/each}
					<button class="add-row" onclick={addStep}>
						<span class="plus">+</span>
						<span>Add step</span>
					</button>
				</div>
			</div>

			<!-- Learning Objectives -->
			<div class="ubd-subsection">
				<div class="ubd-sublabel">Learning Objectives</div>
				<div class="ubd-list">
					{#each learningObjectives as obj, i}
						<div class="ubd-item">
							<input
								class="ubd-item-input"
								value={obj}
								placeholder="Students will be able to…"
								oninput={(e) => updateObjective(i, (e.target as HTMLInputElement).value)}
							/>
							<button class="icon-btn danger" onclick={() => removeObjective(i)} aria-label="Remove">
								<svg width="13" height="13" viewBox="0 0 14 14" fill="none">
									<path d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4M6 6.5v3.5M8 6.5v3.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
								</svg>
							</button>
						</div>
					{/each}
					<button class="add-row" onclick={addObjective}>
						<span class="plus">+</span>
						<span>Add objective</span>
					</button>
				</div>
			</div>

			<!-- Activities -->
			<div class="ubd-subsection">
				<div class="ubd-sublabel">Exercises &amp; Activities</div>
				<div class="activity-list">
					{#each activities as activity (activity.id)}
						{@const expanded = expandedActivities.has(activity.id)}
						<div
							class="activity-card"
							class:expanded
							class:dragging={actDragId === activity.id}
							class:drag-over-top={actOverId === activity.id && actOverPos === 'top'}
							class:drag-over-bottom={actOverId === activity.id && actOverPos === 'bottom'}
							role="listitem"
							draggable="true"
							ondragstart={onActDragStart(activity.id)}
							ondragend={onActDragEnd}
							ondragover={onActDragOver(activity.id)}
							ondrop={onActDrop(activity.id)}
						>
							<div class="activity-row">
								<span class="drag-handle" aria-hidden="true">⋮⋮</span>
								<select
									class="activity-type-select"
									value={activity.type}
									onchange={(e) => updateActivity(activity.id, { type: (e.target as HTMLSelectElement).value })}
								>
									{#each ACTIVITY_TYPES as t}
										<option value={t.id}>{t.label}</option>
									{/each}
								</select>
								<input
									class="activity-title-input"
									value={activity.title}
									placeholder="Activity title…"
									oninput={(e) => updateActivity(activity.id, { title: (e.target as HTMLInputElement).value })}
								/>
								<input
									class="activity-duration-input"
									value={activity.duration ?? ''}
									placeholder="— min"
									title="Duration"
									oninput={(e) => updateActivity(activity.id, { duration: (e.target as HTMLInputElement).value })}
								/>
								<button
									class={'expand-btn' + (expanded ? ' open' : '')}
									onclick={() => toggleExpanded(activity.id)}
									aria-label={expanded ? 'Collapse notes' : 'Expand notes'}
									title="Notes"
								>
									<svg viewBox="0 0 12 12" fill="none">
										<path d="M4 2 L8 6 L4 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
									</svg>
								</button>
								<button class="icon-btn danger" onclick={() => removeActivity(activity.id)} aria-label="Remove activity">
									<svg width="13" height="13" viewBox="0 0 14 14" fill="none">
										<path d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4M6 6.5v3.5M8 6.5v3.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
									</svg>
								</button>
							</div>
							{#if expanded}
								<div class="activity-notes">
									<textarea
										class="activity-notes-input"
										value={activity.notes ?? ''}
										placeholder="Notes, instructions, materials needed…"
										oninput={(e) => updateActivity(activity.id, { notes: (e.target as HTMLTextAreaElement).value })}
									></textarea>
								</div>
							{/if}
						</div>
					{/each}
					<button class="add-row" onclick={addActivity}>
						<span class="plus">+</span>
						<span>Add activity</span>
					</button>
				</div>
			</div>

			<!-- Differentiation -->
			<div class="ubd-subsection">
				<div class="ubd-sublabel">Differentiation (UDL)</div>
				<div class="diff-grid">
					<div class="diff-box diff-engagement">
						<div class="diff-box-label">Engagement</div>
						<textarea
							class="diff-area"
							value={differentiation.engagement ?? ''}
							placeholder="How will you hook and motivate learners? What choices or challenges sustain interest?"
							oninput={(e) => updateDiff('engagement', (e.target as HTMLTextAreaElement).value)}
						></textarea>
					</div>
					<div class="diff-box diff-representation">
						<div class="diff-box-label">Representation</div>
						<textarea
							class="diff-area"
							value={differentiation.representation ?? ''}
							placeholder="How will you present content in multiple formats? (visual, audio, text, examples)"
							oninput={(e) => updateDiff('representation', (e.target as HTMLTextAreaElement).value)}
						></textarea>
					</div>
					<div class="diff-box diff-expression">
						<div class="diff-box-label">Expression</div>
						<textarea
							class="diff-area"
							value={differentiation.expression ?? ''}
							placeholder="How can students demonstrate understanding? (code, writing, discussion, diagram)"
							oninput={(e) => updateDiff('expression', (e.target as HTMLTextAreaElement).value)}
						></textarea>
					</div>
				</div>
			</div>
		</div>
	{/if}
</section>
