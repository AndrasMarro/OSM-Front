import { MercatorCoordinate, type CustomLayerInterface, type Map as MapLibreMap } from 'maplibre-gl';
import type { TerritoryPainter } from './territory';

const VERT = `#version 300 es
in vec2 a_pos;
uniform mat4 u_matrix;
out vec2 v_cell;
void main() {
  v_cell = a_pos;
  gl_Position = u_matrix * vec4(a_pos, 0.0, 1.0);
}`;

/**
 * Smooth upscaling of the cell texture: the four cell centres around a fragment vote bilinearly for their colour
 * (equal colours pool their weight), the winner is drawn and anti-aliased against the runner-up. That rounds the
 * stair steps of the grid. Where two different owners meet, a thin darker line is drawn on both sides.
 *
 * A cell that changed hands votes with its old and its new colour, shifting from one to the other over `u_glide`, so
 * the boundary glides through it instead of jumping. For `u_glow` ms the newly taken side also carries a warm light.
 */
const FRAG = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
uniform sampler2D u_color;
uniform usampler2D u_owner;
uniform sampler2D u_outline;
uniform sampler2D u_prevColor;
uniform usampler2D u_prevOwner;
uniform highp sampler2D u_born; // the default lowp cannot hold milliseconds
uniform float u_now;
uniform float u_glide;
uniform float u_glow;
uniform ivec2 u_size;
uniform float u_opacity;
in vec2 v_cell;
out vec4 outColor;

vec4 look(vec4 c, uint o, uint other, float px, float glow) {
  float line = (o != 0u && o != other) ? 1.0 - smoothstep(1.0, 2.0, px) : 0.0;
  // The nation's own border colour when it has one (alpha 255 in the palette), else the fill darkened.
  vec4 pal = texelFetch(u_outline, ivec2(int(o & 255u), int(o >> 8)), 0);
  vec4 edge = pal.a > 0.5 ? vec4(pal.rgb, 1.0) : vec4(c.rgb * 0.45, 1.0);
  vec4 col = mix(c, edge, line);
  // Strongest where another owner begins, faint inside.
  float front = o != other ? 1.0 - smoothstep(0.0, 5.0, px) : 0.0;
  col.rgb = mix(col.rgb, vec3(1.0, 0.86, 0.55), glow * mix(0.18, 0.6, front));
  return vec4(col.rgb * col.a, col.a);
}

// Entries 0..3 are the four cells' current colours, 4..7 what they showed before.
vec4 c[8];
uint o[8];
float v[8];
float fresh[4]; // bilinear weight times remaining glow of each cell
float share[4]; // how far each cell has glided to its new colour

/** Warm light on entry j's colour: from the cells that recently turned into it. Neutral land never glows. */
float glowOf(int j) {
  float g = 0.0;
  for (int k = 0; k < 4; k++) if (c[k] == c[j] && o[k] != 0u) g += fresh[k];
  return min(1.0, 2.0 * g);
}

