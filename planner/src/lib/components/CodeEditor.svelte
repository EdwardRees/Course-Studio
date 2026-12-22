<script lang="ts">
	import { onMount } from 'svelte';
	import {
		EditorView,
		lineNumbers,
		highlightActiveLine,
		highlightActiveLineGutter,
		highlightSpecialChars,
		keymap,
		placeholder as cmPlaceholder,
		drawSelection
	} from '@codemirror/view';
	import { EditorState, Compartment } from '@codemirror/state';
	import { defaultKeymap, historyKeymap, history, indentWithTab } from '@codemirror/commands';
	import {
		HighlightStyle,
		syntaxHighlighting,
		bracketMatching,
		indentOnInput,
		StreamLanguage
	} from '@codemirror/language';
	import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
	import { tags } from '@lezer/highlight';
	import { python } from '@codemirror/lang-python';
	import { java } from '@codemirror/lang-java';
	import { javascript } from '@codemirror/lang-javascript';
	import { cpp } from '@codemirror/lang-cpp';
	import { sql } from '@codemirror/lang-sql';
	import { html } from '@codemirror/lang-html';
	import { markdown } from '@codemirror/lang-markdown';
	import { go } from '@codemirror/legacy-modes/mode/go';
	import { ruby } from '@codemirror/legacy-modes/mode/ruby';
	import { rust } from '@codemirror/legacy-modes/mode/rust';
	import { shell } from '@codemirror/legacy-modes/mode/shell';
	import { haskell } from '@codemirror/legacy-modes/mode/haskell';
	import { scheme } from '@codemirror/legacy-modes/mode/scheme';
	import { swift } from '@codemirror/legacy-modes/mode/swift';
	import { kotlin, csharp } from '@codemirror/legacy-modes/mode/clike';

	interface Props {
		content: string;
		language: string;
		placeholder?: string;
		onUpdate: (value: string) => void;
	}

	let { content, language, placeholder = '', onUpdate }: Props = $props();

	let container: HTMLDivElement;
	let view: EditorView | null = null;
	let langComp = new Compartment();
	let wrapComp = new Compartment();
	let isExternal = false;

	// ── Theme ────────────────────────────────────────────────────────────────

	const editorTheme = EditorView.theme(
		{
			'&': {
				backgroundColor: '#0d0c0b',
				color: '#e8e4dc'
			},
			'.cm-content': {
				padding: '10px 0',
				caretColor: '#7fceca'
			},
			'.cm-line': {
				padding: '0 14px 0 6px'
			},
			'.cm-gutters': {
				backgroundColor: '#0d0c0b',
				color: '#403d39',
				border: 'none',
				borderRight: '1px solid #1a1816',
				minWidth: '40px'
			},
			'.cm-lineNumbers .cm-gutterElement': {
				paddingLeft: '6px',
				paddingRight: '10px'
			},
			'.cm-activeLineGutter': {
				backgroundColor: '#141312',
				color: '#7a7772'
			},
			'.cm-activeLine': {
				backgroundColor: '#141312'
			},
			'.cm-selectionBackground': {
				backgroundColor: '#292622'
			},
			'&.cm-focused .cm-selectionBackground': {
				backgroundColor: '#302d28'
			},
			'.cm-cursor, .cm-dropCursor': {
				borderLeftColor: '#7fceca'
			},
			'.cm-matchingBracket': {
				backgroundColor: '#1e3a2a',
				color: '#9bbf7a !important'
			},
			'.cm-scroller': {
				fontFamily: "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, monospace",
				fontSize: '12.5px',
				lineHeight: '1.6',
				minHeight: '180px'
			},
			'.cm-placeholder': {
				color: '#3a3835',
				fontStyle: 'italic'
			},
			'.cm-foldPlaceholder': {
				backgroundColor: '#292622',
				color: '#7a7772',
				border: 'none',
				padding: '0 6px',
				borderRadius: '3px'
			}
		},
		{ dark: true }
	);

	// ── Syntax highlighting ──────────────────────────────────────────────────

	const highlight = HighlightStyle.define([
		{ tag: tags.keyword, color: '#e8956d' },
		{ tag: tags.operatorKeyword, color: '#e8956d' },
		{ tag: tags.controlKeyword, color: '#e8956d' },
		{ tag: tags.definitionKeyword, color: '#e8956d' },
		{ tag: tags.moduleKeyword, color: '#e8956d' },
		{ tag: tags.modifier, color: '#e8956d' },
		{ tag: tags.string, color: '#9bbf7a' },
		{ tag: tags.special(tags.string), color: '#c3d98c' },
		{ tag: tags.regexp, color: '#9bbf7a' },
		{ tag: tags.comment, color: '#4e4b47', fontStyle: 'italic' },
		{ tag: tags.lineComment, color: '#4e4b47', fontStyle: 'italic' },
		{ tag: tags.blockComment, color: '#4e4b47', fontStyle: 'italic' },
		{ tag: tags.number, color: '#b5a0d8' },
		{ tag: tags.integer, color: '#b5a0d8' },
		{ tag: tags.float, color: '#b5a0d8' },
		{ tag: tags.bool, color: '#b5a0d8' },
		{ tag: tags.null, color: '#b5a0d8' },
		{ tag: tags.typeName, color: '#88b8d8' },
		{ tag: tags.className, color: '#88b8d8' },
		{ tag: tags.namespace, color: '#88b8d8' },
		{ tag: tags.definition(tags.typeName), color: '#88b8d8', fontWeight: 'bold' },
		{ tag: tags.definition(tags.className), color: '#88b8d8', fontWeight: 'bold' },
		{ tag: tags.function(tags.variableName), color: '#7fceca' },
		{ tag: tags.function(tags.propertyName), color: '#7fceca' },
		{ tag: tags.definition(tags.function(tags.variableName)), color: '#7fceca' },
		{ tag: tags.definition(tags.variableName), color: '#e8e4dc' },
		{ tag: tags.variableName, color: '#e8e4dc' },
		{ tag: tags.propertyName, color: '#d4cfc5' },
		{ tag: tags.attributeName, color: '#b5a0d8' },
		{ tag: tags.attributeValue, color: '#9bbf7a' },
		{ tag: tags.operator, color: '#c0bbb5' },
		{ tag: tags.punctuation, color: '#7a7772' },
		{ tag: tags.bracket, color: '#9a9590' },
		{ tag: tags.paren, color: '#9a9590' },
		{ tag: tags.brace, color: '#9a9590' },
		{ tag: tags.separator, color: '#7a7772' },
		{ tag: tags.tagName, color: '#e8956d' },
		{ tag: tags.angleBracket, color: '#7a7772' },
		{ tag: tags.self, color: '#e8956d' },
		{ tag: tags.atom, color: '#b5a0d8' },
		{ tag: tags.constant(tags.variableName), color: '#b5a0d8' },
		{ tag: tags.labelName, color: '#88b8d8' },
		{ tag: tags.meta, color: '#4e4b47' },
		{ tag: tags.processingInstruction, color: '#4e4b47' },
		{ tag: tags.documentMeta, color: '#4e4b47' },
		{ tag: tags.heading, color: '#e8e4dc', fontWeight: 'bold' },
		{ tag: tags.heading1, color: '#e8956d', fontWeight: 'bold' },
		{ tag: tags.heading2, color: '#e8b08a', fontWeight: 'bold' },
		{ tag: tags.heading3, color: '#d4cfc5', fontWeight: 'bold' },
		{ tag: tags.emphasis, fontStyle: 'italic' },
		{ tag: tags.strong, fontWeight: 'bold' },
		{ tag: tags.strikethrough, textDecoration: 'line-through' },
		{ tag: tags.link, color: '#7fceca', textDecoration: 'underline' },
		{ tag: tags.url, color: '#7fceca' },
		{ tag: tags.monospace, color: '#d4cfc5' },
		{ tag: tags.quote, color: '#7a7772', fontStyle: 'italic' },
		{ tag: tags.invalid, color: '#ff6b6b' }
	]);

	// ── Language detection ───────────────────────────────────────────────────

	function getLang(lang: string) {
		switch (lang) {
			case 'python':
				return python();
			case 'java':
				return java();
			case 'javascript':
				return javascript();
			case 'typescript':
				return javascript({ typescript: true });
			case 'c':
			case 'cpp':
				return cpp();
			case 'sql':
				return sql();
			case 'html':
				return html();
			case 'markdown':
				return markdown();
			case 'go':
				return StreamLanguage.define(go);
			case 'ruby':
				return StreamLanguage.define(ruby);
			case 'rust':
				return StreamLanguage.define(rust);
			case 'shell':
				return StreamLanguage.define(shell);
			case 'haskell':
				return StreamLanguage.define(haskell);
			case 'racket':
				return StreamLanguage.define(scheme);
			case 'swift':
				return StreamLanguage.define(swift);
			case 'kotlin':
				return StreamLanguage.define(kotlin);
			case 'csharp':
				return StreamLanguage.define(csharp);
			default:
				return [];
		}
	}

	// ── Lifecycle ────────────────────────────────────────────────────────────

	onMount(() => {
		view = new EditorView({
			state: EditorState.create({
				doc: content,
				extensions: [
					lineNumbers(),
					highlightActiveLine(),
					highlightActiveLineGutter(),
					highlightSpecialChars(),
					drawSelection(),
					history(),
					bracketMatching(),
					closeBrackets(),
					indentOnInput(),
					keymap.of([indentWithTab, ...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap]),
					langComp.of(getLang(language)),
					wrapComp.of(language === 'markdown' ? EditorView.lineWrapping : []),
					editorTheme,
					syntaxHighlighting(highlight),
					cmPlaceholder(placeholder),
					EditorView.updateListener.of((update) => {
						if (update.docChanged && !isExternal) {
							onUpdate(update.state.doc.toString());
						}
					})
				]
			}),
			parent: container
		});

		return () => view?.destroy();
	});

	$effect(() => {
		const c = content;
		if (!view) return;
		if (c !== view.state.doc.toString()) {
			isExternal = true;
			view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: c } });
			isExternal = false;
		}
	});

	$effect(() => {
		const lang = language;
		if (!view) return;
		view.dispatch({
			effects: [
				langComp.reconfigure(getLang(lang)),
				wrapComp.reconfigure(lang === 'markdown' ? EditorView.lineWrapping : [])
			]
		});
	});
</script>

<div bind:this={container} class="cm-host"></div>

<style>
	.cm-host :global(.cm-editor) {
		outline: none;
	}

	.cm-host :global(.cm-editor.cm-focused) {
		outline: none;
	}
</style>
