<script lang="ts">
	import type { Course, Holiday } from '$lib/types.js';
	import { WEEKDAYS } from '$lib/types.js';
	import { getScheduleDates, toISODate, uid, findHoliday } from '$lib/utils.js';

	interface Props {
		course: Course;
		onUpdateCourse: (course: Course) => void;
	}

	let { course, onUpdateCourse }: Props = $props();

	const MONTH_NAMES = [
		'January',
		'February',
		'March',
		'April',
		'May',
		'June',
		'July',
		'August',
		'September',
		'October',
		'November',
		'December'
	];

	function initialMonth(): { year: number; month: number } {
		const base = course.startDate ? new Date(`${course.startDate}T00:00:00`) : new Date();
		return { year: base.getFullYear(), month: base.getMonth() };
	}

	let viewYear = $state(initialMonth().year);
	let viewMonth = $state(initialMonth().month);

	function goToPrevMonth() {
		if (viewMonth === 0) {
			viewMonth = 11;
			viewYear -= 1;
		} else {
			viewMonth -= 1;
		}
	}

	function goToNextMonth() {
		if (viewMonth === 11) {
			viewMonth = 0;
			viewYear += 1;
		} else {
			viewMonth += 1;
		}
	}

	function setStartDate(v: string) {
		onUpdateCourse({ ...course, startDate: v || undefined });
		if (v) {
			const d = new Date(`${v}T00:00:00`);
			viewYear = d.getFullYear();
			viewMonth = d.getMonth();
		}
	}

	function toggleMeetingDay(day: number) {
		const current = course.meetingDays ?? [];
		const next = current.includes(day)
			? current.filter((d) => d !== day)
			: [...current, day].sort((a, b) => a - b);
		onUpdateCourse({ ...course, meetingDays: next });
	}

	let scheduleDates = $derived(getScheduleDates(course));

	let slotByDate = $derived.by(() => {
		const map = new Map<string, string>();
		scheduleDates.forEach((weekDates, weekIdx) => {
			weekDates.forEach((d, dayIdx) => {
				if (d) map.set(toISODate(d), `W${weekIdx + 1} · D${dayIdx + 1}`);
			});
		});
		return map;
	});

	interface Cell {
		date: Date;
		iso: string;
	}

	let cells = $derived.by(() => {
		const first = new Date(viewYear, viewMonth, 1);
		const startOffset = first.getDay();
		const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
		const list: (Cell | null)[] = [];
		for (let i = 0; i < startOffset; i++) list.push(null);
		for (let d = 1; d <= daysInMonth; d++) {
			const date = new Date(viewYear, viewMonth, d);
			list.push({ date, iso: toISODate(date) });
		}
		return list;
	});

	let hasConfig = $derived(!!course.startDate && (course.meetingDays ?? []).length > 0);

	function holidayForDate(iso: string): Holiday | undefined {
		return findHoliday(iso, course.holidays ?? []);
	}

	let holidayFormOpen = $state(false);
	let editingHolidayId = $state<string | null>(null);
	let holidayStartDraft = $state('');
	let holidayEndDraft = $state('');
	let holidayLabelDraft = $state('');

	function openNewHoliday(iso: string) {
		editingHolidayId = null;
		holidayStartDraft = iso;
		holidayEndDraft = '';
		holidayLabelDraft = '';
		holidayFormOpen = true;
	}

	function openEditHoliday(h: Holiday) {
		editingHolidayId = h.id;
		holidayStartDraft = h.startDate;
		holidayEndDraft = h.endDate ?? '';
		holidayLabelDraft = h.label;
		holidayFormOpen = true;
	}

	function onCellClick(iso: string) {
		const existing = holidayForDate(iso);
		if (existing) openEditHoliday(existing);
		else openNewHoliday(iso);
	}

	function closeHolidayForm() {
		holidayFormOpen = false;
	}

	function saveHoliday() {
		if (!holidayStartDraft) return;
		const holiday: Holiday = {
			id: editingHolidayId ?? uid(),
			startDate: holidayStartDraft,
			endDate: holidayEndDraft || undefined,
			label: holidayLabelDraft.trim()
		};
		const existing = course.holidays ?? [];
		const holidays = editingHolidayId
			? existing.map((h) => (h.id === editingHolidayId ? holiday : h))
			: [...existing, holiday];
		holidays.sort((a, b) => a.startDate.localeCompare(b.startDate));
		onUpdateCourse({ ...course, holidays });
		holidayFormOpen = false;
	}

	function deleteHoliday(id: string) {
		onUpdateCourse({ ...course, holidays: (course.holidays ?? []).filter((h) => h.id !== id) });
		if (editingHolidayId === id) holidayFormOpen = false;
	}
</script>

