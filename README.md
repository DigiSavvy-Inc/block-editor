# @digisavvy/block-editor

A Notion-style block editor for emails and web pages, built with Svelte 5 and ProseMirror.
Type `/` for blocks, `{{` for merge tags, select text to format it. A Design panel edits
colours, spacing, alignment and (for emails) the canvas around the content. The document
is a JSON array of blocks, and the package ships the renderers that turn it into
email-safe HTML, plain text or a web page.

Extracted from DigiSavvy's internal email app.

## Install

```sh
npm i @digisavvy/block-editor
```

Or from a git tag (builds on install):

```sh
npm i github:DigiSavvy-Inc/block-editor#v0.5.1
```

`svelte` 5 is a peer dependency. The ProseMirror packages and `marked` are installed with it.

## Usage in SvelteKit

The editor posts its blocks as JSON in a hidden input, so it drops into an ordinary form.
Enter in the editor's own fields (the Design panel, the link field) commits the field and
never submits that form.

```svelte
<script lang="ts">
	import BlockEditor, { type Block, type ImageUpload } from '@digisavvy/block-editor';
	import '@digisavvy/block-editor/styles.css';

	let { data } = $props();
	let blocks = $state<Block[]>(data.blocks);

	const upload: ImageUpload = async (file) => {
		const body = new FormData();
		body.append('file', file);
		const res = await fetch('/api/images', { method: 'POST', body });
		const j = await res.json().catch(() => ({}));
		if (!res.ok || !j.url) throw new Error(j.error ?? 'Upload failed.');
		return j.url;
	};
</script>

<form method="POST">
	<BlockEditor bind:blocks name="body_blocks" mergeTags={[{ tag: '{{first_name}}', desc: 'First name' }]} {upload} />
	<button>Save</button>
</form>
```

```ts
// +page.server.ts
import { parseBlocks, sanitizeBlocks } from '@digisavvy/block-editor/blocks';

export const actions = {
	default: async ({ request }) => {
		const form = await request.formData();
		const blocks = sanitizeBlocks(parseBlocks(String(form.get('body_blocks') ?? '')));
		// store JSON.stringify(blocks)
	}
};
```

Always sanitise on the server: the posted JSON is user input.

## Props

| Prop | Type | Default | |
| --- | --- | --- | --- |
| `blocks` | `Block[]` (bindable) | `[]` | The document. Read once on mount, then written on every change. |
| `name` | `string` | `'body_blocks'` | Name of the hidden input holding `JSON.stringify(blocks)`. |
| `mergeTags` | `{ tag: string; desc: string }[]` | `[]` | Offered in the `{{` and `/` menus. `tag` is the full tag, e.g. `'{{first_name}}'`. Any `{{field:…}}` typed in full is accepted too. |
| `target` | `'email' \| 'page'` | `'email'` | `'page'` hides merge tags and per-block visibility rules. |
| `allowContentArea` | `boolean` | `false` | Offer the "Content area" block (a template slot; renders as `CONTENT_PLACEHOLDER` in email). With `target="page"` it also shows the per-block "Show on" control. |
| `placeholder` | `string` | `"Start writing, or type '/' for blocks"` | Empty-document hint. |
| `preview` | `(blocks: Block[]) => Promise<string>` | none | Enables the Desktop / Mobile (and, for email, Dark) preview. Resolve to a full HTML document; it is shown in a sandboxed iframe. |
| `canvas` | `EmailCanvas` (bindable) | `undefined` | The email canvas (width, backdrop, fonts, padding, corners). Set it, even to `{}`, to show the Typography and Email groups in the Design panel. |
| `canvasName` | `string` | `'canvas'` | Name of the hidden input holding the canvas JSON (only rendered when `canvas` is set). |
| `onready` | `(blocks: Block[]) => void` | none | Called once after mount with the normalised blocks (useful as an unsaved-changes baseline). |
| `upload` | `ImageUpload` | none | Stores an image file. See below. |
| `brandLogos` | `BrandLogo[]` | `[]` | Logos offered by a "Brand logo" quick insert in the image settings. Empty hides the control. See below. |
| `swatches` | `Swatch[]` | `BRAND_SWATCHES` | The colour palette of the text colour menu and every colour control in the Design panel. See below. |
| `selectionActions` | `SelectionAction[]` | `[]` | The host app's own buttons at the start of the selection bubble. See Host actions. |
| `slashActions` | `SlashHostAction[]` | `[]` | The host app's own entries in the slash menu. See Host actions. |

## Blocks

