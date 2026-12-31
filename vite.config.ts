import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit()],
	test: {
		include: ['tests/**/*.test.ts'],
		environment: 'node',
		// Vitest empties CSS imports by default; the contrast test reads this one (?raw).
		css: { include: [/\/lib\/styles\.css/] }
	}
});
