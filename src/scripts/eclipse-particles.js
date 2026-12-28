/* Chispas finas y curvas del eclipse. Un solo contexto WebGL, reutilizado.
   El movimiento vive en el shader: la CPU solo actualiza el tiempo. */

const SEGMENTS = 6;

const VERT = `
precision mediump float;
attribute vec2 a_corner;
attribute float a_angle;
attribute float a_radius;
attribute float a_spin;
attribute float a_speed;
attribute float a_delay;
attribute float a_life;
attribute float a_width;
attribute float a_len;
attribute float a_hue;
uniform vec2 u_res;
uniform vec2 u_origin;
uniform float u_time;
uniform float u_maxR;
uniform float u_inward;
uniform float u_dpr;
uniform float u_span;
varying float v_along;
varying float v_side;
varying float v_alpha;
varying vec3 v_color;

vec3 darkPalette(float t) {
  vec3 c0 = vec3(1.0, 0.835, 0.541);
  vec3 c1 = vec3(0.961, 0.604, 0.353);
  vec3 c2 = vec3(0.941, 0.416, 0.494);
  vec3 c3 = vec3(0.851, 0.341, 0.659);
  vec3 c4 = vec3(0.604, 0.420, 0.878);
  vec3 c5 = vec3(0.431, 0.471, 0.847);
  float x = clamp(t, 0.0, 0.999) * 5.0;
  float i = floor(x);
  float u = x - i;
  if (i < 0.5) return mix(c0, c1, u);
  if (i < 1.5) return mix(c1, c2, u);
  if (i < 2.5) return mix(c2, c3, u);
  if (i < 3.5) return mix(c3, c4, u);
  return mix(c4, c5, u);
}

vec3 lightPalette(float hue, float near) {
  vec3 orange = vec3(0.949, 0.651, 0.353);
  vec3 pink = vec3(0.957, 0.604, 0.690);
  vec3 lilac = vec3(0.725, 0.651, 0.941);
  vec3 gold = vec3(1.0, 0.851, 0.627);
  vec3 base = hue < 0.34 ? orange : (hue < 0.67 ? pink : lilac);
  return mix(base, gold, near * 0.45);
}

void main() {
  float age = u_time - a_delay;
  float alive = step(0.0, age) * (1.0 - step(a_life, age));
  float along = a_corner.x;
  float travel = max(0.0, age);
  float uLife = clamp(travel / max(0.001, a_life), 0.0, 1.0);
  float ease = u_inward > 0.5 ? uLife : 1.0 - pow(1.0 - uLife, 3.0);
  float radNow = a_radius + a_speed * a_life * ease;
  float speedNow = length(vec2(a_spin * max(8.0, radNow), a_speed * a_life * (u_inward > 0.5 ? 1.0 : 3.0 * pow(1.0 - uLife, 2.0))));
  float back = (1.0 - along) * (a_len / max(28.0, speedNow));
  float ageT = max(0.0, age - back);
  float uT = clamp(ageT / max(0.001, a_life), 0.0, 1.0);
  float easeT = u_inward > 0.5 ? uT : 1.0 - pow(1.0 - uT, 3.0);
  float ang = a_angle + a_spin * ageT;
  float rad = max(2.0, a_radius + a_speed * a_life * easeT);
  vec2 origin = u_origin * u_dpr;
  vec2 pos = origin + vec2(cos(ang), sin(ang)) * rad * u_dpr;
  float ang2 = ang + a_spin * 0.012;
  float rad2 = max(2.0, rad + a_speed * a_life * 0.02);
  vec2 pos2 = origin + vec2(cos(ang2), sin(ang2)) * rad2 * u_dpr;
  vec2 tangent = pos2 - pos;
  float len = length(tangent);
  vec2 n = len > 0.001 ? vec2(-tangent.y, tangent.x) / len : vec2(0.0, 1.0);
  float taper = mix(0.42, 1.0, along);
  vec2 p = pos + n * a_corner.y * a_width * u_dpr * taper;
  vec2 clip = vec2(p.x / u_res.x * 2.0 - 1.0, 1.0 - p.y / u_res.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);

  float dist = rad / max(1.0, u_maxR);
  float lifeFade = alive * (1.0 - smoothstep(0.78, 1.0, age / max(0.001, a_life)));
  float near = u_inward > 0.5 ? smoothstep(4.0, 14.0, rad) : 1.0;
  float far = 1.0 - smoothstep(0.82, 1.05, dist);
  float density = u_inward > 0.5 ? mix(1.0, 0.9, dist) : mix(1.0, 0.84, smoothstep(0.22, 1.0, dist));
  v_alpha = lifeFade * near * far * density;
  v_along = along;
  v_side = a_corner.y;
  if (u_inward > 0.5) v_color = lightPalette(a_hue, 1.0 - smoothstep(0.0, 0.22, dist));
  else {
    float tone = 0.62 * clamp((u_time - 0.08) / 0.5, 0.0, 1.0) + 0.38 * clamp((u_time - 0.58) / 1.15, 0.0, 1.0);
    v_color = darkPalette(tone);
  }
}
`;