Type `/` (or click the `+` beside a block) to insert one. The stored `type` is in brackets.

- Text (`paragraph`), Heading 1 / 2 / 3 and Display heading (`heading`), Eyebrow (`eyebrow`)
- Bulleted list, Numbered list and Steps (`list`), Quote (`quote`), Callout (`callout`)
- Table of contents (`toc`), see below
- Image (`image`), Button (`button`), Divider (`divider`), Spacer (`spacer`)
- Section, a coloured band holding other blocks (`section`), 2 and 3 columns (`columns`),
  Milestones (`milestones`)
- Content area, with `allowContentArea` (`content`): where a template's content lands

Older documents may also hold `text` blocks (markdown); the editor opens them as rich blocks.

### Table of contents

```ts
{ id: 'toc', type: 'toc', levels: [2, 3], title: 'On this page' }
```

A bulleted list of jump links to the document's headings. `levels` picks which heading
levels it lists (any of 1, 2, 3; default `[2]`), `title` is an optional plain-text line
above the list. In the editor, select the block to set both in the Design panel; its
preview follows the headings as you edit them.

- It lists every heading block in reading order, including those in sections and column
  cells. A display heading counts as level 1. Empty headings and legacy markdown `text`
  blocks are left out. Lower levels nest under higher ones.
- Each heading's anchor is a slug of its text (`Getting started` → `#getting-started`;
  repeats get `-2`, `-3`). Headings only get anchors when the document has a table of
  contents, so documents without one render exactly as before.
- Web pages: a `<nav class="b-toc">`. Its styles are `PAGE_TOC_CSS`, which `renderPageHtml`
  adds when the document has a table of contents. If you embed `PAGE_CSS` yourself (with
  `renderPageBlocks`), embed `PAGE_TOC_CSS` after it as well. With `opts.page`, headings that
  page doesn't show are left out of the list.
- Email: the list is links to `#anchor`, and each heading carries both an `id` and an
  `<a name>`. Jump links work on web pages everywhere, but in email only in some clients;
  in the others the links do nothing and the list reads as a plain outline of the email.
  An entry for a heading with a visibility rule carries the same rule.
- Plain text and markdown: the title, then one `- Heading` line per entry, indented for
  lower levels (markdown links each line to its anchor).
- A table of contents that lists no heading renders nothing, title included. The one
  exception is `blocksToMarkdown` for a document with nothing else in it: it keeps the title.
- `blocksAreEmpty` counts a table of contents as empty: it only lists headings, and those
  count on their own. If your host builds a document one block at a time and refuses an
  empty one, allow a lone table of contents explicitly, for example with `hasTocBlock(blocks)`.

`tocEntries(blocks, levels, { page })` returns the entries (`{ slug, level, text, depth }`)
the renderers list; `headingSlug(text)` and `hasTocBlock(blocks)` are exported too.

## Keyboard shortcuts

Tooltips and the tip line show the keys for the computer in use.

| Action | Mac | Windows and Linux |
| --- | --- | --- |
| Bold | ⌘B | Ctrl+B |
| Italic | ⌘I | Ctrl+I |
| Underline | ⌘U | Ctrl+U |
| Strikethrough | ⌘⇧X | Ctrl+Shift+X |
| Code | ⌘E | Ctrl+E |
| Align left | ⌘⇧L | Ctrl+Shift+L |
| Align center | ⌘⇧E | Ctrl+Shift+E |
| Align right | ⌘⇧R | Ctrl+Shift+R |
| Heading 1, 2, 3 | ⌘⌥1, ⌘⌥2, ⌘⌥3 | Ctrl+Shift+1, Ctrl+Shift+2, Ctrl+Shift+3 |
| Move block up, down | ⌘⇧↑, ⌘⇧↓ | Ctrl+Shift+↑, Ctrl+Shift+↓ |
| Undo | ⌘Z | Ctrl+Z |
| Redo | ⌘⇧Z or ⌘Y | Ctrl+Shift+Z or Ctrl+Y |
| Line break | ⇧Enter | Shift+Enter |
| Write mode | ⌘⇧F | Ctrl+Shift+F |

Headings use Ctrl+Shift on Windows and Linux because Ctrl+Alt is AltGr on international
layouts and types a character there. Align right shares its keys with the browser's hard
reload, so the editor claims them while it has focus; with focus outside the editor the
browser reloads as usual. The old strikethrough shortcut (⌘⇧S, Ctrl+Shift+S) still works,
but it is the screenshot shortcut in Firefox.

## Brand logos and swatches

