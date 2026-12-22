import { getCourse, COURSES_DIR } from '$lib/db.server.js';
import { ACTIVITY_TYPES } from '$lib/types.js';
import type { Course, Week, Day, Quiz, QuizQuestion, MultilingualSupport, WeekMultilingualSupport } from '$lib/types.js';
import { error } from '@sveltejs/kit';
import { existsSync, readFileSync, readdirSync } from 'fs';
import { join, extname } from 'path';
import type { RequestHandler } from './$types';

const MIME: Record<string, string> = {
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.png': 'image/png',
	'.gif': 'image/gif',
	'.webp': 'image/webp',
	'.svg': 'image/svg+xml',
	'.avif': 'image/avif'
};

interface ResourceEntry {
	filename: string;
	displayName: string;
	type: 'pdf' | 'image';
	dataUri: string;
}

function loadResources(courseId: string): ResourceEntry[] {
	const dir = join(COURSES_DIR, courseId, 'resources');
	if (!existsSync(dir)) return [];
	const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.avif']);
	return readdirSync(dir)
		.filter((f) => {
			const e = extname(f).toLowerCase();
			return e === '.pdf' || IMAGE_EXTS.has(e);
		})
		.map((filename) => {
			const ext = extname(filename).toLowerCase();
			const type = ext === '.pdf' ? 'pdf' : 'image';
			const mime = MIME[ext] ?? 'application/octet-stream';
			const data = readFileSync(join(dir, filename)).toString('base64');
			return {
				filename,
				displayName: filename.replace(/^\d+-/, ''),
				type,
				dataUri: `data:${mime};base64,${data}`
			};
		});
}

function renderResources(resources: ResourceEntry[]): string {
	if (resources.length === 0) return '';
	return `
<section class="res-section">
  <h2 class="res-heading">Course Resources</h2>
  <div class="res-grid">
    ${resources.map((r) => r.type === 'pdf' ? `
    <a class="res-card res-card-pdf" href="${r.dataUri}" download="${esc(r.displayName)}">
      <svg class="res-card-icon" viewBox="0 0 24 24" fill="none" width="28" height="28">
        <rect x="3" y="1.5" width="14" height="21" rx="1.5" stroke="currentColor" stroke-width="1.5"/>
        <path d="M7 1.5v6h7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <text x="5" y="18" font-size="5" fill="currentColor" font-weight="700" font-family="monospace">PDF</text>
      </svg>
      <span class="res-card-name">${esc(r.displayName)}</span>
      <span class="res-card-action">Download</span>
    </a>` : `
    <div class="res-card res-card-img">
      <img src="${r.dataUri}" alt="${esc(r.displayName)}" class="res-thumb">
      <span class="res-card-name">${esc(r.displayName)}</span>
    </div>`).join('')}
  </div>
</section>`;
}

function inlineImages(html: string, courseId: string): string {
	return html.replace(
		new RegExp(`src="/api/courses/${courseId}/images/([^"]+)"`, 'g'),
		(_match, filename) => {
			const imgPath = join(COURSES_DIR, courseId, 'images', filename);
			if (!existsSync(imgPath)) return _match;
			const mime = MIME[extname(filename).toLowerCase()] ?? 'application/octet-stream';
			const data = readFileSync(imgPath).toString('base64');
			return `src="data:${mime};base64,${data}"`;
		}
	);
}

