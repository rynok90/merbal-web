import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
	composeResendEmail,
	createRateLimiter,
	handleContactRequest,
	MAX_CONTACT_BODY_BYTES,
	parseContactPayload,
	RATE_LIMITER_MAX_KEYS,
	readBoundedBody,
	sanitizeForLog,
	sendResendEmail,
	stripControlChars,
} from '../src/lib/contact.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const sample = {
	nombre: 'Ana Pérez',
	email: 'ana@empresa.mx',
	empresa: 'Acme',
	mensaje: 'Necesito un diagnóstico',
	division: 'Plataformas',
	vertical: 'Negocios de servicio',
};

function jsonResponse(res) {
	return res.json();
}

function contactRequest(body, headers = {}) {
	return new Request('https://merbal.lat/.netlify/functions/contact', {
		method: 'POST',
		headers: {
			'Content-Type': 'application/json',
			'x-forwarded-for': '203.0.113.10',
			...headers,
		},
		body: typeof body === 'string' ? body : JSON.stringify(body),
	});
}

function post(body, env = {}, headers = {}) {
	return handleContactRequest(contactRequest(body, headers), {
		rateLimiter: createRateLimiter(20, 60_000),
		getApiKey: () => 'test-key',
		sendEmail: async () => ({ ok: true }),
		...env,
	});
}

function streamOf(bytes) {
	return new ReadableStream({
		start(controller) {
			controller.enqueue(bytes);
			controller.close();
		},
	});
}

function walk(dir, acc = []) {
	for (const name of readdirSync(dir)) {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) walk(path, acc);
		else acc.push(path);
	}
	return acc;
}

function inlineScripts(html) {
	const contents = [];
	const re = /<script(?![^>]*\bsrc\s*=)[^>]*>([\s\S]*?)<\/script>/gi;
	let match;
	while ((match = re.exec(html))) contents.push(match[1]);
	return contents;
}

test('POST body larger than 16 KB is rejected with 413 before JSON parse', async () => {
	const oversized = `${JSON.stringify(sample)}${'x'.repeat(MAX_CONTACT_BODY_BYTES)}`;
	assert.ok(Buffer.byteLength(oversized) > MAX_CONTACT_BODY_BYTES);

	const withLength = await post(oversized);
	assert.equal(withLength.status, 413);
	const withLengthBody = await jsonResponse(withLength);
	assert.equal(withLengthBody.ok, false);
	assert.equal(withLengthBody.error, 'Solicitud demasiado grande.');
	assert.doesNotMatch(JSON.stringify(withLengthBody), /stack|RESEND|api[_-]?key|internal/i);

	const fakeLengthReq = {
		method: 'POST',
		headers: new Headers({
			'Content-Type': 'application/json',
			'content-length': '24',
			'x-forwarded-for': '203.0.113.11',
		}),
		body: streamOf(new TextEncoder().encode(oversized)),
	};
	const fakeLength = await handleContactRequest(fakeLengthReq, {
		rateLimiter: createRateLimiter(20, 60_000),
		getApiKey: () => 'test-key',
		sendEmail: async () => ({ ok: true }),
	});
	assert.equal(fakeLength.status, 413);
	const fakeBody = await jsonResponse(fakeLength);
	assert.equal(fakeBody.error, 'Solicitud demasiado grande.');
	assert.doesNotMatch(JSON.stringify(fakeBody), /16|1024|byte|limit/i);

	const noLengthReq = {
		method: 'POST',
		headers: new Headers({
			'Content-Type': 'application/json',
			'x-forwarded-for': '203.0.113.12',
		}),
		body: streamOf(new TextEncoder().encode(oversized)),
	};
	const noLength = await handleContactRequest(noLengthReq, {
		rateLimiter: createRateLimiter(20, 60_000),
		getApiKey: () => 'test-key',
		sendEmail: async () => ({ ok: true }),
	});
	assert.equal(noLength.status, 413);

	const bounded = await readBoundedBody({
		headers: { get: (name) => (name.toLowerCase() === 'content-length' ? '12' : null) },
		body: streamOf(new Uint8Array(MAX_CONTACT_BODY_BYTES + 8)),
	});
	assert.equal(bounded.ok, false);
});

test('fields that exceed max length return 400 in Spanish', async () => {
	const cases = [
		[{ ...sample, nombre: 'N'.repeat(121) }, /nombre es demasiado largo/i],
		[{ ...sample, empresa: 'E'.repeat(121) }, /empresa es demasiado larga/i],
		[{ ...sample, email: `${'a'.repeat(250)}@x.mx` }, /correo es demasiado largo/i],
		[{ ...sample, telefono: '5'.repeat(41) }, /teléfono es demasiado largo/i],
		[{ ...sample, mensaje: 'M'.repeat(2001) }, /mensaje es demasiado largo/i],
	];

	for (const [payload, pattern] of cases) {
		const parsed = parseContactPayload(payload);
		assert.equal(parsed.ok, false);
		if (!parsed.ok) {
			assert.equal(parsed.status, 400);
			assert.match(parsed.error, pattern);
		}
		const res = await post(payload);
		assert.equal(res.status, 400);
		const body = await jsonResponse(res);
		assert.equal(body.ok, false);
		assert.match(String(body.error), pattern);
	}
});

