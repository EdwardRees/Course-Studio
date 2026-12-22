// reveal.js core, theme, and plugin assets are vendored under static/reveal/
// (see static/reveal/dist, static/reveal/plugin) so decks work offline.
export function defaultSlidesTemplate(theme: string): string {
	return `<!doctype html>
<html lang="en">
    <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
        <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"><\/script>
        <title>Slides</title>
        <link rel="stylesheet" href="/reveal/dist/reset.css">
        <link rel="stylesheet" href="/reveal/dist/reveal.css">
        <link rel="stylesheet" href="/reveal/dist/theme/${theme}.css">
        <link rel="stylesheet" href="/reveal/plugin/highlight/monokai.css">
        <style>
            .text-accent-yellow { color: #f7b512; }
        </style>
    </head>
    <body>
        <div class="reveal">
            <div class="slides">
                <section>
                    <p class="text-accent-yellow"></p>
                </section>
                <section>
                    <p class="text-accent-yellow">Agenda</p>
                    <ul>
                        <li></li>
                    </ul>
                </section>
            </div>
        </div>
        <script src="/reveal/dist/reveal.js"><\/script>
        <script src="/reveal/plugin/notes/notes.js"><\/script>
        <script src="/reveal/plugin/markdown/markdown.js"><\/script>
        <script src="/reveal/plugin/highlight/highlight.js"><\/script>
        <script>
            Reveal.initialize({
                hash: true,
                plugins: [ RevealMarkdown, RevealHighlight, RevealNotes ]
            }).then(function () {
                // Diagrams: <pre class="mermaid">graph TD; A-->B;</pre>
                // Rendered off-DOM via mermaid.render() rather than mermaid.run() —
                // run() measures label text in place, and reveal's slide-scaling
                // transform throws off that measurement, truncating node text.
                import('/mermaid/mermaid.esm.min.mjs').then(async function (mod) {
                    const mermaid = mod.default;
                    mermaid.initialize({ startOnLoad: false, theme: 'dark' });
                    const nodes = document.querySelectorAll('.mermaid');
                    let i = 0;
                    for (const node of nodes) {
                        try {
                            const { svg } = await mermaid.render('mermaid-diagram-' + i++, node.textContent);
                            node.innerHTML = svg;
                        } catch (err) {
                            console.error('mermaid render failed', err);
                        }
                    }
                });
            });
        <\/script>
    </body>
</html>`;
}