function esc(s: string): string {
	return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function actLabel(type: string): string {
	return ACTIVITY_TYPES.find((t) => t.id === type)?.label ?? type;
}

function assignmentBadgeClass(type: string): string {
	if (type === 'in-class') return 'badge-in-class';
	if (type === 'lab') return 'badge-lab';
	return 'badge-project';
}

function renderQuizQuestion(q: QuizQuestion, index: number): string {
	const num = index + 1;
	if (q.type === 'multiple-choice') {
		const snippet = q.codeSnippet ? `<pre class="qq-code">${esc(q.codeSnippet)}</pre>` : '';
		const choices = q.choices
			.map((c, j) => `<div class="mc-choice${j === q.correctIndex ? ' correct' : ''}">${String.fromCharCode(65 + j)}. ${esc(c)}</div>`)
			.join('');
		return `<div class="quiz-q"><div class="qq-head"><span class="qq-num">${num}</span><span class="qq-type mc">MC</span><span class="qq-text">${esc(q.question)}</span></div>${snippet}<div class="qq-choices">${choices}</div></div>`;
	}
	if (q.type === 'fill-in-blanks') {
		const answers = q.answers.map((a, j) => `<span class="fib-ans">${j + 1}. ${esc(a)}</span>`).join(' ');
		return `<div class="quiz-q"><div class="qq-head"><span class="qq-num">${num}</span><span class="qq-type fib">Fill</span>${q.question ? `<span class="qq-text">${esc(q.question)}</span>` : ''}</div><div class="qq-template">${esc(q.template)}</div>${answers ? `<div class="qq-answers">Answers: ${answers}</div>` : ''}</div>`;
	}
	if (q.type === 'find-the-error') {
		return `<div class="quiz-q"><div class="qq-head"><span class="qq-num">${num}</span><span class="qq-type fte">Error</span><span class="qq-text">${esc(q.question)}</span></div><pre class="qq-code">${esc(q.code)}</pre>${q.explanation ? `<div class="qq-explain">${esc(q.explanation)}</div>` : ''}</div>`;
	}
	if (q.type === 'true-false') {
		const label = q.isTrue ? 'True' : 'False';
		return `<div class="quiz-q"><div class="qq-head"><span class="qq-num">${num}</span><span class="qq-type tf">T/F</span><span class="qq-text">${esc(q.statement)}</span></div><div class="qq-tf-answer">Answer: ${label}${q.explanation ? ` — ${esc(q.explanation)}` : ''}</div></div>`;
	}
	return `<div class="quiz-q"><div class="qq-head"><span class="qq-num">${num}</span><span class="qq-type fr">Free</span><span class="qq-text">${esc(q.prompt)}</span></div>${q.starterCode ? `<pre class="qq-code">${esc(q.starterCode)}</pre>` : ''}${q.sampleSolution ? `<div class="qq-solution"><div class="qq-solution-label">Sample Solution</div><pre class="qq-code">${esc(q.sampleSolution)}</pre></div>` : ''}</div>`;
}

function renderQuiz(quiz: Quiz, resources: ResourceEntry[]): string {
	const parts: string[] = [];
	parts.push(`<div class="quiz-block">`);
	parts.push(`<div class="quiz-head-row"><span class="quiz-badge">Quiz</span><span class="quiz-title">${esc(quiz.title || 'Untitled Quiz')}</span></div>`);
	if (quiz.link) {
		parts.push(`<div class="quiz-attach"><a href="${esc(quiz.link)}" target="_blank" rel="noopener noreferrer">${esc(quiz.link)}</a></div>`);
	}
	if (quiz.resourceName) {
		const res = resources.find((r) => r.filename === quiz.resourceName);
		if (res) {
			parts.push(`<div class="quiz-attach"><a href="${res.dataUri}" download="${esc(res.displayName)}">${esc(res.displayName)}</a></div>`);
		}
	}
	if (quiz.questions.length > 0) {
		parts.push(`<div class="quiz-questions">`);
		quiz.questions.forEach((q, i) => parts.push(renderQuizQuestion(q, i)));
		parts.push(`</div>`);
	}
	parts.push(`</div>`);
	return parts.join('');
}

function renderVocabTable(terms: { term: string; definition: string }[]): string {
	if (terms.length === 0) return '';
	return `<table class="vocab-table">
    <thead><tr><th>Term</th><th>Definition</th></tr></thead>
    <tbody>${terms.map((t) => `<tr><td>${esc(t.term)}</td><td>${esc(t.definition)}</td></tr>`).join('')}</tbody>
  </table>`;
}

function renderWeekML(ml: WeekMultilingualSupport): string {
	const hasVocab = (ml.unitVocabulary?.length ?? 0) > 0;
	const hasDemands = !!ml.languageDemands;
	if (!hasVocab && !hasDemands) return '';
	return `
<details class="ml-block">
  <summary class="ml-summary">Multilingual Planning <span class="ml-badge-export">ELL</span></summary>
  <div class="ml-body">
    ${hasDemands ? `<div>
      <div class="ml-sub-label">Language Demands</div>
      <p class="ml-text">${esc(ml.languageDemands!)}</p>
    </div>` : ''}
    ${hasVocab ? `<div>
      <div class="ml-sub-label">Unit Vocabulary</div>
      ${renderVocabTable(ml.unitVocabulary!)}
    </div>` : ''}
  </div>
</details>`;
}

function renderDayML(ml: MultilingualSupport): string {
	const hasObj = (ml.languageObjectives?.length ?? 0) > 0;
	const hasVocab = (ml.keyVocabulary?.length ?? 0) > 0;
	const hasScaffolds = !!ml.languageScaffolds;
	const hasHome = !!ml.homeLanguageConnections;
	if (!hasObj && !hasVocab && !hasScaffolds && !hasHome) return '';
	return `
  <div class="panel-section">
    <div class="panel-label ml-panel-label">Multilingual Support</div>
    ${hasObj ? `
    <div style="margin-bottom:12px">
      <div class="ml-sub-label">Language Objectives</div>
      <ul class="obj-list">${ml.languageObjectives!.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>
    </div>` : ''}
    ${hasVocab ? `
    <div style="margin-bottom:12px">
      <div class="ml-sub-label">Key Vocabulary</div>
      ${renderVocabTable(ml.keyVocabulary!)}
    </div>` : ''}
    ${hasScaffolds ? `
    <div style="margin-bottom:12px">
      <div class="ml-sub-label">Language Scaffolds</div>
      <p class="ml-text">${esc(ml.languageScaffolds!)}</p>
    </div>` : ''}
    ${hasHome ? `
    <div>
      <div class="ml-sub-label">Home Language Connections</div>
      <p class="ml-text">${esc(ml.homeLanguageConnections!)}</p>
    </div>` : ''}
  </div>`;
}

function renderDay(day: Day, dayIdx: number, weekIdx: number, resources: ResourceEntry[]): string {
	const hasDiff =
		!!day.differentiation?.engagement ||
		!!day.differentiation?.representation ||
		!!day.differentiation?.expression;

	return `
<div class="day-panel" data-week="${weekIdx}" data-day="${dayIdx}">

  ${(day.itinerary?.length ?? 0) > 0 ? `
  <div class="panel-section">
    <div class="panel-label">Itinerary</div>
    <table class="itin-table">
      <thead><tr><th></th><th>Time</th><th>Step</th></tr></thead>
      <tbody>
        ${day.itinerary!.map((s, i) => `
        <tr>
          <td class="itin-num">${i + 1}</td>
          <td class="itin-dur">${esc(s.duration)}</td>
          <td class="itin-label">${esc(s.label)}</td>
        </tr>`).join('')}
      </tbody>
    </table>
  </div>` : ''}

  ${(day.learningObjectives?.length ?? 0) > 0 ? `
  <div class="panel-section">
    <div class="panel-label">Learning Objectives</div>
    <ul class="obj-list">
      ${day.learningObjectives!.map((o) => `<li>${esc(o)}</li>`).join('')}
    </ul>
  </div>` : ''}

  ${(day.activities?.length ?? 0) > 0 ? `
  <div class="panel-section">
    <div class="panel-label">Exercises &amp; Activities</div>
    ${day.activities!.map((a) => `
    <div class="act-row">
      <span class="act-badge">${esc(actLabel(a.type))}</span>
      <div class="act-body">
        <span class="act-title">${esc(a.title)}</span>
        ${a.duration ? `<span class="act-dur">${esc(a.duration)}</span>` : ''}
        ${a.notes ? `<div class="act-notes">${esc(a.notes)}</div>` : ''}
      </div>
    </div>`).join('')}
  </div>` : ''}

  ${hasDiff ? `
  <div class="panel-section">
    <div class="panel-label">Differentiation (UDL)</div>
    <div class="udl-grid">
      <div class="udl-col udl-eng">
        <div class="udl-col-label">Engagement</div>
        <p class="udl-text">${esc(day.differentiation?.engagement ?? '')}</p>
      </div>
      <div class="udl-col udl-rep">
        <div class="udl-col-label">Representation</div>
        <p class="udl-text">${esc(day.differentiation?.representation ?? '')}</p>
      </div>
      <div class="udl-col udl-exp">
        <div class="udl-col-label">Expression</div>
        <p class="udl-text">${esc(day.differentiation?.expression ?? '')}</p>
      </div>
    </div>
  </div>` : ''}

  ${day.multilingualSupport ? renderDayML(day.multilingualSupport) : ''}

  ${(day.topics?.length ?? 0) > 0 ? `
  <div class="panel-section">
    <div class="panel-label">Topics</div>
    ${day.topics.map((t) => `
    <div class="topic-item${t.done ? ' done' : ''}">
      <span class="topic-check">${t.done ? '✓' : '○'}</span>
      <span>${esc(t.title)}</span>
    </div>
    ${(t.subtopics?.length ?? 0) > 0 ? t.subtopics.map((s) => `
    <div class="subtopic-item${s.done ? ' done' : ''}">
      <span class="topic-check">${s.done ? '✓' : '·'}</span>
      <span>${esc(s.title)}</span>
    </div>`).join('') : ''}
    `).join('')}
  </div>` : ''}

  ${(day.assignments?.length ?? 0) > 0 ? `
  <div class="panel-section">
    <div class="panel-label">Assignments</div>
    ${day.assignments.map((a) => `
    <div class="asg-block">
      <div class="asg-head">
        <span class="asg-badge ${assignmentBadgeClass(a.type)}">${a.type === 'in-class' ? 'In-Class' : a.type === 'lab' ? 'Lab' : 'Project'}</span>
        <span class="asg-title">${esc(a.title || 'Untitled')}</span>
      </div>
      ${a.files.map((f) => `
      <details class="file-details">
        <summary class="file-name">${esc(f.name)}</summary>
        <pre class="file-content">${esc(f.content)}</pre>
      </details>`).join('')}
    </div>`).join('')}
  </div>` : ''}

  ${(day.quizzes?.length ?? 0) > 0 ? `
  <div class="panel-section">
    <div class="panel-label">Quizzes</div>
    ${day.quizzes!.map((quiz) => renderQuiz(quiz, resources)).join('')}
  </div>` : ''}

  <div class="panel-section slides-section">
    <button class="slides-btn" onclick="openSlides(${weekIdx},${dayIdx})">
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="1" y="2" width="12" height="9" rx="1.5" stroke="currentColor" stroke-width="1.3"/><path d="M5 5.5l3 1.5-3 1.5V5.5z" fill="currentColor"/></svg>
      View Slides
    </button>
  </div>

</div>`;
}

function renderWeek(week: Week, weekIdx: number, resources: ResourceEntry[]): string {
	const hasUbD =
		(week.enduringUnderstandings?.length ?? 0) > 0 ||
		(week.essentialQuestions?.length ?? 0) > 0 ||
		!!week.performanceTasks ||
		!!week.otherEvidence;

	return `
<section class="week-section" data-week="${weekIdx}">
  <div class="week-header">
    <div class="week-eyebrow">Week ${weekIdx + 1}</div>
    <h2 class="week-title">${esc(week.title || 'Untitled week')}</h2>
  </div>

  ${week.multilingualSupport ? renderWeekML(week.multilingualSupport) : ''}

  ${hasUbD ? `
  <details class="ubd-block">
    <summary class="ubd-summary">Unit Design (UbD)</summary>
    <div class="ubd-body">
      ${(week.enduringUnderstandings?.length ?? 0) > 0 ? `
      <div class="ubd-sub">
        <div class="ubd-sub-label">Enduring Understandings</div>
        <ul class="obj-list">${week.enduringUnderstandings!.map((u) => `<li>${esc(u)}</li>`).join('')}</ul>
      </div>` : ''}
      ${(week.essentialQuestions?.length ?? 0) > 0 ? `
      <div class="ubd-sub">
        <div class="ubd-sub-label">Essential Questions</div>
        <ul class="obj-list">${week.essentialQuestions!.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>
      </div>` : ''}
      ${week.performanceTasks ? `
      <div class="ubd-sub">
        <div class="ubd-sub-label">Performance Tasks</div>
        <p class="ubd-text">${esc(week.performanceTasks)}</p>
      </div>` : ''}
      ${week.otherEvidence ? `
      <div class="ubd-sub">
        <div class="ubd-sub-label">Other Evidence</div>
        <p class="ubd-text">${esc(week.otherEvidence)}</p>
      </div>` : ''}
    </div>
  </details>` : ''}

  <div class="day-tabs" data-week="${weekIdx}">
    ${week.days.map((d, di) => `
    <button class="day-tab${di === 0 ? ' active' : ''}" onclick="showDay(${weekIdx},${di})" data-week="${weekIdx}" data-day="${di}">
      Day ${di + 1}${d.title ? ` <span class="day-tab-sub">· ${esc(d.title)}</span>` : ''}
    </button>`).join('')}
  </div>

  ${week.days.map((d, di) => renderDay(d, di, weekIdx, resources)).join('')}

</section>`;
}

function courseHtml(courseId: string, course: Course, slidesMap: Record<string, string>, resources: ResourceEntry[]): string {
	const slidesJson = JSON.stringify(slidesMap)
		.replace(/<\/script>/gi, '<\\/script>');

	const weeksHtml = course.weeks.map((w, i) => renderWeek(w, i, resources)).join('');
	const resourcesHtml = renderResources(resources);

	return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(course.name || 'Course')}${course.code ? ` · ${esc(course.code)}` : ''} — Course Materials</title>
<style>
*,*::before,*::after{box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;font-size:14px;color:#e8e4dc;background:#141312;line-height:1.45;margin:0}
a{color:#7dd3c8;text-decoration:none}
/* Layout */
.shell{display:grid;grid-template-columns:240px 1fr;grid-template-rows:52px 1fr;height:100vh}
.topbar{grid-column:1/-1;display:flex;align-items:center;gap:16px;padding:0 22px;background:#1e1c1a;border-bottom:1px solid #2c2a27}
.brand{font-weight:700;font-size:15px;letter-spacing:-.01em}
.brand-dot{display:inline-block;width:8px;height:8px;border-radius:2px;background:oklch(.58 .1 195);margin-right:6px}
.course-meta{margin-left:auto;font-size:12px;color:#7a786f}
.course-meta b{color:#e8e4dc}
.sidebar{background:#1e1c1a;border-right:1px solid #2c2a27;overflow-y:auto;padding:12px 8px}
.main{overflow-y:auto;padding:28px 36px 64px;background:#141312}
.main-inner{max-width:820px;margin:0 auto}
/* Week nav */
.week-nav-item{display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:6px;cursor:pointer;border:1px solid transparent;font-size:13px;color:#b8b4ab;font-weight:500;width:100%;text-align:left;background:transparent}
.week-nav-item:hover{background:#272421;color:#e8e4dc}
.week-nav-item.active{background:oklch(.22 .04 195);border-color:oklch(.85 .04 195);color:#e8e4dc}
.week-num{font-family:monospace;font-size:10.5px;color:#4a4742;letter-spacing:.05em;min-width:28px}
.week-nav-item.active .week-num{color:oklch(.78 .1 195)}
.week-nav-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px}
/* Week section */
.week-section{display:none}.week-section.visible{display:block}
.week-header{padding-bottom:16px;border-bottom:1px solid #2c2a27;margin-bottom:20px}
.week-eyebrow{font-family:monospace;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:oklch(.78 .1 195);margin-bottom:4px;font-weight:700}
.week-title{margin:0;font-size:28px;font-weight:700;letter-spacing:-.015em;line-height:1.1;color:#e8e4dc}
/* UbD block */
.ubd-block{background:#1e1c1a;border:1px solid #2c2a27;border-radius:10px;overflow:hidden;margin-bottom:20px}
.ubd-summary{padding:10px 14px;cursor:pointer;font-size:12.5px;font-weight:600;color:#b8b4ab;list-style:none;display:flex;align-items:center;gap:8px;user-select:none}
.ubd-summary::-webkit-details-marker{display:none}
.ubd-summary::after{content:'▸';font-size:10px;color:#4a4742;margin-left:auto;transition:transform .15s}
details.ubd-block[open] .ubd-summary::after{transform:rotate(90deg)}
.ubd-body{padding:12px 14px 16px;border-top:1px solid #2c2a27;display:flex;flex-direction:column;gap:14px;background:#272421}
.ubd-sub-label{font-size:10px;text-transform:uppercase;letter-spacing:.1em;font-weight:700;color:#7a786f;margin-bottom:5px}
.ubd-text{margin:0;font-size:13px;color:#b8b4ab;white-space:pre-wrap}
.obj-list{margin:0;padding:0 0 0 16px;color:#b8b4ab;font-size:13px}
.obj-list li{margin:3px 0}
/* Day tabs */
.day-tabs{display:flex;gap:2px;border-bottom:1px solid #2c2a27;margin-bottom:0}
.day-tab{border:none;background:transparent;padding:8px 16px;font-size:13px;color:#7a786f;font-weight:500;cursor:pointer;border-bottom:2px solid transparent;margin-bottom:-1px;font-family:inherit}
.day-tab:hover{color:#e8e4dc}
.day-tab.active{color:#e8e4dc;border-bottom-color:oklch(.58 .1 195)}
.day-tab-sub{color:#4a4742;font-size:12px;font-weight:400}
.day-tab.active .day-tab-sub{color:#7a786f}
/* Day panel */
.day-panel{display:none;padding:20px 0 0}.day-panel.visible{display:block}
.panel-section{margin-bottom:28px}
.panel-label{font-size:10px;text-transform:uppercase;letter-spacing:.1em;font-weight:700;color:#7a786f;margin-bottom:10px}
/* Itinerary */
.itin-table{width:100%;border-collapse:collapse}
.itin-table th{font-size:10px;text-transform:uppercase;letter-spacing:.07em;color:#4a4742;text-align:left;padding:4px 8px;border-bottom:1px solid #2c2a27}
.itin-table td{padding:7px 8px;border-bottom:1px solid #1e1c1a;font-size:13px}
.itin-num{font-family:monospace;font-size:10.5px;color:#4a4742;width:24px;text-align:right}
.itin-dur{font-family:monospace;font-size:11px;color:#7a786f;width:72px}
.itin-label{color:#e8e4dc}
/* Activities */
.act-row{display:flex;gap:10px;align-items:flex-start;padding:7px 0;border-bottom:1px solid #1e1c1a}
.act-badge{font-family:monospace;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;background:#272421;color:#7a786f;border:1px solid #3e3b36;padding:2px 7px;border-radius:4px;white-space:nowrap;flex-shrink:0;margin-top:2px}
.act-body{flex:1}
.act-title{font-weight:600;font-size:13px;color:#e8e4dc}
.act-dur{font-family:monospace;font-size:10.5px;color:#7a786f;margin-left:8px}
.act-notes{font-size:12.5px;color:#b8b4ab;margin-top:4px;white-space:pre-wrap}
/* UDL */
.udl-grid{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px}
@media(max-width:600px){.udl-grid{grid-template-columns:1fr}}
.udl-col{background:#1e1c1a;border:1px solid #2c2a27;border-top-width:3px;border-radius:8px;padding:12px}
.udl-col-label{font-size:9.5px;text-transform:uppercase;letter-spacing:.08em;font-weight:700;margin-bottom:6px}
.udl-eng{border-top-color:oklch(.65 .13 60)}.udl-eng .udl-col-label{color:oklch(.65 .13 60)}
.udl-rep{border-top-color:oklch(.58 .1 195)}.udl-rep .udl-col-label{color:oklch(.78 .1 195)}
.udl-exp{border-top-color:oklch(.62 .12 290)}.udl-exp .udl-col-label{color:oklch(.72 .1 290)}
.udl-text{margin:0;font-size:12.5px;color:#b8b4ab;white-space:pre-wrap}
/* Topics */
.topic-item,.subtopic-item{display:flex;align-items:baseline;gap:8px;padding:3px 0;font-size:13px}
.subtopic-item{padding-left:20px;font-size:12.5px;color:#b8b4ab}
.topic-check{font-family:monospace;font-size:11px;color:#4a4742;flex-shrink:0;width:14px}
.topic-item.done,.subtopic-item.done{color:#7a786f;text-decoration:line-through;text-decoration-color:#3e3b36}
/* Assignments */
.asg-block{background:#1e1c1a;border:1px solid #2c2a27;border-radius:10px;overflow:hidden;margin:8px 0}
.asg-head{display:flex;align-items:center;gap:10px;padding:10px 14px}
.asg-badge{font-family:monospace;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;padding:2px 7px;border-radius:4px;flex-shrink:0}
.badge-in-class{background:oklch(.28 .06 80);color:oklch(.78 .1 80)}
.badge-lab{background:oklch(.25 .06 200);color:oklch(.75 .1 200)}
.badge-project{background:oklch(.26 .07 290);color:oklch(.78 .1 290)}
.asg-title{font-weight:600;font-size:13.5px;color:#e8e4dc}
.file-details{border-top:1px solid #2c2a27}
.file-name{padding:7px 14px;cursor:pointer;font-family:monospace;font-size:11px;color:#7a786f;list-style:none;user-select:none}
.file-name::-webkit-details-marker{display:none}
.file-content{margin:0;padding:12px 14px;background:#0d0c0b;color:#e8e4dc;font-family:monospace;font-size:12px;line-height:1.6;overflow-x:auto;white-space:pre}
/* Slides */
.slides-section{padding-top:8px}
.slides-btn{display:inline-flex;align-items:center;gap:7px;padding:7px 16px;border:1px solid #3e3b36;background:transparent;border-radius:6px;color:#b8b4ab;font-size:12.5px;font-weight:500;cursor:pointer;font-family:inherit;transition:all .15s}
.slides-btn:hover{border-color:oklch(.58 .1 195);color:oklch(.78 .1 195);background:oklch(.22 .04 195)}
/* Resources */
.res-section{margin-top:40px;padding-top:28px;border-top:1px solid #2c2a27}
.res-heading{margin:0 0 16px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.1em;color:#7a786f}
.res-grid{display:flex;flex-wrap:wrap;gap:10px}
.res-card{display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 16px;background:#1e1c1a;border:1px solid #2c2a27;border-radius:10px;min-width:120px;max-width:160px;text-align:center;text-decoration:none;transition:border-color .15s}
.res-card:hover{border-color:oklch(.58 .1 195)}
.res-card-pdf{color:#b8b4ab}
.res-card-img{color:#b8b4ab}
.res-card-icon{color:#b8b4ab;opacity:.7}
.res-card-name{font-size:11px;color:#b8b4ab;word-break:break-all;line-height:1.3}
.res-card-action{font-size:10px;color:oklch(.78 .1 195);font-weight:600;text-transform:uppercase;letter-spacing:.06em}
.res-thumb{max-width:100%;max-height:80px;object-fit:contain;border-radius:4px}
/* Quizzes */
.quiz-block{background:#1e1c1a;border:1px solid #2c2a27;border-radius:10px;overflow:hidden;margin:8px 0}
.quiz-head-row{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#272421}
.quiz-badge{font-family:monospace;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;padding:2px 7px;border-radius:4px;background:oklch(.25 .06 170);color:oklch(.75 .1 170);flex-shrink:0}
.quiz-title{font-size:13.5px;font-weight:600;color:#e8e4dc}
.quiz-attach{padding:6px 14px;border-top:1px solid #2c2a27;font-size:12px}
.quiz-attach a{color:oklch(.78 .1 195)}
.quiz-questions{padding:10px 12px;border-top:1px solid #2c2a27;display:flex;flex-direction:column;gap:8px}
.quiz-q{border:1px solid #2c2a27;border-radius:7px;overflow:hidden}
.qq-head{display:flex;align-items:baseline;gap:8px;padding:8px 12px;background:#141312}
.qq-num{font-family:monospace;font-size:10px;color:#4a4742;flex-shrink:0;min-width:14px}
.qq-type{font-family:monospace;font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.07em;padding:2px 7px;border-radius:3px;flex-shrink:0}
.qq-type.mc{background:oklch(.24 .06 145);color:oklch(.75 .1 145)}
.qq-type.fib{background:oklch(.24 .06 220);color:oklch(.75 .1 220)}
.qq-type.fte{background:oklch(.26 .07 20);color:oklch(.78 .12 20)}
.qq-type.fr{background:oklch(.24 .06 270);color:oklch(.75 .1 270)}
.qq-text{font-size:13px;color:#e8e4dc;flex:1}
.qq-choices{padding:6px 12px 10px;display:flex;flex-direction:column;gap:4px;border-top:1px solid #2c2a27}
.mc-choice{font-size:13px;color:#b8b4ab;padding:2px 0}
.mc-choice.correct{color:oklch(.75 .1 145);font-weight:600}
.qq-template{padding:8px 12px;font-size:13px;color:#b8b4ab;border-top:1px solid #2c2a27}
.qq-answers{padding:4px 12px 8px;font-size:12px;color:#7a786f;font-style:italic}
.fib-ans{margin-right:8px}
.qq-code{margin:0;padding:10px 12px;background:#0d0c0b;color:#e8e4dc;font-family:monospace;font-size:12px;line-height:1.6;overflow-x:auto;white-space:pre;border-top:1px solid #2c2a27}
.qq-explain{padding:8px 12px;font-size:12.5px;color:#b8b4ab;border-top:1px solid #2c2a27;font-style:italic}
.qq-solution{border-top:1px solid #2c2a27}
.qq-solution-label{padding:5px 12px 2px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:oklch(.78 .1 55)}
/* Multilingual */
.ml-block{background:#1e1c1a;border:1px solid #2c2a27;border-radius:10px;overflow:hidden;margin-bottom:12px}
.ml-summary{padding:10px 14px;cursor:pointer;font-size:12.5px;font-weight:600;color:#b8b4ab;list-style:none;display:flex;align-items:center;gap:8px;user-select:none}
.ml-summary::-webkit-details-marker{display:none}
.ml-summary::after{content:'▸';font-size:10px;color:#4a4742;margin-left:auto;transition:transform .15s}
details.ml-block[open] .ml-summary::after{transform:rotate(90deg)}
.ml-badge-export{font-size:9.5px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;background:oklch(.22 .05 230);color:oklch(.78 .1 230);border:1px solid oklch(.32 .07 230);padding:2px 7px;border-radius:4px}
.ml-body{padding:12px 14px 16px;border-top:1px solid #2c2a27;display:flex;flex-direction:column;gap:14px;background:#272421}
.ml-sub-label{font-size:10px;text-transform:uppercase;letter-spacing:.1em;font-weight:700;color:oklch(.65 .08 230);margin-bottom:5px}
.ml-text{margin:0;font-size:12.5px;color:#b8b4ab;white-space:pre-wrap}
.vocab-table{width:100%;border-collapse:collapse;font-size:12.5px}
.vocab-table th{font-size:9.5px;text-transform:uppercase;letter-spacing:.07em;color:#4a4742;text-align:left;padding:4px 8px;border-bottom:1px solid #2c2a27}
.vocab-table td{padding:5px 8px;border-bottom:1px solid #1e1c1a;vertical-align:top}
.vocab-table td:first-child{font-weight:600;color:#e8e4dc;white-space:nowrap;width:160px}
.vocab-table td:last-child{color:#b8b4ab}
.ml-panel-label{color:oklch(.65 .08 230)}
/* Scrollbars */
.sidebar::-webkit-scrollbar,.main::-webkit-scrollbar{width:8px}
.sidebar::-webkit-scrollbar-track,.main::-webkit-scrollbar-track{background:transparent}
.sidebar::-webkit-scrollbar-thumb,.main::-webkit-scrollbar-thumb{background:#3e3b36;border-radius:999px;border:2px solid #141312;background-clip:content-box}
</style>
</head>
<body>
<div class="shell">

  <div class="topbar">
    <span class="brand"><span class="brand-dot"></span>${esc(course.name || 'Course')}</span>
    ${course.code ? `<span class="course-meta"><b>${esc(course.code)}</b></span>` : ''}
    <span class="course-meta" style="margin-left:auto">${course.weeks.length} weeks · exported ${new Date().toLocaleDateString()}</span>
  </div>

  <nav class="sidebar">
    ${course.weeks.map((w, i) => `
    <button class="week-nav-item${i === 0 ? ' active' : ''}" onclick="showWeek(${i})" data-week="${i}">
      <span class="week-num">W${i + 1}</span>
      <span class="week-nav-title">${esc(w.title || 'Untitled week')}</span>
    </button>`).join('')}
  </nav>

  <main class="main">
    <div class="main-inner">
      ${weeksHtml}
      ${resourcesHtml}
    </div>
  </main>

</div>

<script>
const slidesData = ${slidesJson};

function showWeek(n) {
  document.querySelectorAll('.week-section').forEach(el => {
    el.classList.toggle('visible', el.dataset.week == n);
  });
  document.querySelectorAll('.week-nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.week == n);
  });
  // Show first day of the newly visible week
  showDay(n, 0);
}

function showDay(weekN, dayN) {
  document.querySelectorAll(\`.day-panel[data-week="\${weekN}"]\`).forEach(el => {
    el.classList.toggle('visible', el.dataset.day == dayN);
  });
  document.querySelectorAll(\`.day-tab[data-week="\${weekN}"]\`).forEach(el => {
    el.classList.toggle('active', el.dataset.day == dayN);
  });
}

function openSlides(weekN, dayN) {
  const key = weekN + '-' + dayN;
  const html = slidesData[key];
  if (!html) { alert('No slides saved for this day yet.'); return; }
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
}

// Init: show week 0, day 0
showWeek(0);
</script>
</body>
</html>`;
}

export const GET: RequestHandler = ({ params }) => {
	const { courseId } = params;
	const course = getCourse(courseId);
	if (!course) throw error(404, 'Course not found');

	// Collect all saved slides
	const slidesMap: Record<string, string> = {};
	for (let wi = 0; wi < course.weeks.length; wi++) {
		const week = course.weeks[wi];
		for (let di = 0; di < week.days.length; di++) {
			const path = join(COURSES_DIR, courseId, 'slides', `week-${wi}-day-${di}.html`);
			if (existsSync(path)) {
				slidesMap[`${wi}-${di}`] = inlineImages(readFileSync(path, 'utf-8'), courseId);
			}
		}
	}

	const filename = `${course.code || course.name || 'course'}-export.html`
		.toLowerCase()
		.replace(/[^a-z0-9._-]/g, '-');

	const resources = loadResources(courseId);

	return new Response(courseHtml(courseId, course, slidesMap, resources), {
		headers: {
			'Content-Type': 'text/html; charset=utf-8',
			'Content-Disposition': `attachment; filename="${filename}"`
		}
	});
};