```ts
type BrandLogo = { key: string; label: string; src: string; alt?: string };
type Swatch = { key: string; label: string; hex: string };
```

`brandLogos` adds a "Brand logo" row to an image block's settings, one button per logo
(`label`). Clicking one sets the image's `src` to the logo's URL and resets any crop. If the
image has no alt text yet, it gets the logo's `alt`, else its `label`. Use URLs your emails
can load (absolute, usually https).

`swatches` replaces the palette. `hex` is a `#rrggbb` colour, `key` must be unique. The
default, `BRAND_SWATCHES`, is exported from `@digisavvy/block-editor/blocks`.

```svelte
<BlockEditor
	bind:blocks
	brandLogos={[{ key: 'logo', label: 'Logo', src: 'https://cdn.example.com/logo.png', alt: 'Example Co' }]}
	swatches={[
		{ key: 'ink', label: 'Ink', hex: '#15130e' },
		{ key: 'brand', label: 'Brand', hex: '#0a7ea4' },
		{ key: 'white', label: 'White', hex: '#ffffff' }
	]}
/>
```

The types are exported from both entry points: `import type { BrandLogo, Swatch } from '@digisavvy/block-editor'`.

## Host actions

The host app can add its own actions to the selection bubble and the slash menu, read what
is selected and replace it. The editor itself adds none and never talks to a server.

```ts
type SelectionAction = {
	id: string;
	label: string;
	icon?: IconName; // a name from the editor's own icon set
	title?: string; // tooltip and accessible name, defaults to label
	shortcut?: string; // 'Mod+Shift+U': ⌘ on a Mac, Ctrl elsewhere
	onSelect: (ctx: SelectionContext) => void;
};
type SlashHostAction = Omit<SelectionAction, 'shortcut'>;
```

```svelte
<script lang="ts">
	import BlockEditor, { type Block, type SelectionAction } from '@digisavvy/block-editor';

	let blocks = $state<Block[]>([]);

	const shout: SelectionAction = {
		id: 'shout',
		label: 'Shout',
		title: 'Upper-case the selection',
		shortcut: 'Mod+Shift+U',
		onSelect(ctx) {
			const runs = ctx.selection.inline;
			if (!runs) return ctx.close();
			ctx.replaceSelection(runs.map((r) => (r.type === 'text' ? { ...r, text: r.text.toUpperCase() } : r)));
		}
	};
</script>

<BlockEditor bind:blocks selectionActions={[shout]} />
```

- `selectionActions` show as buttons at the start of the selection bubble, before the
  formatting buttons (icon and label). Tab reaches them; Escape closes the bubble as usual.
  A `shortcut` runs the action on a non-empty text selection. A shortcut the editor already
  uses (see Keyboard shortcuts) is ignored, with a console warning (once per action and shortcut).
- `slashActions` are listed in the slash menu under Actions, matched by their `label`.
  Picking one removes the typed `/query`, then calls `onSelect` with an empty selection at
  the caret.

`onSelect` gets a `SelectionContext`:

| Field | |
| --- | --- |
| `selection.text` | The selection as plain text (blocks on their own lines, merge tags as `{{tag}}`). |
| `selection.inline` | The selected `Inline[]` when the selection sits inside one text block, else `null`. |
| `selection.blocks` | The selected content as sanitised `Block[]`; a block selected in part is cut to the selection. |
| `selection.partial` | `true` when the selection does not cover whole blocks. |
| `document` | The whole document as `Block[]`. |
| `anchor` | `{ top, left, bottom }` of the selection in px, relative to the editor canvas (the element holding the bubble), to place your own popover. |
| `replaceSelection(content)` | Puts `Inline[]` or `Block[]` in place of the selection, sanitised, as one undo step. Inline runs replace the text and keep the block type; blocks replace the blocks the selection covers whole, else go in at the selection. A section inside a section, or columns inside a column, give their blocks. |
| `insertAfterSelection(blocks)` | Inserts sanitised blocks after the last selected block (in its section or column, if it is in one), as one undo step. |
| `restoreFocus()` | Returns focus to the editor with the selection restored. |
| `close()` | Ends the highlight without moving focus. |

The editor keeps the selection the action opened on and follows it through any edit since,
so `replaceSelection` and `insertAfterSelection` work after focus has moved to your own UI.
While the action is open the selection stays highlighted (class `be-held-selection`) and the
selection bubble is hidden; `restoreFocus`, `close`, a replace, an insert or a click back in
the editor ends that. Both return `false`, and change nothing, once the selection is gone:
deleted, already replaced, or another action opened since.

## Image upload

