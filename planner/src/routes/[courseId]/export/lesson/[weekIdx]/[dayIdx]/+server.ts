import { getCourse } from '$lib/db.server.js';
import { ACTIVITY_TYPES } from '$lib/types.js';
import type { Course, Week, Day } from '$lib/types.js';
import type { MultilingualSupport, WeekMultilingualSupport, VocabTerm } from '$lib/types.js';
import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

function esc(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function actLabel(type: string): string {
	return ACTIVITY_TYPES.find((t) => t.id === type)?.label ?? type;
}

function vocabTableHtml(terms: VocabTerm[]): string {
	if (terms.length === 0) return '';
	return `<table class="vocab-table">
  <thead><tr><th>Term</th><th>Definition</th></tr></thead>
  <tbody>${terms.map((t) => `<tr><td>${esc(t.term)}</td><td>${esc(t.definition)}</td></tr>`).join('')}</tbody>
</table>`;
}

function weekMLHtml(ml: WeekMultilingualSupport): string {
	const hasDemands = !!ml.languageDemands;
	const hasVocab = (ml.unitVocabulary?.length ?? 0) > 0;
	if (!hasDemands && !hasVocab) return '';
	return `
<section>
<h2>Multilingual Planning — Unit Level</h2>
<div class="ml-block">
  ${hasDemands ? `<div class="ml-sub">Language Demands</div><p class="ml-text">${esc(ml.languageDemands!)}</p>` : ''}
  ${hasVocab ? `<div class="ml-sub">Unit Vocabulary</div>${vocabTableHtml(ml.unitVocabulary!)}` : ''}
</div>
</section>`;
}

function dayMLHtml(ml: MultilingualSupport): string {
	const hasObj = (ml.languageObjectives?.length ?? 0) > 0;
	const hasVocab = (ml.keyVocabulary?.length ?? 0) > 0;
	const hasScaffolds = !!ml.languageScaffolds;
	const hasHome = !!ml.homeLanguageConnections;
	if (!hasObj && !hasVocab && !hasScaffolds && !hasHome) return '';
	return `
<section>
<h2>Multilingual Support</h2>
<div class="ml-block">
  ${hasObj ? `<div class="ml-sub">Language Objectives</div>
  <ul class="items">${ml.languageObjectives!.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
  ${hasVocab ? `<div class="ml-sub">Key Vocabulary</div>${vocabTableHtml(ml.keyVocabulary!)}` : ''}
  ${hasScaffolds ? `<div class="ml-sub">Language Scaffolds</div><p class="ml-text">${esc(ml.languageScaffolds!)}</p>` : ''}
  ${hasHome ? `<div class="ml-sub">Home Language Connections</div><p class="ml-text">${esc(ml.homeLanguageConnections!)}</p>` : ''}
</div>
</section>`;
}

function lessonPlanHtml(course: Course, week: Week, weekIdx: number, day: Day, dayIdx: number): string {
	const hasUbD =
		(week.enduringUnderstandings?.length ?? 0) > 0 ||
		(week.essentialQuestions?.length ?? 0) > 0 ||
		!!week.performanceTasks ||
		!!week.otherEvidence;

	const hasDiff =
		!!day.differentiation?.engagement ||
		!!day.differentiation?.representation ||
		!!day.differentiation?.expression;

	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(course.name)} · Week ${weekIdx + 1} Day ${dayIdx + 1} · Lesson Plan</title>
<style>
*,*::before,*::after{box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:11pt;color:#1c1917;line-height:1.55;margin:0;background:#fff}
.page{max-width:820px;margin:0 auto;padding:48px 56px 80px}
@media print{.no-print{display:none!important}.page{padding:0;max-width:none}section{break-inside:avoid}@page{margin:.75in 1in}}
.print-bar{display:flex;gap:10px;justify-content:flex-end;margin-bottom:28px}
.print-btn{padding:7px 18px;background:#1c1917;color:#fff;border:none;border-radius:5px;font-size:10pt;cursor:pointer;font-family:inherit}
.print-btn:hover{background:#374151}
header{display:flex;justify-content:space-between;align-items:flex-start;padding-bottom:18px;border-bottom:2px solid #1c1917;margin-bottom:32px}
.course-name{font-size:20pt;font-weight:700;letter-spacing:-.02em;line-height:1.1}
.course-code{font-family:monospace;font-size:9pt;color:#6b7280;letter-spacing:.05em;margin-top:4px}
.lesson-meta{text-align:right}
.week-label{font-size:9.5pt;color:#6b7280;margin-bottom:2px}
.day-label{font-size:13pt;font-weight:600}
h2{font-size:8pt;text-transform:uppercase;letter-spacing:.12em;font-weight:700;color:#6b7280;margin:36px 0 14px;padding-bottom:6px;border-bottom:1px solid #e5e7eb}
h3{font-size:10pt;font-weight:700;margin:18px 0 6px;color:#1c1917}
.stage-label{font-size:8pt;text-transform:uppercase;letter-spacing:.1em;font-weight:700;color:#9ca3af;margin:16px 0 10px}
.hint{font-size:9.5pt;color:#9ca3af;font-style:italic;margin:0 0 8px}
ul.items{margin:0 0 4px;padding:0 0 0 18px}
ul.items li{font-size:10.5pt;margin:3px 0}
.itin-table{width:100%;border-collapse:collapse;margin-top:4px}
.itin-table th{font-size:8pt;text-transform:uppercase;letter-spacing:.07em;color:#9ca3af;text-align:left;padding:4px 8px;border-bottom:1px solid #e5e7eb}
.itin-table td{padding:6px 8px;vertical-align:top;border-bottom:1px solid #f3f4f6;font-size:10.5pt}
.itin-num{font-family:monospace;font-size:9pt;color:#d1d5db;width:24px;text-align:right}
.itin-dur{font-family:monospace;font-size:9pt;color:#6b7280;width:72px;white-space:nowrap}
.act-row{display:flex;gap:10px;align-items:flex-start;padding:7px 0;border-bottom:1px solid #f3f4f6}
.act-badge{font-family:monospace;font-size:8pt;font-weight:700;text-transform:uppercase;letter-spacing:.04em;background:#f3f4f6;color:#374151;padding:2px 6px;border-radius:3px;white-space:nowrap;flex-shrink:0;margin-top:2px}
.act-body{flex:1}
.act-title{font-weight:600;font-size:10.5pt}
.act-dur{font-family:monospace;font-size:8.5pt;color:#9ca3af;margin-left:8px}
.act-notes{font-size:10pt;color:#4b5563;margin-top:3px;white-space:pre-wrap}
.udl-grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-top:8px}
.udl-col{border-left:3px solid;padding-left:12px}
.udl-col.eng{border-color:#f59e0b}.udl-col.rep{border-color:#0ea5e9}.udl-col.exp{border-color:#8b5cf6}
.udl-label{font-size:8pt;font-weight:700;text-transform:uppercase;letter-spacing:.08em;margin-bottom:5px}
.udl-col.eng .udl-label{color:#d97706}.udl-col.rep .udl-label{color:#0284c7}.udl-col.exp .udl-label{color:#7c3aed}
.udl-text{font-size:10pt;color:#374151;margin:0;white-space:pre-wrap}
.topic-item{font-weight:600;font-size:10.5pt;margin:8px 0 2px}
.sub-item{font-size:10pt;color:#374151;margin:1px 0 1px 16px}
.asg-block{margin:10px 0;padding:12px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px}
.asg-head{display:flex;align-items:baseline;gap:8px;margin-bottom:6px}
.asg-badge{font-family:monospace;font-size:8pt;font-weight:700;text-transform:uppercase;letter-spacing:.04em;padding:2px 6px;border-radius:3px;flex-shrink:0}
.badge-in-class{background:#fef3c7;color:#b45309}.badge-lab{background:#e0f2fe;color:#0369a1}.badge-project{background:#f3e8ff;color:#7e22ce}
.asg-title{font-weight:600;font-size:11pt}
.file-name{font-family:monospace;font-size:8.5pt;color:#6b7280;margin:8px 0 3px}
.file-content{font-size:9.5pt;color:#374151;white-space:pre-wrap;margin:0;font-family:inherit;background:#f3f4f6;padding:8px 10px;border-radius:4px;overflow-x:auto}
.empty{color:#9ca3af;font-style:italic;font-size:10pt}
.ml-block{background:#f0f9ff;border:1px solid #bae6fd;border-radius:6px;padding:14px 16px;margin-top:4px}
.ml-sub{font-size:9pt;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:#0369a1;margin:12px 0 5px}
.ml-sub:first-child{margin-top:0}
.ml-text{font-size:10.5pt;color:#374151;margin:0;white-space:pre-wrap;line-height:1.5}
.vocab-table{width:100%;border-collapse:collapse;margin-top:4px}
.vocab-table th{font-size:8pt;text-transform:uppercase;letter-spacing:.07em;color:#9ca3af;text-align:left;padding:3px 8px;border-bottom:1px solid #e5e7eb}
.vocab-table td{padding:5px 8px;border-bottom:1px solid #f3f4f6;font-size:10pt;vertical-align:top}
.vocab-table td:first-child{font-weight:600;width:150px}
</style>
</head>
<body>
<div class="page">

<div class="print-bar no-print">
  <button class="print-btn" onclick="window.print()">Print / Save as PDF</button>
</div>

<header>
  <div>
    <div class="course-name">${esc(course.name || 'Untitled Course')}</div>
    <div class="course-code">${esc(course.code || '')}</div>
  </div>
  <div class="lesson-meta">
    <div class="week-label">Week ${weekIdx + 1}${week.title ? ` — ${esc(week.title)}` : ''}</div>
    <div class="day-label">Day ${dayIdx + 1}${day.title ? ` — ${esc(day.title)}` : ''}</div>
  </div>
</header>

${week.multilingualSupport ? weekMLHtml(week.multilingualSupport) : ''}

${hasUbD ? `
<section>
<h2>Unit Design (Understanding by Design)</h2>

<div class="stage-label">Stage 1 — Desired Results</div>

${(week.enduringUnderstandings?.length ?? 0) > 0 ? `
<h3>Enduring Understandings</h3>
<ul class="items">${week.enduringUnderstandings!.map((u) => `<li>${esc(u)}</li>`).join('')}</ul>
` : ''}

${(week.essentialQuestions?.length ?? 0) > 0 ? `
<h3>Essential Questions</h3>
<ul class="items">${week.essentialQuestions!.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>
` : ''}

${week.performanceTasks || week.otherEvidence ? `<div class="stage-label">Stage 2 — Assessment Evidence</div>` : ''}

${week.performanceTasks ? `
<h3>Performance Tasks</h3>
<p style="font-size:10.5pt;white-space:pre-wrap;margin:0">${esc(week.performanceTasks)}</p>
` : ''}

${week.otherEvidence ? `
<h3>Other Evidence</h3>
<p style="font-size:10.5pt;white-space:pre-wrap;margin:0">${esc(week.otherEvidence)}</p>
` : ''}
</section>
` : ''}

<section>
<h2>Stage 3 — Lesson Plan</h2>

${(day.itinerary?.length ?? 0) > 0 ? `
<h3>Itinerary</h3>
<table class="itin-table">
  <thead><tr><th></th><th>Time</th><th>Activity</th></tr></thead>
  <tbody>
    ${day.itinerary!.map((s, i) => `
    <tr>
      <td class="itin-num">${i + 1}</td>
      <td class="itin-dur">${esc(s.duration)}</td>
      <td>${esc(s.label)}</td>
    </tr>`).join('')}
  </tbody>
</table>
` : ''}

${(day.learningObjectives?.length ?? 0) > 0 ? `
<h3>Learning Objectives</h3>
<ul class="items">${day.learningObjectives!.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
` : ''}

${(day.activities?.length ?? 0) > 0 ? `
<h3>Exercises &amp; Activities</h3>
${day.activities!.map((a) => `
<div class="act-row">
  <span class="act-badge">${esc(actLabel(a.type))}</span>
  <div class="act-body">
    <span class="act-title">${esc(a.title)}</span>${a.duration ? `<span class="act-dur">${esc(a.duration)}</span>` : ''}
    ${a.notes ? `<div class="act-notes">${esc(a.notes)}</div>` : ''}
  </div>
</div>`).join('')}
` : ''}

${hasDiff ? `
<h3>Differentiation (UDL)</h3>
<div class="udl-grid">
  ${day.differentiation?.engagement ? `
  <div class="udl-col eng">
    <div class="udl-label">Engagement</div>
    <p class="udl-text">${esc(day.differentiation.engagement)}</p>
  </div>` : '<div></div>'}
  ${day.differentiation?.representation ? `
  <div class="udl-col rep">
    <div class="udl-label">Representation</div>
    <p class="udl-text">${esc(day.differentiation.representation)}</p>
  </div>` : '<div></div>'}
  ${day.differentiation?.expression ? `
  <div class="udl-col exp">
    <div class="udl-label">Expression</div>
    <p class="udl-text">${esc(day.differentiation.expression)}</p>
  </div>` : '<div></div>'}
</div>
` : ''}

${!hasUbD && (day.itinerary?.length ?? 0) === 0 && (day.learningObjectives?.length ?? 0) === 0 && (day.activities?.length ?? 0) === 0 && !hasDiff ? '<p class="empty">No lesson design notes yet.</p>' : ''}
</section>

${day.multilingualSupport ? dayMLHtml(day.multilingualSupport) : ''}

${(day.topics?.length ?? 0) > 0 ? `
<section>
<h2>Topics</h2>
${day.topics.map((t) => `
<div class="topic-item">${t.done ? '✓ ' : ''}${esc(t.title)}</div>
${(t.subtopics?.length ?? 0) > 0 ? t.subtopics.map((s) => `<div class="sub-item">${s.done ? '✓ ' : ''}${esc(s.title)}</div>`).join('') : ''}
`).join('')}
</section>
` : ''}

${(day.assignments?.length ?? 0) > 0 ? `
<section>
<h2>Assignments</h2>
${day.assignments.map((a) => `
<div class="asg-block">
  <div class="asg-head">
    <span class="asg-badge badge-${a.type}">${a.type === 'in-class' ? 'In-Class' : a.type === 'lab' ? 'Lab' : 'Project'}</span>
    <span class="asg-title">${esc(a.title || 'Untitled')}</span>
  </div>
  ${a.files.filter((f) => f.language === 'markdown' && f.content).map((f) => `
  <div class="file-name">${esc(f.name)}</div>
  <pre class="file-content">${esc(f.content)}</pre>
  `).join('')}
</div>`).join('')}
</section>
` : ''}

</div>
</body>
</html>`;
}

export const GET: RequestHandler = ({ params }) => {
	const { courseId, weekIdx, dayIdx } = params;
	const wIdx = parseInt(weekIdx);
	const dIdx = parseInt(dayIdx);

	const course = getCourse(courseId);
	if (!course) throw error(404, 'Course not found');
	const week = course.weeks[wIdx];
	if (!week) throw error(404, 'Week not found');
	const day = week.days[dIdx];
	if (!day) throw error(404, 'Day not found');

	return new Response(lessonPlanHtml(course, week, wIdx, day, dIdx), {
		headers: { 'Content-Type': 'text/html; charset=utf-8' }
	});
};
