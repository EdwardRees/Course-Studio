<script lang="ts">
	interface Props {
		enduringUnderstandings: string[];
		essentialQuestions: string[];
		performanceTasks: string;
		otherEvidence: string;
		enduringUnderstandingBank: string[];
		essentialQuestionBank: string[];
		onUpdate: (eu: string[], eq: string[], pt: string, oe: string) => void;
		onUpdateBanks: (euBank: string[], eqBank: string[]) => void;
	}

	let {
		enduringUnderstandings,
		essentialQuestions,
		performanceTasks,
		otherEvidence,
		enduringUnderstandingBank,
		essentialQuestionBank,
		onUpdate,
		onUpdateBanks
	}: Props = $props();

	let open = $state(false);

	let hasContent = $derived(
		enduringUnderstandings.length > 0 ||
			essentialQuestions.length > 0 ||
			!!performanceTasks ||
			!!otherEvidence
	);

	let s1Count = $derived(enduringUnderstandings.length + essentialQuestions.length);
	let hasS2 = $derived(!!(performanceTasks || otherEvidence));

	// Bank items not already used in this unit — available to reuse
	let availableEUBank = $derived(enduringUnderstandingBank.filter((b) => !enduringUnderstandings.includes(b)));
	let availableEQBank = $derived(essentialQuestionBank.filter((b) => !essentialQuestions.includes(b)));

	// Stage 1 helpers
	function updateEU(i: number, val: string) {
		const eu = [...enduringUnderstandings];
		eu[i] = val;
		onUpdate(eu, essentialQuestions, performanceTasks, otherEvidence);
	}
	function addEU() {
		onUpdate([...enduringUnderstandings, ''], essentialQuestions, performanceTasks, otherEvidence);
		open = true;
	}
	function removeEU(i: number) {
		onUpdate(enduringUnderstandings.filter((_, j) => j !== i), essentialQuestions, performanceTasks, otherEvidence);
	}
	function commitEUToBank(i: number) {
		const val = (enduringUnderstandings[i] ?? '').trim();
		if (val && !enduringUnderstandingBank.includes(val)) {
			onUpdateBanks([...enduringUnderstandingBank, val], essentialQuestionBank);
		}
	}

	function updateEQ(i: number, val: string) {
		const eq = [...essentialQuestions];
		eq[i] = val;
		onUpdate(enduringUnderstandings, eq, performanceTasks, otherEvidence);
	}
	function addEQ() {
		onUpdate(enduringUnderstandings, [...essentialQuestions, ''], performanceTasks, otherEvidence);
		open = true;
	}
	function removeEQ(i: number) {
		onUpdate(enduringUnderstandings, essentialQuestions.filter((_, j) => j !== i), performanceTasks, otherEvidence);
	}
	function commitEQToBank(i: number) {
		const val = (essentialQuestions[i] ?? '').trim();
		if (val && !essentialQuestionBank.includes(val)) {
			onUpdateBanks(enduringUnderstandingBank, [...essentialQuestionBank, val]);
		}
	}

	// Bank pickers — reuse a saved understanding/question, or prune the bank
	function useBankEU(value: string) {
		if (enduringUnderstandings.includes(value)) return;
		onUpdate([...enduringUnderstandings, value], essentialQuestions, performanceTasks, otherEvidence);
		open = true;
	}
	function useBankEQ(value: string) {
		if (essentialQuestions.includes(value)) return;
		onUpdate(enduringUnderstandings, [...essentialQuestions, value], performanceTasks, otherEvidence);
		open = true;
	}
	function removeBankEU(value: string) {
		onUpdateBanks(enduringUnderstandingBank.filter((b) => b !== value), essentialQuestionBank);
	}
	function removeBankEQ(value: string) {
		onUpdateBanks(enduringUnderstandingBank, essentialQuestionBank.filter((b) => b !== value));
	}

	// Stage 2 helpers
	function updatePT(val: string) {
		onUpdate(enduringUnderstandings, essentialQuestions, val, otherEvidence);
	}
	function updateOE(val: string) {
		onUpdate(enduringUnderstandings, essentialQuestions, performanceTasks, val);
	}
</script>