```ts
type ImageUpload = (file: File) => Promise<string>;
```

The editor never talks to a server. When the user uploads an image (the Design panel's
"Upload image" button, an image file pasted or dropped into the editor, or an
aspect-ratio crop, which is saved as a new WebP or JPEG file), it calls `upload(file)`
and stores the URL you resolve to as the image's `src`.

- Resolve to an absolute `http(s)` URL. Blocks keep only `http(s)` image URLs, so a
  `blob:` or `data:` URL shows in the editor but is dropped from the saved blocks.
- Reject to fail. An `Error`'s message is shown in the Design panel's image settings;
  otherwise, or if you resolve to an empty value, the message is "Upload failed.".
- AVIF files are converted to WebP (else JPEG) in the browser first. Other files arrive
  untouched, so size and type limits are yours to enforce.
- Cropping fetches the original image in the browser, so it must be same-origin or served
  with CORS headers.

Without `upload` the editor still works: images are added by URL, the "Upload image"
button and the aspect-ratio / crop controls are hidden, a pasted image file is not
uploaded, and a dropped one is ignored.

## Styles and tokens

Import `@digisavvy/block-editor/styles.css` once. It declares default values for the
CSS custom properties the components read, in light and dark, plus base styles for the
buttons, fields and links inside the editor (scoped to its root, `.ds-block-editor`).

The tokens use `:where(:root)`, so any value you set on `:root` or an ancestor of the
editor wins. Dark mode follows `prefers-color-scheme`, unless `<html data-theme="light">`
or `<html data-theme="dark">` forces one. The editing canvas stays white in both modes,
like the email it edits.

With the default colours, text and unavailable toolbar controls have at least 4.5:1
contrast, and the outline of a pressed button or a chosen option at least 3:1. If you
override `--muted` or `--neutral-7`, keep them at 4.5:1 on `--surface`, `--bg` and
`--surface-subtle`.

| Group | Tokens |
| --- | --- |
| Spacing | `--space-xxs` `--space-xs` `--space-s` `--space-m` `--space-l` `--space-xl` |
| Type | `--size-xs` `--size-s` `--size-m` `--line-xs` `--line-s` `--line-m` `--letter-spacing-m` `--tracking-l` `--font-ui` `--font-mono` `--weight-ui-regular` `--weight-ui-medium` `--weight-ui-heavy` |
| Shape | `--radius-xs` `--radius-s` `--radius-m` `--border-s` `--border-l` `--shadow-s` `--shadow-m` `--border-default-color` `--border-shadow-s` `--focus-halo` |
| Motion | `--motion-duration` `--motion-easing` `--motion-press-distance` |
| Palette | `--color-1` `--color-1-transparent` `--neutral-1` … `--neutral-10` `--neutral-4-transparent` `--error` |
| Roles | `--bg` `--surface` `--surface-subtle` `--text` `--muted` `--border` `--danger` `--link` `--link-hover` `--link-underline` `--link-underline-thickness` `--link-underline-thickness-hover` `--link-underline-offset` `--btn-primary-bg` `--btn-primary-hover` `--btn-primary-active` `--btn-primary-text` `--btn-secondary-hover` |
| Host layout | `--header-h` `--sticky-actions-top` `--sticky-actions-bottom` |

`--font-ui` defaults to Inter, then the system font; the package ships no font files.

Host layout: the formatting toolbar and the Design panel stick below
`--header-h` + `--sticky-actions-top` while you scroll, and on phones the Design panel is a
bottom sheet above `--sticky-actions-bottom`. They default to `0px`. If your page has a
fixed header or a sticky action bar, set them to those heights.

Write mode (⌘⇧F on a Mac, Ctrl+Shift+F elsewhere) sets `data-write-mode` on `<html>` while it is on (and
`data-write-mode-exit` briefly as it ends). Hide your own page chrome with it, for example
`html[data-write-mode] .site-header { display: none; }`.

The editor remembers a few per-browser preferences in `localStorage`: `ds-write-mode`,
`ds-write-prefs` and `ds-design-groups`.

## Server-side: `@digisavvy/block-editor/blocks`

The data layer has no Svelte, DOM or ProseMirror dependency. It runs in Node, a
Cloudflare Worker or any server runtime.

