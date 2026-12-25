import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = 'dist';
const headersPath = join(dist, '_headers');

function walk(dir, acc = []) {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) walk(path, acc);
		else acc.push(path);
	}
	return acc;
}

function inlineScriptContents(html) {
	const contents = [];
	const re = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
	let match;
	while ((match = re.exec(html))) {
		contents.push(match[1]);
	}
	return contents;
}

function sha256Base64(content) {
	return createHash('sha256').update(content, 'utf8').digest('base64');
}

const files = walk(dist);
const htmlFiles = files.filter((file) => file.endsWith('.html'));
const hashes = new Set();

for (const file of htmlFiles) {
	const html = readFileSync(file, 'utf8');
	for (const content of inlineScriptContents(html)) {
		hashes.add(sha256Base64(content));
	}
}

const hashSources = [...hashes].map((hash) => `'sha256-${hash}'`).join(' ');
const sourceHeaders = readFileSync(headersPath, 'utf8');
if (!/script-src 'self'/.test(sourceHeaders)) {
	console.error('dist/_headers no contiene script-src \'self\'');
	process.exit(1);
}

const nextHeaders = sourceHeaders.replace(
	/script-src 'self'[^;]*/,
	`script-src 'self'${hashSources ? ` ${hashSources}` : ''}`,
);

if (/script-src[^;]*'unsafe-inline'/.test(nextHeaders) || /'unsafe-eval'/.test(nextHeaders)) {
	console.error('CSP de scripts todavía permite unsafe-inline o unsafe-eval');
	process.exit(1);
}

writeFileSync(headersPath, nextHeaders);

const cspLine = nextHeaders.split('\n').find((line) => line.includes('Content-Security-Policy:'));
if (!cspLine) {
	console.error('dist/_headers no contiene Content-Security-Policy');
	process.exit(1);
}

const missing = [];
for (const file of htmlFiles) {
	const html = readFileSync(file, 'utf8');
	for (const content of inlineScriptContents(html)) {
		const token = `'sha256-${sha256Base64(content)}'`;
		if (!cspLine.includes(token)) {
			missing.push(`${file} inline script hash ${token}`);
		}
	}
}

if (missing.length) {
	console.error(missing.join('\n'));
	process.exit(1);
}

console.log(`postbuild-csp ok · ${htmlFiles.length} html · ${hashes.size} script hash`);