const FRAG = `
precision mediump float;
varying float v_along;
varying float v_side;
varying float v_alpha;
varying vec3 v_color;
uniform float u_fade;
uniform float u_inward;
void main() {
  float across = exp(-v_side * v_side * 2.4);
  float head = smoothstep(0.0, 0.18, v_along) * (1.0 - smoothstep(0.86, 1.0, v_along) * 0.35);
  float alpha = v_alpha * u_fade * across * head * (u_inward > 0.5 ? 0.94 : 0.92);
  if (alpha < 0.012) discard;
  gl_FragColor = vec4(v_color, alpha);
}
`;

function compile(gl, type, src) {
	const sh = gl.createShader(type);
	gl.shaderSource(sh, src);
	gl.compileShader(sh);
	if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
		throw new Error(gl.getShaderInfoLog(sh) || 'shader');
	}
	return sh;
}

function reach(inward) {
	const vmin = Math.min(window.innerWidth, window.innerHeight);
	return vmin * (inward ? 0.45 : 0.4);
}

let shared = null;

function setupGL(state) {
	state.gl = null;
	state.prog = null;
	state.loc = null;
	state.buffers = null;
	try {
		const gl = state.canvas.getContext('webgl', {
			alpha: true,
			premultipliedAlpha: false,
			antialias: true,
			depth: false,
			stencil: false,
		});
		if (!gl) return;
		const vs = compile(gl, gl.VERTEX_SHADER, VERT);
		const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
		const prog = gl.createProgram();
		gl.attachShader(prog, vs);
		gl.attachShader(prog, fs);
		gl.linkProgram(prog);
		if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
			state.gl = null;
			return;
		}
		state.gl = gl;
		state.prog = prog;
		state.loc = {
			corner: gl.getAttribLocation(prog, 'a_corner'),
			angle: gl.getAttribLocation(prog, 'a_angle'),
			radius: gl.getAttribLocation(prog, 'a_radius'),
			spin: gl.getAttribLocation(prog, 'a_spin'),
			speed: gl.getAttribLocation(prog, 'a_speed'),
			delay: gl.getAttribLocation(prog, 'a_delay'),
			life: gl.getAttribLocation(prog, 'a_life'),
			width: gl.getAttribLocation(prog, 'a_width'),
			len: gl.getAttribLocation(prog, 'a_len'),
			hue: gl.getAttribLocation(prog, 'a_hue'),
			res: gl.getUniformLocation(prog, 'u_res'),
			origin: gl.getUniformLocation(prog, 'u_origin'),
			time: gl.getUniformLocation(prog, 'u_time'),
			maxR: gl.getUniformLocation(prog, 'u_maxR'),
			inward: gl.getUniformLocation(prog, 'u_inward'),
			dpr: gl.getUniformLocation(prog, 'u_dpr'),
			fade: gl.getUniformLocation(prog, 'u_fade'),
			span: gl.getUniformLocation(prog, 'u_span'),
		};
		state.buffers = {
			corner: gl.createBuffer(),
			angle: gl.createBuffer(),
			radius: gl.createBuffer(),
			spin: gl.createBuffer(),
			speed: gl.createBuffer(),
			delay: gl.createBuffer(),
			life: gl.createBuffer(),
			width: gl.createBuffer(),
			len: gl.createBuffer(),
			hue: gl.createBuffer(),
		};
	} catch {
		state.gl = null;
	}
}

