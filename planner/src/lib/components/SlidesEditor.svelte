<script lang="ts">
	import CodeEditor from './CodeEditor.svelte';

	interface Props {
		courseId: string;
		weekIdx: number;
		dayIdx: number;
	}

	let { courseId, weekIdx, dayIdx }: Props = $props();

	let content = $state('');
	let loaded = $state(false);
	let saving = $state(false);
	let savedFlash = $state(false);
	let uploading = $state(false);
	let version = $state(0);
	let saveTimeout: ReturnType<typeof setTimeout> | null = null;
	let flashTimeout: ReturnType<typeof setTimeout> | null = null;
	let fileInput: HTMLInputElement;

	// Canonical URL for the fullscreen link (no cache-bust param)
	const viewerUrl = $derived(`/${courseId}/slides/${weekIdx}/${dayIdx}`);

	// Opens reveal.js's built-in print layout; use Cmd/Ctrl+P in the new tab to save as PDF
	const pdfUrl = $derived(`${viewerUrl}?print-pdf`);

	// URL used by the iframe — version bump forces a fresh load after each save
	const iframeSrc = $derived(`/${courseId}/slides/${weekIdx}/${dayIdx}?v=${version}`);

	$effect(() => {
		let aborted = false;
		const url = `/api/courses/${courseId}/slides/${weekIdx}/${dayIdx}`;
		loaded = false;
		fetch(url)
			.then((r) => r.text())
			.then((text) => {
				if (!aborted) {
					content = text;
					loaded = true;
				}
			});
		return () => {
			aborted = true;
		};
	});

	function scheduleSave() {
		if (saveTimeout) clearTimeout(saveTimeout);
		saveTimeout = setTimeout(doSave, 900);
	}

	async function doSave() {
		saving = true;
		await fetch(`/api/courses/${courseId}/slides/${weekIdx}/${dayIdx}`, {
			method: 'PUT',
			headers: { 'Content-Type': 'text/plain' },
			body: content
		});
		saving = false;
		savedFlash = true;
		if (flashTimeout) clearTimeout(flashTimeout);
		flashTimeout = setTimeout(() => (savedFlash = false), 2000);
		version++;
	}

	function handleUpdate(val: string) {
		content = val;
		scheduleSave();
	}

	async function handleImageUpload(e: Event) {
		const files = Array.from((e.target as HTMLInputElement).files ?? []);
		if (!files.length) return;
		uploading = true;
		try {
			let tags = '';
			for (const file of files) {
				const form = new FormData();
				form.append('file', file);
				const res = await fetch(`/api/courses/${courseId}/images`, { method: 'POST', body: form });
				if (!res.ok) { alert(`Upload failed for ${file.name}`); continue; }
				const { filename } = await res.json();
				tags += `\n        <img src="/api/courses/${courseId}/images/${filename}" alt="" style="max-width:100%">`;
			}
			if (tags) {
				const bodyClose = content.lastIndexOf('</body>');
				content = bodyClose !== -1
					? content.slice(0, bodyClose) + tags + '\n' + content.slice(bodyClose)
					: content + tags;
				await doSave();
			}
		} finally {
			uploading = false;
			fileInput.value = '';
		}
	}
</script>

<div class="slides-editor">
	<div class="editor-pane">
		<div class="pane-toolbar">
			<span class="pane-label">HTML</span>
			<span class="status-text">
				{#if uploading}Uploading…{:else if saving}Saving…{:else if savedFlash}Saved{/if}
			</span>
			<input bind:this={fileInput} type="file" accept="image/*" multiple onchange={handleImageUpload} style="display:none" />
			<button class="reload-btn" onclick={() => fileInput.click()} disabled={uploading} title="Upload an image and insert it into the slides HTML">
				<svg width="11" height="11" viewBox="0 0 12 12" fill="none">
					<path d="M6 8V2M3.5 4.5L6 2l2.5 2.5M2 10h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
				Image
			</button>
			<button class="reload-btn" onclick={doSave} title="Save and reload preview">
				<svg width="12" height="12" viewBox="0 0 12 12" fill="none">
					<path d="M10.5 6A4.5 4.5 0 1 1 6 1.5M6 1.5V4M6 1.5 8 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
				Save
			</button>
		</div>
		<div class="editor-body">
			{#if loaded}
				<CodeEditor
					{content}
					language="html"
					placeholder="<!doctype html>..."
					onUpdate={handleUpdate}
				/>
			{:else}
				<div class="loading-state">Loading…</div>
			{/if}
		</div>
	</div>

	<div class="preview-pane">
		<div class="pane-toolbar">
			<span class="pane-label">Preview</span>
			<a
				href={pdfUrl}
				target="_blank"
				rel="noopener noreferrer"
				class="open-btn"
				style="margin-left: auto;"
				data-sveltekit-reload
				title="Opens the print layout in a new tab — press Cmd/Ctrl+P there and choose Save as PDF"
			>
				PDF
				<svg width="10" height="10" viewBox="0 0 10 10" fill="none">
					<path d="M6 1h3v3M9 1 5.5 4.5M1 6v3h3M1 9l3.5-3.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
			</a>
			<a
				href={viewerUrl}
				target="_blank"
				rel="noopener noreferrer"
				class="open-btn"
				data-sveltekit-reload
			>
				Fullscreen
				<svg width="10" height="10" viewBox="0 0 10 10" fill="none">
					<path d="M6 1h3v3M9 1 5.5 4.5M1 6v3h3M1 9l3.5-3.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
				</svg>
			</a>
		</div>
		<iframe src={iframeSrc} title="Slides preview" class="preview-frame"></iframe>
	</div>
</div>

<style>
	.slides-editor {
		display: grid;
		grid-template-columns: 75% 25%;
		height: 540px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		overflow: hidden;
		margin-top: 10px;
	}

	.editor-pane {
		display: flex;
		flex-direction: column;
		border-right: 1px solid var(--line);
		min-height: 0;
	}

	.preview-pane {
		display: flex;
		flex-direction: column;
		min-height: 0;
		background: #141312;
	}

	.pane-toolbar {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 7px 12px;
		background: var(--surface-2);
		border-bottom: 1px solid var(--line);
		flex-shrink: 0;
	}

	.pane-label {
		font-family: var(--mono);
		font-size: 10px;
		text-transform: uppercase;
		letter-spacing: 0.08em;
		color: var(--ink-3);
		font-weight: 600;
	}

	.status-text {
		font-size: 11px;
		color: var(--ink-4);
		font-style: italic;
		min-width: 40px;
	}

	.reload-btn {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 3px 10px;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		color: var(--ink-3);
		font-size: 11.5px;
		font-weight: 500;
		transition: all 0.15s;
	}

	.reload-btn:hover {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent-ink);
	}

	.editor-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		background: #0d0c0b;
	}

	.editor-body :global(.cm-host) {
		height: 100%;
	}

	.editor-body :global(.cm-editor) {
		height: 100%;
	}

	.editor-body :global(.cm-scroller) {
		min-height: unset !important;
	}

	.loading-state {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 100%;
		color: var(--ink-4);
		font-size: 13px;
		font-style: italic;
	}

	.open-btn {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		color: var(--ink-3);
		font-size: 11.5px;
		text-decoration: none;
		padding: 3px 10px;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: 5px;
		transition: all 0.15s;
	}

	.open-btn:hover {
		color: var(--accent-ink);
		border-color: var(--accent);
		background: var(--accent-soft);
	}

	.preview-frame {
		flex: 1;
		width: 100%;
		border: none;
		display: block;
	}
</style>