test('CRLF and control characters are stripped from subject and logs', async () => {
	const dirty = {
		...sample,
		nombre: 'Ana\r\nBcc: evil@example.com',
		empresa: 'Acme\u0000Corp\u007f',
	};
	const parsed = parseContactPayload(dirty);
	assert.equal(parsed.ok, true);
	if (!parsed.ok) return;
	const email = composeResendEmail(parsed.value);
	assert.equal(email.subject.includes('\r'), false);
	assert.equal(email.subject.includes('\n'), false);
	assert.equal(email.subject.includes('\u0000'), false);
	assert.equal(email.subject.includes('\u007f'), false);
	assert.equal(email.reply_to.includes('\n'), false);
	assert.match(email.subject, /AnaBcc: evil@example.com/);
	assert.equal(stripControlChars('a\r\nb\u0001c'), 'abc');
	assert.equal(sanitizeForLog('linea1\nlinea2\r\nsecret'), 'linea1linea2secret');

	const logs = [];
	const original = console.error;
	console.error = (...args) => {
		logs.push(args.map((part) => String(part)).join(' '));
	};
	try {
		const res = await post(sample, {
			sendEmail: async () => {
				throw new Error('boom\nstack re_secretKEY\nAuthorization: Bearer abc');
			},
		});
		assert.equal(res.status, 503);
		const body = await jsonResponse(res);
		assert.doesNotMatch(JSON.stringify(body), /boom|stack|re_secretKEY|Bearer|Authorization/i);
	} finally {
		console.error = original;
	}
	assert.ok(logs.length > 0);
	for (const line of logs) {
		assert.equal(line.includes('\n'), false);
		assert.equal(line.includes('\r'), false);
		assert.doesNotMatch(line, /re_secretKEY|Bearer abc|boom/);
	}
});

test('foreign Origin is 403; merbal.lat Origin is accepted; cross-site fetch is 403', async () => {
	const foreign = await post(sample, {}, { Origin: 'https://evil.example' });
	assert.equal(foreign.status, 403);
	const foreignBody = await jsonResponse(foreign);
	assert.equal(foreignBody.ok, false);
	assert.match(String(foreignBody.error), /Origen no permitido/);

	const allowed = await post(sample, {}, { Origin: 'https://merbal.lat' });
	assert.equal(allowed.status, 200);

	const www = await post(sample, {}, { Origin: 'https://www.merbal.lat' });
	assert.equal(www.status, 200);

	const cross = await post(sample, {}, { 'Sec-Fetch-Site': 'cross-site' });
	assert.equal(cross.status, 403);

	const noOrigin = await post(sample);
	assert.equal(noOrigin.status, 200);
});

test('rate limiter blocks the 6th request, purges expired keys, and caps at 10_000 keys', async () => {
	const windowLimiter = createRateLimiter(5, 60_000);
	for (let i = 0; i < 5; i++) {
		assert.equal(windowLimiter.allow('203.0.113.50', 1_000), true);
	}
	assert.equal(windowLimiter.allow('203.0.113.50', 1_000), false);

	const handlerLimiter = createRateLimiter(5, 60_000);
	for (let i = 0; i < 5; i++) {
		const res = await post(sample, { rateLimiter: handlerLimiter });
		assert.equal(res.status, 200);
	}
	const sixth = await post(sample, { rateLimiter: handlerLimiter });
	assert.equal(sixth.status, 429);

	const purgeLimiter = createRateLimiter(5, 1_000);
	assert.equal(purgeLimiter.allow('expired-a', 0), true);
	assert.equal(purgeLimiter.allow('expired-b', 0), true);
	assert.equal(purgeLimiter.size(), 2);
	for (let i = 0; i < 64; i++) {
		assert.equal(purgeLimiter.allow(`fresh-${i}`, 2_000), true);
	}
	assert.equal(purgeLimiter.size(), 64);
	assert.equal(purgeLimiter.allow('expired-a', 2_000), true);

	const capLimiter = createRateLimiter(5, 60_000);
	const now = 5_000_000;
	for (let i = 0; i < RATE_LIMITER_MAX_KEYS; i++) {
		assert.equal(capLimiter.allow(`k-${i}`, now), true);
	}
	assert.equal(capLimiter.size(), RATE_LIMITER_MAX_KEYS);
	assert.equal(capLimiter.allow('k-new', now), false);
	assert.equal(capLimiter.size(), RATE_LIMITER_MAX_KEYS);
	assert.equal(capLimiter.allow('k-0', now), true);
	assert.equal(capLimiter.allow('k-new', now + 60_001), true);
});