function ensureLayer() {
	if (shared && shared.canvas.isConnected && shared.gl && !shared.lost) return shared;
	const canvas = shared?.canvas?.isConnected ? shared.canvas : document.createElement('canvas');
	if (!canvas.isConnected) {
		canvas.className = 'theme-burst';
		canvas.setAttribute('aria-hidden', 'true');
		document.body.appendChild(canvas);
	}
	const state = shared && shared.canvas === canvas ? shared : {
		canvas,
		gl: null,
		prog: null,
		loc: null,
		buffers: null,
		count: 0,
		lost: false,
	};
	if (!state.listening) {
		state.listening = true;
		canvas.addEventListener('webglcontextlost', (event) => {
			event.preventDefault();
			state.lost = true;
			state.gl = null;
		});
		canvas.addEventListener('webglcontextrestored', () => {
			state.lost = false;
			setupGL(state);
		});
	}
	setupGL(state);
	shared = state;
	return state;
}

function resize(state) {
	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	const cssW = Math.max(window.innerWidth, document.documentElement.clientWidth);
	const cssH = Math.max(window.innerHeight, document.documentElement.clientHeight);
	const w = Math.max(1, Math.floor(cssW * dpr));
	const h = Math.max(1, Math.floor(cssH * dpr));
	if (state.canvas.width !== w || state.canvas.height !== h) {
		state.canvas.width = w;
		state.canvas.height = h;
		/* Cambiar el tamaño del canvas reinicia el contexto WebGL. */
		if (state.gl) setupGL(state);
	}
	state.canvas.style.width = `${cssW}px`;
	state.canvas.style.height = `${cssH}px`;
	return dpr;
}

function spawn(inward, maxR) {
	const mobile = window.innerWidth <= 720;
	const outward = mobile ? 1250 : 2500;
	const count = inward ? Math.round(outward * 0.7) : outward;
	const parts = [];
	for (let i = 0; i < count; i++) {
		const hue = Math.random();
		if (inward) {
			const radius = 36 + Math.pow(Math.random(), 0.65) * maxR * 0.82;
			const life = 1.05 + Math.random() * 0.2;
			parts.push({
				angle: Math.random() * Math.PI * 2,
				radius,
				spin: -(3.4 + Math.random() * 1.5),
				speed: -(radius / life),
				delay: Math.random() * 0.08,
				life,
				width: 0.72 + Math.random() * 0.12,
				len: 10 + Math.random() * 2,
				hue,
			});
			continue;
		}
		const life = 1.45 + Math.random() * 0.4;
		const pace = 0.55 + Math.pow(Math.random(), 0.8) * 0.45;
		parts.push({
			angle: Math.random() * Math.PI * 2,
			radius: 20 + Math.pow(Math.random(), 1.25) * maxR * 0.2,
			spin: 4.6 + Math.random() * 2.0,
			speed: (maxR * pace * 0.56) / life,
			delay: Math.random() * 0.08,
			life,
			width: 0.6 + Math.random() * 0.25,
			len: 9 + Math.random() * 3,
			hue,
		});
	}
	return parts;
}

