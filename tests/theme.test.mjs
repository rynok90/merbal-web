import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
	return readFileSync(join(root, rel), 'utf8');
}

test('theme boot keeps light as default and only restores a saved dark choice', () => {
	const home = read('src/layouts/HomeLayout.astro');
	const legacy = read('src/layouts/Layout.astro');
	for (const layout of [home, legacy]) {
		assert.match(layout, /merbal-tema/);
		assert.match(layout, /localStorage\.getItem\('merbal-tema'\) === 'oscuro'/);
		assert.match(layout, /data-theme/);
		assert.doesNotMatch(layout, /prefers-color-scheme/);
	}
	assert.match(home, /theme-color" content="#F7F6F3"/);
	assert.match(home, /theme\.css/);
	assert.match(home, /theme-toggle\.js/);
});

test('theme toggle is an accessible switch labeled Modo oscuro', () => {
	const toggle = read('src/components/home/ThemeToggle.astro');
	const header = read('src/components/home/SiteHeader.astro');
	const legacyHeader = read('src/components/Header.astro');
	const script = read('src/scripts/theme-toggle.js');

	assert.match(toggle, /role="switch"/);
	assert.match(toggle, /aria-checked="false"/);
	assert.match(toggle, /aria-label="Modo oscuro"/);
	assert.match(header, /<ThemeToggle/);
	assert.match(header, /hdr-actions/);
	assert.match(header, /Pedir demo/);
	assert.match(legacyHeader, /<ThemeToggle/);
	assert.match(script, /prefers-reduced-motion/);
	assert.match(script, /merbal-tema/);
	assert.match(script, /import\('\.\/eclipse-particles\.js'\)/);
	assert.match(script, /luna-textura\.webp/);
	assert.match(script, /NASA/);
	assert.match(script, /DARK_MS = 2400/);
	assert.match(script, /LIGHT_MS = 1600/);
	assert.doesNotMatch(script, /three/i);
	assert.equal(existsSync(join(root, 'public/home/toggle/luna-textura.webp')), true);
	assert.equal(existsSync(join(root, 'public/home/toggle/luna-textura.png')), true);
});

test('dark theme tokens, Anuvé light logo, and particle overlay stay scoped', () => {
	const css = read('src/styles/home/theme.css');
	const page = read('src/components/home/HomePage.astro');
	const particles = read('src/scripts/eclipse-particles.js');

	assert.match(css, /--toggle-w:\s*68px/);
	assert.match(css, /--toggle-w:\s*56px/);
	assert.match(css, /gap:\s*12px/);
	assert.match(css, /--toggle-pad:\s*12px/);
	assert.match(css, /html\[data-theme="dark"\]/);
	assert.match(css, /--bone:\s*#111315/);
	assert.match(css, /--ink:\s*#F4F2EE/);
	assert.match(css, /--muted:\s*#A8A49C/);
	assert.match(css, /#8FB4FF/);
	assert.match(css, /logo-anuve-claro/);
	assert.match(css, /\.sol-copy \.logo-anuve-claro/);
	assert.match(css, /pointer-events:\s*none/);
	assert.match(css, /prefers-reduced-motion/);
	assert.match(css, /--tema-p/);
	assert.match(css, /--tema-velo/);
	assert.match(css, /html\.theme-anim,\s*html\.theme-anim\[data-theme="dark"\] \{\s*--bone:/);
	assert.match(css, /--muted:\s*var\(--tema-muted/);
	assert.match(css, /html\.theme-anim\[data-theme="dark"\] \.reel-hero \.reel-dot/);
	assert.match(css, /html\.theme-anim h1/);
	assert.match(css, /html\.theme-anim \.btn-ghost/);
	assert.match(css, /html\.theme-anim \.site-header \{[\s\S]*box-shadow:\s*none/);
	assert.match(css, /html\.theme-anim\[data-theme="dark"\] \.site-header \{[\s\S]*box-shadow:\s*none/);
	assert.match(read('src/scripts/theme-toggle.js'), /view\.trackDark = fade/);
	assert.match(read('src/scripts/theme-toggle.js'), /view\.trackDark = 1 - fade/);
	assert.match(css, /html\.theme-anim \.btn,/);
	assert.doesNotMatch(css, /\.theme-veil/);
	assert.match(css, /@media \(max-width: 720px\) \{\s*html\[data-theme="dark"\] \.nav/);
	assert.match(read('src/scripts/theme-toggle.js'), /--tema-p/);
	assert.match(read('src/scripts/theme-toggle.js'), /contrast\(muted, bg\) >= 3\.1/);
	assert.doesNotMatch(css, /prefers-color-scheme/);
	assert.match(page, /anuve-lockup-vino\.png/);
	assert.match(page, /anuve-lockup-claro\.png/);
	assert.equal(existsSync(join(root, 'public/home/logos/anuve-lockup-claro.png')), true);
	assert.match(particles, /webgl/);
	assert.match(particles, /pointer-events|theme-burst/);
	assert.doesNotMatch(particles, /three/i);
});

test('CSP stays hashed and does not gain unsafe-inline for the theme boot', () => {
	const headers = read('public/_headers');
	assert.match(headers, /script-src 'self'/);
	assert.doesNotMatch(headers, /script-src[^;\n]*'unsafe-inline'/);
	assert.doesNotMatch(headers, /unsafe-eval/);
});