test('simulated Resend timeout returns a clean error without secrets or stack', async () => {
	const originalFetch = globalThis.fetch;
	const apiKey = 're_test_secret_should_never_leak';
	globalThis.fetch = async (_url, init) => {
		assert.ok(init?.signal, 'Resend fetch must send an abort signal');
		const error = new Error(`Timeout contacting Resend with ${apiKey}`);
		error.name = 'TimeoutError';
		error.stack = `TimeoutError: ${apiKey}\n    at fake`;
		throw error;
	};
	const logs = [];
	const originalError = console.error;
	console.error = (...args) => {
		logs.push(args.map((part) => String(part)).join(' '));
	};
	try {
		const sent = await sendResendEmail(apiKey, composeResendEmail(sample));
		assert.equal(sent.ok, false);

		const res = await handleContactRequest(contactRequest(sample), {
			rateLimiter: createRateLimiter(20, 60_000),
			getApiKey: () => apiKey,
		});
		assert.equal(res.status, 503);
		const body = await jsonResponse(res);
		const serialized = JSON.stringify(body);
		assert.equal(body.ok, false);
		assert.match(String(body.error), /Inténtalo de nuevo/);
		assert.doesNotMatch(serialized, /re_test_secret_should_never_leak|TimeoutError|stack|Bearer|api\.resend/i);
		for (const line of logs) {
			assert.doesNotMatch(line, /re_test_secret_should_never_leak|Bearer|stack/);
		}
	} finally {
		globalThis.fetch = originalFetch;
		console.error = originalError;
	}

	const source = readFileSync(join(root, 'src/lib/contact.ts'), 'utf8');
	assert.match(source, /AbortSignal\.timeout\(RESEND_TIMEOUT_MS\)/);
	assert.match(source, /RESEND_TIMEOUT_MS = 8_000/);
});

test('honeypot website is absorbed silently without calling Resend fetch', async () => {
	let fetchCalls = 0;
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async () => {
		fetchCalls += 1;
		return new Response('{}', { status: 200 });
	};
	try {
		const res = await handleContactRequest(
			contactRequest({ ...sample, website: 'https://spam.example' }),
			{
				rateLimiter: createRateLimiter(20, 60_000),
				getApiKey: () => 'test-key',
			},
		);
		assert.equal(res.status, 200);
		const body = await jsonResponse(res);
		assert.equal(body.ok, true);
		assert.equal(fetchCalls, 0);
	} finally {
		globalThis.fetch = originalFetch;
	}
});

test('post-build dist/_headers and inline script hashes cover the compiled HTML', () => {
	const headersPath = join(root, 'dist/_headers');
	assert.equal(existsSync(headersPath), true, 'run npm run build before npm test');
	const headers = readFileSync(headersPath, 'utf8');
	assert.match(headers, /Strict-Transport-Security:\s*max-age=31536000;\s*includeSubDomains/);
	assert.match(headers, /X-Frame-Options:\s*DENY/);
	assert.match(headers, /X-Content-Type-Options:\s*nosniff/);
	assert.match(headers, /Referrer-Policy:\s*strict-origin-when-cross-origin/);
	assert.match(
		headers,
		/Permissions-Policy:\s*camera=\(\),\s*microphone=\(\),\s*geolocation=\(\),\s*payment=\(\)/,
	);
	const csp = headers.split('\n').find((line) => line.includes('Content-Security-Policy:'));
	assert.ok(csp, 'missing CSP in dist/_headers');
	assert.doesNotMatch(csp, /script-src[^;]*'unsafe-inline'/);
	assert.doesNotMatch(csp, /'unsafe-eval'/);
	assert.match(csp, /frame-ancestors 'none'/);
	assert.match(csp, /base-uri 'self'/);
	assert.match(csp, /form-action 'self'/);

	const htmlFiles = walk(join(root, 'dist')).filter((file) => file.endsWith('.html'));
	assert.ok(htmlFiles.length > 0, 'dist HTML missing');
	let inlineCount = 0;
	for (const file of htmlFiles) {
		const html = readFileSync(file, 'utf8');
		for (const content of inlineScripts(html)) {
			inlineCount += 1;
			const hash = createHash('sha256').update(content, 'utf8').digest('base64');
			assert.equal(
				csp.includes(`'sha256-${hash}'`),
				true,
				`${file} inline script hash sha256-${hash} missing from CSP`,
			);
		}
	}
	assert.ok(inlineCount > 0, 'expected inline scripts in compiled HTML');
});

test('contact function still prefers context.ip and does not require Turnstile', () => {
	const fn = readFileSync(join(root, 'netlify/functions/contact.mts'), 'utf8');
	assert.match(fn, /context\?\.ip/);
	assert.match(fn, /x-nf-client-connection-ip/);
	assert.doesNotMatch(fn, /TURNSTILE_SECRET_KEY/);
	const helper = readFileSync(join(root, 'src/lib/contact.ts'), 'utf8');
	assert.doesNotMatch(helper, /TURNSTILE_SECRET_KEY/);
	assert.match(helper, /website/);
});
