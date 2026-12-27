/* Remolino denso del eclipse. Solo existe durante la transición. */

const VERT = `
attribute vec2 a_corner;
attribute float a_angle;
attribute float a_radius;
attribute float a_spin;
attribute float a_speed;
attribute float a_trail;
attribute float a_width;
attribute vec4 a_color;
uniform vec2 u_res;
uniform vec2 u_origin;
varying vec4 v_color;
varying float v_along;
void main() {
  float along = a_corner.x;
  float back = (1.0 - along) * a_trail;
  float ang = a_angle - a_spin * back;
  float rad = max(2.0, a_radius - a_speed * back);
  vec2 pos = u_origin + vec2(cos(ang), sin(ang)) * rad;
  vec2 tangent = vec2(-sin(ang) * rad * a_spin + cos(ang) * a_speed, cos(ang) * rad * a_spin + sin(ang) * a_speed);
  float len = length(tangent);
  vec2 n = len > 0.001 ? vec2(-tangent.y, tangent.x) / len : vec2(0.0, 1.0);
  float taper = mix(0.25, 1.0, along);
  vec2 p = pos + n * a_corner.y * a_width * taper;
  vec2 clip = vec2(p.x / u_res.x * 2.0 - 1.0, 1.0 - p.y / u_res.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  v_color = a_color;
  v_along = along;
}`;

const FRAG = `
precision mediump float;
varying vec4 v_color;
varying float v_along;
void main() {
  float head = smoothstep(0.0, 0.18, v_along);
  gl_FragColor = vec4(v_color.rgb, v_color.a * head);
}`;

function compile(gl, type, src) {
	const sh = gl.createShader(type);
	gl.shaderSource(sh, src);
	gl.compileShader(sh);
	if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
		throw new Error(gl.getShaderInfoLog(sh) || 'shader');
	}
	return sh;
}

function lerp(a, b, t) {
	return a + (b - a) * t;
}

function palette(t) {
	const stops = [
		[1.0, 0.86, 0.38],
		[1.0, 0.68, 0.18],
		[1.0, 0.46, 0.16],
		[0.98, 0.26, 0.22],
		[0.9, 0.24, 0.58],
		[0.6, 0.28, 0.96],
		[0.32, 0.4, 1.0],
		[0.28, 0.56, 1.0],
	];
	const x = Math.max(0, Math.min(0.999, t)) * (stops.length - 1);
	const i = Math.floor(x);
	const u = x - i;
	return [
		lerp(stops[i][0], stops[i + 1][0], u),
		lerp(stops[i][1], stops[i + 1][1], u),
		lerp(stops[i][2], stops[i + 1][2], u),
	];
}

function createGL(canvas) {
	const gl = canvas.getContext('webgl', {
		alpha: true,
		premultipliedAlpha: false,
		antialias: false,
		depth: false,
		stencil: false,
	});
	if (!gl) return null;
	const vs = compile(gl, gl.VERTEX_SHADER, VERT);
	const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
	const prog = gl.createProgram();
	gl.attachShader(prog, vs);
	gl.attachShader(prog, fs);
	gl.linkProgram(prog);
	if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
	gl.useProgram(prog);
	return {
		gl,
		loc: {
			corner: gl.getAttribLocation(prog, 'a_corner'),
			angle: gl.getAttribLocation(prog, 'a_angle'),
			radius: gl.getAttribLocation(prog, 'a_radius'),
			spin: gl.getAttribLocation(prog, 'a_spin'),
			speed: gl.getAttribLocation(prog, 'a_speed'),
			trail: gl.getAttribLocation(prog, 'a_trail'),
			width: gl.getAttribLocation(prog, 'a_width'),
			color: gl.getAttribLocation(prog, 'a_color'),
			res: gl.getUniformLocation(prog, 'u_res'),
			origin: gl.getUniformLocation(prog, 'u_origin'),
		},
	};
}

function viewportReach(origin) {
	return Math.max(
		Math.hypot(origin.x, origin.y),
		Math.hypot(window.innerWidth - origin.x, origin.y),
		Math.hypot(origin.x, window.innerHeight - origin.y),
		Math.hypot(window.innerWidth - origin.x, window.innerHeight - origin.y),
	);
}

function spawn(count, inward, maxR) {
	const parts = new Array(count);
	for (let i = 0; i < count; i++) {
		if (inward) {
			const radius = 36 + Math.pow(Math.random(), 0.72) * maxR * 0.96;
			const speed = -(Math.max(140, radius) / (1.08 + Math.random() * 0.34));
			const trailPx = 10 + Math.random() * 6;
			parts[i] = {
				angle: Math.random() * Math.PI * 2,
				radius,
				spin: -(3.1 + Math.random() * 2.2),
				speed,
				width: 0.9 + Math.random() * 0.7,
				trail: trailPx / Math.max(160, Math.abs(speed)),
				life: 1.38 + Math.random() * 0.32,
				age: -Math.random() * 0.1,
				hue: Math.random(),
			};
			continue;
		}
		/* Salida escalonada y con velocidades distintas: el frente no viaja
		   como un anillo hueco, y el remolino sigue lleno mientras cruza la página. */
		const radius = 3 + Math.random() * 14;
		const pace = 0.52 + Math.pow(Math.random(), 0.78) * 0.78;
		const speed = (maxR / 1.12) * pace;
		const trailPx = 11 + Math.random() * 7;
		parts[i] = {
			angle: Math.random() * Math.PI * 2,
			radius,
			spin: 4.6 + Math.random() * 3.1,
			speed,
			width: 0.9 + Math.random() * 0.7,
			trail: trailPx / Math.max(150, Math.abs(speed)),
			life: 2.05 + Math.random() * 0.38,
			age: -Math.pow(Math.random(), 0.7) * 0.58,
			hue: Math.random(),
		};
	}
	return parts;
}

