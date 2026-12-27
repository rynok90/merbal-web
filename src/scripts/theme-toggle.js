/* Toggle de tema: eclipse, persistencia y respeto a movimiento reducido. */
(function () {
	const KEY = 'merbal-tema';
	const root = document.documentElement;
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const buttons = [...document.querySelectorAll('.theme-toggle')];
	if (!buttons.length) return;

	const CRATERS = [
		[0.3, 0.32, 0.16, 0.95],
		[0.54, 0.24, 0.1, 0.78],
		[0.42, 0.56, 0.13, 0.9],
		[0.68, 0.46, 0.085, 0.7],
		[0.22, 0.6, 0.075, 0.66],
		[0.6, 0.72, 0.068, 0.6],
		[0.38, 0.18, 0.055, 0.55],
		[0.74, 0.28, 0.048, 0.5],
		[0.32, 0.78, 0.05, 0.48],
		[0.56, 0.4, 0.042, 0.42],
		[0.48, 0.7, 0.038, 0.4],
		[0.7, 0.62, 0.034, 0.36],
		[0.26, 0.46, 0.032, 0.34],
		[0.62, 0.18, 0.03, 0.32],
		[0.78, 0.5, 0.028, 0.3],
		[0.4, 0.86, 0.026, 0.28],
	];

	const MARIA = [
		[0.34, 0.4, 0.28, 0.2, 0.42],
		[0.58, 0.58, 0.22, 0.16, 0.34],
		[0.46, 0.28, 0.18, 0.12, 0.28],
	];

	const STARS = [
		[0.18, 0.28],
		[0.32, 0.7],
		[0.46, 0.22],
		[0.58, 0.76],
		[0.7, 0.34],
		[0.24, 0.5],
		[0.78, 0.62],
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

	function fitCanvas(canvas) {
		const rect = canvas.getBoundingClientRect();
		const dpr = Math.min(window.devicePixelRatio || 1, 2);
		const w = Math.max(1, Math.round(rect.width * dpr));
		const h = Math.max(1, Math.round(rect.height * dpr));
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
		}
		return { ctx: canvas.getContext('2d'), w, h, dpr };
	}

	function drawMoon(ctx, x, y, r, eclipse) {
		ctx.save();
		ctx.beginPath();
		ctx.ellipse(x + r * 0.08, y + r * 0.18, r * 0.92, r * 0.28, 0, 0, Math.PI * 2);
		ctx.fillStyle = eclipse ? 'rgba(0,0,0,0.38)' : 'rgba(40,36,30,0.22)';
		ctx.fill();
		ctx.restore();

		ctx.save();
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.clip();

		const g = ctx.createRadialGradient(x + r * 0.46, y - r * 0.32, r * 0.02, x - r * 0.18, y + r * 0.14, r * 1.18);
		if (eclipse) {
			g.addColorStop(0, '#5c5852');
			g.addColorStop(0.22, '#2c2a28');
			g.addColorStop(0.58, '#141312');
			g.addColorStop(1, '#050504');
		} else {
			/* Plata más clara que el primer pase: en el control de 52 px el
			   terminador oscuro se comía el volumen. El limbo y la sombra
			   siguen marcando la esfera, como en el video de referencia. */
			g.addColorStop(0, '#ffffff');
			g.addColorStop(0.14, '#f6f2ea');
			g.addColorStop(0.34, '#ddd6cb');
			g.addColorStop(0.58, '#b3ada4');
			g.addColorStop(0.8, '#7c776f');
			g.addColorStop(1, '#4c4944');
		}
		ctx.fillStyle = g;
		ctx.fillRect(x - r, y - r, r * 2, r * 2);

		for (const [mx, my, mw, mh, depth] of MARIA) {
			ctx.beginPath();
			ctx.ellipse(x - r + mx * r * 2, y - r + my * r * 2, mw * r, mh * r, -0.4, 0, Math.PI * 2);
			ctx.fillStyle = eclipse ? `rgba(8,8,10,${0.5 * depth})` : `rgba(62,60,56,${0.5 * depth})`;
			ctx.fill();
		}

		for (const [cx, cy, cr, depth] of CRATERS) {
			const px = x - r + cx * r * 2;
			const py = y - r + cy * r * 2;
			const rr = cr * r;
			const lit = (px - x) / r;
			const cg = ctx.createRadialGradient(px - rr * 0.38, py - rr * 0.34, rr * 0.06, px + rr * 0.08, py + rr * 0.1, rr);
			if (eclipse) {
				cg.addColorStop(0, `rgba(150,146,138,${0.22 * depth})`);
				cg.addColorStop(0.5, `rgba(18,18,20,${0.42 * depth})`);
				cg.addColorStop(1, 'rgba(0,0,0,0.28)');
			} else {
				cg.addColorStop(0, `rgba(255,255,255,${0.34 * depth + Math.max(0, lit) * 0.14})`);
				cg.addColorStop(0.38, `rgba(128,124,118,${0.36 * depth})`);
				cg.addColorStop(1, `rgba(36,34,30,${0.68 * depth})`);
			}
			ctx.fillStyle = cg;
			ctx.beginPath();
			ctx.arc(px, py, rr, 0, Math.PI * 2);
			ctx.fill();
			ctx.beginPath();
			ctx.arc(px - rr * 0.12, py - rr * 0.1, rr * 0.92, 0.9, 2.5);
			ctx.strokeStyle = eclipse ? 'rgba(255,236,190,0.1)' : `rgba(255,255,255,${0.18 + Math.max(0, lit) * 0.16})`;
			ctx.lineWidth = Math.max(0.5, rr * 0.16);
			ctx.stroke();
		}

		const shade = ctx.createLinearGradient(x - r, y - r * 0.2, x + r, y + r * 0.15);
		if (eclipse) {
			shade.addColorStop(0, 'rgba(0,0,0,0.28)');
			shade.addColorStop(0.62, 'rgba(0,0,0,0.06)');
			shade.addColorStop(1, 'rgba(255,220,150,0.28)');
		} else {
			shade.addColorStop(0, 'rgba(18,16,14,0.5)');
			shade.addColorStop(0.28, 'rgba(22,20,18,0.16)');
			shade.addColorStop(0.58, 'rgba(255,255,255,0)');
			shade.addColorStop(1, 'rgba(255,232,176,0.55)');
		}
		ctx.fillStyle = shade;
		ctx.fillRect(x - r, y - r, r * 2, r * 2);

		if (!eclipse) {
			const spec = ctx.createRadialGradient(x + r * 0.36, y - r * 0.34, 0, x + r * 0.36, y - r * 0.34, r * 0.46);
			spec.addColorStop(0, 'rgba(255,255,255,0.58)');
			spec.addColorStop(1, 'rgba(255,255,255,0)');
			ctx.fillStyle = spec;
			ctx.fillRect(x - r, y - r, r * 2, r * 2);
		}

		const limb = ctx.createRadialGradient(x, y, r * 0.68, x, y, r);
		limb.addColorStop(0, 'rgba(0,0,0,0)');
		limb.addColorStop(1, eclipse ? 'rgba(0,0,0,0.55)' : 'rgba(28,26,24,0.38)');
		ctx.fillStyle = limb;
		ctx.fillRect(x - r, y - r, r * 2, r * 2);
		ctx.restore();

		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.strokeStyle = eclipse ? 'rgba(255,236,190,0.34)' : 'rgba(255,255,255,0.28)';
		ctx.lineWidth = Math.max(1, r * 0.045);
		ctx.stroke();
	}

	function drawSun(ctx, x, y, r, dim) {
		const glow = ctx.createRadialGradient(x, y, r * 0.15, x, y, r * 2.35);
		glow.addColorStop(0, `rgba(255, 248, 214, ${0.86 * (1 - dim)})`);
		glow.addColorStop(0.36, `rgba(255, 220, 120, ${0.46 * (1 - dim)})`);
		glow.addColorStop(0.7, `rgba(242, 186, 80, ${0.18 * (1 - dim)})`);
		glow.addColorStop(1, 'rgba(242, 186, 80, 0)');
		ctx.fillStyle = glow;
		ctx.beginPath();
		ctx.arc(x, y, r * 2.35, 0, Math.PI * 2);
		ctx.fill();

		const core = ctx.createRadialGradient(x - r * 0.18, y - r * 0.2, r * 0.08, x, y, r);
		core.addColorStop(0, '#fffdf2');
		core.addColorStop(0.35, '#ffe9a0');
		core.addColorStop(0.72, '#f6c85a');
		core.addColorStop(1, '#e8b03e');
		ctx.globalAlpha = 1 - dim * 0.96;
		ctx.fillStyle = core;
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();
		ctx.globalAlpha = 1;
	}

	function drawCorona(ctx, x, y, r, amount) {
		if (amount <= 0) return;
		ctx.save();
		ctx.globalCompositeOperation = 'lighter';
		const corona = ctx.createRadialGradient(x, y, r * 0.78, x, y, r * 1.72);
		corona.addColorStop(0, 'rgba(255, 248, 220, 0)');
		corona.addColorStop(0.34, `rgba(255, 248, 220, ${1 * amount})`);
		corona.addColorStop(0.56, `rgba(255, 214, 120, ${0.72 * amount})`);
		corona.addColorStop(1, 'rgba(233, 194, 122, 0)');
		ctx.fillStyle = corona;
		ctx.beginPath();
		ctx.arc(x, y, r * 1.72, 0, Math.PI * 2);
		ctx.fill();
		ctx.restore();

		ctx.beginPath();
		ctx.arc(x, y, r * 1.04, 0, Math.PI * 2);
		ctx.strokeStyle = `rgba(255, 248, 220, ${0.96 * amount})`;
		ctx.lineWidth = Math.max(1.4, r * 0.1);
		ctx.stroke();
	}

	function drawToggle(btn, progress) {
		const canvas = btn.querySelector('.theme-toggle-canvas');
		if (!canvas) return;
		const { ctx, w, h } = fitCanvas(canvas);
		ctx.clearRect(0, 0, w, h);
		const darkTrack = progress > 0.55;
		const radius = h / 2;
		ctx.save();
		ctx.beginPath();
		ctx.moveTo(radius, 0);
		ctx.arcTo(w, 0, w, h, radius);
		ctx.arcTo(w, h, 0, h, radius);
		ctx.arcTo(0, h, 0, 0, radius);
		ctx.arcTo(0, 0, w, 0, radius);
		ctx.closePath();
		ctx.clip();

		const track = ctx.createLinearGradient(0, 0, 0, h);
		if (darkTrack) {
			track.addColorStop(0, '#16181c');
			track.addColorStop(0.45, '#101214');
			track.addColorStop(1, '#0c0d0f');
		} else {
			track.addColorStop(0, '#eceae4');
			track.addColorStop(0.5, '#e4e0d8');
			track.addColorStop(1, '#d8d3c9');
		}
		ctx.fillStyle = track;
		ctx.fillRect(0, 0, w, h);

		const inset = ctx.createLinearGradient(0, 0, 0, h);
		inset.addColorStop(0, darkTrack ? 'rgba(0,0,0,0.78)' : 'rgba(14,17,22,0.34)');
		inset.addColorStop(0.32, 'rgba(0,0,0,0)');
		inset.addColorStop(0.74, 'rgba(0,0,0,0)');
		inset.addColorStop(1, darkTrack ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.7)');
		ctx.fillStyle = inset;
		ctx.fillRect(0, 0, w, h);

		if (darkTrack) {
			ctx.fillStyle = 'rgba(244,242,238,0.55)';
			for (const [sx, sy] of STARS) {
				ctx.beginPath();
				ctx.arc(sx * w, sy * h, Math.max(0.6, h * 0.018), 0, Math.PI * 2);
				ctx.fill();
			}
		}

		const moonR = h * 0.4;
		const sunR = h * 0.36;
		const left = moonR + h * 0.1;
		const right = w - sunR - h * 0.1;
		const moonX = left + (right - left) * progress;
		const cy = h / 2;
		const eclipse = Math.max(0, (progress - 0.52) / 0.48);

		drawSun(ctx, right, cy, sunR, eclipse);
		drawCorona(ctx, right, cy, Math.max(moonR, sunR), eclipse);
		drawMoon(ctx, moonX, cy, moonR, eclipse > 0.5);
		ctx.restore();

		ctx.beginPath();
		ctx.moveTo(radius, 0.5);
		ctx.arcTo(w - 0.5, 0.5, w - 0.5, h - 0.5, radius);
		ctx.arcTo(w - 0.5, h - 0.5, 0.5, h - 0.5, radius);
		ctx.arcTo(0.5, h - 0.5, 0.5, 0.5, radius);
		ctx.arcTo(0.5, 0.5, w - 0.5, 0.5, radius);
		ctx.closePath();
		ctx.strokeStyle = darkTrack ? 'rgba(244,242,238,0.2)' : 'rgba(14,17,22,0.16)';
		ctx.lineWidth = 1;
		ctx.stroke();
	}

	function spring(t) {
		const c1 = 1.42;
		const c3 = c1 + 1;
		return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
	}

	let busy = false;
	let progress = storedDark() || isDark() ? 1 : 0;
	const meta = document.querySelector('meta[name="theme-color"]');
	if (meta && !meta.dataset.light) meta.dataset.light = meta.getAttribute('content') || '#F7F6F3';

	buttons.forEach((btn) => {
		btn.setAttribute('aria-checked', progress ? 'true' : 'false');
		drawToggle(btn, progress);
	});

	function burstOrigin(btn) {
		const rect = btn.getBoundingClientRect();
		return {
			x: rect.left + rect.width * 0.72,
			y: rect.top + rect.height / 2,
		};
	}

	const particlesReady = import('./eclipse-particles.js').catch(() => null);

	async function runBurst(btn, inward) {
		try {
			const mod = await particlesReady;
			if (!mod) return;
			await mod.playEclipseBurst({ origin: burstOrigin(btn), inward, duration: inward ? 1720 : 2380 });
		} catch {
			/* la transición de color ya cubre el cambio de tema */
		}
	}

	function animateTo(nextDark, btn) {
		const from = progress;
		const to = nextDark ? 1 : 0;
		const start = performance.now();
		const dur = 560;
		return new Promise((resolve) => {
			const tick = (now) => {
				const t = Math.min(1, (now - start) / dur);
				progress = from + (to - from) * spring(t);
				buttons.forEach((b) => drawToggle(b, Math.max(0, Math.min(1.04, progress))));
				if (t < 1) requestAnimationFrame(tick);
				else {
					progress = to;
					buttons.forEach((b) => drawToggle(b, progress));
					resolve();
				}
			};
			requestAnimationFrame(tick);
		});
	}

	async function toggle(btn) {
		if (busy) return;
		busy = true;
		const nextDark = !isDark();
		if (reduced) {
			root.classList.add('theme-fade');
			setTheme(nextDark);
			progress = nextDark ? 1 : 0;
			buttons.forEach((b) => drawToggle(b, progress));
			window.setTimeout(() => root.classList.remove('theme-fade'), 180);
			busy = false;
			return;
		}
		const burst = new Promise((resolve) => {
			window.setTimeout(() => {
				runBurst(btn, !nextDark).then(resolve);
			}, nextDark ? 340 : 40);
		});
		const moon = animateTo(nextDark, btn);
		/* El tema cambia cuando el remolino ya cubre la página: al oscurecer,
		   después de que las partículas cruzan el viewport; al aclarar, mientras
		   el remolino de regreso todavía tapa el fondo. */
		window.setTimeout(() => {
			root.classList.add('theme-fade');
			setTheme(nextDark);
			window.setTimeout(() => root.classList.remove('theme-fade'), 360);
		}, nextDark ? 1480 : 400);
		await moon;
		await burst;
		busy = false;
	}

	buttons.forEach((btn) => {
		btn.addEventListener('click', () => toggle(btn));
	});

	window.addEventListener('resize', () => {
		buttons.forEach((btn) => drawToggle(btn, progress));
	});

})();
