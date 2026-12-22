import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ComponentProps } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Sidebar from './Sidebar.svelte';
import type { Course } from '$lib/types.js';
// Sidebar.svelte's collapsed-mode CSS rules live in app.css, which is normally
// loaded by the root layout. Import it here so CSS-driven assertions
// (e.g. "the week title is hidden when collapsed") are testing real behavior.
import '../../app.css';

const course: Course = {
	name: 'Test Course',
	code: 'CS 101',
	weeksCount: 1,
	weeks: [{ id: 'w1', title: 'Intro Week', days: [] }],
	topicBank: []
};

function baseProps(overrides: Partial<ComponentProps<typeof Sidebar>> = {}) {
	return {
		courseId: 'c1',
		course,
		activeIdx: -1,
		collapsed: false,
		onUpdateCourse: () => {},
		onSelectWeek: () => {},
		onSetWeeksCount: () => {},
		onToggleCollapse: () => {},
		...overrides
	};
}

beforeEach(() => {
	vi.stubGlobal(
		'fetch',
		vi.fn(() => Promise.resolve(new Response(JSON.stringify([]), { status: 200 })))
	);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('Sidebar', () => {
	it('shows course details and bank sections when expanded', async () => {
		render(Sidebar, baseProps());

		await expect.element(page.getByPlaceholder('Untitled Course')).toBeVisible();
		await expect.element(page.getByText('Resources')).toBeVisible();
		await expect.element(page.getByText('Topic Bank')).toBeVisible();
	});

	it('hides course details and bank sections when collapsed', async () => {
		render(Sidebar, baseProps({ collapsed: true }));

		await expect.element(page.getByPlaceholder('Untitled Course')).not.toBeInTheDocument();
		await expect.element(page.getByText('Resources')).not.toBeInTheDocument();
		await expect.element(page.getByText('Topic Bank')).not.toBeInTheDocument();
	});

	it('hides week title text but keeps week rows clickable when collapsed', async () => {
		const onSelectWeek = vi.fn();
		render(Sidebar, baseProps({ collapsed: true, onSelectWeek }));

		await expect.element(page.getByText('Intro Week')).not.toBeVisible();

		// The .title/.num text is display:none when collapsed, so the row's
		// accessible name falls back to its `title` attribute ("Intro Week").
		await page.getByRole('button', { name: 'Intro Week' }).click();
		expect(onSelectWeek).toHaveBeenCalledWith(0);
	});

	it('calls onToggleCollapse when the toggle button is clicked', async () => {
		const onToggleCollapse = vi.fn();
		render(Sidebar, baseProps({ onToggleCollapse }));

		await page.getByRole('button', { name: 'Collapse sidebar' }).click();
		expect(onToggleCollapse).toHaveBeenCalledOnce();
	});

	it('labels the toggle button "Expand sidebar" when collapsed', async () => {
		render(Sidebar, baseProps({ collapsed: true }));

		await expect.element(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
	});
});
