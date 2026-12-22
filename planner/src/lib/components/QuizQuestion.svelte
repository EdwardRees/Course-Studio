<script lang="ts">
	import type { QuizQuestion } from '$lib/types.js';
	import { LANGUAGES } from '$lib/types.js';
	import CodeEditor from './CodeEditor.svelte';

	interface Props {
		question: QuizQuestion;
		index: number;
		onUpdate: (q: QuizQuestion) => void;
		onRemove: () => void;
	}

	let { question: q, index, onUpdate, onRemove }: Props = $props();

	let collapsed = $state(false);

	const TYPE_LABELS: Record<QuizQuestion['type'], string> = {
		'multiple-choice': 'Multiple Choice',
		'fill-in-blanks': 'Fill in the Blanks',
		'find-the-error': 'Find the Error',
		'free-response': 'Free Response',
		'true-false': 'True / False'
	};

	function previewText() {
		if (q.type === 'multiple-choice') return q.question;
		if (q.type === 'fill-in-blanks') return q.template || q.question;
		if (q.type === 'find-the-error') return q.question;
		if (q.type === 'true-false') return q.statement;
		return q.prompt;
	}

	function countBlanks(template: string) {
		return (template.match(/_{4,}/g) ?? []).length;
	}

	function updateTemplate(template: string) {
		if (q.type !== 'fill-in-blanks') return;
		const n = countBlanks(template);
		const answers = Array.from({ length: n }, (_, i) => (q.answers[i] ?? ''));
		onUpdate({ ...q, template, answers });
	}

	function updateChoice(i: number, val: string) {
		if (q.type !== 'multiple-choice') return;
		onUpdate({ ...q, choices: q.choices.map((c, j) => (j === i ? val : c)) });
	}

	function addChoice() {
		if (q.type !== 'multiple-choice') return;
		onUpdate({ ...q, choices: [...q.choices, ''] });
	}

	function removeChoice(i: number) {
		if (q.type !== 'multiple-choice') return;
		const choices = q.choices.filter((_, j) => j !== i);
		const correctIndex =
			q.correctIndex === i ? 0 : q.correctIndex > i ? q.correctIndex - 1 : q.correctIndex;
		onUpdate({ ...q, choices, correctIndex: Math.min(correctIndex, choices.length - 1) });
	}
</script>

