// #7: the editor's controls are readable in light and dark. The colours are resolved from the
// source: token values from styles.css, and what each part uses from its component's <style>
// (opacity included), so a token or a rule that drops below its limit fails here.
import { describe, expect, it } from 'vitest';

const raw = import.meta.glob(['../src/lib/styles.css', '../src/lib/components/*.svelte'], {
	query: '?raw',
	import: 'default',
	eager: true
}) as Record<string, string>;

type Decls = Record<string, string>;
type Rule = { selectors: string[]; decls: Decls };

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The CSS of a source file: innermost rules in order; those inside an at-rule are left out. */
function rulesOf(name: string): Rule[] {
	const key = Object.keys(raw).find((k) => k.endsWith(`/${name}`));
	if (!key) throw new Error(`missing ${name}`);
	const at = raw[key].search(/^<style>/m);
	const css = (name.endsWith('.svelte') ? raw[key].slice(at + 7, raw[key].lastIndexOf('</style>')) : raw[key]).replace(/\/\*[\s\S]*?\*\//g, '');
	const out: Rule[] = [];
	let i = 0;
	while (i < css.length) {
		const open = css.indexOf('{', i);
		if (open < 0) break;
		let depth = 1;
		let end = open + 1;
		for (; depth && end < css.length; end++) depth += css[end] === '{' ? 1 : css[end] === '}' ? -1 : 0;
		const prelude = squash(css.slice(i, open));
		if (!prelude.startsWith('@')) {
			const decls: Decls = {};
			for (const d of css.slice(open + 1, end - 1).split(';')) {
				const c = d.indexOf(':');
				if (c > 0) decls[d.slice(0, c).trim()] = squash(d.slice(c + 1));
			}
			// Commas inside :where() / :is() don't separate selectors.
			out.push({ selectors: prelude.split(/,(?![^(]*\))/).map(squash), decls });
		}
		i = end;
	}
	return out;
}

const styles = rulesOf('styles.css');
const block = (sel: string): Decls => {
	const r = styles.find((x) => x.selectors.includes(sel));
	if (!r) throw new Error(`no rule ${sel} in styles.css`);
	return r.decls;
};
const LIGHT = block(':where(:root)');
const DARK = { ...LIGHT, ...block(":where(:root[data-theme='dark'])") };
const THEMES = { light: LIGHT, dark: DARK };

type Rgb = [number, number, number];
function rgb(value: string, t: Decls): Rgb {
	const v = value.match(/^var\((--[\w-]+)\)$/);
	if (v) {
		if (!t[v[1]]) throw new Error(`unknown token ${v[1]}`);
		return rgb(t[v[1]], t);
	}
	const h = value.match(/^#([0-9a-f]{6})$/i);
	if (!h) throw new Error(`can't read colour ${value}`);
	return [0, 2, 4].map((i) => parseInt(h[1].slice(i, i + 2), 16)) as Rgb;
}
const mix = (f: Rgb, b: Rgb, a: number) => f.map((x, i) => x * a + b[i] * (1 - a)) as Rgb;
const lum = (c: Rgb) => {
	const [r, g, b] = c.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: Rgb, b: Rgb) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

/** What an element gets from these selectors, weakest first; every selector must exist. */
function use(file: string, ...selectors: string[]): Decls {
	const rules = rulesOf(file);
	const out: Decls = {};
	for (const sel of selectors) {
		const hits = rules.filter((r) => r.selectors.includes(sel));
		if (!hits.length) throw new Error(`no rule ${sel} in ${file}`);
		for (const r of hits) Object.assign(out, r.decls);
	}
	return out;
}
/** The colour of the first box-shadow (the edge), or of the outline. */
const edge = (d: Decls) => {
	const s = d['box-shadow'].match(/(?:inset )?0 0 0 (?:\d+px|var\(--border-s\)) (var\(--[\w-]+\)|#[0-9a-f]{6})/i);
	if (!s) throw new Error(`no edge in ${d['box-shadow']}`);
	return s[1];
};
const ring = (d: Decls) => (d['outline-color'] ?? d.outline.replace(/^2px solid /, '')) as string;

type Case = { name: string; min: number; fg: string; bg: string; opacity?: string };
const text = (name: string, d: Decls, bg: string, min = 4.5): Case => ({
	name,
	min,
	fg: d.color,
	bg: d.background && d.background !== 'transparent' ? d.background : bg,
	opacity: d.opacity
});
const line = (name: string, fg: string, bg: string): Case => ({ name, min: 3, fg, bg });

const FT = 'FormatToolbar.svelte';
const SB = 'SelectionBubble.svelte';
const BE = 'BlockEditor.svelte';
const DP = 'DesignPanel.svelte';
const CF = 'ColorField.svelte';
const WM = 'WritingMenu.svelte';

const bar = use(FT, '.be-fmt').background;
const bubble = use(SB, '.be-selbar').background;
const pop = use(BE, '.be-pop').background;
const panel = use(BE, '.be-panel').background;
const canvas = use(BE, '.be-canvas').background;
const halo = use(BE, '.hbtn :global(svg)').filter.match(/#[0-9a-f]{6}/i)?.[0] ?? '';
const FIELD = '.ds-block-editor :where(input, textarea, select)';
const field = use('styles.css', FIELD);

const CASES: Case[] = [
	// Formatting toolbar and selection bubble
	text('toolbar icon', use(FT, '.fb'), bar),
	text('toolbar icon, unavailable', use(FT, '.fb', '.fb:disabled'), bar),
	text('toolbar select, unavailable', use(FT, '.fmt-select', '.fmt-select:disabled'), bar),
	text('toolbar size icon', use(FT, '.size'), bar),
	text('toolbar icon, on', use(FT, '.fb', '.fb.on'), bar),
	line('toolbar "on" outline', edge(use(FT, '.fb', '.fb.on')), bar),
	text('bubble icon, unavailable', use(SB, '.sb', '.sb:disabled'), bubble),
	text('bubble icon, on', use(SB, '.sb', '.sb.on'), bubble),
	line('bubble "on" outline', edge(use(SB, '.sb', '.sb.on')), bubble),
	line('focus ring on the toolbar', ring(use('styles.css', '.ds-block-editor :where(:focus-visible)')), bar),
	line('focus ring on the bubble', ring(use('styles.css', '.ds-block-editor :where(:focus-visible)')), bubble),
	// Colour menu
	line('colour chip edge', edge(use(FT, '.chip')), bar),
	line('empty colour chip', edge(use(FT, '.chip', '.chip.empty')), bar),
	line('swatch edge', edge(use(FT, '.sw')), use(FT, '.fmt-pop').background),
	line('chosen swatch ring', ring(use(FT, '.sw.on')), use(FT, '.fmt-pop').background),
	line('chosen swatch, focused', ring(use(FT, '.sw.on:focus-visible')), use(FT, '.fmt-pop').background),
	text('"Default colour"', use(FT, '.sw', '.sw.auto'), use(FT, '.fmt-pop').background),
	text('merge tag', use(FT, '.mt', '.mt:hover'), use(FT, '.fmt-pop').background),
	// Slash menu, link popover, block menu
	text('slash menu hint, active row', { ...use(BE, '.be-menu button.active'), ...use(BE, '.mi-hint') }, pop),
	line('slash menu active row', edge(use(BE, '.be-menu button.active')), pop),
	text('slash menu group', use(BE, '.mi-group'), pop),
	text('link URL', use(BE, '.lp-url'), pop),
	text('link button, unavailable', use(BE, '.tb', ".be-linkpop .tb[aria-disabled='true']"), pop),
	text('link error', use(BE, '.bad'), pop),
	text('block menu action, unavailable', use(BE, '.acts button', '.acts button:disabled'), pop),
	text('block menu delete', use(BE, '.acts button', '.acts .danger'), pop),
	// Block handles (each icon has a white edge), placeholder and labels on the canvas
	// (white in both themes)
	text('block handle', use(BE, '.hbtn'), halo, 3),
	text('block handle, unavailable', use(BE, '.hbtn', '.hbtn:disabled'), halo, 3),
	text('empty line placeholder', use(BE, '.be-doc :global(.pm-empty::before)'), canvas),
	text('empty callout placeholder', use(BE, '.be-doc :global(.pm-empty::before)'), use(BE, '.be-doc :global(.pm-doc .pm-callout)').background),
	text('word count', use(BE, '.be-words'), canvas),
	text('loading, canvas', use(BE, '.be-loading'), canvas),
	text('loading, preview', use(BE, '.be-loading', '.be-preview .be-loading'), use(BE, '.be-preview').background),
	// Editor bar and Design panel
	text('view switch', { ...use(BE, '.seg button'), background: use(BE, '.seg').background }, panel),
	line('view switch, chosen', edge(use(BE, '.seg button', '.seg button.on')), use(BE, '.seg').background),
	text('Write button', use(BE, '.write-btn'), panel),
	line('Write button, on', edge(use(BE, '.write-btn', '.write-btn.on')), use(BE, '.write-btn').background),
	line('writing face, chosen', edge(use(WM, '.wm-seg button', '.wm-seg button.on')), use(WM, '.wm-seg button').background),
	text('panel label', use(DP, '.sub'), panel),
	text('panel option', { ...use(DP, '.seg button'), background: use(DP, '.seg').background }, panel),
	line('panel option, chosen', edge(use(DP, '.seg button', '.seg button.on')), use(DP, '.seg').background),
	line('chosen font', edge(use(DP, '.fonts button', '.fonts button.on')), panel),
	line('crop position', edge(use(DP, '.focal button')), use(DP, '.focal').background),
	line('crop position, chosen', use(DP, '.focal button.on').background, use(DP, '.focal').background),
	line('panel colour chip', edge(use(CF, '.chip')), use(CF, '.trigger').background),
	line('panel swatch edge', edge(use(CF, '.sw')), use(CF, '.pop').background),
	line('panel swatch, chosen', ring(use(CF, '.sw.on')), use(CF, '.pop').background),
	line('panel colour picker', edge(use(CF, '.native')), use(CF, '.pop').background),
	// Base styles
	text('field placeholder', use('styles.css', '.ds-block-editor :where(input, textarea)::placeholder'), field.background),
	text('unavailable button', use('styles.css', '.ds-block-editor :where(button:disabled, button:disabled:hover, button:disabled:active)'), panel),
	text('unavailable field', use('styles.css', '.ds-block-editor :where(input:disabled, textarea:disabled, select:disabled)'), panel)
];

describe.each(Object.entries(THEMES))('contrast, %s', (_theme, tokens) => {
	it.each(CASES)('$name is at least $min:1', ({ fg, bg, min, opacity }) => {
		const back = rgb(bg, tokens);
		const front = mix(rgb(fg, tokens), back, Number(opacity ?? 1));
		expect(ratio(front, back)).toBeGreaterThanOrEqual(min);
	});

	it('unavailable is clearly quieter than available on the toolbar', () => {
		const back = rgb(bar, tokens);
		const on = ratio(rgb(use(FT, '.fb').color, tokens), back);
		const off = ratio(rgb(use(FT, '.fb', '.fb:disabled').color, tokens), back);
		expect(on / off).toBeGreaterThan(2);
	});
});

describe('contrast rules', () => {
	it('the two dark token blocks are the same', () => {
		const css = Object.entries(raw).find(([k]) => k.endsWith('styles.css'))![1];
		const body = (from: string) => {
			const start = css.indexOf('{', css.indexOf(from)) + 1;
			return squash(css.slice(start, css.indexOf('}', start)));
		};
		expect(body(":where(:root:not([data-theme='light']))")).toBe(body(":where(:root[data-theme='dark'])"));
	});

	// A host page may style bare `button:disabled:hover` and `select:disabled`. The component
	// rules outrank those, so they must set everything such a rule would otherwise change.
	it('unavailable controls set their own colour and background', () => {
		const rules: [string, string][] = [
			[FT, '.fb:disabled'],
			[FT, '.fmt-select:disabled'],
			[SB, '.sb:disabled'],
			[BE, '.hbtn:disabled'],
			[BE, '.acts button:disabled']
		];
		for (const [file, sel] of rules) {
			const d = use(file, sel);
			expect(d.color, `${sel} color`).toBeTruthy();
			expect(d.background, `${sel} background`).toBeTruthy();
		}
		// Browsers draw a disabled select at 70% opacity unless told otherwise.
		expect(use(FT, '.fmt-select:disabled').opacity).toBe('1');
	});

	it('a placeholder in a coloured section follows the section text colour', () => {
		const c = use(BE, '.be-doc :global(.pm-section .pm-empty::before)').color;
		const pct = Number(c.match(/^color-mix\(in srgb, currentColor (\d+)%, transparent\)$/)?.[1]);
		const teal = rgb('#066971', LIGHT);
		expect(ratio(mix([255, 255, 255], teal, pct / 100), teal)).toBeGreaterThanOrEqual(4.5);
	});
});
