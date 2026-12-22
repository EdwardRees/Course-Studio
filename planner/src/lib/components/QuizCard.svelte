<script lang="ts">
	import type { Quiz, QuizQuestion } from '$lib/types.js';
	import { uid } from '$lib/utils.js';
	import QuizQuestionEditor from './QuizQuestion.svelte';

	interface Props {
		quiz: Quiz;
		courseId: string;
		onUpdate: (q: Quiz) => void;
		onRemove: () => void;
		onMove?: () => void;
	}

	let { quiz: q, courseId, onUpdate, onRemove, onMove }: Props = $props();

	let editingLink = $state(false);
	let linkDraft = $state('');
	let uploading = $state(false);
	let fileInput: HTMLInputElement | undefined = $state();

	const QUESTION_TYPES: { id: QuizQuestion['type']; label: string }[] = [
		{ id: 'multiple-choice', label: 'Multiple Choice' },
		{ id: 'fill-in-blanks', label: 'Fill in the Blanks' },
		{ id: 'find-the-error', label: 'Find the Error' },
		{ id: 'free-response', label: 'Free Response' },
		{ id: 'true-false', label: 'True / False' }
	];

	function addQuestion(type: QuizQuestion['type']) {
		const base = { id: uid() };
		let newQ: QuizQuestion;
		switch (type) {
			case 'multiple-choice':
				newQ = { ...base, type, question: '', choices: ['', '', '', ''], correctIndex: 0 };
				break;
			case 'fill-in-blanks':
				newQ = { ...base, type, question: '', template: '', answers: [] };
				break;
			case 'find-the-error':
				newQ = { ...base, type, question: '', code: '', language: 'python', explanation: '' };
				break;
			case 'free-response':
				newQ = { ...base, type, prompt: '', starterCode: '', language: 'python', sampleSolution: '' };
				break;
			case 'true-false':
				newQ = { ...base, type, statement: '', isTrue: true };
				break;
		}
		onUpdate({ ...q, questions: [...q.questions, newQ] });
	}

	function updateQuestion(id: string, updated: QuizQuestion) {
		onUpdate({ ...q, questions: q.questions.map((x) => (x.id === id ? updated : x)) });
	}

	function removeQuestion(id: string) {
		onUpdate({ ...q, questions: q.questions.filter((x) => x.id !== id) });
	}

	function startEditLink() {
		linkDraft = q.link ?? '';
		editingLink = true;
	}

	function commitLink(e: Event) {
		e.preventDefault();
		const val = linkDraft.trim();
		onUpdate({ ...q, link: val || undefined });
		editingLink = false;
	}

	async function handleUpload(e: Event) {
		const file = (e.target as HTMLInputElement).files?.[0];
		if (!file) return;
		uploading = true;
		try {
			const form = new FormData();
			form.append('file', file);
			const res = await fetch(`/api/courses/${courseId}/resources`, { method: 'POST', body: form });
			if (res.ok) {
				const { filename } = (await res.json()) as { filename: string };
				onUpdate({ ...q, resourceName: filename });
			}
		} finally {
			uploading = false;
			if (fileInput) fileInput.value = '';
		}
	}

	function resourceDisplayName(name: string) {
		return name.replace(/^\d+-/, '');
	}

	function esc(s: string) {
		return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
	}

	function renderStudentQuestion(question: QuizQuestion, i: number): string {
		const num = i + 1;
		if (question.type === 'multiple-choice') {
			const snippet = question.codeSnippet ? `<pre class="code"><code>${esc(question.codeSnippet)}</code></pre>` : '';
			const choices = question.choices
				.map((c, j) => `<div class="choice">${String.fromCharCode(65 + j)}. ${esc(c)}</div>`)
				.join('');
			return `<div class="question"><p class="q-text"><strong>${num}.</strong> ${esc(question.question)}</p>${snippet}<div class="choices">${choices}</div></div>`;
		}
		if (question.type === 'fill-in-blanks') {
			const ctx = question.question ? `<p class="q-text"><strong>${num}.</strong> ${esc(question.question)}</p>` : `<p class="q-text"><strong>${num}.</strong></p>`;
			return `<div class="question">${ctx}<p class="template">${esc(question.template)}</p></div>`;
		}
		if (question.type === 'find-the-error') {
			return `<div class="question"><p class="q-text"><strong>${num}.</strong> ${esc(question.question)}</p><pre class="code"><code>${esc(question.code)}</code></pre></div>`;
		}
		if (question.type === 'true-false') {
			return `<div class="question"><p class="q-text"><strong>${num}.</strong> ${esc(question.statement)}</p><div class="tf-choices"><div class="choice">T &nbsp; True</div><div class="choice">F &nbsp; False</div></div></div>`;
		}
		const starter = question.starterCode ? `<pre class="code"><code>${esc(question.starterCode)}</code></pre>` : '';
		return `<div class="question"><p class="q-text"><strong>${num}.</strong> ${esc(question.prompt)}</p>${starter}</div>`;
	}

	function renderAnswerEntry(question: QuizQuestion, i: number): string {
		const num = i + 1;
		if (question.type === 'multiple-choice') {
			return `<div class="answer"><p><strong>${num}.</strong> ${String.fromCharCode(65 + question.correctIndex)}. ${esc(question.choices[question.correctIndex] ?? '')}</p></div>`;
		}
		if (question.type === 'fill-in-blanks') {
			const list = question.answers.map((a, j) => `<li>${j + 1}. ${esc(a)}</li>`).join('');
			return `<div class="answer"><p><strong>${num}.</strong> Blanks (in order):</p><ol>${list}</ol></div>`;
		}
		if (question.type === 'find-the-error') {
			return `<div class="answer"><p><strong>${num}.</strong> ${esc(question.explanation)}</p></div>`;
		}
		if (question.type === 'true-false') {
			const label = question.isTrue ? 'True' : 'False';
			const exp = question.explanation ? ` — ${esc(question.explanation)}` : '';
			return `<div class="answer"><p><strong>${num}.</strong> ${label}${exp}</p></div>`;
		}
		return `<div class="answer"><p><strong>${num}.</strong> Sample solution:</p><pre class="code"><code>${esc(question.sampleSolution)}</code></pre></div>`;
	}

	function exportQuiz() {
		const title = q.title || 'Quiz';
		const questions = Array.from(q.questions);

		const parts: string[] = [];
		parts.push('<!DOCTYPE html>');
		parts.push('<html lang="en"><head><meta charset="UTF-8">');
		parts.push('<title>' + esc(title) + '</title>');
		parts.push('<style>');
		parts.push('body{font-family:Georgia,serif;max-width:720px;margin:40px auto;padding:0 24px;color:#222;line-height:1.6}');
		parts.push('h1{font-size:22px;margin-bottom:8px;border-bottom:2px solid #333;padding-bottom:8px}');
		parts.push('h2{font-size:18px;margin-top:0;border-bottom:1px solid #999;padding-bottom:6px;margin-bottom:16px}');
		parts.push('.question{margin-bottom:28px}');
		parts.push('.q-text{margin:0 0 8px;font-size:15px}');
		parts.push('.choices{margin-left:20px}');
		parts.push('.choice{margin:4px 0;font-size:14px}');
		parts.push('.template{font-size:14px;border:1px solid #ccc;border-radius:4px;padding:10px 14px;background:#fafafa}');
		parts.push('pre.code{background:#f4f4f4;border:1px solid #ddd;border-radius:4px;padding:12px 16px;overflow-x:auto;margin:8px 0}');
		parts.push('pre.code code{font-family:"Courier New",monospace;font-size:13px;white-space:pre}');
		parts.push('.answer{margin-bottom:16px;font-size:14px}');
		parts.push('.answer-key{padding-top:8px}');
		parts.push('.tf-choices{margin-left:20px}.tf-choices .choice{margin:4px 0;font-size:14px}');
		parts.push('@media print{body{margin:0;padding:16px}.answer-key{page-break-before:always}}');
		parts.push('</style></head><body>');
		parts.push('<h1>' + esc(title) + '</h1>');
		parts.push('<p style="font-size:12px;color:#666;margin-bottom:24px">Name: __________________________&nbsp;&nbsp;&nbsp;Date: __________________</p>');
		parts.push('<h2>Questions</h2>');
		questions.forEach((question, i) => parts.push(renderStudentQuestion(question, i)));
		parts.push('<div class="answer-key">');
		parts.push('<h2>Answer Key — ' + esc(title) + '</h2>');
		questions.forEach((question, i) => parts.push(renderAnswerEntry(question, i)));
		parts.push('</div></body></html>');

		const html = parts.join('\n');
		const blob = new Blob([html], { type: 'text/html' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = esc(title).replace(/\s+/g, '_') + '.html';
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 5000);
	}
</script>

<div class="quiz-card" class:expanded={q.expanded}>
	<div class="quiz-head">
		<span class="quiz-badge">Quiz</span>
		<input
			class="quiz-title-input"
			value={q.title}
			placeholder="Quiz title (e.g. Week 3 Quiz)"
			oninput={(e) => onUpdate({ ...q, title: (e.target as HTMLInputElement).value })}
		/>
		<span class="quiz-count">{q.questions.length} Q</span>
		{#if onMove}
			<button class="quiz-move-btn" onclick={onMove} aria-label="Move quiz to another day" title="Move to another day">
				<svg width="13" height="13" viewBox="0 0 14 14" fill="none">
					<path d="M2 7h10M8.5 3.5L12 7l-3.5 3.5M5.5 3.5 2 7l3.5 3.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
			</button>
		{/if}
		<button
			class={'quiz-expand-btn' + (q.expanded ? ' open' : '')}
			onclick={() => onUpdate({ ...q, expanded: !q.expanded })}
			aria-label={q.expanded ? 'Collapse' : 'Expand'}
		>
			<svg viewBox="0 0 12 12" fill="none">
				<path d="M4 2 L8 6 L4 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</button>
		<button class="quiz-delete-btn" onclick={onRemove} aria-label="Delete quiz">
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

	{#if q.expanded}
		<div class="quiz-body">
			<!-- Attachments -->
			<div class="quiz-attach">
				<span class="attach-label">Attach quiz</span>
				<div class="attach-items">
					{#if q.link}
						<a class="attach-chip" href={q.link} target="_blank" rel="noopener noreferrer">
							<svg width="11" height="11" viewBox="0 0 12 12" fill="none">
								<path d="M7 1h4v4M11 1 5.5 6.5M2 4H1v7h7V9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							{q.link.replace(/^https?:\/\//, '').slice(0, 40)}{q.link.length > 47 ? '…' : ''}
						</a>
						<button class="attach-remove" onclick={() => onUpdate({ ...q, link: undefined })} title="Remove link">×</button>
					{/if}
					{#if q.resourceName}
						<a class="attach-chip" href="/api/courses/{courseId}/resources/{q.resourceName}" target="_blank" rel="noopener noreferrer">
							<svg width="11" height="11" viewBox="0 0 12 12" fill="none">
								<path d="M2 1h6l3 3v7H2V1zM8 1v3h3M4 6h4M4 8h4M4 4h2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							{resourceDisplayName(q.resourceName)}
						</a>
						<button class="attach-remove" onclick={() => onUpdate({ ...q, resourceName: undefined })} title="Remove file">×</button>
					{/if}
					{#if !q.link}
						{#if editingLink}
							<form class="attach-link-form" onsubmit={commitLink}>
								<input
									class="attach-link-input"
									bind:value={linkDraft}
									placeholder="https://docs.google.com/…"
									type="url"
								/>
								<button type="submit" class="attach-action-btn">Save</button>
								<button type="button" class="attach-action-btn secondary" onclick={() => (editingLink = false)}>Cancel</button>
							</form>
						{:else}
							<button class="attach-add-btn" onclick={startEditLink}>
								<svg width="10" height="10" viewBox="0 0 12 12" fill="none">
									<path d="M7 1h4v4M11 1 5.5 6.5M2 4H1v7h7V9" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" />
								</svg>
								Link
							</button>
						{/if}
					{/if}
					{#if !q.resourceName}
						<input bind:this={fileInput} type="file" accept=".pdf,.doc,.docx" onchange={handleUpload} style="display:none" />
						<button class="attach-add-btn" onclick={() => fileInput?.click()} disabled={uploading}>
							<svg width="10" height="10" viewBox="0 0 12 12" fill="none">
								<path d="M6 8V2M3.5 4.5L6 2l2.5 2.5M2 10h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							{uploading ? 'Uploading…' : 'Upload'}
						</button>
					{/if}
					{#if !q.link && !q.resourceName}
						<button class="attach-add-btn" onclick={exportQuiz} disabled={q.questions.length === 0} title={q.questions.length === 0 ? 'Add questions to export' : 'Export as printable HTML (print to PDF in browser)'}>
							<svg width="10" height="10" viewBox="0 0 12 12" fill="none">
								<path d="M6 2v6M3.5 5.5L6 8l2.5-2.5M2 10h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
							</svg>
							Export
						</button>
					{/if}
				</div>
			</div>

			<!-- Questions -->
			{#if q.questions.length > 0}
				<div class="quiz-questions-list">
					{#each q.questions as question, i (question.id)}
						<QuizQuestionEditor
							{question}
							index={i}
							onUpdate={(updated: QuizQuestion) => updateQuestion(question.id, updated)}
							onRemove={() => removeQuestion(question.id)}
						/>
					{/each}
				</div>
			{:else}
				<div class="quiz-empty">No questions yet. Add one below.</div>
			{/if}

			<!-- Add question row -->
			<div class="add-question-row">
				{#each QUESTION_TYPES as t}
					<button onclick={() => addQuestion(t.id)}>
						<svg width="10" height="10" viewBox="0 0 11 11" fill="none">
							<path d="M5.5 1.5v8M1.5 5.5h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
						</svg>
						{t.label}
					</button>
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	.quiz-card {
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		overflow: hidden;
		background: var(--surface);
	}

	.quiz-head {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 10px 12px;
		background: var(--surface-2);
	}

	.quiz-badge {
		font-family: var(--mono);
		font-size: 10px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		padding: 2px 7px;
		border-radius: 4px;
		background: oklch(0.25 0.06 170);
		color: oklch(0.75 0.1 170);
		flex-shrink: 0;
	}

	.quiz-title-input {
		flex: 1;
		background: transparent;
		border: none;
		outline: none;
		font-size: 14px;
		font-weight: 600;
		color: var(--ink);
		min-width: 0;
	}

	.quiz-title-input::placeholder { color: var(--ink-4); }

	.quiz-count {
		font-family: var(--mono);
		font-size: 10.5px;
		color: var(--ink-4);
		flex-shrink: 0;
	}

	.quiz-expand-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--ink-3);
		padding: 3px 5px;
		border-radius: 4px;
		flex-shrink: 0;
	}

	.quiz-expand-btn svg {
		width: 11px;
		height: 11px;
		transition: transform 0.15s;
		transform: rotate(0deg);
	}

	.quiz-expand-btn.open svg { transform: rotate(90deg); }
	.quiz-expand-btn:hover { color: var(--ink); }

	.quiz-move-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--ink-4);
		padding: 3px 5px;
		border-radius: 4px;
		flex-shrink: 0;
		transition: color 0.12s;
	}

	.quiz-move-btn:hover { color: var(--accent-ink); }

	.quiz-delete-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--ink-4);
		padding: 3px 5px;
		border-radius: 4px;
		flex-shrink: 0;
	}

	.quiz-delete-btn:hover { color: oklch(0.55 0.18 25); }

	.quiz-body {
		padding: 14px;
		display: flex;
		flex-direction: column;
		gap: 14px;
		border-top: 1px solid var(--line);
	}

	/* Attachment section */
	.quiz-attach {
		display: flex;
		align-items: flex-start;
		gap: 10px;
	}

	.attach-label {
		font-size: 11px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.07em;
		color: var(--ink-4);
		padding-top: 4px;
		flex-shrink: 0;
	}

	.attach-items {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		flex: 1;
	}

	.attach-chip {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 3px 9px;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: 20px;
		font-size: 11.5px;
		color: var(--ink-2);
		text-decoration: none;
		max-width: 240px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.attach-chip:hover { border-color: var(--accent); color: var(--accent-ink); }

	.attach-remove {
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--ink-4);
		font-size: 14px;
		line-height: 1;
		padding: 0 2px;
		margin-left: -4px;
	}

	.attach-remove:hover { color: oklch(0.55 0.18 25); }

	.attach-add-btn {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 3px 10px;
		background: transparent;
		border: 1px dashed var(--line-strong);
		border-radius: 20px;
		color: var(--ink-4);
		font-size: 11.5px;
		cursor: pointer;
		transition: all 0.15s;
	}

	.attach-add-btn:hover { border-color: var(--accent); color: var(--accent-ink); }
	.attach-add-btn:disabled { opacity: 0.5; cursor: default; }

	.attach-link-form {
		display: flex;
		align-items: center;
		gap: 6px;
		flex: 1;
	}

	.attach-link-input {
		flex: 1;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		color: var(--ink);
		font-size: 12.5px;
		padding: 4px 9px;
		outline: none;
		min-width: 0;
	}

	.attach-link-input:focus { border-color: var(--accent); }

	.attach-action-btn {
		padding: 3px 10px;
		border-radius: 5px;
		font-size: 12px;
		font-weight: 500;
		cursor: pointer;
		border: 1px solid var(--accent);
		background: var(--accent-soft);
		color: var(--accent-ink);
		white-space: nowrap;
	}

	.attach-action-btn.secondary {
		border-color: var(--line-strong);
		background: transparent;
		color: var(--ink-3);
	}

	/* Questions */
	.quiz-questions-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.quiz-empty {
		font-size: 12.5px;
		color: var(--ink-4);
		font-style: italic;
		text-align: center;
		padding: 8px 0;
	}

	/* Add question row */
	.add-question-row {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: 6px;
	}

	.add-question-row button {
		padding: 7px 8px;
		border: 1px dashed var(--line-strong);
		background: transparent;
		border-radius: var(--radius);
		color: var(--ink-3);
		font-size: 11.5px;
		font-weight: 500;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		cursor: pointer;
		transition: all 0.15s;
	}

	.add-question-row button:hover {
		border-color: var(--accent);
		color: var(--accent-ink);
		background: var(--accent-soft);
	}
</style>