void main() {
  // Screen derivatives only here, where every pixel passes: after a branch or early return they are garbage.
  vec2 dx = dFdx(v_cell), dy = dFdy(v_cell);
  vec2 p = v_cell - 0.5;
  ivec2 i0 = ivec2(floor(p));
  vec2 f = p - vec2(i0);
  float w[4] = float[4]((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  bool settled = true;
  for (int k = 0; k < 4; k++) {
    ivec2 q = clamp(i0 + ivec2(k & 1, k >> 1), ivec2(0), u_size - 1);
    float age = u_now - texelFetch(u_born, q, 0).r;
    float a = u_glide > 0.0 ? clamp(age / u_glide, 0.0, 1.0) : 1.0;
    c[k] = texelFetch(u_color, q, 0);
    o[k] = texelFetch(u_owner, q, 0).r;
    c[k + 4] = a < 1.0 ? texelFetch(u_prevColor, q, 0) : c[k];
    o[k + 4] = a < 1.0 ? texelFetch(u_prevOwner, q, 0).r : o[k];
    share[k] = a;
    v[k] = w[k] * a;
    v[k + 4] = w[k] * (1.0 - a);
    fresh[k] = age < u_glow ? w[k] * (1.0 - age / u_glow) : 0.0;
    if (a < 1.0 || age < u_glow) settled = false;
  }
  // Fast path: most fragments sit inside one flat, settled region.
  if (settled && c[0] == c[1] && c[0] == c[2] && c[0] == c[3]) { outColor = look(c[0], o[0], o[0], 99.0, 0.0) * u_opacity; return; }
  float s[8];
  for (int j = 0; j < 8; j++) {
    s[j] = 0.0;
    for (int k = 0; k < 8; k++) if (c[k] == c[j]) s[j] += v[k];
  }
  // Only entries with weight of their own may stand for a colour: a weightless one must not show at all.
  int b = 0;
  float bs = -1.0;
  for (int j = 0; j < 8; j++) if (v[j] > 0.0 && s[j] > bs) { bs = s[j]; b = j; }
  int r = b;
  float rs = -1.0;
  for (int j = 0; j < 8; j++) if (v[j] > 0.0 && c[j] != c[b] && s[j] > rs) { rs = s[j]; r = j; }
  if (r == b) { outColor = look(c[b], o[b], o[b], 99.0, glowOf(b)) * u_opacity; return; }
  float d = s[b] - rs;
  // d is bilinear in f (q: each cell's share for the winner minus that for the runner-up), so its slope is exact.
  float q[4];
  for (int k = 0; k < 4; k++) q[k] = share[k] * (float(c[k] == c[b]) - float(c[k] == c[r])) + (1.0 - share[k]) * (float(c[k + 4] == c[b]) - float(c[k + 4] == c[r]));
  vec2 g = vec2(mix(q[1] - q[0], q[3] - q[2], f.y), mix(q[2] - q[0], q[3] - q[1], f.x));
  float px = d / max(abs(dot(g, dx)) + abs(dot(g, dy)), 1e-6);
  float t = clamp(0.5 + px / 1.5, 0.0, 1.0);
  outColor = mix(look(c[r], o[r], o[b], px, glowOf(r)), look(c[b], o[b], o[r], px, glowOf(b)), t) * u_opacity;
}`;

type Args = { defaultProjectionData?: { mainMatrix: ArrayLike<number> }; modelViewProjectionMatrix?: ArrayLike<number> };

/**
 * MapLibre custom layer that draws the painter's cell texture on a quad over the pack's grid. Uploads only the
 * boxes the painter reports as changed. `onFail` runs if WebGL2 or the shaders are unavailable.
 */
export class TerritoryLayer implements CustomLayerInterface {
  readonly id: string;
  readonly type = 'custom' as const;
  private readonly painter: TerritoryPainter;
  private readonly opacity: number;
  private readonly onFail: () => void;
  readonly renderingMode = '2d' as const;
  /** Last frame's cost in ms (CPU side: uploads and draw calls). */
  lastMs = 0;
  private gl: WebGL2RenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private vao: WebGLVertexArrayObject | null = null;
  private buffer: WebGLBuffer | null = null;
  private colorTex: WebGLTexture | null = null;
  private ownerTex: WebGLTexture | null = null;
  private outlineTex: WebGLTexture | null = null;
  private prevColorTex: WebGLTexture | null = null;
  private prevOwnerTex: WebGLTexture | null = null;
  private bornTex: WebGLTexture | null = null;
  private outlineSeen = -1;
  private owners: Uint16Array | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private origin: [number, number, number, number];
  private readonly w: number;
  private readonly h: number;
  private failed = false;

  constructor(id: string, painter: TerritoryPainter, bbox: [number, number, number, number], opacity: number, onFail: () => void) {
    this.id = id;
    this.painter = painter;
    this.opacity = opacity;
    this.onFail = onFail;
    this.w = painter.canvas.width;
    this.h = painter.canvas.height;
    const [west, south, east, north] = bbox;
    const nw = MercatorCoordinate.fromLngLat({ lng: west, lat: north });
    const se = MercatorCoordinate.fromLngLat({ lng: east, lat: south });
    this.origin = [nw.x, nw.y, (se.x - nw.x) / this.w, (se.y - nw.y) / this.h];
  }

  onAdd(_map: MapLibreMap, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return this.fail();
    this.gl = gl;
    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? 'shader');
      return sh;
    };
    try {
      const prog = gl.createProgram()!;
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
      gl.bindAttribLocation(prog, 0, 'a_pos');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) ?? 'link');
      this.program = prog;
    } catch (e) {
      console.warn('territory shader failed, using raster fallback', e);
      return this.fail();
    }
    for (const n of ['u_matrix', 'u_color', 'u_owner', 'u_outline', 'u_prevColor', 'u_prevOwner', 'u_born', 'u_size', 'u_opacity', 'u_now', 'u_glide', 'u_glow']) this.loc[n] = gl.getUniformLocation(this.program, n);
    const { w, h } = this;
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, w, 0, 0, h, w, h]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    const tex = (internal: number) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 1, internal, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    this.colorTex = tex(gl.RGBA8);
    this.ownerTex = tex(gl.R16UI);
    this.prevColorTex = tex(gl.RGBA8);
    this.prevOwnerTex = tex(gl.R16UI);
    this.bornTex = tex(gl.R32F);
    this.uploadOutline();
    this.upload(0, 0, w, h);
  }

  /** The per-owner outline palette: 256 owners per row, one row per 256 ids. */
  private uploadOutline(): void {
    const gl = this.gl!;
    const p = this.painter;
    this.outlineSeen = p.outlineVersion;
    if (p.outline.length === 0) return;
    if (this.outlineTex) gl.deleteTexture(this.outlineTex);
    this.outlineTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.outlineTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, p.outlineRows, 0, gl.RGBA, gl.UNSIGNED_BYTE, p.outline);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }

  private fail(): void {
    if (this.failed) return;
    this.failed = true;
    queueMicrotask(this.onFail);
  }

  /** Copies a box of the painter's buffers into the textures, straight from the buffers (row stride via UNPACK_ROW_LENGTH). */
  private upload(x: number, y: number, w: number, h: number): void {
    const gl = this.gl!;
    const owners = this.painter.owners;
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, this.w);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, this.painter.bytes);
    gl.bindTexture(gl.TEXTURE_2D, this.prevColorTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, this.painter.prevBytes);
    gl.bindTexture(gl.TEXTURE_2D, this.bornTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RED, gl.FLOAT, this.painter.born);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    gl.bindTexture(gl.TEXTURE_2D, this.prevOwnerTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RED_INTEGER, gl.UNSIGNED_SHORT, this.painter.prevOwners);
    if (owners.length === this.w * this.h) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
      gl.bindTexture(gl.TEXTURE_2D, this.ownerTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, h, gl.RED_INTEGER, gl.UNSIGNED_SHORT, owners);
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.owners = owners;
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: Args | ArrayLike<number>): void {
    const gl = this.gl;
    if (!gl || !this.program || this.failed) return;
    const t0 = performance.now();
    const dirty = this.painter.takeDirty();
    // The first paint brings the owner array: upload everything again.
    if (this.painter.owners !== this.owners) this.upload(0, 0, this.w, this.h);
    else if (dirty) this.upload(dirty.x, dirty.y, dirty.w, dirty.h);
    if (this.painter.outlineVersion !== this.outlineSeen) this.uploadOutline();
    const a = args as Args;
    const m = a.defaultProjectionData?.mainMatrix ?? a.modelViewProjectionMatrix ?? (args as ArrayLike<number>);
    const [ox, oy, sx, sy] = this.origin;
    // matrix * translate(origin) * scale(sx, sy): the shader works in cell units, the offset is folded in with doubles.
    const mat = new Float32Array([
      m[0] * sx, m[1] * sx, m[2] * sx, m[3] * sx,
      m[4] * sy, m[5] * sy, m[6] * sy, m[7] * sy,
      m[8], m[9], m[10], m[11],
      m[0] * ox + m[4] * oy + m[12], m[1] * ox + m[5] * oy + m[13], m[2] * ox + m[6] * oy + m[14], m[3] * ox + m[7] * oy + m[15],
    ]);
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(this.loc.u_matrix, false, mat);
    gl.uniform1i(this.loc.u_color, 0);
    gl.uniform1i(this.loc.u_owner, 1);
    gl.uniform1i(this.loc.u_outline, 2);
    gl.uniform1i(this.loc.u_prevColor, 3);
    gl.uniform1i(this.loc.u_prevOwner, 4);
    gl.uniform1i(this.loc.u_born, 5);
    gl.uniform1f(this.loc.u_now, this.painter.clock);
    gl.uniform1f(this.loc.u_glide, this.painter.glideMs);
    gl.uniform1f(this.loc.u_glow, this.painter.glowMs);
    gl.uniform2i(this.loc.u_size, this.w, this.h);
    gl.uniform1f(this.loc.u_opacity, this.opacity);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.ownerTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.outlineTex);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.prevColorTex);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.prevOwnerTex);
    gl.activeTexture(gl.TEXTURE5);
    gl.bindTexture(gl.TEXTURE_2D, this.bornTex);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
    this.lastMs = performance.now() - t0;
  }

  onRemove(_map: MapLibreMap, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    const g = gl as WebGL2RenderingContext;
    if (this.program) g.deleteProgram(this.program);
    if (this.vao) g.deleteVertexArray(this.vao);
    if (this.buffer) g.deleteBuffer(this.buffer);
    if (this.colorTex) g.deleteTexture(this.colorTex);
    if (this.ownerTex) g.deleteTexture(this.ownerTex);
    if (this.outlineTex) g.deleteTexture(this.outlineTex);
    if (this.prevColorTex) g.deleteTexture(this.prevColorTex);
    if (this.prevOwnerTex) g.deleteTexture(this.prevOwnerTex);
    if (this.bornTex) g.deleteTexture(this.bornTex);
    this.program = null;
    this.gl = null;
  }
}