<div class="ubd-unit">
	<div class="ubd-unit-head">
		<div class="ubd-unit-title">
			<span>Unit Design</span>
			{#if hasContent}
				<span class="ubd-badge">
					UbD{s1Count > 0 ? ` · ${s1Count} S1` : ''}{hasS2 ? ' · S2' : ''}
				</span>
			{:else}
				<span class="ubd-badge ubd-badge-empty">Understanding by Design · optional</span>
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
				{hasContent ? 'Edit unit design' : 'Add unit design'}
			{/if}
		</button>
	</div>

	{#if open}
		<div class="ubd-unit-body">
			<!-- Stage 1 -->
			<div class="ubd-stage">
				<div class="ubd-stage-label">Stage 1 — Desired Results</div>

				<div class="ubd-subsection">
					<div class="ubd-sublabel">Enduring Understandings</div>
					<p class="ubd-hint">Big ideas students should retain long after the unit ends.</p>
					<div class="ubd-list">
						{#each enduringUnderstandings as item, i}
							<div class="ubd-item">
								<input
									class="ubd-item-input"
									value={item}
									placeholder="e.g. Recursion enables elegant solutions to hierarchical problems"
									oninput={(e) => updateEU(i, (e.target as HTMLInputElement).value)}
									onblur={() => commitEUToBank(i)}
								/>
								<button class="icon-btn danger" onclick={() => removeEU(i)} aria-label="Remove">
									<svg width="13" height="13" viewBox="0 0 14 14" fill="none">
										<path d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4M6 6.5v3.5M8 6.5v3.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
									</svg>
								</button>
							</div>
						{/each}
						<button class="add-row" onclick={addEU}>
							<span class="plus">+</span>
							<span>Add understanding</span>
						</button>
					</div>
					{#if availableEUBank.length > 0}
						<div class="ubd-bank">
							<span class="ubd-bank-label">Reuse from bank</span>
							{#each availableEUBank as bankItem (bankItem)}
								<span class="ubd-chip">
									<button class="ubd-chip-text" onclick={() => useBankEU(bankItem)} title="Add to this unit's understandings">
										{bankItem}
									</button>
									<button class="ubd-chip-x" onclick={() => removeBankEU(bankItem)} aria-label="Remove '{bankItem}' from the bank" title="Remove from bank">×</button>
								</span>
							{/each}
						</div>
					{/if}
				</div>

				<div class="ubd-subsection">
					<div class="ubd-sublabel">Essential Questions</div>
					<p class="ubd-hint">Open-ended questions that frame inquiry and drive transfer.</p>
					<div class="ubd-list">
						{#each essentialQuestions as item, i}
							<div class="ubd-item">
								<input
									class="ubd-item-input"
									value={item}
									placeholder="e.g. When is recursion the right tool, and when is it a trap?"
									oninput={(e) => updateEQ(i, (e.target as HTMLInputElement).value)}
									onblur={() => commitEQToBank(i)}
								/>
								<button class="icon-btn danger" onclick={() => removeEQ(i)} aria-label="Remove">
									<svg width="13" height="13" viewBox="0 0 14 14" fill="none">
										<path d="M3 4h8M5.5 4V2.5h3V4M4.5 4v7a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1V4M6 6.5v3.5M8 6.5v3.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" />
									</svg>
								</button>
							</div>
						{/each}
						<button class="add-row" onclick={addEQ}>
							<span class="plus">+</span>
							<span>Add question</span>
						</button>
					</div>
					{#if availableEQBank.length > 0}
						<div class="ubd-bank">
							<span class="ubd-bank-label">Reuse from bank</span>
							{#each availableEQBank as bankItem (bankItem)}
								<span class="ubd-chip">
									<button class="ubd-chip-text" onclick={() => useBankEQ(bankItem)} title="Add to this unit's questions">
										{bankItem}
									</button>
									<button class="ubd-chip-x" onclick={() => removeBankEQ(bankItem)} aria-label="Remove '{bankItem}' from the bank" title="Remove from bank">×</button>
								</span>
							{/each}
						</div>
					{/if}
				</div>
			</div>

			<!-- Stage 2 -->
			<div class="ubd-stage">
				<div class="ubd-stage-label">Stage 2 — Assessment Evidence</div>

				<div class="ubd-subsection">
					<div class="ubd-sublabel">Performance Tasks</div>
					<p class="ubd-hint">Through what authentic tasks will students demonstrate understanding?</p>
					<textarea
						class="ubd-textarea"
						value={performanceTasks}
						placeholder="e.g. Implement a BST from scratch and explain each design decision in a written reflection."
						oninput={(e) => updatePT((e.target as HTMLTextAreaElement).value)}
					></textarea>
				</div>

				<div class="ubd-subsection">
					<div class="ubd-sublabel">Other Evidence</div>
					<p class="ubd-hint">What other checks will you use? (exit tickets, quizzes, observations, homework)</p>
					<textarea
						class="ubd-textarea"
						value={otherEvidence}
						placeholder="e.g. Daily exit ticket: one concept explained in plain English. Weekly quiz on key operations."
						oninput={(e) => updateOE((e.target as HTMLTextAreaElement).value)}
					></textarea>
				</div>
			</div>
		</div>
	{/if}
</div>