```ts
import {
	parseBlocks,
	sanitizeBlocks,
	parseCanvas,
	renderBlocksEmailHtml,
	renderBlocksEmailText,
	renderPageHtml,
	blocksToMarkdown,
	evaluateConditionals,
	buildCondCtx
} from '@digisavvy/block-editor/blocks';

const blocks = sanitizeBlocks(parseBlocks(row.body_blocks));
const canvas = parseCanvas(row.canvas);

const html = renderBlocksEmailHtml(blocks, canvas); // inner HTML, table-based, ~600px
const text = renderBlocksEmailText(blocks); // plain-text part
const page = renderPageHtml('Title', blocks); // a full HTML document for the web

// Per recipient: resolve visibility rules ({{#if}} … {{/if}}) and {{field:…}} tags.
const ctx = buildCondCtx('vip,customer', JSON.stringify({ city: 'Berlin' }));
const personal = evaluateConditionals(html, ctx, { mode: 'html' });
```

`renderBlocksEmailHtml` returns the email body, not a whole message: wrap it in your own
document (doctype, `<head>`, preheader, footer, unsubscribe link). Other merge tags such
as `{{first_name}}` are left in place; fill them with `applyMergeTokens(html, 'html', resolve)`.

Also exported: the block types, `markdownToBlocks`, `upgradeLegacyBlocks`, `blocksAreEmpty`,
`renderPageBlocks`, `PAGE_CSS` / `PAGE_TOC_CSS`, the table of contents helpers (`tocEntries`,
`headingSlug`, `hasTocBlock`), the canvas helpers (`sanitizeCanvas`, `canvasIsSet`, `canvasPadding`),
the merge-tag and condition helpers, `normalizeHex` / `contrastRatio` / `autoTextColor`,
and `BRAND_SWATCHES`.

### AVIF conversion for your own file inputs

The editor converts an AVIF image to WebP (else JPEG) before calling `upload`. The same
helpers are exported for the host's other file inputs. Importing them is safe on a server;
calling them needs a browser (`createImageBitmap` and a canvas).

```ts
import { convertFileInput, prepareImageForUpload, isAvif } from '@digisavvy/block-editor/blocks';

// <input type="file" onchange={async (e) => (error = await convertFileInput(e.currentTarget))}>
// Swaps a chosen AVIF for the converted file in place and returns an error message, or ''.
// { jpegFallback: false } refuses JPEG (WebP only), for inputs that need transparency.
const file = await prepareImageForUpload(input.files[0]); // the same File unless it is AVIF
```

`AVIF_CONVERT_ERROR` / `AVIF_CONVERT_ERROR_NO_JPEG` are the messages they reject with.

## Without Svelte

The component is a Svelte 5 component; any page can mount it with Svelte's `mount()`. You
still need a bundler that compiles `.svelte` files (for example Vite with
`@sveltejs/vite-plugin-svelte`).

```ts
import { mount, unmount } from 'svelte';
import BlockEditor from '@digisavvy/block-editor';
import '@digisavvy/block-editor/styles.css';

const editor = mount(BlockEditor, {
	target: document.querySelector('#editor')!,
	props: {
		blocks: [],
		name: 'body_blocks',
		onready: (blocks) => console.log('ready', blocks)
	}
});
// The current blocks are in <input type="hidden" name="body_blocks"> inside the editor.
// Later: unmount(editor);
```

## Development

```sh
npm install
npm run dev       # demo at src/routes
npm run check     # svelte-check
npm test          # vitest
npm run package   # builds dist/ with svelte-package
npm run lint:pkg  # publint
```

CI (`.github/workflows/ci.yml`) runs `npm ci`, `check`, `test`, `package` and `publint` on
every pull request and on pushes to `main`.

## Releasing

1. Make the change on a branch and get CI green.
2. Bump `version` in `package.json` and in `package-lock.json` (both the top-level
   `version` and `packages[""].version`; `npm version <x.y.z> --no-git-tag-version` does
   all three). Update the git-tag install example above. Merge to `main`.
3. Tag the merge commit `v<version>` (for example `v0.2.0`) and push the tag.
4. The release workflow (`.github/workflows/release.yml`) checks that the tag matches
   `package.json`, runs the same checks as CI and publishes to npm through
   [trusted publishing](https://docs.npmjs.com/trusted-publishers) (OIDC, no npm token in
   the repository; it needs npm 11.5.1 or newer, which the workflow ensures).

If the workflow cannot publish, a maintainer can publish the tagged commit by hand:
`npm ci && npm run check && npm test && npm publish --access public`.

## Built on

- [ProseMirror](https://prosemirror.net/) by Marijn Haverbeke and contributors, MIT License.
- [marked](https://marked.js.org/), MIT License.
- [Svelte](https://svelte.dev/), MIT License.

## License

Released under the MIT License. See [LICENSE](LICENSE).
