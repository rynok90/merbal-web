import {
	CONTACT_FUNCTION_PATH,
	DIVISIONS,
	VERTICALS,
	type Division,
	type Vertical,
} from './contact-config.ts';
import { CONTACT_EMAIL } from './mailto.ts';

export { CONTACT_FUNCTION_PATH, DIVISIONS, VERTICALS };
export type { Division, Vertical };

export type ContactPayload = {
	nombre: string;
	email: string;
	empresa: string;
	mensaje: string;
	division: Division;
	vertical: Vertical | '';
	website?: string;
};

export type ComposedEmail = {
	from: string;
	to: string;
	reply_to: string;
	subject: string;
	text: string;
};

export type ContactEnv = {
	getApiKey?: () => string | undefined;
	getClientKey?: (req: Request) => string;
	now?: () => number;
	sendEmail?: (apiKey: string, email: ComposedEmail) => Promise<{ ok: boolean }>;
	rateLimiter?: { allow: (key: string, now?: number) => boolean };
};

export type RateLimiter = {
	allow: (key: string, now?: number) => boolean;
	reset: () => void;
	size: () => number;
};

export const MAX_CONTACT_BODY_BYTES = 16 * 1024;
export const RATE_LIMITER_MAX_KEYS = 10_000;
export const RESEND_TIMEOUT_MS = 8_000;
export const ALLOWED_CONTACT_ORIGINS = ['https://merbal.lat', 'https://www.merbal.lat'] as const;

