<script lang="ts">
	import type { Assignment, AssignmentFile } from '$lib/types.js';
	import { ASSIGNMENT_TYPES, LANGUAGES } from '$lib/types.js';
	import { uid } from '$lib/utils.js';
	import CodeEditor from './CodeEditor.svelte';

	interface Props {
		assignment: Assignment;
		dragging: boolean;
		dragOverPos: 'top' | 'bottom' | null;
		onUpdate: (a: Assignment) => void;
		onRemove: () => void;
		onDragStart: (e: DragEvent) => void;
		onDragEnd: () => void;
		onDragOver: (e: DragEvent) => void;
		onDrop: (e: DragEvent) => void;
	}

	let {
		assignment: a,
		dragging,
		dragOverPos,
		onUpdate,
		onRemove,
		onDragStart,
		onDragEnd,
		onDragOver,
		onDrop
	}: Props = $props();

	let typeMeta = $derived(ASSIGNMENT_TYPES.find((t) => t.id === a.type)!);

	let cls = $derived(
		'assignment' +
			(a.expanded ? ' expanded' : '') +
			(dragging ? ' dragging' : '') +
			(dragOverPos === 'top' ? ' drag-over-top' : dragOverPos === 'bottom' ? ' drag-over-bottom' : '')
	);

	function updateFile(fileId: string, patch: Partial<AssignmentFile>) {
		onUpdate({ ...a, files: a.files.map((f) => (f.id === fileId ? { ...f, ...patch } : f)) });
	}

	function deleteFile(fileId: string) {
		onUpdate({ ...a, files: a.files.filter((f) => f.id !== fileId) });
	}

	function addFile() {
		onUpdate({ ...a, files: [...a.files, { id: uid(), name: 'untitled.py', language: 'python', content: '' }] });
	}

	function onLangChange(fileId: string, file: AssignmentFile) {
		return (e: Event) => {
			const lang = (e.target as HTMLSelectElement).value;
			const extMap: Record<string, string> = {
				markdown: 'md', python: 'py', java: 'java', javascript: 'js', typescript: 'ts',
				c: 'c', cpp: 'cpp', csharp: 'cs', go: 'go', rust: 'rs', ruby: 'rb',
				kotlin: 'kt', swift: 'swift', haskell: 'hs', racket: 'rkt',
				sql: 'sql', shell: 'sh', html: 'html', text: 'txt'
			};
			const ext = extMap[lang] ?? 'txt';
			const base = file.name.replace(/\.[^.]+$/, '');
			updateFile(fileId, { language: lang, name: `${base}.${ext}` });
		};
	}

	let collapsedFiles = $state(new Set<string>());

	function toggleFileCollapse(fileId: string) {
		const next = new Set(collapsedFiles);
		if (next.has(fileId)) next.delete(fileId);
		else next.add(fileId);
		collapsedFiles = next;
	}

	function editorPlaceholder(file: AssignmentFile) {
		if (file.language === 'markdown') {
			return a.type === 'lab'
				? 'Goals, deliverables, grading criteria…\n\n## Setup\n…\n\n## Tasks\n1. …'
				: a.type === 'project'
					? 'Project brief, milestones, rubric…'
					: 'What students will do during class, time-boxed steps…';
		}
		return '# starter code, solution, or examples';
	}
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
	<div class="assignment-head">
		<span class="drag-handle" aria-hidden="true">⋮⋮</span>
		<span class={'assignment-type ' + a.type}>{typeMeta.label}</span>
		<input
			class="assignment-title-input"
			value={a.title}
			placeholder={typeMeta.short + ' title'}
			oninput={(e) => onUpdate({ ...a, title: (e.target as HTMLInputElement).value })}
		/>
		<button
			class={'expand-btn' + (a.expanded ? ' open' : '')}
			onclick={() => onUpdate({ ...a, expanded: !a.expanded })}
			aria-label={a.expanded ? 'Collapse' : 'Expand'}
		>
			<svg viewBox="0 0 12 12" fill="none">
				<path d="M4 2 L8 6 L4 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</button>
		<button class="icon-btn danger" onclick={onRemove} aria-label="Delete assignment">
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

	{#if a.expanded}
		<div class="assignment-body">
			{#each a.files as file (file.id)}
				<div class="file-editor">
					<div class="code-editor">
						<div class="code-editor-bar">
							<button
								class={'file-collapse-btn' + (collapsedFiles.has(file.id) ? '' : ' open')}
								onclick={() => toggleFileCollapse(file.id)}
								aria-label={collapsedFiles.has(file.id) ? 'Expand file' : 'Collapse file'}
							>
								<svg viewBox="0 0 12 12" fill="none">
									<path d="M4 2 L8 6 L4 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
								</svg>
							</button>
							<div class="dots"><span></span><span></span><span></span></div>
							<select
								class="lang-select"
								value={file.language}
								onchange={onLangChange(file.id, file)}
							>
								{#each LANGUAGES as lang}
									<option value={lang}>{lang}</option>
								{/each}
							</select>
							<input
								class="filename-input"
								value={file.name}
								spellcheck="false"
								oninput={(e) => updateFile(file.id, { name: (e.target as HTMLInputElement).value })}
							/>
							{#if a.files.length > 1}
								<button
									class="file-delete-btn"
									onclick={() => deleteFile(file.id)}
									aria-label="Remove file"
									title="Remove file"
								>
									<svg width="11" height="11" viewBox="0 0 14 14" fill="none">
										<path
											d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4"
											stroke="currentColor"
											stroke-width="1.2"
											stroke-linecap="round"
										/>
									</svg>
								</button>
							{/if}
						</div>
						{#if !collapsedFiles.has(file.id)}
							<CodeEditor
								content={file.content}
								language={file.language}
								placeholder={editorPlaceholder(file)}
								onUpdate={(val) => updateFile(file.id, { content: val })}
							/>
						{/if}
					</div>
				</div>
			{/each}

			<button class="add-file-btn" onclick={addFile}>
				<svg width="11" height="11" viewBox="0 0 11 11" fill="none">
					<path d="M5.5 1.5v8M1.5 5.5h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
				</svg>
				Add file
			</button>
		</div>
	{/if}
</div>

<style>
	.file-collapse-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--ink-4);
		padding: 2px 3px;
		border-radius: 3px;
		line-height: 1;
		flex-shrink: 0;
	}

	.file-collapse-btn svg {
		width: 10px;
		height: 10px;
		transition: transform 0.15s;
		transform: rotate(90deg);
	}

	.file-collapse-btn.open svg {
		transform: rotate(270deg);
	}

	.file-collapse-btn:hover {
		color: var(--ink-2);
		background: #1e1c1a;
	}

	.filename-input {
		flex: 1;
		min-width: 0;
		background: transparent;
		border: none;
		outline: none;
		font-family: var(--mono);
		font-size: 11px;
		color: var(--ink-2);
		padding: 0 4px;
	}

	.filename-input:focus {
		color: var(--ink);
	}

	.file-delete-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--ink-4);
		padding: 2px 4px;
		border-radius: 3px;
		line-height: 1;
	}

	.file-delete-btn:hover {
		color: oklch(0.55 0.18 25);
		background: #1e1c1a;
	}

	.file-editor + .file-editor {
		margin-top: 10px;
	}

	.add-file-btn {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: 10px;
		padding: 6px 10px;
		background: transparent;
		border: 1px dashed var(--line-strong);
		border-radius: 5px;
		color: var(--ink-3);
		font-size: 12px;
		cursor: pointer;
		width: 100%;
		justify-content: center;
		transition: border-color 0.15s, color 0.15s, background 0.15s;
	}

	.add-file-btn:hover {
		border-color: var(--accent);
		color: var(--accent-ink);
		background: var(--accent-soft);
	}
</style>
