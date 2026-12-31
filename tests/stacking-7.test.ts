// #7: what paints over what on the canvas. The block handles scroll with the text, so they
// must pass under the sticky toolbar, and every menu must open over both. Read from the CSS.
import { describe, expect, it } from 'vitest';

const raw = import.meta.glob('../src/lib/components/*.svelte', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** The z-index a component gives `selector`, in the `nth` rule that sets one. */
function z(file: string, selector: string, nth = 0): number {
	const src = Object.entries(raw).find(([k]) => k.endsWith(`/${file}`))![1];
	const css = src.slice(src.search(/^<style>/m) + 7).replace(/\/\*[\s\S]*?\*\//g, '');
	const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
		.filter((m) => m[1].split(',').some((s) => s.trim() === selector))
		.map((m) => m[2].match(/z-index:\s*(-?\d+)/)?.[1])
		.filter((v) => v !== undefined);
	if (found[nth] === undefined) throw new Error(`no z-index ${nth} for ${selector} in ${file}`);
	return Number(found[nth]);
}

const BE = 'BlockEditor.svelte';
const toolbar = z('FormatToolbar.svelte', '.be-fmt');
const handle = z(BE, '.be-handle');

describe('stacking order', () => {
	it('block handles are over the text and under the sticky toolbar', () => {
		expect(handle).toBeGreaterThan(0);
		expect(handle).toBeLessThan(toolbar);
	});

	it('menus and the selection bubble are over the handles and the toolbar', () => {
		expect(z(BE, '.be-pop')).toBeGreaterThan(toolbar);
		expect(z('SelectionBubble.svelte', '.be-selbar')).toBeGreaterThan(toolbar);
	});

	it('the Design panel is over the toolbar when stacked, and under its menus when beside the canvas', () => {
		const panel = '.be-body.editing .be-panel';
		expect(z(BE, panel, 0)).toBeGreaterThan(toolbar); // above the canvas, expands over it
		expect(z(BE, panel, 1)).toBeLessThan(toolbar); // its own column (wide)
		expect(z(BE, panel, 2)).toBeGreaterThan(toolbar); // the phone sheet
	});

	it('the handles have no fill that could hide the text next to them', () => {
		const src = Object.entries(raw).find(([k]) => k.endsWith(`/${BE}`))![1];
		const rule = src.match(/\n\t\.be-handle \{([^}]*)\}/);
		expect(rule).not.toBeNull();
		expect(rule![1]).not.toMatch(/background/);
	});
});
