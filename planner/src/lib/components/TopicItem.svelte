<script lang="ts">
	import type { Topic, Subtopic } from '$lib/types.js';
	import { topicState, uid } from '$lib/utils.js';
	import SubtopicComponent from './Subtopic.svelte';

	interface Props {
		topic: Topic;
		weekId: string;
		dragging: boolean;
		dragOverPos: 'top' | 'bottom' | null;
		onUpdate: (topic: Topic) => void;
		onDelete: () => void;
		onDragStart: (e: DragEvent) => void;
		onDragEnd: () => void;
		onDragOver: (e: DragEvent) => void;
		onDrop: (e: DragEvent) => void;
	}

	let {
		topic,
		weekId,
		dragging,
		dragOverPos,
		onUpdate,
		onDelete,
		onDragStart,
		onDragEnd,
		onDragOver,
		onDrop
	}: Props = $props();

	let status = $derived(topicState(topic));
	let hasSubs = $derived((topic.subtopics ?? []).length > 0);

	// Sub-topic drag state
	let subDragId: string | null = $state(null);
	let subOverId: string | null = $state(null);
	let subOverPos: 'top' | 'bottom' | null = $state(null);

	function toggleDone() {
		if (hasSubs) {
			const allDone = topic.subtopics.every((s) => s.done);
			onUpdate({ ...topic, done: !allDone, subtopics: topic.subtopics.map((s) => ({ ...s, done: !allDone })) });
		} else {
			onUpdate({ ...topic, done: !topic.done });
		}
	}

	function setSubtopics(subs: Subtopic[]) {
		const allDone = subs.length > 0 && subs.every((s) => s.done);
		onUpdate({ ...topic, subtopics: subs, done: allDone });
	}

	function addSubtopic() {
		setSubtopics([...(topic.subtopics ?? []), { id: uid(), title: '', done: false }]);
		if (!topic.expanded) onUpdate({ ...topic, expanded: true });
	}

	function updateSub(id: string, sub: Subtopic) {
		setSubtopics(topic.subtopics.map((s) => (s.id === id ? sub : s)));
	}

	function deleteSub(id: string) {
		setSubtopics(topic.subtopics.filter((s) => s.id !== id));
	}

	// Sub drag handlers
	function onSubDragStart(id: string) {
		return (e: DragEvent) => {
			subDragId = id;
			e.dataTransfer!.effectAllowed = 'move';
		};
	}
	function onSubDragEnd() {
		subDragId = null;
		subOverId = null;
		subOverPos = null;
	}
	function onSubDragOver(id: string) {
		return (e: DragEvent) => {
			if (!subDragId || subDragId === id) return;
			e.preventDefault();
			e.dataTransfer!.dropEffect = 'move';
			const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
			subOverId = id;
			subOverPos = e.clientY < rect.top + rect.height / 2 ? 'top' : 'bottom';
		};
	}
	function onSubDrop(targetId: string) {
		return (e: DragEvent) => {
			e.preventDefault();
			if (!subDragId || subDragId === targetId) { onSubDragEnd(); return; }
			const subs = [...topic.subtopics];
			const fromIdx = subs.findIndex((s) => s.id === subDragId);
			let toIdx = subs.findIndex((s) => s.id === targetId);
			if (fromIdx === -1 || toIdx === -1) { onSubDragEnd(); return; }
			if (subOverPos === 'bottom') toIdx += 1;
			if (fromIdx < toIdx) toIdx -= 1;
			if (fromIdx !== toIdx) {
				const [moved] = subs.splice(fromIdx, 1);
				subs.splice(toIdx, 0, moved);
				setSubtopics(subs);
			}
			onSubDragEnd();
		};
	}

	let cls = $derived(
		'topic' +
			(status === 'done' ? ' done' : '') +
			(dragging ? ' dragging' : '') +
			(dragOverPos === 'top' ? ' drag-over-top' : dragOverPos === 'bottom' ? ' drag-over-bottom' : '')
	);
</script>

<div
	class={cls}
	role="listitem"
	draggable="true"
	ondragstart={onDragStart}
	ondragend={onDragEnd}
	ondragover={onDragOver}
	ondrop={onDrop}
>
	<div class="topic-row">
		<span class="drag-handle" aria-hidden="true">⋮⋮</span>
		<button
			class={'checkbox' + (status === 'done' ? ' checked' : status === 'partial' ? ' partial' : '')}
			onclick={toggleDone}
			aria-label={status === 'done' ? 'Mark incomplete' : 'Mark complete'}
		></button>
		<input
			class="topic-title-input"
			value={topic.title}
			placeholder="Topic name (e.g. Recursion & induction)"
			oninput={(e) => onUpdate({ ...topic, title: (e.target as HTMLInputElement).value })}
		/>
		<button
			class={'expand-btn' + (topic.expanded ? ' open' : '')}
			onclick={() => onUpdate({ ...topic, expanded: !topic.expanded })}
			aria-label={topic.expanded ? 'Collapse' : 'Expand'}
		>
			<svg viewBox="0 0 12 12" fill="none">
				<path d="M4 2 L8 6 L4 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</button>
		<div class="topic-actions">
			{#if hasSubs}
				<span style="font-family: var(--mono); font-size: 10.5px; color: var(--ink-3); margin-right: 4px;">
					{topic.subtopics.filter((s) => s.done).length}/{topic.subtopics.length}
				</span>
			{/if}
			<button class="icon-btn danger" onclick={onDelete} aria-label="Delete topic" title="Delete topic">
				<svg width="13" height="13" viewBox="0 0 14 14" fill="none">
					<path
						d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4M6 6.5v3.5M8 6.5v3.5"
						stroke="currentColor"
						stroke-width="1.2"
						stroke-linecap="round"
					/>
				</svg>
			</button>
		</div>
	</div>

	{#if topic.expanded}
		<div class="subtopics">
			{#each topic.subtopics ?? [] as sub (sub.id)}
				<SubtopicComponent
					{sub}
					dragging={subDragId === sub.id}
					dragOverPos={subOverId === sub.id ? subOverPos : null}
					onUpdate={(updated) => updateSub(sub.id, updated)}
					onRemove={() => deleteSub(sub.id)}
					onDragStart={onSubDragStart(sub.id)}
					onDragEnd={onSubDragEnd}
					onDragOver={onSubDragOver(sub.id)}
					onDrop={onSubDrop(sub.id)}
				/>
			{/each}
			<button class="add-row add-sub" onclick={addSubtopic}>
				<span class="plus" style="width:14px;height:14px;font-size:11px;">+</span>
				<span>Add sub-topic</span>
			</button>
		</div>
	{/if}
</div>