<div>
	<div class="week-header" style="align-items: baseline;">
		<div>
			<div class="eyebrow">Calendar</div>
			<h1>Semester Schedule</h1>
		</div>
	</div>

	<div class="cal-settings">
		<label class="cal-field">
			<span>Start date</span>
			<input
				type="date"
				value={course.startDate ?? ''}
				onchange={(e) => setStartDate((e.target as HTMLInputElement).value)}
			/>
		</label>
		<div class="cal-field">
			<span>Meeting days</span>
			<div class="cal-weekday-toggles">
				{#each WEEKDAYS as wd (wd.id)}
					<button
						type="button"
						class={'cal-weekday-btn' +
							((course.meetingDays ?? []).includes(wd.id) ? ' active' : '')}
						onclick={() => toggleMeetingDay(wd.id)}>{wd.label}</button
					>
				{/each}
			</div>
		</div>
	</div>

	{#if !hasConfig}
		<div class="cal-hint">
			Set a start date and at least one meeting day to see computed class dates on the grid below.
		</div>
	{/if}

	<div class="cal-month-nav">
		<button type="button" onclick={goToPrevMonth} aria-label="Previous month">‹</button>
		<div class="cal-month-label">{MONTH_NAMES[viewMonth]} {viewYear}</div>
		<button type="button" onclick={goToNextMonth} aria-label="Next month">›</button>
	</div>

	<div class="cal-grid">
		{#each WEEKDAYS as wd (wd.id)}
			<div class="cal-grid-weekday">{wd.label}</div>
		{/each}
		{#each cells as cell, i (i)}
			{#if cell === null}
				<div class="cal-cell cal-cell-empty"></div>
			{:else}
				{@const slot = slotByDate.get(cell.iso)}
				{@const holiday = holidayForDate(cell.iso)}
				<div
					class={'cal-cell' +
						(slot ? ' cal-cell-meeting' : '') +
						(holiday ? ' cal-cell-holiday' : '')}
					onclick={() => onCellClick(cell.iso)}
					role="button"
					tabindex="0"
					onkeydown={(e) => e.key === 'Enter' && onCellClick(cell.iso)}
				>
					<div class="cal-cell-date">{cell.date.getDate()}</div>
					{#if slot}<div class="cal-cell-slot">{slot}</div>{/if}
					{#if holiday}<div class="cal-cell-holiday-label">{holiday.label || 'Holiday'}</div>{/if}
				</div>
			{/if}
		{/each}
	</div>

	<div class="cal-holidays-section">
		<h2>Holidays &amp; Breaks</h2>
		{#if (course.holidays ?? []).length === 0}
			<div class="cal-holidays-empty">
				No holidays added yet — click any date above, or use the button below.
			</div>
		{:else}
			<div class="cal-holidays-list">
				{#each course.holidays ?? [] as h (h.id)}
					<div class="cal-holiday-item">
						<span class="cal-holiday-range">
							{h.startDate}{#if h.endDate && h.endDate !== h.startDate}&nbsp;–&nbsp;{h.endDate}{/if}
						</span>
						<span class="cal-holiday-label">{h.label || 'Untitled'}</span>
						<button class="icon-btn" onclick={() => openEditHoliday(h)} aria-label="Edit holiday">
							<svg width="11" height="11" viewBox="0 0 14 14" fill="none">
								<path
									d="M9.5 2l2.5 2.5L4.5 12H2v-2.5L9.5 2z"
									stroke="currentColor"
									stroke-width="1.2"
									stroke-linejoin="round"
								/>
							</svg>
						</button>
						<button
							class="icon-btn danger"
							onclick={() => deleteHoliday(h.id)}
							aria-label="Remove holiday"
						>
							<svg width="11" height="11" viewBox="0 0 14 14" fill="none">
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
			</div>
		{/if}
		<button
			type="button"
			class="cal-add-holiday-btn"
			onclick={() => openNewHoliday(toISODate(new Date()))}
		>
			+ Add holiday
		</button>
	</div>

	{#if holidayFormOpen}
		<div
			class="cal-holiday-overlay"
			role="presentation"
			onclick={closeHolidayForm}
			onkeydown={(e) => e.key === 'Escape' && closeHolidayForm()}
		>
			<div
				class="cal-holiday-dialog"
				role="dialog"
				aria-modal="true"
				aria-label="Add or edit holiday"
				tabindex="-1"
				onclick={(e) => e.stopPropagation()}
				onkeydown={(e) => {
					if (e.key === 'Escape') {
						closeHolidayForm();
					} else {
						e.stopPropagation();
					}
				}}
			>
				<div class="cal-holiday-dialog-title">
					{editingHolidayId ? 'Edit holiday' : 'Add holiday'}
				</div>
				<div class="cal-holiday-dialog-field">
					<label for="cal-holiday-start">Start date</label>
					<input id="cal-holiday-start" type="date" bind:value={holidayStartDraft} />
				</div>
				<div class="cal-holiday-dialog-field">
					<label for="cal-holiday-end">End date (optional)</label>
					<input
						id="cal-holiday-end"
						type="date"
						min={holidayStartDraft}
						bind:value={holidayEndDraft}
					/>
				</div>
				<div class="cal-holiday-dialog-field">
					<label for="cal-holiday-label">Label</label>
					<input
						id="cal-holiday-label"
						type="text"
						placeholder="e.g. Spring Break"
						bind:value={holidayLabelDraft}
					/>
				</div>
				<div class="cal-holiday-dialog-actions">
					{#if editingHolidayId}
						<button
							type="button"
							class="cal-holiday-delete"
							onclick={() => deleteHoliday(editingHolidayId!)}>Delete</button
						>
					{/if}
					<button type="button" class="move-day-cancel" onclick={closeHolidayForm}>Cancel</button>
					<button
						type="button"
						class="move-day-confirm"
						disabled={!holidayStartDraft}
						onclick={saveHoliday}>Save</button
					>
				</div>
			</div>
		</div>
	{/if}
</div>
