<script lang="ts">
	import type { WeekMultilingualSupport, VocabTerm } from '$lib/types.js';
	import { uid } from '$lib/utils.js';

	interface Props {
		support: WeekMultilingualSupport;
		onUpdate: (support: WeekMultilingualSupport) => void;
	}

	let { support, onUpdate }: Props = $props();

	let open = $state(false);

	let vocabCount = $derived((support.unitVocabulary ?? []).length);
	let hasContent = $derived(!!support.languageDemands || vocabCount > 0);

	let badgeText = $derived(
		[vocabCount > 0 ? `${vocabCount} unit terms` : '', support.languageDemands ? 'demands' : '']
			.filter(Boolean)
			.join(' · ')
	);

	function patch(changes: Partial<WeekMultilingualSupport>) {
		onUpdate({ ...support, ...changes });
	}

	function updateTerm(id: string, changes: Partial<VocabTerm>) {
		patch({
			unitVocabulary: (support.unitVocabulary ?? []).map((t) =>
				t.id === id ? { ...t, ...changes } : t
			)
		});
	}
	function addTerm() {
		patch({
			unitVocabulary: [...(support.unitVocabulary ?? []), { id: uid(), term: '', definition: '' }]
		});
		open = true;
	}
	function removeTerm(id: string) {
		patch({ unitVocabulary: (support.unitVocabulary ?? []).filter((t) => t.id !== id) });
	}
</script>

<div class="ubd-unit">
	<div class="ubd-unit-head">
		<div class="ubd-unit-title">
			<span>Multilingual Planning</span>
			{#if hasContent}
				<span class="ml-badge">{badgeText}</span>
			{:else}
				<span class="ubd-badge ubd-badge-empty">unit vocabulary &amp; language demands · optional</span>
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
				{hasContent ? 'Edit multilingual planning' : 'Add multilingual planning'}
			{/if}
		</button>
	</div>

	{#if open}
		<div class="ubd-unit-body">
			<!-- Language Demands -->
			<div class="ubd-subsection">
				<div class="ubd-sublabel">Language Demands</div>
				<p class="ubd-hint">
					What reading, writing, listening, and speaking does this unit require? Note any tasks that
					may be challenging for language learners.
				</p>
				<textarea
					class="ubd-textarea"
					value={support.languageDemands ?? ''}
					placeholder="e.g. Students must read technical documentation in English. Written lab reports require precise use of past tense. Discussion-based code reviews require academic oral language."
					oninput={(e) => patch({ languageDemands: (e.target as HTMLTextAreaElement).value })}
				></textarea>
			</div>

			<!-- Unit Vocabulary -->
			<div class="ubd-subsection">
				<div class="ubd-sublabel">Unit Vocabulary</div>
				<p class="ubd-hint">
					Key terms students will encounter throughout this unit. This shared list complements
					day-level vocabulary.
				</p>
				<div class="vocab-list">
					{#each support.unitVocabulary ?? [] as term (term.id)}
						<div class="vocab-row">
							<input
								class="vocab-term-input"
								value={term.term}
								placeholder="Term"
								oninput={(e) => updateTerm(term.id, { term: (e.target as HTMLInputElement).value })}
							/>
							<input
								class="vocab-def-input"
								value={term.definition}
								placeholder="Definition or student-friendly explanation…"
								oninput={(e) =>
									updateTerm(term.id, { definition: (e.target as HTMLInputElement).value })}
							/>
							<button class="icon-btn danger" onclick={() => removeTerm(term.id)} aria-label="Remove">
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
					{/each}
					<button class="add-row" onclick={addTerm}>
						<span class="plus">+</span>
						<span>Add vocabulary term</span>
					</button>
				</div>
			</div>
		</div>
	{/if}
</div>

<style>
	.ubd-unit {
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		overflow: hidden;
    margin-top: 20px;
	}

	.ubd-unit-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 16px;
		background: var(--surface);
	}

	.ubd-unit-title {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		font-weight: 600;
		color: var(--ink-2);
	}

	.ubd-badge {
		font-size: 11px;
		font-weight: 500;
		background: var(--surface-2);
		color: var(--ink-3);
		border: 1px solid var(--line-strong);
		border-radius: 4px;
		padding: 1px 7px;
		line-height: 1.6;
	}

	.ubd-badge-empty {
		font-weight: 400;
	}

	.ml-badge {
		font-size: 11px;
		font-weight: 500;
		background: oklch(0.22 0.05 230);
		color: oklch(0.78 0.1 230);
		border: 1px solid oklch(0.32 0.07 230);
		border-radius: 4px;
		padding: 1px 7px;
		line-height: 1.6;
		white-space: nowrap;
	}

	.slides-toggle-btn {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 12px;
		color: var(--ink-3);
		background: transparent;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		padding: 4px 10px;
		cursor: pointer;
		white-space: nowrap;
		transition: color 0.12s, border-color 0.12s;
	}

	.slides-toggle-btn:hover {
		color: var(--ink);
		border-color: var(--ink-4);
	}

	.ubd-unit-body {
		padding: 16px;
		border-top: 1px solid var(--line);
		display: flex;
		flex-direction: column;
		gap: 20px;
		background: var(--bg);
	}

	.ubd-subsection {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.ubd-sublabel {
		font-size: 12px;
		font-weight: 600;
		color: var(--ink-2);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.ubd-hint {
		font-size: 12px;
		color: var(--ink-4);
		margin: 0;
		line-height: 1.5;
	}

	.ubd-textarea {
		width: 100%;
		min-height: 80px;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		padding: 10px 12px;
		font-size: 13px;
		color: var(--ink);
		line-height: 1.5;
		outline: none;
		transition: border-color 0.12s;
		resize: vertical;
	}

	.ubd-textarea:focus {
		border-color: oklch(0.5 0.08 230);
	}

	.vocab-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.vocab-row {
		display: grid;
		grid-template-columns: 180px 1fr auto;
		gap: 6px;
		align-items: center;
	}

	.vocab-term-input,
	.vocab-def-input {
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		padding: 7px 10px;
		font-size: 13px;
		color: var(--ink);
		outline: none;
		transition: border-color 0.12s;
		min-width: 0;
	}

	.vocab-term-input:focus,
	.vocab-def-input:focus {
		border-color: oklch(0.5 0.08 230);
	}

	.vocab-term-input {
		font-weight: 500;
	}

	.add-row {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		background: transparent;
		border: 1px dashed var(--line-strong);
		border-radius: var(--radius);
		padding: 6px 12px;
		font-size: 12px;
		color: var(--ink-3);
		cursor: pointer;
		align-self: flex-start;
		transition: color 0.12s, border-color 0.12s;
	}

	.add-row:hover {
		color: var(--ink);
		border-color: var(--ink-4);
	}

	.plus {
		font-size: 14px;
		line-height: 1;
	}

	.icon-btn {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 28px;
		height: 28px;
		border-radius: 6px;
		border: none;
		background: transparent;
		cursor: pointer;
		color: var(--ink-4);
		flex-shrink: 0;
		transition: color 0.12s, background 0.12s;
	}

	.icon-btn.danger:hover {
		color: oklch(0.65 0.18 25);
		background: oklch(0.18 0.04 25);
	}
</style>
