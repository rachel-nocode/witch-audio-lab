// Draws the pictures: thin lines, boxes, rings and text in one go on the graphics chip,
// then a soft glow and a little film grain over everything.
import type { Rgb } from "../ui/palettes.ts";

const FLOATS = 13;
const LINE = 0, BOX = 1, RING = 2, GLYPH = 3;

const VERTEX = `#version 300 es
layout(location=0) in vec4 a; layout(location=1) in vec4 color; layout(location=2) in vec4 b; layout(location=3) in float kind;
uniform vec2 size;
out vec2 at; flat out vec4 fa; flat out vec4 fb; flat out vec4 fc; flat out float fk;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 p;
  if (kind < .5) {
    vec2 d = a.zw - a.xy; float len = length(d); d = len > 1e-4 ? d / len : vec2(1, 0);
    float w = b.x * .5 + 1.;
    p = mix(a.xy - d * w, a.zw + d * w, q.x) + vec2(-d.y, d.x) * w * (q.y * 2. - 1.);
  } else if (kind < 1.5) p = mix(a.xy - 1., a.zw + 1., q);
  else if (kind < 2.5) p = a.xy + (q * 2. - 1.) * (a.z + a.w * .5 + 1.);
  else p = mix(a.xy, a.zw, q);
  at = kind > 2.5 ? mix(b.xy, b.zw, q) : p;
  fa = a; fb = b; fc = color; fk = kind;
  gl_Position = vec4(p / size * vec2(2, -2) + vec2(-1, 1), 0, 1);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 at; flat in vec4 fa; flat in vec4 fb; flat in vec4 fc; flat in float fk;
uniform sampler2D glyphs;
out vec4 o;
const float TAU = 6.2831853;
void main() {
  float c;
  if (fk < .5) {
    vec2 d = fa.zw - fa.xy, p = at - fa.xy;
    float t = clamp(dot(p, d) / max(dot(d, d), 1e-6), 0., 1.);
    c = clamp(fb.x * .5 + .5 - length(p - d * t), 0., 1.) * min(1., fb.x);
  } else if (fk < 1.5) {
    vec2 h = (fa.zw - fa.xy) * .5, p = abs(at - (fa.xy + fa.zw) * .5) - h + fb.x;
    float d = length(max(p, 0.)) + min(max(p.x, p.y), 0.) - fb.x;
    c = clamp(.5 - d, 0., 1.);
    if (fb.y > 0.) c *= clamp(d + fb.y + .5, 0., 1.);
  } else if (fk < 2.5) {
    vec2 p = at - fa.xy;
    c = clamp(fa.w * .5 + .5 - abs(length(p) - fa.z), 0., 1.) * min(1., fa.w);
    if (fb.y - fb.x < TAU - 1e-3) {
      float g = mod(atan(p.x, -p.y) - fb.x, TAU), span = fb.y - fb.x, r = max(length(p), 1.);
      c *= g < span ? clamp(min(g, span - g) * r + .5, 0., 1.) : clamp(.5 - min(g - span, TAU - g) * r, 0., 1.);
    }
  } else c = texture(glyphs, at).a;
  o = vec4(fc.rgb * c, fc.a * c);
}`;

const FULL = `#version 300 es
out vec2 uv;
void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); uv = q; gl_Position = vec4(q * 2. - 1., 0, 1); }`;

