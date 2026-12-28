/* Toggle de tema: luna con textura, eclipse y una sola línea de tiempo. */
(function () {
	const KEY = 'merbal-tema';
	const root = document.documentElement;
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const buttons = [...document.querySelectorAll('.theme-toggle')];
	if (!buttons.length) return;

	/* Textura lunar: NASA SVS / LRO, CGI Moon Kit, lroc_color_2k.jpg.
	   Dominio público (obra del gobierno de EE. UU.).
	   https://science.nasa.gov/svs/cgi-moon-kit/
	   Servida desde /home/toggle/luna-textura.webp */
	const MOON_SRC = '/home/toggle/luna-textura.webp';
	const MOON_FALLBACK = '/home/toggle/luna-textura.png';
	const PAD = 12;
	const DARK_MS = 2400;
	const LIGHT_MS = 1600;
	const STARS = [
		[0.17, 0.32, 0.6],
		[0.29, 0.66, 0.4],
		[0.13, 0.7, 0.3],
	];

	function storedDark() {
		try {
			return localStorage.getItem(KEY) === 'oscuro';
		} catch {
			return false;
		}
	}

	function isDark() {
		return root.getAttribute('data-theme') === 'dark';
	}

	function setTheme(dark) {
		if (dark) root.setAttribute('data-theme', 'dark');
		else root.removeAttribute('data-theme');
		root.style.colorScheme = dark ? 'dark' : 'light';
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute('content', dark ? '#111315' : meta.dataset.light || meta.getAttribute('content') || '#F7F6F3');
		try {
			localStorage.setItem(KEY, dark ? 'oscuro' : 'claro');
		} catch {}
		buttons.forEach((btn) => {
			btn.setAttribute('aria-checked', dark ? 'true' : 'false');
		});
		const header = document.querySelector('.site-header');
		if (header && dark) header.classList.add('is-dark');
		if (header && !dark) {
			const band = document.getElementById('seguridad-red');
			if (!band) header.classList.remove('is-dark');
			else {
				const r = band.getBoundingClientRect();
				header.classList.toggle('is-dark', r.top < 48 && r.bottom > 48);
			}
		}
	}

	function bezier(x1, y1, x2, y2) {
		return function (t) {
			const x = Math.max(0, Math.min(1, t));
			let u = x;
			for (let i = 0; i < 6; i++) {
				const cx = 3 * x1;
				const bx = 3 * (x2 - x1) - cx;
				const ax = 1 - cx - bx;
				const dx = ((ax * u + bx) * u + cx) * u - x;
				const d = (3 * ax * u + 2 * bx) * u + cx;
				if (Math.abs(d) < 1e-5) break;
				u -= dx / d;
			}
			const cy = 3 * y1;
			const by = 3 * (y2 - y1) - cy;
			const ay = 1 - cy - by;
			return ((ay * u + by) * u + cy) * u;
		};
	}

	const easeMoonDark = bezier(0.5, 0, 0.2, 1);
	const easeMoonLight = bezier(0.3, 0, 0.2, 1);
	const easeFadeDark = bezier(0.4, 0, 0.2, 1);
	const easeFadeLight = bezier(0.3, 0, 0.3, 1);

	function span(elapsed, start, end) {
		if (elapsed <= start) return 0;
		if (elapsed >= end) return 1;
		return (elapsed - start) / (end - start);
	}

	function smoothstep(e0, e1, x) {
		const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
		return t * t * (3 - 2 * t);
	}

	let moonImage = null;
	let litMoon = null;
	let eclipseMoon = null;
	const moonLoader = new Image();
	moonLoader.decoding = 'async';
	moonLoader.onload = () => {
		moonImage = moonLoader;
		litMoon = shadeMoonTexture(moonLoader, 0);
		eclipseMoon = shadeMoonTexture(moonLoader, 1);
		buttons.forEach((btn) => drawToggle(btn, view));
	};
	moonLoader.onerror = () => {
		moonLoader.onerror = null;
		moonLoader.src = MOON_FALLBACK;
	};
	moonLoader.src = MOON_SRC;

	function shadeMoonTexture(img, eclipse) {
		const size = 256;
		const tex = Math.round(size * 1.04);
		const canvas = document.createElement('canvas');
		canvas.width = size;
		canvas.height = size;
		const sctx = canvas.getContext('2d', { willReadFrequently: true });
		sctx.imageSmoothingEnabled = true;
		sctx.imageSmoothingQuality = 'medium';
		const inset = (tex - size) / 2;
		sctx.drawImage(img, -inset, -inset, tex, tex);
		const image = sctx.getImageData(0, 0, size, size);
		const px = image.data;
		const cx = (size - 1) / 2;
		const cy = (size - 1) / 2;
		const radius = size / 2;
		for (let py = 0; py < size; py++) {
			for (let pxI = 0; pxI < size; pxI++) {
				const i = (py * size + pxI) * 4;
				const nx = (pxI - cx) / radius;
				const ny = (py - cy) / radius;
				const rr = nx * nx + ny * ny;
				if (rr > 1.02) {
					px[i + 3] = 0;
					continue;
				}
				const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, rr)));
				const ar = px[i] / 255;
				const ag = px[i + 1] / 255;
				const ab = px[i + 2] / 255;
				let rC;
				let gC;
				let bC;
				if (eclipse >= 0.999) {
					const bright = 0.09 + 0.08 * nz;
					rC = ar * bright * 0.94;
					gC = ag * bright * 0.97;
					bC = ab * bright * 1.08;
				} else {
					const softR = 0.72 + (ar - 0.72) * 0.6;
					const softG = 0.72 + (ag - 0.72) * 0.6;
					const softB = 0.72 + (ab - 0.72) * 0.6;
					const base = 0.8 + 0.14 * Math.pow(nz, 0.6);
					let lit = smoothstep(0.38, 0.82, nx * 0.95 - ny * 0.08 + nz * 0.22);
					lit *= 1 - eclipse;
					const warmR = Math.min(1, softR * 1.15 * 1.0 + 0.24);
					const warmG = Math.min(1, softG * 1.15 * 0.94 + 0.24);
					const warmB = Math.min(1, softB * 1.15 * 0.84 + 0.24);
					rC = softR * base * (1 - lit) + warmR * lit;
					gC = softG * base * (1 - lit) + warmG * lit;
					bC = softB * base * (1 - lit) + warmB * lit;
					if (eclipse > 0) {
						const bright = 0.09 + 0.08 * nz;
						rC = rC * (1 - eclipse) + ar * bright * 0.94 * eclipse;
						gC = gC * (1 - eclipse) + ag * bright * 0.97 * eclipse;
						bC = bC * (1 - eclipse) + ab * bright * 1.08 * eclipse;
					}
				}
				const edge = Math.max(0, Math.min(1, (1.02 - Math.sqrt(rr)) * radius));
				px[i] = Math.round(Math.max(0, Math.min(1, rC)) * 255);
				px[i + 1] = Math.round(Math.max(0, Math.min(1, gC)) * 255);
				px[i + 2] = Math.round(Math.max(0, Math.min(1, bC)) * 255);
				px[i + 3] = Math.round(edge * 255);
			}
		}
		sctx.putImageData(image, 0, 0);
		return canvas;
	}

	function shadeMoon(target, x, y, r, eclipse) {
		if (!litMoon || !eclipseMoon) {
			target.fillStyle = eclipse > 0.6 ? '#1a1918' : '#b7b4ae';
			target.beginPath();
			target.arc(x, y, r, 0, Math.PI * 2);
			target.fill();
			return;
		}
		target.save();
		target.beginPath();
		target.arc(x, y, r, 0, Math.PI * 2);
		target.clip();
		target.drawImage(litMoon, x - r, y - r, r * 2, r * 2);
		if (eclipse > 0.01) {
			target.globalAlpha = Math.min(1, eclipse);
			target.drawImage(eclipseMoon, x - r, y - r, r * 2, r * 2);
		}
		target.restore();
	}

	function drawTrack(ctx, x, y, w, h, dark) {
		const mix = Math.max(0, Math.min(1, dark));
		const r = h / 2;
		ctx.save();
		ctx.beginPath();
		ctx.moveTo(x + r, y);
		ctx.arcTo(x + w, y, x + w, y + h, r);
		ctx.arcTo(x + w, y + h, x, y + h, r);
		ctx.arcTo(x, y + h, x, y, r);
		ctx.arcTo(x, y, x + w, y, r);
		ctx.closePath();
		ctx.clip();
		if (mix < 1) {
			const track = ctx.createLinearGradient(x, y, x + w, y);
			track.addColorStop(0, '#E8E6E3');
			track.addColorStop(1, '#FDF6EA');
			ctx.fillStyle = track;
			ctx.fillRect(x, y, w, h);
			const inset = ctx.createRadialGradient(x + w * 0.18, y + h * 0.15, h * 0.1, x + w * 0.2, y, h * 0.9);
			inset.addColorStop(0, 'rgba(138, 131, 122, 0.22)');
			inset.addColorStop(1, 'rgba(138, 131, 122, 0)');
			ctx.fillStyle = inset;
			ctx.fillRect(x, y, w, h);
			const lip = ctx.createLinearGradient(x, y + h * 0.55, x, y + h);
			lip.addColorStop(0, 'rgba(255, 255, 255, 0)');
			lip.addColorStop(1, 'rgba(255, 255, 255, 0.8)');
			ctx.fillStyle = lip;
			ctx.fillRect(x, y, w, h);
		}
		if (mix > 0) {
			ctx.globalAlpha = mix;
			ctx.fillStyle = '#0C0D10';
			ctx.fillRect(x, y, w, h);
			const inset = ctx.createLinearGradient(x, y, x, y + h * 0.28);
			inset.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
			inset.addColorStop(1, 'rgba(0, 0, 0, 0)');
			ctx.fillStyle = inset;
			ctx.fillRect(x, y, w, h);
			const lip = ctx.createLinearGradient(x, y + h * 0.55, x, y + h);
			lip.addColorStop(0, 'rgba(244, 242, 238, 0)');
			lip.addColorStop(1, 'rgba(244, 242, 238, 0.08)');
			ctx.fillStyle = lip;
			ctx.fillRect(x, y, w, h);
			for (const [sx, sy, sa] of STARS) {
				const g = ctx.createRadialGradient(x + sx * w, y + sy * h, 0, x + sx * w, y + sy * h, 0.9);
				g.addColorStop(0, `rgba(244, 242, 238, ${sa})`);
				g.addColorStop(1, 'rgba(244, 242, 238, 0)');
				ctx.fillStyle = g;
				ctx.beginPath();
				ctx.arc(x + sx * w, y + sy * h, 0.9, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.globalAlpha = 1;
		}
		ctx.restore();
	}

	function drawSun(ctx, x, y, moonR, sunR, amber, alpha) {
		if (alpha <= 0.01) return;
		ctx.save();
		ctx.globalAlpha = alpha;
		const bloom = ctx.createRadialGradient(x, y, sunR * 0.7, x, y, sunR + moonR * 1.8);
		bloom.addColorStop(0, 'rgba(255, 231, 160, 0.32)');
		bloom.addColorStop(1, 'rgba(255, 231, 160, 0)');
		ctx.fillStyle = bloom;
		ctx.beginPath();
		ctx.arc(x, y, sunR + moonR * 1.8, 0, Math.PI * 2);
		ctx.fill();

		const halo = ctx.createRadialGradient(x, y, sunR * 0.4, x, y, sunR + moonR * 0.8);
		halo.addColorStop(0, 'rgba(255, 240, 184, 0.5)');
		halo.addColorStop(1, 'rgba(255, 240, 184, 0)');
		ctx.fillStyle = halo;
		ctx.beginPath();
		ctx.arc(x, y, sunR + moonR * 0.8, 0, Math.PI * 2);
		ctx.fill();

		const core = amber > 0.02 ? mixHex('#FFFDF3', '#E8893A', amber) : '#FFFDF3';
		const mid = amber > 0.02 ? mixHex('#FFF6C4', '#E8893A', amber * 0.85) : '#FFF6C4';
		const body = ctx.createRadialGradient(x, y, 0, x, y, sunR * 1.04);
		body.addColorStop(0, core);
		body.addColorStop(0.6, core);
		body.addColorStop(0.93, mid);
		body.addColorStop(1, 'rgba(255, 246, 196, 0)');
		ctx.fillStyle = body;
		ctx.beginPath();
		ctx.arc(x, y, sunR * 1.04, 0, Math.PI * 2);
		ctx.fill();

		ctx.beginPath();
		ctx.arc(x, y, sunR * 0.97, 0, Math.PI * 2);
		ctx.strokeStyle = amber > 0.02 ? `rgba(232, 137, 58, ${0.35 * (1 - amber * 0.3)})` : 'rgba(251, 227, 138, 0.35)';
		ctx.lineWidth = Math.max(0.8, sunR * 0.08);
		ctx.stroke();
		ctx.restore();
	}

	function mixHex(a, b, t) {
		const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
		const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
		const c = pa.map((v, i) => Math.round(v + (pb[i] - v) * t));
		return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
	}

	function drawCorona(ctx, x, y, r, amount, peak) {
		if (amount <= 0.01) return;
		const ring = (0.85 + 0.15 * peak) * amount;
		const glowA = (0.3 + 0.2 * peak) * amount;
		const glow = ctx.createRadialGradient(x, y, r * 0.98, x, y, r * 1.32);
		glow.addColorStop(0, 'rgba(243, 237, 226, 0)');
		glow.addColorStop(0.18, `rgba(243, 237, 226, ${glowA})`);
		glow.addColorStop(1, 'rgba(243, 237, 226, 0)');
		ctx.fillStyle = glow;
		ctx.beginPath();
		ctx.arc(x, y, r * 1.32, 0, Math.PI * 2);
		ctx.fill();

		ctx.beginPath();
		ctx.arc(x, y, r + 0.25, 0, Math.PI * 2);
		ctx.strokeStyle = `rgba(255, 251, 242, ${ring})`;
		ctx.lineWidth = 0.6;
		ctx.stroke();
	}

	function fitCanvas(canvas) {
		const rect = canvas.getBoundingClientRect();
		const dpr = Math.max(2, Math.min(window.devicePixelRatio || 1, 2));
		const w = Math.max(1, Math.round(rect.width * dpr));
		const h = Math.max(1, Math.round(rect.height * dpr));
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
		}
		const ctx = canvas.getContext('2d');
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.imageSmoothingEnabled = true;
		ctx.imageSmoothingQuality = 'medium';
		return { ctx, w: rect.width, h: rect.height, dpr };
	}

	function drawToggle(btn, state) {
		const canvas = btn.querySelector('.theme-toggle-canvas');
		if (!canvas) return;
		const { ctx, w, h, dpr } = fitCanvas(canvas);
		ctx.clearRect(0, 0, w, h);
		const trackW = w - PAD * 2;
		const trackH = h - PAD * 2;
		const trackMix = typeof state.trackDark === 'number' ? state.trackDark : state.trackDark ? 1 : 0;
		drawTrack(ctx, PAD, PAD, trackW, trackH, trackMix);

		const margin = trackH * 0.07;
		const moonR = (trackH - margin * 2) / 2;
		const sunR = moonR * 0.94;
		const left = PAD + margin + moonR;
		const right = PAD + trackW - margin - moonR;
		const moonX = left + (right - left) * state.moon;
		const sunX = right;
		const cy = PAD + trackH / 2;

		if (trackMix < 1 || state.sunAlpha > 0.01) {
			if (trackMix < 1) {
				const sh = ctx.createRadialGradient(moonX - moonR * 0.12, cy + moonR * 0.06, moonR * 0.7, moonX - moonR * 0.12, cy + moonR * 0.06, moonR * 1.25);
				sh.addColorStop(0, `rgba(94, 90, 85, ${0.25 * (1 - trackMix)})`);
				sh.addColorStop(1, 'rgba(94, 90, 85, 0)');
				ctx.fillStyle = sh;
				ctx.beginPath();
				ctx.arc(moonX - moonR * 0.12, cy + moonR * 0.06, moonR * 1.25, 0, Math.PI * 2);
				ctx.fill();
			}
			drawSun(ctx, sunX, cy, moonR, sunR, state.amber, state.sunAlpha);
		}
		shadeMoon(ctx, moonX, cy, moonR, state.eclipse);
		drawCorona(ctx, moonX, cy, moonR, state.corona, state.coronaPeak);
	}

	const view = {
		moon: storedDark() || isDark() ? 1 : 0,
		eclipse: storedDark() || isDark() ? 1 : 0,
		corona: storedDark() || isDark() ? 1 : 0,
		coronaPeak: 0,
		amber: 0,
		sunAlpha: storedDark() || isDark() ? 0 : 1,
		trackDark: storedDark() || isDark() ? 1 : 0,
	};

	const meta = document.querySelector('meta[name="theme-color"]');
	if (meta && !meta.dataset.light) meta.dataset.light = meta.getAttribute('content') || '#F7F6F3';
	buttons.forEach((btn) => {
		btn.setAttribute('aria-checked', view.moon ? 'true' : 'false');
		drawToggle(btn, view);
	});

	function burstOrigin(btn, moon) {
		const canvas = btn.querySelector('.theme-toggle-canvas');
		const rect = (canvas || btn).getBoundingClientRect();
		const trackW = rect.width - PAD * 2;
		const trackH = rect.height - PAD * 2;
		const margin = trackH * 0.07;
		const moonR = (trackH - margin * 2) / 2;
		const left = rect.left + PAD + margin + moonR;
		const right = rect.left + PAD + trackW - margin - moonR;
		return {
			x: left + (right - left) * moon,
			y: rect.top + rect.height / 2,
		};
	}

	const particlesReady = import('./eclipse-particles.js').catch(() => null);

	let veilAmount = 0;
	function setVeil(amount) {
		veilAmount = Math.max(0, Math.min(0.35, amount));
		root.style.setProperty('--tema-velo', veilAmount.toFixed(4));
	}

	function lin(c) {
		return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
	}

	function relLum(rgb) {
		return 0.2126 * lin(rgb[0] / 255) + 0.7152 * lin(rgb[1] / 255) + 0.0722 * lin(rgb[2] / 255);
	}

	function contrast(a, b) {
		const l1 = relLum(a);
		const l2 = relLum(b);
		const hi = Math.max(l1, l2);
		const lo = Math.min(l1, l2);
		return (hi + 0.05) / (lo + 0.05);
	}

	function veiledBg(p) {
		const light = [0xf7, 0xf6, 0xf3];
		const dark = [0x11, 0x13, 0x15];
		const veil = [0x5a, 0x5f, 0x80];
		return light.map((v, i) => {
			const base = v + (dark[i] - v) * p;
			return base + (veil[i] - base) * veilAmount;
		});
	}

	function setProgress(p) {
		const t = Math.max(0, Math.min(1, p));
		root.style.setProperty('--tema-p', t.toFixed(4));
		const bg = veiledBg(t);
		const darkScore = Math.min(contrast([0x0e, 0x11, 0x16], bg), contrast([0x2a, 0x29, 0x26], bg));
		const lightScore = Math.min(contrast([0xf4, 0xf2, 0xee], bg), contrast([0xd6, 0xd2, 0xcb], bg));
		const lightText = lightScore >= darkScore;
		/* El muted de reposo no llega a 3:1 sobre el gris medio del fundido.
		   En ese tramo corto se usa el ink-2 del mismo lado, que sí contrasta. */
		const muted = lightText ? [0xa8, 0xa4, 0x9c] : [0x6a, 0x67, 0x62];
		const mutedSafe = contrast(muted, bg) >= 3.1 ? muted : lightText ? [0xd6, 0xd2, 0xcb] : [0x2a, 0x29, 0x26];
		root.style.setProperty('--tema-texto', lightText ? '#F4F2EE' : '#0E1116');
		root.style.setProperty('--tema-texto-2', lightText ? '#D6D2CB' : '#2A2926');
		root.style.setProperty('--tema-muted', `#${mutedSafe.map((v) => v.toString(16).padStart(2, '0')).join('')}`);
		root.style.setProperty('--tema-fondo-texto', lightText ? '#111315' : '#F7F6F3');
	}

	function beginAnim(p) {
		root.classList.add('theme-anim');
		setProgress(p);
	}

	function endAnim() {
		root.classList.remove('theme-anim');
		root.style.removeProperty('--tema-p');
		root.style.removeProperty('--tema-texto');
		root.style.removeProperty('--tema-texto-2');
		root.style.removeProperty('--tema-muted');
		root.style.removeProperty('--tema-fondo-texto');
		root.style.removeProperty('--tema-velo');
		veilAmount = 0;
	}

	function beginFade(ms, ease) {
		root.style.setProperty('--theme-fade', `${ms}ms`);
		root.style.setProperty('--theme-fade-ease', ease);
		root.classList.add('theme-fade');
	}

	function endFade(ms) {
		window.setTimeout(() => root.classList.remove('theme-fade'), ms + 40);
	}

	let busy = false;

	function paint() {
		buttons.forEach((btn) => drawToggle(btn, view));
	}

	async function toggle(btn) {
		if (busy) return;
		busy = true;
		const nextDark = !isDark();
		if (reduced) {
			const from = nextDark ? 0 : 1;
			const to = nextDark ? 1 : 0;
			beginAnim(from);
			setTheme(nextDark);
			view.moon = nextDark ? 1 : 0;
			view.eclipse = nextDark ? 1 : 0;
			view.corona = nextDark ? 1 : 0;
			view.coronaPeak = 0;
			view.amber = 0;
			view.sunAlpha = nextDark ? 0 : 1;
			view.trackDark = nextDark ? 1 : 0;
			paint();
			const start = performance.now();
			await new Promise((resolve) => {
				const tick = (now) => {
					const u = Math.min(1, (now - start) / 180);
					setProgress(from + (to - from) * u);
					if (u < 1) requestAnimationFrame(tick);
					else resolve();
				};
				requestAnimationFrame(tick);
			});
			endAnim();
			busy = false;
			return;
		}

		const total = nextDark ? DARK_MS : LIGHT_MS;
		let burst = null;
		let themed = false;
		const start = performance.now();
		const mod = await particlesReady;
		const originMoon = nextDark ? 1 : 1;

		await new Promise((resolve) => {
			const tick = (now) => {
				const elapsed = now - start;
				if (nextDark) {
					view.moon = easeMoonDark(span(elapsed, 0, 550));
					view.eclipse = span(elapsed, 250, 550);
					view.corona = span(elapsed, 450, 650);
					view.coronaPeak = elapsed < 900 ? span(elapsed, 450, 650) : 1 - span(elapsed, 900, 2400);
					view.amber = span(elapsed, 250, 550);
					view.sunAlpha = 1 - span(elapsed, 400, 550);
					const fade = easeFadeDark(span(elapsed, 100, 650));
					view.trackDark = fade;
					setVeil(fade > 0 && fade < 1 ? 0.35 * Math.sin(Math.PI * fade) : 0);
					if (elapsed >= 100) {
						if (!themed) {
							themed = true;
							beginAnim(0);
						}
						setProgress(fade);
					}
					if (mod && !burst && elapsed >= 400) {
						try {
							burst = mod.createEclipseBurst({
								origin: burstOrigin(btn, originMoon),
								inward: false,
							});
						} catch {
							burst = null;
						}
					}
					if (burst) burst.frame(elapsed - 400, 2000, false);
				} else {
					const early = span(elapsed, 0, 300) * 0.2;
					const rest = easeMoonLight(span(elapsed, 300, 850));
					view.moon = elapsed < 300 ? 1 - early : 0.8 * (1 - rest);
					view.corona = 1 - span(elapsed, 0, 150);
					view.coronaPeak = 0;
					view.eclipse = 1 - span(elapsed, 300, 850);
					view.amber = elapsed < 400 ? 1 : 1 - span(elapsed, 400, 1000);
					view.sunAlpha = span(elapsed, 0, 150);
					const fade = easeFadeLight(span(elapsed, 250, 1450));
					view.trackDark = 1 - fade;
					setVeil(fade > 0 && fade < 1 ? 0.35 * Math.sin(Math.PI * fade) : 0);
					if (!themed) {
						themed = true;
						beginAnim(1);
					}
					if (elapsed >= 250) setProgress(1 - fade);
					if (mod && !burst && elapsed >= 100) {
						try {
							burst = mod.createEclipseBurst({
								origin: burstOrigin(btn, 1),
								inward: true,
							});
						} catch {
							burst = null;
						}
					}
					if (burst) burst.frame(elapsed - 100, 1200, elapsed >= 420);
				}
				paint();
				if (elapsed < total) requestAnimationFrame(tick);
				else {
					view.moon = nextDark ? 1 : 0;
					view.eclipse = nextDark ? 1 : 0;
					view.corona = nextDark ? 1 : 0;
					view.coronaPeak = 0;
					view.amber = 0;
					view.sunAlpha = nextDark ? 0 : 1;
					view.trackDark = nextDark ? 1 : 0;
					setVeil(0);
					setTheme(nextDark);
					endAnim();
					paint();
					if (burst) burst.stop();
					resolve();
				}
			};
			requestAnimationFrame(tick);
		});
		busy = false;
	}

	buttons.forEach((btn) => {
		btn.addEventListener('click', () => toggle(btn));
	});

	window.addEventListener('resize', paint);
})();