function upload(state, parts) {
	const { gl, buffers } = state;
	const verts = parts.length * SEGMENTS * 6;
	const corner = new Float32Array(verts * 2);
	const angle = new Float32Array(verts);
	const radius = new Float32Array(verts);
	const spin = new Float32Array(verts);
	const speed = new Float32Array(verts);
	const delay = new Float32Array(verts);
	const life = new Float32Array(verts);
	const width = new Float32Array(verts);
	const len = new Float32Array(verts);
	const hue = new Float32Array(verts);
	let v = 0;
	for (const p of parts) {
		for (let s = 0; s < SEGMENTS; s++) {
			const a0 = s / SEGMENTS;
			const a1 = (s + 1) / SEGMENTS;
			const quad = [
				[a0, -1],
				[a1, -1],
				[a0, 1],
				[a0, 1],
				[a1, -1],
				[a1, 1],
			];
			for (const [along, side] of quad) {
				corner[v * 2] = along;
				corner[v * 2 + 1] = side;
				angle[v] = p.angle;
				radius[v] = p.radius;
				spin[v] = p.spin;
				speed[v] = p.speed;
				delay[v] = p.delay;
				life[v] = p.life;
				width[v] = p.width;
				len[v] = p.len;
				hue[v] = p.hue;
				v++;
			}
		}
	}
	const bind = (buf, data) => {
		gl.bindBuffer(gl.ARRAY_BUFFER, buf);
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
	};
	gl.useProgram(state.prog);
	bind(buffers.corner, corner);
	bind(buffers.angle, angle);
	bind(buffers.radius, radius);
	bind(buffers.spin, spin);
	bind(buffers.speed, speed);
	bind(buffers.delay, delay);
	bind(buffers.life, life);
	bind(buffers.width, width);
	bind(buffers.len, len);
	bind(buffers.hue, hue);
	state.count = verts;
}

function bindAttribs(state) {
	const { gl, buffers, loc } = state;
	const bind = (buf, locId, size) => {
		gl.bindBuffer(gl.ARRAY_BUFFER, buf);
		gl.enableVertexAttribArray(locId);
		gl.vertexAttribPointer(locId, size, gl.FLOAT, false, 0, 0);
	};
	bind(buffers.corner, loc.corner, 2);
	bind(buffers.angle, loc.angle, 1);
	bind(buffers.radius, loc.radius, 1);
	bind(buffers.spin, loc.spin, 1);
	bind(buffers.speed, loc.speed, 1);
	bind(buffers.delay, loc.delay, 1);
	bind(buffers.life, loc.life, 1);
	bind(buffers.width, loc.width, 1);
	bind(buffers.len, loc.len, 1);
	bind(buffers.hue, loc.hue, 1);
}

