<script lang="ts">
	import { untrack } from 'svelte';
	import type { PageData } from './$types';
	import type { CourseInfo } from '$lib/types.js';

	let { data }: { data: PageData } = $props();

	let courses: CourseInfo[] = $state(untrack(() => data.courses));
	let creating = $state(false);
	let newName = $state('');
	let newCode = $state('');
	let loading = $state(false);
	let deletingId = $state<string | null>(null);

	async function createCourse() {
		if (loading) return;
		loading = true;
		try {
			const res = await fetch('/api/courses', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ name: newName.trim(), code: newCode.trim() })
			});
			const { id } = await res.json();
			window.location.href = `/${id}`;
		} catch (e) {
			console.error('Create failed:', e);
			loading = false;
		}
	}

	async function deleteCourse(id: string, name: string) {
		if (!confirm(`Delete "${name || 'Untitled Course'}"?\n\nThis will permanently remove the course and all its data.`)) return;
		deletingId = id;
		try {
			await fetch(`/api/courses/${id}`, { method: 'DELETE' });
			courses = courses.filter((c) => c.id !== id);
		} catch (e) {
			console.error('Delete failed:', e);
		} finally {
			deletingId = null;
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter') createCourse();
		if (e.key === 'Escape') { creating = false; newName = ''; newCode = ''; }
	}
</script>

<div class="picker-shell">
	<header class="header">
		<div class="brand"><span class="dot"></span>Course Studio</div>
		<div class="spacer"></div>
		<a href="/map" class="nav-link">Course Map</a>
	</header>

	<main class="content">
		<div class="section-header">
			<h1 class="section-title">Courses</h1>
			{#if !creating}
				<button class="btn-primary" onclick={() => { creating = true; }}>
					<svg width="14" height="14" viewBox="0 0 14 14" fill="none">
						<path d="M7 1v12M1 7h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
					</svg>
					New Course
				</button>
			{/if}
		</div>

		{#if creating}
			<div class="create-form">
				<div class="form-row">
					<input
						class="input"
						type="text"
						placeholder="Course name"
						bind:value={newName}
						onkeydown={handleKeydown}
					/>
					<input
						class="input input-code"
						type="text"
						placeholder="Code (e.g. CS101)"
						bind:value={newCode}
						onkeydown={handleKeydown}
					/>
				</div>
				<div class="form-actions">
					<button class="btn-primary" onclick={createCourse} disabled={loading}>
						{loading ? 'Creating…' : 'Create'}
					</button>
					<button class="btn-ghost" onclick={() => { creating = false; newName = ''; newCode = ''; }}>
						Cancel
					</button>
				</div>
			</div>
		{/if}

		{#if courses.length === 0 && !creating}
			<div class="empty">
				<p>No courses yet.</p>
				<button class="btn-primary" onclick={() => { creating = true; }}>Create your first course</button>
			</div>
		{:else}
			<ul class="course-list">
				{#each courses as course (course.id)}
					<li class="course-card">
						<a href="/{course.id}" class="course-link">
							<div class="course-info">
								<span class="course-name">{course.name || 'Untitled Course'}</span>
								{#if course.code}
									<span class="course-code">{course.code}</span>
								{/if}
							</div>
							<svg class="arrow" width="16" height="16" viewBox="0 0 16 16" fill="none">
								<path d="M6 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
							</svg>
						</a>
						<button
							class="btn-delete"
							onclick={() => deleteCourse(course.id, course.name)}
							disabled={deletingId === course.id}
							title="Delete course"
						>
							<svg width="14" height="14" viewBox="0 0 14 14" fill="none">
								<path d="M2 3.5h10M5.5 3.5V2h3v1.5M5 5.5l.5 5M9 5.5l-.5 5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
							</svg>
						</button>
					</li>
				{/each}
			</ul>
		{/if}
	</main>
</div>

<style>
	.picker-shell {
		min-height: 100vh;
		display: flex;
		flex-direction: column;
		background: var(--bg);
	}

	.header {
		height: 56px;
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 0 32px;
		background: var(--surface);
		border-bottom: 1px solid var(--line);
		flex-shrink: 0;
	}

	.spacer {
		flex: 1;
	}

	.nav-link {
		font-size: 13px;
		font-weight: 500;
		color: var(--ink-3);
		text-decoration: none;
		padding: 5px 10px;
		border-radius: var(--radius);
		transition: color 0.12s, background 0.12s;
	}

	.nav-link:hover {
		color: var(--ink);
		background: var(--surface-2);
	}

	.brand {
		font-family: var(--serif);
		font-weight: 600;
		font-size: 16px;
		letter-spacing: -0.005em;
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--accent);
		display: inline-block;
	}

	.content {
		max-width: 640px;
		width: 100%;
		margin: 64px auto 0;
		padding: 0 24px 64px;
	}

	.section-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: 20px;
	}

	.section-title {
		font-size: 22px;
		font-weight: 600;
		font-family: var(--serif);
		letter-spacing: -0.01em;
		color: var(--ink);
		margin: 0;
	}

	.course-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.course-card {
		display: flex;
		align-items: stretch;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		overflow: hidden;
		transition: border-color 0.12s;
	}

	.course-card:hover {
		border-color: var(--line-strong);
	}

	.course-link {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 16px 20px;
		text-decoration: none;
		color: inherit;
	}

	.course-info {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.course-name {
		font-size: 15px;
		font-weight: 500;
		color: var(--ink);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.course-code {
		font-family: var(--mono);
		font-size: 12px;
		color: var(--ink-3);
		letter-spacing: 0.03em;
	}

	.arrow {
		color: var(--ink-4);
		flex-shrink: 0;
		transition: color 0.12s, transform 0.12s;
	}

	.course-link:hover .arrow {
		color: var(--ink-2);
		transform: translateX(2px);
	}

	.btn-delete {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		background: transparent;
		border: none;
		border-left: 1px solid var(--line);
		color: var(--ink-4);
		cursor: pointer;
		transition: color 0.12s, background 0.12s;
		flex-shrink: 0;
	}

	.btn-delete:hover {
		color: oklch(0.65 0.18 25);
		background: oklch(0.18 0.04 25);
	}

	.btn-delete:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}

	.create-form {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		padding: 20px;
		margin-bottom: 16px;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.form-row {
		display: flex;
		gap: 10px;
	}

	.input {
		flex: 1;
		background: var(--surface-2);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		padding: 8px 12px;
		font-size: 14px;
		color: var(--ink);
		outline: none;
		transition: border-color 0.12s;
	}

	.input:focus {
		border-color: var(--accent);
	}

	.input-code {
		flex: 0 0 160px;
	}

	.form-actions {
		display: flex;
		gap: 8px;
	}

	.btn-primary {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		background: var(--accent);
		color: #fff;
		border: none;
		border-radius: var(--radius);
		padding: 7px 14px;
		font-size: 13px;
		font-weight: 500;
		cursor: pointer;
		transition: opacity 0.12s;
	}

	.btn-primary:hover {
		opacity: 0.85;
	}

	.btn-primary:disabled {
		opacity: 0.5;
		cursor: not-allowed;
	}

	.btn-ghost {
		background: transparent;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		padding: 7px 14px;
		font-size: 13px;
		color: var(--ink-2);
		cursor: pointer;
		transition: border-color 0.12s, color 0.12s;
	}

	.btn-ghost:hover {
		border-color: var(--ink-4);
		color: var(--ink);
	}

	.empty {
		text-align: center;
		padding: 64px 0;
		color: var(--ink-3);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 16px;
	}

	.empty p {
		margin: 0;
		font-size: 15px;
	}
</style>
