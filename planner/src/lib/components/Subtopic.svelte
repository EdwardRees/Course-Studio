<script lang="ts">
	import type { Subtopic } from '$lib/types.js';

	interface Props {
		sub: Subtopic;
		dragging: boolean;
		dragOverPos: 'top' | 'bottom' | null;
		onUpdate: (sub: Subtopic) => void;
		onRemove: () => void;
		onDragStart: (e: DragEvent) => void;
		onDragEnd: () => void;
		onDragOver: (e: DragEvent) => void;
		onDrop: (e: DragEvent) => void;
	}

	let { sub, dragging, dragOverPos, onUpdate, onRemove, onDragStart, onDragEnd, onDragOver, onDrop }: Props = $props();

	let cls = $derived(
		'subtopic' +
			(sub.done ? ' done' : '') +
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
	<span class="drag-handle" aria-hidden="true">⋮</span>
	<button
		class={'checkbox' + (sub.done ? ' checked' : '')}
		onclick={() => onUpdate({ ...sub, done: !sub.done })}
		aria-label={sub.done ? 'Mark incomplete' : 'Mark complete'}
	></button>
	<input
		class="subtopic-input"
		value={sub.title}
		placeholder="Sub-topic"
		oninput={(e) => onUpdate({ ...sub, title: (e.target as HTMLInputElement).value })}
	/>
	<button class="icon-btn danger" onclick={onRemove} aria-label="Delete sub-topic">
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