function draw2d(state, parts, origin, time, maxR, inward, fade, dpr, span) {
	const ctx = state.canvas.getContext('2d');
	if (!ctx) return;
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
	ctx.globalCompositeOperation = inward && fade < 0 ? 'source-over' : 'lighter';
	ctx.lineCap = 'round';
	for (const p of parts) {
		const age = time - p.delay;
		if (age < 0 || age > p.life) continue;
		const u = Math.max(0, Math.min(1, age / p.life));
		const ease = inward ? u : 1 - Math.pow(1 - u, 3);
		const rad = Math.max(2, p.radius + p.speed * p.life * ease);
		const dist = rad / maxR;
		if (dist > 1.05) continue;
		let rgb;
		if (inward) {
			rgb = p.hue < 0.34 ? [242, 166, 90] : p.hue < 0.67 ? [244, 154, 176] : [185, 166, 240];
		} else {
			const stops = [
				[255, 213, 138],
				[245, 154, 90],
				[240, 106, 126],
				[217, 87, 168],
				[154, 107, 224],
				[110, 120, 216],
			];
			const tone = Math.min(1, 0.62 * Math.min(1, Math.max(0, time - 0.08) / 0.5) + 0.38 * Math.min(1, Math.max(0, time - 0.58) / 1.15));
			const x = tone * (stops.length - 1);
			const i = Math.min(stops.length - 2, Math.floor(x));
			const u = x - i;
			rgb = stops[i].map((c, k) => Math.round(c + (stops[i + 1][k] - c) * u));
		}
		const lifeFade = 1 - Math.max(0, (age / p.life - 0.78) / 0.22);
		const density = inward ? 0.92 - dist * 0.12 : 1 - Math.max(0, (dist - 0.12) / 0.78) * 0.28;
		const alpha = Math.max(0, lifeFade * density * fade * (inward ? 0.94 : 0.9));
		if (alpha < 0.02) continue;
		ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`;
		ctx.lineWidth = p.width;
		ctx.beginPath();
		for (let s = 0; s <= SEGMENTS; s++) {
			const back = (1 - s / SEGMENTS) * (p.len / Math.max(36, Math.abs(p.speed) + Math.abs(p.spin) * rad));
			const t = Math.max(0, age - back);
			const ut = Math.max(0, Math.min(1, t / p.life));
			const easeT = inward ? ut : 1 - Math.pow(1 - ut, 3);
			const ang = p.angle + p.spin * t;
			const r = Math.max(2, p.radius + p.speed * p.life * easeT);
			const x = origin.x + Math.cos(ang) * r;
			const y = origin.y + Math.sin(ang) * r;
			if (s === 0) ctx.moveTo(x, y);
			else ctx.lineTo(x, y);
		}
		ctx.stroke();
	}
}

export function createEclipseBurst({ origin, inward }) {
	const state = ensureLayer();
	const dpr = resize(state);
	const maxR = reach(inward);
	const parts = spawn(inward, maxR);
	state.canvas.style.opacity = '1';
	if (state.gl && !state.lost) {
		try {
			upload(state, parts);
		} catch {
			state.gl = null;
		}
	}

	const onResize = () => resize(state);
	window.addEventListener('resize', onResize, { passive: true });

	return {
		frame(elapsedMs, durationMs, normalBlend) {
			if (state.lost) return;
			const time = elapsedMs / 1000;
			const span = durationMs / 1000;
			const t = Math.min(1, elapsedMs / Math.max(1, durationMs));
			const fadeIn = Math.min(1, elapsedMs / 70);
			const fadeOut = t < 0.78 ? 1 : 1 - (t - 0.78) / 0.22;
			const fade = Math.max(0, fadeIn * fadeOut);
			if (state.gl) {
				const { gl, loc } = state;
				gl.viewport(0, 0, state.canvas.width, state.canvas.height);
				gl.clearColor(0, 0, 0, 0);
				gl.clear(gl.COLOR_BUFFER_BIT);
				gl.enable(gl.BLEND);
				if (inward && normalBlend) gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
				else gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
				gl.useProgram(state.prog);
				bindAttribs(state);
				gl.uniform2f(loc.res, state.canvas.width, state.canvas.height);
				gl.uniform2f(loc.origin, origin.x, origin.y);
				gl.uniform1f(loc.time, time);
				gl.uniform1f(loc.maxR, maxR);
				gl.uniform1f(loc.inward, inward ? 1 : 0);
				gl.uniform1f(loc.dpr, dpr);
				gl.uniform1f(loc.fade, fade);
				gl.uniform1f(loc.span, span);
				gl.drawArrays(gl.TRIANGLES, 0, state.count);
			} else {
				draw2d(state, parts, origin, time, maxR, inward, fade, dpr, span);
			}
		},
		stop() {
			window.removeEventListener('resize', onResize);
			if (state.gl && !state.lost) {
				state.gl.clearColor(0, 0, 0, 0);
				state.gl.clear(state.gl.COLOR_BUFFER_BIT);
			} else {
				const ctx = state.canvas.getContext('2d');
				if (ctx) ctx.clearRect(0, 0, state.canvas.width, state.canvas.height);
			}
			state.canvas.style.opacity = '0';
		},
	};
}
