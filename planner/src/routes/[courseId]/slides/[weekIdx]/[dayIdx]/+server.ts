import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { COURSES_DIR } from '$lib/db.server.js';
import { defaultSlidesTemplate } from '$lib/server/slidesTemplate.js';
import type { RequestHandler } from './$types';

const DEFAULT_TEMPLATE = defaultSlidesTemplate('moon');

// reveal.js marks every slide `hidden`/`aria-hidden` and, even in print mode
// (which flags all slides `.present`), only ever clears those attributes on
// the single slide that was current when the page loaded. The native
// `[hidden]{display:none!important}` reset then beats reveal's own print CSS,
// so every other slide renders blank when exporting to PDF via `?print-pdf`.
// Strip the attributes ourselves as soon as reveal sets them.
const PRINT_PDF_FIX_SCRIPT = `<script>
(function () {
    if (!/[?&]print-pdf(?:[=&]|$)/.test(location.search)) return;
    new MutationObserver(function (mutations) {
        mutations.forEach(function (m) {
            var el = m.target;
            if (el.hasAttribute('hidden') && el.matches('.reveal .slides section')) {
                el.removeAttribute('hidden');
                el.removeAttribute('aria-hidden');
            }
        });
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['hidden'], subtree: true });
})();
</script>
`;

export const GET: RequestHandler = ({ params }) => {
	const { courseId, weekIdx, dayIdx } = params;
	const path = join(COURSES_DIR, courseId, 'slides', `week-${weekIdx}-day-${dayIdx}.html`);
	const html = existsSync(path) ? readFileSync(path, 'utf-8') : DEFAULT_TEMPLATE;
	const patched = html.replace(/<body(\s[^>]*)?>/i, (m) => m + PRINT_PDF_FIX_SCRIPT);
	return new Response(patched, {
		headers: { 'Content-Type': 'text/html; charset=utf-8' }
	});
};