<div class="quiz-question">
	<div class="qq-head">
		<span class="qq-num">{index + 1}</span>
		<span class={'qq-type-badge qq-' + q.type}>{TYPE_LABELS[q.type]}</span>
		<span class="qq-preview">{previewText() || '…'}</span>
		<button
			class={'qq-collapse-btn' + (collapsed ? '' : ' open')}
			onclick={() => (collapsed = !collapsed)}
			aria-label={collapsed ? 'Expand' : 'Collapse'}
		>
			<svg viewBox="0 0 12 12" fill="none">
				<path d="M4 2 L8 6 L4 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			</svg>
		</button>
		<button class="qq-delete-btn" onclick={(e) => { e.stopPropagation(); onRemove(); }} aria-label="Remove question">
			<svg width="12" height="12" viewBox="0 0 14 14" fill="none">
				<path d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
			</svg>
		</button>
	</div>

	{#if !collapsed}
		<div class="qq-body">
			{#if q.type === 'multiple-choice'}
				<div class="qq-field">
					<div class="qq-label">Question</div>
					<textarea
						class="qq-textarea"
						rows="2"
						placeholder="Type your question here…"
						value={q.question}
						oninput={(e) => onUpdate({ ...q, question: (e.target as HTMLTextAreaElement).value })}
					></textarea>
				</div>
				<div class="qq-field">
					<div class="qq-label-row">
						<span class="qq-label">Code Snippet <span class="qq-hint">(optional)</span></span>
						{#if q.codeSnippet !== undefined}
							<button class="qq-remove-snippet-btn" onclick={() => onUpdate({ ...q, codeSnippet: undefined, codeLanguage: undefined })}>Remove snippet</button>
						{:else}
							<button class="qq-add-snippet-btn" onclick={() => onUpdate({ ...q, codeSnippet: '', codeLanguage: 'java' })}>+ Add code snippet</button>
						{/if}
					</div>
					{#if q.codeSnippet !== undefined}
						<select
							class="qq-lang-select"
							value={q.codeLanguage ?? 'java'}
							onchange={(e) => onUpdate({ ...q, codeLanguage: (e.target as HTMLSelectElement).value })}
						>
							{#each LANGUAGES as lang}
								<option value={lang}>{lang}</option>
							{/each}
						</select>
						<div class="qq-code-wrap">
							<CodeEditor
								content={q.codeSnippet}
								language={q.codeLanguage ?? 'java'}
								placeholder="// paste your code snippet here"
								onUpdate={(val) => onUpdate({ ...q, codeSnippet: val })}
							/>
						</div>
					{/if}
				</div>
				<div class="qq-field">
					<div class="qq-label">Choices — <span class="qq-hint">select ◎ to mark the correct answer</span></div>
					{#each q.choices as choice, i}
						<div class="mc-choice-row">
							<input
								type="radio"
								name={'mc-correct-' + q.id}
								checked={q.correctIndex === i}
								onchange={() => onUpdate({ ...q, correctIndex: i })}
								title="Mark as correct"
							/>
							<input
								class="mc-choice-input"
								placeholder={'Choice ' + String.fromCharCode(65 + i)}
								value={choice}
								oninput={(e) => updateChoice(i, (e.target as HTMLInputElement).value)}
							/>
							{#if q.choices.length > 2}
								<button class="qq-icon-btn" onclick={() => removeChoice(i)} aria-label="Remove choice">
									<svg width="10" height="10" viewBox="0 0 10 10" fill="none">
										<path d="M2 2l6 6M8 2l-6 6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
									</svg>
								</button>
							{/if}
						</div>
					{/each}
					<button class="qq-add-row-btn" onclick={addChoice}>+ Add choice</button>
				</div>

			{:else if q.type === 'fill-in-blanks'}
				<div class="qq-field">
					<div class="qq-label">Context <span class="qq-hint">(optional preamble or code snippet)</span></div>
					<textarea
						class="qq-textarea"
						rows="2"
						placeholder="Given the following snippet… or leave blank."
						value={q.question}
						oninput={(e) => onUpdate({ ...q, question: (e.target as HTMLTextAreaElement).value })}
					></textarea>
				</div>
				<div class="qq-field">
					<div class="qq-label">Template — <span class="qq-hint">use ____ (4+ underscores) for each blank</span></div>
					<textarea
						class="qq-textarea"
						rows="2"
						placeholder="The ____ keyword declares a variable that ____."
						value={q.template}
						oninput={(e) => updateTemplate((e.target as HTMLTextAreaElement).value)}
					></textarea>
					{#if countBlanks(q.template) > 0}
						<span class="qq-blank-count">{countBlanks(q.template)} blank{countBlanks(q.template) === 1 ? '' : 's'} detected</span>
					{/if}
				</div>
				{#if q.answers.length > 0}
					<div class="qq-field">
						<div class="qq-label">Answers <span class="qq-hint">(in order)</span></div>
						{#each q.answers as answer, i}
							<div class="fib-answer-row">
								<span class="fib-num">{i + 1}</span>
								<input
									class="fib-answer-input"
									placeholder="Answer {i + 1}"
									value={answer}
									oninput={(e) => {
										const answers = q.answers.map((a, j) => (j === i ? (e.target as HTMLInputElement).value : a));
										onUpdate({ ...q, answers });
									}}
								/>
							</div>
						{/each}
					</div>
				{/if}

			{:else if q.type === 'find-the-error'}
				<div class="qq-field">
					<div class="qq-label">Question / Instruction</div>
					<textarea
						class="qq-textarea"
						rows="2"
						placeholder="What is wrong with the following code?"
						value={q.question}
						oninput={(e) => onUpdate({ ...q, question: (e.target as HTMLTextAreaElement).value })}
					></textarea>
				</div>
				<div class="qq-field">
					<div class="qq-label">Code <span class="qq-hint">(contains the error)</span></div>
					<select
						class="qq-lang-select"
						value={q.language}
						onchange={(e) => onUpdate({ ...q, language: (e.target as HTMLSelectElement).value })}
					>
						{#each LANGUAGES as lang}
							<option value={lang}>{lang}</option>
						{/each}
					</select>
					<div class="qq-code-wrap">
						<CodeEditor
							content={q.code}
							language={q.language}
							placeholder="# paste the buggy code here"
							onUpdate={(val) => onUpdate({ ...q, code: val })}
						/>
					</div>
				</div>
				<div class="qq-field">
					<div class="qq-label qq-answer-label">Answer / Explanation <span class="qq-hint">(instructor view)</span></div>
					<textarea
						class="qq-textarea"
						rows="3"
						placeholder="The error is on line X: … The fix is …"
						value={q.explanation}
						oninput={(e) => onUpdate({ ...q, explanation: (e.target as HTMLTextAreaElement).value })}
					></textarea>
				</div>

			{:else if q.type === 'free-response'}
				<div class="qq-field">
					<div class="qq-label">Prompt</div>
					<textarea
						class="qq-textarea"
						rows="3"
						placeholder="Write a function that takes… and returns…"
						value={q.prompt}
						oninput={(e) => onUpdate({ ...q, prompt: (e.target as HTMLTextAreaElement).value })}
					></textarea>
				</div>
				<div class="qq-field">
					<div class="qq-label">Language</div>
					<select
						class="qq-lang-select"
						value={q.language}
						onchange={(e) => onUpdate({ ...q, language: (e.target as HTMLSelectElement).value })}
					>
						{#each LANGUAGES as lang}
							<option value={lang}>{lang}</option>
						{/each}
					</select>
				</div>
				<div class="qq-field">
					<div class="qq-label">Starter Code <span class="qq-hint">(optional)</span></div>
					<div class="qq-code-wrap">
						<CodeEditor
							content={q.starterCode}
							language={q.language}
							placeholder="# starter code or function signature"
							onUpdate={(val) => onUpdate({ ...q, starterCode: val })}
						/>
					</div>
				</div>
				<div class="qq-field">
					<div class="qq-label qq-answer-label">Sample Solution <span class="qq-hint">(instructor view)</span></div>
					<div class="qq-code-wrap">
						<CodeEditor
							content={q.sampleSolution}
							language={q.language}
							placeholder="# sample solution"
							onUpdate={(val) => onUpdate({ ...q, sampleSolution: val })}
						/>
					</div>
				</div>

			{:else if q.type === 'true-false'}
				<div class="qq-field">
					<div class="qq-label">Statement</div>
					<textarea
						class="qq-textarea"
						rows="2"
						placeholder="Enter the statement students must evaluate…"
						value={q.statement}
						oninput={(e) => onUpdate({ ...q, statement: (e.target as HTMLTextAreaElement).value })}
					></textarea>
				</div>
				<div class="qq-field">
					<div class="qq-label qq-answer-label">Correct Answer <span class="qq-hint">(instructor view)</span></div>
					<div class="tf-toggle-row">
						<button
							class={'tf-btn' + (q.isTrue ? ' tf-selected-true' : '')}
							onclick={() => onUpdate({ ...q, isTrue: true })}
						>True</button>
						<button
							class={'tf-btn' + (!q.isTrue ? ' tf-selected-false' : '')}
							onclick={() => onUpdate({ ...q, isTrue: false })}
						>False</button>
					</div>
				</div>
				<div class="qq-field">
					<div class="qq-label qq-answer-label">Explanation <span class="qq-hint">(optional, instructor view)</span></div>
					<textarea
						class="qq-textarea"
						rows="2"
						placeholder="Explain why the statement is true or false…"
						value={q.explanation ?? ''}
						oninput={(e) => onUpdate({ ...q, explanation: (e.target as HTMLTextAreaElement).value })}
					></textarea>
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.quiz-question {
		border: 1px solid var(--line);
		border-radius: var(--radius);
		overflow: hidden;
		background: var(--surface-2);
	}

	.qq-head {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 10px;
		background: var(--surface-2);
		border-bottom: 1px solid var(--line);
		min-height: 38px;
	}

	.quiz-question:not(:has(+ .quiz-question)) .qq-head,
	.quiz-question:last-child .qq-head {
		border-bottom-color: transparent;
	}

	.qq-num {
		font-family: var(--mono);
		font-size: 10px;
		color: var(--ink-4);
		font-weight: 600;
		flex-shrink: 0;
		min-width: 14px;
		text-align: right;
	}

	.qq-type-badge {
		font-family: var(--mono);
		font-size: 9.5px;
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.07em;
		padding: 2px 7px;
		border-radius: 3px;
		flex-shrink: 0;
	}

	.qq-multiple-choice  { background: oklch(0.24 0.06 145); color: oklch(0.75 0.1 145); }
	.qq-fill-in-blanks   { background: oklch(0.24 0.06 220); color: oklch(0.75 0.1 220); }
	.qq-find-the-error   { background: oklch(0.26 0.07 20);  color: oklch(0.78 0.12 20); }
	.qq-free-response    { background: oklch(0.24 0.06 270); color: oklch(0.75 0.1 270); }
	.qq-true-false       { background: oklch(0.24 0.06 60);  color: oklch(0.78 0.12 60); }

	.qq-preview {
		flex: 1;
		min-width: 0;
		font-size: 12.5px;
		color: var(--ink-3);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.qq-collapse-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--ink-4);
		padding: 2px 3px;
		border-radius: 3px;
		flex-shrink: 0;
	}

	.qq-collapse-btn svg {
		width: 10px;
		height: 10px;
		transition: transform 0.15s;
		transform: rotate(0deg);
	}

	.qq-collapse-btn.open svg {
		transform: rotate(90deg);
	}

	.qq-collapse-btn:hover { color: var(--ink-2); }

	.qq-delete-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--ink-4);
		padding: 2px 4px;
		border-radius: 3px;
		flex-shrink: 0;
	}

	.qq-delete-btn:hover { color: oklch(0.55 0.18 25); }

	.qq-body {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.qq-field {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}

	.qq-label {
		font-size: 11px;
		font-weight: 600;
		color: var(--ink-3);
		text-transform: uppercase;
		letter-spacing: 0.06em;
	}

	.qq-answer-label { color: oklch(0.62 0.09 55); }

	.qq-hint {
		font-weight: 400;
		text-transform: none;
		letter-spacing: 0;
		color: var(--ink-4);
	}

	.qq-textarea {
		width: 100%;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		color: var(--ink);
		font-size: 13px;
		padding: 7px 10px;
		resize: vertical;
		font-family: inherit;
		line-height: 1.5;
		outline: none;
	}

	.qq-textarea:focus { border-color: var(--accent); }

	.mc-choice-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.mc-choice-row input[type="radio"] {
		flex-shrink: 0;
		accent-color: oklch(0.65 0.14 145);
	}

	.mc-choice-input {
		flex: 1;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		color: var(--ink);
		font-size: 13px;
		padding: 5px 9px;
		outline: none;
	}

	.mc-choice-input:focus { border-color: var(--accent); }

	.qq-icon-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		background: transparent;
		border: none;
		cursor: pointer;
		color: var(--ink-4);
		padding: 3px;
		border-radius: 3px;
	}

	.qq-icon-btn:hover { color: oklch(0.55 0.18 25); }

	.qq-add-row-btn {
		align-self: flex-start;
		background: transparent;
		border: 1px dashed var(--line-strong);
		border-radius: 4px;
		color: var(--ink-4);
		font-size: 12px;
		padding: 4px 10px;
		cursor: pointer;
		margin-top: 2px;
	}

	.qq-add-row-btn:hover { border-color: var(--accent); color: var(--accent-ink); }

	.qq-blank-count {
		font-size: 11px;
		color: var(--ink-4);
		font-style: italic;
	}

	.fib-answer-row {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.fib-num {
		font-family: var(--mono);
		font-size: 11px;
		color: var(--ink-4);
		min-width: 16px;
		text-align: right;
		flex-shrink: 0;
	}

	.fib-answer-input {
		flex: 1;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		color: var(--ink);
		font-size: 13px;
		padding: 5px 9px;
		outline: none;
	}

	.fib-answer-input:focus { border-color: var(--accent); }

	.qq-lang-select {
		align-self: flex-start;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: 4px;
		color: var(--ink-2);
		font-size: 11.5px;
		font-family: var(--mono);
		padding: 3px 6px;
		outline: none;
		margin-bottom: 4px;
	}

	.qq-code-wrap {
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		overflow: hidden;
		min-height: 120px;
	}

	.qq-label-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	.qq-add-snippet-btn {
		background: transparent;
		border: 1px dashed var(--line-strong);
		border-radius: 4px;
		color: var(--ink-4);
		font-size: 11.5px;
		padding: 2px 9px;
		cursor: pointer;
	}

	.qq-add-snippet-btn:hover { border-color: var(--accent); color: var(--accent-ink); }

	.qq-remove-snippet-btn {
		background: transparent;
		border: none;
		color: var(--ink-4);
		font-size: 11px;
		cursor: pointer;
		padding: 2px 4px;
	}

	.qq-remove-snippet-btn:hover { color: oklch(0.55 0.18 25); }

	.tf-toggle-row {
		display: flex;
		gap: 8px;
	}

	.tf-btn {
		padding: 6px 22px;
		border-radius: 5px;
		font-size: 13px;
		font-weight: 600;
		cursor: pointer;
		border: 1px solid var(--line-strong);
		background: var(--surface);
		color: var(--ink-3);
		transition: all 0.15s;
	}

	.tf-selected-true {
		border-color: oklch(0.55 0.14 145);
		background: oklch(0.22 0.06 145);
		color: oklch(0.8 0.12 145);
	}

	.tf-selected-false {
		border-color: oklch(0.55 0.14 20);
		background: oklch(0.22 0.06 20);
		color: oklch(0.8 0.12 20);
	}
</style>
