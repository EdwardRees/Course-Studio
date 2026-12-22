<script lang="ts">
	import type { MultilingualSupport, VocabTerm } from '$lib/types.js';
	import { uid } from '$lib/utils.js';

	interface Props {
		support: MultilingualSupport;
		onUpdate: (support: MultilingualSupport) => void;
	}

	let { support, onUpdate }: Props = $props();

	let open = $state(false);

	let objCount = $derived((support.languageObjectives ?? []).length);
	let vocabCount = $derived((support.keyVocabulary ?? []).length);
	let hasContent = $derived(
		objCount > 0 ||
			vocabCount > 0 ||
			!!support.languageScaffolds ||
			!!support.homeLanguageConnections
	);

	let badgeText = $derived(
		[objCount > 0 ? `${objCount} obj.` : '', vocabCount > 0 ? `${vocabCount} terms` : '']
			.filter(Boolean)
			.join(' · ') || 'ELL / multilingual · optional'
	);

	function patch(changes: Partial<MultilingualSupport>) {
		onUpdate({ ...support, ...changes });
	}

	// Language objectives
	function updateObjective(i: number, val: string) {
		const updated = [...(support.languageObjectives ?? [])];
		updated[i] = val;
		patch({ languageObjectives: updated });
	}
	function addObjective() {
		patch({ languageObjectives: [...(support.languageObjectives ?? []), ''] });
		open = true;
	}
	function removeObjective(i: number) {
		patch({ languageObjectives: (support.languageObjectives ?? []).filter((_, j) => j !== i) });
	}

	// Key vocabulary
	function updateTerm(id: string, changes: Partial<VocabTerm>) {
		patch({
			keyVocabulary: (support.keyVocabulary ?? []).map((t) =>
				t.id === id ? { ...t, ...changes } : t
			)
		});
	}
	function addTerm() {
		patch({
			keyVocabulary: [...(support.keyVocabulary ?? []), { id: uid(), term: '', definition: '' }]
		});
		open = true;
	}
	function removeTerm(id: string) {
		patch({ keyVocabulary: (support.keyVocabulary ?? []).filter((t) => t.id !== id) });
	}
</script>

<section class="section">
	<div class="section-head">
		<div style="display: flex; align-items: center; gap: 10px;">
			<h2>Multilingual Support</h2>
			{#if hasContent}
				<span class="ml-badge">{badgeText}</span>
			{:else}
				<span class="sub">{badgeText}</span>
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
				{hasContent ? 'Edit multilingual support' : 'Add multilingual support'}
			{/if}
		</button>
	</div>

	{#if open}
		<div class="ml-body">
			<!-- Language Objectives -->
			<div class="ml-subsection">
				<div class="ml-sublabel">Language Objectives</div>
				<p class="ml-hint">
					What language skills will students practice alongside the content? (e.g. "Students will
					explain a loop using 'first… then… finally…' sentence frames.")
				</p>
				<div class="ubd-list">
					{#each support.languageObjectives ?? [] as obj, i}
						<div class="ubd-item">
							<input
								class="ubd-item-input"
								value={obj}
								placeholder="Students will be able to…"
								oninput={(e) => updateObjective(i, (e.target as HTMLInputElement).value)}
							/>
							<button class="icon-btn danger" onclick={() => removeObjective(i)} aria-label="Remove">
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
					<button class="add-row" onclick={addObjective}>
						<span class="plus">+</span>
						<span>Add language objective</span>
					</button>
				</div>
			</div>

			<!-- Key Vocabulary -->
			<div class="ml-subsection">
				<div class="ml-sublabel">Key Vocabulary</div>
				<p class="ml-hint">
					Technical terms and academic language to pre-teach or highlight. Include a brief
					definition students can reference.
				</p>
				<div class="vocab-list">
					{#each support.keyVocabulary ?? [] as term (term.id)}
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

			<!-- Language Scaffolds -->
			<div class="ml-subsection">
				<div class="ml-sublabel">Language Scaffolds</div>
				<p class="ml-hint">
					Support strategies to make the lesson accessible: sentence starters, word banks, graphic
					organizers, visual supports, bilingual glossaries, think-alouds.
				</p>
				<textarea
					class="ml-textarea"
					value={support.languageScaffolds ?? ''}
					placeholder="e.g. Provide a word bank of loop vocabulary on the board. Use a flowchart template to scaffold pseudocode writing. Pair multilingual students with a code-annotated worksheet."
					oninput={(e) => patch({ languageScaffolds: (e.target as HTMLTextAreaElement).value })}
				></textarea>
			</div>

			<!-- Home Language Connections -->
			<div class="ml-subsection">
				<div class="ml-sublabel">Home Language Connections</div>
				<p class="ml-hint">
					How can students' primary languages be an asset here? Notes on leveraging translanguaging,
					cross-linguistic transfer, or home language resources.
				</p>
				<textarea
					class="ml-textarea"
					value={support.homeLanguageConnections ?? ''}
					placeholder="e.g. Encourage students to write pseudocode comments in their home language first. Point out that 'algorithm' is cognate with Arabic 'al-Khwarizmi'. Allow bilingual pair discussion before English write-up."
					oninput={(e) =>
						patch({ homeLanguageConnections: (e.target as HTMLTextAreaElement).value })}
				></textarea>
			</div>
		</div>
	{/if}
</section>

<style>
	.section {
		border-top: 1px solid var(--line);
		padding: 20px 0px;
	}

	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}

	.section-head h2 {
		font-size: 14px;
		font-weight: 600;
		margin: 0;
		color: var(--ink);
	}

	.sub {
		font-size: 12px;
		color: var(--ink-4);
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

	.ml-body {
		margin-top: 16px;
		display: flex;
		flex-direction: column;
		gap: 20px;
	}

	.ml-subsection {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.ml-sublabel {
		font-size: 12px;
		font-weight: 600;
		color: var(--ink-2);
		text-transform: uppercase;
		letter-spacing: 0.05em;
	}

	.ml-hint {
		font-size: 12px;
		color: var(--ink-4);
		margin: 0;
		line-height: 1.5;
	}

	.ml-textarea {
		width: 100%;
		min-height: 80px;
		background: var(--surface-2);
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

	.ml-textarea:focus {
		border-color: oklch(0.5 0.08 230);
	}

	/* Shared list styles (matching LessonDesign / UbDSection) */
	.ubd-list {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.ubd-item {
		display: flex;
		align-items: center;
		gap: 6px;
	}

	.ubd-item-input {
		flex: 1;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		padding: 7px 10px;
		font-size: 13px;
		color: var(--ink);
		outline: none;
		transition: border-color 0.12s;
	}

	.ubd-item-input:focus {
		border-color: oklch(0.5 0.08 230);
	}

	/* Vocabulary grid */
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
		background: var(--surface-2);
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