/** Shrinks the picture and keeps mostly its bright parts. */
const SHRINK = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D from; uniform vec2 px; uniform float knee; out vec4 o;
void main() {
  vec3 c = (texture(from, uv + px * vec2(-1, -1)).rgb + texture(from, uv + px * vec2(1, -1)).rgb + texture(from, uv + px * vec2(-1, 1)).rgb + texture(from, uv + px * vec2(1, 1)).rgb) * .25;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * smoothstep(knee * .4, knee * 1.6 + .001, l + (1. - step(.001, knee))), 1);
}`;

const BLUR = `#version 300 es
precision mediump float; in vec2 uv; uniform sampler2D from; uniform vec2 px; out vec4 o;
void main() {
  vec3 c = texture(from, uv).rgb * .227;
  c += (texture(from, uv + px * 1.385).rgb + texture(from, uv - px * 1.385).rgb) * .316;
  c += (texture(from, uv + px * 3.231).rgb + texture(from, uv - px * 3.231).rgb) * .0702;
  o = vec4(c, 1);
}`;

const FINISH = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D from, near, far; uniform float glow, grain, t; uniform vec2 size; out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec3 c = texture(from, uv).rgb;
  // Glow fills the dark around bright things. Bright areas themselves need little of it.
  c += (texture(near, uv).rgb * .75 + texture(far, uv).rgb) * glow * (1. - .8 * max(c.r, max(c.g, c.b)));
  // Like film, what gets too bright turns toward white instead of into a harsh pure colour.
  float over = max(0., max(c.r, max(c.g, c.b)) - 1.);
  c = min(c, 1.) + over * .5;
  float g = hash(floor(uv * size / 1.5) + fract(t) * 91.7) - .5;
  c += g * grain * (.35 + c);
  o = vec4(c, 1);
}`;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A shader that fills a whole panel, written as `vec3 paint(vec2 p)` in panel units. */
export interface Field {
  id: string;
  code: string;
}

export interface FieldInput {
  time: number;
  /** Sixteen loose numbers a field may use as it likes. */
  v: Float32Array;
  colors: Rgb[];
  bands: Float32Array;
  /** Where the eight parts stand, in panel units, for fields that show them. */
  spots?: Float32Array;
  /** Sixteen more numbers for fields that need them, such as what happened on the last steps. */
  more?: Float32Array;
}

const fieldCode = (body: string) => `#version 300 es
precision highp float;
uniform vec2 size, from; uniform float time, v[16], more[16]; uniform vec3 col[6]; uniform vec2 spot[8]; uniform sampler2D bands; uniform float dpr;
out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.1; a *= .5; } return s; }
float band(float x) { return texture(bands, vec2(x, .5)).r; }
${body}
void main() {
  vec2 p = (vec2(gl_FragCoord.x, gl_FragCoord.y) - from) / size.y;
  o = vec4(paint(p), 1);
}`;

interface Program {
  p: WebGLProgram;
  u: (name: string) => WebGLUniformLocation | null;
}

interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
}

interface Glyph {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  w: number;
  h: number;
  /** Offset of the bitmap from the pen position. */
  dx: number;
  dy: number;
  step: number;
}

const ATLAS = 2048;

/** One panel's worth of drawing between `open` and the next `open`. */
interface Span {
  rect: Rect;
  clip: Rect;
  first: number;
  count: number;
  field?: { field: Field; input: FieldInput };
}