export const CONTACT_FIELD_LIMITS = {
	nombre: 120,
	email: 254,
	empresa: 120,
	telefono: 40,
	mensaje: 2000,
	division: 40,
	vertical: 40,
	website: 200,
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARS_RE = /[\r\n\u0000-\u001f\u007f]/g;
const ALLOWED_ORIGIN_SET = new Set<string>(ALLOWED_CONTACT_ORIGINS);
const RATE_LIMITER_PURGE_EVERY = 64;

type BodySource = {
	headers: { get(name: string): string | null };
	body: ReadableStream<Uint8Array> | null;
	text?: () => Promise<string>;
};

export function stripControlChars(value: string): string {
	return value.replace(CONTROL_CHARS_RE, '');
}

export function sanitizeForLog(value: unknown): string {
	return stripControlChars(String(value ?? ''));
}

export function createRateLimiter(
	max: number,
	windowMs: number,
	maxKeys = RATE_LIMITER_MAX_KEYS,
): RateLimiter {
	const hits = new Map<string, number[]>();
	let ops = 0;

	function liveStamps(stamps: number[] | undefined, now: number): number[] {
		const windowStart = now - windowMs;
		return (stamps ?? []).filter((stamp) => stamp > windowStart);
	}

	function purgeExpired(now: number) {
		for (const [key, stamps] of hits) {
			const live = liveStamps(stamps, now);
			if (live.length === 0) hits.delete(key);
			else hits.set(key, live);
		}
	}

	return {
		allow(key: string, now = Date.now()): boolean {
			ops += 1;
			if (ops % RATE_LIMITER_PURGE_EVERY === 0 || hits.size >= maxKeys) {
				purgeExpired(now);
			}

			const existing = hits.has(key);
			let prev = liveStamps(hits.get(key), now);

			if (prev.length >= max) {
				hits.set(key, prev);
				return false;
			}

			if (!existing || prev.length === 0) {
				if (!hits.has(key) && hits.size >= maxKeys) {
					purgeExpired(now);
					if (!hits.has(key) && hits.size >= maxKeys) {
						return false;
					}
					prev = liveStamps(hits.get(key), now);
					if (prev.length >= max) {
						hits.set(key, prev);
						return false;
					}
				}
			}

			prev.push(now);
			hits.set(key, prev);
			return true;
		},
		reset() {
			hits.clear();
			ops = 0;
		},
		size() {
			return hits.size;
		},
	};
}

export const contactRateLimiter = createRateLimiter(5, 60_000);

export function isDivision(value: string): value is Division {
	return (DIVISIONS as readonly string[]).includes(value);
}

export function isVertical(value: string): value is Vertical {
	return (VERTICALS as readonly string[]).includes(value);
}

function tooLong(value: string, max: number): boolean {
	return value.length > max;
}

export function parseContactPayload(
	input: unknown,
): { ok: true; value: ContactPayload } | { ok: false; error: string; status: number } {
	if (!input || typeof input !== 'object') {
		return { ok: false, error: 'Solicitud inválida.', status: 400 };
	}

	const body = input as Record<string, unknown>;
	const nombre = String(body.nombre ?? '').trim();
	const email = String(body.email ?? '').trim();
	const empresa = String(body.empresa ?? '').trim();
	const telefono = String(body.telefono ?? body.phone ?? '').trim();
	const mensaje = String(body.mensaje ?? '').trim();
	const division = String(body.division ?? '').trim();
	const vertical = String(body.vertical ?? '').trim();
	const website = String(body.website ?? '').trim();

	if (tooLong(nombre, CONTACT_FIELD_LIMITS.nombre)) {
		return { ok: false, error: 'El nombre es demasiado largo.', status: 400 };
	}
	if (tooLong(email, CONTACT_FIELD_LIMITS.email)) {
		return { ok: false, error: 'El correo es demasiado largo.', status: 400 };
	}
	if (tooLong(empresa, CONTACT_FIELD_LIMITS.empresa)) {
		return { ok: false, error: 'La empresa es demasiado larga.', status: 400 };
	}
	if (tooLong(telefono, CONTACT_FIELD_LIMITS.telefono)) {
		return { ok: false, error: 'El teléfono es demasiado largo.', status: 400 };
	}
	if (tooLong(mensaje, CONTACT_FIELD_LIMITS.mensaje)) {
		return { ok: false, error: 'El mensaje es demasiado largo.', status: 400 };
	}
	if (tooLong(division, CONTACT_FIELD_LIMITS.division)) {
		return { ok: false, error: 'La división es demasiado larga.', status: 400 };
	}
	if (tooLong(vertical, CONTACT_FIELD_LIMITS.vertical)) {
		return { ok: false, error: 'La vertical es demasiado larga.', status: 400 };
	}
	if (tooLong(website, CONTACT_FIELD_LIMITS.website)) {
		return { ok: false, error: 'Solicitud inválida.', status: 400 };
	}

	if (website) {
		return {
			ok: true,
			value: {
				nombre: nombre || 'honeypot',
				email: email || 'honeypot@invalid.local',
				empresa,
				mensaje: mensaje || 'honeypot',
				division: isDivision(division) ? division : 'Plataformas',
				vertical: '',
				website,
			},
		};
	}

	if (!nombre || !email || !mensaje || !division) {
		return { ok: false, error: 'Faltan campos obligatorios.', status: 400 };
	}
	if (!EMAIL_RE.test(email)) {
		return { ok: false, error: 'El email no es válido.', status: 400 };
	}
	if (!isDivision(division)) {
		return { ok: false, error: 'La división no es válida.', status: 400 };
	}
	if (division === 'Plataformas') {
		if (!isVertical(vertical)) {
			return { ok: false, error: 'Elige una vertical de plataformas.', status: 400 };
		}
	} else if (vertical && !isVertical(vertical)) {
		return { ok: false, error: 'La vertical no es válida.', status: 400 };
	}

	return {
		ok: true,
		value: {
			nombre,
			email,
			empresa,
			mensaje,
			division,
			vertical: vertical && isVertical(vertical) ? vertical : '',
			website,
		},
	};
}

export function composeResendEmail(payload: ContactPayload): ComposedEmail {
	const nombre = stripControlChars(payload.nombre);
	const email = stripControlChars(payload.email);
	const empresa = stripControlChars(payload.empresa) || '—';
	const division = stripControlChars(payload.division);
	const vertical = stripControlChars(payload.vertical);
	const mensaje = payload.mensaje;
	const subject = stripControlChars(`[MERBAL] ${division} — ${nombre} · ${empresa}`);
	const lines = [
		'Solicitud de demo o asesoría — merbal.lat',
		'',
		`Nombre: ${nombre}`,
		`Email: ${email}`,
		`Empresa: ${empresa}`,
		`División: ${division}`,
		vertical ? `Vertical: ${vertical}` : '',
		'',
		'Mensaje:',
		mensaje,
	].filter((line, index, all) => line !== '' || all[index - 1] !== '');

	return {
		from: 'Avisos MERBAL <avisos@avisos.merbal.lat>',
		to: CONTACT_EMAIL,
		reply_to: email,
		subject,
		text: lines.join('\n'),
	};
}

export async function sendResendEmail(
	apiKey: string,
	email: ComposedEmail,
): Promise<{ ok: boolean }> {
	try {
		const response = await fetch('https://api.resend.com/emails', {
			method: 'POST',
			headers: {
				Authorization: `Bearer ${apiKey}`,
				'Content-Type': 'application/json',
			},
			body: JSON.stringify({
				from: email.from,
				to: [email.to],
				reply_to: email.reply_to,
				subject: email.subject,
				text: email.text,
			}),
			signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
		});
		return { ok: response.ok };
	} catch (error) {
		const name = error instanceof Error ? error.name : 'error';
		console.error('contact_resend_failed', sanitizeForLog(name));
		return { ok: false };
	}
}

function json(body: unknown, status: number): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'Content-Type': 'application/json; charset=utf-8' },
	});
}