export function playEclipseBurst({ origin, inward, duration = 1680 }) {
	const canvas = document.createElement('canvas');
	canvas.className = 'theme-burst';
	canvas.setAttribute('aria-hidden', 'true');
	document.body.appendChild(canvas);

	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	const resize = () => {
		canvas.width = Math.floor(window.innerWidth * dpr);
		canvas.height = Math.floor(window.innerHeight * dpr);
		canvas.style.width = `${window.innerWidth}px`;
		canvas.style.height = `${window.innerHeight}px`;
	};
	resize();

	const glow = document.createElement('canvas');
	glow.className = 'theme-burst';
	glow.setAttribute('aria-hidden', 'true');
	document.body.appendChild(glow);
	const glowCtx = glow.getContext('2d');
	const resizeGlow = () => {
		glow.width = Math.floor(window.innerWidth * dpr);
		glow.height = Math.floor(window.innerHeight * dpr);
		glow.style.width = `${window.innerWidth}px`;
		glow.style.height = `${window.innerHeight}px`;
	};
	resizeGlow();

	let gpu = null;
	try {
		gpu = createGL(canvas);
	} catch {
		gpu = null;
	}

	const maxR = viewportReach(origin) * 1.18;
	const count = window.innerWidth < 720 ? 11200 : 17800;
	const parts = spawn(count, inward, maxR);
	const start = performance.now();
	let stopped = false;

	const buffers = gpu
		? {
			corner: gpu.gl.createBuffer(),
			angle: gpu.gl.createBuffer(),
			radius: gpu.gl.createBuffer(),
			spin: gpu.gl.createBuffer(),
			speed: gpu.gl.createBuffer(),
			trail: gpu.gl.createBuffer(),
			width: gpu.gl.createBuffer(),
			color: gpu.gl.createBuffer(),
		}
		: null;

	const scratch = gpu
		? {
			corners: new Float32Array(count * 12),
			angle: new Float32Array(count * 6),
			radius: new Float32Array(count * 6),
			spin: new Float32Array(count * 6),
			speed: new Float32Array(count * 6),
			trail: new Float32Array(count * 6),
			width: new Float32Array(count * 6),
			color: new Float32Array(count * 24),
		}
		: null;

	if (gpu && buffers) {
		const { gl } = gpu;
		const alloc = (buf, bytes) => {
			gl.bindBuffer(gl.ARRAY_BUFFER, buf);
			gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
		};
		alloc(buffers.corner, count * 12 * 4);
		alloc(buffers.angle, count * 6 * 4);
		alloc(buffers.radius, count * 6 * 4);
		alloc(buffers.spin, count * 6 * 4);
		alloc(buffers.speed, count * 6 * 4);
		alloc(buffers.trail, count * 6 * 4);
		alloc(buffers.width, count * 6 * 4);
		alloc(buffers.color, count * 24 * 4);
	}

	function drawGL(fade) {
		const { gl, loc } = gpu;
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		if (inward) gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
		else gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

		const n = parts.length;
		const corners = scratch.corners;
		const angle = scratch.angle;
		const radius = scratch.radius;
		const spin = scratch.spin;
		const speed = scratch.speed;
		const trail = scratch.trail;
		const width = scratch.width;
		const color = scratch.color;
		const quad = [0, -1, 1, -1, 0, 1, 0, 1, 1, -1, 1, 1];

		for (let i = 0; i < n; i++) {
			const p = parts[i];
			const dist = p.radius / maxR;
			const rgb = palette(Math.min(1, dist * (inward ? 1.05 : 1.12) + p.hue * 0.04));
			const lifeFade = p.age < 0 ? 0 : Math.max(0, 1 - Math.min(1, p.age / p.life));
			const edge = inward ? 1 : Math.max(0, 1 - Math.max(0, dist - 1.02) / 0.22);
			const near = inward ? Math.min(1, Math.max(0, (p.radius - 10) / 64)) : 1;
			const alpha = Math.min(1, lifeFade * fade * edge * near * (inward ? 1.42 : 1.22));
			for (let v = 0; v < 6; v++) {
				const o = i * 12 + v * 2;
				corners[o] = quad[v * 2];
				corners[o + 1] = quad[v * 2 + 1];
				const s = i * 6 + v;
				angle[s] = p.angle;
				radius[s] = p.radius * dpr;
				spin[s] = p.spin;
				speed[s] = p.speed * dpr;
				trail[s] = p.trail;
				width[s] = p.width * dpr;
				const c = i * 24 + v * 4;
				color[c] = rgb[0];
				color[c + 1] = rgb[1];
				color[c + 2] = rgb[2];
				color[c + 3] = alpha;
			}
		}

		const bind = (buf, data, locId, size) => {
			gl.bindBuffer(gl.ARRAY_BUFFER, buf);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
			gl.enableVertexAttribArray(locId);
			gl.vertexAttribPointer(locId, size, gl.FLOAT, false, 0, 0);
		};
		bind(buffers.corner, corners, loc.corner, 2);
		bind(buffers.angle, angle, loc.angle, 1);
		bind(buffers.radius, radius, loc.radius, 1);
		bind(buffers.spin, spin, loc.spin, 1);
		bind(buffers.speed, speed, loc.speed, 1);
		bind(buffers.trail, trail, loc.trail, 1);
		bind(buffers.width, width, loc.width, 1);
		bind(buffers.color, color, loc.color, 4);
		gl.uniform2f(loc.res, canvas.width, canvas.height);
		gl.uniform2f(loc.origin, origin.x * dpr, origin.y * dpr);
		gl.drawArrays(gl.TRIANGLES, 0, n * 6);
	}

	function draw2d(fade) {
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
		ctx.globalCompositeOperation = inward ? 'source-over' : 'lighter';
		ctx.lineCap = 'round';
		for (const p of parts) {
			const dist = p.radius / maxR;
			const rgb = palette(Math.min(1, dist * (inward ? 1.05 : 1.12) + p.hue * 0.04));
			const lifeFade = p.age < 0 ? 0 : Math.max(0, 1 - Math.min(1, p.age / p.life));
			const edge = inward ? 1 : Math.max(0, 1 - Math.max(0, dist - 1.02) / 0.22);
			const near = inward ? Math.min(1, Math.max(0, (p.radius - 10) / 64)) : 1;
			const alpha = Math.min(1, lifeFade * fade * edge * near * (inward ? 1.42 : 1.22));
			if (alpha <= 0) continue;
			ctx.strokeStyle = `rgba(${(rgb[0] * 255) | 0},${(rgb[1] * 255) | 0},${(rgb[2] * 255) | 0},${alpha})`;
			ctx.lineWidth = p.width;
			ctx.beginPath();
			const steps = 7;
			for (let s = 0; s <= steps; s++) {
				const back = (1 - s / steps) * p.trail;
				const ang = p.angle - p.spin * back;
				const rad = Math.max(2, p.radius - p.speed * back);
				const x = origin.x + Math.cos(ang) * rad;
				const y = origin.y + Math.sin(ang) * rad;
				if (s === 0) ctx.moveTo(x, y);
				else ctx.lineTo(x, y);
			}
			ctx.stroke();
		}
	}

	return new Promise((resolve) => {
		let last = start;
		const tick = (now) => {
			if (stopped) return;
			const t = Math.min(1, (now - start) / duration);
			const fadeStart = inward ? 0.82 : 0.8;
			const fade = t < fadeStart ? Math.min(1, t / 0.06) : 1 - (t - fadeStart) / (1 - fadeStart);
			const dt = Math.min(0.048, Math.max(0.001, (now - last) / 1000));
			last = now;
			for (const p of parts) {
				p.age += dt;
				if (p.age < 0) continue;
				p.angle += p.spin * dt;
				p.radius += p.speed * dt * (inward ? 1.02 + t * 0.42 : 1);
				if (inward && (p.radius < 12 || p.age > p.life)) {
					p.age = p.life;
					p.radius = Math.max(4, p.radius);
				}
				if (!inward && (p.radius > maxR * 1.22 || p.age > p.life)) {
					p.age = p.life;
				}
			}
			if (gpu) drawGL(Math.max(0, fade));
			else draw2d(Math.max(0, fade));
			if (glowCtx) {
				glowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
				glowCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
				const glowLife = inward ? Math.max(0, 1 - t / 0.28) : Math.max(0, 1 - t / 0.2);
				if (glowLife > 0) {
					const radius = (inward ? 48 : 32) + t * (inward ? 16 : 42);
					const halo = glowCtx.createRadialGradient(origin.x, origin.y, 3, origin.x, origin.y, radius);
					halo.addColorStop(0, `rgba(255, 244, 200, ${0.42 * glowLife * fade})`);
					halo.addColorStop(0.4, `rgba(255, 196, 90, ${0.18 * glowLife * fade})`);
					halo.addColorStop(1, 'rgba(255, 170, 70, 0)');
					glowCtx.fillStyle = halo;
					glowCtx.beginPath();
					glowCtx.arc(origin.x, origin.y, radius, 0, Math.PI * 2);
					glowCtx.fill();
				}
			}

			if (t < 1) requestAnimationFrame(tick);
			else {
				stopped = true;
				canvas.remove();
				glow.remove();
				resolve();
			}
		};
		requestAnimationFrame(tick);
		window.addEventListener(
			'resize',
			() => {
				if (!stopped) {
					resize();
					resizeGlow();
				}
			},
			{ passive: true },
		);
	});
}