export class Pen {
  readonly gl: WebGL2RenderingContext;
  /** Screen pixels per layout pixel. */
  dpr = 1;
  width = 0;
  height = 0;
  glow = 0.9;
  grain = 0.09;
  private data = new Float32Array(FLOATS * 6000);
  private n = 0;
  private spans: Span[] = [];
  private readonly shapes: Program;
  private readonly passes: Record<"shrink" | "blur" | "finish", Program>;
  private readonly fields = new Map<string, Program | null>();
  private readonly vao: WebGLVertexArrayObject;
  private readonly empty: WebGLVertexArrayObject;
  private readonly buffer: WebGLBuffer;
  private readonly atlas: { canvas: OffscreenCanvas | HTMLCanvasElement; ctx: CanvasRenderingContext2D; tex: WebGLTexture; x: number; y: number; row: number };
  private readonly glyphs = new Map<string, Glyph>();
  private readonly bandTex: WebGLTexture;
  private scene: Target | null = null;
  private blurs: Target[] = [];
  private ox = 0;
  private oy = 0;
  private fade = 1;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
    if (!gl) throw new Error("This browser cannot draw the pictures.");
    this.gl = gl;
    this.shapes = this.program(VERTEX, FRAGMENT);
    this.passes = { shrink: this.program(FULL, SHRINK), blur: this.program(FULL, BLUR), finish: this.program(FULL, FINISH) };
    this.vao = gl.createVertexArray();
    this.empty = gl.createVertexArray();
    this.buffer = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribDivisor(i, 1);
    }
    const paper = document.createElement("canvas");
    paper.width = paper.height = ATLAS;
    this.atlas = { canvas: paper, ctx: paper.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D, tex: this.texture(ATLAS, ATLAS, gl.LINEAR), x: 1, y: 1, row: 0 };
    this.bandTex = this.texture(64, 1, gl.LINEAR);
  }

  private program(vs: string, fs: string): Program {
    const { gl } = this;
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type) as WebGLShader;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? "shader");
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    const seen = new Map<string, WebGLUniformLocation | null>();
    return { p, u: (name) => { if (!seen.has(name)) seen.set(name, gl.getUniformLocation(p, name)); return seen.get(name) ?? null; } };
  }

  private texture(w: number, h: number, filter: number): WebGLTexture {
    const { gl } = this;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }

  private target(w: number, h: number): Target {
    const { gl } = this;
    const tex = this.texture(w, h, gl.LINEAR);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }

  /** Follows the size of the element. `scale` below 1 saves work on slow phones. */
  resize(width: number, height: number, dpr: number) {
    if (width === this.width && height === this.height && dpr === this.dpr) return;
    const { gl } = this;
    if (dpr !== this.dpr) this.clearAtlas();
    Object.assign(this, { width, height, dpr });
    const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
    this.canvas.width = w;
    this.canvas.height = h;
    for (const t of [this.scene, ...this.blurs]) if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
    this.scene = this.target(w, h);
    const small = (k: number) => this.target(Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k)));
    const k = Math.max(3, 3 * dpr / 2);
    this.blurs = [small(k), small(k), small(k * 3), small(k * 3)];
  }

  // ---- drawing, in layout pixels from the panel's top left corner

  /** Starts a panel at `rect`. Everything after this is clipped to `clip`, or to the panel. */
  open(rect: Rect, alpha = 1, clip = rect) {
    this.ox = rect.x;
    this.oy = rect.y;
    this.fade = alpha;
    this.spans.push({ rect, clip, first: this.n, count: 0 });
  }

  field(field: Field, input: FieldInput) {
    this.spans[this.spans.length - 1].field = { field, input };
  }

  private put(kind: number, a0: number, a1: number, a2: number, a3: number, c: Rgb, alpha: number, b0 = 0, b1 = 0, b2 = 0, b3 = 0, add = false) {
    if (alpha <= 0.002) return;
    let i = this.n * FLOATS;
    if (i + FLOATS > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2);
      bigger.set(this.data);
      this.data = bigger;
    }
    const d = this.data, k = Math.min(alpha, 4) * this.fade;
    d[i++] = a0; d[i++] = a1; d[i++] = a2; d[i++] = a3;
    d[i++] = c[0] * k; d[i++] = c[1] * k; d[i++] = c[2] * k; d[i++] = add ? 0 : Math.min(1, k);
    d[i++] = b0; d[i++] = b1; d[i++] = b2; d[i++] = b3;
    d[i] = kind;
    this.n++;
    this.spans[this.spans.length - 1].count++;
  }

  line(x0: number, y0: number, x1: number, y1: number, width: number, c: Rgb, alpha = 1, add = false) {
    const s = this.dpr, { ox, oy } = this;
    this.put(LINE, (ox + x0) * s, (oy + y0) * s, (ox + x1) * s, (oy + y1) * s, c, alpha, width * s, 0, 0, 0, add);
  }

  box(x: number, y: number, w: number, h: number, c: Rgb, alpha = 1, add = false, round = 0) {
    const s = this.dpr, { ox, oy } = this;
    if (w <= 0 || h <= 0) return;
    this.put(BOX, (ox + x) * s, (oy + y) * s, (ox + x + w) * s, (oy + y + h) * s, c, alpha, round * s, 0, 0, 0, add);
  }

  frame(x: number, y: number, w: number, h: number, width: number, c: Rgb, alpha = 1, add = false) {
    const s = this.dpr, { ox, oy } = this;
    this.put(BOX, (ox + x) * s, (oy + y) * s, (ox + x + w) * s, (oy + y + h) * s, c, alpha, 0, width * s, 0, 0, add);
  }

  /** Part of a circle, clockwise from twelve o'clock, in turns. */
  ring(x: number, y: number, r: number, width: number, c: Rgb, alpha = 1, from = 0, to = 1, add = false) {
    const s = this.dpr, { ox, oy } = this, tau = Math.PI * 2;
    if (r <= 0 || to <= from) return;
    this.put(RING, (ox + x) * s, (oy + y) * s, r * s, width * s, c, alpha, from * tau, to * tau, 0, 0, add);
  }

  disc(x: number, y: number, r: number, c: Rgb, alpha = 1, add = false) {
    this.ring(x, y, r / 2, r, c, alpha, 0, 1, add);
  }

  /** Font size in layout pixels. Returns the width that was used. */
  text(str: string, x: number, y: number, size: number, c: Rgb, alpha = 1, o: { align?: "left" | "center" | "right"; font?: "mono" | "thin" | "bold"; add?: boolean } = {}): number {
    const s = this.dpr, px = Math.max(6, Math.round(size * s));
    const list = [...str].map((ch) => this.glyph(o.font ?? "mono", px, ch));
    const width = list.reduce((n, g) => n + g.step, 0);
    let at = (this.ox + x) * s - (o.align === "center" ? width / 2 : o.align === "right" ? width : 0);
    const base = (this.oy + y) * s;
    if (alpha > 0) for (const g of list) {
      const gx = Math.round(at + g.dx), gy = Math.round(base + g.dy);
      if (g.w) this.put(GLYPH, gx, gy, gx + g.w, gy + g.h, c, alpha, g.u0, g.v0, g.u1, g.v1, o.add);
      at += g.step;
    }
    return width / s;
  }

  private glyph(font: "mono" | "thin" | "bold", px: number, ch: string): Glyph {
    const key = `${font}${px}${ch}`;
    const have = this.glyphs.get(key);
    if (have) return have;
    const { gl } = this, { ctx } = this.atlas;
    ctx.font = font === "mono" ? `${px}px "Share Tech Mono", monospace` : `${font === "thin" ? 300 : 700} ${px}px Rajdhani, sans-serif`;
    ctx.textBaseline = "alphabetic";
    const m = ctx.measureText(ch);
    const left = Math.ceil(m.actualBoundingBoxLeft) + 1, up = Math.ceil(m.actualBoundingBoxAscent) + 1;
    const w = left + Math.ceil(m.actualBoundingBoxRight) + 1, h = up + Math.ceil(m.actualBoundingBoxDescent) + 1;
    const a = this.atlas;
    if (a.x + w + 1 > ATLAS) {
      a.x = 1;
      a.y += a.row + 1;
      a.row = 0;
    }
    if (a.y + h + 1 > ATLAS) {
      this.clearAtlas();
      return this.glyph(font, px, ch);
    }
    ctx.fillStyle = "#fff";
    ctx.fillText(ch, a.x + left, a.y + up);
    const g: Glyph = { u0: a.x / ATLAS, v0: a.y / ATLAS, u1: (a.x + w) / ATLAS, v1: (a.y + h) / ATLAS, w: ch === " " ? 0 : w, h, dx: -left, dy: -up, step: m.width };
    gl.bindTexture(gl.TEXTURE_2D, a.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, a.x, a.y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, ctx.getImageData(a.x, a.y, w, h));
    a.x += w + 1;
    a.row = Math.max(a.row, h);
    this.glyphs.set(key, g);
    return g;
  }

  /** Forgets all letters, for example once the fonts have arrived. */
  clearAtlas() {
    this.glyphs.clear();
    Object.assign(this.atlas, { x: 1, y: 1, row: 0 });
    this.atlas.ctx.clearRect(0, 0, ATLAS, ATLAS);
  }

  private fieldProgram(f: Field): Program | null {
    if (!this.fields.has(f.id)) {
      try {
        this.fields.set(f.id, this.program(FULL, fieldCode(f.code)));
      } catch (e) {
        console.error(f.id, e);
        this.fields.set(f.id, null);
      }
    }
    return this.fields.get(f.id) ?? null;
  }

  /** Puts everything on screen and starts the next picture. */
  show(ground: Rgb, time: number) {
    const { gl, scene, blurs, dpr } = this;
    if (!scene) return;
    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fbo);
    gl.viewport(0, 0, scene.w, scene.h);
    gl.clearColor(ground[0], ground[1], ground[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.n * FLOATS), gl.STREAM_DRAW);
    for (const s of this.spans) {
      const px = (r: Rect) => { const x = Math.round(r.x * dpr), y = Math.round(r.y * dpr), h = Math.round(r.h * dpr); return [x, scene.h - y - h, Math.round(r.w * dpr), h] as const; };
      const box = px(s.rect), clip = px(s.clip);
      if (clip[2] < 1 || clip[3] < 1) continue;
      gl.scissor(...clip);
      if (s.field) this.paintField(s.field.field, s.field.input, ...box);
      if (!s.count) continue;
      gl.bindVertexArray(this.vao);
      const stride = FLOATS * 4, from = s.first * stride;
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, stride, from);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, from + 16);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, from + 32);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, from + 48);
      gl.useProgram(this.shapes.p);
      gl.viewport(0, 0, scene.w, scene.h);
      gl.uniform2f(this.shapes.u("size"), scene.w, scene.h);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlas.tex);
      gl.uniform1i(this.shapes.u("glyphs"), 0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.count);
    }
    this.n = 0;
    this.spans = [];
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.empty);
    const [near, near2, far, far2] = blurs;
    this.pass("shrink", scene, near, { knee: 0.12 }, 1);
    this.pass("blur", near, near2, {}, 1, 0);
    this.pass("blur", near2, near, {}, 0, 1);
    this.pass("shrink", near, far, { knee: 0 }, 1);
    this.pass("blur", far, far2, {}, 1, 0);
    this.pass("blur", far2, far, {}, 0, 1);
    const { p, u } = this.passes.finish;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, scene.w, scene.h);
    gl.useProgram(p);
    [scene, near, far].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.tex); });
    gl.uniform1i(u("from"), 0);
    gl.uniform1i(u("near"), 1);
    gl.uniform1i(u("far"), 2);
    gl.uniform1f(u("glow"), this.glow);
    gl.uniform1f(u("grain"), this.grain);
    gl.uniform1f(u("t"), time % 1);
    gl.uniform2f(u("size"), scene.w, scene.h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
  }

  private pass(name: "shrink" | "blur", from: Target, to: Target, extra: Record<string, number>, dx = 1, dy = dx) {
    const { gl } = this, { p, u } = this.passes[name];
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
    gl.viewport(0, 0, to.w, to.h);
    gl.useProgram(p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, from.tex);
    gl.uniform1i(u("from"), 0);
    gl.uniform2f(u("px"), dx / from.w, dy / from.h);
    for (const [k, v] of Object.entries(extra)) gl.uniform1f(u(k), v);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private paintField(field: Field, input: FieldInput, x: number, y: number, w: number, h: number) {
    const prog = this.fieldProgram(field);
    if (!prog) return;
    const { gl } = this, { p, u } = prog;
    gl.useProgram(p);
    gl.bindVertexArray(this.empty);
    gl.viewport(x, y, w, h);
    gl.uniform2f(u("size"), w, h);
    gl.uniform2f(u("from"), x, y);
    gl.uniform1f(u("time"), input.time);
    gl.uniform1f(u("dpr"), this.dpr);
    gl.uniform1fv(u("v"), input.v);
    gl.uniform3fv(u("col"), input.colors.flat());
    if (input.spots) gl.uniform2fv(u("spot"), input.spots);
    if (input.more) gl.uniform1fv(u("more"), input.more);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bandTex);
    const row = new Uint8Array(64 * 4);
    for (let i = 0; i < 64; i++) row[i * 4] = Math.min(255, input.bands[i] * 255);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    gl.uniform1i(u("bands"), 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.activeTexture(gl.TEXTURE0);
  }
}