function originAllowed(origin: string): boolean {
	return ALLOWED_ORIGIN_SET.has(origin);
}

export function rejectDisallowedOrigin(req: { headers: { get(name: string): string | null } }): Response | null {
	const origin = req.headers.get('origin');
	if (origin && !originAllowed(origin)) {
		return json({ ok: false, error: 'Origen no permitido.' }, 403);
	}

	if (!origin) {
		const referer = req.headers.get('referer');
		if (referer) {
			try {
				const refererOrigin = new URL(referer).origin;
				if (!originAllowed(refererOrigin)) {
					return json({ ok: false, error: 'Origen no permitido.' }, 403);
				}
			} catch {
				return json({ ok: false, error: 'Origen no permitido.' }, 403);
			}
		}
	}

	const fetchSite = req.headers.get('sec-fetch-site');
	if (fetchSite === 'cross-site') {
		return json({ ok: false, error: 'Origen no permitido.' }, 403);
	}

	return null;
}

export async function readBoundedBody(
	req: BodySource,
	maxBytes = MAX_CONTACT_BODY_BYTES,
): Promise<{ ok: true; text: string } | { ok: false }> {
	const declared = req.headers.get('content-length');
	if (declared !== null && declared !== '') {
		const length = Number(declared);
		if (!Number.isFinite(length) || length < 0 || length > maxBytes) {
			return { ok: false };
		}
	}

	if (!req.body) {
		const text = req.text ? await req.text() : '';
		if (new TextEncoder().encode(text).byteLength > maxBytes) {
			return { ok: false };
		}
		return { ok: true, text };
	}

	const reader = req.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				try {
					await reader.cancel();
				} catch {
					/* ignore cancel errors */
				}
				return { ok: false };
			}
			chunks.push(value);
		}
	} finally {
		try {
			reader.releaseLock();
		} catch {
			/* ignore unlock errors */
		}
	}

	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return { ok: true, text: new TextDecoder('utf-8').decode(merged) };
}

export async function handleContactRequest(
	req: Request,
	env: ContactEnv = {},
): Promise<Response> {
	try {
		if (req.method !== 'POST') {
			return json({ ok: false, error: 'Método no permitido.' }, 405);
		}

		const originBlock = rejectDisallowedOrigin(req);
		if (originBlock) return originBlock;

		const bounded = await readBoundedBody(req);
		if (!bounded.ok) {
			return json({ ok: false, error: 'Solicitud demasiado grande.' }, 413);
		}

		const getApiKey = env.getApiKey ?? (() => process.env.RESEND_API_KEY);
		const getClientKey =
			env.getClientKey ??
			((request: Request) =>
				request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown');
		const now = env.now ?? Date.now;
		const sendEmail = env.sendEmail ?? sendResendEmail;
		const limiter = env.rateLimiter ?? contactRateLimiter;

		if (!limiter.allow(getClientKey(req), now())) {
			return json({ ok: false, error: 'Demasiadas solicitudes. Inténtalo de nuevo.' }, 429);
		}

		let raw: unknown;
		try {
			raw = JSON.parse(bounded.text);
		} catch {
			return json({ ok: false, error: 'Solicitud inválida.' }, 400);
		}

		const parsed = parseContactPayload(raw);
		if (!parsed.ok) {
			return json({ ok: false, error: parsed.error }, parsed.status);
		}

		if (parsed.value.website) {
			return json({ ok: true }, 200);
		}

		const apiKey = getApiKey();
		if (!apiKey) {
			return json(
				{ ok: false, error: 'El servicio de correo no está disponible. Inténtalo de nuevo.' },
				503,
			);
		}

		const email = composeResendEmail(parsed.value);
		const sent = await sendEmail(apiKey, email);
		if (!sent.ok) {
			console.error(
				'contact_send_failed',
				sanitizeForLog(parsed.value.division),
				sanitizeForLog(parsed.value.email),
			);
			return json({ ok: false, error: 'No se pudo enviar. Inténtalo de nuevo.' }, 503);
		}

		return json({ ok: true }, 200);
	} catch (error) {
		const name = error instanceof Error ? error.name : 'error';
		console.error('contact_handler_failed', sanitizeForLog(name));
		return json({ ok: false, error: 'No se pudo enviar. Inténtalo de nuevo.' }, 503);
	}
}
