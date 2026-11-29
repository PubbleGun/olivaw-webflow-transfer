/*! Olivaw Building — interactive isometric building (MVP) · zero dependencies · WebGL2 */
(() => {
'use strict';

/* ===== engine.js ===== */
/*
 * Olivaw Building — engine.js
 * A tiny, dependency-free WebGL2 renderer for fixed-angle isometric scenes.
 *
 *  - Orthographic camera on the true-isometric axis (1,1,1): 30° ground lines.
 *  - Flat "architectural" shading: every material has a top colour, a right-face (+X) colour
 *    and a left-face (+Z) colour, plus a line colour. Colours live in a small palette texture,
 *    so switching light/dark theme is a single texture upload (and can be animated).
 *  - Passes: opaque meshes (static + instanced) → floor decals → anti-aliased screen-space lines
 *    → transparent glass. Depth buffer does all occlusion, no sorting headaches.
 *  - Floors sample a coverage texture so cleaning robots can "paint" the area they cleaned.
 */

const MESH_STRIDE = 8;   // pos.xyz, normal.xyz, material, gradient(0 bottom → 1 top)
const INST_STRIDE = 9;   // offset.xyz, rotY, scale.xyz, material(-1 = per vertex), alpha
const DECAL_STRIDE = 12; // centre.xyz, rotY, width, depth, shape, material, alpha, p0, p1, pad
const LINE_STRIDE = 11;  // a.xyz, b.xyz, material, width(css px), dashPeriod, dashStart, flow

const ISO_DIR = (() => { const s = 1 / Math.sqrt(3); return [s, s, s]; })();
const CAM_RIGHT = [Math.SQRT1_2, 0, -Math.SQRT1_2];
const CAM_UP = [-1 / Math.sqrt(6), 2 / Math.sqrt(6), -1 / Math.sqrt(6)];

/* ------------------------------------------------------------------ math */

function m4ortho(l, r, b, t, n, f) {
  const o = new Float32Array(16);
  o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
  o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
  return o;
}

function m4lookAt(e, c, up) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const o = new Float32Array(16);
  o[0] = xx; o[1] = yx; o[2] = zx;
  o[4] = xy; o[5] = yy; o[6] = zy;
  o[8] = xz; o[9] = yz; o[10] = zz;
  o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
  o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
  o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
  o[15] = 1;
  return o;
}

function m4mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

/* ---------------------------------------------------------------- camera */

/**
 * Fixed isometric orthographic camera. "Camera space" is the 2D plane perpendicular to the view
 * direction, measured in world units: u = dot(p - centre, RIGHT), v = dot(p - centre, UP).
 */
class IsoCamera {
  constructor() {
    this.center = [0, 0, 0];
    this.baseH = 20;        // world units visible vertically at zoom 1
    this.ox = 0; this.oy = 0; // fit offset (camera space)
    this.panX = 0; this.panY = 0;
    this.zoom = 1;
    this.w = 1; this.h = 1;   // viewport, css px
  }
  toCam(x, y, z) {
    const dx = x - this.center[0], dy = y - this.center[1], dz = z - this.center[2];
    return [dx * CAM_RIGHT[0] + dz * CAM_RIGHT[2], dx * CAM_UP[0] + dy * CAM_UP[1] + dz * CAM_UP[2]];
  }
  get halfH() { return this.baseH / this.zoom / 2; }
  get halfW() { return this.halfH * (this.w / this.h); }
  get pxPerUnit() { return this.h / (2 * this.halfH); }
  window() {
    const hh = this.halfH, hw = this.halfW;
    const cx = this.ox + this.panX, cy = this.oy + this.panY;
    return [cx - hw, cx + hw, cy - hh, cy + hh];
  }
  viewProj() {
    const c = this.center;
    const e = [c[0] + ISO_DIR[0] * 90, c[1] + ISO_DIR[1] * 90, c[2] + ISO_DIR[2] * 90];
    const view = m4lookAt(e, c, [0, 1, 0]);
    const [l, r, b, t] = this.window();
    return m4mul(m4ortho(l, r, b, t, 1, 240), view);
  }
  /** world → css pixels (top-left origin) */
  project(x, y, z, out = [0, 0]) {
    const [u, v] = this.toCam(x, y, z);
    const [l, r, b, t] = this.window();
    out[0] = ((u - l) / (r - l)) * this.w;
    out[1] = ((t - v) / (t - b)) * this.h;
    return out;
  }
  /** css pixels → [x, z] of the point on the horizontal plane at height y */
  unproject(sx, sy, y, out = [0, 0]) {
    const [l, r, b, t] = this.window();
    const u = l + (sx / this.w) * (r - l), v = t - (sy / this.h) * (t - b) - (y - this.center[1]) * CAM_UP[1];
    const a = CAM_RIGHT[0], c = CAM_RIGHT[2], e = CAM_UP[0], g = CAM_UP[2], det = a * g - c * e;
    out[0] = this.center[0] + (u * g - c * v) / det;
    out[1] = this.center[2] + (a * v - e * u) / det;
    return out;
  }
}

/* -------------------------------------------------------------- builders */

class MeshBuilder {
  constructor() { this.a = []; }
  get count() { return this.a.length / MESH_STRIDE; }
  push(x, y, z, nx, ny, nz, m, g) { this.a.push(x, y, z, nx, ny, nz, m, g); }
  /** quad from 4 corner points (counter-clockwise seen from the normal) */
  quad(p, n, m, g) {
    const A = this.a;
    for (const i of [0, 1, 2, 0, 2, 3]) A.push(p[i][0], p[i][1], p[i][2], n[0], n[1], n[2], m, g[i]);
  }
  /** axis-aligned box; faces = bitmask (1 top, 2 +X, 4 +Z, 8 -X, 16 -Z) */
  box(x0, y0, z0, x1, y1, z1, m, faces = 31) {
    if (faces & 1) this.quad([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]], [0, 1, 0], m, [1, 1, 1, 1]);
    if (faces & 2) this.quad([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]], [1, 0, 0], m, [0, 1, 1, 0]);
    if (faces & 4) this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], m, [0, 0, 1, 1]);
    if (faces & 8) this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], m, [0, 0, 1, 1]);
    if (faces & 16) this.quad([[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]], [0, 0, -1], m, [0, 1, 1, 0]);
  }
  /** flat floor rectangle at height y */
  floor(x0, z0, x1, z1, y, m) {
    this.quad([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [0, 1, 0], m, [1, 1, 1, 1]);
  }
  /** append a unit mesh (Float32Array, MESH_STRIDE) transformed: scale → rotY → translate */
  unit(src, tx, ty, tz, sx, sy, sz, rot, m) {
    const c = Math.cos(rot), s = Math.sin(rot);
    for (let i = 0; i < src.length; i += MESH_STRIDE) {
      const px = src[i] * sx, py = src[i + 1] * sy, pz = src[i + 2] * sz;
      let nx = src[i + 3] / sx, ny = src[i + 4] / sy, nz = src[i + 5] / sz;
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      this.a.push(c * px + s * pz + tx, py + ty, -s * px + c * pz + tz,
        c * nx + s * nz, ny, -s * nx + c * nz, m, src[i + 7]);
    }
  }
  f32() { return new Float32Array(this.a); }
}

class LineBuilder {
  constructor() { this.a = []; }
  get count() { return this.a.length / LINE_STRIDE; }
  seg(a, b, m, w = 1, period = 0, d0 = 0, flow = 0) {
    this.a.push(a[0], a[1], a[2], b[0], b[1], b[2], m, w, period, d0, flow);
  }
  poly(pts, m, w = 1, period = 0, flow = 0, closed = false) {
    let d = 0;
    const n = closed ? pts.length : pts.length - 1;
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      this.seg(a, b, m, w, period, d, flow);
      d += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    }
  }
  /** visible outline of a box: 4 verticals + 4 bottom + (optionally) 4 top edges */
  boxEdges(x0, y0, z0, x1, y1, z1, m, w = 1, top = true, bottom = true) {
    const V = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    for (const [x, z] of V) this.seg([x, y0, z], [x, y1, z], m, w);
    for (let i = 0; i < 4; i++) {
      const [ax, az] = V[i], [bx, bz] = V[(i + 1) % 4];
      if (bottom) this.seg([ax, y0, az], [bx, y0, bz], m, w);
      if (top) this.seg([ax, y1, az], [bx, y1, bz], m, w);
    }
  }
  f32() { return new Float32Array(this.a); }
}

class DecalBuilder {
  constructor() { this.a = []; }
  get count() { return this.a.length / DECAL_STRIDE; }
  add(cx, cy, cz, rot, w, d, shape, m, alpha = 1, p0 = 0, p1 = 0) {
    this.a.push(cx, cy, cz, rot, w, d, shape, m, alpha, p0, p1, 0);
  }
  f32() { return new Float32Array(this.a); }
}

/* ------------------------------------------------------------ unit meshes */

function unitBox() {
  const mb = new MeshBuilder();
  mb.box(-0.5, 0, -0.5, 0.5, 1, 0.5, 0);
  return mb.f32();
}

/** Rounded-rectangle prism (x,z ∈ [-0.5,0.5], y ∈ [0,1]); r = 0.5 gives a cylinder. */
function unitPrism(r = 0.25, segPerCorner = 5) {
  const c = 0.5 - r;
  const corners = [[c, c, Math.PI / 2], [c, -c, 0], [-c, -c, -Math.PI / 2], [-c, c, -Math.PI]];
  const pts = [];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= segPerCorner; i++) {
      const a = a0 - (i / segPerCorner) * (Math.PI / 2);
      const p = { x: cx + r * Math.cos(a), z: cz + r * Math.sin(a), nx: Math.cos(a), nz: Math.sin(a) };
      const q = pts[pts.length - 1];
      if (q && Math.abs(q.x - p.x) < 1e-6 && Math.abs(q.z - p.z) < 1e-6) continue;
      pts.push(p);
    }
  }
  if (pts.length > 2) {
    const f = pts[0], l = pts[pts.length - 1];
    if (Math.abs(f.x - l.x) < 1e-6 && Math.abs(f.z - l.z) < 1e-6) pts.pop();
  }
  const A = [];
  const v = (x, y, z, nx, ny, nz, g) => A.push(x, y, z, nx, ny, nz, 0, g);
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const P = pts[i], Q = pts[(i + 1) % n];
    v(P.x, 0, P.z, P.nx, 0, P.nz, 0); v(Q.x, 0, Q.z, Q.nx, 0, Q.nz, 0); v(Q.x, 1, Q.z, Q.nx, 0, Q.nz, 1);
    v(P.x, 0, P.z, P.nx, 0, P.nz, 0); v(Q.x, 1, Q.z, Q.nx, 0, Q.nz, 1); v(P.x, 1, P.z, P.nx, 0, P.nz, 1);
    v(0, 1, 0, 0, 1, 0, 1); v(P.x, 1, P.z, 0, 1, 0, 1); v(Q.x, 1, Q.z, 0, 1, 0, 1);
  }
  return new Float32Array(A);
}

/** Low-poly sphere centred at (0, .5, 0), radius .5 (used for foliage & domes). */
function unitSphere(seg = 12, rings = 8) {
  const A = [];
  const P = (i, j) => {
    const th = (j / seg) * Math.PI * 2, ph = -Math.PI / 2 + (i / rings) * Math.PI;
    const x = Math.cos(ph) * Math.cos(th), y = Math.sin(ph), z = Math.cos(ph) * Math.sin(th);
    return [x * 0.5, 0.5 + y * 0.5, z * 0.5, x, y, z];
  };
  const tri = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    const ox = a[3] + b[3] + c[3], oy = a[4] + b[4] + c[4], oz = a[5] + b[5] + c[5];
    if (gx * ox + gy * oy + gz * oz < 0) { const t = b; b = c; c = t; }
    for (const p of [a, b, c]) A.push(p[0], p[1], p[2], p[3], p[4], p[5], 0, p[1]);
  };
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = P(i, j), b = P(i, j + 1), c = P(i + 1, j + 1), d = P(i + 1, j);
    if (i > 0) tri(a, b, c);
    if (i < rings - 1) tri(a, c, d);
  }
  return new Float32Array(A);
}

/* --------------------------------------------------------------- shaders */

const MESH_VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in float aMat;
layout(location=3) in float aGrad;
layout(location=4) in vec4 iA;
layout(location=5) in vec4 iB;
layout(location=6) in float iAlpha;
uniform mat4 uVP;
uniform vec3 uOffset;     // per-set translation (the floors of the building view lift apart)
out vec3 vN; out vec3 vW; out float vGrad; out float vAlpha; out float vNoClip;
flat out int vMat;
void main(){
  float c = cos(iA.w), s = sin(iA.w);
  vec3 p = aPos * iB.xyz;
  p = vec3(c*p.x + s*p.z, p.y, -s*p.x + c*p.z) + iA.xyz + uOffset;
  vec3 n = aNrm / max(abs(iB.xyz), vec3(1e-4));
  vN = vec3(c*n.x + s*n.z, n.y, -s*n.x + c*n.z);
  vW = p; vGrad = aGrad; vAlpha = abs(iAlpha); vNoClip = iAlpha < 0.0 ? 1.0 : 0.0;
  vMat = int(iB.w >= 0.0 ? iB.w + 0.5 : aMat + 0.5);
  gl_Position = uVP * vec4(p, 1.0);
}`;

const MESH_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in float vGrad; in float vAlpha; in float vNoClip;
flat in int vMat;
uniform sampler2D uPal;
uniform float uClip;      // section plane: nothing of the floors is drawn above it (it rises/falls when the floor changes)
uniform sampler2D uCov;
uniform int uUseCov;
uniform vec4 uPlan;
uniform vec4 uFade;      // per coverage channel (r, g: the robots' own rounds · b: operator jobs · a: spare)
uniform int uTrail;
uniform float uGradAmt;
uniform float uAlpha;     // whole-set fade (floor transitions): screen-door dissolve, no sorting needed
uniform int uGridMat;     // floor grid colour (line row of the palette), -1 = off
uniform vec4 uEdge;   // fade widths (px) at the canvas edges + canvas size: the scene melts into the page
uniform vec4 uTint;   // per-set highlight colour (rgb) and amount (a)
uniform vec4 uRadial; // per-set fade with distance from a point: centre xz, inner and outer radius (w = 0: off)
float edgeK(){ vec2 p = gl_FragCoord.xy, f = max(uEdge.xy, vec2(1.0));
  vec2 a = smoothstep(vec2(0.0), f, p) * smoothstep(vec2(0.0), f, uEdge.zw - p); return a.x * a.y; }
float radialK(vec2 xz){ return uRadial.w > 0.0 ? 1.0 - smoothstep(uRadial.z, uRadial.w, length(xz - uRadial.xy)) : 1.0; }
out vec4 o;
const float B[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main(){
  if (vNoClip < 0.5 && vW.y > uClip) discard;
  float va = vAlpha * uAlpha * radialK(vW.xz);
  if (va < 0.995) {
    ivec2 q = ivec2(gl_FragCoord.xy) & 3;
    if (va < (B[q.x + q.y * 4] + 0.5) / 16.0) discard;
  }
  vec3 n = normalize(vN);
  vec4 t0 = texelFetch(uPal, ivec2(vMat, 0), 0);
  vec3 sx = texelFetch(uPal, ivec2(vMat, 1), 0).rgb;
  vec3 sz = texelFetch(uPal, ivec2(vMat, 2), 0).rgb;
  float wt = max(n.y, 0.0), wx = max(n.x, 0.0), wz = max(n.z, 0.0);
  wt *= wt; wx *= wx; wz *= wz;
  float sum = wt + wx + wz + 1e-5;
  vec3 col = (t0.rgb * wt + sx * wx + sz * wz) / sum;
  float side = 1.0 - wt / sum;
  col *= mix(1.0, mix(1.0 - uGradAmt, 1.0, clamp(vGrad, 0.0, 1.0)), side);
  if (uUseCov == 1) {
    vec2 uv = (vW.xz - uPlan.xy) * uPlan.zw;
    vec4 cv = texture(uCov, uv);
    float k = max(max(cv.r * uFade.x, cv.g * uFade.y), max(cv.b * uFade.z, cv.a * uFade.w));
    vec4 tr = texelFetch(uPal, ivec2(uTrail, 0), 0);
    col = mix(col, tr.rgb, k * tr.a);
    if (uGridMat >= 0) {   // 1 m technical grid, anti-aliased, fades out when zoomed far out
      vec4 gc = texelFetch(uPal, ivec2(uGridMat, 3), 0);
      vec2 w = max(fwidth(vW.xz), vec2(1e-4));
      vec2 g = abs(fract(vW.xz + 0.5) - 0.5) / w;
      float ln = 1.0 - min(min(g.x, g.y), 1.0);
      col = mix(col, gc.rgb, ln * gc.a * clamp(1.6 - max(w.x, w.y) * 22.0, 0.0, 1.0));
    }
  }
  col = mix(col, uTint.rgb, uTint.a);
  float a = t0.a * edgeK();
  o = vec4(col * a, a);
}`;

const DECAL_VS = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iA;
layout(location=2) in vec4 iB;
layout(location=3) in vec4 iC;
uniform mat4 uVP;
uniform vec3 uOffset;
out vec2 vUV; out vec2 vXZ; flat out vec4 vB; flat out vec4 vC; flat out float vY; flat out float vNoClip;
void main(){
  float c = cos(iA.w), s = sin(iA.w);
  vec2 l = aCorner * 0.5 * iB.xy;
  vec3 p = vec3(iA.x + c*l.x + s*l.y, iA.y, iA.z - s*l.x + c*l.y) + uOffset;
  vUV = aCorner; vXZ = p.xz; vB = iB; vC = vec4(abs(iC.x), iC.yzw); vY = p.y; vNoClip = iC.x < 0.0 ? 1.0 : 0.0;
  gl_Position = uVP * vec4(p, 1.0);
}`;

const DECAL_FS = `#version 300 es
precision highp float;
in vec2 vUV; in vec2 vXZ; flat in vec4 vB; flat in vec4 vC; flat in float vY; flat in float vNoClip;
uniform sampler2D uPal;
uniform float uClip;
uniform float uAlpha;
uniform vec4 uRadial;
uniform vec4 uEdge;   // fade widths (px) at the canvas edges + canvas size: the scene melts into the page
float edgeK(){ vec2 p = gl_FragCoord.xy, f = max(uEdge.xy, vec2(1.0));
  vec2 a = smoothstep(vec2(0.0), f, p) * smoothstep(vec2(0.0), f, uEdge.zw - p); return a.x * a.y; }
float radialK(vec2 xz){ return uRadial.w > 0.0 ? 1.0 - smoothstep(uRadial.z, uRadial.w, length(xz - uRadial.xy)) : 1.0; }
out vec4 o;
float rbox(vec2 p, float r){ vec2 q = abs(p) - (1.0 - r); return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  if (vNoClip < 0.5 && vY > uClip) discard;
  int shape = int(vB.z + 0.5);
  vec4 col = texelFetch(uPal, ivec2(int(vB.w + 0.5), 0), 0);
  float r = length(vUV);
  float a = 0.0;
  if (shape == 0) { a = 1.0 - smoothstep(0.1, 1.0, r); a *= a; }
  else if (shape == 1) { float R = vC.y, w = vC.z; a = smoothstep(R - w, R - w * 0.35, r) * (1.0 - smoothstep(R + w * 0.35, R + w, r)); }
  else if (shape == 2) { float u = vUV.y * 0.5 + 0.5; a = pow(1.0 - u, 2.4) * (1.0 - smoothstep(0.8, 1.0, abs(vUV.x))); }
  else if (shape == 3) { float d = rbox(vUV, vC.y); a = 1.0 - smoothstep(-max(vC.z, 1e-3), 0.0, d); }
  else if (shape == 4) { a = exp(-r * r * 3.2); }
  else if (shape == 5) { float d = rbox(vUV, vC.y); a = 1.0 - smoothstep(vC.z * 0.6, vC.z, abs(d + vC.z)); }
  a *= col.a * vC.x * edgeK() * uAlpha * radialK(vXZ);
  o = vec4(col.rgb * a, a);
}`;

const LINE_VS = `#version 300 es
layout(location=0) in vec2 aCorner;
layout(location=1) in vec3 iA;
layout(location=2) in vec3 iB;
layout(location=3) in vec4 iP;
layout(location=4) in float iFlow;
uniform mat4 uVP;
uniform vec2 uRes;
uniform float uPx;
uniform float uBias;
uniform vec3 uOffset;
out float vAcross; out float vAlong; out float vY; out vec2 vXZ;
flat out float vHw; flat out vec4 vP; flat out float vFlow; flat out float vNoClip;
void main(){
  vec3 A = iA + uOffset, Bp = iB + uOffset;
  vec4 ca = uVP * vec4(A, 1.0), cb = uVP * vec4(Bp, 1.0);
  vec2 sa = ca.xy / ca.w * uRes * 0.5, sb = cb.xy / cb.w * uRes * 0.5;
  vec2 d = sb - sa; float L = length(d);
  vec2 dir = L > 1e-4 ? d / L : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  float hw = abs(iP.y) * uPx * 0.5, ext = hw + 1.0;
  vNoClip = iP.y < 0.0 ? 1.0 : 0.0;
  float t = aCorner.x;
  vec2 sp = mix(sa, sb, t) + nrm * aCorner.y * ext + dir * (t * 2.0 - 1.0) * hw;
  vec4 c = mix(ca, cb, t);
  c.xy = sp / (uRes * 0.5) * c.w;
  c.z -= uBias * c.w;
  vAcross = aCorner.y * ext; vHw = hw;
  vAlong = iP.w + t * length(iB - iA);
  vY = mix(A.y, Bp.y, t); vXZ = mix(A.xz, Bp.xz, t);
  vP = iP; vFlow = iFlow;
  gl_Position = c;
}`;

const LINE_FS = `#version 300 es
precision highp float;
in float vAcross; in float vAlong; in float vY; in vec2 vXZ;
flat in float vHw; flat in vec4 vP; flat in float vFlow; flat in float vNoClip;
uniform sampler2D uPal;
uniform float uClip;
uniform float uTime;
uniform float uAlpha;
uniform vec4 uTint;
uniform vec4 uRadial;
float radialK(vec2 xz){ return uRadial.w > 0.0 ? 1.0 - smoothstep(uRadial.z, uRadial.w, length(xz - uRadial.xy)) : 1.0; }
uniform vec4 uGhost;  // outlines of the other levels: x = top of the cut, y = bottom, z = fade distance, w = on
uniform vec4 uEdge;   // fade widths (px) at the canvas edges + canvas size: the scene melts into the page
float edgeK(){ vec2 p = gl_FragCoord.xy, f = max(uEdge.xy, vec2(1.0));
  vec2 a = smoothstep(vec2(0.0), f, p) * smoothstep(vec2(0.0), f, uEdge.zw - p); return a.x * a.y; }
out vec4 o;
void main(){
  if (vNoClip < 0.5 && vY > uClip) discard;
  vec4 col = texelFetch(uPal, ivec2(int(vP.x + 0.5), 3), 0);
  float a = clamp(vHw + 0.5 - abs(vAcross), 0.0, 1.0);
  if (vP.z > 0.0) { if (fract((vAlong - uTime * vFlow) / vP.z) > 0.56) discard; }
  if (uGhost.w > 0.5) {   // hidden inside the floor on screen, fading out with distance above and below it
    float d = vY > uGhost.x ? vY - uGhost.x : (vY < uGhost.y ? uGhost.y - vY : -1.0);
    if (d < 0.0) discard;
    a *= smoothstep(0.0, 0.45, d) * exp(-d / uGhost.z);
  }
  vec3 lc = mix(col.rgb, uTint.rgb, uTint.a);
  a *= mix(col.a, 1.0, uTint.a * 0.6) * edgeK() * uAlpha * radialK(vXZ);
  o = vec4(lc * a, a);
}`;

/* frosted glass: what lies behind a pane is sampled from the resolved scene and blurred
   (palette row 1 alpha = blur amount: 0 clear … 1 frosted). Drawn with depth writes and no
   blending, so the nearest pane wins and nothing needs sorting. */
const GLASS_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in float vGrad; in float vAlpha; in float vNoClip;
flat in int vMat;
uniform sampler2D uPal;
uniform float uClip;
uniform sampler2D uBg;
uniform vec2 uRes;
uniform float uBlur;      // ring radius of the blur taps, device px
uniform float uLod;       // mip level sampled for the blur
uniform float uAlpha;
uniform int uFadeMode;    // 0: screen-door dissolve (instances) · 1: the pane clears up (sets of the building view)
uniform vec4 uTint;
uniform vec4 uEdge;
float edgeK(){ vec2 p = gl_FragCoord.xy, f = max(uEdge.xy, vec2(1.0));
  vec2 a = smoothstep(vec2(0.0), f, p) * smoothstep(vec2(0.0), f, uEdge.zw - p); return a.x * a.y; }
out vec4 o;
const float B[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main(){
  if (vNoClip < 0.5 && vW.y > uClip) discard;
  float va = vAlpha * uAlpha, clear = 1.0;
  if (uFadeMode == 1) clear = va;
  else if (va < 0.995) { ivec2 q = ivec2(gl_FragCoord.xy) & 3; if (va < (B[q.x + q.y * 4] + 0.5) / 16.0) discard; }
  vec3 n = normalize(vN);
  vec4 t0 = texelFetch(uPal, ivec2(vMat, 0), 0);
  vec4 r1 = texelFetch(uPal, ivec2(vMat, 1), 0);
  vec3 sz = texelFetch(uPal, ivec2(vMat, 2), 0).rgb;
  float wt = max(n.y, 0.0), wx = max(n.x, 0.0), wz = max(n.z, 0.0);
  wt *= wt; wx *= wx; wz *= wz;
  vec3 tint = (t0.rgb * wt + r1.rgb * wx + sz * wz) / (wt + wx + wz + 1e-5);
  tint = mix(tint, uTint.rgb, uTint.a);
  vec2 uv = gl_FragCoord.xy / uRes, px = uBlur / uRes;
  vec4 sharp = textureLod(uBg, uv, 0.0);
  vec4 soft = textureLod(uBg, uv, uLod) * 0.2;
  for (int i = 0; i < 8; i++) {
    float ang = float(i) * 0.7853982 + 0.3927;
    soft += textureLod(uBg, uv + vec2(cos(ang), sin(ang)) * px, uLod) * 0.1;
  }
  vec4 bg = mix(sharp, soft, r1.a * clear);
  float a = mix(t0.a, max(t0.a, 0.5), uTint.a) * edgeK() * clear;
  o = vec4(bg.rgb * (1.0 - a) + tint * a, bg.a * (1.0 - a) + a);
}`;

/* stack view: the same flat shading, but alpha is real opacity (blended) instead of a screen-door dissolve —
   no section plane, no grid, no tint, no edge fade. Used with MESH_VS for plates, walls, robots and plain glass. */
const STACK_FS = `#version 300 es
precision highp float;
in vec3 vN; in vec3 vW; in float vGrad; in float vAlpha;
flat in int vMat;
uniform sampler2D uPal;
uniform sampler2D uCov;
uniform int uUseCov;
uniform vec4 uPlan;
uniform vec4 uFade;
uniform int uTrail;
uniform float uGradAmt;
uniform float uOpac;      // strength of the whole set (a level's plate lets the levels below show through)
out vec4 o;
void main(){
  vec3 n = normalize(vN);
  vec4 t0 = texelFetch(uPal, ivec2(vMat, 0), 0);
  vec3 sx = texelFetch(uPal, ivec2(vMat, 1), 0).rgb;
  vec3 sz = texelFetch(uPal, ivec2(vMat, 2), 0).rgb;
  float wt = max(n.y, 0.0), wx = max(n.x, 0.0), wz = max(n.z, 0.0);
  wt *= wt; wx *= wx; wz *= wz;
  float sum = wt + wx + wz + 1e-5;
  vec3 col = (t0.rgb * wt + sx * wx + sz * wz) / sum;
  float side = 1.0 - wt / sum;
  col *= mix(1.0, mix(1.0 - uGradAmt, 1.0, clamp(vGrad, 0.0, 1.0)), side);
  if (uUseCov == 1) {
    vec4 cv = texture(uCov, (vW.xz - uPlan.xy) * uPlan.zw);
    float k = max(max(cv.r * uFade.x, cv.g * uFade.y), max(cv.b * uFade.z, cv.a * uFade.w));
    vec4 tr = texelFetch(uPal, ivec2(uTrail, 0), 0);
    col = mix(col, tr.rgb, k * tr.a);
  }
  float a = t0.a * vAlpha * uOpac;
  o = vec4(col * a, a);
}`;

/* -------------------------------------------------------------- renderer */

const UNIT_TYPES = ['box', 'rbox', 'rbox2', 'cyl', 'sph'];
const STATIC_KINDS = ['floor', 'opaque', 'glass', 'decals', 'lines', 'glassLines'];

class Renderer {
  /** opts.stack: a renderer for the stack view only — it compiles the stack shader instead of the mesh and
   *  frosted-glass ones and keeps no resolve texture; draw with renderStack(). opts.samples: MSAA (default 4). */
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.opts = opts;
    this.dpr = 1; this.w = 1; this.h = 1;
    this.lost = false;
    this._static = {};          // 'set:kind' → data (kept for context restore)
    this.sets = {};             // set → { kind: { buf, vao, count }, cov }
    this._palette = null; this._palN = 0;
    this._cov = {};             // set → { w, h, data }
    this.onRestore = null;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }, false);
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this._init(); this.onRestore && this.onRestore(); }, false);
    this._init();
  }

  _init() {
    // our own multisampled framebuffer does the anti-aliasing, so the canvas itself is single-sampled
    const gl = this.canvas.getContext('webgl2', {
      antialias: false, alpha: true, premultipliedAlpha: true, depth: true, stencil: false,
      powerPreference: 'high-performance', desynchronized: false,
    });
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    if (this.opts.stack) {
      this.pStack = this._program(MESH_VS, STACK_FS, ['uVP', 'uPal', 'uCov', 'uUseCov', 'uPlan', 'uFade', 'uTrail', 'uGradAmt', 'uOpac', 'uOffset']);
      this._ld = null;   // per-layer dynamic buffers, made on demand
    } else {
      this.pMesh = this._program(MESH_VS, MESH_FS, ['uVP', 'uPal', 'uCov', 'uUseCov', 'uPlan', 'uFade', 'uTrail', 'uGradAmt', 'uAlpha', 'uGridMat', 'uEdge', 'uClip', 'uOffset', 'uTint', 'uRadial']);
      this.pGlass = this._program(MESH_VS, GLASS_FS, ['uVP', 'uPal', 'uBg', 'uRes', 'uBlur', 'uLod', 'uAlpha', 'uEdge', 'uClip', 'uOffset', 'uTint', 'uFadeMode']);
    }
    this.pDecal = this._program(DECAL_VS, DECAL_FS, ['uVP', 'uPal', 'uAlpha', 'uEdge', 'uClip', 'uOffset', 'uRadial']);
    this.pLine = this._program(LINE_VS, LINE_FS, ['uVP', 'uRes', 'uPx', 'uBias', 'uPal', 'uTime', 'uAlpha', 'uGhost', 'uEdge', 'uClip', 'uOffset', 'uTint', 'uRadial']);

    // unit meshes for instancing
    const units = { box: unitBox(), rbox: unitPrism(0.22, 4), rbox2: unitPrism(0.42, 5), cyl: unitPrism(0.5, 6), sph: unitSphere(12, 8) };
    this.units = {};
    for (const k of UNIT_TYPES) {
      const vbo = this._buffer(units[k], gl.STATIC_DRAW);
      const u = { vbo, count: units[k].length / MESH_STRIDE, op: this._dyn(), tr: this._dyn() };
      u.vaoOp = this._meshVAO(vbo, u.op.buf);
      u.vaoTr = this._meshVAO(vbo, u.tr.buf);
      this.units[k] = u;
    }
    this.decalQuad = this._buffer(new Float32Array([-1, -1, -1, 1, 1, 1, -1, -1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    this.lineQuad = this._buffer(new Float32Array([0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1]), gl.STATIC_DRAW);
    this.dynDecals = this._dyn(); this.dynLines = this._dyn(); this.ghostLines = this._dyn(); this.dynGuides = this._dyn();
    this.vaoDynDecals = this._decalVAO(this.dynDecals.buf);
    this.vaoDynLines = this._lineVAO(this.dynLines.buf);
    this.vaoGhostLines = this._lineVAO(this.ghostLines.buf);
    this.vaoDynGuides = this._lineVAO(this.dynGuides.buf);

    this.palTex = gl.createTexture();
    this.blankCov = this._covTexture(1, 1, new Uint8Array(4));
    this.fb = null;   // framebuffers are made on the first render at the current size

    // restore cached data (after context loss)
    this.sets = {};
    if (this._palette) this.setPalette(this._palette, this._palN);
    for (const set in this._cov) { const c = this._cov[set]; this.initCoverage(c.w, c.h, c.data, set); }
    for (const key in this._static) { const [set, kind] = key.split(':'); this.setStatic(kind, this._static[key], set); }
  }

  _texParams(filter) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }
  _covTexture(w, h, data) {
    const gl = this.gl, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    this._texParams(gl.LINEAR);
    return t;
  }

  _program(vs, fs, uniforms) {
    const gl = this.gl;
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) || 'shader error');
      return s;
    };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p) || 'link error');
    const u = {};
    for (const n of uniforms) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }

  _buffer(data, usage) {
    const gl = this.gl, b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    return b;
  }
  _dyn() { return { buf: this.gl.createBuffer(), cap: 0, n: 0 }; }
  _upload(d, data, count, stride) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, d.buf);
    const bytes = count * stride * 4;
    if (bytes > d.cap) { d.cap = Math.max(bytes, d.cap * 2, 2048); gl.bufferData(gl.ARRAY_BUFFER, d.cap, gl.DYNAMIC_DRAW); }
    if (count) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * stride);
    d.n = count;
  }

  _meshVAO(vbo, inst) {
    const gl = this.gl, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    const S = MESH_STRIDE * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, S, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, S, 28);
    if (inst) {
      const I = INST_STRIDE * 4;
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, I, 0); gl.vertexAttribDivisor(4, 1);
      gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.FLOAT, false, I, 16); gl.vertexAttribDivisor(5, 1);
      gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 1, gl.FLOAT, false, I, 32); gl.vertexAttribDivisor(6, 1);
    }
    gl.bindVertexArray(null);
    return vao;
  }
  _decalVAO(inst) {
    const gl = this.gl, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.decalQuad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    const S = DECAL_STRIDE * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(1 + i); gl.vertexAttribPointer(1 + i, 4, gl.FLOAT, false, S, i * 16); gl.vertexAttribDivisor(1 + i, 1);
    }
    gl.bindVertexArray(null);
    return vao;
  }
  _lineVAO(inst) {
    const gl = this.gl, vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.lineQuad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    const S = LINE_STRIDE * 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, S, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, S, 12); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, S, 24); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, S, 40); gl.vertexAttribDivisor(4, 1);
    gl.bindVertexArray(null);
    return vao;
  }

  /** kind: 'floor' | 'opaque' | 'glass' (mesh layout) | 'decals' | 'lines' | 'glassLines'; set: a named group
   *  (one per building level, plus shared geometry) drawn and faded together */
  setStatic(kind, data, set = 'main') {
    this._static[`${set}:${kind}`] = data;
    if (this.lost) return;
    const gl = this.gl, S = this.sets[set] || (this.sets[set] = {});
    const prev = S[kind];
    if (prev) { gl.deleteBuffer(prev.buf); gl.deleteVertexArray(prev.vao); }
    if (!data || !data.length) { delete S[kind]; return; }
    const buf = this._buffer(data, gl.STATIC_DRAW);
    let vao, count;
    if (kind === 'decals') { vao = this._decalVAO(buf); count = data.length / DECAL_STRIDE; }
    else if (kind === 'lines' || kind === 'glassLines') { vao = this._lineVAO(buf); count = data.length / LINE_STRIDE; }
    else { vao = this._meshVAO(buf, null); count = data.length / MESH_STRIDE; }
    S[kind] = { buf, vao, count };
  }

  /** rgba: Uint8Array(n * 4 rows * 4) — row 0 top+alpha, 1 right face + glass blur, 2 left face, 3 line+alpha */
  setPalette(rgba, n) {
    this._palette = rgba; this._palN = n;
    if (this.lost) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    this._texParams(gl.NEAREST);
  }

  initCoverage(w, h, data, set = 'main') {
    this._cov[set] = { w, h, data };
    if (this.lost) return;
    const S = this.sets[set] || (this.sets[set] = {});
    if (S.cov) this.gl.deleteTexture(S.cov);
    S.cov = this._covTexture(w, h, data);
  }

  updateCoverage(x0, y0, x1, y1, set = 'main') {
    const c = this._cov[set], S = this.sets[set];
    if (this.lost || !c || !S || !S.cov) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, S.cov);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, c.w);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, x1 - x0, y1 - y0, gl.RGBA, gl.UNSIGNED_BYTE, c.data);
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
    gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }

  resize(cssW, cssH, dpr) {
    this.dpr = dpr;
    const w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    this.w = w; this.h = h;
  }

  /* multisampled scene target + a mip-mapped copy that frosted glass samples */
  _ensureFB() {
    const gl = this.gl, { w, h } = this;
    if (this.fb && this.fb.w === w && this.fb.h === h) return this.fb.ok;
    if (this.fb) this._dropFB();
    const fb = { w, h, ok: false };
    try {
      const samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
      fb.color = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, fb.color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
      fb.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, fb.depth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      fb.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb.ms);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, fb.color);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fb.depth);
      const okMs = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      fb.levels = Math.floor(Math.log2(Math.max(w, h))) + 1;
      fb.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, fb.tex);
      gl.texStorage2D(gl.TEXTURE_2D, fb.levels, gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      fb.rs = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb.rs);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fb.tex, 0);
      const okRs = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      fb.ok = okMs && okRs;
    } catch { fb.ok = false; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fb = fb;
    return fb.ok;
  }
  _dropFB() {
    const gl = this.gl, fb = this.fb;
    if (!fb) return;
    for (const k of ['ms', 'rs']) fb[k] && gl.deleteFramebuffer(fb[k]);
    for (const k of ['color', 'depth']) fb[k] && gl.deleteRenderbuffer(fb[k]);
    fb.tex && gl.deleteTexture(fb.tex);
    this.fb = null;
  }

  /**
   * f = { vp, time, plan:[x0,z0,1/w,1/d], fade:[a,b], trailMat, gradAmt, gridMat?, edge?:[fadeX, fadeY] (CSS px),
   *       sets?: [{ id, alpha, fade?, offset?:[x,y,z], tint?:[r,g,b,amount], noClip?, radial?:[cx,cz,r0,r1], clear? }]
   *             (default [{ id: 'main', alpha: 1 }]); clear = glass of the set fades by clearing up instead of dissolving,
 *             noCrisp = its glass edges are not redrawn on top of the glass (they only show through it, blurred),
   *       blur?: [radius px, lod],
   *       ghost?: { data, n, cut: [top, bottom], range, alpha? } — outlines of the levels that are not on screen,
 *       guides?: { data, n, alpha } — a few dynamic lines drawn with one alpha (the exploded view's guides),
   *       clip?: section plane height (nothing above it is drawn, except items with negative alpha / width),
   *       inst: { [type]: { op: Float32Array, nOp, tr: Float32Array, nTr } },
   *       decals: { data, n }, lines: { data, n } }
   */
  render(f) {
    if (this.lost) return;
    const gl = this.gl;
    const useFB = this._ensureFB();
    gl.bindFramebuffer(gl.FRAMEBUFFER, useFB ? this.fb.ms : null);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    gl.disable(gl.BLEND);

    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    const ed = f.edge || [0, 0], edge = [ed[0] * this.dpr, ed[1] * this.dpr, this.w, this.h];
    const sets = (f.sets || [{ id: 'main', alpha: 1 }]).map((s) => ({ ...s, S: this.sets[s.id] })).filter((s) => s.S && s.alpha > 0.002);
    const clip = f.clip ?? 1e9;
    const Z3 = [0, 0, 0], Z4 = [0, 0, 0, 0];
    // per-set uniforms (offset, tint, radial fade, clip); `null` = the defaults used by the dynamic geometry
    const per = (P, s) => {
      const u = P.u;
      if (u.uOffset) gl.uniform3fv(u.uOffset, (s && s.offset) || Z3);
      if (u.uTint) gl.uniform4fv(u.uTint, (s && s.tint) || Z4);
      if (u.uRadial) gl.uniform4fv(u.uRadial, (s && s.radial) || Z4);
      if (u.uClip) gl.uniform1f(u.uClip, s && s.noClip ? 1e9 : clip);
    };

    for (const k of UNIT_TYPES) {
      const u = this.units[k], d = f.inst[k];
      this._upload(u.op, d ? d.op : null, d ? d.nOp : 0, INST_STRIDE);
      this._upload(u.tr, d ? d.tr : null, d ? d.nTr : 0, INST_STRIDE);
    }
    this._upload(this.dynDecals, f.decals.data, f.decals.n, DECAL_STRIDE);
    this._upload(this.dynLines, f.lines.data, f.lines.n, LINE_STRIDE);
    const G0 = f.ghost && f.ghost.n && (f.ghost.alpha ?? 1) > 0.002 ? f.ghost : null;
    if (G0) this._upload(this.ghostLines, G0.data, G0.n, LINE_STRIDE);
    const plain = () => { gl.vertexAttrib4f(4, 0, 0, 0, 0); gl.vertexAttrib4f(5, 1, 1, 1, -1); gl.vertexAttrib1f(6, 1); };

    // ---- opaque meshes
    const M = this.pMesh;
    gl.useProgram(M.p);
    gl.uniformMatrix4fv(M.u.uVP, false, f.vp);
    gl.uniform1i(M.u.uPal, 0); gl.uniform1i(M.u.uCov, 1);
    const fade4 = (v) => (v && v.length === 4 ? v : [v ? v[0] : 1, v ? v[1] : 1, 1, 1]);
    gl.uniform4fv(M.u.uPlan, f.plan); gl.uniform4fv(M.u.uFade, fade4(f.fade));
    gl.uniform1i(M.u.uTrail, f.trailMat); gl.uniform1f(M.u.uGradAmt, f.gradAmt); gl.uniform4fv(M.u.uEdge, edge);
    gl.uniform1i(M.u.uGridMat, f.gridMat ?? -1);
    plain();
    for (const s of sets) {
      const { S, alpha, fade } = s;
      if (!S.floor && !S.opaque) continue;
      per(M, s);
      gl.uniform1f(M.u.uAlpha, alpha);
      gl.uniform4fv(M.u.uFade, fade4(fade || f.fade));
      if (S.floor) {
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, S.cov || this.blankCov);
        gl.uniform1i(M.u.uUseCov, 1); gl.bindVertexArray(S.floor.vao); gl.drawArrays(gl.TRIANGLES, 0, S.floor.count);
      }
      gl.uniform1i(M.u.uUseCov, 0);
      if (S.opaque) { gl.bindVertexArray(S.opaque.vao); gl.drawArrays(gl.TRIANGLES, 0, S.opaque.count); }
    }
    per(M, null);
    gl.uniform1f(M.u.uAlpha, 1); gl.uniform1i(M.u.uUseCov, 0);
    for (const k of UNIT_TYPES) {
      const u = this.units[k];
      if (u.op.n) { gl.bindVertexArray(u.vaoOp); gl.drawArraysInstanced(gl.TRIANGLES, 0, u.count, u.op.n); }
    }

    // ---- decals (on the floor, depth-tested, no depth writes)
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false); gl.disable(gl.CULL_FACE);
    const D = this.pDecal;
    gl.useProgram(D.p);
    gl.uniformMatrix4fv(D.u.uVP, false, f.vp); gl.uniform1i(D.u.uPal, 0); gl.uniform4fv(D.u.uEdge, edge);
    for (const s of sets) {
      if (!s.S.decals) continue;
      per(D, s);
      gl.uniform1f(D.u.uAlpha, s.alpha); gl.bindVertexArray(s.S.decals.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, s.S.decals.count);
    }
    per(D, null);
    gl.uniform1f(D.u.uAlpha, 1);
    if (this.dynDecals.n) { gl.bindVertexArray(this.vaoDynDecals); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.dynDecals.n); }

    // ---- lines (glass edges too, so panes behind other panes show them blurred)
    const L = this.pLine;
    const lineSetup = () => {
      gl.useProgram(L.p);
      gl.uniformMatrix4fv(L.u.uVP, false, f.vp);
      gl.uniform2f(L.u.uRes, this.w, this.h); gl.uniform1f(L.u.uPx, this.dpr);
      gl.uniform1f(L.u.uBias, 0.00045); gl.uniform1i(L.u.uPal, 0); gl.uniform1f(L.u.uTime, f.time); gl.uniform4fv(L.u.uEdge, edge);
      gl.uniform4f(L.u.uGhost, 0, 0, 1, 0);
    };
    lineSetup();
    for (const s of sets) {
      if (!s.S.lines && !s.S.glassLines) continue;
      per(L, s);
      gl.uniform1f(L.u.uAlpha, s.alpha);
      for (const kind of ['lines', 'glassLines']) if (s.S[kind]) { gl.bindVertexArray(s.S[kind].vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, s.S[kind].count); }
    }
    per(L, null);
    gl.uniform1f(L.u.uAlpha, 1);
    if (this.dynLines.n) { gl.bindVertexArray(this.vaoDynLines); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.dynLines.n); }
    const GD = f.guides;      // dashed guides of the exploded view: dynamic lines with one alpha
    if (GD && GD.n && GD.alpha > 0.002) {
      this._upload(this.dynGuides, GD.data, GD.n, LINE_STRIDE);
      gl.uniform1f(L.u.uAlpha, GD.alpha); gl.bindVertexArray(this.vaoDynGuides); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, GD.n); gl.uniform1f(L.u.uAlpha, 1);
    }
    if (G0) {
      gl.uniform4f(L.u.uGhost, G0.cut[0], G0.cut[1], G0.range || 4.5, 1); gl.uniform1f(L.u.uClip, 1e9);
      gl.uniform1f(L.u.uAlpha, G0.alpha ?? 1);
      gl.bindVertexArray(this.vaoGhostLines); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.ghostLines.n);
      gl.uniform4f(L.u.uGhost, 0, 0, 1, 0); gl.uniform1f(L.u.uClip, clip); gl.uniform1f(L.u.uAlpha, 1);
    }

    // ---- glass
    const anyGlass = sets.some((s) => s.S.glass) || UNIT_TYPES.some((k) => this.units[k].tr.n);
    if (anyGlass) {
      gl.enable(gl.CULL_FACE);
      if (useFB) {
        // resolve what is drawn so far, build its mip chain, then frost it behind each pane
        const fb = this.fb;
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb.rs);
        gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb.ms);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, fb.tex); gl.generateMipmap(gl.TEXTURE_2D);
        const G = this.pGlass, blur = f.blur || [3, 1.6];
        gl.useProgram(G.p);
        gl.uniformMatrix4fv(G.u.uVP, false, f.vp); gl.uniform1i(G.u.uPal, 0); gl.uniform1i(G.u.uBg, 2);
        gl.uniform2f(G.u.uRes, this.w, this.h); gl.uniform1f(G.u.uBlur, blur[0] * this.dpr); gl.uniform1f(G.u.uLod, blur[1] + Math.log2(Math.max(1, this.dpr)));
        gl.uniform4fv(G.u.uEdge, edge);
        gl.disable(gl.BLEND);
        plain();
        for (const s of sets) if (s.S.glass) {
          per(G, s);
          // a pane that has (almost) cleared up stops hiding what is behind it
          gl.depthMask(!s.clear || s.alpha > 0.35);
          gl.uniform1i(G.u.uFadeMode, s.clear ? 1 : 0);
          gl.uniform1f(G.u.uAlpha, s.alpha); gl.bindVertexArray(s.S.glass.vao); gl.drawArrays(gl.TRIANGLES, 0, s.S.glass.count);
        }
        per(G, null); gl.depthMask(true); gl.uniform1i(G.u.uFadeMode, 0);
        gl.uniform1f(G.u.uAlpha, 1);
        for (const k of UNIT_TYPES) { const u = this.units[k]; if (u.tr.n) { gl.bindVertexArray(u.vaoTr); gl.drawArraysInstanced(gl.TRIANGLES, 0, u.count, u.tr.n); } }
        // crisp pane edges on top of the frosting
        gl.enable(gl.BLEND); gl.depthMask(false); gl.disable(gl.CULL_FACE);
        lineSetup();
        for (const s of sets) if (s.S.glassLines && !s.noCrisp) { per(L, s); gl.uniform1f(L.u.uAlpha, s.alpha); gl.bindVertexArray(s.S.glassLines.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, s.S.glassLines.count); }
        per(L, null);
      } else {
        // no framebuffer support: classic blended glass
        gl.useProgram(M.p); plain();
        for (const s of sets) if (s.S.glass) { per(M, s); gl.uniform1f(M.u.uAlpha, s.alpha); gl.bindVertexArray(s.S.glass.vao); gl.drawArrays(gl.TRIANGLES, 0, s.S.glass.count); }
        per(M, null);
        gl.uniform1f(M.u.uAlpha, 1);
        for (const k of UNIT_TYPES) { const u = this.units[k]; if (u.tr.n) { gl.bindVertexArray(u.vaoTr); gl.drawArraysInstanced(gl.TRIANGLES, 0, u.count, u.tr.n); } }
      }
    }
    gl.bindVertexArray(null);
    gl.depthMask(true);

    if (useFB) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  /* ------------------------------------------------------------ stack view */

  /* the multisampled target only: nothing samples the scene, so there is no resolve texture and no mip chain */
  _ensureStackFB() {
    const gl = this.gl, { w, h } = this;
    if (this.fb && this.fb.w === w && this.fb.h === h) return this.fb.ok;
    if (this.fb) this._dropFB();
    const fb = { w, h, ok: false };
    try {
      const samples = Math.min(this.opts.samples ?? 4, gl.getParameter(gl.MAX_SAMPLES) || 0);
      fb.color = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, fb.color);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
      fb.depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, fb.depth);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      fb.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb.ms);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, fb.color);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fb.depth);
      fb.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    } catch { fb.ok = false; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.fb = fb;
    return fb.ok;
  }

  /* dynamic buffers of one layer (robots, doors, cabs, decals, lines): each is filled once per frame */
  _layerDyn(i) {
    const A = this._ld || (this._ld = []);
    if (A[i]) return A[i];
    const d = { units: {}, decals: this._dyn(), lines: this._dyn() };
    for (const k of UNIT_TYPES) {
      const u = { op: this._dyn(), tr: this._dyn() };
      u.vaoOp = this._meshVAO(this.units[k].vbo, u.op.buf);
      u.vaoTr = this._meshVAO(this.units[k].vbo, u.tr.buf);
      d.units[k] = u;
    }
    d.vaoDecals = this._decalVAO(d.decals.buf);
    d.vaoLines = this._lineVAO(d.lines.buf);
    return (A[i] = d);
  }

  /**
   * Several levels at once, drawn bottom to top as layers. Along any view ray a higher level is in front of a
   * lower one, so the order of the layers is all the sorting there is: a level's plate is blended over the
   * levels below it, everything else on the level is depth-tested as usual. One multisampled pass and the blit
   * to the canvas — no resolve, no mip chain, no blur taps: glass is a plain blended tint.
   *
   * f = { vp, time, plan:[x0,z0,1/w,1/d], trailMat, gradAmt, edge?:[fadeX, fadeY] (CSS px, decals and lines),
   *       layers: [{ offset?:[x,y,z] (its static sets),
   *                  sets: [{ id, opac?, decal?, line?, glass?, fade?, late? }]  — strength of the set's meshes (floor,
   *                         opaque), decals, lines (and pane edges) and glass; opac defaults to 1, the others to opac,
   *                         glass to 1; a strength of 0 skips that kind; late = its meshes come after the robots,
   *                  inst: { [type]: { op, nOp, tr, nTr } }, decals: { data, n }, lines: { data, n } }],
   *       top?: { inst, opac } — opaque instances drawn last over every layer without a depth test, at strength opac
   *             (lift cabs and their riders, seen through the levels above them) }
   */
  renderStack(f) {
    if (this.lost) return;
    const gl = this.gl, S = this.pStack, D = this.pDecal, L = this.pLine;
    const useFB = this._ensureStackFB();
    gl.bindFramebuffer(gl.FRAMEBUFFER, useFB ? this.fb.ms : null);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.palTex);
    const ed = f.edge || [0, 0], edge = [ed[0] * this.dpr, ed[1] * this.dpr, this.w, this.h];
    const Z3 = [0, 0, 0], Z4 = [0, 0, 0, 0], ONE4 = [1, 1, 1, 1];

    // what stays the same for every layer
    gl.useProgram(S.p);
    gl.uniformMatrix4fv(S.u.uVP, false, f.vp); gl.uniform1i(S.u.uPal, 0); gl.uniform1i(S.u.uCov, 1);
    gl.uniform4fv(S.u.uPlan, f.plan); gl.uniform1i(S.u.uTrail, f.trailMat); gl.uniform1f(S.u.uGradAmt, f.gradAmt);
    gl.useProgram(D.p);
    gl.uniformMatrix4fv(D.u.uVP, false, f.vp); gl.uniform1i(D.u.uPal, 0); gl.uniform4fv(D.u.uEdge, edge);
    gl.uniform1f(D.u.uClip, 1e9); gl.uniform4fv(D.u.uRadial, Z4);
    gl.useProgram(L.p);
    gl.uniformMatrix4fv(L.u.uVP, false, f.vp);
    gl.uniform2f(L.u.uRes, this.w, this.h); gl.uniform1f(L.u.uPx, this.dpr);
    gl.uniform1f(L.u.uBias, 0.00045); gl.uniform1i(L.u.uPal, 0); gl.uniform1f(L.u.uTime, f.time); gl.uniform4fv(L.u.uEdge, edge);
    gl.uniform4f(L.u.uGhost, 0, 0, 1, 0); gl.uniform1f(L.u.uClip, 1e9); gl.uniform4fv(L.u.uTint, Z4); gl.uniform4fv(L.u.uRadial, Z4);
    const plain = () => { gl.vertexAttrib4f(4, 0, 0, 0, 0); gl.vertexAttrib4f(5, 1, 1, 1, -1); gl.vertexAttrib1f(6, 1); };

    for (let i = 0; i < f.layers.length; i++) {
      const Ly = f.layers[i], dyn = this._layerDyn(i), off = Ly.offset || Z3, sets = Ly.sets;
      for (const k of UNIT_TYPES) {
        const u = dyn.units[k], d = Ly.inst[k];
        this._upload(u.op, d ? d.op : null, d ? d.nOp : 0, INST_STRIDE);
        this._upload(u.tr, d ? d.tr : null, d ? d.nTr : 0, INST_STRIDE);
      }
      this._upload(dyn.decals, Ly.decals.data, Ly.decals.n, DECAL_STRIDE);
      this._upload(dyn.lines, Ly.lines.data, Ly.lines.n, LINE_STRIDE);

      // ---- meshes: plate and walls (each set at its own strength), then robots, doors and cabs, then the sets
      // marked `late` (see-through furniture: it must not cut a robot out that stands behind it)
      const meshes = (late) => {
        gl.uniform3fv(S.u.uOffset, off);
        for (const s of sets) {
          const T = this.sets[s.id], a = s.opac ?? 1;
          if (!T || !!s.late !== late || a < 0.004 || (!T.floor && !T.opaque)) continue;
          if (a < 0.996) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
          gl.uniform1f(S.u.uOpac, a);
          if (T.floor) {
            gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, T.cov || this.blankCov);
            gl.uniform1i(S.u.uUseCov, 1); gl.uniform4fv(S.u.uFade, s.fade || ONE4);
            gl.bindVertexArray(T.floor.vao); gl.drawArrays(gl.TRIANGLES, 0, T.floor.count);
          }
          gl.uniform1i(S.u.uUseCov, 0);
          if (T.opaque) { gl.bindVertexArray(T.opaque.vao); gl.drawArrays(gl.TRIANGLES, 0, T.opaque.count); }
        }
        gl.uniform3fv(S.u.uOffset, Z3); gl.uniform1f(S.u.uOpac, 1); gl.uniform1i(S.u.uUseCov, 0);
      };
      gl.useProgram(S.p); plain();
      gl.depthMask(true); gl.enable(gl.CULL_FACE);
      meshes(false);
      gl.enable(gl.BLEND);
      for (const k of UNIT_TYPES) {
        const u = dyn.units[k];
        if (u.op.n) { gl.bindVertexArray(u.vaoOp); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.units[k].count, u.op.n); }
      }
      plain(); meshes(true);
      gl.enable(gl.BLEND);

      // ---- decals (on the floor, depth-tested, no depth writes)
      gl.depthMask(false); gl.disable(gl.CULL_FACE);
      gl.useProgram(D.p); gl.uniform3fv(D.u.uOffset, off);
      for (const s of sets) {
        const T = this.sets[s.id], a = s.decal ?? s.opac ?? 1;
        if (!T || !T.decals || a < 0.004) continue;
        gl.uniform1f(D.u.uAlpha, a); gl.bindVertexArray(T.decals.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, T.decals.count);
      }
      gl.uniform3fv(D.u.uOffset, Z3); gl.uniform1f(D.u.uAlpha, 1);
      if (dyn.decals.n) { gl.bindVertexArray(dyn.vaoDecals); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, dyn.decals.n); }

      // ---- lines
      gl.useProgram(L.p); gl.uniform3fv(L.u.uOffset, off);
      for (const s of sets) {
        const T = this.sets[s.id], a = s.line ?? s.opac ?? 1;
        if (!T || !T.lines || a < 0.004) continue;
        gl.uniform1f(L.u.uAlpha, a); gl.bindVertexArray(T.lines.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, T.lines.count);
      }
      gl.uniform3fv(L.u.uOffset, Z3); gl.uniform1f(L.u.uAlpha, 1);
      if (dyn.lines.n) { gl.bindVertexArray(dyn.vaoLines); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, dyn.lines.n); }

      // ---- glass: plain blended panes, then their edges
      gl.enable(gl.CULL_FACE);
      gl.useProgram(S.p); plain(); gl.uniform3fv(S.u.uOffset, off);
      for (const s of sets) {
        const T = this.sets[s.id], a = s.glass ?? 1;
        if (!T || !T.glass || a < 0.004) continue;
        gl.uniform1f(S.u.uOpac, a); gl.bindVertexArray(T.glass.vao); gl.drawArrays(gl.TRIANGLES, 0, T.glass.count);
      }
      gl.uniform3fv(S.u.uOffset, Z3); gl.uniform1f(S.u.uOpac, 1);
      for (const k of UNIT_TYPES) {
        const u = dyn.units[k];
        if (u.tr.n) { gl.bindVertexArray(u.vaoTr); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.units[k].count, u.tr.n); }
      }
      gl.disable(gl.CULL_FACE);
      gl.useProgram(L.p); gl.uniform3fv(L.u.uOffset, off);
      for (const s of sets) {
        const T = this.sets[s.id], a = s.line ?? s.opac ?? 1;
        if (!T || !T.glassLines || a < 0.004) continue;
        gl.uniform1f(L.u.uAlpha, a); gl.bindVertexArray(T.glassLines.vao); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, T.glassLines.count);
      }
      gl.uniform3fv(L.u.uOffset, Z3); gl.uniform1f(L.u.uAlpha, 1);
    }

    // ---- on top of every layer: what must stay readable behind the levels above it
    const T = f.top;
    if (T && (T.opac ?? 0.5) > 0.004) {
      const dyn = this._layerDyn(f.layers.length);
      gl.useProgram(S.p); plain();
      gl.uniform3fv(S.u.uOffset, Z3); gl.uniform1f(S.u.uOpac, T.opac ?? 0.5); gl.uniform1i(S.u.uUseCov, 0);
      gl.enable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.depthMask(false); gl.depthFunc(gl.ALWAYS);
      for (const k of UNIT_TYPES) {
        const u = dyn.units[k], d = T.inst[k];
        this._upload(u.op, d ? d.op : null, d ? d.nOp : 0, INST_STRIDE);
        if (u.op.n) { gl.bindVertexArray(u.vaoOp); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.units[k].count, u.op.n); }
      }
      gl.depthFunc(gl.LEQUAL); gl.uniform1f(S.u.uOpac, 1);
    }
    gl.bindVertexArray(null);
    gl.depthMask(true); gl.disable(gl.BLEND);

    if (useFB) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
  }

  dispose() {
    const ext = this.gl && this.gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
  }
}

/* ===== world.js ===== */
/*
 * Olivaw Building — world.js
 * Theme palettes (mapped to the Olivaw design tokens), the building layout as plain data,
 * the geometry builder and the robot models.
 *
 * The building has five levels (B1 … 4). Floors 1–3 are modelled in full and can be switched;
 * B1, 4 and every floor that is not on screen are drawn as thin outlines ("threads"), so the floor
 * on screen reads as one level of a taller building. Everything about a floor lives in PLANS below.
 * The renderer never sees "rooms" or "doors" — it only receives triangles, lines and decals — so
 * the same data can later drive a three.js / React Three Fiber scene.
 */

/* =============================================================== materials */

const MAT_NAMES = [
  'slab', 'floorRoom', 'floorCorr', 'floorLobby', 'floorCafe', 'floorHub', 'floorCore',
  'wall', 'wallExt', 'wallBase', 'glass', 'glassCap', 'door', 'doorActive',
  'furn', 'furnSoft', 'furnDark', 'pot', 'leaf', 'shelf', 'crate', 'stairs',
  'fabric', 'wood', 'screen', 'bookA', 'bookB', 'server', 'steel',
  'liftFrame', 'liftGlass', 'liftDoor', 'liftFloor', 'ghostGlass',
  'robotBody', 'robotBody2', 'robotDark', 'robotLight', 'robotEye', 'robotAccent', 'parcel',
  'ledWork', 'ledWarn', 'ledOk', 'ledIdle', 'dock', 'obstacle',
  'shadow', 'ao', 'ringSel', 'ringWarn', 'glow', 'glowWarn', 'trail', 'bay', 'reserve', 'groundShadow', 'contactShadow', 'rug',
  'lnEdge', 'lnSoft', 'lnRoute', 'lnRouteSel', 'lnGhost', 'lnGhostActive', 'lnReserve', 'lnGlass', 'lnDock', 'lnSlab', 'grid',
  'lnThread', 'pick', 'lnPick', 'pickNo', 'lnPickNo',
  // v3: the building view (frosted volume, street) and window outlines of the ghost floors
  'bldGlass', 'bldSlab', 'bldRoof', 'bldDoor', 'bench', 'lnBld', 'lnBldSoft', 'lnCtx', 'lnCtxSoft', 'ctxWalk', 'ctxZebra', 'lnGuide', 'lnWin',
];
const M = Object.fromEntries(MAT_NAMES.map((n, i) => [n, i]));

// t = top face, x = right face (+X), z = left face (+Z), a = alpha, b = glass blur, l = line colour, la = line alpha
const LIGHT = {
  slab: { t: '#F3F6FA', x: '#C2D0E2', z: '#D7E1ED' },
  floorRoom: { t: '#FFFFFF' }, floorCorr: { t: '#EDF3FB' }, floorLobby: { t: '#F6F9FD' },
  floorCafe: { t: '#FBFCFE' }, floorHub: { t: '#EAF1FA' }, floorCore: { t: '#E5ECF6' },
  wall: { t: '#006CF5', x: '#D6E1EF', z: '#EBF1F8' },
  wallExt: { t: '#006CF5', x: '#CBD8E9', z: '#E3EBF5' },
  wallBase: { t: '#D9E3EF', x: '#C3D2E4', z: '#DCE6F2' },
  glass: { t: '#EAF2FE', x: '#DCE9FC', z: '#EEF4FE', a: 0.3, b: 1 },
  glassCap: { t: '#006CF5', x: '#3F8CF7', z: '#5C9EF8' },
  door: { t: '#006CF5', x: '#C6DAF7', z: '#DCE8FB' },
  doorActive: { t: '#006CF5', x: '#4F96F8', z: '#7DB2FA' },
  furn: { t: '#FFFFFF', x: '#DFE6F0', z: '#EEF2F8' },
  furnSoft: { t: '#EBF1F8', x: '#D1DCEA', z: '#E1E9F3' },
  furnDark: { t: '#46566E', x: '#2A374A', z: '#36455C' },
  pot: { t: '#FFFFFF', x: '#D9E2ED', z: '#EAF0F7' },
  leaf: { t: '#C5DAF6', x: '#A3C0E9', z: '#B6CEF1' },
  shelf: { t: '#E6EDF5', x: '#C6D3E4', z: '#D8E2EE' },
  crate: { t: '#F7F9FC', x: '#D3DDEA', z: '#E4EAF3' },
  stairs: { t: '#F1F5FA', x: '#D0DBE9', z: '#E1E9F2' },
  fabric: { t: '#DCE8F9', x: '#B3C8E6', z: '#C9D9F0' }, wood: { t: '#F1EBE2', x: '#D8CCBB', z: '#E6DDD0' },
  screen: { t: '#22324A', x: '#121D2E', z: '#1A273B' }, bookA: { t: '#A9C6F2', x: '#7FA4DA', z: '#94B5E7' },
  bookB: { t: '#6F8DB8', x: '#4D6A94', z: '#5F7CA7' }, server: { t: '#8C9DB6', x: '#6A7D99', z: '#7A8DA8' },
  steel: { t: '#E3E9F1', x: '#B9C5D4', z: '#CDD6E2' },
  liftFrame: { t: '#2F86FF', x: '#0057C8', z: '#1A73EC' },
  liftGlass: { t: '#BBD5FD', x: '#9CC1FA', z: '#C0D8FD', a: 0.26, b: 0.45 },
  liftDoor: { t: '#006CF5', x: '#B6D0F8', z: '#D0E2FB' },
  liftFloor: { t: '#D6E5FB', x: '#9CBBE8', z: '#B9D0F2' },
  ghostGlass: { t: '#006CF5', x: '#006CF5', z: '#006CF5', a: 0.045, b: 0 },
  robotBody: { t: '#FFFFFF', x: '#DCE3EC', z: '#F2F5F9' },
  robotBody2: { t: '#E8EDF3', x: '#C7D1DD', z: '#DAE1EA' },
  robotDark: { t: '#2C3B52', x: '#0F1B2C', z: '#1C2A40' },
  robotLight: { t: '#5AA3FF', x: '#3D8EFF', z: '#6FB0FF' },
  robotEye: { t: '#AFD4FF', x: '#AFD4FF', z: '#AFD4FF' },
  robotAccent: { t: '#3F8CF7', x: '#0060DE', z: '#2B7EF2' },
  parcel: { t: '#5B9CF8', x: '#0F5FCF', z: '#2E7DEB' },
  ledWork: { t: '#2F86FF', x: '#2F86FF', z: '#2F86FF' },
  ledWarn: { t: '#E35413', x: '#E35413', z: '#E35413' },
  ledOk: { t: '#1FA06B', x: '#1FA06B', z: '#1FA06B' },
  ledIdle: { t: '#9AA8BA', x: '#9AA8BA', z: '#9AA8BA' },
  dock: { t: '#2C3B52', x: '#0F1B2C', z: '#1C2A40' },
  obstacle: { t: '#F4F6F9', x: '#C6CFDA', z: '#DCE2EA' },
  shadow: { t: '#0A2547', a: 0.2 }, ao: { t: '#284A7A', a: 0.1 },
  ringSel: { t: '#006CF5', a: 0.95 }, ringWarn: { t: '#E35413', a: 0.95 },
  glow: { t: '#006CF5', a: 0.2 }, glowWarn: { t: '#E35413', a: 0.22 },
  trail: { t: '#3B8BFA', a: 0.3 }, bay: { t: '#6E9BD6', a: 0.55 }, reserve: { t: '#006CF5', a: 0.05 },
  groundShadow: { t: '#0B2A52', a: 0.13 }, contactShadow: { t: '#0A2547', a: 0.3 }, rug: { t: '#006CF5', a: 0.07 },
  lnEdge: { l: '#A5B9D3' }, lnSoft: { l: '#B4C4D9', la: 0.42 }, lnSlab: { l: '#A9BCD5' }, grid: { l: '#006CF5', la: 0.06 },
  lnRoute: { l: '#006CF5', la: 0.36 }, lnRouteSel: { l: '#006CF5', la: 0.95 },
  lnGhost: { l: '#006CF5', la: 0.42 }, lnGhostActive: { l: '#006CF5', la: 0.9 },
  lnReserve: { l: '#006CF5', la: 0.5 }, lnGlass: { l: '#8DB4EC', la: 0.7 }, lnDock: { l: '#5B92E4', la: 0.9 },
  lnThread: { l: '#7F9CC4', la: 0.62 }, pick: { t: '#2DBE78', a: 0.3 }, lnPick: { l: '#1FA06B', la: 1 },
  pickNo: { t: '#7A8BA3', a: 0.12 }, lnPickNo: { l: '#8A9AB0', la: 0.8 },
  bldGlass: { t: '#F7FAFD', x: '#E2EAF5', z: '#EEF3FA', a: 0.6, b: 1 }, bldSlab: { t: '#F6F8FB', x: '#CFDAE8', z: '#E3EAF3' },
  bldRoof: { t: '#F2F5F9', x: '#CBD7E6', z: '#DFE7F1' }, bldDoor: { t: '#D3E1F3', x: '#B9CCE6', z: '#CCDBEF', a: 0.7, b: 0.55 },
  bench: { t: '#FFFFFF', x: '#D6DFEA', z: '#E8EEF5' },
  lnBld: { l: '#94AACA', la: 0.8 }, lnBldSoft: { l: '#9FB3CF', la: 0.42 },
  lnCtx: { l: '#9AAEC8', la: 0.6 }, lnCtxSoft: { l: '#A3B5CC', la: 0.3 },
  ctxWalk: { t: '#FFFFFF', a: 0.52 }, ctxZebra: { t: '#FFFFFF', a: 0.95 },
  lnGuide: { l: '#7F9CC4', la: 0.75 }, lnWin: { l: '#7F9CC4', la: 0.42 },
};

const DARK = {
  slab: { t: '#0A1A30', x: '#050E1A', z: '#081628' },
  floorRoom: { t: '#0F2542' }, floorCorr: { t: '#0B1E38' }, floorLobby: { t: '#0E2340' },
  floorCafe: { t: '#0F2542' }, floorHub: { t: '#0D2443' }, floorCore: { t: '#0A1B33' },
  wall: { t: '#3D8EFF', x: '#12355B', z: '#1A436F' },
  wallExt: { t: '#3D8EFF', x: '#0F2E50', z: '#163C66' },
  wallBase: { t: '#1A436F', x: '#12355B', z: '#163C66' },
  glass: { t: '#2C6BC0', x: '#235898', z: '#2C68B5', a: 0.26, b: 1 },
  glassCap: { t: '#3D8EFF', x: '#5AA3FF', z: '#7AB5FF' },
  door: { t: '#3D8EFF', x: '#1B4C82', z: '#245B99' },
  doorActive: { t: '#5AA3FF', x: '#2F86FF', z: '#4C9BFF' },
  furn: { t: '#1A3E68', x: '#102A4A', z: '#153359' },
  furnSoft: { t: '#173962', x: '#0F2747', z: '#133053' },
  furnDark: { t: '#0A1628', x: '#050C18', z: '#081120' },
  pot: { t: '#1E4572', x: '#122E50', z: '#183A62' },
  leaf: { t: '#2D6096', x: '#1E4774', z: '#265587' },
  shelf: { t: '#183B64', x: '#0F2848', z: '#133157' },
  crate: { t: '#21497A', x: '#143259', z: '#1A3D69' },
  stairs: { t: '#15375E', x: '#0D2645', z: '#112D51' },
  fabric: { t: '#24497A', x: '#16335A', z: '#1D3F6B' }, wood: { t: '#2A3A52', x: '#1A2638', z: '#223047' },
  screen: { t: '#050B15', x: '#02060C', z: '#040910' }, bookA: { t: '#3D7BD0', x: '#2A5C9F', z: '#346CB8' },
  bookB: { t: '#5AA3FF', x: '#3D7FD0', z: '#4C90E8' }, server: { t: '#16304F', x: '#0C1F38', z: '#112845' },
  steel: { t: '#2A4468', x: '#1A2E4C', z: '#22395A' },
  liftFrame: { t: '#5AA3FF', x: '#2F86FF', z: '#4C9BFF' },
  liftGlass: { t: '#3B7FD6', x: '#2E6CC0', z: '#3A7AD0', a: 0.22, b: 0.45 },
  liftDoor: { t: '#3D8EFF', x: '#1E5594', z: '#2763A8' },
  liftFloor: { t: '#205083', x: '#143760', z: '#1A4372' },
  ghostGlass: { t: '#5AA3FF', x: '#5AA3FF', z: '#5AA3FF', a: 0.06, b: 0 },
  robotBody: { t: '#F6F8FB', x: '#C2CDDA', z: '#E1E8F0' },
  robotBody2: { t: '#D4DCE6', x: '#A8B4C3', z: '#C0CAD6' },
  robotDark: { t: '#2C3C55', x: '#0B1524', z: '#17243B' },
  robotLight: { t: '#5AA3FF', x: '#4C9BFF', z: '#7AB5FF' },
  robotEye: { t: '#BFDDFF', x: '#BFDDFF', z: '#BFDDFF' },
  robotAccent: { t: '#3D8EFF', x: '#1F6FE0', z: '#3D8EFF' },
  parcel: { t: '#5AA3FF', x: '#1E6FE0', z: '#3D8EFF' },
  ledWork: { t: '#5AA3FF', x: '#5AA3FF', z: '#5AA3FF' },
  ledWarn: { t: '#FD9976', x: '#FD9976', z: '#FD9976' },
  ledOk: { t: '#3DC28C', x: '#3DC28C', z: '#3DC28C' },
  ledIdle: { t: '#AAB6C5', x: '#AAB6C5', z: '#AAB6C5' },
  dock: { t: '#0A1628', x: '#050C18', z: '#081120' },
  obstacle: { t: '#DDE3EA', x: '#9AA7B6', z: '#BAC4D0' },
  shadow: { t: '#000000', a: 0.42 }, ao: { t: '#000610', a: 0.28 },
  ringSel: { t: '#5AA3FF', a: 0.95 }, ringWarn: { t: '#FD9976', a: 0.95 },
  glow: { t: '#2F86FF', a: 0.3 }, glowWarn: { t: '#FD9976', a: 0.26 },
  trail: { t: '#2F86FF', a: 0.34 }, bay: { t: '#3F78C0', a: 0.75 }, reserve: { t: '#5AA3FF', a: 0.05 },
  groundShadow: { t: '#000000', a: 0.4 }, contactShadow: { t: '#000000', a: 0.6 }, rug: { t: '#5AA3FF', a: 0.08 },
  lnEdge: { l: '#FFFFFF', la: 0.11 }, lnSoft: { l: '#FFFFFF', la: 0.05 }, lnSlab: { l: '#FFFFFF', la: 0.12 }, grid: { l: '#5AA3FF', la: 0.07 },
  lnRoute: { l: '#5AA3FF', la: 0.45 }, lnRouteSel: { l: '#8CC0FF', la: 0.95 },
  lnGhost: { l: '#5AA3FF', la: 0.5 }, lnGhostActive: { l: '#8CC0FF', la: 0.95 },
  lnReserve: { l: '#5AA3FF', la: 0.6 }, lnGlass: { l: '#4C8FE0', la: 0.8 }, lnDock: { l: '#3F78C0', la: 0.9 },
  lnThread: { l: '#FFFFFF', la: 0.34 }, pick: { t: '#3DC28C', a: 0.3 }, lnPick: { l: '#3DC28C', la: 1 },
  pickNo: { t: '#AAB6C5', a: 0.1 }, lnPickNo: { l: '#AAB6C5', la: 0.7 },
  bldGlass: { t: '#1B4372', x: '#123359', z: '#173C67', a: 0.5, b: 1 }, bldSlab: { t: '#173C66', x: '#0D2A4A', z: '#123358' },
  bldRoof: { t: '#14375F', x: '#0B2543', z: '#102E52' }, bldDoor: { t: '#2C6BC0', x: '#235898', z: '#2C68B5', a: 0.5, b: 0.5 },
  bench: { t: '#24507F', x: '#163659', z: '#1C426C' },
  lnBld: { l: '#FFFFFF', la: 0.26 }, lnBldSoft: { l: '#FFFFFF', la: 0.1 },
  lnCtx: { l: '#FFFFFF', la: 0.2 }, lnCtxSoft: { l: '#FFFFFF', la: 0.09 },
  ctxWalk: { t: '#5AA3FF', a: 0.045 }, ctxZebra: { t: '#FFFFFF', a: 0.2 },
  lnGuide: { l: '#FFFFFF', la: 0.42 }, lnWin: { l: '#FFFFFF', la: 0.2 },
};

const THEMES = { light: LIGHT, dark: DARK };

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** Palette texture data: 4 rows × N materials, RGBA8. `over` = { material: { a, b, la, t, … } } changes single
 *  entries of the theme (the stack view makes its glass lighter and the cleaning trace stronger this way). */
function paletteData(theme, over) {
  const P = THEMES[theme], n = MAT_NAMES.length, out = new Uint8Array(n * 4 * 4);
  MAT_NAMES.forEach((name, i) => {
    const e = over && over[name] ? { ...P[name], ...over[name] } : P[name] || {};
    const top = hex(e.t || '#FF00FF'), rx = hex(e.x || e.t || '#FF00FF'), lz = hex(e.z || e.t || '#FF00FF'), ln = hex(e.l || e.t || '#FF00FF');
    const rows = [[...top, Math.round((e.a ?? 1) * 255)], [...rx, Math.round((e.b ?? 1) * 255)], [...lz, 255], [...ln, Math.round((e.la ?? 1) * 255)]];
    rows.forEach((rgba, r) => out.set(rgba, (r * n + i) * 4));
  });
  return out;
}

/* ================================================================== levels */

const WALL_H = 2.0;      // section cut height (v2: taller walls, partitions are frosted glass)
const FLOOR_H = 3.4;     // floor-to-floor height
const SLAB_T = 0.42;
const T_INT = 0.2, T_EXT = 0.2, T_GLASS = 0.2, T_LIFT = 0.14;   // one wall thickness everywhere
// footprint: main block + west conference wing + north-east service annex (the same on every level)
const SLABS = [
  [0, 0, 30, 19],          // main block
  [0, 19, 11, 25.6],       // west wing
  [21.1, -4.4, 30, 0],     // service annex
];
const OUTLINE = [[0, 0], [21.1, 0], [21.1, -4.4], [30, -4.4], [30, 19], [11, 19], [11, 25.6], [0, 25.6]];
const PLAN = { x0: 0, z0: -4.4, x1: 30, z1: 25.6 };   // bounding box of the footprint

const LEVELS = [0, 1, 2, 3, 4];   // 0 = B1 (basement) … 4 = top floor
const FLOORS = [1, 2, 3];         // modelled in full and switchable; the rest are outlines
/** height of a level's floor (fractional levels interpolate — used while the view slides) */
const levelY = (lv) => (lv - 1) * FLOOR_H;
const floorName = (lv) => (lv <= 0 ? 'B1' : String(Math.round(lv)));
const ROOF_Y = levelY(LEVELS[LEVELS.length - 1]) + FLOOR_H;
const BASE_Y = levelY(LEVELS[0]) - SLAB_T;
const SHAFT_TOP = levelY(LEVELS[LEVELS.length - 1]) + 2.35;

/* ================================================================== layout */

const CORE_ROOMS = [
  { id: 'stairs', name: 'Stairs', r: [15.4, 0.3, 21.2, 1.85], mat: 'floorCore' },
  { id: 'lifts', name: 'Lift core', r: [15.4, 1.85, 21.2, 4.35], mat: 'floorCore' },
  { id: 'liftLobby', name: 'Lift lobby', r: [15.4, 4.35, 21.2, 5.4], mat: 'floorCorr' },
];
// corridors are the same on every floor; `entry` = nav node a robot starts a cleaning job from
const MAIN_CORR = { id: 'mainCorr', name: 'Main corridor', r: [0.3, 5.4, 30, 8.0], mat: 'floorCorr', corridor: true };
const SOUTH_CORR = { id: 'southCorr', name: 'South corridor', r: [0.3, 12.9, 30, 15.3], mat: 'floorCorr', corridor: true };
const WING_CORR = { id: 'wingCorr', name: 'West corridor', r: [4.6, 15.3, 7.0, 25.6], mat: 'floorCorr', corridor: true };
const LINK_CORR = { id: 'link', name: 'Link corridor', r: [11.7, 8.0, 14.1, 12.9], mat: 'floorCorr', corridor: true };

// walls: axis 'x' = runs along X at constant z ; 'z' = runs along Z at constant x
// o = openings [centre, width] ; kind: solid | ext | glass | lift. Walls facing the viewer
// (the +X and +Z sides of the footprint) are cut away and therefore not listed.
const SHELL_WALLS = [
  { axis: 'x', at: 0.15, from: 0, to: 21.2, kind: 'ext' },
  { axis: 'x', at: -4.3, from: 21.1, to: 30, kind: 'ext' },
  { axis: 'z', at: 21.2, from: -4.4, to: 0.05, kind: 'ext' },
  { axis: 'z', at: 0.15, from: 0.25, to: 25.6, kind: 'ext' },
];
const CORE_WALLS = [
  { axis: 'z', at: 15.4, from: 0.3, to: 5.4 },
  { axis: 'z', at: 21.2, from: 0.3, to: 5.4 },
  { axis: 'z', at: 25.6, from: 0.3, to: 5.4 },
  { axis: 'x', at: 1.85, from: 15.4, to: 21.2 },
  { axis: 'x', at: 4.35, from: 15.4, to: 21.2, kind: 'lift', o: [[16.9, 1.3], [19.7, 1.3]] },
  { axis: 'z', at: 18.3, from: 1.85, to: 4.35, kind: 'lift' },
];
// middle & south bands and the west wing (rooms either side of the corridors)
const BAND_WALLS = [
  { axis: 'x', at: 8.0, from: 0.3, to: 7.0, o: [[4.6, 1.4]] },
  { axis: 'z', at: 7.0, from: 8.0, to: 12.9 },
  { axis: 'x', at: 12.9, from: 0.3, to: 7.0 },
  { axis: 'x', at: 8.0, from: 19.0, to: 30, kind: 'glass', o: [[21.8, 1.4]] },
  { axis: 'z', at: 19.0, from: 8.0, to: 12.9 },
  { axis: 'x', at: 12.9, from: 19.0, to: 30 },
  { axis: 'x', at: 15.3, from: 0.3, to: 20.4, o: [[2.45, 1.3], [5.8, 2.4], [9.0, 1.3], [12.9, 1.3], [17.9, 1.3]] },
  { axis: 'z', at: 4.6, from: 15.3, to: 25.6, o: [[22.3, 1.3]] },
  { axis: 'z', at: 7.0, from: 15.3, to: 25.6, o: [[20.5, 1.1], [23.8, 1.1]] },
  { axis: 'z', at: 11.0, from: 15.3, to: 19 },
  { axis: 'z', at: 15.4, from: 15.3, to: 19 },
  { axis: 'z', at: 20.4, from: 15.3, to: 19 },
  { axis: 'x', at: 19.0, from: 0.3, to: 4.6 },
  { axis: 'x', at: 19.0, from: 7.0, to: 11.0 },
  { axis: 'x', at: 22.0, from: 7.0, to: 11.0, kind: 'glass' },
];
// three rooms west of the core (floors 1 and 3)
const NORTH3_WALLS = [
  { axis: 'z', at: 5.2, from: 0.3, to: 5.4 },
  { axis: 'z', at: 10.4, from: 0.3, to: 5.4 },
  { axis: 'x', at: 5.4, from: 0.3, to: 10.4, o: [[2.75, 1.3], [7.8, 1.3]] },
  { axis: 'x', at: 5.4, from: 10.4, to: 15.4, kind: 'glass', o: [[12.9, 1.3]] },
];
// floors 2–3: the open lobby band becomes rooms either side of a north–south link corridor
const linkWalls = (o = {}) => [
  { axis: 'x', at: 8.0, from: 7.0, to: 11.7, o: o.nw },
  { axis: 'x', at: 8.0, from: 14.1, to: 19.0, o: o.ne },
  { axis: 'z', at: 11.7, from: 8.0, to: 12.9, o: o.w },
  { axis: 'z', at: 14.1, from: 8.0, to: 12.9, o: o.e },
  { axis: 'x', at: 12.9, from: 7.0, to: 11.7, o: o.sw },
  { axis: 'x', at: 12.9, from: 14.1, to: 19.0, o: o.se },
];

// traffic locks (capsules a→b with radius r): one robot at a time — junctions and the corridor
// in front of doors where robots cross the opposite lane. Keep ≥ 1 unit between locks.
// Locks sharing a `grp` are granted together when a path runs through several of them.
const LOCKS_1 = [
  { id: 'kSTCF', a: [2.75, 6.73], b: [4.6, 6.73], r: 0.8 },
  { id: 'kOA', a: [7.8, 6.73], b: [7.8, 6.73], r: 0.8 },
  { id: 'jMT', a: [12.9, 6.6], b: [12.9, 6.6], r: 1.75, grp: 'spine' },
  { id: 'jLC', a: [12.9, 10.3], b: [12.9, 10.3], r: 0.85, grp: 'spine' },
  { id: 'jSC', a: [12.9, 14.1], b: [12.9, 14.1], r: 1.75, grp: 'spine' },
  { id: 'kLA', a: [16.9, 6.73], b: [16.9, 6.73], r: 0.7 },
  { id: 'kLBWSOB', a: [19.7, 6.73], b: [23.4, 6.73], r: 0.75 },
  { id: 'kHB', a: [27.8, 6.73], b: [27.8, 6.73], r: 0.85 },
  // west area (south corridor west end + west corridor): one robot at a time, so transit never
  // meets the scrubber head-on while it cleans there; granted together through grp 'west'
  { id: 'zSW', a: [1.0, 14.1], b: [7.9, 14.1], r: 1.25, grp: 'west', whole: true },
  { id: 'zWG', a: [5.8, 16.0], b: [5.8, 24.9], r: 1.25, grp: 'west', whole: true },
  { id: 'k104', a: [17.9, 14.1], b: [17.9, 14.1], r: 0.8 },
  { id: 'kLG', a: [22.5, 14.1], b: [22.5, 14.1], r: 0.8 },
];

/* Navigation graph. lane:1 nodes sit on corridor centre lines; robots keep right on lane edges. */
const NAV_1 = {
  nodes: {
    M_W: [1.2, 6.73, 1], M_ST: [2.75, 6.73, 1], M_CF: [4.6, 6.73, 1], M_OA: [7.8, 6.73, 1], M_X: [10.0, 6.73, 1], M_MT: [12.9, 6.73, 1],
    M_LA: [16.9, 6.73, 1], M_LB: [19.7, 6.73, 1], M_WS: [21.8, 6.73, 1], M_OB: [23.4, 6.73, 1], M_HB: [27.8, 6.73, 1], M_E: [29.2, 6.73, 1],
    L_C: [12.9, 10.45, 1],
    S_W: [1.2, 14.1, 1], S_101: [2.45, 14.1, 1], S_WC: [5.8, 14.1, 1], S_102: [9.0, 14.1, 1], S_C: [12.9, 14.1, 1], S_104: [17.9, 14.1, 1], S_LG: [22.5, 14.1, 1], S_E: [29.0, 14.1, 1],
    W_A: [5.8, 17.6, 1], W_F: [5.8, 20.5, 1], W_C: [5.8, 22.3, 1], W_Q: [5.8, 23.8, 1], W_E: [5.8, 24.9, 1],
    ST_i: [2.75, 4.25, 0], ST_p: [2.3, 2.6, 0], OA_i: [7.8, 4.25, 0], OA_p: [7.8, 3.1, 0], MT_i: [12.9, 4.35, 0],
    OB_i: [23.4, 4.25, 0], OB_p: [23.4, 3.05, 0], HB_i: [27.8, 3.9, 0], D1: [27.5, 1.35, 0], D2: [29.0, 1.35, 0],
    CF_i: [4.6, 9.15, 0], CF_p: [2.05, 10.4, 0], WS_i: [21.8, 9.15, 0], WS_p: [22.55, 10.55, 0],
    R1_i: [2.45, 16.45, 0], R2_i: [9.0, 16.45, 0], R3_i: [12.9, 16.45, 0], R4_i: [17.9, 16.45, 0], LG_p: [23.4, 16.8, 0],
    CR_i: [3.9, 22.3, 0], FR_i: [7.9, 20.5, 0], QR_i: [7.9, 23.8, 0],
    R_P: [11.42, 10.2, 0], LA_w: [16.9, 5.08, 0], LB_w: [19.7, 5.08, 0],
  },
  edges: [
    'M_W-M_ST', 'M_ST-M_CF', 'M_CF-M_OA', 'M_OA-M_X', 'M_X-M_MT', 'M_MT-M_LA', 'M_LA-M_LB', 'M_LB-M_WS', 'M_WS-M_OB', 'M_OB-M_HB', 'M_HB-M_E',
    'M_MT-L_C', 'L_C-S_C',
    'S_W-S_101', 'S_101-S_WC', 'S_WC-S_102', 'S_102-S_C', 'S_C-S_104', 'S_104-S_LG', 'S_LG-S_E',
    'S_WC-W_A', 'W_A-W_F', 'W_F-W_C', 'W_C-W_Q', 'W_Q-W_E', 'W_C-CR_i', 'W_F-FR_i', 'W_Q-QR_i',
    'M_ST-ST_i', 'ST_i-ST_p', 'M_OA-OA_i', 'OA_i-OA_p', 'M_MT-MT_i', 'M_OB-OB_i', 'OB_i-OB_p',
    'M_HB-HB_i', 'HB_i-D1', 'HB_i-D2', 'M_CF-CF_i', 'CF_i-CF_p', 'M_WS-WS_i', 'WS_i-WS_p',
    'S_101-R1_i', 'S_102-R2_i', 'S_C-R3_i', 'S_104-R4_i', 'S_LG-LG_p', 'L_C-R_P', 'M_LA-LA_w', 'M_LB-LB_w',
  ],
  places: {
    ST_p: 'Storage', OA_p: 'Office A', MT_i: 'Meeting room', OB_p: 'Office B', D1: 'Robot hub', D2: 'Robot hub',
    CF_p: 'Café', WS_p: 'Workspace', R3_i: 'Room 1.03', R4_i: 'Room 1.04', LG_p: 'Lounge', R_P: 'Reception',
    CR_i: 'Conference room', LA_w: 'Lift A', LB_w: 'Lift B',
  },
};
/** a floor's graph from another one: drop / add nodes and edges */
function deriveNav(base, { drop = [], nodes = {}, edges = [], dropEdges = [], places }) {
  const n = { ...base.nodes, ...nodes };
  for (const id of drop) delete n[id];
  const e = base.edges.filter((s) => !dropEdges.includes(s) && s.split('-').every((id) => id in n)).concat(edges);
  return { nodes: n, edges: e, places };
}
const NAV_2 = deriveNav(NAV_1, {
  drop: ['OA_i', 'OA_p', 'R_P'],
  nodes: { OO_i: [10.85, 10.45, 0], FP_i: [14.95, 10.45, 0] },
  edges: ['L_C-OO_i', 'L_C-FP_i'],
  places: {
    ST_p: 'Studio', MT_i: 'Board room', OB_p: 'Print room', D1: 'Robot bay', D2: 'Robot bay', HB_i: 'Robot bay', CF_p: 'Kitchen',
    WS_p: 'Team space', R1_i: 'Meeting 2.11', R2_i: 'Meeting 2.12', R3_i: 'Meeting 2.13', R4_i: 'Room 2.14', LG_p: 'Breakout',
    CR_i: 'Training room', LA_w: 'Lift A', LB_w: 'Lift B',
  },
});
const NAV_3 = deriveNav(NAV_1, {
  drop: ['R_P', 'D1', 'D2', 'CF_p', 'ST_p', 'OA_p'],
  nodes: {
    HK_d: [23.4, 1.35, 0], LG_i: [22.5, 15.95, 0], BF_d: [19.85, 10.45, 0],
    M_R5: [9.35, 6.73, 1], R5_i: [9.35, 9.2, 0], S_R6: [16.5, 14.1, 1], R6_i: [16.5, 11.85, 0],
  },
  dropEdges: ['S_LG-LG_p', 'M_OA-M_X', 'S_C-S_104'],
  edges: ['OB_p-HK_d', 'S_LG-LG_i', 'LG_i-LG_p', 'WS_p-BF_d', 'M_OA-M_R5', 'M_R5-M_X', 'M_R5-R5_i', 'S_C-S_R6', 'S_R6-S_104', 'S_R6-R6_i'],
  places: {
    ST_i: 'Room 3.01', OA_i: 'Room 3.02', MT_i: 'Room 3.03', OB_p: 'Housekeeping', HK_d: 'Housekeeping', HB_i: 'Room 3.04',
    WS_p: 'Breakfast room', BF_d: 'Breakfast room', R5_i: 'Room 3.05', R6_i: 'Room 3.06',
    R1_i: 'Room 3.07', R2_i: 'Room 3.08', R3_i: 'Room 3.09', R4_i: 'Room 3.10', LG_p: 'Suite 3.11', CR_i: 'Room 3.12',
    FR_i: 'Room 3.13', QR_i: 'Room 3.14', LA_w: 'Lift A', LB_w: 'Lift B',
  },
});
const NAVS = { 1: NAV_1, 2: NAV_2, 3: NAV_3 };
const NAV = NAV_1;

/* One entry per floor. rooms[].entry = nav node inside the room: the room can be given to a cleaner. */
const PLANS = {
  1: {
    name: 'Lobby & services',
    rooms: [
      { id: 'storage', name: 'Storage', r: [0.3, 0.3, 5.2, 5.4], mat: 'floorRoom', entry: 'ST_i' },
      { id: 'officeA', name: 'Office A', r: [5.2, 0.3, 10.4, 5.4], mat: 'floorRoom', entry: 'OA_i' },
      { id: 'meeting', name: 'Meeting room', r: [10.4, 0.3, 15.4, 5.4], mat: 'floorRoom', entry: 'MT_i' },
      ...CORE_ROOMS,
      { id: 'officeB', name: 'Office B', r: [21.2, 0.3, 25.6, 5.4], mat: 'floorRoom', entry: 'OB_i' },
      { id: 'hub', name: 'Robot hub', r: [25.6, 0.3, 30, 5.4], mat: 'floorHub', entry: 'HB_i' },
      { id: 'server', name: 'Server room', r: [21.2, -4.2, 25.6, 0.15], mat: 'floorCore' },
      { id: 'loading', name: 'Loading bay', r: [25.6, -4.2, 30, 0.15], mat: 'floorHub' },
      MAIN_CORR,
      { id: 'cafe', name: 'Café', r: [0.3, 8.0, 7.0, 12.9], mat: 'floorCafe', entry: 'CF_i' },
      { id: 'lobby', name: 'Lobby', r: [7.0, 8.0, 19.0, 12.9], mat: 'floorLobby', entry: 'L_C' },
      { id: 'workspace', name: 'Workspace', r: [19.0, 8.0, 30, 12.9], mat: 'floorRoom', entry: 'WS_i' },
      SOUTH_CORR,
      { id: 'r101', name: 'Room 1.01', r: [0.3, 15.3, 4.6, 19], mat: 'floorRoom', entry: 'R1_i' },
      WING_CORR,
      { id: 'r102', name: 'Room 1.02', r: [7.0, 15.3, 11.0, 19], mat: 'floorRoom', entry: 'R2_i' },
      { id: 'r103', name: 'Room 1.03', r: [11.0, 15.3, 15.4, 19], mat: 'floorRoom', entry: 'R3_i' },
      { id: 'r104', name: 'Room 1.04', r: [15.4, 15.3, 20.4, 19], mat: 'floorRoom', entry: 'R4_i' },
      { id: 'lounge', name: 'Lounge', r: [20.4, 15.3, 30, 19], mat: 'floorRoom', entry: 'LG_p' },
      { id: 'conference', name: 'Conference room', r: [0.3, 19, 4.6, 25.6], mat: 'floorRoom', entry: 'CR_i' },
      { id: 'focus', name: 'Focus room', r: [7.0, 19, 11.0, 22.0], mat: 'floorRoom', entry: 'FR_i' },
      { id: 'quiet', name: 'Quiet room', r: [7.0, 22.0, 11.0, 25.6], mat: 'floorLobby', entry: 'QR_i' },
    ],
    walls: [
      ...SHELL_WALLS,
      { axis: 'x', at: 0.15, from: 21.2, to: 30, o: [[21.95, 1.0], [26.3, 1.2]] },
      { axis: 'z', at: 25.6, from: -4.2, to: 0.05 },
      ...CORE_WALLS, ...NORTH3_WALLS,
      { axis: 'x', at: 5.4, from: 21.2, to: 30, o: [[23.4, 1.3], [27.8, 1.8]] },
      ...BAND_WALLS,
    ],
    // sliding doors: side = which face of the wall carries the panel (+1 → +Z face, -1 → -Z face)
    doors: [
      { id: 'storage', name: 'Storage', x: 2.75, z: 5.4, w: 1.3, side: 1 },
      { id: 'officeA', name: 'Office A', x: 7.8, z: 5.4, w: 1.3, side: 1 },
      { id: 'meeting', name: 'Meeting room', x: 12.9, z: 5.4, w: 1.3, side: 1, glass: true },
      { id: 'officeB', name: 'Office B', x: 23.4, z: 5.4, w: 1.3, side: 1 },
      { id: 'hub', name: 'Robot hub', x: 27.8, z: 5.4, w: 1.8, side: 1, double: true },
      { id: 'cafe', name: 'Café', x: 4.6, z: 8.0, w: 1.4, side: -1 },
      { id: 'workspace', name: 'Workspace', x: 21.8, z: 8.0, w: 1.4, side: -1, glass: true },
      { id: 'r101', name: 'Room 1.01', x: 2.45, z: 15.3, w: 1.3, side: -1 },
      { id: 'r102', name: 'Room 1.02', x: 9.0, z: 15.3, w: 1.3, side: -1 },
      { id: 'r103', name: 'Room 1.03', x: 12.9, z: 15.3, w: 1.3, side: -1 },
      { id: 'r104', name: 'Room 1.04', x: 17.9, z: 15.3, w: 1.3, side: -1 },
    ],
    locks: LOCKS_1,
    labels: [
      { t: 'Storage', x: 2.7, z: 4.55 }, { t: 'Office A', x: 7.8, z: 4.55 }, { t: 'Meeting', x: 12.9, z: 4.85 },
      { t: 'Office B', x: 23.4, z: 4.55 }, { t: 'Robot hub', x: 27.8, z: 3.1 },
      { t: 'Server room', x: 22.85, z: -1.5 }, { t: 'Loading bay', x: 27.55, z: -1.5 },
      { t: 'Main corridor', x: 9.6, z: 6.75 }, { t: 'Café', x: 4.2, z: 9.55 }, { t: 'Lobby', x: 12.4, z: 12.15 },
      { t: 'Workspace', x: 21.6, z: 12.25 }, { t: 'South corridor', x: 21.5, z: 14.1 },
      { t: 'Room 1.01', x: 2.1, z: 16.0 }, { t: 'Room 1.02', x: 8.55, z: 15.95 }, { t: 'Room 1.03', x: 13.2, z: 18.55 },
      { t: 'Room 1.04', x: 18.6, z: 18.55 }, { t: 'Lounge', x: 22.6, z: 18.4 },
      { t: 'Conference', x: 2.45, z: 25.15 }, { t: 'Focus room', x: 9.0, z: 20.38 }, { t: 'Quiet room', x: 9.0, z: 25.15 },
      { t: 'West wing', x: 5.8, z: 25.1 },
    ],
    furnish: furnish1,
  },
  2: {
    name: 'Offices',
    rooms: [
      { id: 'studio', name: 'Studio', r: [0.3, 0.3, 7.8, 5.4], mat: 'floorRoom', entry: 'ST_i' },
      { id: 'board', name: 'Board room', r: [7.8, 0.3, 15.4, 5.4], mat: 'floorRoom', entry: 'MT_i' },
      ...CORE_ROOMS,
      { id: 'print', name: 'Print room', r: [21.2, 0.3, 25.6, 5.4], mat: 'floorRoom', entry: 'OB_i' },
      { id: 'bay', name: 'Robot bay', r: [25.6, 0.3, 30, 5.4], mat: 'floorHub', entry: 'HB_i' },
      { id: 'it', name: 'IT room', r: [21.2, -4.2, 25.6, 0.15], mat: 'floorCore' },
      { id: 'archive', name: 'Archive', r: [25.6, -4.2, 30, 0.15], mat: 'floorHub' },
      MAIN_CORR,
      { id: 'kitchen', name: 'Kitchen', r: [0.3, 8.0, 7.0, 12.9], mat: 'floorCafe', entry: 'CF_i' },
      { id: 'open', name: 'Open office', r: [7.0, 8.0, 11.7, 12.9], mat: 'floorRoom', entry: 'OO_i' },
      LINK_CORR,
      { id: 'pods', name: 'Focus pods', r: [14.1, 8.0, 19.0, 12.9], mat: 'floorLobby', entry: 'FP_i' },
      { id: 'team', name: 'Team space', r: [19.0, 8.0, 30, 12.9], mat: 'floorRoom', entry: 'WS_i' },
      SOUTH_CORR,
      { id: 'm211', name: 'Meeting 2.11', r: [0.3, 15.3, 4.6, 19], mat: 'floorRoom', entry: 'R1_i' },
      WING_CORR,
      { id: 'm212', name: 'Meeting 2.12', r: [7.0, 15.3, 11.0, 19], mat: 'floorRoom', entry: 'R2_i' },
      { id: 'm213', name: 'Meeting 2.13', r: [11.0, 15.3, 15.4, 19], mat: 'floorRoom', entry: 'R3_i' },
      { id: 'r214', name: 'Room 2.14', r: [15.4, 15.3, 20.4, 19], mat: 'floorRoom', entry: 'R4_i' },
      { id: 'breakout', name: 'Breakout', r: [20.4, 15.3, 30, 19], mat: 'floorLobby', entry: 'LG_p' },
      { id: 'training', name: 'Training room', r: [0.3, 19, 4.6, 25.6], mat: 'floorRoom', entry: 'CR_i' },
      { id: 'booths', name: 'Phone booths', r: [7.0, 19, 11.0, 22.0], mat: 'floorRoom', entry: 'FR_i' },
      { id: 'library', name: 'Library', r: [7.0, 22.0, 11.0, 25.6], mat: 'floorLobby', entry: 'QR_i' },
    ],
    walls: [
      ...SHELL_WALLS,
      { axis: 'x', at: 0.15, from: 21.2, to: 30, o: [[21.95, 1.0], [26.3, 1.2]] },
      { axis: 'z', at: 25.6, from: -4.2, to: 0.05 },
      ...CORE_WALLS,
      { axis: 'z', at: 7.8, from: 0.3, to: 5.4 },
      { axis: 'x', at: 5.4, from: 0.3, to: 7.8, o: [[2.75, 1.3]] },
      { axis: 'x', at: 5.4, from: 7.8, to: 15.4, kind: 'glass', o: [[12.9, 1.3]] },
      { axis: 'x', at: 5.4, from: 21.2, to: 30, o: [[23.4, 1.3], [27.8, 1.8]] },
      ...BAND_WALLS,
      ...linkWalls({ w: [[10.45, 1.2]], e: [[10.45, 1.2]] }),
    ],
    doors: [
      { id: 'studio', name: 'Studio', x: 2.75, z: 5.4, w: 1.3, side: 1 },
      { id: 'board', name: 'Board room', x: 12.9, z: 5.4, w: 1.3, side: 1, glass: true },
      { id: 'print', name: 'Print room', x: 23.4, z: 5.4, w: 1.3, side: 1 },
      { id: 'bay', name: 'Robot bay', x: 27.8, z: 5.4, w: 1.8, side: 1, double: true },
      { id: 'kitchen', name: 'Kitchen', x: 4.6, z: 8.0, w: 1.4, side: -1 },
      { id: 'team', name: 'Team space', x: 21.8, z: 8.0, w: 1.4, side: -1, glass: true },
      { id: 'm211', name: 'Meeting 2.11', x: 2.45, z: 15.3, w: 1.3, side: -1, glass: true },
      { id: 'm212', name: 'Meeting 2.12', x: 9.0, z: 15.3, w: 1.3, side: -1, glass: true },
      { id: 'm213', name: 'Meeting 2.13', x: 12.9, z: 15.3, w: 1.3, side: -1, glass: true },
      { id: 'r214', name: 'Room 2.14', x: 17.9, z: 15.3, w: 1.3, side: -1 },
    ],
    locks: LOCKS_1,
    labels: [
      { t: 'Studio', x: 1.15, z: 3.35 }, { t: 'Board room', x: 10.6, z: 4.75 }, { t: 'Print room', x: 23.4, z: 2.0 },
      { t: 'Robot bay', x: 27.8, z: 3.1 }, { t: 'IT room', x: 23.0, z: -0.55 }, { t: 'Archive', x: 26.9, z: -1.55 },
      { t: 'Main corridor', x: 9.6, z: 6.75 }, { t: 'Kitchen', x: 2.15, z: 11.5 }, { t: 'Open office', x: 9.2, z: 12.4 },
      { t: 'Focus pods', x: 16.4, z: 10.3 }, { t: 'Team space', x: 22.7, z: 12.35 }, { t: 'South corridor', x: 21.5, z: 14.1 },
      { t: 'Meeting 2.11', x: 2.45, z: 16.1 }, { t: 'Meeting 2.12', x: 8.6, z: 16.0 }, { t: 'Meeting 2.13', x: 13.2, z: 16.05 },
      { t: 'Room 2.14', x: 17.9, z: 17.45 }, { t: 'Breakout', x: 25.6, z: 16.0 },
      { t: 'Training', x: 2.2, z: 25.15 }, { t: 'Booths', x: 8.65, z: 19.5 }, { t: 'Library', x: 8.5, z: 22.4 },
      { t: 'West wing', x: 5.8, z: 25.1 },
    ],
    furnish: furnish2,
  },
  3: {
    name: 'Guest rooms',
    rooms: [
      { id: 'r301', name: 'Room 3.01', r: [0.3, 0.3, 5.2, 5.4], mat: 'floorRoom', entry: 'ST_i' },
      { id: 'r302', name: 'Room 3.02', r: [5.2, 0.3, 10.4, 5.4], mat: 'floorRoom', entry: 'OA_i' },
      { id: 'r303', name: 'Room 3.03', r: [10.4, 0.3, 15.4, 5.4], mat: 'floorRoom', entry: 'MT_i' },
      ...CORE_ROOMS,
      { id: 'hk', name: 'Housekeeping', r: [21.2, 0.3, 25.6, 5.4], mat: 'floorHub', entry: 'OB_i' },
      { id: 'r304', name: 'Room 3.04', r: [25.6, 0.3, 30, 5.4], mat: 'floorRoom', entry: 'HB_i' },
      { id: 'laundry', name: 'Laundry', r: [21.2, -4.2, 25.6, 0.15], mat: 'floorCore' },
      { id: 'linen', name: 'Linen store', r: [25.6, -4.2, 30, 0.15], mat: 'floorHub' },
      MAIN_CORR,
      { id: 'glounge', name: 'Guest lounge', r: [0.3, 8.0, 7.0, 12.9], mat: 'floorCafe', entry: 'CF_i' },
      { id: 'r305', name: 'Room 3.05', r: [7.0, 8.0, 11.7, 12.9], mat: 'floorRoom', entry: 'R5_i' },
      LINK_CORR,
      { id: 'r306', name: 'Room 3.06', r: [14.1, 8.0, 19.0, 12.9], mat: 'floorRoom', entry: 'R6_i' },
      { id: 'breakfast', name: 'Breakfast room', r: [19.0, 8.0, 30, 12.9], mat: 'floorCafe', entry: 'WS_i' },
      SOUTH_CORR,
      { id: 'r307', name: 'Room 3.07', r: [0.3, 15.3, 4.6, 19], mat: 'floorRoom', entry: 'R1_i' },
      WING_CORR,
      { id: 'r308', name: 'Room 3.08', r: [7.0, 15.3, 11.0, 19], mat: 'floorRoom', entry: 'R2_i' },
      { id: 'r309', name: 'Room 3.09', r: [11.0, 15.3, 15.4, 19], mat: 'floorRoom', entry: 'R3_i' },
      { id: 'r310', name: 'Room 3.10', r: [15.4, 15.3, 20.4, 19], mat: 'floorRoom', entry: 'R4_i' },
      { id: 'suite', name: 'Suite 3.11', r: [20.4, 15.3, 30, 19], mat: 'floorRoom', entry: 'LG_i' },
      { id: 'r312', name: 'Room 3.12', r: [0.3, 19, 4.6, 25.6], mat: 'floorRoom', entry: 'CR_i' },
      { id: 'r313', name: 'Room 3.13', r: [7.0, 19, 11.0, 22.0], mat: 'floorRoom', entry: 'FR_i' },
      { id: 'r314', name: 'Room 3.14', r: [7.0, 22.0, 11.0, 25.6], mat: 'floorRoom', entry: 'QR_i' },
    ],
    walls: [
      ...SHELL_WALLS,
      { axis: 'x', at: 0.15, from: 21.2, to: 30, o: [[21.95, 1.0]] },
      { axis: 'z', at: 25.6, from: -4.2, to: 0.05, o: [[-2.0, 1.0]] },
      ...CORE_WALLS, ...NORTH3_WALLS,
      { axis: 'x', at: 5.4, from: 21.2, to: 30, o: [[23.4, 1.3], [27.8, 1.3]] },
      ...BAND_WALLS,
      ...linkWalls({ nw: [[9.35, 1.1]], se: [[16.5, 1.1]] }),
      { axis: 'x', at: 15.3, from: 20.4, to: 30, o: [[22.5, 1.3]] },
    ],
    doors: [
      { id: 'r301', name: 'Room 3.01', x: 2.75, z: 5.4, w: 1.3, side: 1 },
      { id: 'r302', name: 'Room 3.02', x: 7.8, z: 5.4, w: 1.3, side: 1 },
      { id: 'r303', name: 'Room 3.03', x: 12.9, z: 5.4, w: 1.3, side: 1 },
      { id: 'hk', name: 'Housekeeping', x: 23.4, z: 5.4, w: 1.3, side: 1 },
      { id: 'r304', name: 'Room 3.04', x: 27.8, z: 5.4, w: 1.3, side: 1 },
      { id: 'glounge', name: 'Guest lounge', x: 4.6, z: 8.0, w: 1.4, side: -1, glass: true },
      { id: 'r305', name: 'Room 3.05', x: 9.35, z: 8.0, w: 1.1, side: -1 },
      { id: 'breakfast', name: 'Breakfast room', x: 21.8, z: 8.0, w: 1.4, side: -1, glass: true },
      { id: 'r306', name: 'Room 3.06', x: 16.5, z: 12.9, w: 1.1, side: 1 },
      { id: 'r307', name: 'Room 3.07', x: 2.45, z: 15.3, w: 1.3, side: -1 },
      { id: 'r308', name: 'Room 3.08', x: 9.0, z: 15.3, w: 1.3, side: -1 },
      { id: 'r309', name: 'Room 3.09', x: 12.9, z: 15.3, w: 1.3, side: -1 },
      { id: 'r310', name: 'Room 3.10', x: 17.9, z: 15.3, w: 1.3, side: -1 },
      { id: 'suite', name: 'Suite 3.11', x: 22.5, z: 15.3, w: 1.3, side: -1 },
    ],
    // no lawnmower runs in the south-west corridor here, so the west area needs no exclusive lock
    locks: LOCKS_1.filter((l) => l.grp !== 'west'),
    labels: [
      { t: 'Room 3.01', x: 2.0, z: 3.5 }, { t: 'Room 3.02', x: 7.8, z: 3.4 }, { t: 'Room 3.03', x: 11.9, z: 3.6 },
      { t: 'Housekeeping', x: 23.4, z: 2.25 }, { t: 'Room 3.04', x: 27.6, z: 3.3 },
      { t: 'Laundry', x: 23.4, z: -0.6 }, { t: 'Linen store', x: 27.0, z: -0.6 },
      { t: 'Main corridor', x: 9.6, z: 6.75 }, { t: 'Guest lounge', x: 3.4, z: 9.55 }, { t: 'Room 3.05', x: 8.9, z: 9.6 },
      { t: 'Room 3.06', x: 16.0, z: 11.35 }, { t: 'Breakfast room', x: 22.0, z: 11.95 }, { t: 'South corridor', x: 21.5, z: 14.1 },
      { t: 'Room 3.07', x: 1.9, z: 16.15 }, { t: 'Room 3.08', x: 9.0, z: 15.95 }, { t: 'Room 3.09', x: 12.9, z: 15.95 },
      { t: 'Room 3.10', x: 17.0, z: 17.4 }, { t: 'Suite 3.11', x: 24.6, z: 16.95 },
      { t: 'Room 3.12', x: 2.3, z: 22.55 }, { t: 'Room 3.13', x: 8.3, z: 21.68 }, { t: 'Room 3.14', x: 8.6, z: 22.78 },
      { t: 'West wing', x: 5.8, z: 25.1 },
    ],
    furnish: furnish3,
  },
};

/* Cleaning zones the robots' own programs use (furniture-free rectangles) */
const ZONES = {
  southWest: { floor: 1, name: 'South corridor', r: [1.0, 13.06, 8.5, 15.14], axis: 'x', width: 0.78, channel: 0 },
  wing: { floor: 1, name: 'West corridor', r: [4.85, 15.7, 6.75, 24.9], axis: 'z', width: 0.78, channel: 0 },
  lobbyEast: { floor: 1, name: 'Lobby', r: [14.4, 8.42, 17.9, 12.5], axis: 'x', width: 0.66, channel: 1 },
  breakout2: { floor: 2, name: 'Breakout', r: [21.0, 15.6, 27.6, 17.85], axis: 'x', width: 0.66, channel: 1 },
  wing3: { floor: 3, name: 'West corridor', r: [4.85, 15.7, 6.75, 24.9], axis: 'z', width: 0.78, channel: 0 },
  bfast3: { floor: 3, name: 'Breakfast room', r: [20.3, 8.45, 23.6, 12.45], axis: 'x', width: 0.66, channel: 1 },
};

/* Corridor sections a cleaner can be sent to (long corridors are split so a job stays short) */
const CORRIDOR_SECTIONS = [
  { id: 'mainW', name: 'Main corridor · west', r: [0.3, 5.4, 10.4, 8.0] },
  { id: 'mainC', name: 'Main corridor · centre', r: [10.4, 5.4, 21.2, 8.0] },
  { id: 'mainE', name: 'Main corridor · east', r: [21.2, 5.4, 30, 8.0] },
  { id: 'southW', name: 'South corridor · west', r: [0.3, 12.9, 11.0, 15.3] },
  { id: 'southC', name: 'South corridor · centre', r: [11.0, 12.9, 20.4, 15.3] },
  { id: 'southE', name: 'South corridor · east', r: [20.4, 12.9, 30, 15.3] },
  { id: 'wing', name: 'West corridor', r: [4.6, 15.3, 7.0, 25.6] },
];
const SECTIONS = {
  1: CORRIDOR_SECTIONS,
  2: [...CORRIDOR_SECTIONS, { id: 'link', name: 'Link corridor', r: [11.7, 8.0, 14.1, 12.9] }],
  3: [...CORRIDOR_SECTIONS, { id: 'link', name: 'Link corridor', r: [11.7, 8.0, 14.1, 12.9] }],
};

/** the demo site on the map (v3): a made-up building, placed in Munich where Olivaw is based */
const SITE = { name: 'Building A', sub: 'Demo site · Munich', lon: 11.5755, lat: 48.1374 };

const LAYOUT = {
  building: 'Building A',
  lifts: [
    { id: 'A', name: 'Lift A', x: 16.9, z: 3.1, doorZ: 4.35, shaft: [15.47, 1.92, 18.23, 4.28], cab: [2.1, 2.15] },
    { id: 'B', name: 'Lift B', x: 19.7, z: 3.1, doorZ: 4.35, shaft: [18.37, 1.92, 21.13, 4.28], cab: [2.1, 2.15] },
  ],
  levels: LEVELS,
  floors: PLANS,
  zones: ZONES,
};

/* ============================================================ robot models */
// parts: [mesh, x, y, z, sx, sy, sz, material, tag]   (local frame: +X = forward, y = up)
const ROBOT_TYPES = {
  scrubber: {
    kind: 'Cleaning', len: 0.96, wid: 0.82, h: 0.96,
    parts: [
      ['rbox', 0, 0.03, 0, 0.96, 0.16, 0.82, 'robotDark'],
      ['rbox', 0, 0.17, 0, 0.9, 0.6, 0.76, 'robotBody'],
      ['rbox', 0, 0.77, 0, 0.86, 0.07, 0.72, 'robotDark'],
      ['box', -0.36, 0.83, 0, 0.1, 0.13, 0.5, 'robotDark'],
      ['box', 0.452, 0.48, 0, 0.02, 0.05, 0.5, 'robotLight'],
      ['cyl', 0.12, 0.835, 0, 0.13, 0.035, 0.13, 'ledWork', 'led'],
      ['box', -0.5, 0.0, 0, 0.08, 0.06, 0.9, 'robotDark'],
    ],
    clean: { offset: -0.42 },
  },
  compact: {
    kind: 'Cleaning', len: 0.74, wid: 0.72, h: 0.82,
    parts: [
      ['rbox', 0, 0.03, 0, 0.74, 0.15, 0.72, 'robotDark'],
      ['rbox', 0, 0.17, 0, 0.7, 0.52, 0.68, 'robotBody'],
      ['box', 0.335, 0.32, 0, 0.05, 0.3, 0.5, 'robotDark'],
      ['box', 0.362, 0.44, -0.11, 0.012, 0.08, 0.07, 'robotEye'],
      ['box', 0.362, 0.44, 0.11, 0.012, 0.08, 0.07, 'robotEye'],
      ['box', -0.04, 0.27, 0.345, 0.42, 0.26, 0.012, 'robotAccent'],
      ['box', -0.04, 0.27, -0.345, 0.42, 0.26, 0.012, 'robotAccent'],
      ['rbox', 0, 0.69, 0, 0.64, 0.06, 0.62, 'robotBody2'],
      ['cyl', -0.16, 0.75, 0, 0.09, 0.035, 0.09, 'ledWork', 'led'],
      ['cyl', 0.3, 0.0, -0.22, 0.22, 0.03, 0.22, 'robotDark'],
      ['cyl', 0.3, 0.0, 0.22, 0.22, 0.03, 0.22, 'robotDark'],
    ],
    clean: { offset: 0.1 },
  },
  tray: {
    kind: 'Delivery', len: 0.64, wid: 0.64, h: 1.32,
    parts: [
      ['cyl', 0, 0.02, 0, 0.64, 0.2, 0.64, 'robotDark'],
      ['rbox2', 0, 0.22, 0, 0.5, 0.72, 0.48, 'robotBody'],
      ['rbox2', 0.02, 0.52, 0, 0.6, 0.035, 0.56, 'robotBody2'],
      ['rbox2', 0.02, 0.8, 0, 0.6, 0.035, 0.56, 'robotBody2'],
      ['box', 0.04, 0.555, 0, 0.3, 0.22, 0.3, 'parcel', 'parcel'],
      ['rbox2', 0, 0.94, 0, 0.46, 0.34, 0.44, 'robotBody'],
      ['rbox2', 0.19, 0.98, 0, 0.1, 0.24, 0.34, 'robotDark'],
      ['box', 0.243, 1.09, -0.07, 0.012, 0.05, 0.05, 'robotEye'],
      ['box', 0.243, 1.09, 0.07, 0.012, 0.05, 0.05, 'robotEye'],
      ['cyl', 0, 1.28, 0, 0.1, 0.04, 0.1, 'ledWork', 'led'],
    ],
  },
  cart: {
    kind: 'Logistics', len: 1.0, wid: 0.66, h: 0.98,
    parts: [
      ['rbox', 0, 0.03, 0, 1.0, 0.14, 0.66, 'robotDark'],
      ['rbox', 0, 0.17, 0, 0.94, 0.68, 0.62, 'robotBody'],
      ['box', -0.02, 0.33, 0.313, 0.8, 0.17, 0.012, 'robotBody2'],
      ['box', -0.02, 0.56, 0.313, 0.8, 0.17, 0.012, 'robotBody2'],
      ['box', -0.02, 0.33, -0.313, 0.8, 0.17, 0.012, 'robotBody2'],
      ['box', -0.02, 0.56, -0.313, 0.8, 0.17, 0.012, 'robotBody2'],
      ['rbox', 0, 0.85, 0, 0.94, 0.06, 0.62, 'robotDark'],
      ['box', 0.472, 0.5, 0, 0.02, 0.06, 0.42, 'robotLight'],
      ['cyl', 0.3, 0.91, 0, 0.15, 0.07, 0.15, 'robotDark'],
      ['cyl', -0.28, 0.91, 0, 0.1, 0.04, 0.1, 'ledWork', 'led'],
    ],
  },
  tower: {
    kind: 'Service', len: 0.58, wid: 0.58, h: 1.46,
    parts: [
      ['cyl', 0, 0.02, 0, 0.58, 0.16, 0.58, 'robotDark'],
      ['rbox2', -0.1, 0.18, 0, 0.2, 1.0, 0.26, 'robotBody'],
      ['rbox2', 0.04, 0.42, 0, 0.52, 0.03, 0.5, 'robotDark'],
      ['rbox2', 0.04, 0.68, 0, 0.52, 0.03, 0.5, 'robotDark'],
      ['rbox2', 0.04, 0.94, 0, 0.52, 0.03, 0.5, 'robotDark'],
      ['box', 0.06, 0.45, 0, 0.26, 0.18, 0.26, 'parcel', 'parcel'],
      ['rbox', -0.04, 1.16, 0, 0.18, 0.26, 0.34, 'robotDark'],
      ['box', 0.052, 1.27, -0.07, 0.012, 0.05, 0.05, 'robotEye'],
      ['box', 0.052, 1.27, 0.07, 0.012, 0.05, 0.05, 'robotEye'],
      ['cyl', -0.1, 1.42, 0, 0.08, 0.035, 0.08, 'ledWork', 'led'],
    ],
  },
};

// Robots are drawn ~15% larger than life so they read well next to the architecture.
const ROBOT_SCALE = 1.15;
for (const T of Object.values(ROBOT_TYPES)) {
  T.len *= ROBOT_SCALE; T.wid *= ROBOT_SCALE; T.h *= ROBOT_SCALE;
  T.parts = T.parts.map(([m, x, y, z, sx, sy, sz, mat, tag]) => [m, x * ROBOT_SCALE, y * ROBOT_SCALE, z * ROBOT_SCALE, sx * ROBOT_SCALE, sy * ROBOT_SCALE, sz * ROBOT_SCALE, mat, tag]);
  if (T.clean) T.clean.offset *= ROBOT_SCALE;
}

/* ======================================================== geometry builder */

/**
 * Build the static geometry of every modelled floor (each at its own height) plus the dynamic
 * object descriptions (doors, lifts) the simulation animates.
 */
function buildWorld() {
  const floors = {};
  for (const k of FLOORS) floors[k] = buildFloor(k);
  const doors = FLOORS.flatMap((k) => PLANS[k].doors.map((d) => ({ ...d, floor: k, key: `${k}:${d.id}` })));
  const lifts = LAYOUT.lifts.map((l) => ({ ...l }));
  const { x0, z0, x1, z1 } = PLAN;
  return { floors, doors, lifts, top: SHAFT_TOP, bounds: { x0, x1, z0, z1, y0: BASE_Y, y1: ROOF_Y }, outline: OUTLINE };
}

/** move a packed array to another height: `idx` = offsets of the y components inside one record */
function shiftY(arr, stride, idx, dy) {
  if (!dy) return arr;
  for (let i = 0; i < arr.length; i += stride) for (const k of idx) arr[i + k] += dy;
  return arr;
}

function buildFloor(k) {
  const P = PLANS[k];
  const B = {
    opaque: new MeshBuilder(), floor: new MeshBuilder(), glass: new MeshBuilder(),
    lines: new LineBuilder(), glassLines: new LineBuilder(), decals: new DecalBuilder(), page: new DecalBuilder(), foot: [],
  };
  const h = makeKit(B);
  const { opaque, floor, lines, page } = B;

  // --- slab: one box per footprint part. Lines trace the outline edges that face the viewer.
  for (const [sx0, sz0, sx1, sz1] of SLABS) opaque.box(sx0, -SLAB_T, sz0, sx1, -0.002, sz1, M.slab, 1 | 2 | 4);
  const corners = new Set();
  OUTLINE.forEach((p, i) => {
    const q = OUTLINE[(i + 1) % OUTLINE.length], nx = q[1] - p[1], nz = -(q[0] - p[0]);   // outward normal
    if (nx <= 0 && nz <= 0) return;                                                        // faces away
    lines.seg([p[0], -SLAB_T, p[1]], [q[0], -SLAB_T, q[1]], M.lnSlab);
    lines.seg([p[0], 0, p[1]], [q[0], 0, q[1]], M.lnSlab);
    corners.add(p.join()); corners.add(q.join());
  });
  for (const c of corners) { const [cx, cz] = c.split(',').map(Number); lines.seg([cx, -SLAB_T, cz], [cx, 0, cz], M.lnSlab); }
  // where the slab ends in the packed arrays (the stack view draws slab, walls and furniture as separate sets)
  const cut = { slab: { opaque: opaque.count, lines: lines.count } };
  // v3: only the ground floor stands on something — upper floors cast no shadow on the page (the
  // threads show the building going on below them). A soft, short shadow towards +X (lower right)
  // and a light contact shadow at the base.
  if (k === 1) for (const [sx0, sz0, sx1, sz1] of SLABS) {
    const cx = (sx0 + sx1) / 2, cz = (sz0 + sz1) / 2, w = sx1 - sx0, d = sz1 - sz0;
    const hc = Math.min(w + 3.2, d + 1.4) / 2, hk = Math.min(w + 1.0, d + 1.0) / 2;
    page.add(cx + 1.4, -SLAB_T - 0.012, cz + 0.25, 0, w + 3.2, d + 1.4, 3, M.groundShadow, 0.55, 0.3, Math.min(2.2, 0.5 * hc) / hc);
    page.add(cx + 0.08, -SLAB_T - 0.006, cz + 0.08, 0, w + 1.0, d + 1.0, 3, M.contactShadow, 0.5, 0.04, 0.45 / hk);
  }

  // --- floors, walls, the shared core, then the floor's own furniture
  const tuck = (v) => (Math.abs(v - 0.3) < 1e-6 ? 0.2 : v);
  for (const r of P.rooms) floor.floor(tuck(r.r[0]), tuck(r.r[1]), r.r[2], r.r[3], 0, M[r.mat]);
  for (const w of P.walls) h.wall(w);
  h.stairs();
  // … and where the walls and the core end: what follows in every array is furniture
  cut.walls = { opaque: opaque.count, lines: lines.count, decals: B.decals.count, glass: B.glass.count, glassLines: B.glassLines.count };
  P.furnish(h);

  const y = levelY(k);
  return {
    cut,
    opaque: shiftY(B.opaque.f32(), MESH_STRIDE, [1], y), floor: shiftY(B.floor.f32(), MESH_STRIDE, [1], y),
    glass: shiftY(B.glass.f32(), MESH_STRIDE, [1], y), lines: shiftY(B.lines.f32(), LINE_STRIDE, [1, 4], y),
    glassLines: shiftY(B.glassLines.f32(), LINE_STRIDE, [1, 4], y), decals: shiftY(B.decals.f32(), DECAL_STRIDE, [1], y),
    page: shiftY(B.page.f32(), DECAL_STRIDE, [1], y),      // the floor's shadow on the page (faded separately)
    labels: P.labels.map((l) => ({ ...l, floor: k })),
    foot: B.foot,
  };
}

/* Furniture & building kit: small helpers that write into one floor's builders (at floor height 0).
   Every piece that stands on the floor also records its footprint (for cleaning-area planning). */
function makeKit(B) {
  const { opaque, glass, lines, glassLines, decals, foot } = B;
  const CYL = unitPrism(0.5, 6), SPH = unitSphere(12, 8), RB = unitPrism(0.22, 4);
  const W = WALL_H;
  const mark = (x0, y0, z0, x1, z1) => { if (y0 < 1.0) foot.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]); };
  const unit = (src, tx, ty, tz, sx, sy, sz, m) => { opaque.unit(src, tx, ty, tz, sx, sy, sz, 0, m); mark(tx - sx / 2, ty, tz - sz / 2, tx + sx / 2, tz + sz / 2); };
  const shadow = (cx, cz, w, d, a = 0.6) => decals.add(cx, 0.005, cz, 0, w * 1.25, d * 1.25, 3, M.shadow, a * 0.55, 0.6, 0.6);
  const block = (bx0, by0, bz0, bx1, by1, bz1, mat, edge = M.lnSoft) => {
    opaque.box(bx0, by0, bz0, bx1, by1, bz1, mat);
    if (edge != null) lines.boxEdges(bx0, by0, bz0, bx1, by1, bz1, edge);
    mark(bx0, by0, bz0, bx1, bz1);
  };

  // --- walls
  const wallBox = (ax, at, a, b, t, kind) => {
    const h = t / 2;
    const [bx0, bz0, bx1, bz1] = ax === 'x' ? [a, at - h, b, at + h] : [at - h, a, at + h, b];
    if (kind !== 'ext') {
      // partitions: frosted glass on a low base, capped with the blue section line
      const lift = kind === 'lift', base = lift ? 0.06 : 0.1;
      glass.box(bx0, base, bz0, bx1, W - 0.05, bz1, lift ? M.liftGlass : M.glass);
      opaque.box(bx0, W - 0.05, bz0, bx1, W, bz1, lift ? M.liftFrame : M.glassCap);
      opaque.box(bx0, 0, bz0, bx1, base, bz1, lift ? M.liftFrame : M.wallBase);
      glassLines.boxEdges(bx0, 0, bz0, bx1, W, bz1, M.lnGlass, 1, false, true);
      // mullions
      const len = b - a, n = Math.max(1, Math.round(len / 1.4));
      for (let i = 1; i < n; i++) {
        const p = a + (len * i) / n;
        if (ax === 'x') glassLines.seg([p, base, at + h], [p, W - 0.05, at + h], M.lnGlass);
        else glassLines.seg([at + h, base, p], [at + h, W - 0.05, p], M.lnGlass);
      }
      // soft contact shade where the base meets the floor
      const mid = (a + b) / 2, d = 0.34;
      if (!lift) {
        if (ax === 'x') { decals.add(mid, 0.004, at + h + d / 2, 0, len, d, 2, M.ao, 0.55); decals.add(mid, 0.004, at - h - d / 2, Math.PI, len, d, 2, M.ao, 0.55); }
        else { decals.add(at + h + d / 2, 0.004, mid, Math.PI / 2, len, d, 2, M.ao, 0.55); decals.add(at - h - d / 2, 0.004, mid, -Math.PI / 2, len, d, 2, M.ao, 0.55); }
      }
    } else {
      opaque.box(bx0, 0, bz0, bx1, W, bz1, M.wallExt);
      lines.boxEdges(bx0, 0, bz0, bx1, W, bz1, M.lnEdge, 1, false, true);
      // ambient occlusion strip along the inner side of the façade
      const len = b - a, mid = (a + b) / 2, d = 0.5;
      if (ax === 'x') decals.add(mid, 0.004, at + h + d / 2, 0, len, d, 2, M.ao, 1);
      else decals.add(at + h + d / 2, 0.004, mid, Math.PI / 2, len, d, 2, M.ao, 1);
    }
  };
  const wall = (w) => {
    const t = w.kind === 'ext' ? T_EXT : w.kind === 'glass' ? T_GLASS : w.kind === 'lift' ? T_LIFT : T_INT;
    const cuts = (w.o || []).map(([c, ow]) => [c - ow / 2, c + ow / 2]).sort((p, q) => p[0] - q[0]);
    let s = w.from;
    for (const [c0, c1] of cuts) { if (c0 - s > 0.02) wallBox(w.axis, w.at, s, c0, t, w.kind); s = c1; }
    if (w.to - s > 0.02) wallBox(w.axis, w.at, s, w.to, t, w.kind);
  };
  // stairs (cut at section height) — the same core on every floor
  const stairs = () => {
    for (let i = 0; i < 9; i++) {
      const sx = 15.75 + i * 0.58;
      block(sx, 0, 0.45, sx + 0.58, Math.min(W, 0.14 * (i + 1)), 1.72, M.stairs, M.lnSoft);
    }
  };

  // --- furniture
  const desk = (dx0, dz0, dx1, dz1, monitor = 'back') => {
    const h = 0.72;
    block(dx0, h - 0.05, dz0, dx1, h, dz1, M.furn);
    block(dx0, 0, dz0 + 0.04, dx0 + 0.05, h - 0.05, dz1 - 0.04, M.furnSoft, null);
    block(dx1 - 0.05, 0, dz0 + 0.04, dx1, h - 0.05, dz1 - 0.04, M.furnSoft, null);
    const cx = (dx0 + dx1) / 2, cz = (dz0 + dz1) / 2;
    if (monitor === 'back') block(cx - 0.3, h, dz0 + 0.1, cx + 0.3, h + 0.34, dz0 + 0.14, M.furnDark, null);
    if (monitor === 'front') block(cx - 0.3, h, dz1 - 0.14, cx + 0.3, h + 0.34, dz1 - 0.1, M.furnDark, null);
    shadow(cx, cz, dx1 - dx0, dz1 - dz0, 0.5);
  };
  // face = where the sitter looks: 0 → +Z, 1 → −Z, 2 → +X, 3 → −X
  const chair = (cx, cz, face = 0) => {
    block(cx - 0.22, 0.38, cz - 0.22, cx + 0.22, 0.46, cz + 0.22, M.furnSoft);
    const b = 0.2;
    if (face === 0) block(cx - 0.22, 0.46, cz - b - 0.04, cx + 0.22, 0.86, cz - b + 0.02, M.furnSoft);
    else if (face === 1) block(cx - 0.22, 0.46, cz + b - 0.02, cx + 0.22, 0.86, cz + b + 0.04, M.furnSoft);
    else if (face === 2) block(cx - b - 0.04, 0.46, cz - 0.22, cx - b + 0.02, 0.86, cz + 0.22, M.furnSoft);
    else block(cx + b - 0.02, 0.46, cz - 0.22, cx + b + 0.04, 0.86, cz + 0.22, M.furnSoft);
    unit(CYL, cx, 0, cz, 0.08, 0.38, 0.08, M.furnDark);
    mark(cx - 0.22, 0, cz - 0.22, cx + 0.22, cz + 0.22);
    shadow(cx, cz, 0.45, 0.45, 0.5);
  };
  const plant = (cx, cz, s = 1) => {
    unit(CYL, cx, 0, cz, 0.42 * s, 0.4 * s, 0.42 * s, M.pot);
    unit(SPH, cx, 0.32 * s, cz, 0.78 * s, 0.72 * s, 0.78 * s, M.leaf);
    unit(SPH, cx + 0.12 * s, 0.72 * s, cz - 0.08 * s, 0.5 * s, 0.48 * s, 0.5 * s, M.leaf);
    shadow(cx + 0.08, cz + 0.08, 0.8 * s, 0.8 * s, 0.8);
  };
  const roundTable = (cx, cz, d = 0.8) => {
    unit(CYL, cx, 0.68, cz, d, 0.05, d, M.furn);
    unit(CYL, cx, 0, cz, 0.1, 0.68, 0.1, M.furnSoft);
    mark(cx - d / 2, 0, cz - d / 2, cx + d / 2, cz + d / 2);
    shadow(cx, cz, d, d, 0.6);
  };
  const stool = (cx, cz) => {
    unit(CYL, cx, 0.42, cz, 0.36, 0.06, 0.36, M.furnSoft);
    unit(CYL, cx, 0, cz, 0.06, 0.42, 0.06, M.furnDark);
    mark(cx - 0.18, 0, cz - 0.18, cx + 0.18, cz + 0.18);
  };
  const highTable = (cx, cz, d = 0.7) => {
    unit(CYL, cx, 1.0, cz, d, 0.05, d, M.furn);
    unit(CYL, cx, 0.03, cz, 0.08, 0.97, 0.08, M.furnDark);
    unit(CYL, cx, 0, cz, 0.44, 0.03, 0.44, M.furnDark);
    mark(cx - d / 2, 0, cz - d / 2, cx + d / 2, cz + d / 2);
    shadow(cx, cz, d, d, 0.5);
  };
  const barStool = (cx, cz) => {
    unit(CYL, cx, 0.7, cz, 0.36, 0.06, 0.36, M.furnSoft);
    unit(CYL, cx, 0, cz, 0.05, 0.7, 0.05, M.furnDark);
    mark(cx - 0.18, 0, cz - 0.18, cx + 0.18, cz + 0.18);
  };
  const sofa = (sx0, sz0, sx1, sz1, back = 'z0') => {
    block(sx0, 0.05, sz0, sx1, 0.42, sz1, M.furnSoft);
    if (back === 'z0') block(sx0, 0.42, sz0, sx1, 0.78, sz0 + 0.2, M.furnSoft);
    if (back === 'z1') block(sx0, 0.42, sz1 - 0.2, sx1, 0.78, sz1, M.furnSoft);
    if (back === 'x0') block(sx0, 0.42, sz0, sx0 + 0.2, 0.78, sz1, M.furnSoft);
    if (back === 'x1') block(sx1 - 0.2, 0.42, sz0, sx1, 0.78, sz1, M.furnSoft);
    shadow((sx0 + sx1) / 2, (sz0 + sz1) / 2, sx1 - sx0, sz1 - sz0, 0.7);
  };
  // head = the side of the headboard ('z0' north, 'z1' south); wide beds get two pillows
  const bed = (bx0, bz0, bx1, bz1, head = 'z0') => {
    block(bx0, 0.05, bz0, bx1, 0.4, bz1, M.furn);
    const n = head === 'z0';
    block(bx0 + 0.04, 0.4, bz0 + (n ? 0.05 : 0.04), bx1 - 0.04, 0.52, bz1 - (n ? 0.04 : 0.05), M.furnSoft);
    const pz0 = n ? bz0 + 0.12 : bz1 - 0.52, pz1 = n ? bz0 + 0.52 : bz1 - 0.12;
    if (bx1 - bx0 > 1.3) {
      const mid = (bx0 + bx1) / 2;
      block(bx0 + 0.12, 0.52, pz0, mid - 0.05, 0.6, pz1, M.furn);
      block(mid + 0.05, 0.52, pz0, bx1 - 0.12, 0.6, pz1, M.furn);
    } else block(bx0 + 0.12, 0.52, pz0, bx1 - 0.12, 0.6, pz1, M.furn);
    if (n) block(bx0, 0.05, bz0 - 0.08, bx1, 0.95, bz0, M.furnSoft);
    else block(bx0, 0.05, bz1, bx1, 0.95, bz1 + 0.08, M.furnSoft);
    shadow((bx0 + bx1) / 2, (bz0 + bz1) / 2, bx1 - bx0, bz1 - bz0, 0.6);
  };
  const rack = (rx0, rz0, rx1, rz1, h = 1.15) => {
    for (const y of [0.06, 0.48, 0.9]) block(rx0, y, rz0, rx1, y + 0.04, rz1, M.shelf, null);
    for (const [px, pz] of [[rx0, rz0], [rx1 - 0.05, rz0], [rx0, rz1 - 0.05], [rx1 - 0.05, rz1 - 0.05]]) block(px, 0, pz, px + 0.05, h, pz + 0.05, M.furnDark, null);
    lines.boxEdges(rx0, 0, rz0, rx1, h, rz1, M.lnSoft, 1, true, false);
    mark(rx0, 0, rz0, rx1, rz1);
    const along = rx1 - rx0 > rz1 - rz0;
    const L = along ? rx1 - rx0 : rz1 - rz0, n = Math.floor(L / 0.55);
    let k = 0;
    for (const y of [0.1, 0.52, 0.94]) for (let i = 0; i < n; i++) {
      if ((i * 7 + k * 3) % 5 === 1) continue;
      const a = (along ? rx0 : rz0) + 0.08 + i * (L - 0.16) / n, b = a + (L - 0.16) / n - 0.06;
      const hh = 0.18 + ((i + k) % 3) * 0.06;
      if (along) block(a, y, rz0 + 0.06, b, y + hh, rz1 - 0.06, M.crate, M.lnSoft);
      else block(rx0 + 0.06, y, a, rx1 - 0.06, y + hh, b, M.crate, M.lnSoft);
      k++;
    }
    shadow((rx0 + rx1) / 2, (rz0 + rz1) / 2, rx1 - rx0, rz1 - rz0, 0.5);
  };
  const soft = (bx0, by0, bz0, bx1, by1, bz1, mat = M.fabric) => {
    opaque.unit(RB, (bx0 + bx1) / 2, by0, (bz0 + bz1) / 2, bx1 - bx0, by1 - by0, bz1 - bz0, 0, mat);
    mark(bx0, by0, bz0, bx1, bz1);
  };
  const armchair = (cx, cz, face = 0, mat = M.fabric) => {
    const r = 0.36, b = 0.15, a = 0.11;
    soft(cx - r, 0.06, cz - r, cx + r, 0.42, cz + r, mat);
    if (face === 0) soft(cx - r, 0.38, cz - r, cx + r, 0.8, cz - r + b, mat);
    if (face === 1) soft(cx - r, 0.38, cz + r - b, cx + r, 0.8, cz + r, mat);
    if (face === 2) soft(cx - r, 0.38, cz - r, cx - r + b, 0.8, cz + r, mat);
    if (face === 3) soft(cx + r - b, 0.38, cz - r, cx + r, 0.8, cz + r, mat);
    if (face < 2) { soft(cx - r, 0.38, cz - r, cx - r + a, 0.6, cz + r, mat); soft(cx + r - a, 0.38, cz - r, cx + r, 0.6, cz + r, mat); }
    else { soft(cx - r, 0.38, cz - r, cx + r, 0.6, cz - r + a, mat); soft(cx - r, 0.38, cz + r - a, cx + r, 0.6, cz + r, mat); }
    shadow(cx, cz, 0.8, 0.8, 0.65);
  };
  const coffeeTable = (tx0, tz0, tx1, tz1) => {
    block(tx0, 0.34, tz0, tx1, 0.4, tz1, M.wood);
    block(tx0 + 0.08, 0, tz0 + 0.08, tx1 - 0.08, 0.34, tz1 - 0.08, M.furnSoft, null);
    shadow((tx0 + tx1) / 2, (tz0 + tz1) / 2, tx1 - tx0, tz1 - tz0, 0.5);
  };
  const sideTable = (cx, cz) => { unit(CYL, cx, 0, cz, 0.44, 0.52, 0.44, M.wood); shadow(cx, cz, 0.45, 0.45, 0.5); };
  const rug = (cx, cz, w, d) => {
    decals.add(cx, 0.003, cz, 0, w, d, 3, M.rug, 1, 0.1, 0.03);
    decals.add(cx, 0.0035, cz, 0, w - 0.24, d - 0.24, 5, M.rug, 1.4, 0.08, 0.03);
  };
  // open shelving with books: the open side faces +Z when it runs along X, +X when it runs along Z
  const bookshelf = (bx0, bz0, bx1, bz1, h = 1.15) => {
    const t = 0.04, alongX = bx1 - bx0 >= bz1 - bz0;
    if (alongX) { block(bx0, 0, bz0, bx1, h, bz0 + t, M.shelf, null); block(bx0, 0, bz0, bx0 + t, h, bz1, M.shelf, null); block(bx1 - t, 0, bz0, bx1, h, bz1, M.shelf, null); }
    else { block(bx0, 0, bz0, bx0 + t, h, bz1, M.shelf, null); block(bx0, 0, bz0, bx1, h, bz0 + t, M.shelf, null); block(bx0, 0, bz1 - t, bx1, h, bz1, M.shelf, null); }
    for (const y of [0, 0.38, 0.76, h - t]) block(bx0, y, bz0, bx1, y + t, bz1, M.shelf, null);
    lines.boxEdges(bx0, 0, bz0, bx1, h, bz1, M.lnSoft);
    const a = (alongX ? bx0 : bz0) + t + 0.03, e = (alongX ? bx1 : bz1) - t - 0.03;
    [t, 0.38 + t, 0.76 + t].forEach((y, k) => {
      for (let p = a, i = 0; p < e - 0.05; i++) {
        if ((i * 5 + k * 3) % 11 === 7) { p += 0.12; continue; }
        const w = Math.min(0.045 + ((i * 7 + k * 5) % 4) * 0.012, e - p), hh = 0.2 + ((i * 3 + k * 2) % 5) * 0.026;
        const m = (i + k) % 4 === 0 ? M.bookB : (i + k) % 4 === 2 ? M.furnSoft : M.bookA;
        if (alongX) block(p, y, bz0 + t + 0.03, p + w, y + hh, bz1 - 0.03, m, null);
        else block(bx0 + t + 0.03, y, p, bx1 - 0.03, y + hh, p + w, m, null);
        p += w + 0.006;
      }
    });
    shadow((bx0 + bx1) / 2, (bz0 + bz1) / 2, bx1 - bx0, bz1 - bz0, 0.45);
  };
  const screen = (sx0, sy0, sz0, sx1, sy1, sz1) => block(sx0, sy0, sz0, sx1, sy1, sz1, M.screen, M.lnSoft);
  const whiteboard = (wx0, wz0, wx1, wz1) => { block(wx0, 0.6, wz0, wx1, 1.18, wz1, M.furn, M.lnEdge); };
  const printer = (cx, cz) => {
    block(cx - 0.34, 0, cz - 0.28, cx + 0.34, 0.74, cz + 0.28, M.steel);
    block(cx - 0.3, 0.74, cz - 0.24, cx + 0.3, 0.82, cz + 0.24, M.furnSoft, null);
    block(cx - 0.22, 0.82, cz - 0.14, cx + 0.22, 0.85, cz + 0.16, M.furn, null);
    block(cx + 0.1, 0.74, cz + 0.2, cx + 0.3, 0.84, cz + 0.27, M.furnDark, null);
    shadow(cx, cz, 0.7, 0.6, 0.5);
  };
  const waterCooler = (cx, cz) => {
    block(cx - 0.16, 0, cz - 0.16, cx + 0.16, 0.86, cz + 0.16, M.furn);
    unit(CYL, cx, 0.86, cz, 0.26, 0.3, 0.26, M.robotEye);
    shadow(cx, cz, 0.35, 0.35, 0.5);
  };
  const floorLamp = (cx, cz) => {
    unit(CYL, cx, 0, cz, 0.3, 0.03, 0.3, M.furnDark);
    unit(CYL, cx, 0.03, cz, 0.035, 0.88, 0.035, M.furnDark);
    unit(CYL, cx, 0.88, cz, 0.34, 0.24, 0.34, M.furn);
    shadow(cx, cz, 0.35, 0.35, 0.4);
  };
  const beanbag = (cx, cz, k = 1) => { unit(SPH, cx, 0, cz, 0.78 * k, 0.5 * k, 0.78 * k, M.fabric); shadow(cx, cz, 0.8 * k, 0.8 * k, 0.6); };
  const phoneBooth = (px0, pz0, px1, pz1) => {
    const h = 1.2;
    glass.box(px0, 0.04, pz0, px1, h - 0.05, pz1, M.glass);
    block(px0, h - 0.05, pz0, px1, h, pz1, M.furnSoft, null);
    block(px0, 0, pz0, px1, 0.04, pz1, M.furnSoft, null);
    lines.boxEdges(px0, 0, pz0, px1, h, pz1, M.lnGlass, 1, false, true);
    soft(px0 + 0.12, 0.05, pz0 + 0.1, px1 - 0.12, 0.44, pz0 + 0.5);
    block(px0 + 0.15, 0.72, pz1 - 0.36, px1 - 0.15, 0.76, pz1 - 0.1, M.wood, null);
    shadow((px0 + px1) / 2, (pz0 + pz1) / 2, px1 - px0, pz1 - pz0, 0.5);
  };
  // server rack, front (with status LEDs) facing +Z
  const serverRack = (rx0, rz0, rx1, rz1) => {
    const h = 1.18;
    block(rx0, 0, rz0, rx1, h, rz1, M.server, M.lnSoft);
    for (let j = 0, y = 0.2; y < h - 0.1; j++, y += 0.14) {
      block(rx0 + 0.07, y, rz1, rx1 - 0.07, y + 0.012, rz1 + 0.006, M.furnDark, null);
      for (let i = 0; i < 6; i++) if ((i * 7 + j * 3) % 5 < 2)
        block(rx0 + 0.1 + i * 0.07, y + 0.035, rz1, rx0 + 0.125 + i * 0.07, y + 0.055, rz1 + 0.008, (i + j) % 6 ? M.ledWork : M.ledOk, null);
    }
    shadow((rx0 + rx1) / 2, (rz0 + rz1) / 2, rx1 - rx0, rz1 - rz0, 0.6);
  };
  const pallet = (cx, cz, layers = 2) => {
    block(cx - 0.6, 0, cz - 0.4, cx + 0.6, 0.14, cz + 0.4, M.wood);
    for (let i = 0; i < layers; i++) [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([dx, dz], k) => {
      if (i === layers - 1 && (k + layers) % 3 === 0) return;
      const y = 0.14 + i * 0.34;
      block(cx + dx * 0.3 - 0.27, y, cz + dz * 0.2 - 0.17, cx + dx * 0.3 + 0.27, y + 0.32, cz + dz * 0.2 + 0.17, M.crate, M.lnSoft);
    });
    shadow(cx, cz, 1.2, 0.8, 0.6);
  };
  // locker / parcel wall: front faces +X when it runs along Z, +Z when it runs along X
  const lockers = (lx0, lz0, lx1, lz1, n) => {
    const h = 1.15, alongX = lx1 - lx0 >= lz1 - lz0, L = alongX ? lx1 - lx0 : lz1 - lz0;
    block(lx0, 0, lz0, lx1, h, lz1, M.steel, M.lnSoft);
    for (let i = 1; i < n; i++) {
      const q = (alongX ? lx0 : lz0) + (L * i) / n;
      if (alongX) lines.seg([q, 0.03, lz1 + 0.004], [q, h - 0.03, lz1 + 0.004], M.lnSoft);
      else lines.seg([lx1 + 0.004, 0.03, q], [lx1 + 0.004, h - 0.03, q], M.lnSoft);
    }
    for (const y of [0.4, 0.78]) {
      if (alongX) lines.seg([lx0, y, lz1 + 0.004], [lx1, y, lz1 + 0.004], M.lnSoft);
      else lines.seg([lx1 + 0.004, y, lz0], [lx1 + 0.004, y, lz1], M.lnSoft);
    }
    shadow((lx0 + lx1) / 2, (lz0 + lz1) / 2, lx1 - lx0, lz1 - lz0, 0.5);
  };
  const rollerShutter = (sx0, sx1, z) => {       // on the inner face of a façade running along X
    block(sx0, 0, z, sx1, 1.18, z + 0.05, M.steel, M.lnSoft);
    for (let y = 0.12; y < 1.15; y += 0.12) lines.seg([sx0, y, z + 0.054], [sx1, y, z + 0.054], M.lnSoft);
    block(sx0 - 0.07, 0, z, sx0, 1.2, z + 0.1, M.furnDark, null); block(sx1, 0, z, sx1 + 0.07, 1.2, z + 0.1, M.furnDark, null);
    decals.add((sx0 + sx1) / 2, 0.004, z + 0.75, 0, sx1 - sx0, 1.3, 5, M.bay, 1, 0.06, 0.05);
  };
  const workbench = (wx0, wz0, wx1, wz1) => {
    block(wx0, 0.86, wz0, wx1, 0.92, wz1, M.wood);
    block(wx0 + 0.04, 0, wz0 + 0.04, wx1 - 0.04, 0.86, wz1 - 0.04, M.steel, M.lnSoft);
    shadow((wx0 + wx1) / 2, (wz0 + wz1) / 2, wx1 - wx0, wz1 - wz0, 0.5);
  };
  const credenza = (cx0, cz0, cx1, cz1) => { block(cx0, 0, cz0, cx1, 0.72, cz1, M.wood); shadow((cx0 + cx1) / 2, (cz0 + cz1) / 2, cx1 - cx0, cz1 - cz0, 0.5); };
  const wardrobe = (wx0, wz0, wx1, wz1) => {
    block(wx0, 0, wz0, wx1, 1.15, wz1, M.furn, M.lnSoft);
    const alongX = wx1 - wx0 >= wz1 - wz0;
    if (alongX) lines.seg([(wx0 + wx1) / 2, 0.04, wz1 + 0.004], [(wx0 + wx1) / 2, 1.11, wz1 + 0.004], M.lnSoft);
    else lines.seg([wx1 + 0.004, 0.04, (wz0 + wz1) / 2], [wx1 + 0.004, 1.11, (wz0 + wz1) / 2], M.lnSoft);
    shadow((wx0 + wx1) / 2, (wz0 + wz1) / 2, wx1 - wx0, wz1 - wz0, 0.5);
  };
  const nightstand = (cx, cz) => block(cx - 0.2, 0, cz - 0.2, cx + 0.2, 0.5, cz + 0.2, M.wood);
  // charging docks: on a wall to the north (robot parks facing north), to the east or to the west
  const dockN = (x, zw) => {
    block(x - 0.36, 0, zw, x + 0.36, 0.36, zw + 0.42, M.dock, null);
    block(x - 0.22, 0.2, zw + 0.42, x + 0.22, 0.24, zw + 0.435, M.robotLight, null);
    decals.add(x, 0.004, zw + 1.0, 0, 1.25, 1.75, 5, M.bay, 1, 0.12, 0.06);
  };
  const dockE = (xw, z) => {
    block(xw - 0.32, 0, z - 0.32, xw, 0.34, z + 0.32, M.dock, null);
    block(xw - 0.335, 0.18, z - 0.2, xw - 0.32, 0.22, z + 0.2, M.robotLight, null);
    decals.add(xw - 0.77, 0.004, z, Math.PI / 2, 1.2, 1.3, 5, M.bay, 1, 0.12, 0.06);
  };
  const dockW = (xw, z) => {
    block(xw, 0, z - 0.32, xw + 0.32, 0.34, z + 0.32, M.dock, null);
    block(xw + 0.32, 0.18, z - 0.2, xw + 0.335, 0.22, z + 0.2, M.robotLight, null);
    decals.add(xw + 0.77, 0.004, z, Math.PI / 2, 1.2, 1.3, 5, M.bay, 1, 0.12, 0.06);
  };
  // laundry machine, front (door) facing +Z
  const washer = (cx, cz) => {
    block(cx - 0.3, 0, cz - 0.3, cx + 0.3, 0.86, cz + 0.3, M.furn, M.lnSoft);
    block(cx - 0.17, 0.3, cz + 0.3, cx + 0.17, 0.64, cz + 0.312, M.screen, null);
    block(cx - 0.24, 0.74, cz + 0.3, cx + 0.04, 0.8, cz + 0.31, M.furnDark, null);
    shadow(cx, cz, 0.6, 0.6, 0.5);
  };
  // housekeeping trolley with folded linen
  const trolley = (tx0, tz0, tx1, tz1) => {
    for (const y of [0.12, 0.62]) block(tx0, y, tz0, tx1, y + 0.04, tz1, M.steel, null);
    for (const [px, pz] of [[tx0, tz0], [tx1 - 0.04, tz0], [tx0, tz1 - 0.04], [tx1 - 0.04, tz1 - 0.04]]) block(px, 0.04, pz, px + 0.04, 1.0, pz + 0.04, M.furnDark, null);
    soft(tx0 + 0.06, 0.16, tz0 + 0.06, tx1 - 0.06, 0.58, tz1 - 0.06, M.fabric);
    block(tx0 + 0.08, 0.66, tz0 + 0.08, tx1 - 0.08, 0.8, tz1 - 0.08, M.furn, M.lnSoft);
    lines.boxEdges(tx0, 0.04, tz0, tx1, 1.0, tz1, M.lnSoft, 1, true, false);
    shadow((tx0 + tx1) / 2, (tz0 + tz1) / 2, tx1 - tx0, tz1 - tz0, 0.5);
  };
  // buffet counter with trays (along X)
  const buffet = (bx0, bz0, bx1, bz1) => {
    block(bx0, 0, bz0, bx1, 0.86, bz1, M.furn);
    block(bx0, 0.86, bz0, bx1, 0.9, bz1, M.furnSoft, null);
    const n = Math.floor((bx1 - bx0) / 0.72);
    for (let i = 0; i < n; i++) {
      const x = bx0 + 0.16 + i * ((bx1 - bx0 - 0.32) / n);
      block(x, 0.9, bz0 + 0.1, x + (bx1 - bx0 - 0.32) / n - 0.12, 0.96, bz1 - 0.1, i % 3 === 1 ? M.wood : M.steel, null);
    }
    shadow((bx0 + bx1) / 2, (bz0 + bz1) / 2, bx1 - bx0, bz1 - bz0, 0.5);
  };

  return {
    opaque, glass, lines, decals, unit, shadow, block, wall, stairs,
    desk, chair, plant, roundTable, stool, highTable, barStool, sofa, bed, rack, soft, armchair, coffeeTable, sideTable, rug,
    bookshelf, screen, whiteboard, printer, waterCooler, floorLamp, beanbag, phoneBooth, serverRack, pallet, lockers,
    rollerShutter, workbench, credenza, wardrobe, nightstand, dockN, dockE, dockW, washer, trolley, buffet,
  };
}

/* ---------------------------------------------------------- Floor 1: lobby & services */
function furnish1(h) {
  const { block, shadow, desk, chair, plant, roundTable, stool, sofa, bed, rack, armchair, coffeeTable, sideTable, rug,
    bookshelf, screen, whiteboard, printer, waterCooler, floorLamp, beanbag, phoneBooth, serverRack, pallet, lockers,
    rollerShutter, workbench, credenza, wardrobe, nightstand, dockN, dockE, lines } = h;
  // --- Storage
  rack(0.55, 0.45, 4.7, 1.05);
  rack(0.45, 1.6, 1.05, 4.6);
  pallet(4.0, 2.9, 2);
  // --- Office A
  desk(5.75, 0.6, 7.35, 1.35); chair(6.55, 1.85, 1);
  desk(8.25, 0.6, 9.85, 1.35); chair(9.05, 1.85, 1);
  bookshelf(5.32, 2.3, 5.72, 4.6);
  printer(9.85, 2.9);
  plant(9.85, 4.85, 0.9);
  // --- Meeting room
  block(11.2, 0.67, 1.4, 14.6, 0.72, 3.0, M.furn);
  block(11.6, 0, 2.0, 14.2, 0.67, 2.4, M.furnSoft, null);
  shadow(12.9, 2.2, 3.4, 1.6, 0.6);
  for (const cx of [11.75, 12.9, 14.05]) { chair(cx, 0.95, 0); chair(cx, 3.45, 1); }
  screen(10.51, 0.5, 1.3, 10.56, 1.15, 3.1);
  plant(15.0, 4.95, 0.85);
  // --- Office B (doorway to the server room at the back)
  desk(22.7, 0.6, 24.1, 1.35); chair(23.4, 1.85, 1);
  desk(24.15, 0.6, 25.45, 1.35); chair(24.8, 1.85, 1);
  armchair(21.95, 3.55, 2); sideTable(21.85, 4.5);
  plant(25.15, 4.9, 0.85);
  // --- Robot hub: docks + bays, workbench, spare parts
  dockN(27.5, 0.3); dockN(29.0, 0.3);
  workbench(25.72, 2.3, 26.32, 4.3);
  screen(25.78, 0.92, 2.9, 25.84, 1.18, 3.6);
  block(29.25, 0, 3.2, 29.85, 1.0, 5.1, M.shelf); // spare-parts cabinet
  // --- Server room (annex)
  for (const rz of [-3.95, -2.35]) for (let i = 0; i < 4; i++) serverRack(22.75 + i * 0.64, rz, 23.37 + i * 0.64, rz + 0.6);
  block(21.35, 0, -3.95, 21.95, 1.15, -2.35, M.steel); // cooling unit
  screen(21.31, 0.62, -1.95, 21.36, 1.12, -0.85);                 // monitoring wall screen
  // --- Loading bay (annex)
  rollerShutter(26.9, 29.3, -4.2);
  lockers(25.72, -3.95, 26.12, -1.4, 5);
  pallet(27.2, -2.55, 2); pallet(28.75, -2.95, 1);
  lines.boxEdges(29.0, 0.02, -1.75, 29.85, 1.1, -1.05, M.lnSoft);   // roll cage
  block(29.1, 0.05, -1.65, 29.75, 0.4, -1.15, M.crate, M.lnSoft); block(29.15, 0.4, -1.6, 29.55, 0.7, -1.2, M.crate, M.lnSoft);
  // --- Café
  block(0.42, 0, 8.55, 1.22, 0.95, 11.6, M.furn);
  block(0.42, 0.95, 8.55, 1.28, 1.0, 11.6, M.furnSoft, null);
  block(0.5, 1.0, 9.0, 0.95, 1.22, 9.4, M.furnDark, null);
  shadow(0.82, 10.1, 0.8, 3.1, 0.5);
  block(0.42, 0, 11.75, 1.12, 1.15, 12.65, M.steel, M.lnSoft);   // fridge
  screen(1.6, 0.75, 8.11, 3.2, 1.15, 8.16);                         // menu board
  roundTable(4.3, 10.9); stool(3.65, 10.9); stool(4.95, 10.9); stool(4.3, 11.55);
  roundTable(5.9, 12.0); stool(5.3, 12.05); stool(6.45, 11.75);
  plant(6.55, 8.5, 0.85);
  // --- Lobby
  block(8.5, 0, 9.6, 11.05, 0.95, 10.6, M.furn);
  block(8.5, 0.95, 9.6, 11.05, 1.02, 10.6, M.furnSoft, null);
  block(9.4, 0.95, 9.75, 9.95, 1.25, 9.8, M.furnDark, null);
  shadow(9.78, 10.1, 2.55, 1.0, 0.6);
  rug(9.0, 12.05, 3.4, 1.5);
  sofa(7.35, 11.55, 9.1, 12.6, 'z1');
  coffeeTable(9.35, 11.75, 10.15, 12.45);
  armchair(10.75, 12.05, 3);
  screen(7.11, 0.5, 8.9, 7.16, 1.15, 10.9);   // welcome display
  waterCooler(18.62, 9.25);
  plant(7.55, 8.5, 1); plant(18.6, 8.45, 1); plant(18.6, 12.45, 0.9);
  dockE(18.92, 10.45);                        // lobby dock for the compact cleaner
  // --- Workspace
  for (const cx of [23.6, 27.2]) {
    desk(cx, 9.45, cx + 1.4, 10.2, 'front'); desk(cx + 1.4, 9.45, cx + 2.8, 10.2, 'front');
    desk(cx, 10.25, cx + 1.4, 11.0, 'back'); desk(cx + 1.4, 10.25, cx + 2.8, 11.0, 'back');
    chair(cx + 0.7, 8.95, 0); chair(cx + 2.1, 8.95, 0); chair(cx + 0.7, 11.5, 1); chair(cx + 2.1, 11.5, 1);
  }
  phoneBooth(19.3, 8.3, 20.5, 9.5);
  whiteboard(19.11, 9.9, 19.16, 11.4);
  plant(19.55, 12.4, 0.9); plant(29.5, 8.5, 0.9);
  // --- Room 1.01: bed, wardrobe, reading corner
  bed(0.45, 16.75, 1.55, 18.75); nightstand(1.9, 16.9);
  wardrobe(3.3, 15.42, 4.4, 16.0);
  armchair(3.8, 18.2, 3); rug(2.6, 17.9, 1.5, 1.2);
  // --- Room 1.02: twin room
  bed(7.25, 16.8, 8.1, 18.75); bed(9.95, 16.8, 10.8, 18.75); nightstand(8.4, 17.0);
  plant(10.6, 15.8, 0.8);
  // --- Room 1.03: bed, desk, armchair
  bed(11.25, 16.75, 12.35, 18.75);
  block(14.2, 0, 17.6, 15.2, 0.72, 18.7, M.furn); chair(13.95, 18.15, 2);
  armchair(14.6, 16.2, 3);
  // --- Room 1.04: bed on the far side, desk and wardrobe by the window wall
  bed(18.95, 16.8, 20.15, 18.8);
  block(15.55, 0, 17.6, 16.5, 0.72, 18.7, M.furn); chair(16.8, 18.15, 3);
  wardrobe(15.55, 15.42, 16.65, 16.0); rug(18.6, 17.9, 1.2, 1.4);
  // --- Lounge
  rug(26.2, 17.55, 4.6, 2.5);
  sofa(24.4, 17.75, 27.6, 18.75, 'z1');
  sofa(27.6, 16.4, 28.55, 18.75, 'x1');
  coffeeTable(25.2, 16.6, 26.8, 17.3);
  armchair(25.0, 15.95, 0); armchair(26.5, 15.95, 0);
  sideTable(24.05, 18.35); floorLamp(29.5, 18.55);
  plant(29.55, 15.8, 1); plant(21.0, 18.5, 0.9);
  // --- West wing: conference room
  block(1.25, 0.67, 20.15, 2.45, 0.72, 24.45, M.wood);
  block(1.6, 0, 20.6, 2.1, 0.67, 24.0, M.furnSoft, null);
  shadow(1.85, 22.3, 1.2, 4.3, 0.6);
  for (const cz of [20.6, 21.7, 22.9, 24.0]) { chair(0.78, cz, 2); chair(2.88, cz, 3); }
  screen(1.1, 0.5, 19.11, 2.9, 1.15, 19.16);
  credenza(0.27, 24.75, 0.75, 25.45); plant(4.1, 19.6, 0.8);
  // --- West wing: focus room (phone booths) and quiet room
  phoneBooth(7.9, 19.15, 9.05, 20.1); phoneBooth(9.45, 19.15, 10.6, 20.1);
  plant(10.6, 21.4, 0.8);
  rug(9.1, 23.8, 3.0, 2.0);
  armchair(8.55, 22.75, 0); armchair(9.9, 22.75, 0); sideTable(9.22, 22.6);
  beanbag(9.35, 24.45); beanbag(10.4, 24.3, 0.85);
  bookshelf(7.12, 24.55, 7.52, 25.5);
  floorLamp(10.6, 22.45); plant(10.55, 25.2, 0.85);
}

/* ---------------------------------------------------------- Floor 2: offices */
function furnish2(h) {
  const { block, shadow, desk, chair, plant, roundTable, highTable, barStool, sofa, rack, armchair, coffeeTable, sideTable, rug,
    bookshelf, screen, whiteboard, printer, waterCooler, floorLamp, phoneBooth, serverRack, pallet, lockers,
    workbench, credenza, dockN } = h;
  // --- Studio: a desk cluster, a reading corner and a whiteboard
  bookshelf(3.9, 0.42, 7.5, 0.82);
  desk(4.0, 2.0, 5.4, 2.75, 'front'); desk(5.4, 2.0, 6.8, 2.75, 'front');
  desk(4.0, 2.8, 5.4, 3.55, 'back'); desk(5.4, 2.8, 6.8, 3.55, 'back');
  chair(4.7, 1.5, 0); chair(6.1, 1.5, 0); chair(4.7, 4.05, 1); chair(6.1, 4.05, 1);
  armchair(0.95, 1.0, 0); sideTable(1.75, 0.72);
  whiteboard(0.27, 2.0, 0.32, 3.6);
  plant(0.75, 4.9, 0.9); plant(7.35, 4.95, 0.85);
  // --- Board room: long table, screen on the west wall
  block(8.9, 0.67, 1.55, 14.3, 0.72, 3.05, M.wood);
  block(9.4, 0, 2.1, 13.8, 0.67, 2.5, M.furnSoft, null);
  shadow(11.6, 2.3, 5.4, 1.5, 0.6);
  for (const cx of [9.5, 10.6, 11.7, 12.8, 13.9]) chair(cx, 1.1, 0);
  for (const cx of [9.5, 10.6, 11.7, 13.9]) chair(cx, 3.5, 1);
  screen(7.91, 0.55, 1.5, 7.96, 1.2, 3.1);
  credenza(10.2, 0.32, 12.6, 0.62);
  plant(15.0, 4.95, 0.85); plant(8.3, 4.9, 0.8);
  // --- Print room
  printer(22.9, 1.0); printer(24.65, 1.0);
  lockers(21.33, 1.7, 21.73, 4.75, 5);
  rack(24.95, 2.2, 25.45, 4.7);
  waterCooler(25.22, 0.62);
  // --- Robot bay: two docks, a workbench, spare parts
  dockN(27.5, 0.3); dockN(29.0, 0.3);
  workbench(25.72, 2.3, 26.32, 4.3); screen(25.78, 0.92, 2.9, 25.84, 1.18, 3.6);
  rack(29.3, 2.4, 29.85, 5.1);
  // --- IT room (annex): one rack row, a cooling unit and an admin desk
  for (let i = 0; i < 4; i++) serverRack(22.75 + i * 0.64, -3.95, 23.37 + i * 0.64, -3.35);
  block(21.35, 0, -3.95, 21.95, 1.15, -2.35, M.steel);
  desk(22.7, -2.2, 24.1, -1.45, 'back'); chair(23.4, -0.95, 1);
  screen(25.39, 0.6, -3.2, 25.44, 1.1, -2.0);
  // --- Archive (annex): shelving
  rack(26.0, -3.95, 29.6, -3.35); rack(26.0, -2.65, 29.6, -2.05);
  pallet(28.6, -0.95, 1);
  // --- Kitchen: L-shaped counter, fridge, a big table
  block(0.42, 0, 8.15, 3.3, 0.92, 8.8, M.furn); block(0.42, 0.92, 8.15, 3.36, 0.97, 8.86, M.furnSoft, null);
  block(0.42, 0, 8.8, 1.07, 0.92, 11.0, M.furn); block(0.42, 0.92, 8.86, 1.13, 0.97, 11.0, M.furnSoft, null);
  block(1.4, 0.97, 8.3, 1.85, 1.2, 8.62, M.furnDark, null);   // coffee machine
  shadow(1.8, 9.2, 3.0, 1.8, 0.4);
  block(0.42, 0, 11.75, 1.12, 1.15, 12.65, M.steel);           // fridge
  block(3.2, 0.68, 11.25, 6.3, 0.74, 12.05, M.wood);
  block(3.6, 0, 11.5, 5.9, 0.68, 11.8, M.furnSoft, null);
  shadow(4.75, 11.65, 3.1, 0.8, 0.6);
  for (const cx of [3.8, 4.75, 5.7]) chair(cx, 12.5, 1);
  chair(4.75, 10.8, 0); chair(5.7, 10.8, 0);
  plant(6.55, 8.5, 0.85);
  // --- Open office (west of the link corridor)
  desk(7.3, 9.6, 8.7, 10.35, 'front'); desk(8.7, 9.6, 10.1, 10.35, 'front');
  desk(7.3, 10.4, 8.7, 11.15, 'back'); desk(8.7, 10.4, 10.1, 11.15, 'back');
  chair(8.0, 9.1, 0); chair(9.4, 9.1, 0); chair(8.0, 11.65, 1); chair(9.4, 11.65, 1);
  bookshelf(7.12, 11.7, 7.52, 12.75);
  plant(11.25, 8.5, 0.8); plant(11.2, 12.45, 0.8);
  // --- Focus pods (east of the link corridor)
  phoneBooth(14.6, 8.35, 15.75, 9.3); phoneBooth(16.15, 8.35, 17.3, 9.3); phoneBooth(17.7, 8.35, 18.85, 9.3);
  rug(16.4, 11.75, 3.4, 1.5);
  sofa(15.1, 11.95, 17.7, 12.75, 'z1'); coffeeTable(15.9, 11.15, 16.9, 11.6);
  armchair(18.35, 11.5, 3);
  plant(14.55, 12.45, 0.8);
  // --- Team space
  for (const cx of [24.0, 26.8]) {
    desk(cx, 9.5, cx + 1.4, 10.25, 'front'); desk(cx + 1.4, 9.5, cx + 2.8, 10.25, 'front');
    desk(cx, 10.3, cx + 1.4, 11.05, 'back'); desk(cx + 1.4, 10.3, cx + 2.8, 11.05, 'back');
    chair(cx + 0.7, 9.0, 0); chair(cx + 2.1, 9.0, 0); chair(cx + 0.7, 11.55, 1); chair(cx + 2.1, 11.55, 1);
  }
  whiteboard(19.11, 9.0, 19.16, 10.6);
  highTable(20.2, 11.75); barStool(19.65, 11.95); barStool(20.75, 12.05);
  plant(19.5, 8.5, 0.85); plant(29.5, 12.4, 0.85);
  // --- Meeting 2.11: round table and a screen
  roundTable(2.55, 17.85, 1.1);
  chair(1.65, 17.85, 2); chair(3.45, 17.85, 3); chair(2.55, 18.62, 1);
  screen(0.27, 0.55, 16.3, 0.32, 1.15, 18.2);
  plant(4.1, 18.55, 0.75);
  // --- Meeting 2.12: table for six
  block(7.7, 0.67, 17.25, 10.3, 0.72, 18.15, M.furn); block(8.1, 0, 17.5, 9.9, 0.67, 17.9, M.furnSoft, null); shadow(9.0, 17.7, 2.6, 0.9, 0.6);
  for (const cx of [8.3, 9.0, 9.7]) chair(cx, 18.6, 1);
  chair(7.95, 16.8, 0); chair(10.05, 16.8, 0);
  screen(10.84, 0.55, 16.4, 10.89, 1.15, 18.1);
  // --- Meeting 2.13
  block(11.6, 0.67, 17.4, 14.8, 0.72, 18.2, M.wood); block(12.0, 0, 17.65, 14.4, 0.67, 17.95, M.furnSoft, null); shadow(13.2, 17.8, 3.2, 0.8, 0.6);
  for (const cx of [12.2, 13.2, 14.2]) chair(cx, 18.65, 1);
  chair(11.95, 16.95, 0); chair(14.4, 16.95, 0);
  whiteboard(15.24, 15.9, 15.29, 17.5);
  // --- Room 2.14: project room
  desk(15.8, 18.1, 17.2, 18.85, 'front'); chair(16.5, 17.6, 0);
  desk(18.7, 18.1, 20.1, 18.85, 'front'); chair(19.4, 17.6, 0);
  bookshelf(15.52, 15.45, 15.92, 16.95);
  plant(20.0, 15.8, 0.75);
  // --- Breakout: sofas along the back, a bar corner; the middle stays free for cleaning
  rug(24.3, 16.75, 6.2, 2.0);
  sofa(21.3, 18.05, 23.6, 18.85, 'z1'); sofa(24.3, 18.05, 26.9, 18.85, 'z1');
  sideTable(23.95, 18.45);
  highTable(28.6, 16.3); barStool(28.05, 16.55); barStool(29.15, 16.6); barStool(28.6, 15.75);
  block(29.25, 0, 17.55, 29.85, 1.15, 18.8, M.steel);   // vending machine
  plant(20.85, 18.55, 0.75); plant(27.6, 18.55, 0.9);
  // --- Training room
  screen(1.0, 0.55, 19.11, 3.0, 1.15, 19.16);
  for (const z of [20.5, 22.0, 23.5]) {
    block(0.6, 0.7, z, 2.7, 0.74, z + 0.5, M.furn);
    block(0.7, 0, z + 0.05, 0.75, 0.7, z + 0.45, M.furnSoft, null); block(2.55, 0, z + 0.05, 2.6, 0.7, z + 0.45, M.furnSoft, null);
    shadow(1.65, z + 0.25, 2.1, 0.5, 0.5);
    chair(1.15, z + 0.95, 1); chair(2.15, z + 0.95, 1);
  }
  plant(4.1, 25.1, 0.8);
  // --- Phone booths and the library (west wing)
  phoneBooth(9.75, 19.2, 10.85, 20.2); phoneBooth(9.75, 20.6, 10.85, 21.6);
  block(7.55, 1.0, 21.2, 8.75, 1.04, 21.75, M.wood); block(8.1, 0, 21.4, 8.2, 1.0, 21.55, M.furnDark, null);
  plant(7.45, 19.5, 0.75);
  bookshelf(10.45, 22.2, 10.85, 25.4);
  armchair(9.65, 23.0, 2); armchair(9.65, 24.6, 2); sideTable(9.6, 23.8); floorLamp(7.45, 25.2);
  rug(9.4, 23.85, 1.8, 2.6);
}

/* ---------------------------------------------------------- Floor 3: guest rooms */
function furnish3(h) {
  const { block, shadow, desk, chair, plant, roundTable, sofa, bed, rack, armchair, coffeeTable, sideTable, rug,
    bookshelf, screen, floorLamp, pallet, credenza, wardrobe, nightstand, dockN, dockW, washer, trolley, buffet } = h;
  // --- Room 3.01: double bed, desk, armchair
  bed(1.0, 0.75, 2.7, 2.85); nightstand(0.62, 0.95); nightstand(3.05, 0.95);
  block(4.35, 0, 0.75, 5.0, 0.72, 2.15, M.furn); chair(3.95, 1.45, 2);
  wardrobe(0.45, 4.65, 1.65, 5.22);
  armchair(4.45, 4.35, 3); rug(1.85, 3.55, 2.0, 1.1);
  // --- Room 3.02: twin room
  bed(5.6, 0.75, 6.55, 2.75); bed(9.05, 0.75, 10.0, 2.75); nightstand(7.8, 0.75);
  credenza(5.45, 4.75, 6.95, 5.2); screen(5.6, 0.72, 4.86, 6.8, 1.12, 4.9);
  armchair(9.6, 4.35, 3);
  // --- Room 3.03: junior suite
  bed(11.0, 0.75, 12.7, 2.85); nightstand(10.72, 0.95); nightstand(13.02, 0.95);
  sofa(14.25, 0.55, 15.15, 2.6, 'x1'); coffeeTable(13.35, 1.3, 13.95, 2.0);
  floorLamp(14.8, 4.9); plant(10.75, 4.9, 0.8);
  // --- Housekeeping: dock for the service robot, linen shelves, trolleys, sink
  dockN(23.4, 0.3);
  rack(21.35, 1.55, 21.95, 4.85);
  trolley(24.45, 3.55, 25.4, 4.25); trolley(24.45, 2.2, 25.4, 2.9);
  block(24.55, 0, 0.45, 25.45, 0.9, 1.35, M.steel);
  // --- Room 3.04
  bed(26.2, 0.75, 27.9, 2.85); nightstand(25.92, 0.95); nightstand(28.2, 0.95);
  wardrobe(29.2, 0.45, 29.85, 1.9); armchair(29.3, 4.3, 3);
  // --- Laundry (annex)
  for (let i = 0; i < 4; i++) washer(22.2 + i * 0.68, -3.88);
  block(22.8, 0.86, -2.4, 24.8, 0.92, -1.6, M.wood); block(22.95, 0, -2.3, 24.65, 0.86, -1.7, M.steel, M.lnSoft); shadow(23.8, -2.0, 2.0, 0.8, 0.5);
  trolley(24.0, -0.95, 24.9, -0.35);
  // --- Linen store (annex)
  rack(26.0, -3.95, 29.6, -3.35); rack(26.7, -2.45, 29.6, -1.85);
  pallet(29.0, -0.85, 2);
  // --- Guest lounge
  bookshelf(0.32, 8.4, 0.72, 10.4); bookshelf(0.32, 10.6, 0.72, 12.6);
  rug(3.0, 11.6, 3.6, 2.0);
  sofa(1.7, 11.85, 4.3, 12.7, 'z1'); coffeeTable(2.4, 10.95, 3.6, 11.5);
  armchair(1.5, 10.2, 2); armchair(5.0, 11.25, 3); floorLamp(6.55, 12.4); plant(6.55, 8.5, 0.85);
  // --- Room 3.05 (door from the main corridor)
  bed(7.55, 10.6, 9.25, 12.6, 'z1'); nightstand(7.32, 12.38); nightstand(9.6, 12.38);
  block(10.95, 0, 8.6, 11.55, 0.72, 9.9, M.furn); chair(10.55, 9.25, 2);
  wardrobe(7.15, 8.15, 8.45, 8.7); armchair(10.9, 12.0, 3);
  // --- Room 3.06 (door from the south corridor)
  bed(14.85, 8.3, 16.55, 10.3); nightstand(14.5, 8.5); nightstand(16.9, 8.5);
  block(18.25, 0, 8.6, 18.85, 0.72, 9.9, M.furn); chair(17.85, 9.25, 2);
  armchair(18.2, 11.95, 1);
  // --- Breakfast room: buffet and tables; the west part stays free (cleaner + dock)
  dockW(19.1, 10.45);
  buffet(24.2, 12.2, 29.4, 12.75);
  for (const cx of [24.6, 26.4, 28.2]) for (const cz of [9.35, 11.0]) { roundTable(cx, cz, 0.75); chair(cx - 0.62, cz, 2); chair(cx + 0.62, cz, 3); }
  plant(19.5, 8.5, 0.85); plant(19.5, 12.45, 0.85); plant(29.6, 8.5, 0.85);
  // --- Rooms 3.07–3.10 (south): beds against the far wall
  bed(0.55, 17.0, 2.0, 18.75, 'z1'); nightstand(2.3, 18.5);
  block(3.95, 0, 17.25, 4.45, 0.72, 18.55, M.furn); chair(3.55, 17.9, 2);
  wardrobe(3.3, 15.42, 4.4, 16.0);
  bed(7.3, 17.0, 8.25, 18.75, 'z1'); bed(9.75, 17.0, 10.7, 18.75, 'z1'); nightstand(9.0, 18.5);
  armchair(7.65, 15.95, 0);
  bed(13.55, 16.95, 15.15, 18.75, 'z1'); nightstand(13.25, 18.5);
  block(11.15, 0, 17.25, 11.7, 0.72, 18.55, M.furn); chair(12.1, 17.9, 3);
  armchair(11.6, 15.95, 2);
  bed(18.55, 16.95, 20.15, 18.75, 'z1'); nightstand(18.25, 18.5);
  block(15.55, 0, 17.25, 16.1, 0.72, 18.55, M.furn); chair(16.5, 17.9, 3);
  wardrobe(15.55, 15.42, 16.65, 16.0);
  // --- Suite 3.11: king bed, lounge, desk
  bed(25.9, 16.55, 27.9, 18.75, 'z1'); nightstand(25.55, 18.5); nightstand(28.25, 18.5);
  rug(26.9, 17.45, 3.4, 2.3);
  sofa(20.7, 17.95, 22.9, 18.8, 'z1'); coffeeTable(21.2, 17.05, 22.3, 17.55); armchair(20.95, 16.25, 2);
  block(28.6, 0, 15.45, 29.85, 0.72, 16.05, M.wood); chair(29.2, 16.5, 1);
  wardrobe(24.0, 15.42, 25.2, 16.0); plant(29.6, 18.55, 0.85);
  // --- West wing: rooms 3.12–3.14
  bed(0.9, 19.45, 2.6, 21.5); nightstand(0.62, 19.6); nightstand(2.92, 19.6);
  block(3.95, 0, 19.4, 4.45, 0.72, 20.7, M.furn); chair(3.55, 20.05, 2);
  sofa(0.45, 23.4, 1.3, 25.3, 'x0'); coffeeTable(1.6, 24.0, 2.3, 24.7); armchair(2.75, 24.35, 3);
  bed(8.6, 19.45, 10.2, 21.45); nightstand(8.3, 19.6); nightstand(10.5, 19.6);
  bed(8.6, 23.45, 10.2, 25.4, 'z1'); nightstand(8.3, 25.2); nightstand(10.5, 25.2); armchair(10.45, 22.68, 3);
}

/* =================================================== the rest of the building */
const MULLION = 1.8;        // curtain wall: mullion spacing (m)
// outline edges facing away from / towards the viewer, and their corners
const OUT_BACK = [], OUT_FRONT = [];
OUTLINE.forEach((p, i) => {
  const q = OUTLINE[(i + 1) % OUTLINE.length], nx = q[1] - p[1], nz = -(q[0] - p[0]);
  (nx <= 0 && nz <= 0 ? OUT_BACK : OUT_FRONT).push([p, q]);
});
const cornersOf = (edges) => [...new Set(edges.flatMap(([p, q]) => [p.join(), q.join()]))].map((s) => s.split(',').map(Number));
const UP_CORNERS = cornersOf(OUT_BACK), DOWN_CORNERS = cornersOf(OUT_FRONT);

/**
 * Thin outlines of the levels that are not on screen ("threads"): vertical lines up from the back
 * corners and down from the front corners, one slab outline per level, the lift shafts above the
 * cut. `focus` = the level the camera looks at (fractional while the view slides). Only the edges
 * that cannot cross the floor on screen are drawn: the back ones above it, the front ones below.
 */
function ghostLines(focus, out = new LineBuilder()) {
  const fy = levelY(focus), top = fy + WALL_H, bot = fy - SLAB_T, T = M.lnThread;
  for (const [x, z] of UP_CORNERS) out.seg([x, top, z], [x, ROOF_Y, z], T);
  for (const [x, z] of DOWN_CORNERS) out.seg([x, bot, z], [x, BASE_Y, z], T);
  for (const y of [...LEVELS.map(levelY), ROOF_Y, BASE_Y]) {
    if (y > top + 0.05) for (const [p, q] of OUT_BACK) out.seg([p[0], y, p[1]], [q[0], y, q[1]], T);
    else if (y < bot - 0.05) for (const [p, q] of OUT_FRONT) out.seg([p[0], y, p[1]], [q[0], y, q[1]], T);
  }
  // large office windows: mullions and the slab line under each level — on the façades facing the
  // viewer below the cut, on the far façades above it (B1 is underground: no windows)
  for (const lv of LEVELS) {
    if (lv < 1) continue;
    const y0 = levelY(lv), y1 = (lv === LEVELS[LEVELS.length - 1] ? ROOF_Y : levelY(lv + 1)) - SLAB_T;
    const below = y0 < bot - 0.05, above = y0 > top + 0.05;
    if (!below && !above) continue;
    const hi = below ? Math.min(y1, bot) : y1;
    for (const [p, q] of below ? OUT_FRONT : OUT_BACK) {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(len / MULLION));
      for (let i = 1; i < n; i++) {
        const t = i / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
        out.seg([x, y0, z], [x, hi, z], M.lnWin);
      }
      if (hi === y1) out.seg([p[0], y1, p[1]], [q[0], y1, q[1]], M.lnWin);
    }
  }
  for (const L of LAYOUT.lifts) {
    const [sx0, sz0, sx1, sz1] = L.shaft;
    if (SHAFT_TOP <= top) continue;
    for (const [x, z] of [[sx0, sz0], [sx1, sz0], [sx1, sz1], [sx0, sz1]]) out.seg([x, top, z], [x, SHAFT_TOP, z], M.lnGhost, 1, 0.22);
    out.poly([[sx0, SHAFT_TOP, sz0], [sx1, SHAFT_TOP, sz0], [sx1, SHAFT_TOP, sz1], [sx0, SHAFT_TOP, sz1]], M.lnGhost, 1, 0, 0, true);
    for (const lv of LEVELS) {
      const y = levelY(lv);
      if (y <= top + 0.05) continue;
      out.poly([[sx0, y, sz0], [sx1, y, sz0], [sx1, y, sz1], [sx0, y, sz1]], M.lnGhost, 1, 0.22, 0, true);
      out.poly([[sx0, y, sz1], [sx0, y, sz1 + 1.6], [sx1, y, sz1 + 1.6], [sx1, y, sz1]], M.lnGhost, 1, 0.22);
    }
  }
  return out;
}

/** room at a plan position on a floor */
function roomAt(x, z, floor = 1) {
  for (const r of PLANS[floor].rooms) if (x >= r.r[0] && x <= r.r[2] && z >= r.r[1] && z <= r.r[3]) return r.name;
  return LAYOUT.building;
}
/** the room record (for picking and cleaning tasks) */
function roomRecordAt(x, z, floor = 1) {
  for (const r of PLANS[floor].rooms) if (x >= r.r[0] && x <= r.r[2] && z >= r.r[1] && z <= r.r[3]) return r;
  return null;
}

/* ===================================================== v3: the building view */
const GROUND_Y = -SLAB_T;                 // the street: the ground floor's slab stands on it
const SHELL_LEVELS = [1, 2, 3, 4];        // the levels above ground (B1 stays out of sight)
const TOP_LEVEL = LEVELS[LEVELS.length - 1];
const levelTop = (lv) => (lv >= TOP_LEVEL ? ROOF_Y : levelY(lv + 1)) - SLAB_T;
const PARAPET_H = 0.65;

/** the boxes of one level, slab included, [x0, y0, z0, x1, y1, z1] — for picking a floor */
function levelBoxes(lv) {
  const y0 = levelY(lv) - SLAB_T, y1 = lv >= TOP_LEVEL ? ROOF_Y + PARAPET_H : levelTop(lv);
  return SLABS.map(([x0, z0, x1, z1]) => [x0, y0, z0, x1, y1, z1]);
}

/** the edges of a box that face the viewer: top outline, three front verticals, two bottom edges */
function visibleEdges(L, x0, y0, z0, x1, y1, z1, m, w = 1) {
  L.poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], m, w, 0, 0, true);
  for (const [x, z] of [[x1, z0], [x1, z1], [x0, z1]]) L.seg([x, y0, z], [x, y1, z], m, w);
  L.seg([x1, y0, z0], [x1, y0, z1], m, w); L.seg([x1, y0, z1], [x0, y0, z1], m, w);
}

/** slab band: one box per footprint part (a hair larger than the floors' own slabs, which it hides) */
function slabBand(opaque, lines, y0, y1, mat, ln) {
  const O = 0.025;
  for (const [x0, z0, x1, z1] of SLABS) opaque.box(x0 - O, y0, z0 - O, x1 + O, y1, z1 + O, mat, 1 | 2 | 4);
  const corners = new Set();
  for (const [p, q] of OUT_FRONT) {
    for (const y of [y0, y1]) lines.seg([p[0], y, p[1]], [q[0], y, q[1]], ln);
    corners.add(p.join()); corners.add(q.join());
  }
  for (const c of corners) { const [x, z] = c.split(',').map(Number); lines.seg([x, y0, z], [x, y1, z], ln); }
}

/**
 * The building as one volume: per level above ground a frosted curtain wall along the outline
 * (the panes facing away are culled; their mullions show blurred through the front), its slab
 * band, plus the roof with parapet, lift overrun, plant and a skylight. Each level is its own
 * set so the view can lift the floors apart and tint the one under the pointer.
 */
function buildShell() {
  const levels = {};
  for (const lv of SHELL_LEVELS) {
    const glass = new MeshBuilder(), opaque = new MeshBuilder(), glassLines = new LineBuilder(), lines = new LineBuilder();
    const y0 = levelY(lv), y1 = levelTop(lv);
    slabBand(opaque, glassLines, y0 - SLAB_T, y0 - 0.001, M.bldSlab, M.lnBld);
    OUTLINE.forEach((p, i) => {
      const q = OUTLINE[(i + 1) % OUTLINE.length], nx = Math.sign(q[1] - p[1]), nz = -Math.sign(q[0] - p[0]);
      const front = !(nx <= 0 && nz <= 0);
      glass.quad([[p[0], y0, p[1]], [p[0], y1, p[1]], [q[0], y1, q[1]], [q[0], y0, q[1]]], [nx, 0, nz], M.bldGlass, [0, 1, 1, 0]);
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.round(len / MULLION));
      for (let j = 1; j < n; j++) {
        const t = j / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
        (front ? glassLines : lines).seg([x, y0, z], [x, y1, z], front ? M.lnBld : M.lnBldSoft, front ? 0.9 : 1);
      }
      if (front) glassLines.seg([p[0], y1, p[1]], [q[0], y1, q[1]], M.lnBld);
    });
    if (lv === 1) {
      // main entrance on the east front (end of the main corridor): canopy and glass doors
      const ez0 = 5.25, ez1 = 8.15;
      opaque.box(30.03, 2.66, ez0 - 0.5, 32.4, 2.8, ez1 + 0.5, M.bldSlab, 31);
      visibleEdges(glassLines, 30.03, 2.66, ez0 - 0.5, 32.4, 2.8, ez1 + 0.5, M.lnBld);
      glass.quad([[30.02, y0, ez0], [30.02, 2.45, ez0], [30.02, 2.45, ez1], [30.02, y0, ez1]], [1, 0, 0], M.bldDoor, [0, 1, 1, 0]);
      glassLines.poly([[30.03, y0, ez0], [30.03, 2.45, ez0], [30.03, 2.45, ez1], [30.03, y0, ez1]], M.lnBld, 1.1);
      glassLines.seg([30.03, y0, (ez0 + ez1) / 2], [30.03, 2.45, (ez0 + ez1) / 2], M.lnBld, 1.1);
    }
    levels[lv] = { glass: glass.f32(), opaque: opaque.f32(), glassLines: glassLines.f32(), lines: lines.f32() };
  }

  // roof
  const glass = new MeshBuilder(), opaque = new MeshBuilder(), glassLines = new LineBuilder(), lines = new LineBuilder();
  const ry = ROOF_Y;
  slabBand(opaque, glassLines, ry - SLAB_T, ry, M.bldRoof, M.lnBld);
  const PT = 0.18;
  OUTLINE.forEach((p, i) => {     // parapet, just inside the outline
    const q = OUTLINE[(i + 1) % OUTLINE.length], nx = Math.sign(q[1] - p[1]), nz = -Math.sign(q[0] - p[0]);
    let x0 = Math.min(p[0], q[0]), x1 = Math.max(p[0], q[0]), z0 = Math.min(p[1], q[1]), z1 = Math.max(p[1], q[1]);
    if (nz) { z0 = nz > 0 ? z0 - PT : z0; z1 = nz > 0 ? z1 : z1 + PT; } else { x0 = nx > 0 ? x0 - PT : x0; x1 = nx > 0 ? x1 : x1 + PT; }
    opaque.box(x0, ry, z0, x1, ry + PARAPET_H, z1, M.bldRoof, 31);
    if (!(nx <= 0 && nz <= 0)) glassLines.seg([p[0], ry + PARAPET_H, p[1]], [q[0], ry + PARAPET_H, q[1]], M.lnBld);
    else lines.seg([p[0], ry + PARAPET_H, p[1]], [q[0], ry + PARAPET_H, q[1]], M.lnBldSoft);
  });
  for (const c of DOWN_CORNERS) glassLines.seg([c[0], ry, c[1]], [c[0], ry + PARAPET_H, c[1]], M.lnBld);
  // lift overrun over the core, two plant units, a skylight over the lobby
  for (const [x0, z0, x1, z1, h] of [[15.4, 0.3, 21.2, 4.35, 2.3], [23.4, 8.6, 27.6, 11.4, 1.1], [3.2, 1.6, 7.6, 4.2, 0.9]]) {
    opaque.box(x0, ry, z0, x1, ry + h, z1, M.bldSlab, 31);
    visibleEdges(glassLines, x0, ry, z0, x1, ry + h, z1, M.lnBld, 0.9);
  }
  glass.box(8.6, ry, 9.1, 17.4, ry + 0.5, 11.9, M.bldDoor, 1 | 2 | 4);
  visibleEdges(glassLines, 8.6, ry, 9.1, 17.4, ry + 0.5, 11.9, M.lnBld, 0.9);
  for (let x = 10.4; x < 17.4; x += 1.8) glassLines.seg([x, ry + 0.5, 9.1], [x, ry + 0.5, 11.9], M.lnBld, 0.8);
  const roof = { glass: glass.f32(), opaque: opaque.f32(), glassLines: glassLines.f32(), lines: lines.f32() };
  return { levels, roof };
}

/** rounded rectangle as a closed polyline in the ground plane */
function roundRect(x0, z0, x1, z1, r, seg = 5) {
  const pts = [];
  for (const [cx, cz, a0] of [[x1 - r, z0 + r, -Math.PI / 2], [x1 - r, z1 - r, 0], [x0 + r, z1 - r, Math.PI / 2], [x0 + r, z0 + r, Math.PI]]) {
    for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * (Math.PI / 2); pts.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); }
  }
  return pts;
}

// the street grid around the building: blocks between 8 m roads (x bands × z bands)
const STREET_X = [[-62, -12], [-4, 34], [42, 94]], STREET_Z = [[-64, -16.4], [-8.4, 29.6], [37.6, 86]];
// neighbours: [x0, z0, x1, z1, height] — drawn as calm outlines with a line per storey
const NEIGHBOURS = [
  [-52, -4.4, -31, 11, 13.6], [-29, -4.4, -16, 25.6, 10.2], [-52, 13, -31, 25.6, 6.8],
  [0, -54, 15, -20.4, 17], [17, -54, 30, -20.4, 10.2],
  [-52, -54, -16, -20.4, 9.6], [46, -54, 82, -20.4, 13.6],
  [46, -4.4, 63, 25.6, 13.6], [65, -4.4, 82, 25.6, 10.2],
  [0, 41.6, 14, 72, 10.2], [16, 41.6, 30, 64, 13.6], [46, 41.6, 82, 72, 6.8],
  [-52, 41.6, -16, 72, 10.2],
];
const STREET_CENTRE = [15, 10.6];

/** a minimal street: kerbs, pavements, dashed centre lines, zebra crossings, benches, neighbours */
function buildStreet() {
  const lines = new LineBuilder(), decals = new DecalBuilder(), opaque = new MeshBuilder();
  const g = GROUND_Y + 0.004;
  // blocks: pavement (a pale fill) and the kerb
  for (const [x0, x1] of STREET_X) for (const [z0, z1] of STREET_Z) {
    const r = 2.6, pts = roundRect(x0, z0, x1, z1, r);
    lines.poly(pts.map(([x, z]) => [x, g, z]), M.lnCtx, 1, 0, 0, true);
    const w = x1 - x0, d = z1 - z0;
    decals.add((x0 + x1) / 2, g - 0.002, (z0 + z1) / 2, 0, w, d, 3, M.ctxWalk, 1, r / (Math.min(w, d) / 2), 0.004);
  }
  // centre lines between the junctions (dashed), kept clear of the crossings
  const gap = 5.2;
  for (const [x0, x1] of STREET_X.slice(0, -1).map((b, i) => [b[1], STREET_X[i + 1][0]])) {
    const x = (x0 + x1) / 2;
    for (const [z0, z1] of STREET_Z) lines.seg([x, g, z0 + gap - 4.4], [x, g, z1 - gap + 4.4], M.lnCtxSoft, 1, 3.6);
  }
  for (const [z0, z1] of STREET_Z.slice(0, -1).map((b, i) => [b[1], STREET_Z[i + 1][0]])) {
    const z = (z0 + z1) / 2;
    for (const [x0, x1] of STREET_X) lines.seg([x0 + gap - 4.4, g, z], [x1 - gap + 4.4, g, z], M.lnCtxSoft, 1, 3.6);
  }
  // zebra crossings on the arms of the junctions next to the building
  const zebraZ = (xa, xb, z0) => { for (let x = xa + 0.55; x < xb - 0.3; x += 1.0) decals.add(x, g, z0 + 1.5, 0, 0.5, 3, 3, M.ctxZebra, 1, 0.08, 0.02); };
  const zebraX = (za, zb, x0) => { for (let z = za + 0.55; z < zb - 0.3; z += 1.0) decals.add(x0 + 1.5, g, z, 0, 3, 0.5, 3, M.ctxZebra, 1, 0.08, 0.02); };
  zebraZ(34, 42, 25.4); zebraZ(34, 42, 38.8); zebraX(29.6, 37.6, 29.8); zebraX(29.6, 37.6, 43.2);
  zebraZ(34, 42, -7.0); zebraX(-16.4, -8.4, 29.8);
  zebraZ(-12, -4, 25.4); zebraX(29.6, 37.6, -2.8);
  // benches on the forecourt and along the east pavement
  const bench = (cx, cz, alongX) => {
    const hl = 0.9, hd = 0.27, [ax, az] = alongX ? [hl, hd] : [hd, hl];
    opaque.box(cx - ax, g, cz - az, cx + ax, g + 0.45, cz + az, M.bench, 31);
    visibleEdges(lines, cx - ax, g, cz - az, cx + ax, g + 0.45, cz + az, M.lnCtx, 0.9);
    // backrest on the far side
    const [bx0, bz0, bx1, bz1] = alongX ? [cx - ax, cz - az, cx + ax, cz - az + 0.07] : [cx - ax, cz - az, cx - ax + 0.07, cz + az];
    opaque.box(bx0, g + 0.45, bz0, bx1, g + 0.88, bz1, M.bench, 31);
    visibleEdges(lines, bx0, g + 0.45, bz0, bx1, g + 0.88, bz1, M.lnCtx, 0.9);
  };
  bench(15.5, 26.9, true); bench(21.5, 26.9, true); bench(27.5, 26.9, true);
  bench(32.5, 13.5, false); bench(32.5, -1.5, false);
  // neighbours
  for (const [x0, z0, x1, z1, h] of NEIGHBOURS) {
    visibleEdges(lines, x0, g, z0, x1, g + h, z1, M.lnCtxSoft);
    for (let y = FLOOR_H; y < h - 0.5; y += FLOOR_H) lines.poly([[x1, g + y, z0], [x1, g + y, z1], [x0, g + y, z1]], M.lnCtxSoft, 0.8);
  }
  // the building's own soft shadow on the street (as on floor 1)
  for (const [sx0, sz0, sx1, sz1] of SLABS) {
    const cx = (sx0 + sx1) / 2, cz = (sz0 + sz1) / 2, w = sx1 - sx0, d = sz1 - sz0;
    const hc = Math.min(w + 5, d + 2) / 2;
    decals.add(cx + 2.2, GROUND_Y + 0.001, cz + 0.4, 0, w + 5, d + 2, 3, M.groundShadow, 0.6, 0.3, Math.min(2.6, 0.55 * hc) / hc);
  }
  return { lines: lines.f32(), decals: decals.f32(), opaque: opaque.f32() };
}

/* ===== sim.js ===== */
/*
 * Olivaw Building — sim.js
 * Deterministic, fixed-step simulation: navigation graphs (one per floor) with keep-right lanes,
 * pure-pursuit path following, simple collision yielding, automatic doors, lifts with a
 * request/board/ride hand-shake between floors, cleaning coverage, and operator actions
 * (resolve an incident, send a cleaner to a room). Robot behaviour is written as small generator
 * scripts.
 *
 * The UI only talks to the simulation through a few calls (assignClean, resolveIssue, …) — so the
 * same code can later be replaced by real telemetry (positions, statuses, lift events) and real
 * commands through the Olivaw API.
 */


const TIME_SCALE = 15;      // 1 simulated second = 15 operational seconds (clock & ETAs)
const STEP = 1 / 60;
const LANE = 0.55;
const TURN = 2.6;                   // rad/s
const ACC = 1.4, DEC = 1.1;         // u/s²

const angDiff = (a, b) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const capDist = (L, x, z) => {
  const ax = L.a[0], az = L.a[1], dx = L.b[0] - ax, dz = L.b[1] - az, l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const rectDist = (R, x, z) => Math.hypot(Math.max(R[0] - x, 0, x - R[2]), Math.max(R[1] - z, 0, z - R[3]));
// a lock is a capsule (a → b, radius r) or, for a reserved area, a rectangle with a margin r
const lockDist = (L, x, z) => (L.rect ? rectDist(L.rect, x, z) : capDist(L, x, z));
const inLock = (L, x, z) => lockDist(L, x, z) < L.r;
/** does a capsule lock reach into a rectangle (+ margin)? */
const lockTouches = (L, R, m) => {
  if (L.rect) return false;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, x = L.a[0] + (L.b[0] - L.a[0]) * t, z = L.a[1] + (L.b[1] - L.a[1]) * t;
    if (rectDist(R, x, z) < L.r + m) return true;
  }
  return false;
};
const H_NORTH = Math.PI / 2;   // facing -Z
const H_SOUTH = -Math.PI / 2;  // facing +Z
const H_WEST = Math.PI;        // facing -X
const H_EAST = 0;              // facing +X

/* =============================================================== navigation */

class Nav {
  constructor(def) {
    this.nodes = {}; this.places = def.places || {};
    for (const [id, [x, z, lane]] of Object.entries(def.nodes)) this.nodes[id] = { id, x, z, lane: !!lane, adj: [] };
    for (const e of def.edges) {
      const [a, b] = e.split('-'), A = this.nodes[a], B = this.nodes[b];
      const d = Math.hypot(A.x - B.x, A.z - B.z);
      A.adj.push([b, d]); B.adj.push([a, d]);
    }
  }
  route(from, to) {
    if (from === to) return [from];
    const dist = { [from]: 0 }, prev = {}, open = new Set([from]), done = new Set();
    while (open.size) {
      let u = null, best = Infinity;
      for (const n of open) if (dist[n] < best) { best = dist[n]; u = n; }
      open.delete(u); done.add(u);
      if (u === to) break;
      for (const [v, w] of this.nodes[u].adj) {
        if (done.has(v)) continue;
        const nd = best + w;
        if (nd < (dist[v] ?? Infinity)) { dist[v] = nd; prev[v] = u; open.add(v); }
      }
    }
    if (!(to in prev)) return null;
    const out = [to];
    while (out[0] !== from) out.unshift(prev[out[0]]);
    return out;
  }
  /** node ids → polyline with keep-right lane offsets (mitred at corners) */
  polyline(ids, start) {
    const N = ids.map((id) => this.nodes[id]);
    const lane = (i) => i >= 0 && i < N.length - 1 && N[i].lane && N[i + 1].lane;
    const seg = (i) => { const dx = N[i + 1].x - N[i].x, dz = N[i + 1].z - N[i].z, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
    const pts = start ? [[start.x, start.z]] : [];
    for (let i = 0; i < N.length; i++) {
      const a = lane(i - 1), b = lane(i), n = N[i];
      let p;
      const merge = b && !a && i > 0;
      if (a && b) {
        const [d1x, d1z] = seg(i - 1), [d2x, d2z] = seg(i);
        const p1 = [n.x - LANE * d1z, n.z + LANE * d1x], p2 = [n.x - LANE * d2z, n.z + LANE * d2x];
        const det = -d1x * d2z + d1z * d2x;
        if (Math.abs(det) < 1e-3) {
          if (d1x * d2x + d1z * d2z < 0) { pts.push(p1); p = p2; } else p = p1;
        } else {
          const bx = p2[0] - p1[0], bz = p2[1] - p1[1];
          const t = (-bx * d2z + bz * d2x) / det;
          p = [p1[0] + t * d1x, p1[1] + t * d1z];
        }
      } else if (a) { const [dx, dz] = seg(i - 1); p = [n.x - LANE * dz, n.z + LANE * dx]; }
      else if (b) { const [dx, dz] = seg(i); p = [n.x - LANE * dz, n.z + LANE * dx]; }
      else p = [n.x, n.z];
      if (merge) p.merge = true;
      pts.push(p);
    }
    const out = prune(pts);
    // drop a short first leg that would make the robot reverse onto its own path
    while (start && out.length >= 3) {
      const [a, b, c] = out, l1 = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const d1 = [(b[0] - a[0]) / (l1 || 1), (b[1] - a[1]) / (l1 || 1)];
      const l2 = Math.hypot(c[0] - b[0], c[1] - b[1]), d2 = [(c[0] - b[0]) / (l2 || 1), (c[1] - b[1]) / (l2 || 1)];
      if (l1 < 1.3 && d1[0] * d2[0] + d1[1] * d2[1] < -0.2) out.splice(1, 1); else break;
    }
    return out;
  }
  nearest(x, z, ids) {
    let best = null, bd = Infinity;
    for (const id of ids || Object.keys(this.nodes)) { const n = this.nodes[id], d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = id; } }
    return best;
  }
}

function prune(pts) {
  const out = [];
  for (const p of pts) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.04) out.push(p); else { if (p.merge) q.merge = true; if (p.cross) q.cross = p.cross; }
  }
  // drop collinear middle points
  for (let i = out.length - 2; i >= 1; i--) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const dt = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
    if (Math.abs(cr) < 1e-4 && dt > 0 && !b.merge && !b.cross) out.splice(i, 1);
  }
  return out;
}

class Follower {
  constructor(pts, look = 0.55) {
    this.pts = pts; this.look = look; this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.len = this.cum[this.cum.length - 1]; this.i = 0; this.s = 0;
  }
  /** advance the progress point to the closest point within a short window ahead (monotonic) */
  project(x, z) {
    if (this.pts.length < 2) { this.s = this.len; return; }
    let best = this.s, bd = Infinity;
    const end = Math.min(this.len, this.s + 1.6);
    for (let s = this.s; s <= end + 1e-6; s += 0.03) {
      const p = this.at(s), d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
      if (d < bd - 1e-9) { bd = d; best = s; }
    }
    const p = this.at(end), d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
    if (d < bd) best = end;
    this.s = best;
    while (this.i < this.pts.length - 2 && this.cum[this.i + 1] <= this.s) this.i++;
  }
  /** pure-pursuit target: first point ahead that is at least `look` away from the robot */
  target(x, z, look) {
    for (let s = this.s; s < this.len; s += 0.04) {
      const p = this.at(s);
      if ((p[0] - x) ** 2 + (p[1] - z) ** 2 >= look * look) return p;
    }
    return this.pts[this.pts.length - 1];
  }
  at(s) {
    const P = this.pts, C = this.cum;
    if (s >= this.len) return P[P.length - 1];
    let i = s >= C[this.i] ? this.i : 0;
    while (i < C.length - 2 && C[i + 1] < s) i++;
    const t = (s - C[i]) / ((C[i + 1] - C[i]) || 1);
    return [P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t];
  }
  remaining() {
    const out = [this.at(this.s)];
    for (let i = this.i + 1; i < this.pts.length; i++) if (this.cum[i] > this.s) out.push(this.pts[i]);
    return out;
  }
}

/* ==================================================================== doors */

class Door {
  constructor(d, sim) { Object.assign(this, d); this.sim = sim; this.open = 0; this.hold = 0; this.by = null; }
  request(r) {
    if (this.hold <= 0 && this.open < 0.05) this.sim.event('door', `Door opened · ${this.name}`, this.x, levelY(this.floor) + 2.7, this.z, r);
    this.hold = 0.9; this.by = r;
  }
  update(dt) {
    if (this.hold > 0) { this.hold -= dt; this.open = Math.min(1, this.open + dt / 0.42); }
    else this.open = Math.max(0, this.open - dt / 0.6);
  }
}

/* ==================================================================== lifts */

// where an idle lift goes next from the lobby: people use the lifts too (levels 0 = B1 … 4)
const IDLE_TRIPS = [3, 4, 2, 0, 3, 2, 4, 2];

class Lift {
  constructor(d, sim) {
    Object.assign(this, d); this.sim = sim;
    this.level = 1; this.y = 0; this.vy = 0; this.door = 0; this.state = 'idle';
    this.queue = []; this.job = null; this.rider = null; this.target = 1;
    this.openT = 0; this.idleT = 0; this.idleLimit = 9; this.trips = 0; this.dir = 0;
    this.waitNode = d.id === 'A' ? 'LA_w' : 'LB_w';
  }
  get display() { return floorName(Math.round(this.y / FLOOR_H) + 1); }
  call(r, level) { this.queue.push({ r, from: level, to: null, stage: 'pickup' }); }
  readyFor(r, level) { return this.job && this.job.r === r && this.job.stage === 'pickup' && this.level === level && this.state === 'open' && this.door > 0.97; }
  board(r) { this.rider = r; }
  send(r, level) { if (this.job && this.job.r === r) { this.job.to = level; this.job.stage = 'go'; } }
  arrived(r, level) { return this.job && this.job.r === r && this.job.stage === 'drop' && this.level === level && this.state === 'open' && this.door > 0.97; }
  alight(r) { if (this.rider === r) this.rider = null; if (this.job && this.job.r === r) this.job.stage = 'done'; }
  _goto(level) {
    if (level === this.level && Math.abs(this.y - levelY(level)) < 0.01) { this.state = 'opening'; return; }
    this.target = level; this.state = 'moving'; this.dir = Math.sign(level - this.level) || 1; this.trips++;
  }
  update(dt) {
    if (!this.job && this.queue.length && this.state === 'idle') this.job = this.queue.shift();
    switch (this.state) {
      case 'idle':
        if (this.job) { if (this.job.stage === 'pickup') this._goto(this.job.from); break; }
        this.idleT += dt;
        if (this.idleT > this.idleLimit) {
          this.idleT = 0;
          const home = this.level === 1;
          this.idleLimit = home ? 14 + ((this.trips * 7) % 9) : 5 + ((this.trips * 3) % 5);
          this._goto(home ? IDLE_TRIPS[(this.trips + (this.id === 'B' ? 3 : 0)) % IDLE_TRIPS.length] : 1);
        }
        break;
      case 'moving': {
        const ty = levelY(this.target), d = ty - this.y;
        const vmax = 1.7, a = 1.3;
        const want = Math.sign(d) * Math.min(vmax, Math.sqrt(2 * a * Math.abs(d)));
        this.vy += clamp(want - this.vy, -a * dt, a * dt);
        this.y += this.vy * dt;
        if (Math.abs(d) < 0.004 || Math.sign(ty - this.y) !== Math.sign(d)) {
          this.y = ty; this.vy = 0; this.level = this.target; this.dir = 0; this.state = 'opening';
          if (this.job && this.job.stage === 'go') this.job.stage = 'drop';
        }
        break;
      }
      case 'opening':
        this.door = Math.min(1, this.door + dt / 0.55);
        if (this.door >= 1) { this.state = 'open'; this.openT = 0; }
        break;
      case 'open':
        this.openT += dt;
        if (this.job) {
          if (this.job.stage === 'go' || this.job.stage === 'done') this.state = 'closing';
          else if (this.job.stage === 'pickup' && this.openT > 30) { this.job = null; this.state = 'closing'; }
        } else if (this.openT > 1.4) this.state = 'closing';
        break;
      case 'closing':
        this.door = Math.max(0, this.door - dt / 0.55);
        if (this.door <= 0) {
          if (this.job && this.job.stage === 'go') this._goto(this.job.to);
          else { if (this.job && this.job.stage === 'done') this.job = null; this.state = 'idle'; this.idleT = 0; }
        }
        break;
    }
    if (this.rider) this.rider.y = this.y;
  }
  get statusText() {
    if (this.state === 'moving') return `Moving ${this.dir > 0 ? 'up' : 'down'} · to Floor ${floorName(this.target)}`;
    if (this.state === 'opening' || this.state === 'open') return `Doors open · Floor ${floorName(this.level)}`;
    if (this.state === 'closing') return `Doors closing · Floor ${floorName(this.level)}`;
    return `Idle · Floor ${floorName(this.level)}`;
  }
}

/* ================================================================= coverage */

class Coverage {
  constructor(plan, res = 20) {
    this.x0 = plan.x0; this.z0 = plan.z0; this.res = res;
    this.w = Math.ceil((plan.x1 - plan.x0) * res); this.h = Math.ceil((plan.z1 - plan.z0) * res);
    this.data = new Uint8Array(this.w * this.h * 4);       // 4 channels: RGBA
    this.dirty = null; this.used = [false, false, false, false];
  }
  _mark(x0, y0, x1, y1) {
    const d = this.dirty;
    this.dirty = d ? [Math.min(d[0], x0), Math.min(d[1], y0), Math.max(d[2], x1), Math.max(d[3], y1)] : [x0, y0, x1, y1];
  }
  stamp(ch, x, z, r) {
    const res = this.res, R = r * res, cx = (x - this.x0) * res, cy = (z - this.z0) * res;
    const ix0 = Math.max(0, Math.floor(cx - R - 2)), ix1 = Math.min(this.w, Math.ceil(cx + R + 2));
    const iy0 = Math.max(0, Math.floor(cy - R - 2)), iy1 = Math.min(this.h, Math.ceil(cy + R + 2));
    if (ix1 <= ix0 || iy1 <= iy0) return;
    const D = this.data, W = this.w;
    for (let y = iy0; y < iy1; y++) for (let xx = ix0; xx < ix1; xx++) {
      const d = Math.hypot(xx + 0.5 - cx, y + 0.5 - cy);
      const v = Math.round(clamp((R - d) / 2.4 + 0.5, 0, 1) * 255);
      const k = (y * W + xx) * 4 + ch;
      if (v > D[k]) D[k] = v;
    }
    this._mark(ix0, iy0, ix1, iy1);
    this.used[ch] = true;
  }
  clear(ch) {
    const D = this.data;
    for (let k = ch; k < D.length; k += 4) D[k] = 0;
    this._mark(0, 0, this.w, this.h);
    this.used[ch] = false;
  }
  takeDirty() { const d = this.dirty; this.dirty = null; return d; }
}

/* =================================================================== robots */

class Robot {
  constructor(def, sim) {
    Object.assign(this, def);
    this.def = def;
    const T = ROBOT_TYPES[def.type];
    this.T = T; this.len = T.len; this.wid = T.wid; this.h = T.h; this.kind = T.kind;
    this.x = def.start.x; this.z = def.start.z; this.heading = def.start.h; this.node = def.start.node;
    this.floor = def.floor || 1;
    this.v = 0; this.y = levelY(this.floor); this.alpha = 1; this.hidden = false;
    this.status = 'working'; this.task = { title: '', sub: '', kind: 'work' };
    this.carry = !!def.carry; this.follow = null; this.doorsOnPath = []; this.locksOnPath = []; this.merges = []; this.blocker = null; this.lockWants = { held: [], group: [], ahead: Infinity }; this.waitReason = null; this.granted = false;
    this.blockedT = 0; this.ghostT = 0; this.cap = Infinity;
    this.dist = 0; this.lastEvent = null; this.nextStop = ''; this.track = null; this.lift = null; this.exiting = false;
    this.signal = 'Strong'; this.resv = null; this.resolve = false; this.userTask = null;
    this.sim = sim;
    this.co = def.program(this, sim);
  }
  get nav() { return this.sim.navs[this.floor]; }
  get locks() { return this.sim.floorLocks[this.floor]; }
  /** riding inside a cab: out of the traffic on any floor */
  get inCab() { return !!this.lift && !this.exiting; }
  get location() {
    if (this.inCab) return `${LAYOUT.building} · ${this.lift.name}`;
    return `${LAYOUT.building} · Floor ${floorName(this.floor)} · ${roomAt(this.x, this.z, this.floor)}`;
  }
  releaseLocks() { for (const L of this.sim.locks) if (L.owner === this && !L.fixed) L.owner = null; }
  /** while sweeping a reserved area the robot ignores the junction locks inside it (it owns the area) */
  _lockOk(L) { const R = this.resv; return !R || L === R.lock || !lockTouches(L, R.rect, 0); }
  /** a `whole` lock group is one mutex: holding or wanting any part means all of it */
  _wholeGroups(list) {
    for (const L of [...list]) if (L.whole) for (const K of this.locks) if (K.grp === L.grp && !list.includes(K) && this._lockOk(K)) list.push(K);
  }
  /**
   * Junction locks this robot needs: the ones it is inside, plus the next "group" — the first lock
   * ahead and the consecutive locks of the same `grp` the path runs through right after it.
   */
  computeLockWants() {
    const out = { held: [], group: [], ahead: Infinity };
    this.lockWants = out;
    if (this.hidden || this.inCab) return out;
    const f = this.follow;
    for (const L of this.locks) if (this._lockOk(L) && inLock(L, this.x, this.z)) out.held.push(L);
    if (!f) { this._wholeGroups(out.held); return out; }
    // on the path we are already within a lock interval → count it as held (position may cut the corner)
    for (const q of this.locksOnPath) if (q.a <= f.s && q.b > f.s && !out.held.includes(q.L) && this._lockOk(q.L)) out.held.push(q.L);
    this._wholeGroups(out.held);
    const next = this.locksOnPath.filter((q) => q.a > f.s && !out.held.includes(q.L) && this._lockOk(q.L)).sort((a, b) => a.a - b.a);
    if (!next.length) return out;
    const first = next[0], ahead = Math.max(0, first.a - f.s);
    if (ahead > 2.6) return out;
    out.ahead = ahead;
    out.group.push(first.L);
    if (first.L.whole) this._wholeGroups(out.group);
    else if (first.L.grp) for (const q of next.slice(1)) { if (q.L.grp === first.L.grp) out.group.push(q.L); else break; }
    // committed: granted last step and either too close to stop or still free to move — a robot keeps
    // its grant until it is through (it may be part-way through a group, and taking the rest away would
    // strand it between two locks); a robot stuck behind another one gives its grant up
    out.commit = this.granted && (!this.blocker || ahead < 0.5 * this.len + 0.45 + (this.v * this.v) / (2 * DEC));
    return out;
  }
  /** arc-length intervals of the traffic locks this path crosses (recomputed when areas get reserved) */
  _lockIntervals() {
    const f = this.follow, lk = [];
    if (!f) { this.locksOnPath = lk; return; }
    for (const L of this.locks) {
      let inside = false, a = 0;
      for (let s = 0; s <= f.len + 0.05; s += 0.05) {
        const p = f.at(Math.min(s, f.len));
        const inn = inLock(L, p[0], p[1]);
        if (inn && !inside) { inside = true; a = s; }
        if (!inn && inside) { inside = false; lk.push({ L, a, b: s }); }
      }
      if (inside) lk.push({ L, a, b: Infinity });
    }
    this.locksOnPath = lk;
  }
  setPath(pts, look) {
    this.follow = new Follower(pts, look);
    const f = this.follow;
    this.merges = [];
    pts.forEach((p, i) => {
      if (p.merge && i > 0) this.merges.push({ s: f.cum[i], x: p[0], z: p[1], commit: 0.75 });
      if (p.cross && i > 0) this.merges.push({ s: f.cum[i], x: p.cross[0], z: p.cross[1], commit: 0.3 });
    });
    this._lockIntervals();
    // doors crossed by this path (arc-length position)
    const list = [];
    for (const d of this.sim.floorDoors[this.floor]) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        if ((a[1] - d.z) * (b[1] - d.z) > 0 || Math.abs(b[1] - a[1]) < 1e-6) continue;
        const t = (d.z - a[1]) / (b[1] - a[1]), x = a[0] + (b[0] - a[0]) * t;
        if (Math.abs(x - d.x) <= d.w / 2 + 0.05) list.push({ door: d, s: f.cum[i] + t * (f.cum[i + 1] - f.cum[i]) });
      }
    }
    this.doorsOnPath = list;
  }
  /** one pure-pursuit step; returns true when the end of the path is reached */
  followStep(dt) {
    const f = this.follow;
    if (!f || f.pts.length < 2) return true;
    f.project(this.x, this.z);
    const remain = f.len - f.s;
    let cap = this.cap, why = this.cap < 0.05 ? 'block' : null;
    const lim = (c, w) => { if (c < cap) { cap = c; why = w; } };
    // doors on the way: ask them to open, wait in front if needed
    for (const c of this.doorsOnPath) {
      const ahead = c.s - f.s;
      if (ahead > -0.9 && ahead < 2.6) {
        c.door.request(this);
        if (ahead > 0 && ahead < 1.0 && c.door.open < 0.9) lim(0, 'door');
      }
    }
    // junction locks (arbitrated in Sim.step): wait outside until the whole group is ours
    const lw = this.lockWants;
    if (lw.group.length && lw.group.some((L) => L.owner !== this)) lim(Math.sqrt(2 * DEC * Math.max(0, lw.ahead - 0.5 * this.len - 0.35)), lw.group.some((L) => L.fixed) ? 'area' : 'lock');
    // merging into / crossing a corridor lane: give way to robots whose path crosses our approach
    for (const m of this.merges) {
      const ahead = m.s - f.s;
      if (ahead < m.commit || ahead > 2.6) continue;
      const mine = [];
      for (let s2 = f.s; s2 <= m.s + 0.6; s2 += 0.2) mine.push(f.at(Math.min(s2, f.len)));
      mine.push([m.x, m.z]);
      let yieldTo = null;
      for (const o of this.sim.robots) {
        if (o === this || o.hidden || o.floor !== this.floor || o.inCab || !o.follow) continue;
        if (Math.hypot(m.x - o.x, m.z - o.z) > 3.6) continue;
        if (o.blocker === this || o.waitReason) continue;   // only give way to robots that are free to move
        const g = o.follow;
        for (let s2 = g.s; s2 <= Math.min(g.len, g.s + 3.2) && !yieldTo; s2 += 0.15) {
          const q = g.at(s2);
          for (const p of mine) if (Math.abs(q[0] - p[0]) < 0.8 && Math.abs(q[1] - p[1]) < 0.8 && Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.8) { yieldTo = o; break; }
        }
        if (yieldTo) break;
      }
      if (yieldTo) lim(Math.sqrt(2 * DEC * Math.max(0, ahead - m.commit - 0.25)), 'merge');
    }
    this.waitReason = cap < 0.05 ? why : null;
    const [tx, tz] = f.target(this.x, this.z, Math.min(f.look, Math.max(remain, 0.02)));
    const dx = tx - this.x, dz = tz - this.z, dist = Math.hypot(dx, dz);
    if (remain < 0.035 || (dist < 0.02 && remain < 0.1)) {
      const e = f.pts[f.pts.length - 1];
      this.x = e[0]; this.z = e[1]; this.v = 0;
      return true;
    }
    const want = Math.atan2(-dz, dx), err = angDiff(want, this.heading);
    this.heading = wrap(this.heading + clamp(err, -TURN * dt, TURN * dt));
    let vt = Math.abs(err) > 1.05 ? 0 : this.vmax * Math.cos(err) ** 2;
    vt = Math.min(vt, Math.sqrt(2 * DEC * Math.max(0, remain - 0.01)) + 0.05, cap);
    this.v += clamp(vt - this.v, -ACC * 1.6 * dt, ACC * dt);
    if (this.v < 0) this.v = 0;
    const step = this.v * dt;
    this.x += Math.cos(this.heading) * step; this.z -= Math.sin(this.heading) * step;
    this.dist += step;
    if (this.track) { this.track.progress = clamp(f.s / (f.len || 1), 0, 1); this.track.etaSec = (f.len - f.s) / this.vmax; }
    return false;
  }
  update(dt) {
    this.dt = dt;
    this.cap = this._collisionCap(dt);
    this.co.next();
    this.lockWaitT = this.waitReason === 'lock' ? (this.lockWaitT || 0) + dt : 0;
    if (this.status !== 'charging') this.battery = Math.max(18, this.battery - (this.v * dt) * 0.028 - dt * 0.002);
  }
  /** path-based look-ahead: slow down / stop before another robot that sits on our path */
  _collisionCap(dt) {
    const f = this.follow;
    if (this.hidden || this.inCab || !f) { this.blockedT = 0; return Infinity; }
    if (this.ghostT > 0) { this.ghostT -= dt; return Infinity; }
    const look = 2.4;
    const rad = (r, hx, hz, dx, dz, d) => { const c = (hx * dx + hz * dz) / d; return Math.sqrt((0.5 * r.len * c) ** 2 + (0.5 * r.wid) ** 2 * (1 - c * c)); };
    let cap = Infinity, blocker = null;
    for (const o of this.sim.robots) {
      if (o === this || o.hidden || o.floor !== this.floor || o.inCab) continue;
      if (Math.hypot(o.x - this.x, o.z - this.z) > look + 1.2) continue;
      const ohx = Math.cos(o.heading), ohz = -Math.sin(o.heading);
      let prev = Infinity, last = [this.x, this.z];
      for (let s = 0; s <= look + 1e-6; s += 0.1) {
        const q = f.s + s >= f.len ? f.pts[f.pts.length - 1] : f.at(f.s + s);
        const dx = o.x - q[0], dz = o.z - q[1], d = Math.hypot(dx, dz) || 1e-6;
        let tx = q[0] - last[0], tz = q[1] - last[1], tl = Math.hypot(tx, tz);
        if (tl < 1e-4) { tx = Math.cos(this.heading); tz = -Math.sin(this.heading); tl = 1; }
        last = q;
        const clear = rad(this, tx / tl, tz / tl, dx, dz, d) + rad(o, ohx, ohz, dx, dz, d) + 0.07;
        if (s === 0 && d < clear) { prev = d; continue; }      // overlapping now: only care if we keep closing in
        if (d < clear && d <= prev) { const c = s < 0.12 ? 0 : Math.sqrt(2 * DEC * (s - 0.1)); if (c < cap) { cap = c; blocker = o; } break; }
        if (s > 0 && prev < clear && d > prev) break;          // moving away from it
        prev = d;
        if (f.s + s >= f.len) break;
      }
    }
    this.blocker = cap < 0.05 ? blocker : null;
    if (cap < 0.05) {
      this.blockedT += dt;
      // genuine deadlock: we block each other. The lower-priority robot briefly passes through.
      const o = this.blocker;
      if (o && o.blocker === this && this.blockedT > 1.2 && o.blockedT > 1.2 && this.prio < o.prio) { this.ghostT = 1.6; this.blockedT = 0; this.sim.deadlocks++; }
    } else this.blockedT = 0;
    return cap;
  }
  /** what the card shows */
  get statusInfo() {
    return { status: this.status, task: this.task, battery: Math.round(this.battery), location: this.location };
  }
}

/* ============================================================ behaviours */

function* wait(r, sec, onTick) { let t = 0; while (t < sec) { t += r.dt; onTick && onTick(t); yield; } }

function* turnTo(r, ang) {
  r.v = 0;
  while (Math.abs(angDiff(ang, r.heading)) > 0.015) {
    const e = angDiff(ang, r.heading);
    r.heading = wrap(r.heading + clamp(e, -TURN * r.dt, TURN * r.dt));
    yield;
  }
  r.heading = ang;
}

function* drive(r, pts, opt = {}) {
  r.setPath([[r.x, r.z], ...pts], opt.look ?? 0.45);
  while (!r.followStep(r.dt)) { opt.onStep && opt.onStep(); yield; }
  r.follow = null; r.doorsOnPath = []; r.locksOnPath = []; r.merges = [];
}

function* goTo(r, sim, target, opt = {}) {
  const nav = r.nav, ids = nav.route(r.node, target);
  if (!ids) { yield* wait(r, 1); return; }
  const pts = nav.polyline(ids, { x: r.x, z: r.z });
  r.nextStop = nav.places[target] || roomAt(nav.nodes[target].x, nav.nodes[target].z, r.floor);
  r.setPath(pts, opt.look ?? 0.55);
  r.track = opt.track || null;
  while (!r.followStep(r.dt)) {
    // tell the operator why the robot stands still: a reserved area ahead, or a robot with an incident
    const note = r.waitReason === 'area' ? 'Waiting · area being cleaned'
      : r.waitReason === 'block' && r.blocker && r.blocker.status === 'attention' ? `Waiting · ${r.blocker.id} blocked ahead` : null;
    if (r.track) {
      if (note && r.track.sub !== note) { if (r.track.waitArea == null) r.track.waitArea = r.track.sub; r.track.sub = note; }
      else if (!note && r.track.waitArea != null) { r.track.sub = r.track.waitArea; r.track.waitArea = null; }
    }
    yield;
  }
  if (r.track && r.track.waitArea) { r.track.sub = r.track.waitArea; r.track.waitArea = null; }
  r.track = null; r.follow = null; r.doorsOnPath = []; r.locksOnPath = []; r.merges = [];
  r.node = target;
  if (opt.face !== undefined) yield* turnTo(r, opt.face);
}

function* dwell(r, sec, title, sub, status = 'working') {
  r.status = status; r.v = 0;
  r.task = { title, sub, kind: 'work', progress: 0, etaSec: sec };
  yield* wait(r, sec, (t) => { r.task.progress = t / sec; r.task.etaSec = sec - t; });
}

function* deliver(r, sim, target, label) {
  const place = r.nav.places[target] || label;
  r.status = 'working';
  r.task = { title: `Delivering · ${place}`, sub: 'In progress', kind: 'work', progress: 0, etaSec: 0 };
  yield* goTo(r, sim, target, { track: r.task });
}

function lawnmower(zone, entry) {
  // generated for passes along X; a zone with axis 'z' is solved with X and Z swapped
  const flip = zone.axis === 'z';
  const [x0, z0, x1, z1] = flip ? [zone.r[1], zone.r[0], zone.r[3], zone.r[2]] : zone.r, w = zone.width, m = 0.52;
  const ent = flip ? [entry[1], entry[0]] : entry;
  const n = Math.max(1, Math.ceil((z1 - z0 - w) / (w * 0.86)) + 1), sp = n > 1 ? (z1 - z0 - w) / (n - 1) : 0;
  const zs = []; for (let i = 0; i < n; i++) zs.push(z0 + w / 2 + i * sp);
  const xa = x0 + m, xb = x1 - m;
  let east = Math.abs(ent[0] - xb) < Math.abs(ent[0] - xa);
  if (Math.abs(ent[1] - zs[zs.length - 1]) < Math.abs(ent[1] - zs[0])) zs.reverse();
  const pts = [];
  zs.forEach((z, i) => {
    const a = east ? xb : xa, b = east ? xa : xb;
    if (i === 0) pts.push([a, z]);
    pts.push([b, z]);
    if (i < zs.length - 1) {
      const zn = zs[i + 1], cz = (z + zn) / 2, rr = Math.abs(zn - z) / 2, dir = east ? -1 : 1, sgn = Math.sign(zn - z);
      for (let k = 1; k < 8; k++) { const t = (k / 8) * Math.PI; pts.push([b + dir * Math.sin(t) * rr * 1.25, cz - sgn * Math.cos(t) * rr]); }
      pts.push([b, zn]);
    }
    east = !east;
  });
  return flip ? pts.map(([a, b]) => [b, a]) : pts;
}
/**
 * Clean one zone with a lawnmower pattern, painting the coverage of its floor.
 * zone = an id from ZONES or a zone object (operator jobs). opts.keep: leave earlier traces on this
 * coverage channel (a second zone in the same round); opts.reserve: keep other robots out while sweeping.
 */
function* clean(r, sim, zone, entryNode, exitNodes, opts = {}) {
  const Z = typeof zone === 'string' ? ZONES[zone] : zone, ch = Z.channel, zid = Z.id || zone;
  const cov = sim.covs[Z.floor], fade = sim.fades[Z.floor];
  // a delivery already under way into this area goes first
  if (opts.gate && sim.claim[opts.gate] && sim.claim[opts.gate] !== r) {
    r.status = 'working';
    r.task = { title: `Waiting · ${Z.name}`, sub: 'Delivery in the west wing first', kind: 'work', progress: 0, etaSec: 0 };
    while (sim.claim[opts.gate] && sim.claim[opts.gate] !== r) yield;
  }
  sim.claim[zid] = r;                          // dispatcher sees the job before the zone is reserved
  r.status = 'working';
  r.task = { title: `Cleaning · ${Z.name}`, sub: opts.user ? 'New task · moving to start' : 'Moving to start', kind: 'work', progress: 0, etaSec: 0, user: !!opts.user };
  r.nextStop = Z.name;
  if (r.node !== entryNode) yield* goTo(r, sim, entryNode);
  if (cov.used[ch] && !opts.keep) {
    let t = 0;
    while (t < 1.4) { t += r.dt; fade[ch] = 1 - t / 1.4; yield; }
    cov.clear(ch); fade[ch] = 1;
  }
  const path = lawnmower(Z, [r.x, r.z]);
  // approach the first pass, then clean
  yield* drive(r, [path[0]], { look: 0.4 });
  sim.reserve[zid] = { zone: Z, robot: r };
  if (opts.reserve) sim.addReservation(r, Z);
  sim.event('zone', `${Z.name} reserved for cleaning`, (Z.r[0] + Z.r[2]) / 2, levelY(Z.floor) + 0.6, (Z.r[1] + Z.r[3]) / 2, r);
  r.task.sub = 'In progress';
  const vmax = r.vmax; r.vmax = r.cleanSpeed || vmax * 0.8;
  const off = r.T.clean ? r.T.clean.offset : 0;
  r.setPath([[r.x, r.z], ...path.slice(1)], 0.32);
  const total = r.follow.len;
  while (!r.followStep(r.dt)) {
    const hx = r.x + Math.cos(r.heading) * off, hz = r.z - Math.sin(r.heading) * off;
    cov.stamp(ch, hx, hz, Z.width / 2);
    r.task.progress = clamp(r.follow.s / total, 0, 1);
    r.task.etaSec = (total - r.follow.s) / r.vmax;
    yield;
  }
  r.follow = null; r.vmax = vmax; r.locksOnPath = []; r.merges = [];
  if (opts.reserve) sim.removeReservation(r);
  delete sim.reserve[zid]; sim.claim[zid] = null;
  r.task = { title: `Cleaning · ${Z.name}`, sub: 'Completed', kind: 'done', progress: 1, etaSec: 0 };
  sim.event('ok', `${r.id} · ${Z.name} cleaned`, r.x, r.y + r.h + 1.3, r.z, r, true);
  r.node = r.nav.nearest(r.x, r.z, exitNodes);
}

/** take a lift from the robot's floor to `to`, leaving it in front of the landing doors */
function* ride(r, sim, lift, to, title) {
  const from = r.floor, fn = floorName;
  if (from === to) return;
  r.status = 'working';
  r.task = { title: title || `Heading to Floor ${fn(to)}`, sub: `Via ${lift.name} · Floor ${fn(to)}`, kind: 'work', progress: 0, etaSec: 0 };
  yield* goTo(r, sim, lift.waitNode, { face: H_NORTH, track: r.task });
  r.status = 'waiting';
  r.task = { title: `Waiting for ${lift.name}`, sub: `Call sent · Floor ${fn(from)} → ${fn(to)}`, kind: 'lift' };
  sim.event('lift', `${lift.name} called · ${r.id}`, lift.x, levelY(from) + 3.2, lift.doorZ, r);
  lift.call(r, from);
  while (!lift.readyFor(r, from)) yield;
  r.status = 'lift';
  r.task = { title: `Boarding ${lift.name}`, sub: `Floor ${fn(from)} → ${fn(to)}`, kind: 'lift' };
  yield* drive(r, [[lift.x, lift.z]], { look: 0.35 });
  lift.board(r); r.lift = lift; r.signal = 'Weak';
  yield* turnTo(r, H_SOUTH);
  lift.send(r, to);
  r.task = { title: `Riding ${lift.name}`, sub: `Floor ${fn(from)} → ${fn(to)}`, kind: 'lift' };
  while (!lift.arrived(r, to)) yield;
  r.floor = to; r.y = levelY(to);
  sim.event('lift', `${r.id} · arrived Floor ${fn(to)}`, lift.x, r.y + 2.7, lift.doorZ, r);
  r.task = { title: `Arrived · Floor ${fn(to)}`, sub: 'Leaving lift', kind: 'lift' };
  r.exiting = true;
  yield* drive(r, [[lift.x, lift.doorZ + 0.73]], { look: 0.35 });
  lift.alight(r); r.lift = null; r.exiting = false; r.signal = 'Strong';
  r.y = levelY(to); r.node = lift.waitNode;
}

function* dockCharge(r, sim, until, place) {
  r.status = 'charging';
  sim.event('ok', `${r.id} · docked & charging`, r.x, r.y + r.h + 0.6, r.z, r, true);
  const rate = 1.35;
  while (r.battery < until) {
    r.battery = Math.min(100, r.battery + rate * r.dt);
    r.task = { title: 'Charging at dock', sub: `${Math.round(r.battery)}% charged · ${place}`, kind: 'charge', progress: r.battery / 100, etaSec: (until - r.battery) / rate };
    yield;
  }
  r.status = 'ready';
  r.task = { title: 'Ready for a new task', sub: `Docked · ${place}`, kind: 'ready', etaSec: 0 };
}

/** return to a dock node, face the dock and charge */
function* dockAt(r, sim, node, face, until, place) {
  r.status = 'working';
  r.task = { title: 'Returning to dock', sub: place, kind: 'work', progress: 0, etaSec: 0 };
  yield* goTo(r, sim, node, { face, track: r.task });
  yield* dockCharge(r, sim, until, place);
}

/** an obstacle blocks the route: wait for the operator ("Resolve issue") or for it to clear */
function* incident(r, sim, sec) {
  r.status = 'attention';
  const ob = sim.addObstacle(r.x + Math.cos(r.heading) * 1.12, r.z - Math.sin(r.heading) * 1.12, r.heading, r.floor);
  sim.event('warn', `${r.id} · route blocked`, r.x, r.y + r.h + 1.3, r.z, r, true);
  let t = 0;
  r.resolve = false;
  r.task = { title: 'Route blocked', sub: 'Obstacle detected ahead', kind: 'issue', paused: 0, resolvable: true };
  while (t < sec && !r.resolve) { t += r.dt; r.task.paused = t; yield; }
  const byOperator = r.resolve;
  r.resolve = false;
  sim.removeObstacle(ob);
  r.status = 'working';
  r.task = { title: byOperator ? 'Issue resolved' : 'Route clear', sub: 'Resuming route', kind: 'work', progress: 0, etaSec: 0 };
  sim.event('ok', byOperator ? `${r.id} · issue resolved, resuming` : `${r.id} · route clear, resuming`, r.x, r.y + r.h + 1.3, r.z, r, true);
  if (byOperator) yield* wait(r, 0.5);
}

/** an operator job: clean one room or corridor section, then go back to the robot's own schedule */
function* operatorClean(r, sim, area, zone) {
  sim.event('task', `${r.id} · new task: ${area.name}`, r.x, r.y + r.h + 1.3, r.z, r, true);
  r.userTask = area.id;
  yield* clean(r, sim, zone, area.entry, [area.entry], { user: true, reserve: true });
  r.userTask = null;
  yield* wait(r, 1.2);
  yield* r.def.program(r, sim);
}

/* ---------------------------------------------------------- robot roster */
// Vendor names are neutral placeholders. Replace with approved OEM names / models.
const ROSTER = [
  {
    id: 'R01', prio: 2, type: 'scrubber', model: 'Floor scrubber', vendor: 'Vendor A', code: 'CLN-014', battery: 78, vmax: 0.95, cleanSpeed: 0.78,
    channel: 0, cleanWidth: 0.78,
    start: { x: 10.88, z: 13.45, h: H_WEST, node: 'S_C' },
    *program(r, sim) {
      const lift = sim.lift.A;
      for (;;) {
        if (r.floor !== 1) yield* ride(r, sim, lift, 1, 'Returning to Floor 1');
        yield* clean(r, sim, 'southWest', 'S_102', ['S_W', 'S_101', 'S_WC', 'S_102'], { gate: 'westVisit' });
        yield* clean(r, sim, 'wing', 'W_A', ['W_A', 'W_F', 'W_C', 'W_Q', 'W_E'], { keep: true, gate: 'westVisit' });
        yield* wait(r, 1.5);
        yield* ride(r, sim, lift, 3, 'Next job · Floor 3');
        yield* clean(r, sim, 'wing3', 'W_A', ['W_A', 'W_F', 'W_C', 'W_Q', 'W_E']);
        yield* wait(r, 1.5);
      }
    },
  },
  {
    id: 'R02', prio: 5, type: 'tray', model: 'Delivery robot', vendor: 'Vendor B', code: 'DLV-006', battery: 71, vmax: 1.2,
    start: { x: 2.05, z: 10.4, h: H_WEST, node: 'CF_p' },
    *program(r, sim) {
      const drops = ['MT_i', 'WS_p', 'CR_i', 'OA_p', 'R3_i'];
      for (let k = 0, n = 0; ; k++) {
        if (k > 0) yield* goTo(r, sim, 'CF_p', { face: H_WEST });
        r.carry = false;
        yield* dwell(r, 3.2, 'Loading order', 'Café · pickup');
        r.carry = true;
        // the west wing is served only while the scrubber is not working there
        let drop = drops[n % drops.length];
        if (drop === 'CR_i' && (sim.claim.southWest || sim.claim.wing)) drop = drops[++n % drops.length];
        n++;
        if (drop === 'CR_i') sim.claim.westVisit = r;     // released once clear of the west area
        yield* deliver(r, sim, drop);
        yield* dwell(r, 2.6, `Delivered · ${r.nav.places[drop]}`, 'Waiting for pickup');
        r.carry = false;
        if (drop === 'CR_i') r.leavingWest = true;
      }
    },
  },
  {
    id: 'R03', prio: 6, type: 'tray', model: 'Delivery robot', vendor: 'Vendor B', code: 'DLV-011', battery: 64, vmax: 1.2,
    start: { x: 11.42, z: 10.2, h: H_WEST, node: 'R_P' },
    *program(r, sim) {
      const lift = sim.lift.B, dest = [[3, 'R2_i'], [2, 'R4_i']];
      for (let k = 0; ; k++) {
        if (r.floor !== 1) { r.carry = false; yield* ride(r, sim, lift, 1, 'Returning to reception'); }
        r.status = 'working';
        r.task = { title: 'Returning to reception', sub: 'In progress', kind: 'work', progress: 0, etaSec: 0 };
        yield* goTo(r, sim, 'R_P', { face: H_WEST, track: r.task });
        r.carry = false;
        yield* dwell(r, 3.5, 'Picking up parcel', 'Reception');
        r.carry = true;
        const [lv, node] = dest[k % dest.length], room = sim.navs[lv].places[node];
        yield* ride(r, sim, lift, lv, `Delivering · ${room}`);
        yield* deliver(r, sim, node);
        yield* dwell(r, 2.6, `Delivered · ${room}`, 'Hand-off');
        r.carry = false;
        yield* ride(r, sim, lift, 1, 'Returning to reception');
      }
    },
  },
  {
    id: 'R04', prio: 4, type: 'cart', model: 'Logistics cart', vendor: 'Vendor C', code: 'LOG-003', battery: 83, vmax: 1.0,
    start: { x: 2.3, z: 2.6, h: H_SOUTH, node: 'ST_p' },
    *program(r, sim) {
      for (let k = 0; ; k++) {
        if (r.node !== 'ST_p') { r.task = { title: 'Returning to storage', sub: 'In progress', kind: 'work', progress: 0, etaSec: 0 }; yield* goTo(r, sim, 'ST_p', { face: H_NORTH, track: r.task }); }
        r.carry = false;
        yield* dwell(r, 3.4, 'Loading supplies', 'Storage');
        r.carry = true;
        r.task = { title: 'Delivering · Room 1.04', sub: 'In progress', kind: 'work', progress: 0, etaSec: 0 };
        if (k % 2 === 0) {
          yield* goTo(r, sim, 'M_X', { track: r.task });
          yield* incident(r, sim, 14);
          r.task = { title: 'Delivering · Room 1.04', sub: 'Rerouted · in progress', kind: 'work', progress: 0, etaSec: 0 };
        }
        yield* goTo(r, sim, 'R4_i', { track: r.task });
        yield* dwell(r, 3, 'Delivered · Room 1.04', 'Unloading');
        r.carry = false;
        r.task = { title: 'Returning to storage', sub: 'In progress', kind: 'work', progress: 0, etaSec: 0 };
        yield* goTo(r, sim, 'ST_p', { face: H_NORTH, track: r.task });
      }
    },
  },
  {
    id: 'R05', prio: 1, type: 'compact', model: 'Compact cleaner', vendor: 'Vendor D', code: 'CLN-021', battery: 56, vmax: 0.85, cleanSpeed: 0.72,
    channel: 1, cleanWidth: 0.66,
    start: { x: 14.92, z: 8.75, h: H_EAST, node: 'L_C' },
    *program(r, sim) {
      for (;;) {
        yield* clean(r, sim, 'lobbyEast', 'L_C', ['L_C']);
        r.status = 'working';
        r.task = { title: 'Returning to dock', sub: 'Lobby dock', kind: 'work', progress: 0, etaSec: 0 };
        r.nextStop = 'Lobby dock';
        yield* drive(r, [[17.55, 10.45], [18.2, 10.45]], { look: 0.4 });
        yield* turnTo(r, H_EAST);
        yield* dockCharge(r, sim, 90, 'Lobby dock');
        yield* wait(r, 3);
        r.node = 'L_C';
      }
    },
  },
  {
    id: 'R06', prio: 3, type: 'tower', model: 'Service robot', vendor: 'Vendor E', code: 'SRV-002', battery: 62, vmax: 1.1,
    start: { x: 29.0, z: 1.35, h: H_NORTH, node: 'D2' },
    *program(r, sim) {
      const drops = ['OB_p', 'LG_p'];
      for (let k = 0; ; k++) {
        if (k > 0 || r.node !== 'D2') yield* dockAt(r, sim, 'D2', H_NORTH, 90, 'Robot hub');
        else yield* dockCharge(r, sim, 90, 'Robot hub');
        yield* wait(r, 3.5);
        r.carry = true;
        yield* deliver(r, sim, drops[k % 2]);
        yield* dwell(r, 2.8, `Delivered · ${r.nav.places[drops[k % 2]]}`, 'Hand-off');
        r.carry = false;
      }
    },
  },
  // ---- Floor 2 (offices)
  {
    id: 'R07', prio: 7, type: 'tray', model: 'Delivery robot', vendor: 'Vendor B', code: 'DLV-014', battery: 69, vmax: 1.15, floor: 2,
    start: { x: 2.05, z: 10.4, h: H_WEST, node: 'CF_p' },
    *program(r, sim) {
      const drops = ['MT_i', 'WS_p', 'R3_i', 'ST_p', 'LG_p', 'R2_i', 'CR_i'];
      for (let n = 0; ;) {
        r.status = 'working';
        r.task = { title: 'Returning to kitchen', sub: 'In progress', kind: 'work', progress: 0, etaSec: 0 };
        yield* goTo(r, sim, 'CF_p', { face: H_WEST, track: r.task });
        r.carry = false;
        yield* dwell(r, 3.0, 'Loading order', 'Kitchen · pickup');
        r.carry = true;
        let drop = drops[n++ % drops.length];
        if (drop === 'LG_p' && sim.claim.breakout2) drop = drops[n++ % drops.length];
        yield* deliver(r, sim, drop);
        yield* dwell(r, 2.6, `Delivered · ${r.nav.places[drop]}`, 'Waiting for pickup');
        r.carry = false;
      }
    },
  },
  {
    id: 'R08', prio: 3, type: 'compact', model: 'Compact cleaner', vendor: 'Vendor D', code: 'CLN-033', battery: 66, vmax: 0.85, cleanSpeed: 0.72, floor: 2,
    channel: 1, cleanWidth: 0.66,
    start: { x: 27.5, z: 1.35, h: H_NORTH, node: 'D1' },
    *program(r, sim) {
      for (;;) {
        yield* dockAt(r, sim, 'D1', H_NORTH, 88, 'Robot bay');
        yield* wait(r, 2.5);
        yield* clean(r, sim, 'breakout2', 'LG_p', ['LG_p']);
        yield* wait(r, 1);
      }
    },
  },
  // ---- Floor 3 (guest rooms)
  {
    id: 'R09', prio: 8, type: 'tower', model: 'Service robot', vendor: 'Vendor E', code: 'SRV-007', battery: 74, vmax: 1.05, floor: 3,
    start: { x: 23.4, z: 1.35, h: H_NORTH, node: 'HK_d' },
    *program(r, sim) {
      const drops = ['MT_i', 'HB_i', 'R4_i', 'ST_i', 'LG_p', 'OA_i', 'R3_i', 'R5_i', 'R6_i'];
      for (let k = 0; ; k++) {
        yield* dockAt(r, sim, 'HK_d', H_NORTH, 85, 'Housekeeping');
        yield* wait(r, 2);
        r.carry = true;
        const drop = drops[k % drops.length];
        yield* deliver(r, sim, drop);
        yield* dwell(r, 2.8, `Room service · ${r.nav.places[drop]}`, 'Hand-off');
        r.carry = false;
      }
    },
  },
  {
    id: 'R10', prio: 4, type: 'compact', model: 'Compact cleaner', vendor: 'Vendor D', code: 'CLN-040', battery: 81, vmax: 0.85, cleanSpeed: 0.72, floor: 3,
    channel: 1, cleanWidth: 0.66,
    start: { x: 19.85, z: 10.45, h: H_WEST, node: 'BF_d' },
    *program(r, sim) {
      for (;;) {
        yield* dockAt(r, sim, 'BF_d', H_WEST, 90, 'Breakfast room');
        yield* wait(r, 3);
        yield* clean(r, sim, 'bfast3', 'BF_d', ['BF_d', 'WS_p']);
      }
    },
  },
];

/* ======================================================= cleaning areas */

/** rooms (with a way in) and corridor sections an operator can send a cleaner to */
function buildAreas() {
  const out = {};
  for (const k of FLOORS) {
    const A = [];
    for (const rm of PLANS[k].rooms) if (rm.entry && !rm.corridor) A.push({ id: `${k}:${rm.id}`, floor: k, name: rm.name, r: rm.r, entry: rm.entry, kind: 'room' });
    for (const s of SECTIONS[k]) A.push({ id: `${k}:${s.id}`, floor: k, name: s.name, r: s.r, entry: null, kind: 'corridor' });
    out[k] = A;
  }
  return out;
}

/* ===================================================================== sim */

class Sim {
  constructor(world) {
    this.t = 0; this.acc = 0;
    this.world = world;
    this.navs = Object.fromEntries(FLOORS.map((k) => [k, new Nav(NAVS[k])]));
    this.nav = this.navs[1];
    this.doors = world.doors.map((d) => new Door(d, this));
    this.floorDoors = Object.fromEntries(FLOORS.map((k) => [k, this.doors.filter((d) => d.floor === k)]));
    this.lifts = world.lifts.map((l) => new Lift(l, this));
    this.lift = Object.fromEntries(this.lifts.map((l) => [l.id, l]));
    this.covs = Object.fromEntries(FLOORS.map((k) => [k, new Coverage(PLAN, 20)]));
    this.fades = Object.fromEntries(FLOORS.map((k) => [k, [1, 1, 1, 1]]));
    this.cov = this.covs[1]; this.fade = this.fades[1];        // floor 1 (older tools read these)
    this.reserve = {}; this.claim = {};
    this.floorLocks = Object.fromEntries(FLOORS.map((k) => [k, PLANS[k].locks.map((l) => ({ ...l, floor: k, owner: null }))]));
    this.locks = FLOORS.flatMap((k) => this.floorLocks[k]);
    this.areas = buildAreas(); this._grids = {}; this._zones = {};
    this.events = [];
    this.obstacles = []; this._obId = 0;
    this.deadlocks = 0;
    this.robots = ROSTER.map((d) => new Robot(d, this));
    this.clock0 = 9 * 3600 + 41 * 60;
  }
  /** `own` = news about the robot itself (shown above its tag, following it) */
  event(type, text, x, y, z, robot, own = false) {
    const e = { type, text, x, y, z, t: this.t, robot: robot ? robot.id : null, own: !!(robot && own), floor: robot ? robot.floor : 1 };
    this.events.push(e);
    if (robot) robot.lastEvent = e;
    if (this.events.length > 40) this.events.splice(0, this.events.length - 40);
  }
  /** all-or-nothing lock groups, closest robot first; robots inside (or committed) keep theirs */
  _arbitrateLocks() {
    const owner = new Map();
    const W = this.robots.map((r) => ({ r, w: r.computeLockWants() }));
    for (const L of this.locks) {
      if (L.fixed) { owner.set(L, L.fixed); continue; }               // a reserved area belongs to its cleaner
      const inside = W.filter((q) => q.w.held.includes(L)).map((q) => q.r);
      if (inside.length) owner.set(L, inside.includes(L.owner) ? L.owner : inside[0]);
    }
    // committed robots first, then the ones that have waited long (no starvation), then the closest
    const starve = (r) => (r.lockWaitT > 3 ? r.lockWaitT : 0);
    const cands = W.filter((q) => q.w.group.length).sort((a, b) => (b.w.commit ? 1 : 0) - (a.w.commit ? 1 : 0) || starve(b.r) - starve(a.r) || a.w.ahead - b.w.ahead);
    for (const q of this.robots) q.granted = false;
    const promised = new Set();   // locks kept free for a robot that has waited too long
    for (const { r, w } of cands) {
      const inPromised = [...promised].some((L) => owner.get(L) === r);   // already inside them: let it through
      const ok = w.group.every((L) => (!owner.has(L) || owner.get(L) === r) && (inPromised || !promised.has(L)));
      if (ok) { for (const L of w.group) owner.set(L, r); r.granted = true; }
      else if (starve(r)) for (const L of w.group) promised.add(L);
    }
    for (const L of this.locks) L.owner = owner.get(L) || null;
  }
  /* ---- reserved areas: other robots wait outside while a cleaner sweeps an operator job */
  addReservation(r, Z) {
    this.removeReservation(r);
    const lock = { id: `area:${Z.id}`, floor: Z.floor, rect: Z.box || Z.r, r: 0.35, fixed: r, owner: r };
    r.resv = { lock, rect: lock.rect };
    this.floorLocks[Z.floor].push(lock); this.locks.push(lock);
    this._refreshPaths(Z.floor);
  }
  removeReservation(r) {
    if (!r.resv) return;
    const L = r.resv.lock, fl = this.floorLocks[L.floor];
    fl.splice(fl.indexOf(L), 1); this.locks.splice(this.locks.indexOf(L), 1);
    r.resv = null;
    this._refreshPaths(L.floor);
  }
  _refreshPaths(floor) { for (const o of this.robots) if (o.floor === floor && o.follow) o._lockIntervals(); }
  addObstacle(x, z, rot, floor = 1) { const o = { id: ++this._obId, x, z, rot, floor, born: this.t, gone: null }; this.obstacles.push(o); return o; }
  removeObstacle(o) { o.gone = this.t; }

  /* ---- operator actions */
  /** a robot that waits for the operator to clear an incident */
  canResolve(r) { return r.status === 'attention' && r.task && r.task.resolvable; }
  resolveIssue(r) { if (!this.canResolve(r)) return false; r.resolve = true; return true; }
  /** cleaners on a floor can take a new job unless they are inside a lift */
  canClean(r) { return !!r.T.clean && !r.lift; }
  areaAt(floor, x, z) {
    for (const a of this.areas[floor] || []) if (x >= a.r[0] && x <= a.r[2] && z >= a.r[1] && z <= a.r[3]) return a;
    return null;
  }
  /** furniture-free rectangle of an area this robot can sweep (cached), or null */
  zoneFor(area, r) {
    const key = `${area.id}|${r.type}`;
    if (key in this._zones) return this._zones[key];
    let z = null;
    const pad = 0.3, R = [area.r[0] + pad, area.r[1] + pad, area.r[2] - pad, area.r[3] - pad];
    let ex, ez;
    if (area.entry) { const n = this.navs[area.floor].nodes[area.entry]; ex = n.x; ez = n.z; }
    else { ex = (R[0] + R[2]) / 2; ez = (R[1] + R[3]) / 2; }
    const minSide = r.wid + 0.16;
    const box = this._freeRect(area.floor, R, ex, ez, minSide);
    if (box) {
      const along = box[2] - box[0] >= box[3] - box[1] ? 'x' : 'z';
      // margins: the U-turns at the ends of a pass, and the body that is wider than the brush
      const sx = 0.42, sz = Math.max(0.1, (r.wid - (r.cleanWidth || 0.66)) / 2 + 0.05);
      const zr = along === 'x' ? [box[0] + sx, box[1] + sz, box[2] - sx, box[3] - sz] : [box[0] + sz, box[1] + sx, box[2] - sz, box[3] - sx];
      if (zr[2] - zr[0] > 0.6 && zr[3] - zr[1] > 0.5) {
        // operator jobs paint their own channel, so the robot's next round does not wipe the trail
        z = { id: `job:${area.id}`, floor: area.floor, name: area.name, r: zr, box, axis: along, width: r.cleanWidth || 0.66, channel: 2 };
      }
    }
    this._zones[key] = z;
    return z;
  }
  /** send a cleaner to an area: its current job is dropped, it cleans there, then resumes its schedule */
  assignClean(r, area) {
    if (!this.canClean(r) || r.floor !== area.floor) return false;
    const zone = this.zoneFor(area, r);
    if (!zone) return false;
    let entry = area.entry;
    if (!entry) {   // corridor section: start from the corridor node closest to the robot
      const nav = this.navs[area.floor], ids = Object.values(nav.nodes).filter((n) => n.lane && n.x >= area.r[0] && n.x <= area.r[2] && n.z >= area.r[1] && n.z <= area.r[3]).map((n) => n.id);
      entry = nav.nearest(r.x, r.z, ids.length ? ids : null);
    }
    this._abort(r);
    r.co = operatorClean(r, this, { ...area, entry }, zone);
    return true;
  }
  /** drop whatever the robot was doing (state it holds in the dispatcher included) */
  _abort(r) {
    this.removeReservation(r);
    for (const k of Object.keys(this.reserve)) if (this.reserve[k].robot === r) delete this.reserve[k];
    for (const k of Object.keys(this.claim)) if (this.claim[k] === r) this.claim[k] = null;
    if (this.fades[r.floor]) { if (r.channel != null) this.fades[r.floor][r.channel] = 1; this.fades[r.floor][2] = 1; }
    r.follow = null; r.track = null; r.doorsOnPath = []; r.locksOnPath = []; r.merges = [];
    r.vmax = r.def.vmax; r.v = 0; r.resolve = false; r.userTask = null; r.leavingWest = false;
    r.releaseLocks(); r.granted = false;
    // re-anchor on the graph: the closest node in the same room, else the closest one
    const nav = r.nav, here = roomRecordAt(r.x, r.z, r.floor);
    const same = Object.values(nav.nodes).filter((n) => roomRecordAt(n.x, n.z, r.floor) === here).map((n) => n.id);
    r.node = nav.nearest(r.x, r.z, same.length ? same : null);
  }
  /* ---- occupancy grid of a floor (walls + furniture), 10 cm cells */
  _grid(floor) {
    if (this._grids[floor]) return this._grids[floor];
    const res = 0.1, x0 = PLAN.x0, z0 = PLAN.z0, W = Math.ceil((PLAN.x1 - x0) / res), H = Math.ceil((PLAN.z1 - z0) / res);
    const g = new Uint8Array(W * H);
    const fill = (ax0, az0, ax1, az1, pad) => {
      const i0 = clamp(Math.floor((ax0 - pad - x0) / res), 0, W - 1), i1 = clamp(Math.ceil((ax1 + pad - x0) / res) - 1, 0, W - 1);
      const j0 = clamp(Math.floor((az0 - pad - z0) / res), 0, H - 1), j1 = clamp(Math.ceil((az1 + pad - z0) / res) - 1, 0, H - 1);
      for (let j = j0; j <= j1; j++) g.fill(1, j * W + i0, j * W + i1 + 1);
    };
    for (const w of PLANS[floor].walls) {
      const t = 0.1, cuts = (w.o || []).map(([c, ow]) => [c - ow / 2, c + ow / 2]).sort((p, q) => p[0] - q[0]);
      const seg = (a, b) => (w.axis === 'x' ? fill(a, w.at - t, b, w.at + t, 0.05) : fill(w.at - t, a, w.at + t, b, 0.05));
      let s = w.from;
      for (const [c0, c1] of cuts) { if (c0 - s > 0.02) seg(s, c0); s = c1; }
      if (w.to - s > 0.02) seg(s, w.to);
    }
    for (const [fx0, fz0, fx1, fz1] of this.world.floors[floor].foot) fill(fx0, fz0, fx1, fz1, 0.06);
    return (this._grids[floor] = { g, W, H, res, x0, z0 });
  }
  /** largest free axis-aligned rectangle inside R that contains the cell nearest to (ex, ez) */
  _freeRect(floor, R, ex, ez, minSide) {
    const { g, W, res, x0, z0 } = this._grid(floor);
    const i0 = Math.ceil((R[0] - x0) / res), i1 = Math.floor((R[2] - x0) / res) - 1;
    const j0 = Math.ceil((R[1] - z0) / res), j1 = Math.floor((R[3] - z0) / res) - 1;
    if (i1 <= i0 || j1 <= j0) return null;
    const blocked = (i, j) => g[j * W + i] === 1;
    let ci = clamp(Math.round((ex - x0) / res), i0, i1), cj = clamp(Math.round((ez - z0) / res), j0, j1);
    if (blocked(ci, cj)) {   // the nearest free cell inside the area
      let best = null, bd = Infinity;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!blocked(i, j)) { const d = (i - ci) ** 2 + (j - cj) ** 2; if (d < bd) { bd = d; best = [i, j]; } }
      if (!best) return null;
      [ci, cj] = best;
    }
    const runL = [], runR = [];
    for (let j = j0; j <= j1; j++) {
      if (blocked(ci, j)) { runL[j] = null; continue; }
      let l = ci, r = ci;
      while (l - 1 >= i0 && !blocked(l - 1, j)) l--;
      while (r + 1 <= i1 && !blocked(r + 1, j)) r++;
      runL[j] = l; runR[j] = r;
    }
    const tops = [], bots = [];
    for (let t = cj, L = -Infinity, Rr = Infinity; t >= j0 && runL[t] != null; t--) { L = Math.max(L, runL[t]); Rr = Math.min(Rr, runR[t]); tops.push([t, L, Rr]); }
    for (let b = cj, L = -Infinity, Rr = Infinity; b <= j1 && runL[b] != null; b++) { L = Math.max(L, runL[b]); Rr = Math.min(Rr, runR[b]); bots.push([b, L, Rr]); }
    let best = null, bs = 0;
    for (const [t, Lt, Rt] of tops) for (const [b, Lb, Rb] of bots) {
      const l = Math.max(Lt, Lb), r = Math.min(Rt, Rb), w = (r - l + 1) * res, h = (b - t + 1) * res;
      if (Math.min(w, h) < minSide) continue;
      const s = w * h * Math.min(1, Math.min(w, h) / 1.6);      // prefer areas a robot can actually turn in
      if (s > bs) { bs = s; best = [x0 + l * res, z0 + t * res, x0 + (r + 1) * res, z0 + (b + 1) * res]; }
    }
    return best;
  }

  step(dt) {
    this.t += dt;
    for (const d of this.doors) d.update(dt);
    for (const l of this.lifts) l.update(dt);
    this._arbitrateLocks();
    for (const r of this.robots) r.update(dt);
    this.obstacles = this.obstacles.filter((o) => o.gone == null || this.t - o.gone < 0.5);
    // the west-wing visit ends once the visitor is clear of the west area
    const v = this.claim.westVisit;
    if (v && v.leavingWest && this.floorLocks[1].every((L) => L.grp !== 'west' || lockDist(L, v.x, v.z) > L.r + 0.6)) { this.claim.westVisit = null; v.leavingWest = false; }
  }
  /** advance by real seconds × speed, in fixed steps (max 10 per call) */
  advance(sec) {
    this.acc = Math.min(this.acc + sec, STEP * 10);
    let n = 0;
    while (this.acc >= STEP && n < 10) { this.step(STEP); this.acc -= STEP; n++; }
    return n;
  }
  get clock() {
    const s = Math.floor(this.clock0 + this.t * TIME_SCALE) % 86400;
    return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
  }
}

/* ===== mapdata.js ===== */
/*
 * Olivaw Building — mapdata.js (generated by tools/mapdata.mjs — do not edit)
 * Europe from Natural Earth (public domain · naturalearthdata.com), projected to Lambert azimuthal
 * equal-area at 10°E 52°N in km (y up), clipped, simplified and packed as varint deltas (unit 0.25 km).
 */
const MAP_DATA = {
  unit: 0.25, window: {"x0":-3400,"x1":3900,"y0":-2700,"y1":3000}, centre: [10, 52],
  land0: "O|sHm}QzBlEnHZl@eCfKyCeImG_FrDwGE[ytDegE_DM}DfBtA\\rCtEbDf@z@lFbAj@u@sE|CeA[sBhAwAwDi@OcAi@e`AmaVoA@mB~GyBk@gBdA\\pC_ClAcBi@yCzAzBrB`@tDnC`EpASEsEbIlCZyAu@w@a@qGhC_BpCeHdAg@Q}uJumQ_AhBhA_@UrG~BrEzCb@nGaIO_GyAkAMerLe{SgCfChDhDxBaAfC~AnJ}DUeEi@uyHtjLyE}A]l@x@n@mBBuApA}FiBoPEoDiAmAxD_GgC}AmBJtFr@`@h]pGvAyBzD[`S^t@mFkAB[cC[eaH`oI_BpBsLbAeD`JeFh@LdCtFmA|CwErGBd@{A|GkD`Dc@`Bf@gFmEa@ecPdmJ~GvJ@rAuCtCnF|ArCzFdFlCLdBpMq@pCkFeAFyCiD}Cm@BaEwMqBiN_L{A}@YaeCuiDjB`CMdEaAbArDfFl@jDvAz@q@uChB}CL{F_DgG}BQa@mAg@eg@}hBFrBnB~@n@lBgBzC~CzAHjI~Ah@rBmJxDKbDiMkD]iAiDiAMe@hE_AXu@qDb@_AiDiCuDh@OcIkcByA~FLdDlDlAfFeB~@wHuEuAmBl@U~qCbkIiDXg@hAjDdGzB~@tDyAv@qCnCj@nA{AgKeGkE[g@}kI_mVzAbA_E~Ca@xAj@vD{C~CzBX{CnAoA|Gv@bClJ|BhAtD`JgEq@gGzC}K}AkDrDAp@aJjDZv@qBoAqnIobUuGmB{DvHr@|AeAfE_FfEaCdFoV|IeN^LvD~Fl@Lb@kCXFj@zBGp@zAdA_@|BdCdCVYp@bKrA[eAvAaCsAmBbHSlBcC|EbDdAxB`Es@~EuHQiB{Ai@^sElCmGrAVv@w@C_CsAsAtDcDsD_KeB_t@_mVaD?^hAcErDxG~CfAhGUjE~A|@UtLdA\\vApKUrI`AjAvOoOxAgFeAaAaAh@_@oCmKaC`@sApOxC|AyEm@s@iA~@Lw@aG{CGuAyEy@Yk@nANz@mAk@oCdC`D|AX\\aGv@~B~@iA\\fEi@~@vAbCnDd@xI}QgDXhAiCMcChA?h@hBh@iByW?{BjDl@kDi@vFpsHsBrInBjEk@|EfBnV|IcA`ApF|E\\zCyFFsFkByH|AgAq@iIxDaI[gF}A|@kC?iDuAuGkGaGtEh@jAc@rIh~Fi@tQvFpSxFwDu@aBnBw@QoCnAEw@qChAy@Ls@iAy@fAaAgDyEsEkBsBPa@mGaA`@o@qyBrxJvEpKlAdH_DxIrBdECdCxLeAhBsCdDiBfDJxOuHzJwAvCaEiAoE_CwByB~BoDqC{ACgJhDuNuAaEuBgFAcGmC_BLItyN_mVG`AjBxBrCXlJuEqIj|DqeEnA`DdLtFf@xAkAj@jDxDkJo@kRtBeB~EnO|UzJlBsEFcBxATt@rJfCbEaBiAtAeGjBgF[iErC_ElIwAzWaGzE{F~JjAjAsB`KxDkCjEQyDv@{FbJW~CbEhEqBdBeDwBeGh@kHzEQ~FtBjHlBbBdBFIpBr@^|BSvBv@kAj@PfBjGz@sF~BaH^Z|CpE~Az@dBfBSvGfBrGgAhICjIiDc@jAnBn@~G[WzAj@N|Ea@fH}ClF^vEzH~@CbEyDxH\\dGlDbD}ApBVBkAaE}@mHeEuEoDcAiDcCQuAaCaQ|AqMqKhO~ElCo@tC}DzDO{A_AnCgBtBStD~@xBaCVcCu@s@}PsDkDmEf@cAg@oGbI`@uG{FiG{AmED}CdBL{By@Sw@xByAHnAq@r@{CkBsDn@m@WsBiAc@u@sCBe@~CLrCoIgBaGwBaB{BQ`Gk@fFhBhCwArCr@dCkBjA|Bl@kAZqEy@H{GwKdAaEk@uCk@s@kBVhB{Bi@yAbG`Ee@{C{AcBbEjC^fE|CvH~A\\oAuFyBiCv@Uu@oEsIwPhGrC`EkE}EsAr@w@gDqCe@mBlAwCMmAuBk@p@{BiBiDmEl@nA}DcAkC{CJLqBcAuC_BL]~@oB]Ot@mPM{A\\_ErmGotBmAC_AmAyK`A{BhKrBdCyCLWxCPp@hAqBVrCm@Rj@nAtBFdChCzAw@OdAdBBUzJdAbQnDvHfDlCs@dBzHDRwAd@bA`HGjAlAfGvAjDgB@hCxGbAtP{@sE{BlISsI}CvGN~B}@@aAqHsCtFqAa@y@gC]sDnA`@wCqDqAuMDxA_BzBlA`EeAjEReHwCu@u@Vu@wBiBuEi@`HmB`@aB|Bk@u@_@pCy@UyBuEHrAiAUy@uDUQ_AjDa@sA}Dh@DEeB`AHOq@}@g@_F`@wBh@_AbByAo@wEdBLeBgFuAmAgBdDMfCeBmFaCmBoEiG^w@s@W`CpAvBgBk@YsDsBOK{@mCvC|B|@}EtwGc~LmJCbGnCgBlC`C`E{Cb@F~AxAdA_COsChDtBpB_@vA`At@m@nAh@dAfBBrCvDvBo@pBdEzErAtJGnKjC|Ms@nBzBnBi@Jp@rDMlNsJr@{CkAqAlBNxA{FjCPjLyD}AqEWhBcCPsH{CqAHbFo@uAc@a@iBiD[tEM`@mBeAaAj@{AtGoD`EQJeCeNhAiHtC_ByAnBDzBgCcIwAzGyGlKc@`CaEqB[yA~B_@cFkB|CgC@tB_BHiAmBZNuCc@a@iAtAL}AmA]oAhC^xAeCXv@bCiACcA_C~AcEiDb@^yAdCgA}Ai@aDrAsCbNz@Zc@xAtAnBbB_@a@bD`AfAk@hA\\jCcGsFs@?c@jB{EaJkA]cBvJ}CgFwEEy@pMoBmJyBbAq@bE{EiCiAhBoCIgAsEyBWsAh@ScxDqmE\\p@f@_@pAbCtAkClDi@qD{@aAqBeC~@eA~BMqpKjmK|ACd@yDkBuDmEaC`@tIpAb@W}~IfxHmDvElAEu@|@p@\\dGg@{A}BtBtBjDy@]uA}CoBwBc@MrcS|}OrBhDvEx@hB{IsGh@wEeAuCd@OrrQltP~B|@nBkA}Ea@wGiJuBFHhCrC`GKhoRrkPfBrGjBThBeAXkEcCeBQfyCoxFm@rBq@O~D|Mm@oFnCkCeCW|@yCkBwA]diFsjE|AhCzBx@_A^Rj@xHlD^aA}BeAhA{Ak@_@N}Bi@_@yB`AAeB}GuBS~mFesD`@dDkEfBjDtCFoCfC_@\\yBbBw@ToAiFuCKscByzBj@l@R{@NcFeFiUm@NQ_{@wbACxAtBk@x@rA|AcANaEmAiCiDpBb@tAMwTqoAcEdAOpB|Cn@xE{BIuCeBKiA~pY_mV?vTuBnC}AeEoCPLv@uB{ACpE_AuEqB{AuBAUrCyAsBaIu@iBr@vAvD|DcA{BfD~FbD_B^hE`GlCQCnAx@`@uAbAxApBdCg@lAwBgChHdD~@s@vAdCdDbGeBe@xAb@ZeDlDxCt@SmhAgjNeD|@QlGrCPlBlDzAi@k@_AJcEoB]r@oAUowAcyNqBXx@vDzA`Al@fDhEh@k@}DaBYH}A}AoC@uDc@az@glMmC{GgAr@[pC|CzEhDzAx@q@hEhDzBNBy@cBeCcDo@{A_DHyJ}CqF]hApAnD}@zFQos@gvMiAdCj@vClGUe@kCqAPMmBw@LF}AQh`EgnTx@jD{@lAVbBzG}ANkAmB}DiAc@M`AsStkD_mVC|DfByCz@Az@Jf@vCiBpGiDh@rErJlH}G~AOrExAt@gCtBZ@zAiAlA`AjG}B`@oBjCrA|KxF~L`AGN}Cv@_@lJfBhAgCe@nDcEInA`FtBzA[`@qFyE}@K[v@b@tK~BdE~D{AZ~@xBDpB_@tBaEsCaD?sAtAbCpBZnBtDIlAcIrHxDdGdGeA|F\\hCmEXeK~Dx@v@eHJzIrKZdDgH{@jFnA^dEyAIpAcAYwAbAuJ~@eCm@oEjBqFvRdLfQpFeOcCaNbR]e@dAqMf@tBdGxEbABl@sCEkGjT`@|BwAhArFtBl@|Al@nBoB}BuBOg@p@hJbWpCFjBiAeD{H`GbH|CcBhAsF{BgOtCcMjFoEhAz@qG|ExBlF`J\\~JaHm@fCvBbCxJXqC|@yAjCyJjDh@vAlJP`Az@i@bAeEcBqFdBuELyJtLgJlEh@fAbGAr@nAtFkA`@dCtCqAdAnBbI?RvArDPtB|A|H`@l\\cE~CyBtDBjAuBj@tB~B[nAcC~@iK~@zChACdAdErM~@bYtMjA]hDzA`GFt@y@N_FrBbG`Kl@aA{CfDtBlAw@S{AtBAhBbAbCe@ZiA_GaEmIgBpD_G[nD`IvC`@aDZzDhAvAhDk@zLgIQ~GzEj@lCQvDsFtBtDmBn@vCvKdDLbAo@zAp@bDcGa@bGuBdBnF|GvD`AvA{@hDnCtE|@xBaC?uDd@pAa@|EbFlAdAMbFiGwB`IzH~E`C|F`Fm@s@`Bn@b@nS~L|Fz@hFkHkBrG\\rBdDzDpCX|BeGRhExC}BkAk@lBsAu@_BmF_BxGj@`BgJsBiBgDdAgE_AbIu@fA}HqAcCuJ}DvB^vF_BpDAtByAr@yCdAy@r@pAnAwA@{Bk@QuEt@|CkEuByB~@uEmCyDLsB{AYaBsDoG|@n@oB`CKfAgBsDyAH}JyDiC_J[lHy@iLsZuDmCsLnGt@_AwAk@nKsEk@mBmJu@sAtB{@s@{@\\iA|A~AjFaDsDQ}Av@w@aFsJhHpHtDaAeC}@l@S`OtBe@cCuPsNiAoDyMx@yCtBfDwC`Ig@f@{@w@aCrAaCuHoDY{BcQjCyLZ|YmCpCmCcEkC{E}@oELaDvC`D{HCcBoAcCiFyBkNjDoDvRQmF{BGfEmD\\mElDaCxEWjAiAcRsD}ChNsGk@s@eAhDKjCwB`@gEpBwCmHeAuC|@m@pAFdGgCxAkEQtBuAaIeDkDjDOcBzBqBeKmDsDd@oAmB}ADzFyJoK?kApACqAcdBcpB_qE}FwAa@v@vAj@d@dDhPrM|In@mGReAjAvB~@iA|DHhGv@`BgAnG~@vEg@jD|DbWjA|AfBm@~LlAYvA`BE|ChEoAhGlAxBxDQpFrA|Eo@_@kHlGwMcDNlAyCcBMEsCjFwF~DyMj@Rl@_FbA_@TaFfAWp@gBJcEtAWx@ePUoAwAH|FcBxAuDVkIHzClA|@OrEpBnFxCl@`CiCk@|B~CbBg@l@b@r@bPjOlIdBvEKv@sBfAfA~@]g@qC~BInHsFjAyD_@yE[_@wEhC_CkBzBb@vAeCe@qD_FoEnKlE`BfBvAAy@aJoB}BcCv@mE_ChECM{AqGwJmAk@Uh@\\vD_BgF}BkAxJ~BhClF~IfJw@iKwEQlDsAp@yEmFgEtD|Ar@}@RgJ}Vo@iBlDE{BuF_BtAMReAk@sBzBfFzEm@TiAbBdC|Bc@rGf@lCuAZ{EqCc@~CsEKsCaF?aFlBoHw@zF@dJ_B`AuA[sBwALsAgC_DsAeA|@oEg@o@s@fFh@cBmDsO~@j@aBeFm@Pa@xOV{AuDeGkCuELmE|EtDyGq@mBqCm@hBmCwAwAiBe@sBn@EvBcAaBuCo@_CnE_CeAgDDNoC}FcDnAqAaBoBhC`@|@z@s@`Ah@bAzIdFr@G|@}CbAPGeBqJgPkJeHKaA`Bx@cAcEwFyDy@nAkAMoCyEtDnCjBoAi@aGmCkH{Bs@`B{B_IuAyBmBdIjAOiJiCoCuBEpB}AsCcE_MgBj@k@hHF_DuG_DjAiAhBS{C|Cy@EqCnCdB\\_CeBwCeDHnBaByE_DcCfHGyDrA_Eu@eA}DJ}DqAn@m@pGh@Zw@aGeGcAqGwB_AMwGmEnB`BmCkBmAg@iDoCgAe@lIi@iJ}AyBs@zG^xFyA_EqADxAiCDcEgDEIgBs@QaE|BxA}DbDyBuFmBe@^wAqBqGhHp@_E}EiNdAaBkAmDoE~Aa@eAkBZpAzIa@pIsAeCaDmSc@a@i@bA}@bK}AsB@sEyAmAzBaBaAsC{Fd@U`CrA|CmBSuAfJSyPmASmF~BmAkAuAxBsBQaCfAi@fBvCzDtLlBSh@iG\\{AzD{BKCgC_BbBDaAcAUqGBc@yB}@On@uBqJxAKjBnFNJh@cCbB{Dw@YtAwBcBWhIcAqAOoDcLgA_AmAcEB_VlDqIrDcC]aIdBoAYh@eAmHjDaFFoFfI{AJmBfIzBhQvJpK`GvAlJOpO|AjHyAzA|Aj@oAjNCzCqBE_AfJt@uF~@MlAaEtBuBC{@vBmDT|@`C}GE}GxCyAlC@bJsG~G_ChDe@lDaBjAsB^aEq@}H`EeMCiC_ERaCzBiDfB]dEfA~HeEbBmCeAkA`@eDqAu@}K`CqCi@{Nr@_Ac@WkE_CcA~LcJzAiEgBiE_@aFwD{F}@mLcDLgEcBkEx@WvBsAaAoCx@hBmDpAuK~FiH~Ec@rEcS|BcEvL{DcGMqGyDoGy@wMzF}@zA|GhGPpJmH|@kFfD_Fe@{FuIrFoNyEuFdCoC{Bu@oDcRwEqKwB@SnAcAWI}CfDMmCiPkDaCvB`EmAHeAzD_DhB~ArDUdAkEoBwAsC}BZYi@tAcCEiFgBuD}H}Cc@{Lq@VXmAgBoEqFjBSfCiBrBmEmA^wB~CqCwBoCfAeGpP}EGwIyQkKgGaBeHi@o@t@Kk@wNcCgDaBqK^mGm@`B_G~EaHl@lBlAXrGo@fEoBhI`BeAvB|Ag@hFgFH{BbMoJ`BW~@hBvCiDp@`@~AmDj@wLedA?wOnJsMo@oA`@{CpGqHhFu@|EmH|NQtAjAfAsFdBd@xH`Cn@j@aDd@nCdETxBxDJlA}DdAwKsD_EeHaE_BM_DxCuCnAcRpGeHzCqJtFqChImAbEmD_lL??hnb@`CyD|EiAZyBdDJtBqExNsEfDyDzGpIpMk@F{@_CwAd@g@`Dx@k@^t@zC{AzCZdB|E|EvF`@`BrAeGhHdCZ|ApGoF{A{E~FeX`Ss@nCaKPVbAyFtBeB[aEtAgFCkDbAfBj@yBbC?laF|zE?tCmGzBw@m@QxC_B~KgMvOmF~HPrKuIa@mCfDsF~FgFrCq@dCyEdCK~HuItb@i\\nJ`@z@nAS}KzAg\\nBjHWxb@pA`GzKaCrN_IlDaIdLqJrE}Ix@|@XrGsFpE{ApGcHlHwR~K_AtF}H~GeEjL_TrSmV`ZcHbE_HdBzDnAg@|Fjoh@?sEuEAk@rD~AeB{Bk]}MeFeP{MmRoVkEqNmTaFgDmWb@oJ{@wLsFgOoDsGsEyOeOiA_HtBsGsDqQyC{EwHcGcDmKsScMqg@wIqOcRsMiXmKo@qAf@bA~Bi@|BuF|IkC|AoEnA{MQmE`BkC?_EuBy@bG{ShCaMkDqI}EuJwBmG|@cH}FgUgFc]\\{GgCiKX_EiA{Tr@sJrFqP_DuHsD}@jAwFrA_Fa@RmBaD`@qI|DoSoBeFiDgK}BiBZDxCa@gBcFh@BvCgBrC\\hAuAj@qBcCwImDu@lDfFrIbEtC`@bCsAzFoHzEwAxItHpNnMzKJfC_E~GoBx@aEWIvCaCQk@qA_Bt@s@hDqAr@h@r@oM~BeJdEgJd@mKsB{SrCwG~C{NhAwC~DaCpLmDzDiItB}N@{XlDaHdBgRhJsG]{EiCcHyJoA_GpFkRmBqJuImJuHwEmG{@mCoC}Ko@gUtCo@vFuClAgKSmGrAuPsA{B`AgEpGyBEoJkDiTIuJ?wFzA{Ec@wBz@cLy@gMtAyFuC_IcJsEsAyAmEqJgEjFhE{H_C_@iCaJ^{FsC_FtBnEcAr@zD_EH}AxAoBcCbAaAkIjBoJkEaAv@qIqCmIkG}C}HgAqHYwa@yB_\\\\_EyCmIbD}HnBsKdC_BUwKrDcFaDcKj@{BrBw@dGdKzAr@nOm@|EpG|CtIvCxChQ~H`Ie@bIcFvQwAbLlAJfP|CFxIfFdJ{@|FcH`Bz@|J[fBnD|@XWoBnJrC|@i@gJcD_CqE|SnE@gC{CeAVgAhFiAvCoE_BsAf@{E~FK~C}Az@x@|EaAgAaBdAyEg@WoBr@cBpDUoAaBRsDqBfDJhCoDkC_ErCa@@kCpC_CcB_G`OzDXuAPyJqAq@wEeK_JcCwCvAcDm@eAaA~AcAwAq@oA@EjBkT}DWe@dEq@{AoBiPiGbIh@|DcAz@o@WiE_OiAiGsBcIJyGeBqA{EyLcO_RmMgZkFaCqCeBAOzByCbB{DTkEuCyACwCzDwDjAoEaDeFrA_[eBmQcLcNm@_NiOqCaFiAcLp@_CpM}OhE@zFuBvF\\fMwBl\\kK`JPvG{CnEtA|FeDdKUmC{DxCScAmAwFr@yEyDlAuCm@wL_@y@iAnAG}CoDcAjI_D~AZzC_DwB]wBaCcD]rAoBaKaKrBiD~Ad@RdBdCvA`ARoAkC~Az@hD~E~IrC~@pDvC`BzA~DrCH|BrCvF|BbHxQoAcEhA}Bl@tDdBjB}@jDoDnEkJjFaEwCqBMcAgB{Fe@F|H`HbDjCg@vBl@lClI|EhAxBxB|@bEtDjEdDJxC}@CmItAwCvBk@zB`@dEoApDjAnAm@{OmTpAqBtA`AbDy@nKvEjLs@f@[qBgAD{@fHYiNkAyA_DtBrAfEIpCoG`DeDaDxEm@rFhEn@HeBv@zCnIhDLlGdD`L~H|EKlBcChEGjM`H|CPcE`B`@GlJo@SxAvGoB|Tb@nBpEl@tAtE{@~JhErHeDbAiFzEg@dDcEbFkRhCRpEjBx@~KFnCtBrGpAfB|G|GlFnHbMFwEmH}IbMpBvA{BrBk@fO[vD`D|Ee@bFtFvEPuBrGsFb@sBjC~HaCvBn@_E|CGdC`F_EdDEY`CwDjB~DDvA{DnHoBj@iAa@_BtDtBc@tKiRzSjBrAPgChDMp@p@k@fAiAnBcAQ`DvCzCv@qNbBaBfBoCFaBfBmE^cC`KK~At@f@vJ}FlH`EwAz@y@pCoCJuAlBvEdCxBoBtD}@\\j@gInPMxDmBzCfCo@~EgEhAXh@nHn@Q`A_ExF{FpAn@LbFdGiG_@uG~L_K_DgHqDGaBwCgXdE^mA{Cm@C}A~EMxHaCz@rAzFIhIdCtBcCDdBbCJrB_FrDkDoAeAyCNHuBdFt@jJiFbBuDpC}BhCyGhGqB`C_D}AIjBwEw@wF~@oLs@iIpGmB|EqFvD}ACy@rAPdNoGjOmCqBSuIxB~PiLrIgBdGh@b@uBbOeLl@gA}E[jIoGz@wAl@iIhEsDtC[`EhMbA@zCgFtAgI_DiCdByBbBx@`Dm@fBxBfIfDf@Ca@eAbC|AXtDaEjFpAxCbA[N`BiBvLcEbE_Q~IgI|VqJvJmLtFuSOAzBtCdC@~Aal@tR{JxI[bBfAbG~DqAlD_H`IS~CaCdDv@vCjHhA~I{@zA_Dd@uEzCeAlIl@hAfBG|EnCVzIjDzCjCzGhFTz@oAH{BuByBm@cDXqBy@{AyCu@@_DlAcAlA}GhG_PtGs@rFcCLkEdCgDzGlAkAuBhBeArDJ`FkJhI_@fBj@xH{DpPmOrBsDbFsBdB^OaCpH_J|BYAqE`CqGvA_K|PkIjI_BhC~@dJvKbNpChJnGdBtCjH`BdEa@~FaCp@iB|C]BeAdFn@rHuBfBkBzOtHfDjHM|EuBvG|ARPpAo@dExXvNpUvBjFxDkBdBpEfAbVnZa@zKwFnHbP`IfG`Mo@bCnLApFvBtK`Nx@PnDiBzF~@za@kEvFlCjJ@rD~Ev@WX~@xBNjGiE|AeKhAs@DsAgDaChCj@vGgK]eAzAt@lJy@hGtAxNeFdHDkEwHgA_GLsE_BsD@qFkCv@fAgBdHIQ{DkDe@iBiEqBk@xBXnDjE|C?fAo@I{@sD_M_EiCaIyLCaCiHuRIcN{@oBfAoAkBeC~@UYiC_DqBjA]oA_Bf@_Ac@sCtCBkB_DzCkEmAaD_FwA}Bn@sESiASWyBaKkAeJtGiW|A}WrJwQRkI`EyBs@}KzDwJk@mB}AuGuYyBaBd@gAdAjAsEiViCzCo@hGmA|A|AqLxE}F@q@iBh@A_OfJoFzB}Gw@cExA_CuBqA_DnAzBiBxHu@cAcCbEiAEcBjBBbBeB|KoEpFa@j@kCdC{AaFiAzBcCcEXjAiA|Da@]yCi[aB{BbAmC|F}CiAsEf@a@|@iA{Ae@`AeGTvAwCk@}IzAqGAoDsIx@]jGaP`D}IwA|CkAw@eD_V}FyBcCi@oL{BaDeKiAyPmFyLj@zIwAbAsAeDc@oEnCiAGhCyBaBEpB{DeIaLcEeP}@`@_Bg@kGaG_HiBqKKkAhBwBj@hAuA{AsF_F]gEJ}AfFiAwCqApA?jBiAiLsHReEdFgBf@tFoGnD}@^iHfC_@C{A}Cy@C_AhCcFp@oHq@SVgFnFgDg@}ZwFfBmBsEwAq@}@pA]qGbA]x@VnB~FtCr@~AqAqDyHiKq@_GgJsHkClAzCg@xGjBxEDnIeBvAoDAYnCdClCzBk@zAvIjCR{@fAxElFg@hEnBhEuBb@]hDmCvBApApA~AmCMc@fAkA[aEjBqCy@?nDdB~Aw@dA{Fh@kEwDcDWgFqGkFf@cFdFoCQeCpHuI|BVcDlI]~@yEmHbDo[gKkD{FwRiHqFm@mFjBYj@bEkAwCdG{Aj@cHs@iEyFUeGqEw@yByC}BaHScEBnFfDdJ{Ch@uCm@p@mMhCmH`CoUDgDiB_EEsGyAoFkJgEqIjHoB~D}DdA_Cy@iD}FfCiM@eOzAEnAvBnDq@hDmFu@}BnAJv@kBRsFuFgCZcA}BuBiMmCEkByNg@oDr@yKeAg@kCv@cEmCl@g@{C}Da@k@iD_MK?kA|FsCrGpA`FkBfB{BaAXNiBhAg@hKhH|Bg@~FtD^yDd@~D|D?}@hBfBzAv@o@zK`Hp@~AdLrBbDxDi@cEzCkCj@pCxBn@B}HnIu@b@iAfAdAvAk@vA_I\\iOe@i@lEcIEsEhByCx@{GwAuGeAObAiCiC[uCuB^gDoKoPwE}U}BeBcCGf@iAg@}@dAiBd@gHxGoBt@_D~@tAhGH`ExBvC{A|@nAz@q@FnF~@A_@n@nA^C~AnB`@e@|BpAe@{A|CpBlHeEtGrCxGr@|GfHpGv@jCzA[GhA|@e@`BbFvAGUj@`Bb@~AnDkACBrAhBjBtBiAUfE}@l@nCtCdBg@Hh@_C|DdAnIw@zCrBWLdCgC~VyCn@g@lAyB}@mBtC}DrBAxAuBp@wBpE?~@",
  land1: "aM~pY_mV?rSO?NhBWiASPEW_@^V`BMCSw@ULU`BOsB`@AJWy@cAe@AQg@a@MCXn@bAu@a@DNUDCV[s@y@Yl@xBw@iA_@GGRI}@MDSu@e@`Dl@xAKZGs@e@cABoB{CoCm@LQU@V[?DXWQWLV~BIj@W_Ci@YBl@WKGe@QVUGL^_@g@IXo@u@SZWAMYSReAMUX_@w@}@Re@YM^Dr@MQC\\j@lC@yB~@Wq@f@GXHp@bAMKVq@LVFL\\~@UPXf@{@pAk@RDcBz@[r@_A?f@T?KL@R\\V@Xw@@z@`@Xp@]k@n@cAEM^@c@e@]?bA`@`@d@g@RAI\\LZl@IKTc@@AJtB^@_@TFl@rAg@bAZHCTZe@tBRo@Ly@OM~@XDVQv@JgAJPpAzAPd@oAb@Ka@jBUNRBIT`BRVKa@\\aBOCx@PLv@Rp@MQ^oAPBRf@Ij@Nc@RLRjA@VYd@In@w@PeB|@?q@PIT\\Dn@h@{@YUPJf@_@TSr@i@NAPc@CGLC\\PFSbA^B\\gA?x@`ACw@\\LNZOBb@nAe@Ut@W@j@\\cAEO\\FNZOFbAv@d@v@_@c@`A`@^hAAx@g@z@Kh@mAGi@b@@Up@TP?VW@_@t@HXl@Hm@@F^m@HWl@YA\\Te@?e@~@PRbAInA|@LEsoQj}S~aTqAyAkAk@aAeAYiBZh@rALhAxAl@RHKkDyCuAe@aCOsDwBmCaAcBmAiD]Ug@eBs@{AcD_@mBSmCo@{Au@wAiBaByAqCsBgBe@y@SeBa@k@aAm@uACuBiAkBNkBQqGuAy@e@_BuBqBoEkBcB?SkAuAaBiDqBa@yAqBmBQoCPmBb@sCCyEXc@QcMy@_D_Cs@QaE_CcLeBoB}@aCsB}@SaDsCk@eA{E}CqDwEqAcF\\y@JmAxB_CI_@oAiB]cGgAuDR{@{CaDe@sAuGeEo@qAq@o@a@oBNUq@oAFgAUc@_C_AgBmAoBo@{EiDMe@sAaAw@PoCmAqH]SOcCS]Sk@L{@GiB{@g@HeBk@{C_@sDkB}F}GiGgJeL_VaBV}@W_AViBy@g@HGM_Ab@UEx@z@?tBYREzA{@hAk@~As@d@m@hAwArAoGbCyIe@EHPFO\\qARkA{@eA~@{Bt@cAF}AO_Ag@[JaB}B?fBYbALhA]h@kAZhAgBBYgAfB_Ah@iBXoA_@eCjAo@CiAb@cAHuCYg@]w@KgBiAmBCkAu@qAyC[?}AkAsAYWJcAi@}@b@KTo@Bg@c@g@Ci@{Ak@Js@M_@^Ej@aBl@k@@{Ao@uA{CgAo@mA[Sg@oAEsCiAoA?sAW_A{@iASaDG{@QiAT_FCwCNuGg@_An@mBDqCgAkB{Ay@@uAdAs@GMo@oAb@cBH{B]eAu@_BOs@XoBPqBOg@LwAEkA\\iD@sDhBi@HLv@eB~@o@HsBK_Ac@a@u@gBm@_BLmFy@k@c@I_Au@i@w@Qa@?w@`@e@lA}CVa@TEVo@JgBYm@H}@o@Ke@p@{@mBNa@KMZ}@?cA|@}@@YTi@ESSRzA_Bd@eBUeCcAe@Z}BXcDy@oAAgAi@aBoBwAc@c@c@}A?w@c@WFeAc@[Di@YcAKqANAp@`Ap@_@v@m@?WWG]hAMk@_@eANw@OKPq@DyAr@h@PVQb@PCL{@JCZBK^\\Ej@wB~Bb@r@^U\\LN\\i@HQYa@x@{@RqAYo@kBiBQmBaBIe@}Aa@SRHd@}@pClAz@zChHrD`Ah@hBJ~B_@tBo@p@]dAwA~@y@KMLJZK\\qCr@ITXH@h@Q^a@HVh@DlBk@x@k@X?Nb@J`@l@`@t@Ar@hAbA?hAj@d@K\\j@XdAzAbAZRlAxBj@d@~@bAF\\b@xAh@xAfCq@dEcA~A}BrBwBp@iDu@O\\?z@n@r@o@x@aCw@O]Rc@y@Wy@Zc@r@Gr@R^IlAUE]`@{Ad@vBSFZk@z@q@EaCZEUv@k@cAl@yA^y@p@wBTnAm@wBj@qEfCkC~@cIZgAEyD}@cAk@eAGgAHiDpAcEA{Bb@sCR_F|C{BLiA`@kCAoE\\qA|@cAxBGtDsB~FmBjCoBvA_FpAuFT{GSgDRkDh@_DJqAh@mH~@aAt@_Fr@aBvAiErBgA|@_G`BsEUiA]kEeC_ByA_EgH_AoENuCh@kAdAcAbAeCn@kD?mDmAkEiDcFcDyCeDaBqDkCqDY{A_@aCmCmA]y@TcA@aDk@c@[q@l@cBImCx@mMx@MPNd@Op@e@ZDhA\\]AxA{ATgB`BPs@o@Ac@NgE[cCF_CXPXaBd@wIs@wAu@o@IaETo@b@GdAwBbCObA[f@cDEmHaDiBWwHRmHYyANiA[gATgCDiA[eA~Am@PmB@OKi@HeCsAu@bBYFkDc@g@JwAKkAg@m@PkGRWb@_Db@mCm@_E{CeD_EEYi@O[g@PAGQQDeBqCCXWH{@AN`@ULY[ML[o@SPC]JC`@RGMv@NuAwAMcAPaAq@b@VINe@oARy@OkHcE`FhEp@VDZO?aAWKYq@Nc@}@kABYi@c@FQoAgABEKNCMGPOhAQ`@FsAk@_BAsGl@eCiAqAgAu@AsAtAuCr@hDi@\\]SEhAy@T?Xd@MCWv@`@UFTWGAPS?b@PMFDXWDl@FIh@N\\g@E{@^I[B^GHQKERc@q@SJSIKv@HVUSUXLV]GUTOO\\Oe@?FIYc@i@D]e@TWSEXoAr@BHKaBGMTe@BqBjAmAPqBs@iBcBt@~@tBpAc@KDNo@UoAiAUHMOR?EKc@J?Re@CEOLGa@WB]Nb@x@JUGUw@q@o@M@PJy@h@XRWP?\\{@_@TEk@e@c@FCU\\BmA]HMSIBOiA@oBYkG{DiB{BcA{B}@wCs@}D]uDMuHn@sNu@IQk@`@mEm@cCXi@Qc@@gCi@aAQuG\\oAeA_@GqAQKTa@BcA`@_A@gBKSODKiA_@a@GURS_Ac@g@eAPgA~CaF@{A^eA[}At@aA^mBzAu@^NB_@n@U]g@Rk@[sAv@mAq@Q_@wCh@cAvC_CN]sBuFoA{ACs@v@sBvAy@x@EhBrDlAd@b@t@HOBt@S_@KFA_@OJ[On@t@?^i@gAThBf@Zr@EBNg@?|@Ht@dAbHcAt@R?SnB_@r@RpAdAnCxEf@vBt@fAUfAn@f@DtAJBX_An@GZt@IBH\\r@~@@h@h@e@n@jAN@EO|@F`DpAh@@`@|@hBLlA|A~AJnFo@dAi@Na@hAi@zA{A~@a@xCBbA[nGc@FUZE|Gd@nBd@dASl@|@Hv@s@xEXh@LrAWh@S@f@rBNVVw@nBAp@V?f@LMF^l@CHDOBf@d@p@Jt@j@Xp@JBESf@DXj@j@e@IKf@JYStCHJ]b@h@bBy@`AEDWb@ASWLc@TKOUPq@dATMOPSGa@KDUa@?NOIRWlB[NQl@xAUXAe@MFJr@ZHHMMSh@?FU\\Kt@PNQNRRYHgADRf@OLJGT^CGO`@ALo@l@d@e@LJf@|@ICPXDSc@j@CF^Qd@g@^h@JCPl@`@TbA`@NJ\\f@HR[s@M_@k@JINTCYTQ@Pn@Co@g@s@KZQM]QNXg@`@l@JGhAn@DId@Td@Iz@PP^A|@tAEp@j@r@AHMTBHUi@GOk@oBc@Aa@MGc@Jo@GU[cAU_BBO[d@GIKNM_@S^[YSNGqAMGNJ[U@Ey@YD@Qs@g@RGxBj@DTxA@dCv@@L`AD^\\p@C?T`AC\\WZFB^H]^RBr@^@h@mAe@u@^Co@KD]STWYEPe@ASXaAo@EKLH\\q@i@ODRSWRWKi@j@JPj@J_@ZREeANIJb@d@EFe@Y[XMr@p@INv@Xh@IOm@N}@ZNJcAOSD]rC[ASiAQu@c@S_@@u@Xo@K}@`@m@bAPt@QLUz@Ct@THRj@kA`@]JFRi@pA\\J|AV_@BTZQFYPFx@[APTQD_@R`@zAYk@q@Ne@IFEQAb@s@DDUY?a@a@Xo@[JK[v@W`@VE]^e@\\sA?Uc@YcAHkB`BQh@d@LMBD`@YDs@lAMU\\m@Mk@OEg@t@S?sAc@w@k@s@Ck@q@bBFt@d@CKf@a@`A]y@Rj@[?k@d@FCK`@@?S\\EUQ`@i@}@k@}@BMc@`@a@YQSPFa@_@_@OFM[LAEYNOb@ZNOXDb@^l@UF_ALBm@o@@Wl@k@`A[Vu@jADOi@@PYFBSoAgBN[a@KC]g@WHkA^Ab@^RG`F~Av@p@r@BTXxAX\\GDQI_BUq@Bq@Zg@?_ALG@yBMc@e@Bc@]Ym@@a@OGDmAy@]yBgEiB[aA@y@gAoAMk@[c@f@RJwBn@cACc@[eBIaAqA|@Hf@q@p@Wi@m@QN}BSo@LdAtAGTW?iBs@wCm@}ASNTw@WaAFoAw@uBDgAUMy@e@O^UbABVVjCSE]aBgBeEkA_Au@SLm@s@m@TwB}@oBWEQHQ`B`@nAIvCn@\\Xt@o@d@TU_@ZSnDy@Te@Yq@C{@NEo@uAg@QwLa@eDg@m@a@_@u@_AL_I@}FsAqAqBBsAPG?Sg@SK[{AeAmBcC_DsCe@qBu@WK]MFoB{Bi@IqCyAwEcEgSuCwAw@u@BsAW}@c@k@y@KyAo@Ku@h@a@GQY_@Fv@b@EfAc@d@cAb@Wd@y@VeAAaAR}@GmEoD?tAKqAs@RAMsA`Ae@rB}A~@cAFQZg@Lg@@c@c@Ys@EaAwAYaDFk@^Up@eADgB_@kD^o@_@W_BWNg@WQr@{Af@UUuDSe@Wo@J_C{@m@aA_@JWMYw@aA}@oAg@cA}@iAAkA}Ak@EoBh@{@a@yBHu@q@gATc@KqAoAiAoBy@QcAsAm@uB{@S{@cA]_Ae@[e@iAw@q@q@oGYi@C}ChAsCxA_Ah@mAnAaBd@UtBaEp@o@x@OlBBh@XjC_Cp@\\hAm@nBRp@\\v@OrABVDDZ~@m@F[v@k@bE?bAy@nBU^_@r@GzFiCdDu@vBeArA?rAs@pBGnFj@bCoANYh@Jl@UBYt@_@bAKk@h@@`@d@LfACXVp@FbBe@pAsADe@xAi@pFSlA`@h@Et@c@CQaAWcAu@w@eAR[rAx@b@k@EM_@d@Iw@j@An@jAA}@y@gAqET?z@RPMNuAo@CWg@I`@Gz@PNQmBk@YH{@uAA`@QSe@?ILRRQBKo@OLq@M^SMaAPT\\u@YCj@ONcAv@O_@RHPW`@GpAVCx@kDGa@AVi@L?QM?`@]aAkBRyFk@u@_@MXh@WIA|@YBFpBYBFgFNs@u@e@cCl@_AYFq@RQpD[`@g@lC{@|@TCN[@XNrB_ArBkCqAJkAW{BcDi@d@}AIcAg@\\c@`AEf@Z?TRc@I]Hm@We@o@E}B_BQw@e@Uo@eB[DQSiAQJaAe@m@d@BLl@HCv@iChBR\\j@d@POz@`E~BOLJDl@GSqAmBgAMc@FGD\\tBlAd@lBfB`Ad@~ABm@f@GRX`BRjAx@lALb@bAb@`DHHV_@j@?dDdEKNHhCPCO?DkAlAWtCnBb@jAAn@JKFNFSf@O~ChAx@dAr@tB~@fAf@xAn@dFtA`BJGYo@FImAcAe@}CDUJX\\ALkAn@G\\c@DRs@hA\\fB^v@t@`@VEVvAgB~DwA`BsArA{F`EaCVgBoA]gCMCMn@{ANSM]_ByAs@QXSUo@@k@Ua@PWYw@r@XXr@FGn@V\\SlBk@d@@V|Ax@Lf@rBBNt@rAb@x@g@v@OhABn@Vj@~@G^YH`@RIl@b@K`@VHl@^VLhBZDZW`@B\\`@nAX`CtB^jAN~Bb@JDd@^V\\hAtAfAx@?~@X`AEx@o@b@PlBk@_@e@kAg@b@?A}@h@cAI}@U]Fs@`BmCfBc@fAv@hC_A|Bc@fBXZn@|AJb@u@Kq@u@kAa@SWe@i@KH[Oe@wC{CNa@k@PSIeB_C]@i@s@o@BLm@m@]~@E`@RG]`@gAEUn@m@Zf@WX\\NOXv@Jr@]b@RCc@x@TLuANfAXX`AIGb@`A`@rADhCbBxC?Vc@G]\\Rr@@|@a@NJzA]Gb@z@DPQMY_Be@k@u@FId@[x@JhBIZ\\Ih@V_@vBgAu@VcBg@eAJqCg@cCBk@YE}@e@{@a@UUo@rBnBh@R|@Wn@z@Zc@z@AnA_BLa@KoBJSd@?Iu@dABA}@f@YTk@p@KRa@Ab@s@HWx@g@L?nAaAILv@UJSSEfA^z@g@p@QlAh@d@xAAh@TBXr@DH]c@wCHGb@tAt@a@Ub@c@R\\|Ad@d@lBFzAr@|@z@j@NJd@i@r@Bn@Tr@b@L[`@x@zEvBpF^h@T{@@fAdAIHHCz@Ra@DNY~@b@[l@d@GZm@Ph@XCPZXPk@^QJiAh@]WbBNTUrBe@@[a@d@bB[XA_@k@VAe@KFK\\LNe@jACjAPXh@He@d@SAJj@[nFV`@lF~AjAjBXk@cAm@Q_@F]^WKZXLNYJeA]]d@Sn@Br@`AG~@_A`@LNWd@pA~@E~@q@YSc@LOm@BQPTj@Me@PQELV@dA|AC_@RJY\\\\XCLEMSDB|@KNCg@aAeBVfBz@vB@^P@H`@Gj@k@lATPy@`CLvDa@hDa@t@Bt@l@vAAZx@[n@AbBj@^n@R|B`Aj@a@TJ`C]hAe@hEdBT@b@OF~@l@[x@fAHNND`APDQj@?_@]POY_AKK^WOSFJN]n@c@G?hAyB`B}@Z_@p@g@`Bh@LGv@gBjBOh@aAn@yC|@wJdAoA@[Q]HDf@V^YVDz@Xf@ER\\DfA|@b@E|A`@RC@[RG?UZWN?_@b@Bj@nA[vDFxA|@`@fArBG~Cx@Xp@HdB`AbCz@nApAb@Zr@p@VdCrB`@jB~A|Bn@d@[b@hAzAn@\\FMo@_Dn@q@D]}@k@iCwCcAY_@w@c@ESi@b@k@rBl@z@p@j@GZPjEj@`@i@f@qBNC[]ZHHIARx@S|Fd@hDe@PXz@A`@KQa@TG`APVd@AVz@^p@dAXE`@Rb@QPTv@iAh@?fAb@j@z@ORLLWDfCtBrAJdBYpAv@Cx@g@Na@l@g@P[GSPv@f@Gf@c@b@cAPYKPs@MC}@~@aA?SZSCcCzBx@^lBoBhBI~@e@fC\\Pn@Wl@o@d@sAJgA`@DXUPFVOCITPZIJPFOHn@F?QND?Mj@WHLb@k@?Y~A}AfDWl@VJ^Y`AY?oAlA{BZWb@c@BZRbDUhATIg@`AoAA_AXo@`Eo@p@g@r@BB[v@aAmA[Uc@z@gAd@JCf@RVd@HFn@h@CFp@h@BSt@i@^l@|D[~AW\\oAb@Y~@uAz@aBtDuBr@mCdCeAtBX\\x@ZMFNNx@Vj@?Mm@SM@n@k@a@CUMBG[hA{AnACR_@j@BMp@`AV@z@Yr@K]QDSl@]?]f@Lv@eAc@n@pAt@f@d@?@ZZTf@HJKPLr@Y|@d@CV_@KJNUJIM@LgA]}@p@a@G]T]W{AHy@vAq@WGKRGKGuALYf@Zn@MMw@RZ`@aCKKUm@XNTqAfA[Jq@M{BVaB`A?z@PG\\Vm@|A@jA[JTNi@PBd@]ZJn@Md@Td@z@KJi@LFTs@HHv@g@VZjAkBl@LEQ`AMYi@NSvAd@^b@WBJF~BTrAdAv@AFf@OZgAMs@ZC\\`@PBPi@JI|A_Cn@MMBWf@_@y@[I`@Nf@e@RNLaB^APr@^|B`@RXe@N~@RQ^VDREKM`AOFg@QDGa@UHJ_@|@@BWVZVg@l@Sj@\\~@}@^^k@nCq@f@qAvBG~@c@GCVSFL@_@f@Od@NBUd@iA~ADXYBJj@ZGJTCZSAHf@g@v@y@VH^w@b@@ThA@h@}@t@Hh@{@h@WCUd@ULNb@gBhAAfAb@Ed@^t@SBCTXGKl@FHFQJPc@tBBdAVs@n@WPHTWQk@Dg@L@?{ARDxByC^HZQ@{AjAAdAp@?rBI`@a@Rt@dAr@aAf@Pj@MT}@Im@PQLFGMJLrA_CDaAeAyBVcAjBcCpBaAj@EP^HmAXq@vB[Na@K}@WH[QiAmAFKRTk@eBDwA[XHW{A\\eA?o@u@a@uAs@o@kAGm@LY\\m@Ag@j@i@LoAC}@XeAC{Bb@sCxAu@OO_@dAe@TBKOi@e@{ADcA][Y`@_@]Q`A?KMTOb@ZV@MGTQr@@PPa@Fh@DNg@z@V\\MQa@jAQLe@\\SHPMDV@LXMZVLpAeBr@SI^RVQJD\\nBBRb@j@e@|BMp@d@b@Kf@bAb@SnAPp@v@`ASm@JDi@L@AMb@LFYZ?R{@ZS[r@F`@h@^H\\h@@GLLRZYf@?Ie@EFOWh@M?OOHGMHFBk@RAKGD_@h@VNsAd@s@n@Ef@yARARb@XD`@g@Gk@c@Md@]Cm@c@ZYe@GZYCGYkAHC\\k@VEk@w@V`@u@Gs@x@o@@VZNOHhAKNQGM^ATXOJ\\BGSHOLFFe@ZXIb@NXHEcAp@l@EPXn@eB~CqBBq@lBCl@cAXGPa@c@Ih@e@[ACMzAGEc@QG?i@dAa@bACAw@NEGaBhAYS_@~@uAd@AVQ@J^e@vDcAfA_A^aAh@c@OQUB}@pA_@SF}Aj@[Zi@c@ZIk@\\UND?V`AqA_@w@BqAWQJSKWX_@c@g@GbAq@q@XeARfAE_AXSJkBMGSsBRWl@GXmAWFCc@]YKk@v@w@y@?WKG_@SJJ]\\MKYLgAQIHc@lB]h@Rf@_@`B[Xe@Bq@h@]@YXWVBfAaAVs@b@HHIVRjA}Ad@R`@QPWIO}A\\PmAP\\bBFWl@LAX]dDuAPs@~AQXi@FHvAk@NMESx@MNNf@UUl@NW`Ek@?WPGhCs@xBERg@o@PkBGeB\\q@j@_A@}Bt@ZWAOPF|BeARa@QQj@NOMPADYJL~@}@dDqAPa@vBeBfDWdAq@rAFq@[XGhEf@e@Xd@LbBMMe@PFTQKGPCBo@]Mf@C_@CNMKSJJ|A}@v@CP[j@Ug@@tCuAtE}EAc@ZWQOYXQUNIM?DM_Af@H]KKZ[kBp@aAIr@G|Au@xCuCn@[vAaCF{BSuAr@uB~BsApAaBMLLJrAk@x@?Tn@P|BLTPEIXTNA\\FCO`@Fd@^BPVEa@\\k@E^SNVVFp@\\@M\\Hb@QJn@@TQIt@Dc@fAq@UBMQ^CGSVi@`B{AGQPSgAQnA?FcBJKOQPQSMj@UGQd@sBEKq@PAYPQqBQZa@KQo@Cj@[IEJ_@z@{@|@WL\\SR|Ax@NEa@Uf@_@fAEVSf@XRQC^XHBXm@Gd@x@tALbBfAxElBAi@KKMHDO_@FCUc@_@XNT_@d@f@EN\\EBQFLYTl@CXL`@n@Eb@XfAd@BQn@Ie@KDIlAUDY]OpBLWDb@[DWb@JLGJIYJUmAjAIMSPr@fCL]Gi@RHHZODJNQJBLXJl@k@VNHdB[~AAdBiAfFgEfEyCz@wErDqChAYQcAz@_DxJuA|G}AjDeBlBqBnAwBxBeBf@YlAwAh@qALc@`@qA\\{DD}J}@mALYTKbBpD`DAbAo@`AcKxCs@`@_IpAyCjAqCtB}Dt@eAh@kAJATc@G[f@?f@oChAwCvC_AjBC\\z@tB?nCZRn@Yn@?dBu@x@cAOMDU`@OYe@`A_ALcAd@WlFFnAOlCaA[UJ[m@AOWf@JJKb@TXWfA?vAhAlAfCZzAjAlB?j@Yx@v@lAZbB]j@D\\UTy@ZkB@o@n@uBn@y@r@q@HRlBY|@DjB[h@a@DTVCf@j@x@FQp@P\\Y^@jC`AzAnAZvAg@tCAvAf@t@dC|AvA|B\\xC\\d@j@Nh@I|BPv@Ud@m@M]Zi@Mm@LcAwBoAu@}CCcA|@_AC]kBaAgBK]k@GeAFw@j@[x@eBp@kF`@oAvA{Ax@{B^kDpB{C|@BnAnAl@ETWb@DKOJWbBmAt@B^a@~@WIqAg@W?a@pAwClAoAfBVt@b@f@M|Az@Do@yAcAB]t@YfA_An@HJZpAWAj@VCVsBf@_A`@Wp@iBzAwArA@RLGXRBpDgA~@P~@p@\\?n@yAz@y@`BQ~@c@JP`C_DpAcAz@Sp@}BdBaBbAe@z@DrBwEnA{@jBo@lBIPn@p@ULWGUi@@Oc@RiARD`@aAn@]He@^[jCu@UY@iArAc@|@HEJRFJKLk@Y]QmBJwAz@}BlA{Ab@wGt@aCx@}@`A]NLjAy@NLQPHZ~AsAd@KvAsA\\@j@o@tAu@Lj@f@UZg@vEw@|DlBf@`B`Bv@ZfAh@t@IV`Ar@tEpAvC?pBxAl@Eb@f@`@IPh@En@^O`@Zd@Ix@dBRIHT`AERx@Z@t@t@IPs@EN\\E`@n@THM`@BVXbA@VVEV|@[v@DZ^O^z@A]M@O`AIDQr@OCQf@Hk@d@p@DJTn@a@UWhAe@J]XGNTt@q@rBIQm@Ny@ZUd@TbCMNi@OW_BIc@k@?Ut@JRi@n@YNb@_@z@HR`@Hj@Yf@LJPG^U?\\RJc@n@g@ByAXs@Qn@A|Aq@r@BPP?~BUNKKq@h@YrEW\\UAk@t@U|@HpCbBlAZjAjArAI~Ap@zAzA|@jCTvI{@f@MrCsA^h@dAz@Ub@^BdAw@dAN\\U|@`@~@^b@n@JHV~AbA|@Hl@f@lI|B|BbCjAXfI`@|En@`@b@p@Ov@H`FvDNVc@TKMaAx@Lb@r@NpAjAh@BJYm@Js@m@xADZPlDxFlBvAr@jAlAv@|DfFNj@|AvBDjDk@bCRHCp@c@dBiArB{B~@QXHDc@ZAVpBx@BXvAD\\z@fA@nBb@r@h@Ph@dALHrB|@DXRf@tCp@`@d@`AFx@NYVj@`@RWfAc@Za@@P^nCT^UnAOXNGXxAw@NNj@InBt@Xl@`Cd@tBvBzAtD@h@bAXhAbBx@\\f@Kn@iAr@_@r@H`@Qv@@r@fA`@Vj@BZCf@c@TFt@u@f@DfDm@fACbA^j@GVYVB^a@~A?dAe@xAD`A_@zBHzBa@TFrAbBl@AX`@`@Ln@BzBe@fA\\nCL~@xA\\Hj@fAP`AHo@d@WZbBbCVl@_AfA_@dAgBrAU^yAb@[D}@|@aDa@XKf@i@[^CCy@Zg@hAe@FgBcAYSkA[Mw@NWUlBBLfA\\@t@sClFoFHm@{@{@`Ah@TEMx@lBgARBYLfDa@h@HRO?Vv@WbGdBrBi@CX^u@xAcAnAIl@]t@?xA{@j@Cd@TjCCt@T^SuAqB?Ya@UQc@B_@cAoAc@aBF}@c@oA_@?GSf@Cc@yCDWj@a@iAqAs@cBSwCd@}Ad@e@[@{@dA{Ah@c@ApAq@Bc@QYNk@`@XOXHPfAm@b@A`@^h@D~BKg@g@SaAVoBkADSX?Sk@?yAs@AcANCB{@aAkAsAIs@]v@TdAAvCvC^bBvBQ\\Pp@k@j@IJGOyAc@Ye@aAKuA{AaCUgBX{@c@NgA[YP?_@wB_B_@sA_F{IMIg@ZL[p@]?a@i@w@sCiHAR[WKFAWUHQQF]aAK`AG@a@_@[@SbBtCaCwGUyBOMVKNuAY}JaBUzA@Vk@YaBwAs@O]d@\\z@L]wDMQe@DD]a@WgC}@I_@PAVZlANt@ISg@MJGg@e@F}AaAfALv@KPs@^Sm@MILJH[LY{Ac@Um@aAj@^Xk@^r@HO`@LEJ`@Db@`@Bk@RUo@yAeBs@M_@HId@^z@ORZTCHu@YKR[Oq@\\e@DRTM\\^H_@m@iAHe@s@g@OLy@S|@MBOe@UaANk@_@o@NMEd@k@gBYqA~@eAIQLyBc@Md@Ym@c@ZUfAOcAYOt@WRYsA?IMjBGSi@QED_@s@BkBm@QNDa@OWq@Bu@]QDIp@JGHZVD]H?Y]DISeAQUWGRVb@c@MCz@u@YcBdAWnAYTLNmC`@LdAi@{@c@?uCh@e@KqAn@_@?@Q]RaAF_AKWVcAR_@IgANIi@[@IQ[P_A~AqDh@Rf@i@Sa@FeAx@yBt@WGyBhAmCh@MRa@I]TOKkBNwBQQN_@]iACa@Tr@TQR[QON@_@OHAKcBQi@j@m@R@PXKTNUTKMmBh@oAx@[Cm@p@Ds@}@Y@KsB?]^Gr@Yc@kBv@aAz@q@Ry@?i@\\qB_@WV@SoAa@SRkAGm@_@_BkB]kAwD{Oo@}Ey@yAs@Pe@GFk@x@_An@x@XbAwDkV_@s@[KCx@eAz@kAzBGlD_@rAi@n@AtAM_A\\o@}@`@J]p@]Zk@FkF^mBxC{D|@u@^CSgAi@EaB~AhA}AFu@s@YBi@MIPs@ULQYPQJaAp@q@Ym@m@SCe@HSXEXH@ZNGPa@r@g@p@BH}@rAa@@SfAm@Je@F^ByAf@}AXOj@uAb@_@C_AeBoBNu@tBaAo@MQyAyAKw@VIJLB}@r@m@N~A{Ax@_@rAGtAl@p@k@n@Fp@e@c@NYKRg@NT@g@TSs@SSR_@S^KGIZQ?]oA?vAa@~@@a@]d@DILZKLVvAMd@w@YCERSBGQe@Re@g@Bc@Fb@f@k@rAZTaAC|AXc@FL@YDT`@AXWJdAOf@ZEKiBZi@Oc@m@KAYLBCW^?M`@\\FELTRR[t@Uk@Lh@Yw@{@`A`@GPp@Bb@kAx@Ir@g@`@Jh@OJq@d@o@LERh@JEQGTFb@]Fi@Ar@XDNS@\\O@VTlBOWm@^mBp@w@XLLSdA[U[wFLCiAf@g@x@St@n@S_Aj@UCQ]BYo@Dd@MJsCVN@IFq@GjA[e@]lBBi@g@cAY~Db@r@UHPd@KGqAYYJSKW_@e@o@Ac@RJa@k@HL[{ADFOs@GUPFPaADHK[U}@PIWq@G@bAg@IHHYb@Eq@GNYs@yBbAIk@_@?Tq@m@e@}@j@iBg@IPNr@u@s@_@AAd@f@v@m@q@_@FXX{@\\JZy@lA@t@s@h@NTYZG[a@Bc@c@{@UKMNG{@Hm@c@OZ`@\\IHg@SK~@O[E^KYSDFYw@AUx@?bA[MNs@MNb@cAw@g@}@ARz@a@ZaCC_CRPW\\?r@sAAcAN[m@eAFSS_AU@VIRRDMAaA[a@J?@aAc@Cb@OFNH_ARYEe@HL^a@EIXEG{@XkA[_@Ii@Je@f@UKg@s@NIVqBv@w@A_Aa@qAXI`An@^DRw@fCJr@k@LA[UKiAN_Ab@iFr@eBdAoBSyBcAsCMs@]zARvBi@V]iAsCi@[{EuAqIq@gCuAwAsBqA\\LSMC~@{@K}@MUUDZa@YoBSILe@AcBa@kADgAi@Mo@k@mCg@wGYcKaEcFw@cDnAeASQa@gAr@m@Ks@`BMSTMTcBdADpAq@`@h@h@FdA}@l@Bf@Oh@qAaAc@aDAYf@RNmAVk@lAaBDIQLc@~A]r@u@m@OiAXFYf@UA[c@Iv@a@L{@ZY|@L@Ww@W_AFTc@@}AeAIuAyAgC{D{@sCy@}Fs@sCe@@D`@_@VoBc@eCiBc@Ii@kBqAcAsEoA{C@QLcB]{BMs@HSNMhA}@j@c@ABd@{@Ta@aAy@P^[jCSByAU_A]DMQZk@kAcAi@OqAEUNmF]i@JI~@y@jAFVr@RI\\KR[AYb@]A]u@Jq@^BWmA]C]d@uA^`@p@EpB@gBe@_Af@gCq@kCi@]kBv@eC[sA@wCjFcAd@gAJbC{@NSHcAp@a@TiAfAq@tBSVFb@c@h@wA]Iw@NK{@`@m@n@RVo@McAk@OUe@j@VCKjAF^Tf@g@G_@i@GVQFJGe@{BGaAw@?S~@uA^@OQV}@z@k@T_BQ{AJ_BScAz@KBh@\\ZRa@OsAu@NRZcAFVwFRYjAO~@wAKM`@CLROXLJc@V@Pz@s@h@MFSo@qCReF]dB@t@mAo@Wc@`@cAB{@\\a@n@SHfBL[SsMq@mCGTNh@q@f@B`@EQg@C{@b@W]OdA_@Va@GOeAf@w@]G_@s@u@Kb@Kw@eAu@GSHa@pAh@\\Nb@?z@Ug@W?NGOc@@R}@DLn@e@j@U_@d@BO_BHWNEb@TLIc@s@^s@Qq@V[Sg@k@s@gAWgAXFNQFg@}@a@OkA?x@k@h@f@POl@Z`Df@|@s@@P`@PTGl@b@XOP\\`ALb@xAx@n@FdAW??Rx@Bk@Ji@IIp@V`@t@_Al@YT_AZM@`A@{@Q_AmDsFoAP_AS_@]cDNuAk@aF}ImBGiAk@wAsAs@Dp@`@r@pBw@vBLd@KhC|@pA\\vBr@NtBwA`@\\c@U}AlAy@HTbAc@fD`ALZQ`Bx@dANqCe@W[k@Tm@MAhAz@v@NlASCEeAm@k@Qf@q@^mDKeAnAV~AjA|AFbA^IJSQG?U\\Md@t@Kx@XFL_@KUVK\\JXa@c@QWPGKFYM]^QP?fA`BPb@U`APr@WAl@bDh@i@rBXwA`@Lh@UNRHF^hBVt@]|@GEPi@Dg@t@y@@dAz@BRhAJ^\\u@E[ND^\\JEv@w@fBLl@x@Bj@^MRZD_@HSX~@j@IJ_AWeAj@UxA\\JUPF^PYb@EF_@OSZAlAfBiAq@A^mARm@l@c@K@Q]Hc@dAX?RVw@DD|A^n@~@ZUJeCY_@XDx@XT?h@SMUaAo@YwEtBgB_Ak@ETD]Hc@UODV\\JEQtBLd@xAfAl@FXf@Wj@g@BEZuAg@_AIe@`@@\\[BSSaAn@]sB[Ay@iB_ABmCk@QtAJi@W_@PAe@u@oAy@}AeD]^uCCUJXNzAIb@HTNGPTCJNl@KFf@LENb@Cd@o@HXKa@w@i@YJKeASAOQCNd@IWOP[MO\\S?c@s@u@S@Zc@XHPW|@{Ad@a@l@LJi@GHRQA[n@UDN]uBq@DR{@f@\\|@yAtAj@r@?TwBpAoAF_@SITR\\i@IF_@aAt@_APa@r@Mq@XCPg@Ky@YA@gARb@Fe@fAGD_@b@X]Rj@b@dAq@nA@v@`@r@AHKw@a@RsAc@BBh@MQUAFLQB?w@x@s@Xr@PF?k@j@ZQgAb@k@UWo@`AgA`@kBdB]JiAC{DoBaMsD_Bu@iCg@\\Rw@CBKWABSf@JaAcAP`@k@[?STLQg@u@qACNMK@OLJIUo@k@yD}@k@y@qCwAoGaBgCY}AGaFdBe@d@Ef@bAuAfC{@P^e@v@Ch@WIa@pAMvAoAr@uCN}Du@iAk@yAoBaAcCSeBb@cBSeA]H{D]eBeBkAaCaAgDUcC^eEa@v@KjABrBKNTvApApDxBrDORgBUs@Vy@@i@SQFaAk@z@{EESSHMKJ_AKMZ{@`@XSyArAeEx@{Aj@wF|@eCRyBBeC[n@?n@QNEOVuAd@a@K_CT{BcCuDC{@X}DyA_G]_@gB]mEcDs@WMbBg@l@mEfCs@JkB`Fk@ZsAFeAh@]AqB_A]y@gA_AaAgClAqHpAwDOoDUo@\\}C[g@Fg@x@a@f@APPL|Af@JL`@hAu@hAQf@Pj@kANkAl@IP_@VVVuBSOL_@iAOs@FNg@g@Al@QFNfADhAf@a@w@`AuAeAc@MYH]`@[_@^Rf@hAc@KADYS_@MHl@uBm@UU_@m@NH]KQ{Ba@UNCUn@w@ASSIk@ZYEb@c@{@[Co@e@Me@VSUm@LN[OCCUg@b@IEKe@^y@KKeAh@_@Oi@HKg@}BNB_@u@SZYXuAiBfAMUb@u@GOm@T_@n@Kw@c@XIe@w@^qAUiBR_@[e@?uAl@w@JmEs@sEMe@m@MmABm@~@aBFq@Yk@s@V_@t@gABGi@T{AKe@WM_Bh@QO_@@M_@c@UKw@`@]y@sAaHWwCRSCKg@LiAbCBn@sA\\UdAIhARd@h@~C\\lAcA\\Ej@w@AXPB~@StBcC[G[d@mAVb@y@FgA^i@AI[@AU\\a@`@|@bA`@Ad@XFOTTARv@X@BR`B\\X]Hf@b@g@@`@O^HPb@DQ]XBIj@z@WLJYd@bAS|@@BKa@Gn@SDSJPMn@b@WDTTMFv@ZFU\\XQn@ZBY^dA\\Uh@R`@c@e@wB}@Nx@w@TXZtBSbARREJTMFf@x@w@Uf@h@@JNtAs@ZAy@`@Af@s@b@?ZTHZw@PNz@]i@\\Bp@a@n@zAo@ATq@Nj@Zn@e@Hc@WCRQt@l@O\\Fj@|@LXSGPr@P?RNEY^\\THKVj@NIEa@NID~@l@HCa@\\AMTv@h@?XV[b@IWTPf@[QHXKHr@fAJBAs@Vj@DMPXGgARBVb@f@DERZEd@ZFWL`@`@NXd@pAPROx@\\Ms@USDg@RLp@fC`@\\On@rCt@Ka@yAu@DYc@ISqA^lAPO\\\\Fk@c@[Oi@`BLXWQk@JIPf@FUh@QH]_AeDZn@XCjAtAtAl@Y]DYUSx@f@TD?Qu@mBBS^\\`@@CWnA^rAa@JUPXb@k@TBAWTETNQ^d@D?gCbA`AEr@LTV?GMd@o@YEhA@@YWCj@YPc@e@@Le@SIf@KMGp@u@H_@m@Ob@QMOQHnAaCg@JGIPEIIe@@`@}Ak@e@f@]E_@QAVqAb@Sq@ShAq@gAKN[VBTUAQiBP|A}APs@]Dx@m@?m@l@s@?YPYZBNGCQXG?{BKH@q@Qi@PQC_@R`@FmBZHHu@Pp@GRPgAXP?w@NFB_@I]NU]]n@[JXFiA[g@Zs@KMOFIoAg@DQWAw@OKTiAO_@{@^WE|@s@?WR?JYOUTG@UQQg@XEU_@LRUeAi@GfAm@VNa@Qs@{@E]aAORQk@pAkAJ_@SKcA`@`AkACMS@CXYHCTKU@gAG]SDXe@C_@WCDg@ULKSe@~@QK]gA\\KYCLOUAPi@MG[ZJm@Se@W?Kc@g@IOWSDKWTOH_BuAFZaASCWeABYa@QEk@c@JNm@KqASQ?Wk@[@]e@o@AcC]m@D]O[VQs@BFc@UI@OwBsAmAx@HLo@SPcAl@EZ[EUg@Ck@TCOz@iBx@ICyAOIVWAkA^WYe@N}@~@s@`@Bb@i@l@Bp@Wl@`@Lo@b@ORc@YmCZZNvAVBJZdAa@I`@JDVa@DNf@BIH^LDXXY^FT[PBP`@r@GBON^G^PEJg@X\\d@UC`@ULZXHf@\\m@hAQd@u@n@[LBi@pAHl@L[TAPTA_@Zc@f@@JVSTNHU^FVl@M}@\\Qb@NHZ[Mz@`@Ji@BDq@_@XJZ_@PC^v@_@LPfA[xBmAi@r@sCjAd@PDRpACa@`@CQe@^Dd@VUAj@PG\\R`@EALPBZMLLUFf@DH`@i@ZSQi@b@Rj@\\?\\o@~@q@TV@J}@N{AlBEPXLIl@OHd@JO`@\\JFp@n@LDhBVNT]FX]d@m@Ic@J?PXBe@d@C\\fAq@HPIZk@JK`@o@d@Aa@e@`@GSK`@SBFJXQXZJOBHWR[MMr@_@[KTdAxBXYMh@^JrAzC@rCTd@DdAb@\\OLH^ZYRl@Te@Jl@NDClANERu@EvAPK@w@BhAn@LRQPRId@f@GPNh@lAOt@\\\\RILm@jAk@HJUHBT_@PVP]j@jAu@Mb@`@OCzBLK`@b@C~@ZQC\\W@Rf@jAiADTr@@kAZDLd@HFRJ_@YMd@EJD]x@lAGa@TI\\f@@Fd@KAVr@`@[JH[Xd@QDV^NsBGWZLKLVh@I@PSL[GCVl@?a@X`@f@TAZa@TNC\\[IZ|@D]Lb@v@Ks@_@^Yd@n@LGPuAND`@w@ESXT\\IeAv@[zA]VWn@Ez@r@CkA^KXb@b@Po@XrBl@IVP@VURz@?`AoA`@r@Yl@ARNFWz@_@DQ\\HLqAXf@^E[VN?hCL`@OPZLLp@GbB]?JRQbAa@OOP?dAX?r@aAKb@d@c@v@@y@VLZVFKHf@HaAPdA@[Lb@Nw@Jj@Lg@PNLSHEr@SGR\\LQHb@oA`At@Em@^R?n@Wy@fAV\\OHFd@MTNFYLJdAg@@^T?d@i@h@[bBWHx@hA]Es@b@NLGHaBa@i@^TVe@bA]?H]a@q@k@QWFM\\Fd@}@`@Wj@w@TRXMVW[y@A[n@TFsA^NJjASj@q@K^y@x@XOO`@i@ZQQWtAF{@_@Gg@VKv@[d@ZaAAYUGy@nCq@XMV?QOBEv@L?lAkAY`ATn@l@NDTeC_@UFBRn@`@VYHZbAr@FTSDJPRIMXPTfBjBp@BQPVFk@^JJt@CNIUCN]LNNGNr@XEeAr@TLk@IMHIg@[MgAXNq@SA`@a@Y?_Aj@\\Hq@ZHTj@LdA?JUVJQd@N@?LaA`@GNl@]FLm@VBPOE?Xr@PDHOHf@XJBSe@LBr@z@V@EPPCHlBZHAn@Rq@j@_@Ql@HRXsA?yBNDBv@VUGm@R_@I\\Vf@Q~@Rx@[^JTZC[`@NFr@_@GdASJdA@QTBXd@DANr@Bd@YXN[FFXg@FT`@v@OFNUAQTp@R`IIK\\`@Bq@JSW]f@Qs@e@Pw@Gu@XDQWB[`As@\\j@NEJl@`@pCc@LFmCp@Gh@WIEVbAEi@l@CQc@Gf@p@o@RMj@NLKLJ\\nAy@_AbBRX_@`@XBELV]JDi@v@KI[n@ZISj@f@a@BXZ?D]SBbA}@@Xk@XDd@j@MCNLC_C`CpCyB{CzC@L~@MWb@NDWZZ`@D]P@On@LDw@Bc@fALAELNTSNRPCNf@@Kt@f@j@MZFx@o@v@Sv@ZMJV\\GQNN^Sf@NfCILOMENr@PKxA`@@VRJ|AL@\\jBNrCnA|C^OMo@l@Dj@]X^Di@j@^BTf@UNb@b@CMEN]n@b@RM\\HHWRFGVn@Mr@JDPt@QPl@o@hAXZBMn@FDg@HJDKb@PdApAp@rALjB{AxCCb@rAxBx@BvAa@dCTTXf@Bz@f@p@@zCk@fATKo@c@LMa@KDd@uAE]s@s@Es@V]j@O@kAt@k@d@_BnAmBr@eCZWaBd@]\\u@MEe@jByBO_@[K{@R[KQsA`@yAdADz@yAH}@`A}@v@YHoAz@cAGMTcAVASUj@SYEZEUu@R]ZC[g@V?OMPi@VTJlA@ORBEWRE?}@OUR]CuAVJNo@CQe@Sd@Hl@OALT??Uo@u@ZAl@o@UQ?[WICWLG[kADcAOSC_AUUPGTaAa@[DK`AP`AdAXEEPNCOqAy@oAREPXPu@JnBx@`AUe@ZI]ULg@`@d@a@uAf@`Ad@@NPD_AWCMi@Xa@U_A`@oBRIYoARcBf@[a@a@^Ma@_Ay@Sw@xA^yAvAKBUOENk@PJAb@V[Eb@\\DNg@TGNb@Do@b@\\RWBu@N\\QsARSNXJGDkA^YWw@Gn@Ke@b@_EFJNc@i@sB[fBQcBHg@TMHR|@DV\\MzBc@h@On@H`@p@p@XQLgCx@m@RLeAx@AlBFFv@]{@zAo@TLfA_@h@Rn@p@SAl@NFDfAJCG`ANo@B`APaAFtAh@HUi@l@\\RK@r@jANNEMWZu@HN^s@H`@NeALLZCs@hA_@R?XHKTJOXj@JEJNDn@ES\\XCBN`@MDJOEALZHPQLj@qA?d@b@Q?l@n@lBCBNq@D^Qs@LANhAPm@CSLlAbA\\DXQOVBn@xAtATj@n@f@JMd@nAj@M@VVAr@b@KDVt@HJRSPb@`@MHUYQTw@J@Er@h@n@ILhCRXd@NS?VvACx@QFSb@TFOb@HBX^J@a@i@a@MJOc@dBj@Ws@f@j@Ci@RPZSwA_@t@Bh@k@It@b@??}@Rz@i@p@tAK\\i@a@o@c@CAUqAs@lAd@Rm@KWQHB_@\\D@`A\\?xFkCTqAfAOD[b@AVY`A{DWWEkAUSLw@a@l@EO^k@QCBIXCOi@gAz@D`BKu@e@CCYM?gBnB}@Fp@MV]a@aAgFcA|BHxAX|@nAVs@CS_@IPY`@DVk@Ga@mBa@t@AoA_BgAk@_AAbAEhAl@\\c@cAA@OJSLXHOXNL_@HVRGWi@_Aq@CL]gAiCc@PKjAJl@T[kBdAdDz@n@PYCj@`@RJqAyBSTOb@Nv@Gf@w@LJEv@VLNWFb@VP_AM[f@A\\dADNX\\LQc@TkAJDILJdA^^Z]CuAX`BJmBJt@NFf@{A@y@]KPSeAsASAGp@@aAk@y@HnC`@X@`@o@[[wBeANDp@QAQg@i@B?Sh@JPMa@m@_@EIWc@ZWE_CyAnCjA\\QSgAZz@d@Ln@w@CYRNLKk@UOi@yASEQLO_@s@g@[wAULc@X\\j@LFqA]K]iAa@IiBcB{@Nv@dCJ`D]iDi@}AcAmA_AMy@LMWxACu@eAJA|@hAzAx@XIo@aAtDjB\\UPu@WpAt@F]JVh@Bn@|@Mh@rAZLDnB^LBONXR}@g@?IY`@F?qAe@]p@NPb@VFRWKc@_ASn@CQa@\\Zq@cB_@_@j@d@@Qv@`Cv@fAXUIKZSUWv@@i@m@|@MAa@YAb@]Q_@u@ATgAa@m@cAvAi@Rc@K]m@[mEd@HGm@f@p@VAF|@dBt@`@Mt@sA{@h@x@sA[FFQf@Qh@w@WE{BtAYhAIDFYa@^Vi@YJDc@Ve@\\CR[u@[Cc@oAMVIGUH@`A\\Pf@j@GFWPb@ASb@KT_BMK[NC~@C_AUc@\\PXKEy@WU[?iAj@s@FCZGo@_@Sm@NLYkAQ?j@e@k@eB@aAZFh@s@ODp@g@{@o@QY}@cBb@Kj@e@BSdA|@|@g@We@@_@b@Jx@U_@Cm@ZMb@sBgAKYYyAd@\\m@i@a@aACe@[bCX\\oA_@oAuA{AbBpA`@GOj@\\j@m@~AVVd@S`@^pAXLUg@g@n@NlC}@_AeBEs@n@jBPHLSJPKv@\\CMt@^Z`AM^UH_@RTr@DTMc@a@j@Zz@FDc@N`@rAJ|@n@b@QL]l@PF_@W?dAQAYcAX@QM?^a@jAIa@OVDVOKQoAYS[_@TM|@Cy@X[oAKqAH`@QfDHl@XTq@SUEXYo@fAF}AWIQkCl@cAk@[@MXMA^e@pB`@FW~@Cl@]LMAY{A?vAc@wBJ`A[_@Un@HlBMHe@Y{@[?[\\QENW[Kr@BEKmAq@c@CRQo@g@sBZYb@j@FHPiCQVzAk@qAi@r@a@Jn@}@aBBkA^s@w@_@Ak@^S_@RDd@Yr@Lb@l@xA_@dA@tAc@b@TZe@aBK~E_@rB\\TSSo@c@Lg@y@c@FhAmAh@GBiAY@ISi@j@BZQZs@j@An@a@}@WJHSdAa@]y@cAXMf@a@^\\kAqAWSJA~@d@tAi@w@Im@c@d@AXaAG_ATnBo@|@sA?Ww@Tl@e@M]mCiAyAvDHt@YWBUz@gCBcAi@GWf@Bq@cA_@eA^Dv@m@hAAdAZp@C^[Hq@SSLNYp@VTK[}@?gAa@Kg@Zk@Yg@l@Nc@^Wt@FrAe@Ng@YEn@eAd@KMIh@AxBf@d@_@XDCMuAYyAJVWv@@c@IJInBBEy@oBM[p@Es@IFo@e@}@hAEi@NQsACTVWHGdAOsAsAb@Yf@c@FG`@Mg@uAS`CCNs@WEOp@CoAaCm@kA?q@d@f@{@KQnDf@`A`@h@AHIQILSk@[wAUxCf@jCHBg@We@sAB^_@n@BXy@ZEMOgCeAgAz@G\\WDeAy@k@Fl@l@IDsBu@k@\\WrBoC`BMl@?w@nCsBBg@OOVe@`AcANDIJb@Cq@gAc@M[hAcAp@@pAWGu@h@?WZUq@Pq@n@^q@v@YXm@gBOp@AHGY[JAhAh@TW}@O|AGZoAWO[`@BPM]^c@{BPe@TV_@?YsC_@~BFx@sA{AWWURAZc@KYSJi@QUZCSi@@HKS]q@nAThASa@uBi@OSfBXRYG[wBi@z@L\\]Mb@`@?NG@c@_@C@QY@Y[Mf@e@s@]^Ha@TGqAo@g@fAAh@}@lAJj@d@h@gA[a@^y@AEt@Gm@LUjAYD]U[qAY]T[Ms@Vm@Sk@\\i@a@r@[FYISw@MXKW]fBp@]y@uB_Ba@Jw@}@kAOPs@t@MfAFA]m@o@eBw@CK|AMDSm@q@r@f@Rx@hFpDmCoAo@^GT~@|A|Af@Xl@hAp@dAN~@n@f@LVSDaAZK?c@NQAWoA[g@g@d@RIa@~DfBAu@yAc@lAFLMaCmA^Qg@QKPkAs@_@BTWlAf@gA{@jAVa@aAFaAME[Va@KGQh@DWQDSO?Hc@q@I]TBQl@WCI]MBK[F@Se@GNMGg@a@VRc@c@TSId@i@`@?KUq@ZFo@qAfAMG\\w@l@Gg@Y]JDg@Y^IOMDJQO?Bg@NSOYg@VEl@g@f@DZi@E[Pj@`B_AiAJEQc@MJoAg@rALGg@]GJWYG@NoAu@v@LHg@TTODDRV@d@w@H}@q@a@a@@XUmB[jAUu@M?Qr@Lc@e@uBeA}@N^W`@Ct@VlBfACVt@\\Zl@t@T}@gA\\Hj@MEMgBW_Am@`Dh@y@q@q@TMWTPN_@u@C@QKH{@YB_@{@m@O`@M_@GTWGUl@@q@aAc@e@?K]o@IFO_A{@o@wA?S|A|Bz@n@p@CCWi@UVU\\@QSqBIhAIRLHQ`@Fb@\\a@}@g@IIUVLAK[_@iA`@JUj@EZgAYAIVIKk@t@`@u@GOo@I~@@QSb@YQMPu@PdARGWw@`@p@NSEg@TEAi@k@iAU@Mb@Q@F\\o@PQGf@Sp@mA_@q@YNHg@\\@UsA{@c@k@`@[As@z@VkAt@KR]e@oAtBf@EKTEeAaAoAKiAcAoAWQPZ^_@AL`Ac@i@k@IUN?UlAGI_@g@UQDB\\_Ac@w@wA|@\\R^v@SPd@ZJNQOKPKVZlARZ`@x@VBOm@w@u@e@kAKl@COS^@R_@If@d@\\^CCWf@HN_@q@[Ck@TMUKdAm@m@Se@TGt@q@CKIl@@Dq@oA[cAZlAg@o@g@k@?nA@Xf@~@NLEMs@u@Kt@C\\OGMw@Nc@Ka@NV_@zA]}ACMPy@A?Su@EMOlBVLUOSy@CjACJGIS_DBlBa@Tw@f@CGMMOw@AKGFQY?a@[K?BPTRYTHEc@k@Jc@Ka@e@jAYKIcA{ABMXAc@lBO[cA_@GFp@Ie@kAKYb@He@hAK]UQLi@[cACPJFj@g@j@Xm@[m@WIiBh@Ar@a@RI?Vg@K_@f@e@YMeBXNa@`@JdAUf@\\HGYY~A@WUEc@p@RFRhADUHt@d@PBW_@DYb@XrALuA{BHSMS{@CKb@gAaAlADEKf@USa@uAs@e@`@PDb@YDJYZLXz@N_A?q@q@OZRF@t@_@u@_AGs@nBc@f@JRSBKYhAgBS_@PCSe@aBq@HMbAVt@h@nAENKAg@y@CIR@m@RODV^O^HCWm@i@TCEWuA`@HOq@Ff@WRJ^c@_AIqAv@Lk@v@YQ_@^V~@OGi@HI@ZNa@Ir@|@rAnBfAd@Ko@g@`@ICKkBS`@AHQMMbAVTm@kBg@tAJo@o@aABMHFd@]w@{@[S?Hb@IRQeAo@Wi@j@YcB_@AhAQM[`@^|@@T_@p@p@SHLLh@a@u@oAMGI`@_@g@A]_@THLMPFP^CG`@cAk@Wa@Tm@WAEy@SDGdAQKCJHrBu@d@WrAyAbAIERIB]`A[DkAVUUCu@rASBBc@p@q@MG[d@_@?ZMGa@l@GEYSa@gA^EQd@G\\[n@b@RECQTOYBKQMDCSQBT[{@Hj@YFUJPlAJAOw@SvA_@S_@e@DKRaAPWr@uAl@fAeARo@tAg@PFCSTC_Ae@wAW}@VBj@wAu@g@jAe@RKlA?s@SKjAsAAy@YEwAb@jAi@GGo@I_BZOIzAg@l@FOkAv@\\Zl@bAXNIWKASd@Uf@x@lBNReAUSYDVo@Om@eBaAcAv@IMZO@Qk@a@g@Da@b@gAA~@S`@k@VL^QaA{@wATWVPc@zAWeA_AUPYCHQf@KASzAh@[y@P[s@{APIGIwCs@ZOCo@b@?@k@c@_AEq@Li@]_@k@l@?b@YESPOtBCsBSv@_@ZHa@OS[E_AXVa@~AW`@q@h@O@u@qBm@Cj@}@x@CXo@`@_AAMPDZh@LFXUSUh@USi@DTYHw@d@i@fABn@_ABc@OYe@SWRNe@dA`@X}@a@iA?e@g@i@_Do@NnBU^LlBOr@\\x@k@m@DsCuBDtAWTgAa@uBC`AIEW}CWdAHw@Mi@w@|@AxDYb@Cf@X\\K`AFVHGBbAp@v@H~@IB[cAw@{@e@iDy@f@cAJbC_BCeAXo@uAo@Ec@N_@qAiAl@zASB?V[TGGRUQQDO_@Q@x@MIIYLs@a@Ef@QC}@QYkAV[~@gBx@y@x@TBGFYCPm@p@_@]I^YNw@@a@[EOd@LaAOOdA\\XQIQo@MSw@d@d@b@?^`@d@[d@DVi@MWt@Nb@]y@aAYp@?cB{BdCBu@`@e@i@aAM@F^_@WOz@?k@o@KBr@Sr@HXK@c@Oq@FlAUGqAy@BGPoBIPjArAr@b@B^p@}CyAe@k@S|Aa@AQn@LTKFo@w@Kf@c@g@Me@jA?l@e@q@]GWb@Q_@]j@DLMoAg@RGp@TCMoAy@\\JEYVJEk@yAsCqACw@Tn@q@h@Ga@_AGmAe@A_Al@UGf@gAj@[fABPMBo@_@_@[d@y@TTcA[Qd@KP_@SQTEKMk@A]ZFRm@OLg@OKMb@Xv@o@FI_Ae@j@Oz@W]BiAX}@{@`@A^R\\ILM[MJUk@c@VYg@SV\\nA^XIj@pBvEm@_@MJDTt@HMLi@OONG|@TGVh@O@C\\UOCTn@nAOnBYZJ{@SUSz@e@YCiAe@qBf@OAO_BuFAoBQMa@kCo@uAUKOT?fAIPQIGtAFZfAfAu@Ye@HAlBO`@Hj@Mx@ODEYOCFg@_@S?e@e@KEPi@Qp@g@H_@So@{@H|@c@Ee@XKGc@s@QTUAm@yAEl@EIU^UNFBa@L\\j@@XQAi@y@Fv@w@iAGc@d@Fu@\\k@EWUCDYWLC`@y@H_@g@YRQk@[RA`Aa@]i@GSLGnA^JYHTXINf@BYJNZx@HJQHRr@RWJFX]]iAHF^b@V|@xAg@OuAsASg@OFCnAjAlCWj@Ay@AP_Ao@Zn@CLO]EVQaAUML~B_AnEDl@TTQ@MSGcAh@mBPqBSmAUAW\\@w@\\@Z]AmB]Gd@]?Yc@yBmA]?Rm@I_@b@g@FRj@c@CTPMFL\\MTKk@iA_A[FI\\FbAc@WYqA_@Ge@NTd@k@?i@Tp@v@OLn@Fq@AuAy@[DAT}@X]b@c@g@y@x@Af@[ZlClABj@ZVIp@v@x@OF|Gf@~DB@Lk@Q\\r@IHaAK\\R}BI?JU?LVKBs@UoBH~@vBSGOu@}@K]v@VpBRPKABj@c@oAaASYk@K@LnAWw@q@`@h@q@WUj@wAc@OMJFV[KMJg@hBB`@SOb@oBiASO\\Yi@oCCk@RK`BSsAcBWl@]ReBa@GcAf@QMbBeBCa@[CyAr@YKm@JYb@c@DuA[mATQbAl@nAtCKnATT}@XMUbA^Z]DK~@Wg@s@D]SOLBXg@D`AbB]G]cAUCBQ[LQWeACNdASs@s@_@\\pBIx@OSAiAqAsAOHSQ]DNx@UMHfA\\l@w@e@OJf@t@_@KENYWOHd@`B`Ax@]lBRyA{AmAOmAb@{ACa@[SIZi@ULSoDg@QRiABeBSC^K_@YI]ZOe@t@_@s@Y{EDk@\\_AIe@b@uCLcCl@{@@WXg@?m@XmACyBv@gAx@gBRc@XSl@K?@S{BJhBYAMWFC[cAVm@A[^sGfAqAU|AmAYGs@NeAdAuDv@ERRPmAl@WELm@WQoAl@a@Uk@Lk@x@Cr@k@jA]Ga@R{@jCy@JIYM@Yr@_@RAb@c@v@P`@[XS`Cl@hFO|@Rh@Ed@rAlExAxB`Ax@Tv@lA`A`@FpBhBxE~@dBHdDa@rCF~Cx@t@CrD`@h@Id@NbAAb@Wr@ChD{@t@vAZLdA{@EQe@G?QJNnB@TTA{@R]?bA`@\\\\QJTl@q@jAa@Q`@h@YGXu@^l@O]Zb@Mc@XJFtD}@nC}AJk@g@i@NAn@Vx@Qz@P^K|An@|@CLRWGCVqBe@o@`@V@MJc@E{@\\?n@d@Fg@DHn@i@KoAt@gAEQ^r@JsAReAYs@NKRfAD@p@`AVQLcAWDOk@e@}@Bw@^FNvBIHJODd@Lb@d@i@Fs@k@{@Zw@CSi@QPHP{@H`Aj@s@DOLHNpA\\N^{Am@MLaBDUZO[m@K]LI\\_ACaB\\{A`AFd@YH?TWS_@DIr@_@DEj@q@XNZhB{@YbA[BJ\\y@~@FNM^Pz@[Tz@ROd@t@JQL\\T_ACa@bAcAJDNc@JH\\UJCTk@@Kl@Y?PbA]?}AdABt@^f@YFs@a@UPn@z@oAr@Z|@b@NsBNDh@]NcANu@Mi@x@WAs@u@CQb@u@gBVmB~AU[yAj@Qp@a@NMZuBG{@P[W_@JU[g@PcAUu@h@cA@u@m@Tu@GU{@[i@eAHaBx@kAhAk@W}@z@UGWf@TRILg@XCPP?r@x@R^t@~AKjFsDn@Q\\Lz@yAYCb@Eh@o@AO[ESNSI?Ui@o@TgBh@s@w@o@m@CgFRk@v@g@RoBPwBk@a@t@p@GFX|@ZG^m@ZFr@]e@Jm@g@s@q@G@Uf@OEQa@LaDQeBViAKuBd@u@a@?Ym@i@NMZf@HiA}AHaA^{@_@}@IJ]fBkB?_@]?HOf@MlCoCjAQlFgDl@cAXmAAcAaBiD[_BKcDeDkDq@gCMcCDcFgAUoB?QRPp@cE}CS@w@p@eAMo@L_@\\z@jDi@f@a@Mo@d@Xq@z@C@Wq@qBi@[qBl@e@dAeBjAhAuA`@sAv@i@j@sAf@eDIeAh@{A]_AZDtA}@FSUY\\uAjAu@t@O?q@PZxAUzA^b@Yn@cBj@uE`@mACSSH?[`@APeAv@_A]WAe@j@PNa@OWVFm@_B\\LVj@hBoEpKiBb@YIKk@[cELmA]cAw@aFwB{AUeCGqAnAkFz@HZUKs@bAeBbAc@x@|At@nAdBfDhCAb@]NUz@d@^N|@KxA]t@c@^o@HyED_E|CyALoAu@c@}@]KUVLPArAQsAwAsAaBuCw@IWV\\}@BwAj@eAt@m@?y@n@}@BoB|A_ALc@_@iAQ?Wd@@aBYUo@Ea@kAS@FL_Ac@_@@BNM@a@QtBYRRn@oAnBe@UOuARi@Ke@e@oAuD]iCIIEZJx@Q{@DsBc@qACqDs@Bc@c@s@}B[IGU@KPDFY}AiCGq@IGIRJ`AOLSa@_@S_@BNJ[d@N|@_AT[k@CsAQ]Lm@~Be@LSY_@LUXf@It@f@NFa@sB{KsByDaByAQTxDdFg@NQKTEAOcA]c@FJ`As@rADh@cCbAkAjALPGf@xAI?N}@N?NnALAb@P@OnAm@CYg@{A{@_@B_@SIc@RgAIEe@`A]BGyB}Bv@e@YViAz@c@IM`@u@D{ASqBcAeAUuBiAMcAcAU^Jq@IO_B@gAc@o@{@l@oDeAiAr@mAe@oAYl@m@Tk@GATMKD[n@Jl@W^w@iAuDgAcAOHj@~@Ab@cAWeDX_@h@p@f@UvAgAj@aApA{DkAKeA\\mAt@e@fB]Ri@Ai@{@Q}@iBFmBXkAWi@X@h@y@vAaA~@GHLi@l@h@FbCiBlCg@tAi@^?Za@Fi@sA{Ad@]E]v@o@QiAg@I@Ya@Ha@Ym@A}Ay@_EmDoE}BcFuAwCa@cEOET`@V}A`BD_Al@c@We@eCYwBmAUJX\\NITRg@PuBgA_BGsBi@mBkAS?Kl@_BLa@YsBGuB@\\Pk@?iBs@yARs@dAIWq@ZDqAZo@Ia@x@GzBmFjBuBb@_ARZZAOg@?QLP@OEi@Zx@LEBlARVzAPdIsAh@}@nBuAFTg@Xv@f@|A?x@R\\\\jBZAR]JLj@yA`@JNf@CnCaB~CkDNm@aAn@Qk@Fm@n@_AFH|@m@Y^pAI`BqBJa@f@i@n@GtC_D|@S`@NXjC~Am@ZoA`A}ATABLs@|@PRTG\\a@\\qAlAaBQ[GwDNQDyBf@qAocA?Wb@uDfABr@}@Ay@Va@hAm@j@sDpA{CBkA_@oEc@{ARc@^t@QQx@u@x@}@zCk@Jo@v@}B`@qAx@Cr@mATY\\j@@G|@]b@b@pAcA`AM`A}@Pm@r@Lp@ZBBv@[P}@Us@^HJj@Ie@TTjAc@Qe@b@W`Ba@j@l@P?j@`AB@b@m@SSDJNk@Q_@b@{AVu@f@V|@R@LYQr@f@Ve@?`@n@KN_@KATf@\\k@Lh@zAxAp@h@Hd@SSoBRkA`@l@EROULr@]Gd@lAr@PLSb@RrBQ[n@L\\n@Tc@L@LdA\\H`@l@d@Pv@w@OqBrAw@BmAQ{AkAuAIyCoAcCkF_AiAiAs@_BBE_@[I@WOAHuAMGXo@bBcAR_@Pd@LUDy@\\g@w@qCr@{@WuDz@kBGq@`A{Ad@MjAiAz@SdA{BxAmHtDyCvDmAlBOhCDhA}A~Am@bAcAwlL??jnb@~@_An@eBr@q@v@KhA\\tAu@Rg@IQ_APCIPaBVBb@[JNRWzAfAh@BZo@Au@ODLi@ZIr@eBd@WL@KV`DgAn@DrDmB|AQVa@KKPCn@{AjAg@t@Nj@f@pCfGj@^^Qr@eA|Ab@~@t@j@i@Hc@Xv@d@KtADn@c@l@DIYiAq@yAM[HCiBXH\\c@Pf@LWPTTGr@Z`@TJj@m@Ia@JFTv@ZVvAUf@s@Lk@|@]xAJb@bChAn@@a@|@T\\t@P?LUCR\\jA^lFVr@b@b@t@x@gAiClEcAl@QIiC~BhADrAj@fArC`@zBsAeAK@Hn@a@C_AiBg@Nu@W[lA}BjDoAt@m@?Ol@_Aj@q@ISx@RCQJPNGNQWi@|@{AZ_@x@Nd@e@i@UlAeBl@K|@eA~@mBUPv@oCt@Mp@Hn@LcAFIJbABs@NIMdBO_@Sj@IY]\\E]Kb@HHSP\\N]IKa@Gh@UBJ]_@_@mAHKDHNK?ASyBw@cAXOVZKFZf@NJVVCR\\mA@Ke@S?Jh@Kh@]k@[Aw@jBIGKPEe@a@EDz@[?Ge@ERcA[f@SMUY?KY]hAkC`AyCFmAWiBt@uANIP~@Kr@R\\_@BX_AtBm@p@i@L?v`FnyE?POf@Nd@_ChBaBKk@bAa@g@~@lA{@~@cA[Bg@j@_@AGSnAy@pA?X[Kg@Ty@LN`BuAlC{E\\Ne@Vp@AJg@l@_@`AgBn@Ih@c@bDc@hBo@VJfB[_@c@`@NBg@VTM`@f@LtD_Ab@TIZvAL~Ay@NWASWBD]tFwDNs@b@Lb@a@w@OW_@BsAh@aAb@eBjCsAx@eAKM|@e@`BgBn@GdAu@NBE`@pAYt@gAQaAX_Ap@OtAHVQtFoGxAuA`CiAtAoBXBhDkBb@g@Dm@tFuCx@}@V{@~AyAz@YZm@lAy@pAWi@c@JOh@H`BWTLIFZCj@n@t@JDLHUOQVDLl@JCMc@^\\x@Yd@p@UR^n@Ru@VHDO[cAWAJWKKHu@MBLGi@sFp@mBGyCHu@NCI}@TcA?kDSWNk@MELW@gDd@WTdA`@ZNrAd@pAQ`BRzAc@`BXj@WfANR[zAh@bEOV\\v@LjCS|@m@f@@tASRIbA`AlACl@^L@r@^RINYGCb@x@a@lBH`Am@jAYNJPSxA[DUh@Ip@}@`@IVg@t@g@pB[jDmBICJYNNOFVIn@qAEqAv@q@\\cC^[x@KvByA|@QjAsAJm@`AQHUHZHiAP_@ZIRsBrAy@Em@r@c@EUVOE_@F`@QXPM\\HT`@Gj@]BfAvD?vAs@l@qDxAoBhEL|@O~@_CpBq@HwAzCwBj@q@bAy@\\[l@oBbAKXoAZKZqADaA^k@j@s@nAxAUFVs@n@YMDn@w@f@`@UEPZGP`@cAn@A\\aAPmArBeCp@WdB}@d@Id@w@x@i@PKp@\\ADR_@vCaAP{JrL{EtDcBlBcAhB_Ap@oAdBsClCWl@c@V[fA{@Z}@xAu@l@C`Ac@@w@x@sCz@q@dAcAn@KEHUoA^Yj@oBE{@t@f@Ml@b@zCCMxCc@XUjBq`@xfGcfATXHKRD[TDf@c@RHL\\]t@\\Wn@YRLz@MbB\\tASr@bBhBTz@r@z@RhBhBdBPt@p@YEMRF]jAYYLT[v@f@n@LIMSnBB~@q@n@G_@c@f@FBp@fAf@FG_@]XqBJzAKFh@Zn@CYYNIDPTIVNbCYlARLSV\\i@Nd@p@`A?LVt@UBYTf@^FI^bADLXzBKO[a@ILIOUt@WjAAo@`@PVYD?PNBQBL\\b@\\t@LTWEPLJAQ`@O[R^^B`@Lc@`BY_@TNl@lAe@v@f@X_@l@?TQ@Tj@?XZTEAQbALo@k@r@NIe@PQDL`BPP]b@`@bADAe@uD_AVGrBV`@E}Cu@oAEO[h@QHc@@d@r@PfCI`BZj@QXHIWu@C?WNEIGm@D_@ORMMKu@KJNSAMSa@NHUs@]{AKbB?`ATBSxC^EIh@e@S?KSTg@dAb@Km@VIEa@oA?Nm@]I?MeCIk@_@Q\\Yw@eAVFMUEhBWF^N_@fBCh@e@PDMPl@YCJl@?JSSu@_@IFJSNOm@sBSHl@c@Bc@OAe@WHJl@[Ve@L_@MCNe@D|@i@?UMN@QS?Ky@r@q@sBG]O_@PRYc@{@yA`@SGwAT}BOUN]SqBJfBo@Go@SSn@L|AvAx@CRLVMe@[tA@h@a@@]RCGZnAFLRzBMcAOcCiA?KiAAOk@cB{Az@WyCsCq@l@k@DPk@_@B[XL]]DS`@B_@i@[lASm@AJM[Eb@UdG[Re@MUh@d@QiA_@GL[]Id@CAZRJEw@~@t@b@@LW\\GO]{@MNIOMb@JFKWS`@AN\\T@XGPa@v@QWUo@DH]e@Jl@YHo@XGMEc@LAQUDY`@UKZi@}AHqAf@~AgA[aBaACQLaBFVYk@_@JIOS~A[tALJU_@{@Y?]p@GYFSJDPeAu@aAVEZ^VOBYk@?P}@U?\\e@HVPCARX?Dx@XGAYy@iAVSkAi@EZi@V^VRSFN_@Xq@s@a@\\H]SD^U@Wa@Ca@ZiB\\q@^]I[RCXQDLp@Uh@B\\Qs@YIc@q@w@Na@`@{ANc@jA_@@j@w@SS{@Th@e@COONIKdA[CSoBc@Me@CZaCQXYa@Oc@u@MNQ_@|AJC]|Aj@k@Y@ULDGQ\\XH]f@Jr@WBSj@]C[aBk@uA`@\\e@u@d@z@cAg@SmAf@T]KQYFDWf@BJc@ESML[C^{@SDo@k@EZO{@a@k@_@Ta@CL\\mB}@ILb@Vq@?@ZUCVRSDOSBo@i@YTp@i@b@Fz@[c@?w@JIF`@Vm@U[}@?BdAQPG|@dAh@e@NnA|@eC{@OkAZgA]}@SHIOYTc@OE^_@Db@w@Bo@kAv@Y|@sA|@DP`Cd@|@dAcBXy@aAQq@a@ZaAJ_BGk@We@V_@Aq@h@{@D[h@ZxAe@ZRz@i@l@QrBc@f@Z}@IKMFQ|@^r@zA\\X\\CX_Bm@uAPa@xDl@hBVLP_AYk@Cq@^y@ZML`@g@ZVBMJBp@z@bAgAMGt@Zf@n@^d@Y`A@h@hBvAh@ZEDMOAnA}@{@~AXXdBy@\\bBU^e@Lb@hDS~@e@j@ou@|jEkkCk@NwDy@a@`@Xr@MRaA`@_@l@h@b@fARtA[|Ax@Xn@|ANzCq@dAeAi@pA[Vg@@uErAQTeAEo@[BS[U{APYb@HPe@?uApAoA`@sBpGSIKXHBa@D]\\D`Kq@tDKbEm@p@JHI`@VRWNK[MTwCnAgBxAm@dBUrBk@`@Or@iAt@n@Rb@p@QpBuBtFH|@LDMo@h@]bABhAgBvC?j@Yr@RONi@Oi@b@eCEc@pA_DvC[v@i@pD@fATr@`Bv@|A~Aq@B_A|Ai@A[b@?S}AgC{AOqCt@WGTO}Cz@{@h@wBtBWh@O|E`BtDl@bD|@LvA|A^s@t@e@w@p@@Tv@Ot@DqBRr@t@a@PMOF^`Ah@x@Dd@aALXj@TJ\\`BJ_@ZaB_@Cx@Zl@UFRVxAh@~@Mn@P~@EP^XHuAWuAVKZj@Af@NJDIPiAPBWOEMp@sBZeAKsDBKHH`@`@J?~B^j@jB`@n@Ab@Vf@n@?x@vBYrAt@rCN|@v@pAWzCqAr@IjANhEGVf@x@o@Y[`@Q@Ql@GZp@L?HMYg@t@GSXBXNBzCsCaA|A?TvBPX^dA]n@Hl@Kp@V@Uf@KDQ\\^[IM^YFE\\V`@v@ApDkAf@ZIl@PVFy@bBmBvAs@bFJXZj@JXQNm@E|@v@fA?t@h@Pa@\\\\j@VIh@^RjArACfAmBz@BVe@G]b@OBa@W_@TEVN@b@`@Eq@ZTFYJLZXc@l@U|APdBGDYh@Hd@jAXIz@Rf@h@@k@PGJ^GNt@^]JAX|AhAp@aCvAw@ZH@XRP|@@PMKeAWWeB[c@\\c@a@k@AkBaAGi@}@Ms@aB[G?f@o@L`@k@E]gAHc@{@qBgAU[o@qDcBd@UE}@q@JgAUD?e@k@GwEFoDbAUXgED?XSa@AqAOBQs@_@CoAaAo@EmB}BoBiADQPT`@BtCrBrARn@CLUzBlANl@x@@nCm@l@gAd@UBaAb@}@jA@?d@ZBp@Un@Nl@WKu@a@QCRgA?Q]TDl@[~@EXq@e@@XMEg@TRVOEXRDbBQp@~@rAKp@`@p@e@A[^YyC?Hm@c@W~@DOFBd@r@FtA[TTCO^_@qAUGk@Fa@f@Ur@@Og@gBSg@u@u@ZY??Mg@TG]a@Gg@c@URCYUEgALiAk@g@CiAi@}@aAw@iCSHi@Ox@CZ}@u@mAi@U`@Bd@wASMCs@a@[rDCl@Z\\p@b@_@zADoBgBg@EeBw@WgAGJ_BuA_E[No@u@ZU`@{@HwC]kB~BGc@`@qBgAWUROvA_@d@w@?o@g@`@?TP|@c@x@gEw@kAmA{@j@GZc@QwBWScA?SOUg@b@DD]kAcAPaAYKK]vAbAZI@m@NMLr@t@l@D^f@q@Ew@QAOgATp@f@Bb@uAGy@rAiDaBiDi@[m@eBYMOP[EZWWOa@Ci@Zk@EVIc@EHOl@DrDw@LHRSV~AbAINNb@AA[Z^MRfB^RQCi@Pj@R?`@u@Ia@f@Nd@_@Ni@Pt@[r@PnATNt@]b@kApAeABYZIz@j@UjBDr@h@a@K{@fAyCOqB_@MG|AKRSCFaBi@_BuAw@e@{Aw@}@u@SYe@Xq@MMDg@t@g@EMj@{@e@c@SoCo@Wy@`@{AVvAq@h@{@Fw@JTOx@b@CIeAmAoB~@hAJICo@L@R|C\\KM`@h@`ANDRQLuBBbB`@g@A]j@z@Gx@j@[Hq@QoAwA}Aw@Oi@s@w@QMUdATf@n@`AZfAv@R`@^G?ORz@ErA[pAdAh@h@z@Ep@RNZfAl@f@OV?j@v@`@lAKCeAs@s@UeBg@yAoC}BtAv@Tc@Ak@cAaAx@^D[sA{A\\Bv@~@}AyBSLBg@c@m@v@^g@gAe@SFKh@HWaASQm@Bh@Iu@}@wBT{AyAtAjAbAWNFFi@ZX[y@]V_A[dAPPQkAkADOcDMpA@`@YkAmA~@f@Xb@d@HdEfCd@m@OYXRZMx@kACSe@Ae@`@Da@{@Uo@Zs@?j@Cp@a@lAPxAi@`@HXUA]]OkAF_@Km@l@Fc@}@Lb@q@aBQh@FPG]YvASa@@HUe@{@i@Oc@p@eAEr@AVS?a@b@MESe@_@a@?c@`@kAJDOz@?v@{@e@k@DOe@UQ?c@p@QA`@q@c@]fAT~@U@Km@g@OLy@Mc@e@`Ad@`@OSI@Yr@f@n@EOkARMAe@a@eAO@}@lA@ScAD^Wb@DB_@j@cAQk@[COPKMr@k@MmAUYe@FAdASVBSOHIg@R}@YYYPFVY`@MD]k@kAhA~@oAOSYd@i@Ro@bADc@l@w@M_@b@YVq@ZGAo@KIU`@]@MI?m@[C`@g@JiAg@ZqAKoA|@N[[Gx@Gd@}AYq@s@b@Ja@RBAS[ISRb@eAk@Ya@eA_Ab@FfAc@cAi@t@`AtAqAu@Ug@o@PMf@l@z@uA_AQC]XIUaAB]WEVo@LsC[WH?Pi@Aa@PIOTc@UOIZ_A?STm@BGVbAdB]^r@lAr@n@rATjAfAzCjAZd@fAVHT^a@a@x@P`@XKRNn@]f@B`@q@[x@o@@S^GMi@`@]OYd@_Ai@GJ|BvBNE@c@bA\\z@CpAlA{B_Am@Vm@QbAhACJ^@HPb@IUNX^WHuAi@N]sBPmBi@JNYDDYa@J]g@g@Ay@LkBbA{@SwBXcBj@q@BSOc@Vs@Qs@J_AzAK~B~BtB~@vBAp@vAhBH|@pAvAx@`@bAdCfBz@PZbDMbBx@}l@zkGg~LnDZLJKn@NTfBd@]XNd@eAf@w@KIhAn@tAzBhAm@Mf@h@IH_D?UNh@j@Wt@`@BxBdBeC}Ae@`@Fc@w@hAy@JLb@OJDj@m@OMj@`AhBz@I[\\BLnBBwBR[r@j@VjC_@oCr@R^j@B]BLTOP{@k@VlAr@X?XZFr@Y?_@t@eAEZPFhAUiBx@Cb@k@`ARDf@c@~@U}@r@Mp@\\J^[LDa@n@|@YPJGh@ZH`BSJuAZWOPLTW\\F\\Wh@FNp@k@VFMr@~@IAd@KJeA[`Ah@bA~ApAGiACl@]h@`@nAV?RO?BVVD\\KRi@v@JSYPC@a@H`@JMG{@\\e@SV?h@LERr@ZKFHOFJBtAA?Mx@Va@?JLfBGPDMJrA`@FKDPv@@X^fAb@IMhAVt@EHMGN`@^HaA^l@Ou@Tv@PBo@uA@WPh@ZFJl@dA]CMtCAQ[\\Z|@JYUWBRi@HTb@OAL`@C^b@RE?P{@Lh@ZPSRB?Rc@FfAt@dBDBUw@Oh@KV_@LjA]L~E_@vD{BtBgCAYp@U_@ZzA_ALFd@U`@oAUHLMIMPFHOKDAMFaAJ@Av@LiAGW_@GWF[n@VaA_@a@tAd@T^j@oAw@^AQb@Kk@{@HI@Vb@RZIBRrAgCOq@w@N|@g@b@POj@n@YRXlBc@\\u@jBSpAeA^JBQn@Bz@SSeAe@c@SDTc@y@sASb@BpAi@Ra@Sg@@KRcABc@ER]KKU@FFQLMK^q@}@`@MXG]_@NOKTA]Qb@OGUf@OkBy@c@LHKe@Aq@d@QIXGSIz@a@`@GzB`@d@e@}@Wq@Dt@S@WaAaAqABBWy@QSHHLOZ[NZo@SCb@Qe@Ka@L\\Uh@D[SjBp@RKn@LGe@t@|@b@?@i@NDi@cAf@AUo@Hw@O^_@a@cAM`BL}@m@`@_@a@e@RH?K`@GTBAN`@II]`@QMZJ?LYzBiAD_@t@S^J^_@IEhAf@x@OTo@UyBuAFu@|@_AOi@VCQQJFPMCHXK@WKQi@]CWRr@`@Cd@O_@u@[M`@eACXUeAEDXZFWBDVQd@?c@k@Mw@T}@|@OC_Bt@QKHQiAu@Ii@~BZpAaANc@h@IFSe@H@MZGkAk@_B?gB[KPCQgBB`Bc@YM?i@`@FAk@\\f@f@TNIPcAUKgAHi@c@dAXd@KYS\\FFMHR\\@a@oB^x@VJ@]VXCk@]c@TQn@hBLMGUXUu@_@HUd@\\Ai@b@h@`@EN_@IOJ?Zn@XLl@s@h@Lv@Yf@ZbAOTYYk@PDd@_A~Ag@HYoAQYc@]Ce@t@e@jBa@BXSHuBeAnAj@yBUiASEeB|CCb@Vn@a@M?L_@HASq@Dt@_@Fm@]?gAb@EO]Et@AxBsAAgBOU[Ei@fA[HoArAvAmBX{BUc@YCq@lA]L@h@Em@Zg@JaA}@VOd@Hm@`@YeAUeA`BN|@g@KP`Av@f@mAk@Hd@YA`Ah@UDi@_@f@hAmAaB[F@pArA`BgByAF|@OEp@v@MBu@m@GiB_@_@]Eh@?rA_C@kAsALe@b@E\\IWgAJv@]g@M@Ml@D`@Sg@i@YAzAF[a@L?x@Xh@e@Jk@o@PSSNq@MCQ`@CSc@JEZGML_@_@NY|@y@OYr@Ic@IFDbAUdAb@r@YAANUKFPc@JCb@`@HYFI\\[V`@tAST\\`@WEKe@c@BAXZJ?Rw@`@B^fBY?NaAHEJZJk@RH^THEVb@\\`AFc@l@x@Th@W@mA\\MQp@TVCt@}@`@t@n@eAC`@|@rAb@cAAOr@n@fBXbCqB_FQ@J|AKLk@kC}@aAuBa@GXv@vAGJK]KDPf@Qn@e@c@Te@m@@Rz@Uk@u@q@Q@?[k@w@@s@Wc@YqCe@k@uBNTtEi@t@TjBOXYOORHL}@mAKsBq@WGk@i@Km@JOVQOKf@?g@_@e@s@AF`@a@_@OBKNZd@o@GGh@\\ZYAIVf@xAu@l@@jAKHb@pBKl@Fj@Qg@@e@s@iAO{@Xk@CmAWmAg@w@a@Na@j@o@PD^UJMx@@nCMu@_@?b@Uu@T?`@eAeBi@MM_@y@Yk@d@HpAUMm@BIHV@CR[SOt@BcA_AEj@Li@BOf@Bk@w@gA?mAUo@?u@QOGTa@QF`@COWECb@cAYo@P[r@f@r@c@JHNg@XHl@p@^S\\LXu@ZUpAu@uAoANaBaA]DUZ}PcqImnSdAeBn@cCQwAq@NQKUTBy@[\\g@UCMt@m@YUt@YYCz@k@q@IJE@q@r@So@A]Yp@Nn@w@YWb@EBLHMBUWYTk@Wq@d@^Nv@Ls@RFDOW}@_AQ~@HnAjAjAIZaCo@iBsAKGS\\?SMHOd@T`@CZe@o@a@hBSXq@B_AGa@[EAqAeBq@M}@H}@m@aB{B?o@Qm@o@a@N{C}@yAh@jBhDmBaBWAKl@vBxCsAk@Ii@WYsAdBKj@JNr@NL`@~@ZATa@[i@@OSqAd@pAb@w@TFZg@TE^JHj@If@Zq@Mi@F_@d@fAtAoAq@i@h@U~@u@Do@Zc@`CYM]hA[Nd@NKRmAYiAfAgCzAqEvAaBdAkG`AsA?wAT_BK[c@{AXr@\\o@DQlAWB`C^DVRFt@EEPq@Hu@SK]wAFDLjDx@n@?o@FFJjAMN[GONELTI^z@Nm@F\\Pg@?HVUBUO\\QYOk@DFVy@OOLRp@XBWOREUIPOf@`@dB@ATe@GMXbCEe@Tq@Ca@V^ADR^ERR`@@LEe@?NQ[Gv@g@h@?ANc@Ai@XhCEQh@QIe@Rb@KZb@u@h@Az@vAUlAFx@k@f@Fj@Qg@VRFYb@sBFz@NTMdBCUTFT`@CNVvAQ]R^?LRfAG[b@xAAo@g@?Ws@RAK^Yb@}@nB_@HOo@SFQgAEbAe@g@g@YB`@NORu@cANG\\\\^CGe@TEWSd@AG~@p@@]d@\\@JM^R`AWIq@d@qA_@s@He@P@Eb@ZhAc@x@XXvBgAH_B`@@A~@_@jA~@g@c@d@NJUXJVx@k@W\\XB^]J^d@y@fAm@]v@Jj@k@^p@Cl@q@Br@eAVfAr@Lb@`CYVe@wI}|HcgV\\?F\\^Vj@UVLRe@nAzAd@?Jc@eAyDTGZ|@HSLL@y@VG`@lA`@\\b@}@LCZ\\^{@B{@{@JyAKQVEWsYDv@b@t@ElCb@KLiAG}ATK^gBl@CVO?^^a@EXVe@PPLZE@P\\KMZ[Hm@]CPTVS^`AOa@\\Md@YE[R@\\jBR~By@NVoAf@ATd@JBP_Aa@{Cb@B\\]Cs@d@OrA`@FhB[pDjB]BwC{AyBf@y@z@TbAOHnA`@nBO}@VLTg@UoBBc@^[tCz@Ca@Rc@z@nCdA~A_Af@G@Nu@La@z@r@?t@`ArCIXNR`ARLJfBdAB@g@Y]J{@TXb@K?{BQeAY]Aq@i@o@fAz@?f@Xa@n@dAM|@Jf@MFl@XbDYd@o@g@DUOFkDm@}@A_@QATOl@JNiDUa@aAAKS_B[NO|@LPQfBTNNXCAq@]Jg@i@Ga@WNEKr@SrAd@LENcAeCaDPI`@l@D]x@JNt@H[VGVZPg@ZQ@_@O]WKSHm@qBu@?g`EzwD_mVLTYUwJ?y@dAQx@@~@fBd@r@cE|@HpAc@H^o@jBDH`@OP`@b@gAXDuAfCFLv@MNLs@NiA`AUdAZv@M?G^c@Rs@gBa@h@m@VIpA^xAjAjCvBvBDc@^x@VoC|@WBo@VKVy@x@a@T@Vg@pA`@\\o@`Cw@e@r@gAVM`@YNpALXa@JFOT|Ab@b@GH`@LSGcEx@IHlA~@[f@Z?^YXZb@FtA_@y@}@W?\\[FGd@bAAK^]SKHGf@|AHiADHV^N~@c@FaAPGJh@TKCZ[DEZ_C`@Vl@rAtA?PMTc@C@OYSIJTBEJu@D[`CQP\\Rq@Lj@sBG]RE?a@UK{@zBwBVKRLbBf@t@t@[rA\\zFyBV@P_@Au@b@b@Ih@uFxB]r@qA\\Ot@JdBYx@f@U`@`@HtBr@vBnAtBrAbAx@a@Fg@Ec@k@_@PeA~BUh@_COqA^qBpAwBHJiAhDGbAHB~CuC@e@Jb@gDdDF~@m@fA?`A_@bANn@h@Et@k@n@CdCp@l@EK{A|@yBm@lC^RWdA}@LaCk@uAhAr@r@\\bAh@b@L`BdA`@z@e@FLoAn@u@I_Ab@UZAd@ULDVWPmBo@Kl@`@r@ZDUHL^o@z@nD~BbACjB{A_@mACgAR@@WhA[nA_AzASTk@O{@Jy@NCG`APlB\\VfAN|@M\\[Mb@}@XJb@l@Xz@F_@FRn@v@QXFeAvBXf@In@Ln@zAnCOF_@W_AgCKk@JQc@eAk@Ok@PwBhFwAh@Hf@Z\\j@?Lb@TGJLN`An@v@U\\`@h@f@F`DyAj@w@^NPt@v@GtCh@XI`CiDBu@`@u@f@sDe@yAWM}A`AKz@c@l@[xAc@\\oCC~@Sx@Jj@QFw@lAcD~@k@DoAnACvAjAVtAZ@dAqBg@uATm@?iAPM[mALu@VN@~@Pn@E|@a@pA`@f@D`@k@`BPXjCy@nAXMN^^zAVfAKf@WBkBLOl@C\\e@RyBIg@NSv@TWP?zAa@hAiAfAHd@r@GdAh@r@{ApAUh@]h@DCNq@RAXl@rAfAZCLw@IeA}A[Ma@?uAbB{Ag@cBt@[tAwB~BJr@jAj@`AJxA{@|@^fAFf@[`@eBb@_@|AIZy@V@]`AqBf@c@vAnBMEPgBTANpBzAkCgAMR{@HaCYSv@W@Fn@y@dAKl@p@hAGPNTS@l@TdCCvD_BWl@mA`@WZ|BzAv@nAc@E_AqA}Aq@m@HeAOG`@s@LA~AIPQGMhAk@j@FRLMFNQHUOPt@x@h@aAKoAfCHR`@DERe@HgAfCLZbA?d@`@fBXr@r@_@F{@W{CQT^|Ab@ZnAO]i@EMTcAcAc@GKDJ`@gAHp@LHVbADS^VHdA_@b@NxB`F_@JmAiBmAc@_@NC\\I[QJGS?Z[CBNp@Nc@X`@@[b@v@@LLg@Fj@Rw@TpBCMRHNe@MGRLPCj@b@^F}@Pf@Qb@vDa@AP{AVQPe@GSNTp@dBAOL_A@AJn@\\e@M@T[KCHvAl@A^ZTh@a@Kf@y@FJRv@Ho@NCb@v@[_@r@TEJZ\\MT^CL]ENZe@d@~Az@ZCBO|@PDWg@e@Da@^I|@NVOiAsD}AeCHMd@Hf@|@VFn@~BhAvA`Cq@x@m@z@cDFaCk@uCiAqBO}@HsCUc@RQq@_AlAJTYd@GL{FrAcBv@QEgA~@n@hA_@XqCWaAZsCUURaC`@N`@m@TaDj@TWLQf@Dv@f@BP\\wBnBB`@\\o@VLqAxEx@l@l@i@jA?Pc@N`@lBu@JULJGTaC~@qADgBlBXLr@CGh@WMk@Bw@~@AVgALmCjBIpBWTf@jAx@d@X_APEMnALJvCTfAUhAVtB_@`DkBi@_Eb@O^zACxAXCl@yAr@GLa@`@EHFy@dAJf@Y\\rBhBlAb@f@QEf@dAH^QVDXWvBMXWVLAVRLUNwBAu@\\c@Gw@\\x@j@B`AoHdBU\\eBPu@x@?tAx@NxAIh@cAdANp@IhA`@fCCVIXeA`@YdAJh@[Dn@sBn@CbA_C\\\\tAq@LwA_Ag@y@q@MMPy@W{@j@Ej@m@j@aDQkEHQXbA@_@Ph@TJ^[LYSgAKIXLf@_@Go@jBFT_BzAS~@YCk@~@{HfDwABBVrBdAf@F?g@~@f@d@[RFMSVSZNYl@NJVYFy@XJHh@p@]JNaAp@EXl@\\d@k@FoAR@If@Pt@RSxASdA}@k@hADfAt@?WXRPdALTc@Iu@`@Px@kAe@xAVn@PKNr@Zo@XOHXt@ZJQOIh@_@Be@RT@rAt@Ac@VPTt@OMK|@oA`@@PVRKFL}@j@?VPXj@CMTTJ\\_@AUZC@fAf@PHUMQdAeA?|@f@?g@\\B`@fAc@PRYZDPd@HVa@NFEPZCr@ZvAq@Xl@j@Xj@EL]h@@HSUWLKz@`@JW\\?h@`@Tm@d@WJbAz@c@LUYMXOh@RLQRH[l@|@ILe@KgANAt@nAAS`@N@y@^_@?z@TFn@u@PZj@ILVh@o@b@`@Hg@TANcAXT@x@p@PG}@R@f@f@NYLB?t@f@sA[[d@e@]o@Em@v@@r@ZP`AXIPk@b@G@L_@NAXT|AR@DSZDn@]Ag@m@{@r@kAf@Yo@lBh@`BL?POEQd@AVg@R?NSTTNULD|@cCBQMCYPHYh@@?n@r@UEYTOo@s@?c@]G]b@KKnAuA\\Ie@{ABe@s@o@BOz@\\@[}@kBKk@NIZ^Eh@d@PXYZdABt@a@z@p@fCdAgBTR?Nc@JKt@JFe@Xj@tALYVC@^RHMFb@ZA^LSJVL[Zx@\\a@@[`A[L\\|@EVTdBBdAy@NTSr@xAZRKBWL@Hh@RFSHDJl@N?d@n@JJKK[VIBJXS@\\]\\ZBHfAv@]@Wb@F[n@jApARe@`@Rz@MLDGJ]DRZv@s@Gt@d@]@\\jAv@Jx@XBMMBq@Zr@BUR^XKR^tAh@FGaAy@@MfAj@kAsBf@f@v@LKN`@L?|@z@@`@^x@IUNb@ZAg@`@l@f@@DQSUb@KDZ`@BLaAs@y@v@L`@ZQtAd@@VY\\qAU]d@NXSQcC_@EVUXDAhBv@Z[NKf@`ACWNn@jAFW[o@JWD`@\\Xb@s@d@Lc@LQl@^IR_@@NVEORT?FV`AEd@R@S\\O_@W`@Da@e@b@Ef@x@Gi@{AyA`@IV[NJOZl@\\bBMf@a@MZXPfAEg@yAsA{@DQj@l@J]r@pA\\YM|@b@XVAHk@?x@H?ZeF^Jr@K{Ac@B[[a@_@AUTa@WQP_@e@g@MgBQo@PE]z@YFe@^?NORiA]y@l@f@n@_AXFPPeAvBA`@n@LFKOMx@g@Kz@vA\\ZI@SLVa@RDN`@Lz@dA`@G[WVCKMHOZl@b@U@k@a@u@RYv@vAKz@JR[x@VXRUr@~@H_@Xn@f@{@|@^_@i@c@ATSKYr@j@@SUOd@KCc@XJQx@^n@B]Z[C[r@JAUt@Gs@yANiAO[ZRCXb@zATIC[l@d@m@{@hAd@OqAc@MZIEm@Z?Dl@Rg@X^\\MKn@NHF_@\\^POC}Af@DLt@Ro@PCHr@{@tBDHV_@NRZCDn@^ZERSOHh@b@S@Wf@`@^QOh@NDd@y@Rr@Yh@x@k@n@b@F[d@JYmABMTl@LMAmASe@TEnAv@So@Re@RTXeAM[LAZX^dBPBPk@TLVfA_@x@n@IOh@N~@O\\V^QZ~AxBr@J_@zAXp@^A@[^BSWBg@RA\\i@dA@t@Uv@oAGQz@]p@ZSj@VRDf@}@`BNhAa@CAWc@Iq@x@IfAZb@x@BF`@RADi@TP`@SI`@]LA\\f@hAh@JNf@IT\\Zf@WQGHQZN`A_BFcAd@oAYcAJQZTx@KHZi@ZSrBeApB\\p@JKDLGPc@L`@\\h@HEa@PJFIGa@RNOq@T`@d@k@?nAX?F[UsBVTEd@Xl@UhAp@SJOUc@WmCv@xCFmAUiA^ZP[OhBDlCZqBSe@Zi@[_CNIZTz@G`@v@QlATJRe@Jf@g@TF|Ah@h@Ll@r@MCuC^oAIpDP`B\\g@Bg@RXRe@Qm@FORAHPe@mCHGd@|@^GSn@Pz@aAjA?`@SPn@f@^K@]Zb@TK@h@`@OXs@IYt@p@dAaBO_@i@DVa@u@G@It@Qh@Z^k@LVc@t@p@LCy@x@jBKkATP@Zh@EYSUu@RBd@n@dAqBCi@JK\\l@q@vAO|@Pn@OQ[HYdBXz@XLTYEkAR|@RSIxAYEUXh@\\c@Xh@GN_@DmATKAgBZEXkA^ZQPKhARhB_An@Aj@QRn@JFl@dA\\Xb@b@Q@NXBb@SKl@jABGRaBAu@p@@RpA\\x@{@a@hATDQPpBZrAy@CiBr@AFHc@LBhBo@r@y@TBR~@QJt@PIHc@Cf@T]Xl@z@k@|@sAL_AZSKv@H\\]LGZoAhAd@XRh@]RX\\FSh@Td@S@LP@ZSC^TULiAlBuBsA|BKt@z@Q_@^[?S`@N~@l@m@N?TaApAkAaArBKr@SJHt@z@{AVBr@{Al@_@j@qAf@Os@zA_At@BNe@v@XHi@NMf@YDKX^ES\\VRIHTACo@PA`@d@Ed@vBy@hAcDPKRToAxBPVcAhABXSPNFj@[d@sAjBaCo@vAH\\_Af@u@~Bv@Vp@ErAyB@VkAzBGSsAVn@BZV~A}AARiAzA`AUn@q@FN[^\\@BgAPEF[L\\GdAZSl@qCc@kBe@s@b@\\p@`BNG`B{CM_AJAN`@LIDZe@l@]hAVx@\\BCLe@_@WGMJeAfDDLfAQNRb@Kh@JgAHMj@Oi@Q?}@t@PCC`@J?h@eAF\\ODG~@QA?Rj@?Mf@LDZo@x@Cq@t@@TNGKRPRRg@VRY`@JZ`@IxAgDWm@`@JhA}B|@i@a@]eBCFY]y@bAbAd@@Ww@Ba@r@pATa@Jj@f@Jp@g@rBx@X?H]aAcAb@Dj@h@RGg@qBc@IPMb@P^nACQZc@Y[CL?k@\\[RTD]}@@IO}BfAEQXEKMy@Ci@[y@?o@Y]F_Bw@jDt@dCHr@Z`Ao@bAJBOi@KRGgB_@mATS[gBi@b@[yBQs@k@_BGtASnAj@fBP~Aa@@e@Q@OS_Dg@x@GDUh@b@AUb@P~A[aAEm@]gBTm@Qt@A^W]c@HGv@f@d@Kn@^CS`Bl@k@k@ZUk@BOO@QLNXKC[eACz@c@v@h@@Wd@TWk@L]cEp@@Mr@IZ{@}Bj@?YoCDc@`@Ka@VOk@UC[NKN`@~@@\\P|B?r@]A]kAHA[r@g@tAl@RGRc@Ae@a@Ec@`@i@Iw@NWIl@G?UdAH`@[eDViCrAcAQuAPqAu@vBZ}@mCxAbBjBHbAKHYzAW]}@iAL{Ar@SCRc@c@FEU_@`@Bg@b@IY_@@m@mBKJ_@f@EdAVFw@XIE~AOV^b@Xc@Nf@p@E`@YD_@KO\\]JBOtA|@Cc@y@LMAw@P`@NECWJDHb@REDi@T@Zh@Du@^dAIc@`@PE}@Nh@Fo@V[MtAVNjAITWe@C`@UmABpAc@YWeAHK[l@a@a@J?M~@Wp@@_@w@h@CNc@h@IETNATu@XMES|@Ce@VCL\\BkB|@Yj@FXt@Mr@u@dAqB[M@M|@@r@i@A[i@BiAP?Xu@Cu@\\g@?AOp@k@?Q`@AHU^@AS\\EKCB]v@y@UAq@`@Sj@q@Jk@z@U]ZCKWsBIlA@jAg@G[aASx@BQy@SIm@LU_@yAd@BU~@]AQhCh@Bj@v@w@I[q@^@Ma@IpA]KELYe@Mb@A_AMRKt@HKWk@E}@l@MANSXMg@S_@j@WMn@cAIS`@]g@UvAMJMSKHMp@?e@M^g@yA`@]b@aElBfAeAw@VYM@StAMxDgBWACMVc@UMYHp@}Aa@JCYIB{@hB{BrAF]`@IjAcAWBGOh@Ss@o@w@NIZU_@[EtAM\\a@g@Ii@e@i@RIO]Ly@Si@d@O]r@i@jC?lAx@\\B@cAkCWh@W|@TN]sAo@QNL]w@Nc@l@{A@S^g@?f@}@i@O|@@k@a@}@O@Kd@CbCfAPW~@[BM]PCe@_@Iz@@x@c@E_@QC[l@Ai@{@\\j@e@Di@MI[Xa@lBAs@o@\\]UVSa@QTMr@Hl@eA_@Hi@Ok@RIh@m@Bj@w@`@Qg@a@r@LHa@^[R?FSQGc@NIM`@Uq@o@p@JFSW_@BmAi@}AsC_Am@LwA_@aAP@Kc@EHKbCCQUHMXZ`ADKa@cBg@uAQcC~@{@?Ta@pBOp@g@bB`@z@HHKc@KG[iASgBBDm@t@\\l@OP[KYP@Fe@u@RUc@VJD]i@]OTy@FOWWDmBpA|@_BfAKIy@VDBYb@UfAG]YoADZOtACA[QKs@DVe@g@@LSWa@QEuChD[Am@p@Lq@x@[~@{@KS`@Ih@s@?QsAWHKxAXBMm@SCOVAIMy@?AR_B`A_@?|AuA_@{@_@M@J_@ACbAcBpAVTy@OrB_BNiAp@M~@hAT@E{@d@g@{AMRSMuAaAf@J]j@OAM}@OyAbAMOkC`@xAo@hACj@k@[WCZ_@[GHc@w@[L@W^c@?u@W?i@r@Ep@I@Gk@M@eAz@G`@[@S^kBVUvA_@AKPw@JKb@|@`AqAq@E{@dCoAmD]?OlC?j@_@l@?nEgCNm@Ek@y@NO`AKw@F[`AOSYNUo@Lu@hAJd@M\\wAVIn@s@F`@m@GYo@@kA[k@ZL\\Up@Bm@[YKbBUf@OESTMI[HQWrA[NkBeBRbAg@I[k@E\\UC_@`@OEU{@B[fAo@FANIKZ]B]{@d@A|A~AbC@nEUf@Mw@UQPo@K}BaAmAiA?H]XMEa@sAWaAHdAe@nAPC]h@_AgAmBcAy@@a@aAoAuA@pAY_@_An@j@Lj@^AAX~@l@i@X?N|@v@d@AGh@RRb@@Fb@PGGWdBCn@c@H`@h@]HYiAa@s@COPKMJa@n@Q`Bb@p@CpAj@nBRl@Ob@n@`BEV]r@W[c@RAUYo@OGYu@Ok@eAK\\c@BIGPSSIBQiADGGl@C@Mc@a@@^UD@a@q@g@a@FOVuAO_Ad@i@BJXKHwAMsALCMf@EHWHR~AOf@WgA[ORSCDy@v@Vz@EGLXd@LIMA@]j@RhAg@{AAIy@ZXvA@EUm@CA[SO}AVL]]KZOKSUC@q@SKW`@YDJY_@a@oCOfB?d@QEQo@@w@YBMn@Cg@_@xBb@`@OoAQMKPMOc@}AL_D`A_BAUXRy@GMgBPaAb@}ApBSBI\\L`Bs@t@IOv@u@KQ_@^OSL[\\IIs@XWXeAv@i@pDkAF[hAnAjAMN[h@Dn@a@t@CQe@uAOx@IAYWBEUaBMg@WnDXQy@UGw@Ld@QDIQA_B\\jAk@]Ks@HBOaAo@~B`@EYl@U\\oAo@Bq@`@_A@zAc@Xm@_Bb@JSm@Gq@XAV[Mk@TDx@YlAR^m@@EUa@MeBb@K\\RlAMB_@wAaAF~CyApAPh@cAYk@i@@@W|@MGk@^^lCeA@SOEOR@q@yCz@AUjCm@KEDM^OQo@c@H_AhAj@w@SEb@]CQo@?oC|@uBXw@UwCb@mBpAYg@mBM_Bd@c@j@MA@e@{BH]t@IYQ?EvA}@t@i@xAQ?l@mBd@OB{A_@CkBb@aAnBKz@e@Zb@_Bl@k@Rq@c@DaAx@GMjCgAb@c@tASPSdCc@zBA~Ae@jC\\nFiAfDAbCu@XWTcAs@^h@k@gAOoCzAb@u@nAq@FSeAkAo@OmAJPOr@B_@UYDOYgAv@Mv@Xi@Ez@uAh@kAvCW?CS|@cBEK|AcBR_AEK[PQE`@]YQqAXQdAoA~@G`@[PWUXo@hAk@Pq@M_@Sl@u@v@_AVQYd@Q@YtAc@a@GCOm@BGj@QIcAjBGjAa@@TWCy@o@b@SOj@s@w@SnAEr@k@?a@`@q@IQrBoC@OU?Fk@S_@Ux@wAlBn@iBZKFaAYUYPUl@aA\\j@_@rAkBUMUHOQe@D}AlBK@X_A[FI^qArAmCbBC\\e@DaAj@Ct@sAjCBf@pAdCAf@mB|@e@d@c@lAWJDeAnAaA`Bk@HUeBqE_Av@y@PpEaEAgAnGeEHg@k@MjAIb@i@~Ac@FKWILWOBCSm@YeB_@eALsDtA\\a@cCf@v@_@e@Iq@VMr@a@`@]Br@mAeAx@Yf@@pB[BFhATVgBlBMMKPEtCTzBOj@WJa@xAWGc@Lv@i@Bg@b@g@HgAM}@yAj@_Cb@Ut@RPQd@Q?@aAf@w@`Ci@vAmAm@JAKf@i@?wASCAVi@|@YIw@f@_AFg@z@?XSJ[IZg@Yg@HKPFRwAx@?g@`@?`@^A\\_@TJHa@b@Db@m@IYUFY}AeA~@Dd@a@OA]_@Ul@m@z@E@o@XM^~@Dz@`AX^ODO[BX_@r@BTSMg@]@Yd@OI\\k@\\?v@kBSw@uAJHFo@x@}@P]^a@A?MpBu@v@gAz@[h@Fp@[`@u@xAa@xC?fBY\\SM[q@k@iAX\\_@w@P[M]YAy@MCgA`@XVNEWVVCc@h@S?Ty@_@@Fc@MASR?\\`@NSd@@e@q@RKZAk@^MEYe@TEa@qAxA@g@NAf@{@YQ_@Hc@ZJtDOFg@dBa@R]Ej@WfAeD[eDGOg@BIObAU]Uh@c@s@Ti@l@QrFOH@k@SWTWYm@XMQKUJSr@HnCQl@Dn@uClDEhELl@i@P]jAi@@d@]VwA[M`@m@S@IO\\aAGs@m@Hj@_@MQAm@PCKeAmA`CIe@TYKa@Zo@gAd@o@Ua@k@iAd@k@?PFMHW?BYhCo@j@m@Dq@ZIHdAa@h@b@z@lF}EbAc@?Uc@AGq@[Az@aAA|@`@IRq@YEHYkARGXm@?dC_BFq@p@KEMS?K]_@NIfAgAPWXe@OaAj@KEQ\\K]YNAId@a@BWK@mBrAFd@IIcAh@AXj@[GJT?A`@a@PUv@o@CXJ]\\SADSSFS|@g@GRLOJo@Wa@q@V`BSWc@DZ[c@o@cA\\WIg@JNe@hCYTs@cACS[c@PkAAz@GPUcAI}@}@MH]c@UFKOo@xAZJ\\[n@?IXII_A^ETRFMLDZz@j@Dx@UD[g@NWc@[OHNb@}@WJVl@NHXQDa@]KDUa@r@eAKiAO?m@|Aw@Ps@e@f@A`@m@COgAs@k@DBSrACBVf@JB_@rAYHcAa@MaA`@Mu@]DIVSc@}@a@u@ZAfAY]QB]l@_@FV_@I[hASNYAKOH@Qv@IMSs@Ek@o@]B]nB_@_@RKAk@\\g@c@Yc@Rs@IQhA]d@Y_Am@e@NqAg@Qu@v@e@BKQ^i@EWtC{@t@uAu@P_@ELl@i@LCOPOO]\\u@pBFFg@g@SVId@{@oK?a@|BUPe@WDg@gBIWY~BD\\q@IukVyOPu@_@a@c@|AXZcC_~Hd`JSrAFbAx@`@h@k@^p@lAwAv@D?]TEM]Vi@TERLI{@XZ?o@dAEYWVg@nGl@^k@JHUo@Vm@nAUH[h@a@zDgBj@Ip@JXSn@EFJYFBP`Bb@@[}BuAs@oAq@K}@i@u@ROb@]Du@~AsAZANyAG[`@kAP_A?US}@C}@JPRE^qAr@Tn@Sr@JD}@zAIv@iAn@_@I_AHaAudJ|~H@`@h@@NK@i@^S`@N{A`AJ\\~@XvDI~@i@uA}@e@q@LM|@F`ApB~BSh@W@i@e@gAONaASESIH_Ak@Fo@cC]?Rm@LLr@}BhABLi@ooD_tFWu@Q??Rb@dAQlAf@`AMHDXRHP[Nl@Lu@l@r@LqAXOiAe@pAFAaAKCAb@W~hOcjVfA}@hA]}R?KlA^v@fADBp@MDJJrBJbBWGa}JpzBaBiC`B`DvA|AkNex@gaVXJ?Tr@IXh@[t@vBfA[z@DtA]f@Vp@k@z@j@dAl@OZ^W`@VbAYf@MdAFfDIt@NZb@@NOf@TZxCKrCHzAp@Au@|@~@fDq@^Ql@^vA`@^n@CFY\\ILl@VsBjAg@|@iAf@QCYm@k@qA[Ob@OKBa@g@Qt@Jd@[Po@JTTEKl@\\NnA?h@_@\\gAxAe@`@D^s@?_@d@OAi@f@q@De@Q?^eA]]eASa@h@Db@_@CGm@s@SSNkC@}@fASAB[QDHQp@Sf@s@~DQ\\e@wGuBOWcBUq@ZFSf@OVm@CKQHMw@j@ZHh@hDh@n@a@j@Vb@z@nAVTSFJUH^Hd@@PSd@x@NUNJJMKm@b@g@B{BPu@aAe@oAlB@o@X}@uC_@DYcAsAYCYREQ\\k@_@q@SBa@[e@PsBUy@kAREv@v@j@MLa@ZLNOs@aDQMHYZFPg@X|@@hAj@j@B`@bB\\v@mBEQ]GGa@PqBGSTa@T`BO~@`@PHj@b@e@BmAVDd@n@QNOvA`@p@S\\]DUt@r@H@JZMKbAh@z@Ag@VF@n@d@a@Ul@bCEVTRc@HwAh@Wz@{A]QuAEa@]HK\\RbBCNk@pAa@Jw@b@e@UcA[@FQz@c@f@y@@Og@IyBbAk@INiA|@TNIQUfAo@_@u@I{@WECQlAAGt@dA|@PUF}AoW??~@Qo@KBq@jAK`Ay@~@@o@dAqD}R?UVAd@SGsAr@mEt@Mz@RdAI`@TIVJ?Tl@]b@AHv@aAvuHyxQd@dA~Cc@jAVZ[G]JQtBC~A_AXJnH{BO]_ASQw@s@KoAXu@]mBMeAg@[@cBx@kBTe@MwDEVp@\\Pm@v@@p@`@j@@h@h@EJN]RwAlcGyrRBRZDf@}@GQ`@Bn@_Af@BRn@}@hBPj@a@Ka@`@~@\\Dn@`@NfAo@D_@m@UFKt@N^sAEeAbCoFd@Dk@s@Je@LJLqA}AaEkCf@o@fAqBz@NhAInAS\\JXQd@_@ADZg@fADVZR{@L{@|~FezR?ZTLb@WQUb@FNW|Ae@FWa@AT[K{@p@wAjBs@\\u@~CuAU{@QGuDlAuCTmAnAeBpBMx@c@BBn@Z?LX`A@a@p@TRm@|lGwkSZMv@kBnAq@\\sAoBq@i@?{@y@qDvA{DzGBPN@fIeHLJW@uApBS@uAxBoC`BMb@S@h@ZnJeCQ|~EgyS[r@V^rGw@Du@rAcCuAqAmDOaCrBOorQjgQS?Yb@LFbA[NLTSc@SSajK_dQw@_@@P`A`A@b@XP?`@Zd@Dq@e@kBY`~SwsNf@E_BaAdAVHOqB_AWr@VlArAJK[_@ILCb@LKlhTqnPj@w@EYa@Hc@`AEd@QzeTwyPc@f@Lb@`@IOG^IBa@\\[EMMd_S}lSw@d@NNb@BXYRFIWKa`Kh_LWKCb@rA|@RGW{@W}cKzaKEVYKGHNXZBPa@^RLKDg@IJ[YI{kHvyJv@Z?ZrA\\u@y@OeiHznJMBNdAZPRGCUXKH[M~qWj{Cd@k@E[]SWJQ~@LRGvc@zaJC~@\\PXaAQkqJhnGo@A@Z`Ap@p@KJ]GUGH]UK}}BrqFNb@~ATMUXQ[QIk`CxiFXF~Aa@BQo@GWewAzjEu@r@EPL@p@o@Q?RUn@EKYb@cBi@XE`AWpwEzpCtA}@h@CXk@m@?ARRIGRq@C@N{@R[j@MjeFhwB[\\Bh@Vs@d@UJq@w@NKxtFxjB]NTPjA[JaAMIKb|CnEMZPLhAQRc@U]OfhFw_CDT\\}@?s@NW?k@QCk@xAMh~FovDWX^BS`@j@@f@e@Wm@SxmFsnDOmA]QBYQD@SIL^`A@~@`@HGrwD_vEd@SCi@aAPSztSmjNf@\\LIKQb@PNGyA_AM?M^DPOstBkmFENjAm@VyBk@t@R@e@~@QCUxcAenFD_@Y`@u@VQZBl@^JEc@ZS@a@T@Gz|RiwNg@p@b@ChAqAMfo@saHW@@N~@@\\EX_@iAAOzvQcuOMFFXe@@@Tf@f@ZIBc@Mfg@ejHUJA^bB^HYQg@WFKxgQywOg@`@XZbBZq@W^KM`[_sHk@OINP^d@Td@_@Qa@GzeQwxOw@H?t@d@COraQswOXc@K`Al@o@Bk@Q_@[BSd@UeYmkJ_@H@Jt@d@bAUYAC[WMJi@Y[g@f@UphO{vPNIJXUPZI\\uA_@YQFHRk@v@BNMpaRinTCb@lAF`@KJm@Si@UAKhaNakPRf@VBLOb@H_@k@Qom@ydLVhAG`ANFVs@d@QSk@a@R]{@MraKstPV^p@?TSBa@O[]C[~tOcwUIAGl@NUPF|@]@g@r@k@q@Ms@b@Kb@BJ`@EBPQwgAwvMCW]Ak@h@p@dATEj@oAAWw@v@O}gByyNi@M^\\D^\\L^g@Ek@OIGcsL``Ba@EAT`Gf@Me}DgtEQf@b@Nb@CXP\\i@SYKmyL_dSSR\\?hAW~BAmCYIagF}iOq@_@iAXnBf@RGMafBkvNK|@ZXNCN_@Cq@k@SQarAkwNEmASHKb@Sk@YNBZp@b@L^IkmBeeOUVHlAXwACUQkoKasSk@?APt@Ds@JRHn@DRUj@IIccBitTWF|@`E?t@Ho@Uey\\|oLaBUx@\\Rb@V?CSTEXZDn@JSQw@Kwg[fiKo@HQZbAA`@NDe@KimBigE?rA`@m@@}AGIMPOl`AmaF?h@RZ`@w@O]Gh@IGL{@Ox~@qwGI`@b@r@VOQWX_@AYe@ZU{~IyjL?PtA\\fAe@`BBg@o@[Dm@]]De@`@u@AKwSekJ`@bABQ\\RTIUq@IojAq|MA`@j@|@JIEu@KwgNe`U?YK?CtAz@D^YGmbMqvUg@x@?\\hBiCSutJtqJMTVJ@WVHDWb@WUS]BAVM{pUp_@MF`@lAt@DPPNIGe@GorUmk@_@`@Er@lBwAIrw@ekEc@NBL|@XHc@q@c{PwdTLZSIOb@Vj@GNtCX\\c@|B_@NF@p@h@JXQiAqAs@Ty@E|@IFKk@q@MJe@[U@Wc@y@^?T_A{h@ybMQQYTLj@VVf@LJIHPV@Yf@THPODl@P?F_@VGHdARYg@oAb@XIYJEOENIi@e@d@Ki@o@w@Pc@_AS@Kd@JTUfgXyxU^h@YiBDy@e@eAi@Gc@bATp@v@j@[DIRQt~SkvODTfA_@Af@LLTe@Aa@gAA_@JUr`TqyO\\]t@GHg@eCj@k@AuBr@Xd@nAQDWv@FO`mTd~O]l@tBtBh@}@fAw@A_@sA^aAe@Ov{SfzOgAZy@jAAj@pA`@v@Ml@sAU}@]eVnuNs@b@`Av@Hb@@_@HBf@lAFi@d@c@n@XPKBuC[I}ALWM]ydKt{KWd@b@JR|@AMh@SM]Ny@f@Yg@}BJgAg@c@OxAZxA{@|@QkfBhzLOd@Xf@jAMz@k@TsAg@SRReADOucH|xKiAr@\\VE|@j@L`Aq@VgBW{@UelJpaKq@D_@X~@VFr@RJj@YHa@UMe@Pg@[ScbIbgKe@YOhAnCv@H{@Ma@{@d@YSn@_@EIYy~JvuJ{@XzAx@n@bAz@?b@Z?bAd@OHs@SQUDg@iA_A{@UybJb{Ju@\\l@HhAdBpAh@NSgA[GYLIoA{@PMKdqVdlFKx@PXtAw@Bm@[IYkrIl{Jt@bA~@K?m@Y[NAGOw@o@FNYB?WSCJx@MawIhvJc@FQZKnBJl@~@x@dB_CQasIzpJz@PEo@LSUUY^GYs@H?TSukIvmJhAc@NYIKi@CYVoBCOZTt@`AEMs{H|mJWV?Zl@tAVHFcBWg@QufJbeJfAvBbAZj@h@v@N@]q@yAuAMs@q@a@guJt`JKC?R`Bn@Tb@p@J`@a@f@KdAn@Vs@m@y@aBi@yB`@T_@_@Mw@DTPYmoFvwJaAl@IXjAS^`@Gh@TBzCaCBe@e@}@Q?e@x@eADa@shIbiJJjAx@}@z@g@HHVc@\\ULL\\i@?]u@i@i@XSf@iAGAv@a@PLf@Wh{WjhD_@^PVjAq@j@BRm@bBs@V}AQc@q@A_Aj@eAxBOzbXd_DFf@b@AGN`A]b@kBq@Ti@OOfuWtfDs@bACTVExAgB`@O`A}Ad@gCQtwDdfJ[GG`@h@?h@a@l@`@BaAg@a@]x@SvcWrmD`AZ|@w@P?r@u@Jo@Io@iACyAx@i@hA_@seFbbJTl@@mBQqAq@cAe@v@Ej@Pf@GDGWCdANGGPb@LARb@_@]y|H`nIGTLN^@JMP\\ZWYQP]`@FVWZBGyAaANUx@YztD`{IGv@vAlAdAXJr@nAo@PLX[E{@{@E?y@o@a@uBWQvfYpkBWV?d@^p@f@Rj@]?i@_AkAY@k@gxEdmIQx@dDw@l@cBz@c@Xk@XAHe@JHDWNCWk@wAQa@WcARBl@x@f@El@{@N?RN?e@nBw@agIjiHGf@ZZ@h@XNOBNX]l@HZrAm@Ua@VS^\\S@Xh@Q?M\\p@AGg@NVJOn@Z?kA`@{@}Be@q@f@c@a@Og@OcrIhcHHZnCbAfAKq@qAgBw@c@JCx@K}iI`}G@VfAb@~Au@qAo@cAHWwuHbyGNLSHFb@Qn@NCbAx@l@e@n@E@eAy@yA_ADg@aHd}FFr@ZRWRD\\p@q@NRDOXLLKHRt@AXQBUUYuADCSc@@MPi@{@UgpCzrFm@j@tBAfBb@`CKJEi@a@p@Gy@KeAPcC]S_gChoFvAE|Bc@oAYy@Rj@_@{ABo@h@wAKwENSwbChkF~@c@KBOYRa@iD?oALw@^l@j@vBLUcfB`{Es@f@x@Mi@f@n@_@rAwBxAgAN]gAz@a@DYx@}@w_BnjE~AwBgAtAYNBYO?{A`AWd@LAt@g@f@Ec@Nw@fA_@Rd@s@[HiBzAIHJBn@Ya@VETx@K[Xf@QPk@QKj@CR]pAq@KKWu|ArdEGP`@CZ[]BBQQH\\g@k@AFVw@f@Sx@m@kxAbhEMVJLX@\\_@Vk@?e@RGDo@RMZaAC_@w@Z@m@MBxAeCIm@SKSLUhBw@v@BxCQnAg@a|A``E|@YF{@@RbACv@m@]e@a@GEeB]HSt@NFk@@C`Ao@H?Vg@`@KT`@B@VOfwEzvCUj@Rx@TDJw@z@}ADgAwAz@MbyEby@_@ZJv@z@i@TTb@KGaAYfaE~SGXv@TLf@~@HfB}An@@i@e@s@OBJM?s@c@mBr@SreBnC_@PDThAJjAiAXNb@C@g@eAMcAJQbtA{`@IDJVx@~@b@CFWOo@gAwAQFYx`IgbBSD`@x@h@i@Go@p@Gl@a@YBUUUTi@Ii@LK`@YpkFgpAh@a@n@Hm@}@WcAaAc@q@gA{A[Nz@Uz@v@n@@VvBdAOiSadA]v@fB@Fa@l@AKo@k@Wm@PYdYgqAB^QNgCBpDTNjBKuCg@kBU[WL`@DQJb@d@a@EuqAYrAv@Nf@UMKm@XV[`A@PMJy@m@\\\\m@EO~@CKYb@EsAS[sLusAe@gBKDTlBrAvFVNR}@Z]SCUg@S?@QP?EUSypA_yAJdBPXvCi@t@i@EwBUcAo@r@_AVOVYhjFkyBLD?f@l@Hl@U`@g@GsC}@w@k@XM\\DjAOXR`@m@rwFqbCDh@TLh@Nh@Cj@`@Do@k@QFi@ROo@k@b@OvAnAPIGc@e@i@LO]m@_AUB~@Og@{Ao@H~BWwGojBIg@`@c@Mg@St@WLBb@GJOKh@hB^WBa@WtqFelCm@[Ef@jClDb@PPl@`@?Ng@QeAgB_@n@CEa@QePisCUD?Zx@@K`@\\l@LBdAy@k@c@g@b_GcrDQTj@r@j@O_@^Dp@j@?_@FUd@bAC@kBLUm@y@?eAg@Gk@hATCb@w@JBEVw@f{FqzDYTTRXe@T@Ql@W@LNt@BDS\\JkATL\\bAOJa@OCr@e@NFZ]m@s@i@HNFELq@c@LRUNs@UHZSz|DomEw@ANN`AEPyAVEYc@_@Bm@fAC\\cAptD_qEAb@z@`@j@[Lu@VLXGCLVFd@GHa@Wk@B]HTNCA^PRV_@UeBg@a@sA^[`A^B`@f@YHYQMPSEUNDPo@C^\\OXC[[fwDk{EHM]DWSEHTVe@TSp@ZLKW\\a@JCCRTCSeeDetF}@G_@DKPp@ZRUNDQCDRd@C[rbAceFXBDe@RFP]?]c@FGWZQDwAKKo@pBF\\LAKizCiyFk@VHp@j@o@JHB]e@dtCe|FJt@X[Mj@VCSd@PPAl@\\OBRLEH_@MeBO?I^CgAQ_@GNa@EWdsCs{FVI[}Ac@c@Pj@MAWg@SNJTKFp@~@E^]|zEa~G`AqBHuBYKKXXRe@Be@d@FP^M]^Ej@l@@GT_@EKnwEmiHb@z@PgAl@[?aAwA|@[h_FgsHFq@e@Xu@QSv@a@ZTZZIAL`@HAi@D\\x@o@g@B_@{mCybIIh@RHFMV\\GPTFZ_@NJh@wAQHo@OHr@e@DCc@_@MQbYezH_@@hA[Hc@{As@Y?e@z@Hh@~@b@ShSccIb@M}DiAZDCKo@]GrALR|BZSWO}K_eJ^Bd@b@\\FgB}A}@n@p@t@^IO_IidJf@XHKSo@g@I}@u@UBEL]inDc|J[BJHlAHZh@OT]C\\XZa@LZd@u@Wk@_A[QBEVQxkN}jPHVj@CRXJm@YKNSCe@aA?Uw]wcKy@[KTv@X~AzAJBOYf@Fi@wAo@_@@j@Yg\\{eKbBx@m@aA^DqAeAXMXHm@s@Sv@TVY?HPWB_@__@w}La@HRXINTJGLKQGhAZDVYBX]RH`@fA~@u@iE[_@Uia@u~LMWe@VPbBNMXf@Hk@LVBW]s@WXU}eB_|N@^XGTZPw@Ln@\\ILsAa@}@s@IWHW_~Ai|Ny@Tb@VH\\|@@d@_Bv@y@KB@OWWy@bBOi@u@k~B}kO@nAhAxA]Dh@f@`@DHMDcBLbAbAm@YCCMVUYm@[[KPQSRW[DOp@DaAa@JD[g@Fv@u@u@EQdAYcaC}pOY^@Zb@bAt@H\\{@N??{@RQIu@]GOf@g@K_AcqCe_PQOG^Zh@l@Vr@AMZt@Xr@g@a@e@`@C\\ZLOEc@HASQSF@YoAX`A_A[]GP_@QMp@IQILe@[?j@VRWFE\\YGMs~KxaBcCFdJDl@_@Vq@o@x@m@RU{_EahEMRLVf@EVNtAm@@SYGGk@QG_ALYehHu`LCd@Td@\\s@l@Fd@SXy@o@k@c@Gy@|@BH^_@Gb@S}}D}hOUGDV`@h@VKBf@X?MiAN{@o@?Wb`D}fPp@rB~B\\VSf@DdCxA`@CEw@mEeAwAaBi@DWOM_dA{qRg@`@A`@J`AXVtAgBOc@Oa}AsjV@d@\\b@Ra@n@WZoA]Io@|@k@mKerUA^h@UTg@E]r@iAj@m@f@H|@uEp@wABeBy@V]d@@^c@t@Tb@g@dA@fAa@QWv@c@^SCMmmZhaB?c@SEDZM^sCbEdB_BWulVoJFRf@FbBy@RiB[i@Jr@WtAY?e@n@m@EM_@Yl{Du_Ul@tAd@Tc@{@_CkMo@w@s@\\GWb@QWwAg@[IpBvBpEOzcDaeVd@Q?Q_BcAm@}@k@AXtAnArAM}dNwcUg@Xk@bAl@f@d@WT}@Go@MugTxfROAb@|@`Bm@Za@{BR@\\ImcT~eRbA[\\J_@UsCp@Oi`T|dRFVvAMRNp@a@[_ACt@aB\\U|rXslUPbA\\Ah@m@g@o@MBDVSWeAKCXd@XKqj@idMWXR^Tg@b@MWUKdzSytNA[i@Q`@fAGhAh@c@O`}SscOpAz@rA?`@OsCmBOHDf@_@EGd|SubOLUYa@o@\\I~zSubO_@QAVpA^t@KIh~SkqOM?c@`AZ?t@e@I~|ScqOZ[~@@P_@G[K|_RfbLTLVMg@_@w@@Bj@GiUb_NOK{AFf@b@KaqI|dK[C?Jt@fAPBQ{@KgqInoI]VDf@\\FBY^WOy`HziIZB?Oi@s@WLE\\JELb@Ig`IbxHYH?V\\t@N}@G{tI`lHOAAl@hA]IckCnxFs@FBXbAHHa@GvOgeAf@n@d@KQa@M`Wg|ALDVe@JiAQC?XYJa@|P_cC\\f@r@P`@u@b@AAIQOBS}@]VEOu@oAMq@{@FzANOLJQ`ASsXsgD@t@PORt@XP\\KFm@WA\\G?]YoYmlD?zAj@Xd@?RS^`@XQ@\\V_Au@}@_AUAk@_@?OuvBwoEh@_@s@EgAZj@EIVSCHPWbbA_lEOd@LlAh@RNo@CcAGQUFTk@Qc@Fc@e@lAi@x`AuxEMj@XTC{@LLLSLFV`AAJWUFz@VPHsAe@}@ZC@ORHMu@S@Ne@WCS`~@k{E?r@b@b@XEOC@S\\DXqB[y@q@d@ItsSkhNv@?Q]l@NiAi@OvzSqpNbBJu@u@hAf@t@YEi@gCMk@|@Wz{@caFQFDv@V`@Kh@\\G\\RHy@\\@Pa@e@EIi@OqjDwmFB]SLGz@NEFNZ{@GOIzqCoyFGXn@GCPZy@m@fkTodPQTR?bB_@a@[h@CVc@KIHUUCAQRCQu@cBz@GVNTYDMd@\\B?NJOLDE^M~bR}dOd@\\^I@`@|@c@gAGYSI{}FmgGA^^?f@SLc@I{oH{pKs@TDZdAW?WIk_@wkKCb@RXl@U_@}@S{_@spKAx@LQDTG^b@WOWJ[[MGTIazAgzN|@MA_@WCc@XGyfBumHf@F@_Aq@@QwvCodIZGJk@MKe@HE]It@j@BQDOqjHmeLQCDJr@f@l@AHOGYa@PGqoM{nUfBH^w@q@ZOkuVyQQH\\Z\\g@`@?TUg@FK[Qi}QbwPa@RnAPb@o@QYWJXPGLk@SUg\\x{M[ZBJzBz@DOc@i@AYc@FB]Yg@e@PIo_BpuLy@`@r@Tv@O@YQkwIljKmA`@Md@Hb@jA@_@MOYRs@f@C[mmKj{JMf@TPJCKOh@EGI^FKg@_@a@O@Z^OBSWKysIjdKNAAe@Y]uAx@Nv@M{k@vbLe@d@Lj@p@SZg@OY]LM{eIh~Jw@`A^l@h@y@ASZS@QYqvJpvJMmAZEXe@iATFF]\\OMKJEj@`@@BRXHOm_In{JMWc@GS|@JIF^^QVNOw|HluJc@iAAb@i@TPz@n@l@Oy@Ja@UeiIjrJQXp@l@@_@PBIYHCQSJs@WCOP]ueH`lJC_@_@EOa@r@NUORI[@CO[EYd@QCTNFd@`@PYgiFzgJ_@LL@Wf@f@Hp@eA\\s@Wa@OLFTc@FN~@[?Mp`@feJSB`@xAPBj@yBKQy@NM{eHviIbAcAiBb@?Jm@Al@r@h@KMckHzeIRv@f@Tu@aCIIBJO?IorAjvHb@H\\QGi@eARQhc@hnHNJBj@XAMg@_@WA_@a@QGl@Mq{C`xF}@b@pFi@FH`@Wk@MLHIgiBjzEZe@oA\\k@fAx@YKehB~xETYT@j@c@h@y@mBjAI|`Fdq@m@AZx@lAGKWOvjAei@uAMJNl@BDNjCf@RMm@_@IpfA}i@_C@SJpCRTQMbW{kA]@SVNb@h@Al@WW]SeFsoAc@h@dARvA_BJa@qAfAU?@USh@QAUoe@{sA}@TEl@bBCdAbAn@Q]iA[J[MA]V_@G_h@gfB_@jAx@n@R}@Mf~Fi{Cg@?ANlAZL\\b@W@g@O~wFy}C^b@~@`@VGFNDYaAk@w@USncGejDCXh@Vr@SYQAYe@KGUMNLNInsFugD[p@Zl@^Bh@cASmgC}mD]HjAf@Cf@H^NA`@k@Oy@{@[CLKlxD_nE]Jh@rATmAWA\\E]~nDcyESSC^^?Xb@BO\\PEONCn@f@EUq@a@BYk@EX`@WvySykNJp@BU|@Bk@o@`A^^MaA_Ax@Vt@Uk@o@kBSMw}C{mFYc@e@DFp@j@JNM_@Kg@fqScjNEPVPp@@?wAND`@uAKb@HR|@d@l@BYiA^TLEV_B_BThAy@HoAOg@e@CSy`D_pFo@KQLPHKH`@DO@DL`@XLq@O}cCmlFUt@f@]Ih@TNRi@Eo@SWWqcDotFf@Lt@a@BSSMXYC[y@b@KTVBm@RFPWtbAg`GE~@h@f@Lg@Xl@C}AOGE\\IEFu@Qt@Mm@UlbAatGe@CmBr@l@RE]`@f@z@RN]KDKOr@O[~sEesHHc@Wa@GaAQQEdA]f@VHTMY\\@^XAJk@Dp@Yz\\krHYj@jAr@z@e@AQWKJc@c@CDHc@^Qq@Fa@YDGvVgwH[fArAJNg@c@n~PuyONd@VNOqAb@n@JYQo@HCR\\VIIyFU]_@?_@`@NdAU~@b@Xq@p@QxgP_iPQFTFbB_BI_@y@Kw@R[r@t@XIcV_{J\\xAz@WUaAe@Oy@`nNcqP?U\\n@ET\\I@N]JE`@p@TREKUh@RA]f@LY[Rc@Hr@p@AJi@RBA_@k@mAcAw@WLw@a@w@FUVAjDb@[U_aA}jMQP\\TOVx@L`@\\HOU[PCQiAm@WImfAotMc@d@|Ap@Bi@i@oAKcaAcxMKz@`@LjAaAKWu@VSg_C_yOs@Ef@l@v@Y_@Wn@GQK@SqAH`@HKaxBmkEVnATBLSKg@c@g@W_yB_wEXTGXJEE\\LFVy@SDGMLI_@g@q@@KoxImkNe@f@DRbAGb@YK_@Ia}AcxNQTXdBtA^WmAKjuHgxPi@d@\\z@~@c@FYEc@OzpGwiSLTZBl@|@ZU`@qA[He@QO`oEk}SVn@\\HjA_@Ok@_B_@YVZZKpkEe~SMDXHHn@b@IOuAYvrEagT?b@hCpAz@{@PmAeAcA]kAkAOu@nAdAXLXWMOHOsyIamLl@Ks@g@k@Gm@d@_@`AXBp@c@IqjMsoUa@PLHnBi@rBgBOy{S|aRPy@W}@J~@i@RAf@QAPNMolWot@_@d@HN|@@f@UAu@QKKc`UoDENZK|@}@Xq@KYQ_jC{hFY_@[Be@bAJZHS\\FCSl@O_@vnWwjVTCQ[PQWM[JASkE?IPJTp@GFTTCAPl@Lf@Qi@|oRxnPOVRh@CT\\T?j@dA^fA?b@NjAs@\\o@Xm@HkAU{@cBm@UgAsDzAQ?E[U@Pt@i@ngSdcPtBjArBSrAgJcAGk@d@wA?{@R_A@oA_@OUgAEIMqAb@s@?MNLTxAPvBx@Nv@fAfAe@niQbgP{@@WNO|@\\lBd@v@B~@fBrBrE?hBz@b@BvBw@MWm@NoAEkBi@mBcDoBgBw@eBYlaThfOCrAl@^At@T`@vAnANWE}@d@oEIWsAg@m@b@_@?]pzPh}Oi@h@j@j@Ft@f@`AlBXnAG`An@~@k@@U_@SY_Ac@_@iC]mALYxlRnhLRR`@?xAc@zBwBZ{@Gk@w@UaAnA{BXy@lAsAl@|@Bk@mvKr}JGr@NPHnBp@xB[DHZMLdAJb@h@t@pB\\Zd@MR[GyB~@s@u@q@GcAw@kAiCoBm@GM_@]jjVhuEWt@d@n@hFgAv@_At@_@x@kC_@c@o@R[j@B`@mAx@i@?O\\uAJu@yjFzpJxAe@TDHVf@Kd@cA]Dt@mABxAZXZWQcDGPKSi@h@_@]Do@MBPkAWCq@dBJl@Yb@_@Y@LkBvB@j@s@{}IxnIBl@LFWJ?j@c@`B^VIt@l@\\Fd@^?t@i@LFBWNDA[w@c@Kg@p@wAr@Qb@_@Ao@mBi@a@@e@b@KYaApmCtkIoAd@RlAbBnBx@rBlCzA|@yAtBUZmAIu@f@c@PE|@Td@p@P?T}@j@FTa@Em@yCkAm@m@cCmAuA[kDa@ULpA\\BZkAAN^h@NAd@y@f@m@Bc@~xBliISt@TSDx@b@@nDwBdBGOi@\\_@OY{CBe@OUp@Ua@CVw@p@AZJB]lgFez@YJd@f@v@Pt@n@fAFUk@d@LRWTyASgBqAMq@PURS`BuByz@_cAe@f@Pz@PCIQ^D]_@n@Ne@YNGzAP|@z@?V_@QB`@r@QK]`@X\\OBQZFKS^UOc@{@I\\g@ZDy@s@TI?SXFT]{@KS\\?[a@_@Fv@QIB[]|@g@@EWJ]ISh@Nd@o@x@j@QeAb@HGWyA]ML\\`@Wj@mBEUf@l@p@@ZQb@m@s\\ikARTUFPd@fBEnA`@hCyAzA_@@]i@EIQl@_AYg@qAMu@d@O^uBz@J_@i@QBi@gAfA?T_@\\kBsIgtA^@`@\\pB]f@WNABXZWd@?m@k@Te@v@KK~@TA@kAn@c@?sAh@KJO_@QdAw@w@R`Ay@_Ag@g@d@oDwA[NEYkBhAT@E^`@`@YJIQ{@YT[WCJk@KJEk@y@nBh@Xj@AFPS??Os@Nq@fAS|@POJPU~@NnAVn@mA`nFstCG`@V@LW\\d@e@CALz@Z`@KOMDMhBd@rAMPLb@k@Sa@UBM`@AQsA@c@SbADRWs@q@{@EC]z@JLi@dAo@YKFa@a@CIJ[Y}@PUlBmAXw@jADNs@{iBcxCb@l@KfA^rBZVQPXj@Kn@L~@^l@VvDR^N~DZ`B\\Tb@sEAqBiAeGs@a@w@cEAkAUYBaAe@s@MLIKgCbuFipDx@]RyA[DB]SQc@fA?s@_@D^s@Qm@}@bBU?PV[W[z@PuAW_@PIAi@{@e@q@rBLbBh@`A]ELj@KV^Ps@HTTa@?c@XEVeAOu@VPj@d@ZZANb@nAx@d@@@]]m@qAk@dACNu@C^l@r@Aw@TOHNdA@[_@b@DFa@SMZGRcAa@K]d@KDBM\\k@XACo@XJC]VRiBmdCojDY`@j@TA^PGAn@|@@F`BWLBxBO?BRy@@Kf@v@Tr@~@A\\Q?CZv@ZBTjAv@FLa@Ch@`@Bx@_@RXBHr@~@f@NGW{@B[[WEo@f@\\E}@TGRiA^UWmBh@{A?u@oAyBaAoCq@OWgA]Gg@lAKqA[GEZa@Y{CbxFm|DJBj@gBMXw@a@_@DN]i@GSNJSOIhAc@f@g@a@W}@Iz@AW_@XFHc@QeAm@BLYSWq@d@N@M`BKgAc@CSb@QMXk@Bs@{@c@kAGmDwAMtA^f@OVrAr@BRV@e@Z_AWJ`@h@TdAg@@|@|@T|@AeBDGl@PFSHf@Vr@Y_@l@^\\PK?RR?Lg@Bb@NODeA[]c@Ch@In@d@YjAJBGd@t@]LLSp@V??JXYTl@gBwkCsmFINVd@\\CDQAUc@Y`@HNl@Vu@Is@P?E^T@_@p@@\\^M?QNFq@p@KUKdAh@PC^Vk@XVPQNXjAaDO?ETC[YQJQSBDl@[n@SiBI\\KKZs@H\\f@_@e@q@Yf@]CUNHU]?q@^@Vk@?oD~vCwtFa@Wp@r@YGD^l@Be@\\^TQRZNNW?VNBOFJVSOTf@QIGd@l@^Oj@ZL?n@PK`@zBDSFDGQ\\W]_@FYK@m@sBG}@R?]s@`@\\Dc@TQSn@BJNO`@j@Xe@]OJYLXFQ`@DP_AYSc@V?M_@AA`@Ye@Sd@Qs@c@?\\W?QT@I]VIEu@RZEWx@Go@y@Wl@]@b@]c@]?Yi@RMi@d@fCQCl@hAaAYT[KIANUYS~@`@LW@ETa@v|EwtHk@wBk@^EbBq@p@\\\\g@PAV\\Bo@\\LnAN@b@}@d@sBh@WG]TBo@xyEmwH?]}@BKXVJ@l@Gc@i@?FN_@PXT_Ah@n@As@~@f@UWb@^JD\\JM?cBTMUj@Lf@`AaBeAwr@gfMPJKJhAlAGw@ROBl@TTOHPVdCfA@i@q@g@`@CWMJi@QGW\\C]QFh@w@c@Ka@NRc@c@UUj@@g@OKURRl@IB]]Ai@e@@s@[oDmaAkqMQJRzAGj@p@?~@d@JKh@nCRJJoB@t@VDO^VYBl@TFOBPp@P@R[|@HFOuAsBX]Cf@\\j@P?t@r@DLOHdAnA@u@s@mBUY]Af@G]Ot@YI]_@CBQ[GUVVg@SBDQ_A?l@UVw@ASq@Ie@ZZa@j@BPUBe@y@O\\UU_@JOKk@sAKK~@FtA^p@y@u@MVJfAn@n@@zAQSKiAk@k@[^T}@U[a@@j@u@@Ya@[YLLu@UZi@LGZ_@IP^UNsB}k@}mMF_@q@e@b@OYm@Qr@QFJIOe@Fa@QBEx@o@e@U\\Kq@PWMQU|@Iu@e@Zx@{BSk@QAGj@_@f@NXY_@GHJhAY_@QBDj@VFA\\i@V@t@~AvAfAEEKRGEYgBy@Fo@h@IHFYJBNRXHWNj@JEHLFc@Pj@Xa@LhAz@NBo@Wyv@wuMZ\\FcAa@aCaAw@OmAoA}@BjCvAhCf@R`@OOf@sConAqfNObAp@\\Ux@ZN[b@S?DLxCl@Gi@PBlAlBD\\QBV^ZAWs@HIvAb@NKGk@YHBSs@I@W_@g@b@Tp@GCQJCQOm@@OYHDJ_@JRREEQ^@AQcA?^[UGHG~@HK_@mBKg@Rf@e@_ASpAMTg@k@^DQ[A^a@KMeBv@~@iADg@O?s@hAIKPcAc@n@Yk@Qh@HnAYeAe@RRLFp@UJC[eA_vAirNYt@`@|@b@VBXYb@N\\l@?PRlBd@^_@ZABq@aACS^[o@ZHl@{@kCKxAMJ]K]a@LIVIk@]IMnAORQABuAj@q@@a@[HMOI`@g@rrNmfVk@j@Bj@SRVRWXFJxALDWp@B~B|AdASAi@cBcB?SmEEbAYPi@u@PQCs@e{AgxNMCGZd@b@`@tBfAh@^i@hBcABMk@?O[ZEB]u@YONKMVg@QBWYKZYOBh@c@\\Ge@YWWt@eC}rB}iO^LJ_@Bl@VRE_BUc@pA`@Ac@Z?@UiALEe@s@`@VeAe@TEe@e@RH^MLKYSn@?g@UCn@oAUQS^SE@Z[VCw@_@DJUWCj@YHKQKJI_@LD]g@b@OEReAKCq@n@XPWFJXR?D|@b@CIt@XHSFBVVIB`@\\EQVHJPIFZFWh@CJx@ZUA`@uBe~DqeEk@RGX^OHHULR@h@Y`@dBh@AIPTn@b@h@f@HBJWHJNVFZUTRPMFZPOhAz@JtDhArAb@w@OAY}A]AM_A~@Mn@w@z@EP_@]ATa@c@LEa@SAhB{B_@DIS_@?w@fA@y@_@y@i@^B{@MQ}@Qo@m@e@b@MMYD[c@s@CsAXa@d@y@ynDymEh@L`AWFUuDo@JISAD]]YCk@WCc@FDZYZm@Ko@LgArBfARIb@NN`@GMc@PFb@rBh@Tn@QKUn@}Ah@[y@_wJgmQc@~BDTr@}BN?L`BG~@MIGHGnBb@lB^RA`@zArB`@GAVVPtCo@AUb@J^gAVCHg@TGtAkDFuCi@yB{A}@gJVQyvAw|NCx@LPx@WQSKHEg@P]SOaBeuLmySOr@a@TZND`A`ARCd@OHd@ChAp@j@e@IUHI~AOX\\n@@bA`@uADN^jFs@|@gAHPZ?J_@f@AEQoBa@d@QjBFBOc@MHy@\\[WYA{@]NeBCoA\\a@Co@d@OSo@E[Ts@GWUyC\\MUi@L_@d@w@ihJ_kSs@`BH`@UXm@JNf@|@s@v@@x@s@tAOPZ~@Dj@c@e@yA]Oc@Hb@[GOy@?kAf@nBWq@JLZmBFQSTFAYWAcAf_EqeTh@f@Hj@h@?JZd@PYo@f@Y@]j@U~AFtAu@YcAs@o@A_@g@u@GaA_@LcAEOnAg@C}@aAIhBx@XZQ?Lb@JMR[EZt@MjAo@JWi@k@Ji@ke[vbKJfAb@~@\\LXKbBsAd@K_@w@F]XFAOq@KDQOYLIVJNWPBEQg@OmD`BqDarJteL\\v@c@x@MMNzAR~@x@h@\\FRMfAAxBv@tCV~@f@rBNrAp@nCp@hEf@?uAPi@ZKhBJr@_@hAE@MlAVbAGjB^r@[|@Jv@GbBh@fA?v@e@S[Nk@Oy@JK@oBKa@WhA_@Ng@QVuBOe@]HKpAa@^wCOQ_@YEL]UMs@BSb@HZhAJBNwAVk@_@Y|Aw@FeGwByA@c@Yo@HES}@DGh@QDuEi@_A^kCmAmACVh@GVKSIRNNBx@Qf@q@DYIc@_Ay@Us@m@iAN{@yAWIBUkBidPhjJ]U@l@rFdHh@hB~@VLt@MrAgClAq@l@`A@b@Nv@z@pAMr@\\Nd@GdAH^h@RN^l@b@\\?EVtAbAxBj@d@jA[j@~@Rd@eAz@DpBr@rCKr@Sl@kAp@]?WjAaC_ARk@Gc@o@_@aB_A]eCCWM[oAj@iCoB?_Gs@{CmAgAmAc@C{BaBqAgBwA{@yDkxBlvJuAXt@f@BVIAl@hBvDjHGn@`@zBl@rAO`CmBv@GRJINVJSL`@Yj@UEJHMXi@JJn@[DGVj@LAVjAn@f@nBc@jBZR`Ae@NLhA_@fA^pC_AdAEfAaCvAsAnBu@bDRl@_@tAWjBuArAQ~BmAjAoAhB?Rc@h@[fEHz@iAr@Iz@sB[UMoDy@o@UFc@o@]BMMC{@SHk@xA{@h@mBu@Ds@_@k@iAHU[u@Mg@f@Oz@uAISLE`@kAj@cBR}CkAm@ReC@mBe@w@@uAe@aAgAwBa@aCj@{@[g@mA@UGh@_@DiAYsGlCp|HWVP`AXx@`@Rz@zASfBs@t@\\lBEVM?T`@Gd@n@tHIN\\nBUr@l@r@?lA`@f@NYb@FfBuAt@E`@`@~@u@h@MO^]Bj@bAQrALp@xBdB|Aq@`@PRf@AU\\GKi@VKLuAd@E?YLHJa@N?Bi@PCVm@i@eAd@eAUi@Je@u@}AH}CO@a@l@_@@h@Q]u@RP[oATi@f@MRLS?Rb@Zq@K_BTI_AWOe@Ps@IqBTa@d@S@gB^e@XiAr@RJEM]NETn@H[B[WMOk@h@a@y@eCB[RMI]KIKJAl@s@t@mCVs@U]e@m@Ue@Fg@]g@aA[Kw@iA{AYUoAg@QWVEd@EW?V_@DAUy@ZHPWX@b@Qo@e@C?NWD`@~AUQEVi@G_@Np@DJr@j@Fm@Pm@KPViAj@l@d@_@b@a@pCgDr\\pnGH]{AYh@g@JDSWNKf@H?a@gAk@GgA_@QBi@q@NMg@_Dm@m@}@mAHc@h@a@aADs@P[c@mAFcAq@KYXKjCZhDUt@WJNi@Yj@QpJHd@|AbC@xEd@lAb@EHVk@ECTx@j@Ct@f@P?b@YQPp@tA[Q[b@WGQZN?KbAK~AaAFYOi@o@Ia@e@xAQ@Yz@HEI^Gi@QD]s@OVS[KFKQ]XWdBZAe@PWm@EE_@u@c@\\o@X@`Ak@WIPGIOqGs_@{oA[Eg@r@r@n@r@rAGlBTK^aASw@PEAWd@i@t@wBWWWNg@]Tk@tBs@mB`@x@_Ak@Sf@EDo@`@XrBa@|@JIJ\\CJe@ODGQTF?[h@a@MWVEPPHW_Ag@ZwAh@Ga@g@Fa@n@i@v@MoAA~@w@j@OoAJ_ASRJc@^KGLW_@Dq@WIo@LYYHe@MO{@P[tAUNY_A\\cBNqA[Hz@LOXLc@`AFP\\?VXaAMKh@r@Pm@AWd@DXc@aAC_Aa@SGWVw@KO_@X_@rCJRZE\\v@YES]STLBWLOcAf@{DPOdAJGUoCwBg@Wg@?k@Vc@?eAl@r@fBq@rBAlAt@xAh@Gb@V~@`BOl@WRo@Fc@^O~@`@^hBZ\\`@Hj@Jc@^LOV_AFCTZZWj@FXx@Xl@a@VH@z@MDSW}A}tAepUP~@N`FjAbC@dB`Bh@|@OJ[O_@`@mAe@}@Gw@\\R@T?]b@SXXHl@xCx@n@b@n@GEg@X]CYy@m@JiBc@sBHi@QMJUp@GnBwAKo@uBsAaCMQ_@iAc@oB~@Jp@h@VAj@Uh@s@LaA~@}@@Og@e@Wm@{~@yvUh@?T^KgANWn@AGWWGHe@fBy@AQoBgA]DMgAm@?Sd@Ya@UA_@ZSa@m@tAo@xDpE~AK_p@siMLBh@y@SYmBT^t@GtmSkmRz@SYq@_A@MdkSolRLVx@]@SQQu@EKBa@hnRkgSb@RbAI`CP`@R|@SSg@Ud@EYOCSVQ_@q@E?Uu@B{Ak@g@l@Q`uRkiSNSEU^UKKiATaBe@i@n@bBb@Qxy@wqFPrDTBFRn@@fAeBe@GiAu@Uw@Shv@a~GYBJ|@`@JdAIHYi@@`@QSg@w@EMzr@caHCZ_@VrBlAQ]H}Am@c@c@rpQwvO]`A^MBg@t@c@?Ve@V^\\TU?c@^KUY`AEg@m@HK_AKkArBBNOjg@{lHe@IGJZ\\AZl@e@MCB_@S`RkwHc@j@BPx@L^M\\q@Ig@YHOb@Mu@g@tIa`IMBZXbBf@v@?tAj@d@?ZWT@Gg@m@q@{BEt@QFUwAUWRGYa@IMx@c@K]mNq{IINk@?ITJd@d@MLUf@DRi@CM_@?JUx@AGm@_A`@i@~}OijPn@Th@sB_@WGi@WIa@_Aa@_D_@aAYE_@ZHxBTBPdAn@GG~@Th@Ta@JZN@_@nA]o[{sJQ`@v@p@n@FOf@fAt@UyBUDIWPO{@_ADYj@RSwAu@v@K|fN_nP`AjA^@As@SGL[Q~eNmnP}@E_@ZZXb@Cf@t@V@VYc@MWp_Pm}U?d@K@Og@UFVf@KJ^Vt@EVc@Ki@WU[~vOkzUA[zDgCeAKk@l@SHFYw@h@GKU^LBcAfAG\\xAKa@wxBgeO]NCZpAFzAM\\k@IM_@XPm@QJIQKJO_@Up@As@_@n@g@?Swv@_{LJZ\\D|@@FWAWYAO]Md@k@PMg}@g}LLTt@Sb@Zl@K]W}AGImy@_mVN^t@b@|@_@Gc@Qn_IuxQMr@r@\\\\IJi@OY]CKTASIjhIadRs@{AWQwBdAdAd@KeOc~ILl@Xa@Z@@Sq@]",
  lakes: "y@cpB_qEh@x@hCPzAOZV`AcAr@IhAy@jAT|@OpEVn@U}Du@e@uAe@j@o@Hc@k@_AZc@UqCr@?oAeA`@cAIJm@c@[]x@@zB[Z_AHcCeeGmdHCaAyATHq@a@c@Pe@GqATm@cBCGe@a@WTu@]_C[o@]Tw@Fu@dAYEW]g@VOYeAn@sA|AAe@qCrAyHxA}@zAgBdAsAfC]F_@b@BxCr@St@DiAlBTh@e@xA?b@jApAj@Fd@Y`AE~AHx@\\TdAKZA|A]t@Jl@RRrAAbA\\`@K[{@h@{@Ju@p@[l@s@|AiCPILLr@yA`Ba@dAqD`CoBbFeB{Awx@meESOCPDl@`@f@@jBhA`CdEfBp@|Aj@C@cAr@CvDjE`@DEo@Z^nAVBu@gAiAs@}A?Sf@QNyA`@_@Sa@DsAa@xASBu@{Do@k@gBv@i@pAa@PQEhAsHQwAk@b@Ki@uDe@QHOf@c@IyAJMdAl@hCGPoDcvIieIy@hENp@t@fAn@~BY`@H`@pCG|A}@hA|@TDZW`@E`@DNn@RC^k@NcAQc@_@QmAKg@J~@l@y@f@{B_@m@RSSDcAd@gA|@aAtAy@dKkBlCsAr@q@cATc@EGc@ZmAd@k@bDcB\\oAz@q@d@Wv@Gh@gA[UaEdD[r@_Cp@SS^y@Hw@p@eA[K@UbByATg@_B~@cBxA{@|AqBtAOEEk@xA{AkCTm@kADgA`AuA~AmAxA?hBg@Tx@n@IrDmDDYKQwAb@wACwG|AGUoCbAeAlBc@vFQ^oAt@u@fAoDdD}AjAi@xdAsP@bAvEbEpFaBJSc@iAGyCe@?{@a@Eu@~@aBRoAkDqBMhDaA\\y@AC^\\p@BvAOZaBVaCqwKw|FbCj@BT_At@|@B`@On@gBZYjCAPNzFcC~@o@x@SpAAv@_CaBn@{@DMp@iAVa@l@e@Uf@{@{E?VoAx@Kb@_@?UWMr@yA^Nx@]r@Hl@l@Lz@PEPkAk@aBBc@t@cAqA_@s@k@a@`@aAA@]p@o@EGoAJm@_@DpAZh@tCVJ^wCt@}KzEuBAML@b@m@z@n@n@Bb@s@rClAq@Z?@R{@f@Mk|CimA\\g@cAiBi@qBs@XaD_@zErDOm{CqnA]f@JRtBrB`Ad@t@]K[mBs@Mi`PqfU`Ax@n@QPYSc@oBa@U\\SgoV~rIdDiBfCoGFs@QUmCrBwEtAc@j@i@fC^d@[wfWtgJMbAVrA`@Tv@BzCMr@k@h@kAJq@Mw@`@iAIs@U]kEfDSkyQnkMy@~HF^fAXRM`@yBPoBGwA_@s@YQ[y|FgjEWa@S^{B_@y@VmAz@g@t@Up@Pt@r@Dj@MdAcA~@ITHo@{tVtsE_AFq@`BwBxAMlAtA`BVfDz@NnAc@xBuCvCwFfCs@h@qA[eAB}@TW`Bn@Hi@WsAyCoA_Bh@u@fAaAhFo@Za@cw[mYKjAb@dBz@|ArAxAfDu@t@t@fBeE|@gEL{Bm@gAuBE_Br@Md@sAj@y@`AoBAs@k{ZqaPDmAe@eCc@Dk@OLg@p@w@JgAImAWg@c@GqBiBg@RNvCGvAWTa@IiAV@tANFLOZJpBtAv@lAb@nB`@\\kAosDiwNm@o@Ww@\\tBW`APbAC~@h@Z`@z@EV_Bt@K\\pBHXVq@t@Xn@T]RCV|@`AIZNPd@JOc@eAJ_@bBq@oA}AIw@g@gAo@y@OH_@Gr@eAC_@QOYp@YQOgAm@ogEaoJ?_C{AOk@JUfAY`@o@TwB{AkAES~@l@NPVQ\\gD`@QRf@Rz@EzBg@j@a@hAlABrA^[pBk@]q}FikEV`@z@}AtBkBnA_DvBsBLcAk@kAkAw@_Bc@mADk@p@aChJ?`@`ApC_@m}KpOEVr@D`@k@bDBvF}AlI}APa@a@W}AAeIl@UYl@qBSYi@v@sIhF]auNf}Gw@Rq@CgAx@B|Bh@`ApAGtCs@lAiAi@aE\\kC]C_Af@c@n@Cn@UsiFstG|Aa@DOGMk@Xw@Eg@c@@{@W@q@`Ab@f@[esF}nI]XMEDq@dAmBCUwDxDMt@Rd@VT^m@xA{@Xe@CKSqqFwiIRw@Sc@y@|@YS]PH|@n@Al@RRWM{cPqeUZD\\q@DgCo@@]XS|@KojN}cV_@LGv@Tb@`AKd@i@OkoNqdVbAIVSd@w@MYaAj@eAFSXKejN_eVv@\\f@Q{@mB[@MRw@}nHouJw@?qAg@]\\bAbA?TZFlBa@D\\wCrFe@pCD`@^uB|BsE|C{AdAkBx@o@PJFlARs@FcD]IaBR@VeBBMXoAbAAh@Yi}GgmJi@w@UBk@n@m@m@e@D{@|Aq@l@F\\h@X|B^|B_@|@mBS{`GesIVq@C[SMIiAc@HYz@^lBKfAjABg@_vFa|ICz@e@dAcB|BoBbB?P^LJnAT?KcCn@i@n@MdByA^k@jDNpEsEDyAoBhAaFvAk@_@QwjFqjLoBjCHNp@FtE}@LwBe@sAk@S_@Jc@u~Fg`LcAZc@l@EVLBxAm@fEY`@e@tAQjAc@f@k@m@gAyA{@[By@`AyAn@u@`B[VM{kGg|Hb@yA]IoAnA?f@\\NZIU_uHq{E^`@Dz@xFHLQq@yAw@w@WsB}Bx@o@]kAtCS|z@lxCRh@lBShEXtBdCL?SuAwBcCwCy@kC~@KbeG{hBqA^Mn@hA|BdBa@@i@[cfA}}DDjDc@j@DXpBlBbAvGhBzFd@LXoB_@iEoBuJs@kB_CcDOB{@}yTh~Ev@Qv@{@P@d@j@|@\\dBNvBl@Fk@YiBNg@W_AoBwAsE_Cg@w@HQp@JPYc@o@aDuBqA]i@H^`AvBlCPfBWbBqALg@f@v@pD`@Xc@ir@_yHZq@OGgCn@m@EgAjBbAQZb@_@pEFt@l@sABY]AEWb@{A~BwAd@y@e@Tu@_~EofHjBIPJeAl@Qn@b@PZi@rBiBhCaA_@kBMHDtAS@a@i@Dc@QAu@p@ESe@NGI@]r@KbAqAqBt@_@`@k@|B_A\\W{yAcnEd@`@hDtAN\\\\LvAIRq@`@WnAEAKsBg@mDLg@unEilIFXq@fBDHh@Ob@Ud@yAdByADMK@wA`Am@g@@c@rAaAEa@iATe@ATVi@VIVWumJuiHBaA[aAm@o@iAi@kACw@b@w@lBDPv@^rCr@zACOuvAeqL`CoApEu@d@s@Jo@eJbDiBjAOb@QioC`iC~@j@vBLDa@eFiByA}@kCoCw@`@Fj@]ozFemJLmAa@FQXsBLS\\d@ABJi@r@WrAjBw@Nq@POt@BLOWg_]gkPuApA@XZb@d@Zn@Fl@?p@[h@u@HoBkAe@yAPU_f[wuMdFFV\\@b@LBPGh@oAA[i@oAsA}@wCtBO{e[y|Q]^O`CHz@b@v@n@QNaDg@cBQyqJooIDgAu@eAQNUjBm@fAHZr@\\PI_@gpEqhLoAIbBtFpAp@fBXb@cA|@[kA?c@v@MAaBuAGo@qAaAFWt@o@YKQqxFgcNUUYNkCvC[d@@f@`A^r@aCp@o@k@gsF}xLM\\]HFRzAIj@JJUg@q@jBsB^YxBJCq@k@[DQb@MK]yAd@yAWMLBp@oAv@PhAQatXg~Nq@jA^lACf@PJ|Ao@BM}@sAGi@QmtWucMCtBd@d@p@P~@aBGKiABYs@YWWs~FimLoA`@S`AfAzAT?^m@]eAr@a@DUEcAUEAh@OshFoiEKdDN@xA}B@c@Ca@o@SWHY}b@ccII]_@Wi@M}@HATl@?Zb@QrAg@x@{@ZFTfCaB]ghUrsCRQP{@OKy@CsBRyAOcEz@}@j@Mf@p@`AfClAX?hCwCnAa@[yjZnrJL`@v@\\`HnAxDnBn@s@|@ALUKi@gAs@gD?mDc@oAsAq@W]wkK_kHg@?}@VYEk@R}@B[Q?z@q@ZFp@`BS|EcBzAq@HWOGK`Dh{BZPjCGvBkAnA{CIGSonDauG`B|@dBrBJf@NRNEk@wAuBkCqAk@MDMa|QnzM?`AXP`@Bl@s@Cs@a@KMkrQboLV`AXQXi@AqAUOUJiAgiZwkBFiA|@gC?kCt@cB?cA~@gB^iB{@o@d@Y@g@mB_ANk@w@YHiAY]_@dBbAr@`@tCuAbD^~@InBsA`D_BlA?nC]C[~@oAp@Dx@wAdDM~@NhBt@b@ZK^o@?{AnDmCcA{{ZwaD^IJyAlCsARrBdDJfAtBlBAbAeBy@mEsAZoA`Aj@iBwAC_@wBFIvCNNSUY{B_AkAbCoB^yBoA]wAfA]W}@La@mAkBQ`BCdDi@d@m@jCfApCDdBI}lZqtCfFuAeByAm@DcBhB{B{eN|eBfFa@Xe@AcA|@mAnC}@n@AT_@f@C^SfAhAa@eCLUV?Jn@NJXG^d@n@yAz@Cn@LQ~@HLl@}@d@Ql@BL`@RF\\It@{@^Rp@[H[e@]i@Km@?mAZo@EJ]]]Ru@GA_Bn@MMeCQMd@h@Z@hAg@Vu@u@AqC_@Ac@b@LXG^s@HoAnCu@ZyFvEcB`A}A^KL}JyyFe{HFh@QXaAf@CUQCk@d@Wn@Hh@zAbC`@vBx@\\?RlDe@`@d@@T_AIQLd@f@W|@h@RA\\dAfBILo@M_Ac@COYFwAfATl@lD`DjCn@n@eAYa@}ADGIbAo@zAFvAx@dBOCa@`@Sf@JLaBPYEOn@oCMg@o@hCk@EHsAS^]KW[@[[W?[nAs@F_@{B`AwBhCUg@WAPsDcAg@UiAmBQCa@n@KvAeAxAm@p@KrAPfAIbAcDt@mA~Ah@dA{@j@\\`Au@JSM@s@b@QEIu@cBp@UWj@cAj@sGNGPZ?l@ZCh@Yv@kAlAw@Ac@j@mCOUFSlAaC^QLV`A{@}B\\a@n@?b@qAfAMxAJ`A_BvAs@DMOqAh@f@{AAg@e@PI^QFg@]o@NwAs@r@nB_@|@@p@kArACVyDhAcCxA^PdAOrAs@[EHSzAa@\\ZHzBZ?HuAbAyBh@[n@VTj@AVWNDh@o@h@q@hAu@DBdBK`@k@@oAa@BOOMk@`@cACAu@Ws@Zo@q@TeAtA?l@PLY^iCmAw@EDo@b@i@j@aBC]p@qCSG]v@W@kB~@GIn@mAB_AUQg@P_BhBVn@DfAp@PDd@_@`@kCNOTTVxAEkJotEefIy@EZNGXt@PaArAB^[\\BHf@IPz@[t@c@D@VlAOh@qA@fDr@t@Gh@TSB_Ae@OE}@Ve@~@If@VA|@u@zAFZl@EJZKj@l@s@\\OHPc@~@H|@Ov@h@k@Ft@M`Aa@d@\\`@@Vp@XC\\a@RXl@@j@QLa@i@CxAa@|An@RMrAa@P^n@SjASRoDFw@f@KOJ[I}@_@aA@r@Uz@f@MDNe@xAa@`@^dC\\FC_Cn@s@\\I`@XhBeAPJ[l@`@zAi@j@AZP@h@m@X^VIYoAAaAVi@P^`@s@j@Wv@aBLq@Yg@q@W?e@Ne@xA{@L[i@B_@UKo@ZS^@BSgAk@As@]UGq@j@]d@?NWoAKIoAk@kABsATm@TJr@oA\\Ah@cAu@a@CcA[?J_@`@Y?iASe@h@{@~@e@r@ITh@@`A|@_@Um@P_Au@{AEZ_@`@u@\\Ie@]H_BtA?HZACNwDnCKb@ZBbBaALHHhBc@x@p@A\\d@U`Ay@t@_@SAi@OAQtAc@RZkCu@aA?We@GH}@jAwBqBjBmB|@DoApCuCmAf@XgBwAyAODNVDt@KRTBq@mjFqnKIKoBl@mAeAG{@cCg@_BH{@nAkCnAMXzAc@b@@x@a@p@gAj@Cl@LJf@|@Db@ZR~BdA`@Im@c@[HUjAO{@_pMhk@Dh@`DbBnFWdEbDOtAf@T`AhDl@|EChA~@x@LC@}Da@e@McBw@cCCo@hAmDeAg@wAGOw@gABq@q@mCc@qC}@Y{Aj@}BEQMCuBjCaFwmQo~EzDuIa@oAgAcA?}@h@yBbAkBw@cEx@gBxBsALa@[IqBjAc@EM[\\U`AkBA]g@z@_AVsCgAiAqAM}@eCs@[s@sAm@gEwEm@?c@SM[h@{@hAs@f@gA@}@y@fB{@b@e@i@M{AqA_@D`@x@b@[fAp@fAQn@NnAhBR@Zq@b@Gh@jAK`BV`@p@@VbHzH`@dCz@vBUr@@h@jAf@`A`BAfAo@n@cAKLtAc@dADbASTCn@Q\\tArAXz@Mt@aAz@oAVoAE{@r@yAUsAqByBqFUTx@hBA|An@lC[j@q@^y@Li@t@t@?jAe@b@B@`@kAvCk@p@uAQ}GcDWLFf@`DzA|@jA@t@Q|@r@n@fCfAd@UmD{AQi@NU~B@?SvCiBbAuCxA}@tDy@g@ixE}cHd@RnCiAd@^Mf@GDKUY\\CjAf@?rA_AHWOaARk@oAF]iAq@dBm@KSUi@`@}@{~Da_Hr@bA]ZJXp@Pp@`ADfBgA^l@Tt@t@i@`@}@Us@RKJPHGN{@bAl@]hGiANy@g@h@a@FKMQsAN_BaBiDTc@w@ECq@iAu@?z@}B_rDyuGOj@sA\\Ml@`AQdAu@f@G_CgCpAeBWMP[Qi@CaBJWu@MAe@y@eA^uAhCG`@sASMMv@aAFQQB{@[MD`A}AOP`@Mv@g@BSgAOJI~@gAKWUV[tAg@EIa@DiA\\X{AKGJg@QQU|@OGELL~BMp@i@p@lAq@\\?VNhC?Qx@nBlDUl@DfAi@BTTMLEdAo@azAkdKb@]n@b@RM?{A`@Y^Bd@m@`@TF[i@a@[?o@^UQFYj@i@@Wy@?mA~@Sl@NB?l@Gv@Wh@UizAgeK}@tAu@Ca@N{@jAl@Nn@SZL?d@XCdA}Ds@_fAehIn@i@b@l@LmAlByAs@XIKl@mABeAxBqCxGgA`BmBvC_Ba@UuBrAi@~@aAp@s@?oCr@cBAg@LaBrEBp@qA~BcAZe@~@Mgf@iaJg@k@}ArAJHxAKp@TLISozVpzIGpAl@p@b@Ff@e@rAKHa@U}A_Bn@o@_@Mi~DlaGk@[_BvCDXp@AzBo@vA_BIhOfwBrCH{@g@Ik@y@^QwrIi|Iz@c@j@qCC]SMu@L}@fCAn@Rd@S{}Jo}HpAmBFg@}CXkArCAbBXHNgAz@eAZGSc~F{_KpAA@_@k@@aB[KSXq@kBVUX?p@K}jFerMd@t@l@C~Ag@C_@yAYUsbGgeNK|Az@aAOkB`@QHa@CsBSJ[x@?n@_@z@e@go[wqJGu@qBkAe@f@T|@bA|@Hb@YfEk@b@eAeAgAv@PVHvA`@fApCn@`CeEFgAuA{AKyAOctXi~It@wI[ByAhBIdALhDXjANGS_WyzGQmABwAKSSJXxGUjCR?PeBr@o@",
  borders: "Iu~PjcNw@_BL{@yAsDn@e@i@osQ~yLn@HfASh@e@~BPhA|ADvGqAhEFdAYLm@a@y@A}@PIRfBjBj@nAH`Ee@\\gC{@cEoD_@EMmdQbkLmAc@iC_@o@w@ByB[[WROevQboLSiE^]`@mA^a@Fu@t@gAGwB]g}On~JVNlAGh@v@hAr@lBNXh@b@oA`Ae@zAb@j@AhDbCdBDp@KJSoAxpMjgRhBYAnDf@nABl@OjBFb@b@PfDMbIoA~@PbFpB`AG`AOzAoAbCJn@MrEkDzCeAbCYdKFGpAYr@d@xAzBbAlDxCr@z@l@tAbGG^Zd@~ApBnDrE`LrCpEzDpAfIzAbAh@bE|EtAhArKn@gBwhFqGJoAo@e@wAAs@XMGcAoA_AqB[yAwMaDcJw@gGBe@RuGKeBUqBpBaDk@u@LIhAODSGg@oBwAFc@Mm@s@kF?k@bAq@FOkAUa@}@m@_@y@UGo@^iB|B_@RaBkAcGuBs@IaBj@]z@iAXu@EW{AnB_EOoEYqAmAeDk@i@oA@s@cAyE}@EarQt|KrBjDFb@m@arQt|K}A_Et@O^]IsAu@{AuD{@GODK`AMJW_@{A{@_Aa@uAKuAlB}Cj@O|A@g@yBj@Y`ADJl@dEhAqAezEoiAi@HyAIcAa@_Dm@kAd@kCkBkAIAcCQ[{AG[YW{@m@k@k@Ie@m@o@z@Ar@c@HuAc@RwA\\WlA?FOKyB_@eB^cCEkBUsAkB_A_@k@MqBOQ{C[EeAq@iAJOfCHVQK{DJmBaB{dA`wAZi@fCyB|@DVQf@gAvBqAfCsCx@BnAgAnBeE`AuAy@eBGe@`@u@hBgAf@o@ReAr@oA?]WIWR}@|A}AyCu@g@wAQ_@SeBPe@kA}AU[{@e@Ie@a@c@N}@}AqAOkBk@aGiCCMl@_@Zi@a@a@aC^_@~@OBBr@[P{@HUe@c@i_G_xDlAHtBc@\\FxCjBb@CvA_@`DcCZg@`BEh@_@hAIxC}@?n@pAk@lGdEd@l@P?_@i_G_xDmAA]~@cDrAWtARdCM`ABzBiAe@UDUTWdAuAjBy@`@qBhF?jBm@uiDi}BeGeGcEsBwFMyASm@Wo@Bk@j@c@M_@e@oHW_DZgDs@yAkB}@g@_@BuBzCgGDi@LuFfC{BfBcAZeBF_DiiBc_N|Cd@wA~AIj@F|CR|@p@~@aBj@fAtB|HkAzADfCg@VHh@Zi@|Gz@xErEcB~ChEj@vF`@|@tAp@NfA_BnCa@rA@vAhHlOc@~Cb@r@pBpApDl@w@dHTbCDpHpB`I|CjIiD|Ae@pDAlAz@nCjHe@rAXhAl@n@v@tDtHQzAlArD_B~Fh@fAQnDDpBuAjGj@vN_EvCgApAw@nABv@dAxEzAFhAd@K`BsBlHQrAX`CFpDpA|Br@p@nATXVd@tCbA|A{@jG^nF\\rAl@\\`@M|@}Cn@Kh@Ld@rB`AJuAiiBc_NK]cAK{@NMe@h@oBu@}@eBOeH`I{@lB{E?[Vw@QmBoA]wAm@C{Br@aCXi@^m@@e@q@KgDWi@_Ae@_@cBz@{FHsGK_Bq@}Aa@aC{@]wBGiBuCg@_@i@GeA~@qC~AaG`AmBtCDjA|@vEKr@aAdAQ`aAddAYaCaA}AEoAzAg@`AgA`@u@Lu@GmAgAfaClQ]`CNb@E`@oAvBi@d@{Cm@e@n@W|@IvBUT{Ch@OPWhCc@]oBNu@PcAfA\\xA]l@d@nACX{B`@eBEaA_@a@qAcAm@UPr@vC[j@EnBoAL_Av@uAj@yBzCcDMOddAjq@L]~@M`AdAlAlCP`BqAtCx@zAmAkrUrbBbDKfDj@xA[zCKr@wFTK~ALzBfA~C_AdERBnCpAs@b@EtA\\fFnGPb@lA`@bAIAwAT_@dDOlCPvDAfAYR_@`D?jB`AlBOpAb@vB|A|GfBfDc@nDf@rHQbAp@jFn@^\\PhCYweFtcHZk@j@ErATVOp@oBbAq@bAwBJiBj@mBg@s@TsBSwCMwyEvhGH{BpAoDbB_AhAOlBwCZOg@}{RnyCyEOg@oAmDgAgDa@S_COYwAi@Y@m@p@y@CaCp@gAJSHHXQRk@N}Be@YFSd@OqdT~rCkE{BcFcEyCw@o@i@aDuA`@]cBsAQpXkuAa@VaAjC{CRoCn@c@^k@@mCi@}@Xe@vJnxQeHgCyFyI]gAAaAnBiM{BaEWOaC[s@{@o@oB{BoAi@u@aOiHWu@@k@~@eBA_F]yFsAo_Ut_C[\\w@ToAFGNz@x@GTqCEy@]c@?[V{Bd@Ib@bAfC?`@I\\uA|@oBx@oHVWl@GrCJRfCdAPl@y@GgBRgAb@y@@aF~@}@y@wB?[`Aj@`AC\\gEfAJ\\nAd@FPIRaATY\\}@bC]kmUnjDgCcCqAX{@rAOBe@m@sAVmACqBaC_AO]h@UbBqDh@G|@sE~Du@}cE`uCSWgCq@cARs@i@WeAk@Q}BCk@i@]gBg@WN_AWqB}AeBPg@Ea@gAgDDgA}@}AY{C}@{AJ_By@eAqAyCoB{@eAEaCyDy@_~Crz@}@@[vAgBOm@iBcByAaCzCuAPSxAHz@YF}@c@wAVQqAYk@iBmAoCYcAHk@\\i@Dk@G[Yc@kAwC_@gDKwCd@q@\\k@hA{HdAaA~mGsuBzAb@bAxBhApAhBX~@UVJE\\y@|@HNlEv@RPEb@uAnC?|@qAn@[l@aB\\WTQGkBeAJ{@cBiASDq@rABt@Qt@{@h@GRVzA}BZy@Si@NwA_~Crz@VyAfCqB^gBZQ`BKVNfDyATb@z@\\p@YfAkA^KXa@aAe@Ia@VaAnAl@lAN~C}A|C[BJqA`C?RnAr@rAvAVA~DyE|@SJYc@w@g@Q]cArAaAvCr@b@q@~Bs@vEo@n@{@LaAvCe@ApBn@Vn@Dc@muEzeI{A\\u@?WY[mBq@KBa@~@qBy@gAcCo@]a@S_Di@oC{Aw@e@wBB_@~@_B@aAIy}EnpANqCgAuBYmDw@}Ds@{dA`wAiBz@g@lAsANgBCc@c@_@KwBNE_Ai@eASYy@?Q_EIOk@?y@h@uA]iFrAgAIoCtAuDA{@{@e@?gBl@eBPq@xAg@izTbdGw@k@kAyC]}BQQuBIuAqAwH[kBa@eBo@qA_CcAUcAPY`@o@|Bs@h@WEiCiGqA]]Fq@wrB~hCyAiBm@]gAIOiBFMXARcAWm@ToBk@G}@k@WqAZ}@|B]FOgAgAUCyBr@UOoCY^oBUy@Ay@]g@uAtx@rfDaAh@{BWcCs@yCt@_CoAuA}BXuAIKsA}@wAyA_@?QpDoBxBkB^XfAaAdAIp@]\\k@MMYV{B{CoFEgD[QiAL_@tB]d@cAHuC_Aa@D_AlBu@?IMTaBj@iB]gBaASm@p@aBLC}@Vg@_@qDQsGtmCVwAf@QdBjBZHrA]fAm@R}@~Cm@cA}iVblF^{@@gAhA[rBSh@gBt@eAIy@\\QxDa@hAZPQH}BKqBPaBOwARK|APz@mCjAgBd@sB`Bq@d@g@^eCvA]xAqBs@u@cCy@We@l@{EMgA[s@aDb@SIQezEoiAp@mDr@i@pBs@dAGRc@dAYb@@Td@oApm@qc@LzFrA~EJpAJNlCGTLLlA[z@m@TgA?a@x@JdBXr@lChBDf@k@|@b@p@zBj@r@Ed@ZdBw@zB~@@b@gApB?`@q@dBA`@TrAx@pBAd@]NBNnBvAf@EDJQh@}@`@Sh@d@fCE|FhhCQk@p@qCeAlq@xbFBuAoBqCQk@TiAjDZ`@IzEgCf@q@Lq@M_@\\kAoAoC]GOWRcB^]vAWd@c@X{A`@i@@k@i@U}AJyAaA}@Sm@{BEQrAyAjAyCl@e@F[IaAuAk@s@o@qB}zDspNhCrCSToAO[NKz@X|EIh@qChFuFp@{A|A}EnDQhBhB`MRxBMbAeFhGkCbEaCdCiD~GId@dAd@n@p@s@b@DzA_@rBNtAORcACUp@E^p@lAK|@cA|Ai@ZqB@q@~AVvAs@zAk@x@_Cf@cAv@m@vCp@xE~@pA_FrCsJ`DeElD]v@DhHLtApCvJbEvQnBnGzFlLhDxJHjAYefEajOcAnCA|@fAZ~Cm@]lA?bBNj@f@f@rBzA?xDNn@f@d@a@eyVdnAB|F\\jAdBtCLdG`@^fD`AjCTj@GvA}Az@]hBMlFcBh@Bv@~@l@m@dANi@krUrbBTrCp@n@QfA]Za@EaAz@uF`@u@ZUtBXtAv@j@dEOdAbAfAPnC@ZMDm@lERzAVfBtEkAs{BjrCvBUn@p@OrALN`BFb@|@f@ZpDpATv@CZo@p@AdDLXfBf@hB`A@Lu@l@CLf@^@\\i@~Az@ZpAAbBe@`A`@`@G|AmAt@gATJz@~B`@VnDJz@W`@t@`@TdDc@Xa@_@}jDf}ClBh@`@AdAjBfBp@vIB`AYbAeAr@SjA?|@a@p@cAdEiCp@gApA}@rC{@W}cE`uCt@UjC@t@RlCAp@Rv@vApA`AnAVd@Ud@v@`A^Ks{BjrCzAsB?e@`@a@h@uBrBD_@wpJzhFxAD\\JLXzAPhAv@vDeBb@ClC~@dAlAfD|@RRVrBzAj@N\\Cp@QleAx_@aCnCf@j@Oh@s@LW^GvBnBdAd@~AOqdZlgLqAcH]kEKsMaBaCoEaCqAWyDEc@sGtmCoCLk@n@i@NcBCsAmCaAc@kDUuCDmF{AQPf@dAOh@sCjEw@ViLfAcEFaCVg@yeAnuCHr@dDfCHr@[h@k@EwA\\Ff@lAvA@XS\\w@GGNTrBIPwAh@gAbA]v@PRlAHo@pnDbzFh@yAxK{D`@b@V~ArFa@^[`DDvCoCzDA`BkCjBYrCuA`Ak@Be@t@p@v@UHSo@}@QoAb@]rCy@j@aAC]IpnDbzFs@c@cCn@Oj@Zl@UdiDh}FiCrAa@~@[DsBo@aHdBOm@UK_C]s@C{Cl@IpnDbzFLf@KbBw@@uBg@]weFtcHmFq@o@k@wBN{B}AoAwCg@[_BWYSsE?eA]iAo@AyBOSuAQUulFl{FjBh@`@`@PpARBrAw@t@JjDpBJrDNRvAEMk|F`wFhA[rBbA`B?bB~@jAb@d@?s@k|F`wFo@Uq@kBFw@d@]b@eAAmBTa@Ko@s@g@_BUwBsEIk@?g@rAk@hAmAtCaAj@q@ZeA~@sAX}@LgAMcCeBoAAiBk@o@OglGzoGLoFO{Bj@WdBsD\\UtCm@vD}CE}kDj{FC`@{@fAM}kDj{FxAW|BcAdEsB\\o@h@Gl@Tg@yqEboFmAe@GSVe@GYuAsAM}@f@_AGSiBeAe@fAqCr@{BfBMb@uBt@AfAuFb@x@dGr@|@g@bAMyqEboFnAd@Hf@xAFLXq@rADjAQgxDv~EWfAiClAqCdCqBh@kBHaFbBs@^Iv@aAiiBc_N_Bb@Q|@_Bt@qBhBgEtBoHpAaBlAq@bBm@CgAvAaAj@\\lAa@xC]bA?jCcBJ_@nA^zAWvAWp@_CrC]t@L~AOpBf@~AIvAo@jCmAj@{CtG?h@q@~BD|AS`cB`L`@bA|CjAf@EjA_Av@M~@`@TEVi@HmAs@leAx_@hCOZOZ}@cA{AAa@i@sAGa@NYdBm@bAqA|ANr@Sz@_AN_BNOp@r@t@?l@qAfAv@VAj@q@bAd@Et@PFnAa@w@`aAddAaAJi@j@SbAwApCUDk@g@YC}@XQ|@o@Ko@LqC[i@z@q@TaFr@kAb@AlAvDxEtAxHv@jBTnAKv@JtAb@rBFvAS|@[Je@|Gj{BjEcCrDH\\i@TKf@LzAeApAd@Rd@CVWHcA?BX~@TxCK|@XdBFfCIp@UG|GjbCq@iBIcAz@q@G|FhhCv@C@aBYwAiAtx@rfDd@qAhBiC_@_BRa@J{AlBWzA@`A\\v@p@FJ[|@n@p@fAb@p@@RGAy@oAs@UwAd@m@EY_AcC}CyBc@iDcC}@sE}FF[d@IJ]k@q@s@]q@@e@r@sA@o@Qo@oAgAe@cC~_KvmJCoJcAqBaFgEwBEeAsBfBOnBuGwAuEaEaCi@}@Q{@Tq@pAm@t@cECsBz@mAd@{By@AaFp@{@Mw@_AcAoBWeA`A}BAUSa@_DuAH{A{@qDImBC{AT{Bg@g@mAUiAqAaBy@wBg@wCkBFaAb@k@p@_@~A[YqDZcAv@ElAk@VJhB]dAk@b@NRp@j@PzADdAShBgAdCQLM|B^d@EZuAsAyA\\qB`@K~ETlC`AgB{dA`wAF~C`@h@ZPpBm@NNTvCR\\ZZjCv@jBbAn@f@\\p@?ZyB~CChA^jAqAPMd@N|CZB`Bw@NQEe@N]r@WvB^hAi@|AWHvAxGf@~DxAv@v@r@HJIxA\\b@Ct@}@Lm@lAAp@SbCAh@bD`@n@lA\\IiAnA[Bo@t@q@bC_Az@j@jA@[wrB~hC`Az@IrAJXtBSpAPp@h@~@ZfCA`El@lAbB|A|@Z`@lOmAe@}kDj{F_AoAD[z@uA^eDG[gBe@JuAW_BgBsBu@?a@j@]I?y@jAsBC[KMgAJeAUaCgxDv~Ea@q@[Ie@E[Ra@?SiAHu@vDqEc@]}A@}@OSWB]XUrCuB~Bu@Xo@CuCeA_DQmA@yAhASrD`A`AG`@Wd@_Bv@e@lBBbC[xAVxAIfA~@d@BrA_ATAzAn@pBYh@AZNv@IfCoAhAlAbDCdCdExAq@vA_BxAOf@LRTDpJ_B`AsBvBc@J{AfG}@jAgEjDwAnBcGnEkB^QRWxB_GpF?h@b@To@ipDjzDJ]GM_@@MOEi@f@mCg@Q?g@m@R{@Es@KCc@p@k@xCi@|@o@B{@]m@hA]Xc@Kq@rAwC]]?{@_@u~BnwAo@gDe@y@[SmDJqASiAq@oAkBkAi@QYAgBUgAmBqAWs@}AeBcC_@KwcCpgBd@Y|CgHDo@e@eBAi@y@wcCpgBeBBmEjCmAZcFSuI{@Y}@T_@Bi@Qw@cAu@kEm@qBo@m@aBc@MiDz@[QoEaD}@yEwA_@aCOyBPiAOeBu@g@EiAf@oAzA{@ZiE}Aw@isA|[gAwESmChAuDfBo@A{AdAyBNu@c@cA_@_DZWDuANc@z@u@Lg@YwC~@cBpCqBfAoAAq@Yk@s@k@c@gAOsA@kAjAmFfA}HE]SomFvzAVi@?]|@{@t@Lz@Ol@y@hBYlA{BfALy@{pJ~uDbBZbCBtBQfCsBrAn@p@YfAAtARlFmAnCr@rEhBzCfBvC|Ct@hBhA`AnB|@tE\\|MAzBr@nDLpGIdEPzDbAb@SJiAsAgB@Y`FiBq@}cE`uCuAjBuChA}AhB]WIDKfCSp@?n@MJ_DjBoANw@b@cCVk@`@CT\\l@Bd@d@ZS\\gB^ANDR`B^E\\iAglGzoG_DOo@_A{Bc@gCMuCyAuASQ_AyEe@}@g@SAcAtAaCr@i@i@cBDcBVyAn@mIuC}AC}B}ACm@TiAlAwBQs@y@[oCHaAj@}@L_AfDDj@f@RrBvBWzBYn@?jAlBpEh@\\ScmErwFjDtAd@e@P_BPI\\TfCpGz@|C_AtAEpDe@woHhdAaBQiAVw@d@iCpCkDzF}AfA_CrCoBjAiAtA{CtAiDjGQtBWl@H`HWrCeBnGh@v@qBjBg@omFvzA_BgAe@oAc@CgC|@wC_@iEL_@OkATkDgAy@@{EtCq@Os@]i@oA{CoBeK_Di@wB?sAiDyAm@cbFz|@WGkCZQi@bBoABoBrAmEU_AmCaHmHiNiCy@m@uBJkAl@wAn@m@EWu@i@HWfAo@`BsChCmCDkA|@cBY{jDmgByAF{Cc@}Ax@mDv@gBNyFg@k@hAqBbAGZ\\~FI|@aAlB{BglJcy@dA{ApA{@t@}DKObA{@Tw@Gy@~EkDa@sD}Bi@k@@gAp@wCa@oBsCCy@cB_BTeAPUfCo@h@u@FcArCa@~Dp@d@EAsBXqAzFkAlAaA`ByB~@OA}BtEqAPuBc@iC^gAhBcBHk@SeAh@sC`@WVJdB]nBoAvBQlCf@hAzAp@^t@jAtAcA@wAXo@zC_@ZD|AbBZCjAmAh@QhAT`@j@N@tA{@{EglJcy@yBJkA[aAqA?sCYi@e@KgDAo@SgBqBaAa@yAKmC{@yBn@kA~@cBbCmErBGx@xBlAG\\eA|@eA|C]HKVPz@uCc@eCLmD{AyAdBYF{@USLI~@cCbDMd@BdA_@v@aAr@c@Dm@r@q@@uAwB_CSiCdA[YiAMuAb@o@aBoD}BwAcBk@KyB`Ae@z@uAbAqFrAm@e@LmAG[YKaC^iBa@yDn@y@S_A_AiB`AwAW}Ev@q@QeA{@a@BSXBl@Wt@w@b@a@dBBp@l@zCvA|AcA|@qCCQTj@l@|@LVlAQhCwBE{AjCJ^GXgA@KVNjAI`E[~@Fl@f@RnGxBpCj@b@`@N|BXx@x@`AhAh@Z|@_@bC@tAKRm@?JdBc@bAe@qdT~rCY\\y@^_BZ_CpCSz@?hAZhB{@x@G`@aC|BJl@_BFuCQaDkBqABiCd@{C|@s@b@eAi_Q`zIs@MaCZOGEcBWi@y@q@XsCw@cAgBq@BYxBiCX}EMcBiEa@k@b@cATyFuAmL{KqDa@mEz@y@AiKuCgEiC}DcDoJcL_DqAsEu@{CyAyEcD_B{A}@uBo@Ak@XeAtAMexQ`sMU|Es@hAr@dTaAjFN|CY|JMosQ~yLu@~BEzBYbBiArDT|AKnDEurQ|qLPj@k@tE_@e~X`e@mAcJ{@gCmAsB}DeFoBsBeBkAiBMuH@qCRo@NmA~@eIzCoDt@iAQiEwEqBk_[zF}PqJIiBdBc@bF}G[gCBmCKu@]{@wCaCs@eAPyC^gAGsA}C{@e@DyAp@a@c@P_@~@Y~Be@dBCPOWwAyBcAQe@T}A_Gj@e@E_CiAc@DgB|@u@G}@UkEeDiBFUDiAjCGn@sBSqAPSP@Xd@T?d@_@j@s@Ra@^[rBq@n@sGW_@U_DoDyEwBe@i@?aAOi@oPuhUef@dLLr@Iz@}@C_ASSoBIy@]Wc@Ni@|LqHjJ}Dl@KvIjCdAhBbAMxB{A|@wCfAcAr@W|AJdCM|AsBr@qEEmDYuALmBZc@|Bc@r@c@`B}GNyC}@}D@y@dA}BBeBWgBi@c@aAAoBb@mIfDuAX}@EoBkDA{A|EaFfBoCn@e@{Ak@_CyI`@eDGaA_CcCSsAeBcDo@_MFu@mEo@iAH{@~@]BsBuAuAiGkA}A_AK{ClAq@?{@}@k@Yq@C}@g@kAwAm@UaC@mC|@cDQmC^gCj@yBz@{B`Ci@PSGEeAZw@bCuC|@]Hi@Qe@m@QyACgJh@qBKgAa@e@s@s@gD\\aCy@uFkAO}@}By@eAwAc@iBRuAAk@m@Yu@R_CEy@cBw@s@y@qAo@aC@eHnAuGwCs@@]z@SBaAuBCq@~@oEBm@O[_@GqC\\eAa@_BaAiBgCcAaDOwBnBoFX{AbAu@nCKfDzAh@OlGfBdB{@lACrBb@f@QJi@g@}AQkCOi@_A_A]yDJ{@f@c@bDaAnAy@\\y@f@uFyBmCwFgDCqA^c@v@IdCh@fA?xAfAtBr@j@Uf@cBSi@e@YSu@Hg@v@QZPf@pAlCl@R[FoBpB{C@cASy@yGgCOYHs@aDiDMuAiCsD?wAgAuA_AoCw@o@c@mAQ{BeAwBc@Go@e@cAaC{AUGi@dAaCQqABkAoAqAU{Bc@FsAgBaCsFoA_DYuAoB_EB_BqAoCToArAu@Ks@y@_BJgC[uCuDoDkB_AsCYuAu@WgBLwA{@mBmDf@aMrEyCzCg@fBm@JoB_AyAsC_@oBm@e@?g@h@}@Ki@}@AkCf@uBvA[CCwANUx@YLq@iBeBuCIo@_@g@aAKgANuAk@YgAnAAxDm@bBgAhAwATe@XOITmD_@sBcAsA_Ae@iBGA_@vAgBRgG{@{A@mBJmB~@_AD]s@yBIaJk@mBBgDOc@kAvA_BxCbA~AoBl@sADmUqDyBGwRdAoVpBIy|Pt`N{JbP}@tByCxDwI~Oe@i_G_xDH}B]{@EeAwA}@C[|@i@lCcFPi@PqCpBuFHo@M}AeAiDIsEm@a@Ig@_@e@vAmAIslEyrApHr@pOx@~Ml@xHFK}s[j_LtOjHzAm@pBsCnByAvSpFoC}iVblFaErFyBd@cAhCa@b@{@^_ASc@TeEnFoAa@}@?eAJqAp@g@EcBaAuC_AsA@CZtBdCBbAa@pBoCnAgAvAI~@dBvCjAlGEl@o@nB@f@zAf@Mf@ArBgBlAa@r@Kv@V~DaAJ}GnDo@o@k@E_@l@Cr@mASm@^sClBOl@HzAm@tASH}B{@y@IaDJoNfBiB_AiAH}DjDkATgGvCe@vJkCbIcFoByDfLkBIm@d@g@Je@Om@DqAr@?ZYb@q@l@eBPi@wu]j`AvDx@rB|@pBd@bBeBfBQ|CzBxAXvDjCd@zA]tAFTjKlGxAtBv@rBzA`HB~@g@rE`@vAnEjGdDdBUvJnxQbDbBwDvGaBfEgBrI[vDT`Ja@`Mm@~EfCjKC~AIduP~hTmH{i@mg@`J_i@rIqEoa@EvrMhqRu[f[k\\vZyAxpMjgRoDuZSSuAWeG_CeFqAsGcCq@ImBH}EqBmAW}J`C{@Qi@i@[gB[[iEr@cDNuDBgGYeC_AeBkAkEaF{Co@oJ{@}GkC{EJ]Kc@YIw@^m@`BaAJ]u@gCCcATuB]oAcBOeAV_CDoIy@yAiDc@OqI?qZjDCvrMhqR}@}HaAvJnxQbJmq@P]dOgKRgC`AiEfAsBZ]hFcCT_@LsAzB{HTcBOyEqDsCeAeCwEaC{AsC[uE[{A}@gBt@qDE{Ep@cC?{@sAsL^mA`Ac@@UwBaBw@oBqB}@NyAWuhJjnOpD~Hw@hFqBfFCtA`@jE`BvFOx@gBfEyAdGmC~HaLrsAa@izTbdGIj@~AnGtBtGvEpDd@nCMdBq@hDyCzDu@lCBnEU|BqCtLd@xITp@tCtBl_@`i@OevQboLqAGw@ViBvA{BGgCr@oIw@ea@ek@CurQ|qLoByAMseThcLeAmC|@kAbC~AvA{Bo@e@zLsSYe|QfoO_YcCc@UgFcJuAwI]i@kNmHm@kIcEgFjNcHrNmGqg@i]}A_DMqdZlgLnBxA~d@vMzs@iMvUkFhl@eEn[dEUuu]ctCjKzH~LlQf@^vVkChA_@dAy@p@Inv@dCz\\xj@ow@dvAK|jAfaAQ\\iBz@cBi@c@Dw@f@oCwoHhdAE_@cBkBa@D{Dm@q@cAg@DgAiAeDNs@`@}AN[NM^k@FkASc@LKz@UUWFc@h@Y}@qCGyBxB_@F{@u@SBy@z@a@xAKhBFvBO`@UVuBh@g@`@eBVUhADt@K^e@\\WdAgBn@gBR}@nA_@bDsC`ATn@dC|@dA}@\\Ah@x@d@@bAW`@Xx@KLfAXPj@yBVB~AvAHb@Or@U|@}@vAFtBh@lAx@r@KjAdBdE_@lACp@lBj@p@x@SwtGsuCr@Vr@`AtAlDDfB`CZ`CFl@Zf@fBdB|@Yu~IpiCuAfA{AZgE@MSNI@e@gAAiAm@cBgBgBk@mBNkBhAk@m~EduDiBNq@V_@b@cANkBCoAZs@|@_A[mAsBwAi@aB^u@^M\\PNr@@d@XXr@Cn@]l@kB~@Uf@Gpr@fcFLQLBJ\\s@pkGfrOe@IFqCUw@qC_BVmAdD}C~@qA`@uAHoDh@gBX{B_AqEb@kC?y@g@sDIaDf@qDu@oA?YbAmBu@}AAYxEcFb@{@JcA[u}L~zAUu@P_AyAQyCh@_ACs@]uAFqA|@gCy@uAp@_@tAeBT]MQazNnsAw@`DElAXt@g@V@^v@l@eBzB_@|@a@whFqGr@oAJqA[}AT{@@qCf@q@nF}ANWGo@oAoDmEmDUg@B{@vAeHxEoKrB_HGmpVfrDc@KiAsAkBq@O{mUxjDaFpCaAZqA`A_D`@iC|@eAAkJ_Bw@gwVtmDe@SwAgHeAeAy@cEmB_FuB{Ew@eA}@a@qHvBTv@t@jAIbAg@p@sBFi@x@Ln@~AdBNz@MV]PqCLaAn@e@FmAQmDpA_@E{BmB",
  rivers: "_@cxRdfIaFgCyEy@}GYoDVcAdAmBx@aFfAAR_BF_CrCs@LcB|A{GzBq@~Ag@JIidR~pHo@fAcE`BQ`ANhC_@ev]w{@|@Rv@UbLQdD[dCcA~AHj@a@tC[hFbArIIx@kAlBe@Pe@zAw@fE{ECcr[qlA@?Oar[qlArC}Cq@aB@{@h@_A|EsBa@kC}AoDQar[qlApBy@xCkF~@OxDx@pAUz@yAbBkArEwAIytIrqDiGoGiAaCh@_Dh@w@Oc|JhgCjBiAlBOfBj@lDtCfA@CbAsAZIcmJrmCeCd@qACoBfAgDDCcmJrmCgNgBWe~NbuO`BaCCuA{@aBEkBbAkECy@yAmEu@cAq@Ss@{AiAwF{CwdC|eBoDhCqDtAcFSuNkBaAZSz@LlEn@lBVbEa@v@g@tF[r@p@pCy@pGTlBbA`CkDlHJp@cB`A\\l@Cz@}@n@uBd@kGDoAQS[yBx@cCLm@f@k@`Do@b@kCJ[hAo@d@oB_@gGqCiBNqAz@oDJoAZs@|@_A[mAsBwAi@aB^cA|@jBj@TbB]l@kB~@I`@mFnBAXrAfBKhAc@R{DcAgSU{Bs@}M@uE]oB}@wGiI{CgBcJ}CoEU{FoDsA}ASkAdBeE|ByABcO]y@gAs@uAfA{AZgE@wAehI{zDA\\aBRw@p@Q|BXpEm@lDZv@Qf@|EzB\\v@UtAiAtBEjAdBrA\\|ArGtEfAbBHtAbDd@XlAjAh@Tf@pGcD~AyAnBa@hIA|@g@pAgBfE|@jF[bBNtAl@bAAvC{EdA_AV_AbFmCPc@rI|@lHeCrC]lAcA^aAe@yvRdzFeGm@O`@iC~@Q|@m@CeAvCeCJeJ}BeCQyHaCsBMsAlBO`Ag@T_AWaETuAp@_BvBQqiJogDs@XKv@w@ZNlC~@b@?t@u@tDWtIE_gLdsAsFuE{FwCWkiMhc@VsB|@qAg@oAHi@bBuClBg@pALjGm@pM{BbFg@bBDCacKhHzGcBK{wJGdBp@fBInCs@hD{B`CaFaAgmJmlC~ECxAlBn@`F|@R`Bc@jBVrDzBtKpE`@v@dAn@Lh@J`D}C~Ib@ZU~DsClHb@t@SrBn@Hj@nAUrAy@tBmCrC_BzC_Cx@@`@o@t@aDjCKzAv@jFoBpGXnBc@b`@nlB_DhByBAiDeB{A[_BFkAa@cBoBi@@uG{DuCw@_EqCwPoBo@eAsCoAC}@_EXwAx@o@wdC|eB\\o@rAc@xEXhBc@rA_BzAe@lENjDYh@H~BnDbA^~BOvB`@tAMlEsAlABrCoBfF}AhDi@fAk@hB}BxBOrB{@}@j~Gh}Eu@P}@jD}A@e@\\_Bw@aBdBsG~AcBxCiB|A}C^sFtCkIdLcKxJaCpCk@bBuAdAeCh@}AG}AoAiBr@IbBiBRg@^_@|A`@bAv@h@TbAKzA{@z@_Dd@o@eaBp_@eBpDyA|APlFjAv@xF`@zAcBpDKtA_@tCwDrAGJg@zAYL[SuAi@WSy@?yAl@y@xAUfCkB~Bq@lDmEXoAg@gv@lLrC}Bt@mAHeAp@k@xAUlFBrA[tAiBrAa@@{BuCmEKgHt@aCjBkAdFgArA_APLbF_E|H{@q@kv]quNbBDzDbAvAMtAgAtBKtCp@rBE~CqAnBGfBmAfAJ~A_ApBRh@[|@~@jAIpDnB~@QbFP|Ak@rFd@v@IjDqCj@HOsvXrzJmAb@{LuAuHV}F}DkHgD}@gA]RmAqxTlvIgCWs@gAyC}@cE}C_CBgCnAaBa@YcA]BGzAa@H_@hA}Br@mAzAcAq@m@@_@~Au@t@gBj@_CJi@i@qC@[WoFa@kBReB|@uBSaBx@aDlCmBpGcFpHeAt@yAjDwAdAmE~@gE{@qEJ{Bm@s@oaR~vFzB|Ar@fATfCQTyDTcD]wBXo@Y}AjBiABIj@fBxFEdCj@n@A`AdAf@bCvDpBlAPd@|C`ARl@N|Au@pCwBbAcA|B_@{hSt|DVhD|DzClJ`D|BdBBXoBxB`@fC`N|A`@n@zIxFbClCHdBuB|@_C\\a@n@WkqXdxIuAZuAxBm@RaBtFu@HcAjAuCjF_Av@iDjAu@|@WdCM_`[s{N^TfBs@zGYZXbFl@|DbBoB{dZ}wNbCHtAr@lA_AvCC~@}@n@Kv@f@f@kCXkIc@eFk@qANeCjAuDVg@|CiBnAeBlAQbB_A^L|AkAxBi@rBNfBl@Xa@fAAtA`BnBLl@v@RMzFpBTv@nE~ApBdC`Bd@|@pAvA@hApBjARnC`BZEVd@fB]b@N^bAx@?XVt@tCdBj@f@lAb@EJ`ArAn@A^bEh@pAdA_AulT{vPoBLcCmA{AGwBh@_CEqDnDoBf@I`Ak@~@aCNaBpAEbA]b@h@nBKdBe@z@\\z@e@pBPV}@`Aq@fBmARiC`DWxAo@b@LbAyCtCZ~@{@~AGfAoBbBI|nAq@xA_@zH~@zAErDeBG|bAt@z@qA|AWdF@Iq_HggGFbAz@rA`Fy@dAz@eA{kQxcTViBVM\\_GzAuEZ_@hEqAzAiAlAkD_CqEWwBfAkEr@ObFxCjBTjA_ApBFx@gAlC}APs@|AWTu@dCoA|EmEvImDhBeBDiBvAqHzBaCNu@UaDD_JwCeNl@yLfBuG]kw]wiRzBcAlAXv@~ArBvAVj@AjCjAlCxBf@^OlBNjC`C^AlBrDnAAiDotTiiQ{CkEc@YiBGC_BmCiEk@yBqBsAe@wAiE{D_@uAqAu@[{AkAq@Nu@[m@{Ao@aCmCiDiADi@k@gAuCu@m@_@Ae@uIyBy@u@_@oAuDNmASu@m@]gAcAPuCK{@Ug@s@{ACiClA{AQ_Br@aCLqCqAm@FmAiDk@EiAn@a@Q@yBkATcDm@o@{@?mAa@m@_HLwAz@_@]BaAuAOg@TcBmAmCc@aAF@]aBw@U_AmBV{Aq@gIx@cCsBeJtA}A}Ao@GcG~AwAdAmEjHqDzBaAzAoClBaErFy@vEBzAf@~AId@oEzCuEFq@l@MslTyvPJ}Am@w@AuBa@}@gC}Bm@gCyAslTyvPEh@v@|@xBXbE{C`GdApBDnIgCnCDzExAbBYrCpAnDDzGc@hBm@|AoA`@_AZaDpAuBFqBtBkAZiAtDcD?oBhBYtB_BxBOtAiAnBGjC{C`@GlAd@h@OdBmCdAqDfCsCfAkCt@aAxCkBtAaHlAgCEwA}Ai@k@{@DmAI{fPunS_A{@eCm@_AcAz@sFK{fPunS^cCIq@k@g@SuA_DmBEemPw{SQ}A]UiAsgCvv@cEdAgB}AmAuC@kA`AmCCiAbEaG@u@z@kB|FsB~CuCfBo@xAmAhAMpCRV}@BsDb@aAjB_AnBAbBg@n@w@NcCj@g@zNW^[DuAxAaCYwC~@cBxEaEAq@qB_D}AsHMiAVaBqCyeQgpNh@pAjAXAfArCd@x@z@F`Eg@|AxBhFtAd@zAK|BmBrBi@tB_EzA_BtAu@zEEnAwA`GuC?a@_@@So@BmAWm@l@uAEc@lAo@|@wEUoBmBsDdA{CjBkBf@wChD{Fp@c@jEg@nBFZa@lARdAs@bBcCnBqAvBa@hAaArAqChGuB~A?jA~@n@dAb@rCDfAyAfESfD\\dBSrDXvAhAdArBzEbAr@`FpApAEfCcFr@aGxEwE~BuD|Ay@|EcHj@AhC}A`@cBbBeA?_Au@gCC{bLczP_@sEM{bLczP}@Qq@q@McAVsAs@qI`AaDI{cLw`QJeAr@@dAaAx@wDGwcL{mQHfAk@vD\\bDCzVvrCwKgCKfJnnCaA_AIq@ZyDuAeGh@e@ChOfwB_@?[|SpwBjB[p@RVz@z@LhD]bD`@fCIlAa@R}@w@aHJw@cDuNmF_Hw@h_@|rAqByEq@aD~@_Ec@iCj@_C|@eB`DXvAq@jBcDC_CpCmBl@cAb@eBtAwBf@sE~AgCDgAX_@GcEp@}@Ci@|B_CrC{AbDCtAYnEr@nCQOc`OnuOxCWrDaBlE{Ob@e@~B}@~AoCxAcA}@fbBhvB|@sC@gCpAoDjBgBxDqHr@c@vLdB|B[lDiDj@mBIcBz@i@Ts@j@ANi@hAQNa@tCKVu@|Ak@dAyB|@OVmAt@K`@aA|Ai@^u@rB?n@i@`@LWydZ~lJ}BfAkBP{B|Bw@PiDe@eA@uAp@sAIqAr@kAlBeBPo@ouKogHgEMaA|Ak@AcAo@sByCkBWgAm@qCoC_@u@IyBgCkCUy@J_DWuA{FwIeD}J}@u@gAyB{CwBmAyBoAq@oA_Ce@IEahK_lHlAa@hBt@y@otMaoJ^aFfAkDv@iAnEeAlJk@tCi@tEsD|CmAvBFpCp@~B@jBm@fPkBn@k@z@KjBZlA]bBiCrBaBVy@bFaAAuCv@cEQ_Ad@cA|JNfEi@xBkCM_rHy|G_Aq@qB}Fu@_@eAaFoAFqGcEs@mv]cdEpHDfEzDhE|@zCm@hADr@i@bA?fCr@d@cAhCQfCfFzAxAxA@x@\\x@xAh@DjAg@XPJ~@rC`DNpAz@l@|CKAkBpAs@Gkf[clDbBbDnA~@lCZGlsI|kHjF\\~JoA~C\\U|kGrfHzDbEjEdCjF@pF|@nBLfBQlARnGuDnFpB~A[GjzFngHdCeE~@UhFd@MxkJhkH`Fq@lCFtFdAjGk@fFlCxB|BgBc{TdeG}B|@Wr@k@TqBEu@f@_BQMTh@fA@bAaAZkCKuB`@eBlAoCzDs@dEJ`A}@xCaJ~GBp@iIpIcC~DeBj@cEo@kCFuAzD@lEiCfDWIaC`ByBh@cDNsBW_At@iB[wAdAmAR_I_AkBiDcAo@y@LyJu@eArAm@rCcBPcCxAeDB_@z@{AfAyCtAkBrBiBfFiBizWw_HoCtAgD{As@aADcA`A{AjF}FlBiAh@oAf@gEM_AuCiE{@_DO}B`@wA{@gIA_EfA_HtAeBpFiDnAyBdAmGwBaGYcCrAaFnD{CjAmFhB}CC{Bv@sCjAaBVgA`A_AJsDjAyBUeBJ}@t@gBbAq@zBgEBwA`AoBJ{Ep@i@N_BlAuADk@hAYtAwBPsBeDsHzAgBd@oB}Ac}V_gGi@v@}C~A}@nBjBrHE`@jDrBhIz@zDz@~DbB`Dh@nFM`BR`HjCrDvDtItLlBxAl@hBdCrB|A\\n@`BEr@nC`AVx@v@\\~CtJy@xHsE`L_ElAkAbCoCfAyBfBqHjCqA~@s@|DcBdC}@nEf@fBaA`BgAzDiB|AcClFyAxAyDhAe@dAoA|@QlGa@ktUmnIYvE_BdEiD`Cy@xA}Al@KjEu@|@gBh@Yb@U|Cq@vBgAvAiDnCeAFW^w@xGGm~Cxv@dAqCP}@Qc@iAo~Cvn@gA[_AwAsAMkCVuC[iJgDiB}BcH}CkBiB}BkE?mCdAiHcA}D`B{B~EoBTo@xByB^_CtFwF~@SlG|@lCE|DyArFu@nCuAvBgCdCqAnC]n@eAo@oB}CyCi@gAAkCe@_Bn@uHg@iEKylTqb@cDi@wA\\gCdCeABaG`CcAo|QcfBt@fEaAbECbI_AbHH`NSvBw@ViDGeG{Ac@WCg@{@WeEEcDn@sA`Ak@~Au@n@cAAgBv@s@KcIjCuAEkAn@k@nAqGb@cB^q@|@g@W{A^{EvCw@jBMtQeBlAi@{lRizE{@c@u@RyAzBNv@|Af@~CdDj@O~Bh@nAfA~B|Di@xA{@j@U~APrCy@nP^pAp@t@dAZjAxB`C~Hm@mhNsvFiD|AwH|@oAt@kDByAm@aEaDqAKCi@}AmAMk@iA?_@]{BqFyAWyBd@yCa@uGaDiEnBqEWeDy@{BR{BpCIqqK}pEgAeCKkAV}CY}De@qlIkfEsCnFyCi@uFNqGxC[j@h@jAKNyHx@{BIcAsCp@uDmBgBU}AmBiD_BaAmAIyCV]d@KgbMi}FoDe@gAg@[s@mAa@eE]IooLwvFfBu@~@eAhD}@bLMGoxKwlFDuDXaBdAoBw@ivOuyLx@_AlAKtArAnBAfFtAnBjBNjBpBbAhAnA~AjDh@EzBuCh@O~BzAl@Mv@oCxAn@zAjEfA~@bBBjApA~@tGYdDn@`Gl@tBxAxBdEtDc@}zO_wMnB?bBr@z@GTTOr@Pl@fArAMn@g@lAuCdCyCp@sBk@u@N{AxB~DdGbBdAlBk@E`uA|@dFjA~HkCg@`bCfdCVuCr@_CB}Dn@sAjFwE~EiBxBJpKpH`M|@nCbApAJ~@c@zAsBrBs@|D@`E_@tBNhEjAlBOe@`bCfdC_Bd@i@`B_BV_CtDIfAgC`BQfEa@bAFxAn@hA_BtEInFzBhErAZn@dEIzAoC~AWg@",
  cities: [["Moscow",1679,747,0],["Paris",-558,-320,0],["London",-698,-7,0],["Madrid",-1158,-1182,0],["Ankara",1927,-1045,0],["Berlin",230,64,0],["Algiers",-624,-1661,0],["Rome",206,-1118,0],["Athens",1205,-1446,0],["Lisbon",-1652,-1263,0],["Kiev",1431,29,0],["Damascus",2418,-1631,1],["Tunis",16,-1685,1],["Vienna",471,-402,1],["Bucharest",1270,-703,1],["Beirut",2337,-1616,1],["Minsk",1138,351,1],["Brussels",-398,-114,1],["Warsaw",746,82,1],["Rabat",-1557,-1820,1],["Budapest",681,-458,1],["Stockholm",457,840,1],["Sofia",1085,-938,1],["Prague",315,-203,1],["Helsinki",821,994,1],["Belgrade",824,-740,1],["Kobenhavn",161,412,1],["Amman",2434,-1807,1],["Dublin",-1069,271,1],["Amsterdam",-345,51,1],["Jerusalem",2374,-1848,1],["Tirana",821,-1131,1],["Oslo",42,880,1],["Riga",849,634,1],["Zagreb",465,-670,1],["Sarajevo",672,-868,1],["Chisinau",1414,-373,1],["Vilnius",976,403,1],["Skopje",944,-1039,1],["Pristina",912,-969,1],["Bratislava",527,-403,1],["Tallinn",828,912,1],["Valletta",410,-1772,1],["Ljubljana",349,-650,1],["Bern",-193,-562,1],["Nicosia",2110,-1541,1],["Reykjavik",-1493,1699,1],["Podgorica",761,-1012,1],["Luxembourg",-279,-258,1],["Andorra",-695,-1015,1],["Monaco",-209,-914,1],["Vaduz",-37,-541,1],["San Marino",196,-893,1],["Vatican City",204,-1118,1],["Istanbul",1580,-1019,1],["Barcelona",-654,-1145,1],["St. Petersburg",1116,1044,1],["Casablanca",-1637,-1850,1],["Tel Aviv-Yafo",2325,-1829,1],["Milan",-62,-725,1],["Frankfurt",-95,-210,1],["Aleppo",2403,-1315,1],["Izmir",1490,-1336,1],["Birmingham",-803,119,1],["Naples",358,-1229,1],["Manchester",-806,233,1],["Hamburg",0,173,2],["Turin",-183,-767,2],["Florence",101,-912,2],["Bursa",1609,-1105,2],["Kharkiv",1830,112,2],["Lyon",-401,-678,2],["The Hague",-391,24,2],["Marseille",-375,-956,2],["Adana",2222,-1291,2],["Nizhny Novgorod",2006,972,2],["Munich",117,-429,2],["Geneva",-297,-636,2],["Seville",-1411,-1470,2],["Glasgow",-882,517,2],["Kazan",2309,1072,2],["Zurich",-109,-512,2],["Rostov",2176,-82,2],["Dnipro",1803,-80,2],["Lille",-487,-127,2],["Fez",-1389,-1852,2],["Odessa",1564,-391,2],["Donetsk",2015,-56,2],["Volgograd",2426,221,2],["Konya",1955,-1275,2]],
};

/* ===== map.js ===== */
/*
 * Olivaw Building — map.js
 * The map view: a calm, minimal map of Europe drawn with Canvas 2D from pre-projected Natural Earth
 * data (see mapdata.js). Pan by dragging, zoom with the buttons, a pinch, Ctrl/⌘ + wheel or a double
 * click. Sites are HTML pins (in ui.js); this class only knows where they are and how to fly to them.
 * Coordinates: km in a Lambert azimuthal equal-area projection centred on 10°E 52°N, y up.
 */

const MAP_R = 6371.0088, MAP_L0 = 10 * Math.PI / 180, MAP_P0 = 52 * Math.PI / 180;
/** lon/lat (degrees) → map km */
function mapProject(lon, lat) {
  const l = lon * Math.PI / 180, p = lat * Math.PI / 180;
  const k = Math.sqrt(2 / (1 + Math.sin(MAP_P0) * Math.sin(p) + Math.cos(MAP_P0) * Math.cos(p) * Math.cos(l - MAP_L0)));
  return [MAP_R * k * Math.cos(p) * Math.sin(l - MAP_L0), MAP_R * k * (Math.cos(MAP_P0) * Math.sin(p) - Math.sin(MAP_P0) * Math.cos(p) * Math.cos(l - MAP_L0))];
}

/** varint text (see tools/mapdata.mjs) → list of Float32Array polylines in km */
function mapDecode(str, unit) {
  const v = [];
  for (let i = 0; i < str.length;) {
    let z = 0, sh = 0, c;
    do { c = str.charCodeAt(i++) - 63; z |= (c & 31) << sh; sh += 5; } while (c & 32);
    v.push(z & 1 ? ~(z >> 1) : z >> 1);
  }
  const out = [];
  for (let i = 0; i < v.length;) {
    const m = v[i++]; let x = v[i++], y = v[i++];
    const pts = new Float32Array(m * 2); pts[0] = x * unit; pts[1] = y * unit;
    for (let j = 1; j < m; j++) { x += v[i++]; y += v[i++]; pts[2 * j] = x * unit; pts[2 * j + 1] = y * unit; }
    out.push(pts);
  }
  return out;
}

const MAP_THEMES = {
  light: {
    land: 'rgba(255,255,255,0.94)', coast: 'rgba(120,146,182,0.62)', border: 'rgba(120,146,182,0.5)', river: 'rgba(0,108,245,0.13)',
    grid: 'rgba(0,108,245,0.07)', city: 'rgba(79,92,110,0.62)', cityDot: 'rgba(120,140,168,0.75)', cap: 'rgba(40,56,80,0.72)', halo: 'rgba(255,255,255,0.9)',
  },
  dark: {
    land: 'rgba(16,43,78,0.78)', coast: 'rgba(170,196,230,0.3)', border: 'rgba(170,196,230,0.22)', river: 'rgba(90,163,255,0.16)',
    grid: 'rgba(90,163,255,0.07)', city: 'rgba(170,182,197,0.6)', cityDot: 'rgba(170,182,197,0.6)', cap: 'rgba(214,224,236,0.75)', halo: 'rgba(7,20,38,0.75)',
  },
};

class MapView {
  /** canvas: a 2D canvas filling the element; opts.onChange() after every redraw (to move the pins) */
  constructor(canvas, opts = {}) {
    this.canvas = canvas; this.opts = opts;
    this.ctx = canvas.getContext('2d');
    this.w = 1; this.h = 1; this.dpr = 1;
    this.cx = 600; this.cy = -150; this.s = 0.2;      // view centre (km) and scale (css px per km)
    this.theme = 'light'; this.alpha = 1;
    this.anim = null;
    const U = MAP_DATA.unit;
    const Wn = MAP_DATA.window, e = 0.3;
    // an edge along the border of the data window is a cut, not a coast: the outline skips it
    const onEdge = (ax, ay, bx, by) => (Math.abs(ax - Wn.x0) < e && Math.abs(bx - Wn.x0) < e) || (Math.abs(ax - Wn.x1) < e && Math.abs(bx - Wn.x1) < e)
      || (Math.abs(ay - Wn.y0) < e && Math.abs(by - Wn.y0) < e) || (Math.abs(ay - Wn.y1) < e && Math.abs(by - Wn.y1) < e);
    const paths = (b64, closed) => {
      const p = new Path2D(), o = closed ? new Path2D() : null;
      for (const pts of mapDecode(b64, U)) {
        p.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
        if (!closed) continue;
        p.closePath();
        const n = pts.length / 2;
        o.moveTo(pts[0], pts[1]);
        for (let j = 1; j <= n; j++) {
          const a = (j - 1) % n, b = j % n;
          if (onEdge(pts[2 * a], pts[2 * a + 1], pts[2 * b], pts[2 * b + 1])) o.moveTo(pts[2 * b], pts[2 * b + 1]);
          else o.lineTo(pts[2 * b], pts[2 * b + 1]);
        }
      }
      if (closed) p.outline = o;
      return p;
    };
    this.land0 = paths(MAP_DATA.land0, true); this.land1 = paths(MAP_DATA.land1, true);
    this.lakes = paths(MAP_DATA.lakes, true); this.borders = paths(MAP_DATA.borders, false); this.rivers = paths(MAP_DATA.rivers, false);
    // a 5° graticule, so the empty sea still reads as a map
    this.grid = new Path2D();
    for (let lon = -30; lon <= 50; lon += 5) { for (let lat = 30; lat <= 74; lat += 1) { const [x, y] = mapProject(lon, lat); lat === 30 ? this.grid.moveTo(x, y) : this.grid.lineTo(x, y); } }
    for (let lat = 30; lat <= 75; lat += 5) { for (let lon = -30; lon <= 50; lon += 1) { const [x, y] = mapProject(lon, lat); lon === -30 ? this.grid.moveTo(x, y) : this.grid.lineTo(x, y); } }
    this.cities = MAP_DATA.cities.map(([name, x, y, rank]) => ({ name, x, y, rank }));
    this.win = MAP_DATA.window;
  }

  resize(w, h, dpr) {
    this.w = w; this.h = h; this.dpr = dpr;
    const W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
  }

  /** the scale that shows Europe (mainland, the British Isles and Scandinavia) */
  homeScale() { return Math.max(Math.min(this.w / 4300, this.h / 3600), this.coverScale()); }
  /** the smallest scale at which the view still lies inside the data window */
  coverScale() { const W = this.win; return Math.max(this.w / ((W.x1 - W.x0) * 0.97), this.h / ((W.y1 - W.y0) * 0.97)); }
  get minScale() { return Math.max(this.homeScale() * 0.8, this.coverScale()); }
  get maxScale() { return this.homeScale() * 9; }
  home() { const s = this.homeScale(), tall = this.h > this.w * 1.15; return { cx: tall ? 160 : 330, cy: tall ? -80 : 120, s }; }

  /** map km → css px */
  toScreen(x, y, out = [0, 0]) { out[0] = this.w / 2 + (x - this.cx) * this.s; out[1] = this.h / 2 - (y - this.cy) * this.s; return out; }
  toMap(sx, sy) { return [this.cx + (sx - this.w / 2) / this.s, this.cy - (sy - this.h / 2) / this.s]; }

  clampView() {
    const W = this.win, hw = this.w / 2 / this.s, hh = this.h / 2 / this.s;
    const mx = Math.max(0, (W.x1 - W.x0) / 2 - hw), my = Math.max(0, (W.y1 - W.y0) / 2 - hh);
    const ccx = (W.x0 + W.x1) / 2, ccy = (W.y0 + W.y1) / 2;
    this.cx = Math.min(ccx + mx, Math.max(ccx - mx, this.cx));
    this.cy = Math.min(ccy + my, Math.max(ccy - my, this.cy));
  }

  panBy(dx, dy) { this.anim = null; this.cx -= dx / this.s; this.cy += dy / this.s; this.clampView(); }
  zoomAt(f, sx = this.w / 2, sy = this.h / 2) {
    this.anim = null;
    const [mx, my] = this.toMap(sx, sy);
    this.s = Math.min(this.maxScale, Math.max(this.minScale, this.s * f));
    this.cx = mx - (sx - this.w / 2) / this.s; this.cy = my + (sy - this.h / 2) / this.s;
    this.clampView();
  }

  /** animate to a view; `zoomOut` arcs out and back in for long hops. Returns a promise. */
  flyTo(to, dur = 0.8, ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2), opt = {}) {
    return new Promise((done) => {
      this.anim = { from: { cx: this.cx, cy: this.cy, s: this.s }, to, t: 0, dur: Math.max(0.01, dur), ease, done, free: !!opt.free, anchor: opt.anchor };
    });
  }
  /** advance the animation; returns true while something moves */
  step(dt) {
    const A = this.anim;
    if (!A) return false;
    A.t += dt;
    const p = Math.min(1, A.t / A.dur), e = A.ease(p);
    const ls = Math.log(A.from.s) + (Math.log(A.to.s) - Math.log(A.from.s)) * e;
    this.s = Math.exp(ls);
    if (A.anchor) {
      // zoom about a fixed point: the anchor (map km) stays at its screen position
      const [ax, ay, sx, sy] = A.anchor;
      this.cx = ax - (sx - this.w / 2) / this.s; this.cy = ay + (sy - this.h / 2) / this.s;
    } else {
      this.cx = A.from.cx + (A.to.cx - A.from.cx) * e; this.cy = A.from.cy + (A.to.cy - A.from.cy) * e;
    }
    if (!A.free) this.clampView();
    if (p >= 1) { this.anim = null; A.done(); }
    return true;
  }

  setTheme(t) { this.theme = t === 'dark' ? 'dark' : 'light'; }

  draw() {
    const c = this.ctx, d = this.dpr, s = this.s, T = MAP_THEMES[this.theme];
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.alpha <= 0.001) return;
    c.globalAlpha = this.alpha;
    // map km → device px (y up)
    c.setTransform(d * s, 0, 0, -d * s, d * (this.w / 2 - this.cx * s), d * (this.h / 2 + this.cy * s));
    const px = 1 / s;
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = T.grid; c.lineWidth = px; c.stroke(this.grid);
    const detail = s > this.homeScale() * 1.6;
    const land = detail ? this.land1 : this.land0;
    c.fillStyle = T.land; c.fill(land);
    // lakes are holes in the land
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.fill(this.lakes);
    c.globalCompositeOperation = 'source-over';
    c.strokeStyle = T.river; c.lineWidth = 1.1 * px; c.stroke(this.rivers);
    c.strokeStyle = T.coast; c.lineWidth = px; c.stroke(land.outline); c.stroke(this.lakes.outline);
    c.setLineDash([3 * px, 3.5 * px]); c.strokeStyle = T.border; c.lineWidth = 0.9 * px; c.stroke(this.borders); c.setLineDash([]);

    // cities: capitals first, more as you zoom in; labels never collide
    c.setTransform(d, 0, 0, d, 0, 0);
    const z = s / this.homeScale(), placed = [], p = [0, 0];
    c.textBaseline = 'middle';
    for (const ct of this.cities) {
      if (ct.rank === 2 && z < 2.2) continue;
      if (ct.rank === 1 && z < 1.25) continue;
      this.toScreen(ct.x, ct.y, p);
      if (p[0] < -40 || p[0] > this.w + 40 || p[1] < -20 || p[1] > this.h + 20) continue;
      if (this.skip && this.skip(p[0], p[1])) continue;
      const big = ct.rank === 0;
      c.font = `${big ? 600 : 500} ${big ? 11 : 10.5}px Geologica, "Avenir Next", Inter, system-ui, sans-serif`;
      const label = ct.name.toUpperCase(), tw = c.measureText(label).width + label.length * 0.7;
      const box = [p[0] - 4, p[1] - 8, p[0] + 8 + tw, p[1] + 8];
      if (placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      placed.push(box);
      c.fillStyle = T.cityDot; c.beginPath(); c.arc(p[0], p[1], big ? 2.4 : 1.9, 0, Math.PI * 2); c.fill();
      if ('letterSpacing' in c) c.letterSpacing = '0.06em';
      c.lineWidth = 3; c.strokeStyle = T.halo; c.strokeText(label, p[0] + 7, p[1] + 0.5);
      c.fillStyle = big ? T.cap : T.city; c.fillText(label, p[0] + 7, p[1] + 0.5);
    }
    if ('letterSpacing' in c) c.letterSpacing = '0px';
    c.globalAlpha = 1;
    this.opts.onChange && this.opts.onChange();
  }
}

/* ===== ui.js ===== */
/*
 * Olivaw Building — ui.js
 * HTML overlay: robot & lift tags, floor labels, event chips, the detail card, round controls
 * with the ×2 speed toggle, and the dashed connector between a selection and its card.
 * The host is transparent: the page behind it provides the space (background, gradient).
 * Everything is plain DOM inside the component's shadow root; per-frame updates only touch
 * `transform` (compositor-friendly), text updates are throttled by the caller.
 */


const I = {
  play: '<path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor" stroke="none"/>',
  pause: '<rect x="7" y="5.5" width="3.4" height="13" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.6" y="5.5" width="3.4" height="13" rx="1.2" fill="currentColor" stroke="none"/>',
  zoomIn: '<path d="M12 5.5v13M5.5 12h13"/>',
  zoomOut: '<path d="M5.5 12h13"/>',
  fit: '<path d="M5 9.2V6.4C5 5.6 5.6 5 6.4 5h2.8M14.8 5h2.8c.8 0 1.4.6 1.4 1.4v2.8M19 14.8v2.8c0 .8-.6 1.4-1.4 1.4h-2.8M9.2 19H6.4c-.8 0-1.4-.6-1.4-1.4v-2.8"/><circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v1.8M12 19.2V21M3 12h1.8M19.2 12H21M5.6 5.6l1.3 1.3M17.1 17.1l1.3 1.3M5.6 18.4l1.3-1.3M17.1 6.9l1.3-1.3"/>',
  moon: '<path d="M19.5 14.6A7.6 7.6 0 0 1 9.4 4.5a7.7 7.7 0 1 0 10.1 10.1Z"/>',
  close: '<path d="m7 7 10 10M17 7 7 17"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.4"/>',
  target: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  warn: '<path d="M10.3 4.6 3 17.2c-.8 1.3.2 2.8 1.7 2.8h14.6c1.5 0 2.5-1.5 1.7-2.8L13.7 4.6c-.8-1.3-2.6-1.3-3.4 0Z"/><path d="M12 9.5v4M12 16.6v.1"/>',
  check: '<circle cx="12" cy="12" r="8.5"/><path d="m8.4 12.2 2.4 2.4 4.9-5"/>',
  bolt: '<path d="M13 3 6 13.5h5.2L10.5 21 18 10.4h-5.3L13 3Z"/>',
  lift: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M12 3.5v17M8.5 9.5 7 11h3l-1.5-1.5ZM15.5 12.5 17 11h-3l1.5 1.5Z"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.3 3.6 5.1 3.6 8.5s-1.2 6.2-3.6 8.5c-2.4-2.3-3.6-5.1-3.6-8.5S9.6 5.8 12 3.5Z"/>',
  building: '<path d="M12 3.6 19.4 7.8v8.4L12 20.4l-7.4-4.2V7.8L12 3.6Z"/><path d="M12 12v8.4M4.6 7.8 12 12l7.4-4.2M4.6 12l7.4 4.2 7.4-4.2"/>',
  chev: '<path d="m10 7 5 5-5 5"/>',
  track: '<circle class="ping" cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="6.5"/><circle class="core" cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  layers: '<path d="M12 4.2 20 8.3l-8 4.1-8-4.1 8-4.1Z"/><path d="m4 12.1 8 4.1 8-4.1"/><path d="m4 15.9 8 4.1 8-4.1"/>',
  area: '<rect x="4.5" y="4.5" width="15" height="15" rx="2.6" stroke-dasharray="3.2 2.4"/><path d="M12 8.8v6.4M8.8 12h6.4"/>',
  fix: '<path d="M14.6 6.2a4 4 0 0 0 5 5L12.4 18.4a2.3 2.3 0 0 1-3.3-3.3L16.3 8A4 4 0 0 0 14.6 6.2Z"/><path d="m4.5 19.5 2.8-2.8"/>',
};
const icon = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[n]}</svg>`;

const STATUS = {
  working: ['Working', 'work'], attention: ['Needs attention', 'warn'], ready: ['Ready', 'ok'],
  charging: ['Charging', 'idle'], lift: ['In lift', 'work'], waiting: ['Waiting', 'work'],
};

const CSS = `
:host{display:block;position:relative;width:100%;height:100%;min-height:440px;contain:content;
  font-family:Geologica,"Avenir Next",Inter,ui-sans-serif,system-ui,sans-serif;-webkit-font-smoothing:antialiased;
  --blue:#006CF5;--navy:#071426;--text:#071426;--text2:#4F5C6E;--link:#006CF5;
  --glass:rgba(255,255,255,.69);--glass-b:rgba(255,255,255,.92);--card:rgba(238,242,246,.75);--stage:#fff;--chip:rgba(255,255,255,.6);
  --panel:rgba(255,255,255,.84);--tint:rgba(0,108,245,.12);--hover:rgba(0,108,245,.08);--track:#E3EAF2;
  --shadow:0 22px 60px rgba(7,20,38,.13),0 2px 10px rgba(7,20,38,.06);--shadow-s:0 6px 18px rgba(7,20,38,.10);
  --ok:#147A53;--warn:#E35413;--idle:#758DA5;--ok-bg:rgba(20,122,83,.1);--warn-bg:rgba(227,84,19,.09);--idle-bg:rgba(117,141,165,.14);
  --rule:rgba(7,20,38,.09);--pick:#1FA06B;--pick-bg:rgba(31,160,107,.16);--tint2:rgba(0,108,245,.18);--warn-h:#C9470F;
  --pinbg:rgba(255,255,255,.96);--pin-t:#FFFFFF;--pin-l:#E3ECF8;--pin-r:#C7D8F0;
  --tag:#006CF5;--tag-t:#fff;--tag-sel:#071426;--label:rgba(79,92,110,.62);--event:rgba(7,20,38,.86);--event-t:#fff;
  color:var(--text)}
:host([data-theme=dark]){--text:#fff;--text2:#AAB6C5;--link:#5AA3FF;
  --glass:rgba(13,49,84,.57);--glass-b:rgba(255,255,255,.12);--card:rgba(10,32,58,.73);--stage:#0A2140;--chip:rgba(255,255,255,.08);
  --panel:rgba(255,255,255,.06);--tint:rgba(255,255,255,.12);--hover:rgba(255,255,255,.08);--track:rgba(255,255,255,.12);
  --shadow:0 22px 60px rgba(0,0,0,.5),0 2px 10px rgba(0,0,0,.3);--shadow-s:0 6px 18px rgba(0,0,0,.35);
  --ok:#3DC28C;--warn:#FD9976;--idle:#AAB6C5;--ok-bg:rgba(61,194,140,.14);--warn-bg:rgba(253,153,118,.13);--idle-bg:rgba(170,182,197,.14);
  --rule:rgba(255,255,255,.12);--pick:#3DC28C;--pick-bg:rgba(61,194,140,.18);--tint2:rgba(255,255,255,.18);--warn-h:#FDB497;
  --pinbg:rgba(16,43,78,.94);--pin-t:#1F4C80;--pin-l:#173C66;--pin-r:#102E52;
  --tag:#006CF5;--tag-t:#fff;--tag-sel:#fff;--label:rgba(170,182,197,.55);--event:rgba(255,255,255,.94);--event-t:#071426}
*{box-sizing:border-box}
[hidden]{display:none!important}
button{font:inherit;color:inherit}
.ico{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;flex:none}
.olv{position:absolute;inset:0;overflow:hidden;container:olv/size;border-radius:inherit;user-select:none;-webkit-user-select:none}
canvas.scene{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y;cursor:default;outline:none}
canvas.scene.hover{cursor:pointer}canvas.scene.drag{cursor:grabbing}
.layer{position:absolute;inset:0;pointer-events:none}
.floorlbl{position:absolute;left:0;top:0;transform-origin:0 0;white-space:nowrap;font-size:12px;font-weight:600;letter-spacing:.07em;
  text-transform:uppercase;color:var(--label);transition:opacity .3s}
.floorlbl span{display:inline-block;transform:translate(-50%,-50%)}
svg.conn{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
svg.conn path{fill:none;stroke:var(--link);stroke-width:1.5;stroke-dasharray:4 4;opacity:.9}
svg.conn circle{fill:var(--link)}
.tag{position:absolute;left:0;top:0;pointer-events:auto;display:flex;align-items:center;gap:5px;height:22px;padding:0 7px;border:0;border-radius:6px;
  background:var(--tag);color:var(--tag-t);font-size:11px;font-weight:600;letter-spacing:.02em;line-height:1;cursor:pointer;white-space:nowrap;
  translate:-50% -100%;box-shadow:0 4px 12px rgba(0,108,245,.28);transition:background-color .2s,box-shadow .2s,padding .2s;will-change:transform}
.tag::after{content:"";position:absolute;left:50%;bottom:-4px;width:8px;height:8px;background:inherit;transform:translateX(-50%) rotate(45deg);border-radius:1px;z-index:-1}
.tag .k{display:none;font-weight:400;opacity:.88}
.tag .d{width:6px;height:6px;border-radius:50%;background:#fff;opacity:.95;display:none}
.tag[data-s=warn]{background:var(--warn);box-shadow:0 4px 12px rgba(227,84,19,.3)}
.tag[data-s=warn] .d{display:block;animation:blink 1s steps(2) infinite}
.tag:hover .k,.tag.sel .k,.tag:focus-visible .k{display:inline}
.tag.sel{background:var(--tag-sel);color:var(--tag-sel-t,#fff);box-shadow:0 0 0 3px rgba(0,108,245,.35),0 6px 16px rgba(7,20,38,.3)}
:host([data-theme=dark]) .tag.sel{color:#071426}
.tag:focus-visible{outline:2px solid var(--link);outline-offset:3px}
.tag[hidden]{display:none}
.ltag{position:absolute;left:0;top:0;pointer-events:auto;display:flex;align-items:center;gap:6px;height:24px;padding:0 8px 0 4px;border-radius:999px;
  background:var(--glass);border:0;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
  font-size:11px;font-weight:600;color:var(--text);cursor:pointer;translate:-50% -100%;box-shadow:var(--shadow-s);will-change:transform}
.ltag b{display:grid;place-items:center;min-width:16px;height:16px;border-radius:5px;background:var(--blue);color:#fff;font-size:10px;padding:0 3px}
.ltag i{font-style:normal;color:var(--link);width:8px;text-align:center}.ltag i:empty{display:none}
.ltag.sel{box-shadow:0 0 0 3px rgba(0,108,245,.35),var(--shadow-s)}
.ev{position:absolute;left:0;top:0;translate:-50% -100%;padding:5px 9px;border-radius:7px;background:var(--event);color:var(--event-t);font-size:11px;font-weight:600;
  white-space:nowrap;box-shadow:var(--shadow-s);animation:evIn .25s ease-out both;display:flex;gap:6px;align-items:center}
.ev::after{content:"";position:absolute;left:50%;bottom:-4px;width:8px;height:8px;background:inherit;transform:translateX(-50%) rotate(45deg)}
.ev i{width:6px;height:6px;border-radius:50%;background:var(--link)}
.ev[data-t=warn] i{background:var(--warn)}.ev[data-t=ok] i{background:var(--ok)}
.ev.out{animation:evOut .35s ease-in both}
@keyframes evIn{from{opacity:0;margin-top:6px}to{opacity:1;margin-top:0}}
@keyframes evOut{to{opacity:0;margin-top:-6px}}
@keyframes blink{50%{opacity:.2}}
.ctrl{position:absolute;right:24px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;gap:10px;pointer-events:none;
  transition:top .38s cubic-bezier(.2,.8,.2,1),right .38s cubic-bezier(.2,.8,.2,1),transform .38s cubic-bezier(.2,.8,.2,1),opacity .2s}
.ctrl .rb[data-tip]:hover::after,.ctrl .rb[data-tip]:focus-visible::after{left:auto;right:calc(100% + 12px)}
/* no room for the column above an open card: the controls become a row over it */
.ctrl.row{flex-direction:row}.ctrl.row .grp{flex-direction:row}.ctrl.row .grp hr{width:1px;height:22px;margin:0 3px}
.ctrl.row .rb[data-tip]:hover::after,.ctrl.row .rb[data-tip]:focus-visible::after{right:auto;left:50%;top:auto;bottom:calc(100% + 10px);transform:translateX(-50%)}
.grp{display:flex;flex-direction:column;gap:4px;padding:5px;border-radius:999px;background:var(--glass);border:0;
  backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:var(--shadow-s);pointer-events:auto;align-items:center}
.rb{width:40px;height:40px;border-radius:50%;border:0;background:transparent;display:grid;place-items:center;cursor:pointer;color:var(--text);position:relative;
  transition:background-color .15s,color .15s,transform .15s}
.rb:hover{background:var(--hover)}.rb:active{transform:scale(.94)}
.rb:focus-visible{outline:2px solid var(--link);outline-offset:1px}
.rb.primary{background:var(--blue);color:#fff}.rb.primary:hover{background:#0060DE}
.rb[disabled]{opacity:.35;cursor:default}
.grp hr{flex:none;width:22px;height:1px;margin:3px 0;border:0;background:var(--rule)}
.topr{position:absolute;right:24px;top:20px;display:flex;gap:10px;align-items:center;pointer-events:none}
.grp.row{flex-direction:row}.grp.row hr{width:1px;height:22px;margin:0 3px}
.topr .rb[data-tip]:hover::after,.topr .rb[data-tip]:focus-visible::after{left:auto;right:0;top:calc(100% + 10px);transform:none}
/* floor switcher: the mirror of the controls on the left — floors run bottom (1) to top (3) */
.fsw{position:absolute;left:24px;top:50%;transform:translateY(-50%);display:flex;pointer-events:none;transition:opacity .25s}
.fsw .grp{gap:2px}
.rb.lab{cursor:default;color:var(--text2)}.rb.lab:hover{background:transparent}.rb.lab:active{transform:none}
.olv:not(.v-floor) .fsw{opacity:0;visibility:hidden;pointer-events:none}
.layer.tags,.layer.floor,.layer.events,svg.conn{transition:opacity .25s ease}
.olv:not(.fl-on) .layer.tags,.olv:not(.fl-on) .layer.floor,.olv:not(.fl-on) .layer.events,.olv:not(.fl-on) svg.conn{opacity:0;visibility:hidden}
.olv:not(.v-floor) .ctrl .play{display:none}
/* where you are: map › building › floor */
.crumbs{position:absolute;left:50%;top:20px;transform:translateX(-50%);display:flex;align-items:center;gap:0;height:44px;padding:0 6px;border-radius:999px;
  background:var(--glass);border:0;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:var(--shadow-s);
  pointer-events:auto;white-space:nowrap;max-width:calc(100% - 200px)}
.crumbs button{height:32px;padding:0 11px;border:0;border-radius:999px;background:transparent;font-size:13px;font-weight:600;color:var(--text2);cursor:pointer;
  display:inline-flex;align-items:center;gap:7px;transition:background-color .15s,color .15s;min-width:0}
.crumbs button .ico{width:17px;height:17px}
.crumbs button:hover{background:var(--hover);color:var(--text)}
.crumbs button:focus-visible{outline:2px solid var(--link);outline-offset:1px}
.crumbs button[aria-current=page]{color:var(--text);cursor:default;background:transparent}
.crumbs button span{overflow:hidden;text-overflow:ellipsis}
.crumbs button em{font-style:normal;font-weight:600;color:var(--text2)}
.crumbs .sep{width:14px;height:14px;color:var(--text2);opacity:.55;stroke-width:1.8}
.picking .crumbs{opacity:0;visibility:hidden}
/* the floor under the pointer in the building view */
.bhov{position:absolute;left:0;top:0;pointer-events:none;display:flex;flex-direction:column;gap:3px;padding:10px 14px 11px;border-radius:16px;min-width:150px;
  background:var(--glass);border:0;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:var(--shadow-s);
  opacity:0;transition:opacity .18s ease;translate:0 -50%;will-change:transform}
.bhov.on{opacity:1}
.bhov b{font-size:15px;line-height:20px;font-weight:600;color:var(--text)}
.bhov span{font-size:12px;line-height:16px;font-weight:600;color:var(--text2)}
.bhov em{display:flex;align-items:center;gap:6px;margin-top:3px;font-style:normal;font-size:12px;font-weight:600;color:var(--pick)}
.bhov em::before{content:"";width:7px;height:7px;border-radius:50%;background:currentColor;box-shadow:0 0 0 3px var(--pick-bg)}
.bhov.no em{color:var(--text2)}.bhov.no em::before{box-shadow:none;opacity:.6}
/* map: the canvas and the site pins */
canvas.map{position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y;pointer-events:none;cursor:grab}
canvas.map.drag{cursor:grabbing}
.v-map canvas.map{pointer-events:auto}
.v-map canvas.scene,.moving canvas.scene{pointer-events:none}
.pins{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.pin{position:absolute;left:0;top:0;display:flex;align-items:flex-end;gap:6px;padding:0;border:0;background:none;color:var(--text);cursor:pointer;pointer-events:auto;
  font:inherit;text-align:left;will-change:transform;transition:opacity .25s}
.pin .mk{position:relative;width:44px;height:48px;flex:none;transition:transform .2s cubic-bezier(.2,.8,.2,1)}
.pin .mk svg{position:absolute;left:0;top:0;width:44px;height:44px;filter:drop-shadow(0 6px 10px rgba(7,20,38,.18))}
.pin .mk i{position:absolute;left:22px;bottom:0;width:9px;height:9px;margin:0 0 -4.5px -4.5px;border-radius:50%;background:var(--blue);
  box-shadow:0 0 0 3px rgba(255,255,255,.9);animation:pinPulse 2.4s ease-out infinite}
:host([data-theme=dark]) .pin .mk i{box-shadow:0 0 0 3px rgba(7,20,38,.8)}
.pin .lb{display:flex;flex-direction:column;gap:1px;margin:0 0 5px;padding:8px 13px 9px;border-radius:14px;white-space:nowrap;
  background:var(--glass);border:0;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:var(--shadow-s);transition:box-shadow .2s}
.pin .lb b{font-size:14px;line-height:18px;font-weight:600}
.pin .lb span{font-size:11.5px;line-height:15px;font-weight:600;color:var(--text2)}
.pin .lb em{font-style:normal;font-size:11.5px;line-height:15px;font-weight:600;color:var(--link);max-height:0;overflow:hidden;opacity:0;transition:max-height .2s,opacity .2s,margin .2s}
.pin:hover .mk,.pin:focus-visible .mk{transform:translateY(-4px)}
.pin:hover .lb em,.pin:focus-visible .lb em{max-height:16px;opacity:1;margin-top:2px}
.pin:focus-visible{outline:none}.pin:focus-visible .lb{box-shadow:0 0 0 2px var(--link),var(--shadow-s)}
.pin.off{opacity:0;pointer-events:none}
@keyframes pinPulse{0%{box-shadow:0 0 0 3px rgba(255,255,255,.9),0 0 0 3px rgba(0,108,245,.4)}80%,100%{box-shadow:0 0 0 3px rgba(255,255,255,.9),0 0 0 20px rgba(0,108,245,0)}}
:host([data-theme=dark]) .pin .mk i{animation-name:pinPulseD}
@keyframes pinPulseD{0%{box-shadow:0 0 0 3px rgba(7,20,38,.8),0 0 0 3px rgba(90,163,255,.45)}80%,100%{box-shadow:0 0 0 3px rgba(7,20,38,.8),0 0 0 20px rgba(90,163,255,0)}}
.rb.sp{font:700 13px/1 inherit;letter-spacing:.01em;color:var(--text2);font-variant-numeric:tabular-nums}
.rb.sp:hover{color:var(--text)}
.rb.sp.on{background:var(--tint);color:var(--link);box-shadow:inset 0 0 0 1.5px var(--link)}
.rb.fl{width:36px;height:36px;font-size:15px;font-weight:600;line-height:1;color:var(--text2);font-variant-numeric:tabular-nums}
.rb.fl:hover{color:var(--text)}
.rb.fl[aria-pressed=true]{background:var(--blue);color:#fff}
.pickbar{position:absolute;left:50%;top:20px;transform:translateX(-50%);display:flex;align-items:center;gap:10px;height:44px;padding:0 6px 0 16px;border-radius:999px;
  background:var(--glass);border:0;backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:var(--shadow-s);
  font-size:13px;font-weight:600;color:var(--text);pointer-events:auto;white-space:nowrap;animation:evIn .25s ease-out both}
.pickbar i{width:8px;height:8px;border-radius:50%;background:var(--pick);box-shadow:0 0 0 4px var(--pick-bg);flex:none;transition:background-color .2s,box-shadow .2s}
.pickbar.no i{background:var(--idle);box-shadow:0 0 0 4px var(--idle-bg)}.pickbar.no .pk-t{color:var(--text2)}
.pickbar .pk-x{height:32px;padding:0 14px;border-radius:999px;border:0;background:var(--panel);font-size:13px;font-weight:600;cursor:pointer;color:var(--text2)}
.pickbar .pk-x:hover{color:var(--text);background:var(--hover)}.pickbar .pk-x:focus-visible{outline:2px solid var(--link)}
canvas.scene.picking{cursor:crosshair}canvas.scene.picking.hover{cursor:pointer}
.rb[data-tip]:hover::after,.rb[data-tip]:focus-visible::after{content:attr(data-tip);position:absolute;left:calc(100% + 12px);top:50%;transform:translateY(-50%);
  white-space:nowrap;padding:5px 9px;border-radius:7px;background:var(--event);color:var(--event-t);font-size:11px;font-weight:600;pointer-events:none;box-shadow:var(--shadow-s)}
.card{position:absolute;right:24px;bottom:24px;width:336px;max-height:calc(100% - 100px);display:flex;flex-direction:column;gap:12px;padding:14px;border-radius:30px;
  background:var(--card);border:0;backdrop-filter:blur(22px) saturate(1.2);-webkit-backdrop-filter:blur(22px) saturate(1.2);box-shadow:var(--shadow);
  pointer-events:auto;overflow:auto;scrollbar-width:none;transition:opacity .28s ease,transform .38s cubic-bezier(.2,.8,.2,1),visibility 0s linear .38s;
  opacity:0;transform:translateX(24px) scale(.98);visibility:hidden}
.card::-webkit-scrollbar{display:none}
.card.on{opacity:1;transform:none;visibility:visible;transition:opacity .28s ease,transform .38s cubic-bezier(.2,.8,.2,1),visibility 0s}
.stage{position:relative;height:clamp(132px,calc(100cqh - 652px),208px);border-radius:18px;background:var(--stage);overflow:hidden;flex:none}
.stage canvas{position:absolute;inset:0;width:100%;height:100%}
.stage .floor{position:absolute;inset:auto 0 0 0;height:50%;background:radial-gradient(60% 70% at 50% 100%,var(--tint),transparent 70%)}
.srow{position:absolute;left:8px;right:8px;top:8px;display:flex;justify-content:space-between;align-items:center;z-index:1}
.pill{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:600;background:var(--tint);color:var(--link)}
.pill i{width:7px;height:7px;border-radius:50%;background:currentColor}
.pill[data-s=warn]{background:var(--warn-bg);color:var(--warn)}.pill[data-s=ok]{background:var(--ok-bg);color:var(--ok)}.pill[data-s=idle]{background:var(--idle-bg);color:var(--idle)}
.meters{display:flex;gap:5px;align-items:center}
.batt{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 9px;border-radius:999px;background:var(--chip);font-size:12px;font-weight:600;color:var(--text2)}
.batt svg{width:18px;height:12px}
.sig{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;background:var(--ok-bg);color:var(--ok)}
.sig svg{width:15px;height:15px}.sig[data-weak]{background:var(--warn-bg);color:var(--warn)}
.disp{position:absolute;inset:44px 0 0 0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}
.disp .num{font-size:72px;font-weight:300;line-height:1;color:var(--text);letter-spacing:-.02em;display:flex;align-items:center;gap:10px}
.disp .num svg{width:28px;height:28px;color:var(--link)}
.disp small{font-size:12px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--text2)}
.idrow{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:0 4px}
.idrow h3{margin:0;font-size:20px;line-height:26px;font-weight:600}
.idrow p{margin:1px 0 0;font-size:12px;line-height:16px;font-weight:600;color:var(--text2)}
.x{width:32px;height:32px;border-radius:50%;border:0;background:var(--panel);display:grid;place-items:center;cursor:pointer;flex:none;color:var(--text2)}
.x:hover{color:var(--text)}.x:focus-visible{outline:2px solid var(--link)}
.x svg{width:16px;height:16px}
.loc{display:flex;align-items:center;gap:7px;padding:9px 11px;border-radius:16px;background:var(--panel);font-size:12px;font-weight:600}
.loc svg{width:15px;height:15px;color:var(--text2)}
.st{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:16px;background:var(--panel)}
.st .t{display:flex;justify-content:space-between;gap:8px;font-size:13px;font-weight:600;line-height:18px}
.st .t span:first-child{display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st .t svg{width:16px;height:16px}
.st .pct{color:var(--link);font-size:12px}
.bar{height:5px;border-radius:99px;background:var(--track);overflow:hidden}
.bar i{display:block;height:100%;width:100%;border-radius:inherit;background:var(--blue);transform-origin:0 50%;transform:scaleX(0);transition:transform .3s linear}
.st .b{display:flex;justify-content:space-between;gap:8px;font-size:11.5px;line-height:16px}
.st .b span:last-child{font-weight:600;color:var(--text2)}
.st[data-k=issue]{background:var(--warn-bg)}.st[data-k=issue] .t{color:var(--warn)}.st[data-k=issue] .bar{display:none}
.st[data-k=ready]{background:var(--ok-bg)}.st[data-k=ready] .t{color:var(--ok)}.st[data-k=ready] .bar{display:none}
.st[data-k=charge] .bar i{background:var(--ok)}
.st[data-k=issue] .pct,.st[data-k=ready] .pct{display:none}
.det{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:0;padding:10px 12px;border-radius:16px;background:var(--panel);font-size:12px}
.det dt{color:var(--text2)}.det dd{margin:0;font-weight:600;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.det[hidden]{display:none}
.acts{display:flex;gap:8px}
.btn{height:42px;border-radius:999px;font-size:14px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:7px;padding:0 16px;
  transition:background-color .15s,border-color .15s,color .15s}
.btn svg{width:18px;height:18px}
.btn2{background:var(--panel);border:1px solid var(--tint)}
.btn2:hover{background:var(--hover)}
.btn1{flex:1;background:var(--blue);border:0;color:#fff}
.btn1:hover{background:#0060DE}
.btn1[aria-pressed=true],.btn2[aria-pressed=true]{background:var(--tint);border-color:transparent;color:var(--link)}
.btn1[aria-pressed=true]:hover,.btn2[aria-pressed=true]:hover{background:var(--tint2)}
.btn svg{overflow:visible}
.btn .ping{transform-box:view-box;transform-origin:12px 12px;opacity:0;vector-effect:non-scaling-stroke;stroke-width:1.4}
.btn[aria-pressed=true] .ping{animation:ping 1.6s cubic-bezier(0,0,.2,1) infinite}
.btn[aria-pressed=true] .core{transform-box:view-box;transform-origin:12px 12px;animation:core 1.6s ease-out infinite}
@keyframes ping{0%{transform:scale(1);opacity:.75}100%{transform:scale(2.1);opacity:0}}
@keyframes core{0%{transform:scale(1.5)}35%,100%{transform:scale(1)}}
.btn:focus-visible{outline:2px solid var(--link);outline-offset:2px}
.btn.ic{width:42px;padding:0;flex:none}.btn.ic span{display:none}
.btn1.warn{background:var(--warn);color:#fff}.btn1.warn:hover{background:var(--warn-h)}
:host([data-theme=dark]) .btn1.warn{color:#071426}
.btn[disabled]{opacity:.45;cursor:default}
.btn[data-tip]{position:relative}
.btn[data-tip]:hover::after,.btn[data-tip]:focus-visible::after{content:attr(data-tip);position:absolute;left:50%;bottom:calc(100% + 8px);transform:translateX(-50%);white-space:nowrap;
  padding:5px 9px;border-radius:7px;background:var(--event);color:var(--event-t);font-size:11px;font-weight:600;pointer-events:none;box-shadow:var(--shadow-s)}
.note{position:absolute;left:24px;bottom:20px;font-size:11px;font-weight:600;color:var(--text2);opacity:.75;pointer-events:none;letter-spacing:.02em}
.hint{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);padding:7px 12px;border-radius:999px;background:var(--glass);border:0;
  backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);font-size:12px;font-weight:600;color:var(--text2);pointer-events:none;transition:opacity .5s;box-shadow:var(--shadow-s)}
.hint.gone{opacity:0}
.fallback{position:absolute;inset:0;display:grid;place-items:center;text-align:center;padding:24px;font-size:14px;color:var(--text2)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@container olv (max-width: 760px){
  .ctrl{left:auto;right:12px;top:auto;bottom:12px;transform:none;flex-direction:row;gap:6px}
  .grp{flex-direction:row}.rb{width:36px;height:36px}
  .topr{right:12px;top:12px}
  .grp hr{width:1px;height:20px;margin:0 2px}
  .rb[data-tip]:hover::after{display:none}
  .tag{height:18px;font-size:10px;padding:0 5px;border-radius:5px}.tag::after{width:6px;height:6px;bottom:-3px}
  .ltag{height:20px;font-size:10px}.ltag span:not(.fl){display:none}
  .card{left:10px;right:10px;top:auto;bottom:10px;width:auto;max-height:76%;border-radius:24px;transform:translateY(24px)}
  .stage{height:128px}.note{display:none}.hint{display:none}
  .ctrl{transition:opacity .2s}.carded .ctrl{opacity:0;visibility:hidden;pointer-events:none}
  .rb.fl{width:32px;height:32px;font-size:14px}
  .fsw{left:12px}.fsw .grp{flex-direction:column}.carded .fsw{opacity:0;visibility:hidden;pointer-events:none}
  .crumbs{top:76px;height:40px;max-width:calc(100% - 24px)}.crumbs button{height:30px;padding:0 9px;font-size:12px}
  .crumbs button:not([aria-current=page]) span{display:none}
  .pin .lb{padding:6px 10px 7px}.pin .lb b{font-size:13px}
  .pickbar{top:auto;bottom:12px;left:12px;right:12px;transform:none;justify-content:space-between}
  .picking .card{opacity:0;visibility:hidden;pointer-events:none}
}
@container olv (max-height: 560px){.stage{height:150px}}
/* chrome="off": the scene alone — nothing is laid over it and it takes no pointer, wheel or touch input */
:host([data-bare]){min-height:0;pointer-events:none}
.olv.bare>:not(canvas.scene){display:none!important}
.olv.bare canvas.scene{touch-action:auto;cursor:default}
@media (prefers-reduced-motion: reduce){.btn .ping,.btn .core,.card,.card.on,.tag,.ev,.bar i,.fsw,.pin,.pin .mk,.pin .mk i{transition:none!important;animation:none!important}}
`;

/** playback speeds: normal and the ×2 toggle (the element accepts the same set) */
const SPEED_STEPS = [1, 2];
const WIFI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 16.4a3 3 0 0 1 4 0"/><circle cx="12" cy="19" r=".6" fill="currentColor"/></svg>';
const BATT = (p) => `<svg viewBox="0 0 26 14" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="1" y="1.5" width="21" height="11" rx="3"/><path d="M24.5 5v4" stroke-linecap="round"/><rect x="3.2" y="3.7" width="${Math.max(1.5, 16.6 * p / 100).toFixed(1)}" height="6.6" rx="1.4" fill="currentColor" stroke="none"/></svg>`;

const fmtMin = (simSec) => {
  const m = Math.round((simSec * TIME_SCALE) / 60);
  return m < 1 ? '< 1 min' : `${m} min`;
};
const fmtClock = (simSec) => {
  const s = Math.round(simSec * TIME_SCALE);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};

class UI {
  constructor(shadow, handlers, floors = []) {
    this.h = handlers;
    shadow.innerHTML = `<style>${CSS}</style>
<div class="olv v-floor" part="root">
  <canvas class="map" aria-hidden="true"></canvas>
  <canvas class="scene" tabindex="-1" role="img" aria-label="Isometric cutaway of Building A, Floor 1: robots from different vendors move through rooms, use automatic doors and ride two lifts. Use the robot buttons to see details."></canvas>
  <div class="layer floor"></div>
  <svg class="layer conn" aria-hidden="true"><path d=""/><circle r="3" cx="-10" cy="-10"/></svg>
  <div class="layer tags"></div>
  <div class="layer events" aria-hidden="true"></div>
  <div class="pins" aria-label="Sites"><button class="pin off" tabindex="-1" type="button" aria-label="Open ${SITE.name}, ${SITE.sub}">
    <span class="mk" aria-hidden="true"><svg viewBox="0 0 44 44"><path d="M10 3h24a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8h-7.2L22 44l-4.8-5H10a8 8 0 0 1-8-8V11a8 8 0 0 1 8-8Z" fill="var(--pinbg,#fff)"/>
      <path d="M22 8.6 31.6 14 22 19.4 12.4 14Z" fill="var(--pin-t,#fff)" stroke="var(--blue)" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M12.4 14 22 19.4v13.2l-9.6-5.4Z" fill="var(--pin-l,#E3ECF8)" stroke="var(--blue)" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M22 19.4 31.6 14v13.2L22 32.6Z" fill="var(--pin-r,#C7D8F0)" stroke="var(--blue)" stroke-width="1.3" stroke-linejoin="round"/>
      <path d="M12.4 18.4 22 23.8l9.6-5.4M12.4 22.8 22 28.2l9.6-5.4" fill="none" stroke="var(--blue)" stroke-width="1" stroke-linejoin="round" opacity=".65"/></svg><i></i></span>
    <span class="lb"><b>${SITE.name}</b><span>${SITE.sub}</span><em>Open building ›</em></span></button></div>
  <div class="bhov" aria-hidden="true"><b></b><span></span><em></em></div>
  <nav class="crumbs" aria-label="Location"></nav>
  <nav class="ctrl" aria-label="Controls">
    <div class="grp play">
      <button class="rb primary" data-a="play" data-tip="Pause  Space" aria-label="Pause">${icon('pause')}</button>
      <hr aria-hidden="true">
      <button class="rb sp" data-a="fast" data-tip="Speed ×2  ]" aria-label="Double speed" aria-pressed="false">×2</button>
    </div>
    <div class="grp">
      <button class="rb" data-a="zin" data-tip="Zoom in  +" aria-label="Zoom in">${icon('zoomIn')}</button>
      <button class="rb" data-a="fit" data-tip="Fit view  0" aria-label="Fit view">${icon('fit')}</button>
      <button class="rb" data-a="zout" data-tip="Zoom out  −" aria-label="Zoom out">${icon('zoomOut')}</button>
    </div>
  </nav>
  <div class="fsw" role="group" aria-label="Floor">
    <div class="grp floors">
      <span class="rb lab" data-tip="Floor" aria-hidden="true">${icon('layers')}</span>
      <hr aria-hidden="true">
      ${[...floors].reverse().map((f) => `<button class="rb fl" data-a="floor:${f.floor}" aria-pressed="false" data-tip="Floor ${f.floor} · ${f.name}  ${f.floor}" aria-label="Floor ${f.floor}, ${f.name}">${f.floor}</button>`).join('')}
    </div>
  </div>
  <div class="topr">
    <div class="grp row">
      <button class="rb" data-a="theme" data-tip="Dark theme  T" aria-label="Switch to dark theme">${icon('moon')}</button>
    </div>
  </div>
  <div class="pickbar" role="status" hidden><i></i><span class="pk-t">Select a room or corridor to clean</span><button class="pk-x" type="button">Cancel</button></div>
  <aside class="card" aria-label="Details" aria-hidden="true">
    <div class="stage">
      <div class="floor"></div>
      <canvas class="preview" aria-hidden="true"></canvas>
      <div class="disp" hidden><div class="num"><span>1</span></div><small>Current floor</small></div>
      <div class="srow">
        <span class="pill" data-s="work"><i></i><span class="pt">Working</span></span>
        <div class="meters"><span class="batt"><span class="bi"></span><span class="bv">78%</span></span><span class="sig" title="Signal">${WIFI}</span></div>
      </div>
    </div>
    <div class="idrow"><div><h3 class="nm">Robot</h3><p class="sub">Vendor · ID</p></div><button class="x" aria-label="Close details">${icon('close')}</button></div>
    <div class="loc">${icon('pin')}<span class="lt">Building A</span></div>
    <div class="st" data-k="work" aria-live="polite">
      <div class="t"><span class="tt">Task</span><span class="pct">0%</span></div>
      <div class="bar"><i></i></div>
      <div class="b"><span class="bd">In progress</span><span class="be">—</span></div>
    </div>
    <dl class="det" hidden></dl>
    <div class="acts"><button class="btn btn2" data-a="details" aria-expanded="false">Details</button><button class="btn btn1" data-a="follow" aria-pressed="false">${icon('track')}<span>Follow</span></button><button class="btn btn1" data-a="act" hidden>${icon('area')}<span>New task</span></button></div>
  </aside>
  <div class="note">Simulated demo data</div>
  <div class="hint">Click a robot or a lift to see its status</div>
  <div class="sr" aria-live="polite"></div>
</div>`;
    const $ = (s) => shadow.querySelector(s);
    this.root = $('.olv'); this.canvas = $('canvas.scene'); this.preview = $('canvas.preview');
    this.floorLayer = $('.layer.floor'); this.tagLayer = $('.layer.tags'); this.evLayer = $('.layer.events');
    this.conn = $('svg.conn path'); this.connDot = $('svg.conn circle');
    this.hintEl = $('.hint'); this.srEl = $('.sr');
    this.card = $('.card');
    this.c = {
      stage: $('.stage'), disp: $('.disp'), dispNum: $('.disp .num'), pill: $('.pill'), pt: $('.pill .pt'), batt: $('.batt'), bi: $('.batt .bi'), bv: $('.batt .bv'), sig: $('.sig'),
      nm: $('.nm'), sub: $('.sub'), lt: $('.lt'), st: $('.st'), tt: $('.st .tt'), pct: $('.st .pct'), bar: $('.bar i'), bd: $('.st .bd'), be: $('.st .be'),
      det: $('.det'), detBtn: $('[data-a=details]'), follow: $('[data-a=follow]'), act: $('[data-a=act]'), x: $('.x'),
    };
    this.pickbar = $('.pickbar'); this.pickText = $('.pk-t'); this.ctrlEl = $('.ctrl'); this.toprEl = $('.topr');
    this.mapCanvas = $('canvas.map'); this.pinsEl = $('.pins'); this.pin = $('.pin'); this.crumbs = $('.crumbs'); this.noteEl = $('.note');
    this.bhov = $('.bhov'); this.bhovB = $('.bhov b'); this.bhovS = $('.bhov span'); this.bhovE = $('.bhov em');
    this.pin.addEventListener('click', (e) => { e.stopPropagation(); handlers.site && handlers.site(this.pin); });
    this.crumbs.addEventListener('click', (e) => { const b = e.target.closest('button[data-go]'); if (b && b.getAttribute('aria-current') !== 'page') handlers.go && handlers.go(b.dataset.go); });
    $('.pk-x').addEventListener('click', () => handlers.cancelPick());
    this.c.act.addEventListener('click', () => { const m = this.c.act.dataset.mode; if (m === 'resolve') handlers.resolve(); else if (m === 'task' || m === 'pick') handlers.task(); });
    this.floorBtns = [...shadow.querySelectorAll('.rb.fl')];
    this.btn = {}; shadow.querySelectorAll('.rb[data-a]').forEach((b) => (this.btn[b.dataset.a] = b));
    shadow.querySelectorAll('.rb[data-a]').forEach((b) => b.addEventListener('click', () => handlers.control(b.dataset.a)));
    this.c.x.addEventListener('click', () => handlers.close());
    this.c.follow.addEventListener('click', () => handlers.follow());
    this.c.detBtn.addEventListener('click', () => {
      const open = this.c.det.hidden;
      this.c.det.hidden = !open; this.c.detBtn.setAttribute('aria-expanded', String(open));
      handlers.details && handlers.details(open);
    });
    this.tags = new Map(); this.liftTags = new Map(); this.floorLabels = []; this.events = []; this._cache = {};
    this._p = [0, 0];
  }

  /* ---------------------------------------------------------- tags */
  setRobots(robots) {
    for (const r of robots) {
      const b = document.createElement('button');
      b.className = 'tag'; b.dataset.id = r.id; b.dataset.s = 'work';
      b.innerHTML = `<span class="d"></span><span>${r.id}</span><span class="k">· ${r.kind}</span>`;
      b.setAttribute('aria-label', `${r.id}, ${r.model}`);
      b.addEventListener('click', (e) => { e.stopPropagation(); this.h.select({ type: 'robot', id: r.id }); });
      this.tagLayer.appendChild(b);
      this.tags.set(r.id, { el: b, s: '', hidden: false });
    }
  }
  setLifts(lifts) {
    for (const l of lifts) {
      const b = document.createElement('button');
      b.className = 'ltag'; b.dataset.id = l.id;
      b.innerHTML = `<b>${l.id}</b><span>Lift ${l.id}</span><span class="fl">1</span><i></i>`;
      b.setAttribute('aria-label', `Lift ${l.id}`);
      b.addEventListener('click', (e) => { e.stopPropagation(); this.h.select({ type: 'lift', id: l.id }); });
      this.tagLayer.appendChild(b);
      this.liftTags.set(l.id, { el: b, fl: b.querySelector('.fl'), arr: b.querySelector('i'), last: '' });
    }
  }
  setFloorLabels(list) {
    this.floorLayer.textContent = '';
    this.floorLabels = list.map((l) => {
      const d = document.createElement('div');
      d.className = 'floorlbl'; d.innerHTML = `<span>${l.t}</span>`;
      this.floorLayer.appendChild(d);
      return { ...l, el: d, on: true };
    });
  }
  /** iso floor labels: re-projected only when the camera changes; fa = visibility of each floor */
  layoutFloorLabels(cam, fa = {}) {
    const k = cam.pxPerUnit, s = 0.36 / 12, m = k * s;
    const a = 0.70710678 * m, b = 0.40824829 * m;
    const show = m > 0.62;
    for (const l of this.floorLabels) {
      const f = fa[l.floor ?? 1] ?? 1, on = show && f > 0.02;
      if (on !== l.on) { l.el.style.display = on ? '' : 'none'; l.on = on; }
      if (!on) continue;
      cam.project(l.x, levelY(l.floor ?? 1) + 0.01, l.z, this._p);
      l.el.style.transform = `matrix(${a.toFixed(4)},${b.toFixed(4)},${(-a).toFixed(4)},${b.toFixed(4)},${this._p[0].toFixed(1)},${this._p[1].toFixed(1)})`;
      l.el.style.opacity = f > 0.98 ? '' : f.toFixed(2);
    }
  }

  /** per-frame: move tags, chips and connector. visible(r): the robot is on screen; floorY: floor on screen */
  frame(cam, sim, sel, now, visible = () => true, floorY = 0) {
    const p = this._p;
    this._visible = visible;
    for (const r of sim.robots) {
      const t = this.tags.get(r.id);
      const hide = r.hidden || r.alpha < 0.35 || !visible(r);
      if (hide !== t.hidden) { t.el.hidden = hide; t.hidden = hide; }
      if (hide) continue;
      cam.project(r.x, r.y + r.h + 0.22, r.z, p);
      t.el.style.transform = `translate3d(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px,0)`;
      this._fadeAt(t, p[0], p[1] - 12);
      const s = r.status === 'attention' ? 'warn' : 'work';
      if (s !== t.s) { t.el.dataset.s = s; t.s = s; }
      const isSel = sel && sel.type === 'robot' && sel.id === r.id;
      if (isSel !== t.sel) { t.el.classList.toggle('sel', isSel); t.sel = isSel; }
    }
    // lift tags: the two shafts sit close together, so a tag that would overlap its
    // neighbour is lifted above it instead of hiding it
    let prev = null;
    for (const l of sim.lifts) {
      const t = this.liftTags.get(l.id);
      const key = `${l.display}|${l.state === 'moving' ? l.dir : 0}`;
      if (key !== t.last) { t.fl.textContent = `· ${l.display}`; t.arr.textContent = l.state === 'moving' ? (l.dir > 0 ? '▲' : '▼') : ''; t.last = key; t.w = 0; }
      if (!t.w) t.w = t.el.offsetWidth || 64;
      cam.project(l.x, Math.max(l.y, floorY) + 2.45, l.z + 1.0, p);
      let x = p[0], y = p[1];
      if (prev && Math.abs(x - prev.x) < (t.w + prev.w) / 2 + 6 && Math.abs(y - prev.y) < 30) y = prev.y - 30;
      t.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      this._fadeAt(t, x, y - 12);
      t.x = x; t.y = y; prev = t;
      const isSel = sel && sel.type === 'lift' && sel.id === l.id;
      if (isSel !== t.sel) { t.el.classList.toggle('sel', isSel); t.sel = isSel; }
    }
    // event chips: a robot's own news rides just above its tag; nothing slides under the card
    const cr = this.cardOpen && !this.narrow ? this._cardRect : null;
    const placed = [];
    for (const e of this.events) {
      const r = e.rid ? sim.robots.find((q) => q.id === e.rid) : null;
      if (r && !r.hidden && visible(r)) { cam.project(r.x, r.y + r.h + 0.22, r.z, p); p[1] -= this.narrow ? 26 : 30; }
      else cam.project(e.x, e.y, e.z, p);
      let x = p[0], y = p[1];
      if (cr && x + e.w / 2 > cr.left - 10 && y > cr.top - 8 && y - 30 < cr.top + cr.height) x = cr.left - 10 - e.w / 2;
      // never stack two chips on top of each other: the later one steps up
      for (let k = 0; k < 4; k++) {
        const hit = placed.find((q) => Math.abs(q.x - x) < (q.w + e.w) / 2 + 4 && Math.abs(q.y - y) < 28);
        if (!hit) break;
        y = hit.y - 28;
      }
      placed.push({ x, y, w: e.w });
      e.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      if (!e.out && now > e.until) { e.out = true; e.el.classList.add('out'); }
    }
    this.events = this.events.filter((e) => { if (now > e.until + 0.4) { e.el.remove(); return false; } return true; });
    // connector: selected entity → card
    this._connector(cam, sim, sel, floorY);
  }

  /** tags fade out with the scene where it meets the edges of the element */
  _fadeAt(t, x, y) {
    const W = this.vw || 1e4, H = this.vh || 1e4, fx = this.narrow ? 14 : 28, fy = this.narrow ? 36 : 52;
    const k = Math.min(1, Math.max(0, Math.min(x, W - x) / fx), Math.max(0, Math.min(y - 6, H - y) / fy));
    const o = k > 0.98 ? '' : k.toFixed(2);
    if (o !== t.o) { t.el.style.opacity = o; t.el.style.pointerEvents = k < 0.3 ? 'none' : ''; t.o = o; }
  }

  _connector(cam, sim, sel, floorY = 0) {
    const off = () => { if (this._connOn) { this.conn.setAttribute('d', ''); this.connDot.setAttribute('cx', -10); this._connOn = false; } };
    if (!sel || !this.cardOpen || this.narrow || !this._cardRect) return off();
    let x, y, z;
    if (sel.type === 'robot') { const r = sim.robots.find((q) => q.id === sel.id); if (!r || r.hidden || !this._visible(r)) return off(); x = r.x; y = r.y + r.h + 0.22; z = r.z; }
    else { const l = sim.lifts.find((q) => q.id === sel.id); x = l.x; y = Math.max(l.y, floorY) + 2.45; z = l.z + 1.0; }
    const p = cam.project(x, y, z, this._p), cr = this._cardRect;
    const sx = p[0], sy = p[1] - 11;                      // middle of the tag
    const gx = cr.left - 30;
    if (sx > gx - 30) return off();
    const ey = Math.min(Math.max(sy, cr.top + 48), cr.top + cr.height - 48);
    const d = `M${(sx + 26).toFixed(1)} ${sy.toFixed(1)}H${gx.toFixed(1)}V${ey.toFixed(1)}H${(cr.left - 3).toFixed(1)}`;
    this.conn.setAttribute('d', d);
    this.connDot.setAttribute('cx', (cr.left - 3).toFixed(1)); this.connDot.setAttribute('cy', ey.toFixed(1));
    this._connOn = true;
  }

  /** chips belong to the floor they happened on: let them go when the view moves to another floor */
  clearEvents() { for (const e of this.events) if (!e.out) { e.out = true; e.until = 0; e.el.classList.add('out'); } }
  /** news about a robot itself (`e.own`) rides above that robot's tag; the rest stays where it happened */
  pushEvent(e, now) {
    if (this.events.length >= 4) { const o = this.events.shift(); o.el.remove(); }
    const d = document.createElement('div');
    d.className = 'ev'; d.dataset.t = e.type; d.innerHTML = `<i></i>${e.text}`;
    this.evLayer.appendChild(d);
    this.events.push({ el: d, x: e.x, y: e.y, z: e.z, rid: e.own ? e.robot : null, w: d.offsetWidth || 120, until: now + 2.6, out: false });
  }

  /* -------------------------------------------------------- controls */
  setPlaying(on) {
    const b = this.btn.play;
    b.innerHTML = icon(on ? 'pause' : 'play');
    b.setAttribute('aria-label', on ? 'Pause' : 'Play'); b.dataset.tip = on ? 'Pause  Space' : 'Play  Space';
  }
  setSpeed(x) {
    const b = this.btn.fast, on = x === 2;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    b.dataset.tip = on ? 'Normal speed  [' : 'Speed ×2  ]';
  }
  setTheme(t) {
    const b = this.btn.theme;
    b.innerHTML = icon(t === 'dark' ? 'sun' : 'moon');
    const l = t === 'dark' ? 'Light theme' : 'Dark theme';
    b.dataset.tip = `${l}  T`; b.setAttribute('aria-label', `Switch to ${l.toLowerCase()}`);
  }
  setFloor(k) {
    for (const b of this.floorBtns) b.setAttribute('aria-pressed', String(b.dataset.a === `floor:${k}`));
    this.canvas.setAttribute('aria-label', `Isometric cutaway of Building A, Floor ${k}: robots from different vendors move through rooms, use automatic doors and ride two lifts between floors. Use the robot buttons to see details.`);
  }
  /* ---------------------------------------------------- views (v3) */
  /** map · building · floor: which controls show, the breadcrumb, the hint */
  setView(view, info = {}, opt = {}) {
    const R = this.root;
    for (const v of ['map', 'building', 'floor']) R.classList.toggle(`v-${v}`, v === view);
    this.view = view;
    const sep = icon('chev', 'sep');
    const crumb = (go, ic, label, cur) => `<button type="button" data-go="${go}"${cur ? ' aria-current="page"' : ''}>${icon(ic)}<span>${label}</span></button>`;
    let h = crumb('map', 'globe', 'Europe', view === 'map');
    if (view !== 'map') h += sep + crumb('building', 'building', SITE.name, view === 'building');
    if (view === 'floor') h += sep + `<button type="button" data-go="floor" aria-current="page"><span>Floor ${info.floor} <em>· ${info.name}</em></span></button>`;
    this.crumbs.innerHTML = h;
    const aria = { map: `Map of Europe with the demo site ${SITE.name} in Munich. Use the pin to open the building.`,
      building: `${SITE.name}: a five-storey building on a street, drawn as frosted glass. Choose a floor with the number keys 1 to 3, or with the arrow keys and Enter.`,
      floor: `Isometric cutaway of ${SITE.name}, Floor ${info.floor}: robots from different vendors move through rooms, use automatic doors and ride two lifts between floors. Use the robot buttons to see details.` };
    this.canvas.setAttribute('aria-label', aria[view]);
    this.noteEl.textContent = view === 'map' ? 'Map: Natural Earth · Simulated demo data' : 'Simulated demo data';
    if (opt.hint === false) this.hideHint(); else this.viewHint();
    if (view !== 'building') this.setBuildingHover(null);
    if (view !== 'map') { this.pin.classList.add('off'); this.pin.tabIndex = -1; this._pinOn = false; }
  }
  /** a one-line hint the first time a view is shown */
  viewHint() {
    const hints = { map: 'Click the building to open it', building: 'Click a floor to open it', floor: 'Click a robot or a lift to see its status' };
    const v = this.view;
    if (!this._hinted) this._hinted = {};
    if (this._hinted[v]) return this.hideHint();
    this._hinted[v] = true;
    this.hintEl.textContent = hints[v];
    this.hintEl.classList.remove('gone'); clearTimeout(this._hintT); this._hintT = setTimeout(() => this.hideHint(), 7000);
  }
  /** the views cross over: the scene canvas fades, controls stay put */
  setMoving(on) { this.root.classList.toggle('moving', !!on); }
  setSceneAlpha(a) { const o = a > 0.999 ? '' : a.toFixed(3); if (o !== this._sa) { this.canvas.style.opacity = o; this.canvas.style.visibility = a < 0.001 ? 'hidden' : ''; this._sa = o; } }
  /** place the site pin over the map (alpha 0 hides it) */
  layoutPins(map, x, y, alpha) {
    const on = alpha > 0.5;
    if (on !== this._pinOn) { this.pin.classList.toggle('off', !on); this.pin.tabIndex = on ? 0 : -1; this._pinOn = on; }
    const p = map.toScreen(x, y);
    this.pin.style.transform = `translate3d(${(p[0] - 22).toFixed(1)}px,${(p[1] - 48).toFixed(1)}px,0)`;
  }
  /** the floor under the pointer in the building view: { title, sub, action, ok, x, y } or null */
  setBuildingHover(h) {
    const el = this.bhov;
    if (!h) { if (this._bh) { el.classList.remove('on'); this._bh = null; } return; }
    const key = `${h.title}|${h.sub}|${h.ok}`;
    if (key !== this._bh) { this.bhovB.textContent = h.title; this.bhovS.textContent = h.sub; this.bhovE.textContent = h.action; el.classList.toggle('no', !h.ok); el.classList.add('on'); this._bh = key; }
    el.style.transform = `translate3d(${h.x.toFixed(1)}px,${h.y.toFixed(1)}px,0)`;
  }
  /** "New task" mode: a bar asks for an area; the card steps aside on small screens */
  setPicking(on, r) {
    this.pickbar.hidden = !on;
    this.root.classList.toggle('picking', on);
    this.canvas.classList.toggle('picking', on);
    if (on) this.setPickTarget(null, r);
  }
  setPickTarget(name, r, blocked = false) {
    if (r) this._pickWho = r.id;
    this.pickbar.classList.toggle('no', !!blocked);
    this.pickText.textContent = name ? (blocked ? `${name} · too tight for ${this._pickWho}` : `Clean · ${name}`) : `Select a room or corridor for ${this._pickWho || 'the robot'} to clean`;
  }
  hideHint() { this.hintEl.classList.add('gone'); }
  announce(t) { this.srEl.textContent = t; }

  /* ------------------------------------------------------------ card */
  openCard(open) {
    this.cardOpen = open;
    this.card.classList.toggle('on', open);
    this.root.classList.toggle('carded', open);
    this.card.setAttribute('aria-hidden', String(!open));
    if (!open) { this.c.det.hidden = true; this.c.detBtn.setAttribute('aria-expanded', 'false'); }
    this.measureCard();
  }
  measureCard() {
    // layout box, not the on-screen rect: the card may still be sliding in (transform)
    const c = this.card;
    this._cardRect = { left: c.offsetLeft, top: c.offsetTop, width: c.offsetWidth, height: c.offsetHeight };
    this.vw = this.root.clientWidth; this.vh = this.root.clientHeight;
    this.narrow = this.vw < 760;
    for (const t of this.liftTags.values()) t.w = 0;     // tag widths change with the layout
    this.placeControls();
  }
  /** the controls on the right: centred; with a card open, between the theme button and the card,
   *  or beside the card when there is no room above it */
  placeControls() {
    const c = this.ctrlEl, st = c.style;
    const reset = () => { c.classList.remove('row'); st.top = st.right = st.transform = ''; };
    if (this.narrow || !this.cardOpen || !this._cardRect) return reset();
    const cr = this._cardRect, t = this.toprEl, top = t.offsetTop + t.offsetHeight + 12, free = cr.top - 12 - top;
    c.classList.remove('row');
    const colH = c.offsetHeight;
    if (colH <= free) { st.top = `${Math.round(top + (free - colH) / 2)}px`; st.transform = 'none'; st.right = ''; return; }
    c.classList.add('row');
    const rowH = c.offsetHeight;
    if (rowH <= free) { st.top = `${Math.round(top + (free - rowH) / 2)}px`; st.transform = 'none'; st.right = ''; return; }
    reset(); st.right = `${24 + cr.width + 40}px`;        // a very short window: beside the card
  }
  get cardRect() { return this._cardRect; }
  setFollow(on) { this.c.follow.setAttribute('aria-pressed', String(on)); this.c.follow.querySelector('span').textContent = on ? 'Following' : 'Follow'; }

  _set(el, key, val, prop = 'textContent') {
    if (this._cache[key] === val) return;
    this._cache[key] = val; el[prop] = val;
  }

  renderRobot(r, sim, opt = {}) {
    const c = this.c;
    // actions: Follow · Resolve issue (an incident) · New task (cleaners)
    const mode = opt.resolve ? 'resolve' : opt.clean ? (opt.picking ? 'pick' : 'task') : 'follow';
    if (this._cache.mode !== mode || this._cache.cleanOk !== opt.cleanOk) {
      this._cache.mode = mode; this._cache.cleanOk = opt.cleanOk;
      const a = c.act, f = c.follow;
      a.hidden = mode === 'follow'; a.dataset.mode = mode;
      f.hidden = mode === 'resolve';
      f.classList.toggle('ic', mode === 'task' || mode === 'pick'); f.classList.toggle('btn2', mode === 'task' || mode === 'pick'); f.classList.toggle('btn1', mode === 'follow');
      if (mode === 'task' || mode === 'pick') f.dataset.tip = 'Follow'; else delete f.dataset.tip;
      a.className = `btn ${mode === 'pick' ? 'btn2' : 'btn1'}${mode === 'resolve' ? ' warn' : ''}`;
      a.innerHTML = mode === 'resolve' ? `${icon('fix')}<span>Resolve issue</span>` : mode === 'pick' ? `${icon('close')}<span>Cancel</span>` : `${icon('area')}<span>New task</span>`;
      a.style.flex = '1';
      a.disabled = mode === 'task' && !opt.cleanOk;
      if (a.disabled) a.dataset.tip = 'Available once the robot is out of the lift'; else delete a.dataset.tip;
    }
    const [label, s] = STATUS[r.status] || STATUS.working;
    c.disp.hidden = true; this.preview.hidden = false; c.batt.hidden = false; c.sig.hidden = false;
    c.pill.dataset.s = s;
    this._set(c.pt, 'pt', label);
    const b = Math.round(r.battery);
    this._set(c.bv, 'bv', `${b}%`);
    this._set(c.bi, 'bi', BATT(b), 'innerHTML');
    if (r.signal === 'Weak') c.sig.setAttribute('data-weak', ''); else c.sig.removeAttribute('data-weak');
    c.sig.title = `Signal: ${r.signal.toLowerCase()}`;
    this._set(c.nm, 'nm', r.model);
    this._set(c.sub, 'sub', `${r.vendor} · ${r.code} · ${r.id}`);
    this._set(c.lt, 'lt', r.location);
    const t = r.task || {};
    const k = t.kind === 'issue' ? 'issue' : t.kind === 'ready' ? 'ready' : t.kind === 'charge' ? 'charge' : 'work';
    if (c.st.dataset.k !== k) c.st.dataset.k = k;
    const ic = k === 'issue' ? icon('warn') : k === 'ready' ? icon('check') : k === 'charge' ? icon('bolt') : t.kind === 'lift' ? icon('lift') : '';
    this._set(c.tt, 'tt', `${ic}<span>${t.title || ''}</span>`, 'innerHTML');
    const pr = t.progress != null ? Math.round(t.progress * 100) : null;
    this._set(c.pct, 'pct', pr != null && k !== 'charge' ? `${pr}%` : (k === 'charge' ? `${b}%` : ''));
    c.bar.style.transform = `scaleX(${pr != null ? (pr / 100).toFixed(3) : t.kind === 'lift' ? 1 : 0})`;
    this._set(c.bd, 'bd', t.sub || '');
    let e = '';
    if (k === 'issue') e = `Waiting for ${fmtClock(t.paused || 0)}`;
    else if (k === 'ready') e = `Battery ${b}%`;
    else if (k === 'charge') e = t.etaSec > 0.5 ? `Ready in ~${fmtMin(t.etaSec)}` : 'Almost full';
    else if (t.kind === 'lift') e = r.lift ? `Floor ${r.lift.display}` : 'Lift requested';
    else if (t.kind === 'done') e = 'Done';
    else if (t.etaSec > 0.3) e = `${fmtMin(t.etaSec)} left`;
    else e = '—';
    this._set(c.be, 'be', e);
    if (!c.det.hidden) {
      const le = r.lastEvent;
      const ago = le ? Math.max(0, Math.round((sim.t - le.t) * TIME_SCALE)) : null;
      const rows = [
        ['Type', `${r.kind} robot`], ['Speed', `${(r.v * 0.9).toFixed(2)} m/s`], ['Signal', r.signal],
        ['Next stop', r.hidden ? (r.place || '—') : (r.nextStop || '—')],
        ['Last event', le ? `${le.text.replace(`${r.id} · `, '')} · ${ago < 60 ? `${ago}s` : `${Math.round(ago / 60)} min`} ago` : '—'],
        ['Odometer', `${(r.dist * 0.9).toFixed(0)} m today`],
      ];
      this._set(c.det, 'det', rows.map(([a, v]) => `<dt>${a}</dt><dd>${v}</dd>`).join(''), 'innerHTML');
    }
  }

  renderLift(l) {
    const c = this.c;
    if (this._cache.mode !== 'lift') {
      this._cache.mode = 'lift'; this._cache.cleanOk = undefined;
      c.act.hidden = true; c.follow.hidden = false; delete c.follow.dataset.tip;
      c.follow.classList.remove('ic', 'btn2'); c.follow.classList.add('btn1');
    }
    c.disp.hidden = false; this.preview.hidden = true; c.batt.hidden = true; c.sig.hidden = true;
    const moving = l.state === 'moving', open = l.state === 'open' || l.state === 'opening';
    const s = moving || open ? 'work' : 'idle';
    c.pill.dataset.s = s;
    this._set(c.pt, 'pt', moving ? (l.dir > 0 ? 'Moving up' : 'Moving down') : open ? 'Doors open' : l.state === 'closing' ? 'Doors closing' : 'Idle');
    const arrow = moving ? (l.dir > 0 ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 5 4 15h16L12 5Z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 19 4 9h16l-8 10Z"/></svg>') : '';
    this._set(c.dispNum, 'dn', `<span>${l.display}</span>${arrow}`, 'innerHTML');
    this._set(c.nm, 'nm', l.name);
    this._set(c.sub, 'sub', 'Passenger lift · connected to Olivaw (demo)');
    this._set(c.lt, 'lt', `${LAYOUT.building} · Lift core · Floors B1–4`);
    c.st.dataset.k = 'work';
    this._set(c.tt, 'tt', `${icon('lift')}<span>${l.statusText}</span>`, 'innerHTML');
    this._set(c.pct, 'pct', '');
    c.bar.style.transform = `scaleX(${(l.door).toFixed(3)})`;
    const rider = l.rider ? `Carrying ${l.rider.id} · ${l.rider.model}` : l.job && l.job.r ? `Called by ${l.job.r.id}` : 'No robot on board';
    this._set(c.bd, 'bd', rider);
    this._set(c.be, 'be', `Doors ${l.door > 0.98 ? 'open' : l.door < 0.02 ? 'closed' : 'moving'}`);
    if (!c.det.hidden) {
      const rows = [['Trips', `${l.trips} since 09:41`], ['Queue', l.queue.length ? l.queue.map((q) => q.r.id).join(', ') : 'Empty'], ['Serves', 'Floors B1–4'], ['Interface', 'Lift API (demo)']];
      this._set(c.det, 'det', rows.map(([a, v]) => `<dt>${a}</dt><dd>${v}</dd>`).join(''), 'innerHTML');
    }
  }
}

/* ===== main.js ===== */
/*
 * Olivaw Building — main.js
 * <olivaw-building> custom element: wires renderer, simulation, map and UI together.
 *
 * v3 — three zoom levels, one element:
 *   map       a calm map of Europe with the site pin            (Canvas 2D, map.js)
 *   building  the whole building, frosted, on a minimal street   (WebGL, world.js buildShell/buildStreet)
 *   floor     the cutaway of one floor with the robots (v2)
 * Map → building is a sharp zoom into the pin; building → floor lifts the floors above apart
 * (an exploded view along dashed guides) while the camera dives into the floor; back closes it.
 *
 *   <script type="module" src="olivaw-building.js"></script>
 *   <olivaw-building theme="light" view="map"></olivaw-building>
 *
 * Hero (bare) mode — chrome="off": the scene alone, with a fixed camera fitted into the element's box. No
 * interface, no text, no keyboard, no pan or zoom, no pointer, wheel or touch capture; the page drives it.
 *   view="floor"     the building held open at one floor (the pose of the opening move): robots on the open
 *                    floor, the levels below behind frosted glass, the levels above lifted, the street around
 *   view="building"  the same building closed
 *   view="stack"     floors 1–3 together as an exploded stack, robots on every floor (always bare; it has its own
 *                    renderer, so a page changes between the stack and the other views by replacing the element)
 * The bare views pause off-screen and in hidden tabs, hold one still frame with reduced motion until play(), and
 * begin the simulation again after three hours of it or when a robot stands still for too long (BARE_SPAN).
 *
 * Attributes: theme="light|dark|auto"  autoplay="false"  speed="1|2"  floor="1|2|3"  view="map|building|floor|stack"
 *             chrome="off"  gap="3" (stack: lift between two levels, in floor heights, 0 to 6)
 *             lift="4" (bare floor view: metres the levels above the open floor are lifted; default: they hover high)
 *             above="off" (bare floor view: the levels above the open floor are not shown at all)
 * Methods:    play() pause() setSpeed(x) setTheme(t) setFloor(n) setView(v, { floor }) select(id) fit() zoomBy(f)
 *             robots() anchors() resolveIssue(id) stats()
 * Events:     olv-select {type,id} · olv-theme {theme} · olv-floor {floor} · olv-view {view, floor}
 *             olv-robot {id, type, kind, state, floor}
 */





const SPEEDS = SPEED_STEPS;            // normal · ×2
// simulation seconds per real second at normal speed (×2 doubles it)
const BASE_RATE = 0.5;
const ZMIN = 0.85, ZMAX = 3.4;
// soft fade (CSS px, x / y) where the scene meets the edges of the element, so it melts into the page
const EDGE_WIDE = [28, 52], EDGE_NARROW = [14, 36];
// floor switch: the camera slides while a section plane rises / falls with it (seconds per floor)
const SLIDE_S = 0.9;
const GHOST_RANGE = 4.6;               // outlines of the other levels fade out over this distance (m)

// v3: views and the moves between them (seconds)
const VIEWS = ['map', 'building', 'floor'];
const OPEN_S = 1.85, CLOSE_S = 1.6, MAP_IN_S = 1.55, MAP_OUT_S = 1.4;
const FAR = 46;                        // the building is this much smaller when it rises out of the map
const ROOF_L = 5;                      // the roof is the fifth "level" of the building view
const BLD_LEVELS = [1, 2, 3, 4, 5];
const BLD_ANCHOR = [15, 5.5, 10.6];    // the middle of the building
const SITE_XY = mapProject(SITE.lon, SITE.lat);
const span01 = (p, a, b) => clamp((p - a) / (b - a), 0, 1);
const easeOutC = (p) => 1 - (1 - p) ** 3;
const easeInC = (p) => p * p * p;
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

// ---- hero (bare) mode: chrome="off"
const BARE_DPR = 1.5, BARE_MP = 1.2e6;   // at most 1.5 device px per CSS px and about 1.2 megapixels
const BARE_WARM = 8;                     // seconds simulated before the first frame: robots under way, first traces
// The simulation is checked for three hours (tools/longtest.mjs 10800): no deadlock, no robot through another. Left
// running, it breaks its first deadlock by a pass-through after about 4.1 h and stands still on floor 1 after about
// 8.8 h; operator actions change the timetable and can bring that forward. A page that never reloads must not get
// there, so the bare views begin the simulation again after BARE_SPAN seconds of it, or as soon as a robot has
// stood on its path for BARE_STUCK seconds (the longest wait in a healthy run is about 26 s).
const BARE_SPAN = 10800, BARE_STUCK = 90;
const POSE_UP = 29.5;                    // held-open building: the first level above the open floor hovers at this height (m) …
const POSE_STEP = 1.6;                   // … and every level above it this much further up (as in the opening move)
const POSE_HEAD = 4.4;                   // frame: this much air above the cut of floor 3 (m) — the hovering levels dip into it
const POSE_AWAY = 6;                     // above="off": the lifted levels rise this far past the top of the frame (m) and are not drawn there
const POSE_W = 5.2;                      // how quickly levels, glass and camera settle after setFloor() / setView() (1/s)
const STACK_GAP = 3;                     // stack: extra lift between two levels, in floor heights (gap="0" … "6")
// stack: how strongly the parts of a level are drawn — [the lowest level, the levels above it]
const STACK_LOOK = {
  plate: [1, 0.6],        // room floors: the plates above let the levels below show through
  slab: [1, 0.86],        // slab edges
  wallDecal: [1, 0.7], furn: [0.55, 0.42], furnLine: [0.5, 0.3], furnDecal: [0.6, 0.35], furnGlass: [0.7, 0.5],
  xray: 0.5,              // cabs and riders drawn once more on top of all levels (seen through the floors above)
};
// stack: the theme with lighter glass (no frosting there: panes are plain tints) and a stronger cleaning trace
const STACK_PAL = { glass: { a: 0.15 }, liftGlass: { a: 0.2 }, trail: { a: 0.44 }, lnGlass: { la: 0.5 }, lnGuide: { la: 0.6 } };
// doors that callouts can point at (anchors()): on the main corridor, facing the viewer, the eastern one first
const ANCHOR_DOORS = { 1: ['hub', 'meeting', 'storage'], 2: ['bay', 'board', 'studio'], 3: ['r304', 'r303', 'r301'] };
const ENTRANCE = [30.02, 1.2, 6.7];      // the main entrance on the east front (buildShell)
/** critically damped spring: s = { x, v } one step closer to the goal */
const springTo = (s, goal, w, dt) => { s.v += (w * w * (goal - s.x) - 2 * w * s.v) * dt; s.x += s.v * dt; };

/* ------------------------------------------------- per-frame draw batch */
class Batch {
  constructor() {
    this.inst = {};
    for (const k of UNIT_TYPES) this.inst[k] = { op: new Float32Array(INST_STRIDE * 128), nOp: 0, tr: new Float32Array(INST_STRIDE * 32), nTr: 0 };
    this.decals = { data: new Float32Array(DECAL_STRIDE * 64), n: 0 };
    this.lines = { data: new Float32Array(LINE_STRIDE * 256), n: 0 };
  }
  reset() { for (const k of UNIT_TYPES) { this.inst[k].nOp = 0; this.inst[k].tr && (this.inst[k].nTr = 0); } this.decals.n = 0; this.lines.n = 0; }
  _grow(arr, need) { if (need <= arr.length) return arr; const b = new Float32Array(Math.max(need, arr.length * 2)); b.set(arr); return b; }
  part(type, x, y, z, rot, sx, sy, sz, mat, alpha = 1, glass = false) {
    const I = this.inst[type];
    if (glass) {
      I.tr = this._grow(I.tr, (I.nTr + 1) * INST_STRIDE);
      I.tr.set([x, y, z, rot, sx, sy, sz, mat, alpha], I.nTr++ * INST_STRIDE);
    } else {
      I.op = this._grow(I.op, (I.nOp + 1) * INST_STRIDE);
      I.op.set([x, y, z, rot, sx, sy, sz, mat, alpha], I.nOp++ * INST_STRIDE);
    }
  }
  decal(cx, cy, cz, rot, w, d, shape, mat, alpha = 1, p0 = 0, p1 = 0) {
    const D = this.decals; D.data = this._grow(D.data, (D.n + 1) * DECAL_STRIDE);
    D.data.set([cx, cy, cz, rot, w, d, shape, mat, alpha, p0, p1, 0], D.n++ * DECAL_STRIDE);
  }
  line(a, b, mat, w = 1, period = 0, d0 = 0, flow = 0) {
    const L = this.lines; L.data = this._grow(L.data, (L.n + 1) * LINE_STRIDE);
    L.data.set([a[0], a[1], a[2], b[0], b[1], b[2], mat, w, period, d0, flow], L.n++ * LINE_STRIDE);
  }
  poly(pts, y, mat, w, period, flow) {
    let d = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      this.line([a[0], y, a[1]], [b[0], y, b[1]], mat, w, period, d, flow);
      d += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
  }
}

function robotParts(B, r, t, sel, alpha = r.alpha, x = r.x, y = r.y, z = r.z, h = r.heading) {
  const c = Math.cos(h), s = Math.sin(h);
  for (const [mesh, px, py, pz, sx, sy, sz, mat, tag] of r.T.parts) {
    if (tag === 'parcel' && !r.carry) continue;
    let m = M[mat];
    if (tag === 'led') {
      const st = r.status;
      if (st === 'attention') m = (t * 2.2) % 1 < 0.55 ? M.ledWarn : M.robotDark;
      else if (st === 'charging') m = (t * 0.9) % 1 < 0.6 ? M.ledOk : M.ledIdle;
      else if (st === 'ready') m = M.ledOk;
      else m = M.ledWork;
    }
    B.part(mesh, x + c * px + s * pz, y + py, z - s * px + c * pz, h, sx, sy, sz, m, alpha);
  }
}

/** the frame and floor of a lift cab (no glass), l = a lift of the simulation, y = the height it is drawn at */
function cabFrame(B, l, y, alpha) {
  const [cw, cd] = l.cab, hx = cw / 2, hz = cd / 2;
  B.part('box', l.x, y, l.z, 0, cw, 0.08, cd, M.liftFloor, alpha);
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.part('box', l.x + dx * (hx - 0.035), y + 0.08, l.z + dz * (hz - 0.035), 0, 0.07, 2.02, 0.07, M.liftFrame, alpha);
  for (const dz of [-1, 1]) B.part('box', l.x, y + 2.06, l.z + dz * (hz - 0.035), 0, cw, 0.07, 0.07, M.liftFrame, alpha);
  for (const dx of [-1, 1]) B.part('box', l.x + dx * (hx - 0.035), y + 2.06, l.z, 0, 0.07, 0.07, cd, M.liftFrame, alpha);
  B.part('box', l.x, y + 0.92, l.z - hz + 0.1, 0, cw - 0.3, 0.04, 0.04, M.liftFrame, alpha);
}

/* ======================================================= custom element */
class OlivawBuilding extends HTMLElement {
  static get observedAttributes() { return ['theme', 'speed', 'autoplay', 'floor', 'view', 'gap', 'lift', 'above']; }

  constructor() {
    super();
    this._shadow = this.attachShadow({ mode: 'open' });
    this.cam = new IsoCamera();
    this.batch = new Batch();
    this.pBatch = new Batch();
    this.guides = { data: new Float32Array(LINE_STRIDE * 32), n: 0 };
    this.sel = null; this.follow = false;
    this.speedIdx = SPEEDS.indexOf(1); this.playing = true;
    this.tz = 1; this.tpx = 0; this.tpy = 0;
    this.time = 0; this._last = 0; this._raf = 0;
    this.visible = false; this.pageVisible = !document.hidden;
    this._evT = -1; this._cardT = 0; this._interacted = false;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.theme = 'light'; this._palFrom = null; this._palTo = null; this._palK = 1; this._pal = null;
    this._pointers = new Map();
    // floors: `floor` is the one asked for, `focus` the (animated) level the camera looks at
    this.floor = 1; this.lvl = 1; this._ft = null;
    // per floor: df = drawn (0/1), oa = labels & tags (0…1), pa = its shadow on the page (0…1)
    this.df = {}; this.oa = {}; this.pa = {};
    this.pick = null; this._hoverArea = null;
    // views: `view` = the one shown or being moved to; `vt` = the move under way
    this.view = 'map'; this.vt = null; this._queue = null;
    this._B = { shell: {}, inner: {}, lift: {}, mode: 'bld' };
    this._hoverLevel = null; this._kbLevel = null; this._tintA = {}; this._tintOk = {};
    for (const l of BLD_LEVELS) { this._tintA[l] = 0; this._tintOk[l] = true; }
    // hero (bare) mode: chrome="off"; `stack` = view="stack"; `_st` = last state seen per robot (olv-robot)
    this.bare = false; this.stack = false; this.gap = STACK_GAP; this.liftBy = null; this.noAbove = false;
    this._st = {}; this._ps = null; this._probe = null;
    this._floorState();
  }

  connectedCallback() {
    if (!this.ui) this._setup();
    this._attach();
  }

  _setup() {
    // chrome="off" (and always view="stack"): the scene alone — the page around it drives it and carries the texts
    this.stack = this.getAttribute('view') === 'stack';
    this.bare = this.stack || this.getAttribute('chrome') === 'off';
    if (this.bare) {
      this.dataset.bare = '';
      if (!this.hasAttribute('role')) this.setAttribute('role', 'img');
      if (!this.hasAttribute('aria-label') && !this.hasAttribute('aria-hidden')) this.setAttribute('aria-label', 'Isometric building: robots move on its floors and ride two lifts. Simulated demo data.');
      this._setGap(this.getAttribute('gap')); this._setLift(this.getAttribute('lift')); this.noAbove = this.getAttribute('above') === 'off';
    } else {
      if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
      this.setAttribute('role', 'group');
      this.setAttribute('aria-label', 'Olivaw interactive building');
    }
    this.ui = new UI(this._shadow, {
      control: (a) => this._control(a),
      select: (s) => this.select(s),
      close: () => this.select(null),
      follow: () => this._toggleFollow(),
      resolve: () => this._resolve(),
      task: () => (this.pick ? this._endPick('Cancelled') : this._startPick()),
      cancelPick: () => this._endPick('Cancelled'),
      details: () => { requestAnimationFrame(() => this.ui.measureCard()); this._kick(); },
      site: () => { this._interact(); this.setView('building'); },
      go: (v) => { this._interact(); this.setView(v); },
    }, FLOORS.map((k) => ({ floor: k, name: PLANS[k].name })));
    const attrTheme = this.getAttribute('theme') || 'light';
    this._autoTheme = attrTheme === 'auto';
    this.theme = this._autoTheme ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : attrTheme;
    this.dataset.theme = this.theme; this.ui.setTheme(this.theme);
    if (this.getAttribute('autoplay') === 'false' || this.reduced) this.playing = false;
    const sp = parseFloat(this.getAttribute('speed')); if (SPEEDS.includes(sp)) this.speedIdx = SPEEDS.indexOf(sp);
    const fl = parseInt(this.getAttribute('floor'), 10); if (FLOORS.includes(fl)) { this.floor = this.lvl = fl; }
    const vw = this.getAttribute('view'); if (VIEWS.includes(vw)) this.view = vw;
    if (this.bare) { this.view = this.stack ? 'stack' : vw === 'building' ? 'building' : 'floor'; this.ui.root.classList.add('bare'); }   // no map without its interface
    this._floorState();
    this.ui.setPlaying(this.playing); this.ui.setSpeed(SPEEDS[this.speedIdx]); this.ui.setFloor(this.floor);
    this.ui.setView(this.view, this._viewInfo());
    if (this.bare) { const c = this.ui.canvas; c.removeAttribute('role'); c.setAttribute('aria-hidden', 'true'); }   // the element itself is the picture
    this._onVis = () => { this.pageVisible = !document.hidden; this._last = 0; this._kick(); };
    this._mq = matchMedia('(prefers-color-scheme: dark)');
    this._onScheme = () => { if (this._autoTheme) this.setTheme(this._mq.matches ? 'dark' : 'light'); };
    if (!this.bare) this.addEventListener('keydown', (e) => this._key(e));
    this._io = new IntersectionObserver((es) => {
      for (const e of es) this.visible = e.isIntersecting;
      if (this.visible && !this.renderer && !this._failed) this._init();
      this._kick();
    }, { rootMargin: '240px' });
    this._ro = new ResizeObserver(() => this._resize());
  }

  _attach() {
    this._io.observe(this);
    this._ro.observe(this);
    document.addEventListener('visibilitychange', this._onVis);
    this._mq.addEventListener('change', this._onScheme);
  }

  disconnectedCallback() {
    cancelAnimationFrame(this._raf); this._raf = 0;
    this._io.disconnect(); this._ro.disconnect();
    document.removeEventListener('visibilitychange', this._onVis);
    this._mq.removeEventListener('change', this._onScheme);
    this.visible = false;
  }

  attributeChangedCallback(n, _o, v) {
    if (!this.ui) return;
    if (n === 'theme') { this._autoTheme = v === 'auto'; this.setTheme(this._autoTheme ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : v || 'light'); }
    if (n === 'speed') { const s = parseFloat(v); if (SPEEDS.includes(s)) this.setSpeed(s); }
    if (n === 'autoplay' && v === 'false') this.pause();
    if (n === 'floor') { const k = parseInt(v, 10); if (this.view === 'floor') this.setFloor(k); else if (FLOORS.includes(k)) this.floor = this.lvl = k; }
    if (n === 'view' && VIEWS.includes(v) && v !== this.view) this.setView(v);
    if (n === 'gap' && this.stack) { this._setGap(v); this._fit(); this._kick(); }
    if (n === 'lift' && this.bare && !this.stack) { this._setLift(v); this._fit(); this._kick(); }
    if (n === 'above' && this.bare && !this.stack) { this.noAbove = v === 'off'; this._fit(); this._kick(); }
  }
  _setGap(v) { const g = parseFloat(v); this.gap = g >= 0 && g <= 6 ? g : STACK_GAP; }
  _setLift(v) { const m = parseFloat(v); this.liftBy = m >= 0 && m <= 60 ? m : null; }

  /* ------------------------------------------------------------ init */
  _init() {
    try {
      this.world = buildWorld();
      this.sim = new Sim(this.world);
      this.renderer = new Renderer(this.ui.canvas, this.stack ? { stack: true } : undefined);
    } catch (err) {
      this._failed = true;
      if (this.bare) this.dataset.failed = '';      // no text in bare mode: the page shows its own still instead
      const fb = document.createElement('div');
      fb.className = 'fallback';
      fb.textContent = 'This interactive view needs WebGL 2. Please open it in an up-to-date browser.';
      this.ui.root.appendChild(fb);
      console.warn('[olivaw-building]', err);
      return;
    }
    const R = this.renderer;
    if (this.stack) this._initStack();
    else {
      for (const k of FLOORS) {
        const F = this.world.floors[k], set = `f${k}`;
        for (const kind of ['opaque', 'floor', 'glass', 'lines', 'decals', 'glassLines']) R.setStatic(kind, F[kind], set);
        R.setStatic('decals', F.page, `p${k}`);
        const cov = this.sim.covs[k];
        R.initCoverage(cov.w, cov.h, cov.data, set);
      }
      // the building view: one set per level of the frosted volume, the roof, the street
      const shell = buildShell(), street = buildStreet();
      for (const l of SHELL_LEVELS) for (const kind of ['glass', 'opaque', 'glassLines', 'lines']) R.setStatic(kind, shell.levels[l][kind], `b${l}`);
      for (const kind of ['glass', 'opaque', 'glassLines', 'lines']) R.setStatic(kind, shell.roof[kind], `b${ROOF_L}`);
      for (const kind of ['lines', 'decals', 'opaque']) R.setStatic(kind, street[kind], 'st');
    }
    const cov = this.sim.covs[1];
    this.plan = new Float32Array([cov.x0, cov.z0, 1 / (cov.w / cov.res), 1 / (cov.h / cov.res)]);
    this._pal = Float32Array.from(this._palData(this.theme));
    R.setPalette(Uint8Array.from(this._pal), MAT_NAMES.length);
    R.onRestore = () => { R.setPalette(Uint8Array.from(this._pal), MAT_NAMES.length); this._kick(); };
    this.cam.center = [(PLAN.x0 + PLAN.x1) / 2, levelY(this.lvl), (PLAN.z0 + PLAN.z1) / 2];
    if (this.bare) {
      // no overlay to fill and no input to bind; the camera of the bare views is measured from height 0
      this.cam.center[1] = 0;
      for (let i = 0; i < 60 * BARE_WARM; i++) this.sim.step(1 / 60);
      this._robotStates();
      this._resize();
      if (this._pendingSel) { const p = this._pendingSel; this._pendingSel = null; this.select(p); }
      return;
    }
    this.ui.setRobots(this.sim.robots); this.ui.setLifts(this.sim.lifts);
    this.ui.setFloorLabels(FLOORS.flatMap((k) => this.world.floors[k].labels));
    this.map = new MapView(this.ui.mapCanvas, { onChange: () => this.ui.layoutPins(this.map, SITE_XY[0], SITE_XY[1], this._pinA ?? 0) });
    this.map.setTheme(this.theme);
    // warm up so the first frame already shows motion and a bit of cleaning
    for (let i = 0; i < 120; i++) this.sim.step(1 / 60);
    this._floorState();
    for (const r of this.sim.robots) { r.vis = r.inCab ? 1 : this.oa[r.floor] || 0; r.dv = this.df[r.floor] || r.inCab ? 1 : 0; }
    this._bindPointer();
    this._bindMap();
    this._resize();
    if (this._pendingSel) { const p = this._pendingSel; this._pendingSel = null; requestAnimationFrame(() => this.select(p)); }
  }

  _initPreview() {
    if (this.pr || this.pFailed) return;
    try { this.pr = new Renderer(this.ui.preview); }
    catch (e) { this.pFailed = true; return; }
    this.pr.setPalette(Uint8Array.from(this._pal), MAT_NAMES.length);
    this.pcam = new IsoCamera();
    this.pr.onRestore = () => { this.pr.setPalette(Uint8Array.from(this._pal), MAT_NAMES.length); };
  }

  _palData(theme) { return paletteData(theme, this.stack ? STACK_PAL : undefined); }

  /* --------------------------------------------------------- layout */
  _resize() {
    if (this.bare) return this._resizeBare();
    const r = this.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.cssW = r.width; this.cssH = r.height;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.cam.w = r.width; this.cam.h = r.height;
    if (this.renderer) this.renderer.resize(r.width, r.height, this.dpr);
    this._fit();
    if (this.map) {
      this.map.resize(r.width, r.height, this.dpr);
      if (!this._mapInit) { Object.assign(this.map, this.map.home()); this._mapInit = true; }
      this.map.clampView(); this._mapDirty = true;
    }
    this.ui.measureCard();
    this._kick();
  }

  /** camera space of a world point, with the camera centre at height 0 */
  _uv(x, y, z) {
    const c = this.cam.center, dx = x - c[0], dz = z - c[2];
    return [dx * CAM_RIGHT[0] + dz * CAM_RIGHT[2], dx * CAM_UP[0] + y * CAM_UP[1] + dz * CAM_UP[2]];
  }

  /** framing of the floor view (every floor has the same footprint) and of the building view */
  _fit() {
    if (!this.world) return;
    const W = this.cssW, H = this.cssH;
    this.narrow = W < 760;
    const frame = (pts, pad, k = 1) => {
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const [x, y, z] of pts) { const [u, v] = this._uv(x, y, z); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
      const aw = Math.max(50, W - pad.l - pad.r), ah = Math.max(50, H - pad.t - pad.b);
      const scale = Math.min(aw / (u1 - u0), ah / (v1 - v0)) * k;
      return { baseH: H / scale, ox: (u0 + u1) / 2 - ((pad.l - pad.r) / 2) / scale, oy: (v0 + v1) / 2 + ((pad.t - pad.b) / 2) / scale, span: [u1 - u0, v1 - v0], scale, ah, v: [v0, v1] };
    };
    // floor view: relative to a camera centre at the floor's height (here 0)
    const fp = [];
    for (const [x, z] of this.world.outline) for (const y of [-SLAB_T, WALL_H]) fp.push([x, y, z]);
    fp.push([0, WALL_H + 0.8, 0]);      // a little headroom for the outlines of the floors above
    const F = frame(fp, this.narrow ? { l: 56, r: 12, t: 124, b: 64 } : { l: 92, r: 92, t: 84, b: 52 });
    // portrait / narrow containers: start closer so the building fills the height (drag to pan)
    const fillH = (F.ah * 0.5) / ((F.v[1] - F.v[0]) * F.scale);
    F.homeZoom = this.narrow ? clamp(fillH, 1, 2.2) : 1;
    this.rigF = F;
    // building view: the whole volume with some street around it
    const bp = [];
    for (const [x, z] of OUTLINE) for (const y of [GROUND_Y, ROOF_Y + PARAPET_H + 2.3]) bp.push([x, y, z]);
    const Bf = frame(bp, this.narrow ? { l: 28, r: 28, t: 136, b: 96 } : { l: 140, r: 140, t: 116, b: 92 }, 0.86);
    Bf.homeZoom = 1; Bf.span = [Bf.span[0] + 34, Bf.span[1] + 22];
    this.rigB = Bf;
    this.homeZoom = (this.view === 'floor' ? F : Bf).homeZoom;
    if (this.bare) return this._fitBare(frame);
    if (!this._userCam && !this.sel && !this.vt) { this.tz = this.homeZoom; this.cam.zoom = this.tz; this.tpx = this.tpy = this.cam.panX = this.cam.panY = 0; }
  }

  /** the steady camera of a view: rig + the camera centre height it is measured from */
  _steadyRig() { return this.view === 'floor' ? [this.rigF, levelY(this.lvl)] : [this.rigB, 0]; }
  _applyRig() {
    const [R, cy] = this._steadyRig(), c = this.cam;
    c.center[1] = cy; c.baseH = R.baseH; c.ox = R.ox; c.oy = R.oy; this.span = R.span;
  }
  /** normalised camera (centre at height 0, no separate zoom / pan): H = visible height, (u, v) = window centre */
  _camN() { const c = this.cam; return { H: c.baseH / c.zoom, u: c.ox + c.panX, v: c.oy + c.panY + c.center[1] * CAM_UP[1] }; }
  _rigN(R, cy, zoom = R.homeZoom) { return { H: R.baseH / zoom, u: R.ox, v: R.oy + cy * CAM_UP[1] }; }
  _setCamN(n) { const c = this.cam; c.center[1] = 0; c.baseH = n.H; c.zoom = 1; c.ox = n.u; c.panX = 0; c.oy = n.v; c.panY = 0; }
  /** blend two cameras: the size eases geometrically and the anchor point glides on screen */
  _lerpCam(a, b, e, anchor) {
    const H = Math.exp(Math.log(a.H) + (Math.log(b.H) - Math.log(a.H)) * e);
    const [au, av] = this._uv(anchor[0], anchor[1], anchor[2]);
    const qu = (au - a.u) / a.H + ((au - b.u) / b.H - (au - a.u) / a.H) * e;
    const qv = (av - a.v) / a.H + ((av - b.v) / b.H - (av - a.v) / a.H) * e;
    return { H, u: au - qu * H, v: av - qv * H };
  }
  /** the building tiny, at a screen point (where its pin sits on the map) */
  _rigFar(px, py) {
    const b = this._rigN(this.rigB, 0, 1), H = b.H * FAR, [au, av] = this._uv(BLD_ANCHOR[0], BLD_ANCHOR[1], BLD_ANCHOR[2]);
    return { H, u: au - (px - this.cssW / 2) * H / this.cssH, v: av - (this.cssH / 2 - py) * H / this.cssH };
  }

  _clampPan() {
    if (!this.span) return;
    const z = this.tz, sx = this.span[0] / 2 * (1 - 1 / z) + 4, sy = this.span[1] / 2 * (1 - 1 / z) + 3;
    // an open card covers part of the view: allow sliding the building out from under it
    const cr = this.ui.cardOpen && this.ui.cardRect, k = this.cam.h / (this.cam.baseH / z);
    const ex = cr && !this.narrow ? (cr.width + 60) / k : 0, ey = cr && this.narrow ? (cr.height + 40) / k : 0;
    const bx = this.view === 'building' ? this.span[0] * 0.18 : 0, by = this.view === 'building' ? this.span[1] * 0.18 : 0;
    this.tpx = clamp(this.tpx, -sx - bx, sx + ex + bx); this.tpy = clamp(this.tpy, -sy - ey - by, sy + by);
  }

  /* ------------------------------------------------------- controls */
  play() { this.playing = true; this.ui.setPlaying(true); this._last = 0; this._kick(); }
  pause() { this.playing = false; this.ui.setPlaying(false); this._kick(); }
  setSpeed(x) { const i = SPEEDS.indexOf(+x); if (i < 0) return; this.speedIdx = i; this.ui.setSpeed(SPEEDS[i]); this.ui.announce(SPEEDS[i] === 2 ? 'Speed ×2 on' : 'Normal speed'); this._kick(); }
  setTheme(t) {
    if (t !== 'light' && t !== 'dark') return;
    this.theme = t; this.dataset.theme = t; this.ui.setTheme(t);
    if (this._pal) { this._palFrom = Float32Array.from(this._pal); this._palTo = Float32Array.from(this._palData(t)); this._palK = this.reduced ? 1 : 0; }
    if (this.map) { this.map.setTheme(t); this._mapDirty = true; }
    this.dispatchEvent(new CustomEvent('olv-theme', { detail: { theme: t }, bubbles: true, composed: true }));
    this._kick();
  }
  /** show another floor: the view slides up or down while the floors cross-fade */
  setFloor(k, opt = {}) {
    k = Number(k);
    if (!FLOORS.includes(k)) return;
    if (this.bare) return this.setView('floor', { floor: k });
    if (this.view !== 'floor' || this.vt) { if (!this.vt) this.setView('floor', { floor: k }); return; }
    if (k === this.floor) return;
    this.floor = k;
    if (!this.renderer || this.reduced) { this.lvl = k; this._ft = null; }
    else this._ft = { from: this.lvl, to: k, t: 0, dur: SLIDE_S * (0.7 + 0.3 * Math.abs(k - this.lvl)) };
    this._floorState();
    const r = this._selRobot();
    if (!opt.auto && this.follow && r && r.floor !== k && !r.inCab) this._setFollow(false);
    if (this.pick) { const p = this.sim && this.sim.robots.find((q) => q.id === this.pick.id); if (!p || p.floor !== k) this._endPick('Cancelled'); }
    this._hoverArea = null;
    this._settle = 1.2; this._labelsDirty = true;     // keep drawing until tags & labels have caught up
    this.ui.clearEvents();
    this.ui.setFloor(k);
    this.ui.setView('floor', this._viewInfo());
    this.ui.announce(`Floor ${k} · ${PLANS[k].name}`);
    this.dispatchEvent(new CustomEvent('olv-floor', { detail: { floor: k }, bubbles: true, composed: true }));
    this.dispatchEvent(new CustomEvent('olv-view', { detail: { view: 'floor', floor: k }, bubbles: true, composed: true }));
    this._kick();
  }

  _viewInfo() { return { floor: this.floor, name: PLANS[this.floor].name }; }

  /** map · building · floor. Moves through the views in between (map → floor opens the building first). */
  setView(v, opt = {}) {
    if (!VIEWS.includes(v)) return;
    const k = FLOORS.includes(+opt.floor) ? +opt.floor : this.floor;
    if (this.bare) {
      // bare: "floor" and "building" are two poses of one building — levels, glass and camera glide over.
      // The stack shows every floor already, and the map needs its interface: both stay as they are.
      if (this.stack || v === 'map' || (v === this.view && k === this.floor)) return;
      const floorChanged = v === 'floor' && k !== this.floor;
      this.view = v;
      if (v === 'floor') { this.floor = this.lvl = k; this.ui.setFloor(k); }
      if (floorChanged) this.dispatchEvent(new CustomEvent('olv-floor', { detail: { floor: k }, bubbles: true, composed: true }));
      this.dispatchEvent(new CustomEvent('olv-view', { detail: { view: this.view, floor: this.floor }, bubbles: true, composed: true }));
      this._kick();
      return;
    }
    if (!this.renderer) {                                  // not laid out yet: just start there
      this.view = v; if (v === 'floor') { this.floor = this.lvl = k; }
      this._floorState(); this.ui.setFloor(this.floor); this.ui.setView(v, this._viewInfo());
      return;
    }
    if (this.vt) { this._queue = [v, opt]; return; }
    const from = this.view;
    if (v === from) { if (v === 'floor' && k !== this.floor) this.setFloor(k); return; }
    if (v === 'floor') {
      if (from === 'map') { this._queue = ['floor', { floor: k }]; this._start('mapIn'); } else this._start('open', k);
    } else if (v === 'building') {
      this._start(from === 'floor' ? 'close' : 'mapIn', this.floor);
    } else if (from === 'floor') { this._queue = ['map', {}]; this._start('close', this.floor); }
    else this._start('mapOut');
  }

  _start(kind, k) {
    const dur = this.reduced ? 0.01 : { open: OPEN_S, close: CLOSE_S, mapIn: MAP_IN_S, mapOut: MAP_OUT_S }[kind];
    const V = { kind, k, t: 0, dur, cam0: this._camNow(), cam1: null, win: [0, 1], ease: easeInOut, anchor: BLD_ANCHOR };
    this._setHoverLevel(null); this._kbLevel = null;
    if (kind === 'open') {
      this.floor = this.lvl = k; this._ft = null; this._leave = null;
      this.ui.setFloor(k);
      V.cam1 = this._rigN(this.rigF, levelY(k)); V.win = [0.04, 0.96]; V.anchor = [15, levelY(k) + 1.2, 10.6];
      this.view = 'floor';
      for (const r of this.sim.robots) { r.vis = 0; }
    } else if (kind === 'close') {
      this._afterSel = null;
      if (this.sel) this.select(null);
      if (this.pick) this._endPick(null);
      this._ft = null; this.lvl = this.floor;
      V.cam1 = this._rigN(this.rigB, 0, 1); V.win = [0, 0.9]; V.anchor = [15, levelY(k) + 1.2, 10.6];
      this.view = 'building';
    } else if (kind === 'mapIn') {
      const m = this.map, p = m.toScreen(SITE_XY[0], SITE_XY[1]);
      this._mapBack = { cx: m.cx, cy: m.cy, s: m.s };
      m.flyTo({ s: m.s * 52 }, this.reduced ? 0.01 : 0.82, (q) => q * q, { anchor: [SITE_XY[0], SITE_XY[1], p[0], p[1]], free: true });
      V.cam0 = this._rigFar(p[0], p[1]); V.cam1 = this._rigN(this.rigB, 0, 1); V.win = [0.3, 1.0]; V.ease = easeOutC;
      this.view = 'building';
    } else if (kind === 'mapOut') {
      const m = this.map, back = this._mapBack || m.home();
      const pp = [m.w / 2 + (SITE_XY[0] - back.cx) * back.s, m.h / 2 - (SITE_XY[1] - back.cy) * back.s];
      V.cam1 = this._rigFar(pp[0], pp[1]); V.win = [0, 0.52]; V.ease = easeInC;
      V.mapAt = 0.34 * dur;
      V.mapStart = () => {
        m.s = back.s * 52; m.cx = SITE_XY[0] - (pp[0] - m.w / 2) / m.s; m.cy = SITE_XY[1] + (pp[1] - m.h / 2) / m.s;
        m.flyTo({ s: back.s }, this.reduced ? 0.01 : 0.9, easeOutC, { anchor: [SITE_XY[0], SITE_XY[1], pp[0], pp[1]], free: true });
        this._mapDirty = true;
      };
      this.view = 'map';
    }
    this.vt = V;
    this._userCam = false;
    this.ui.setMoving(true);
    this.ui.setView(this.view, this._viewInfo(), { hint: false });
    const say = { map: `Map of Europe · ${SITE.name}, ${SITE.sub}`, building: `${SITE.name} · choose a floor to open it`, floor: `Floor ${this.floor} · ${PLANS[this.floor].name}` };
    this.ui.announce(say[this.view]);
    this.dispatchEvent(new CustomEvent('olv-view', { detail: { view: this.view, floor: this.floor }, bubbles: true, composed: true }));
    this._kick();
  }
  _camNow() { if (this.vt) return this._camN(); this._applyRig(); return this._camN(); }

  _endTransition() {
    const V = this.vt; this.vt = null;
    const [R] = this._steadyRig();
    this.homeZoom = R.homeZoom;
    this.tz = this.homeZoom; this.tpx = this.tpy = 0;
    this.cam.zoom = this.tz; this.cam.panX = this.cam.panY = 0;
    this._applyRig();
    this.ui.setMoving(false);
    if (!this._queue) this.ui.viewHint();
    this._settle = 1.2; this._labelsDirty = true; this._mapDirty = true;
    if (V.kind === 'mapOut' || V.kind === 'mapIn') this.map.anim = null;
    if (this._hoverAt && this.view === 'building') this._hoverDirty = true;
    if (this._queue) { const [v, o] = this._queue; this._queue = null; this.setView(v, o); }
    else if (this._afterSel) { const a = this._afterSel; this._afterSel = null; if (this.view === 'floor') this.select(a); }
  }

  fit() {
    if (this.bare) return;                                               // the camera of the bare views is fixed
    if (this.view === 'map') { if (this.map) { this.map.flyTo(this.map.home(), 0.6); this._kick(); } return; }
    this.tz = this.homeZoom || 1; this.tpx = 0; this.tpy = 0; this._userCam = false; this._setFollow(false); this._kick();
  }
  zoomBy(f, sx, sy) {
    if (!this.sim || !this.cssW || this.vt || this.bare) return;         // not laid out yet (bare: fixed camera)
    if (this.view === 'map') { this._mapZoom(f, sx, sy); return; }
    const cam = this.cam, W = this.cssW, H = this.cssH;
    if (sx == null) { sx = W / 2; sy = H / 2; }
    const nz = clamp(this.tz * f, ZMIN, ZMAX);
    const k0 = H / (cam.baseH / this.tz), k1 = H / (cam.baseH / nz);
    const u = cam.ox + this.tpx + (sx - W / 2) / k0, v = cam.oy + this.tpy - (sy - H / 2) / k0;
    this.tz = nz; this._userCam = true;
    this.tpx = u - cam.ox - (sx - W / 2) / k1; this.tpy = v - cam.oy + (sy - H / 2) / k1;
    this._clampPan(); this._kick();
  }
  _mapZoom(f, sx, sy) {
    const m = this.map; if (!m) return;
    if (sx == null) m.flyTo({ cx: m.cx, cy: m.cy, s: clamp(m.s * f, m.minScale, m.maxScale) }, this.reduced ? 0.01 : 0.32, easeOutC);
    else { m.zoomAt(f, sx, sy); this._mapDirty = true; }
    this._kick();
  }

  _control(a) {
    this._interact();
    if (a === 'play') this.playing ? this.pause() : this.play();
    else if (a === 'fast') this.setSpeed(SPEEDS[this.speedIdx] === 2 ? 1 : 2);
    else if (a === 'slower') this.setSpeed(1);
    else if (a === 'faster') this.setSpeed(2);
    else if (a === 'zin') { this._setFollow(false); this.zoomBy(1.3); }
    else if (a === 'zout') { this._setFollow(false); this.zoomBy(1 / 1.3); }
    else if (a === 'fit') this.fit();
    else if (a === 'theme') this.setTheme(this.theme === 'dark' ? 'light' : 'dark');
    else if (a.startsWith('floor:')) this.setFloor(+a.slice(6));
  }

  _key(e) {
    const a = this._shadow.activeElement, k = e.key;
    if (a && a.tagName === 'BUTTON' && (k === ' ' || k === 'Enter')) return;   // let buttons activate
    if (k === '+' || k === '=') return this._control('zin');
    if (k === '-' || k === '_') return this._control('zout');
    if (k === '0') return this._control('fit');
    if (k === 't' || k === 'T') return this._control('theme');
    if (this.vt) return;
    if (this.view === 'map') {
      if (k === 'Enter') this.setView('building');
      return;
    }
    if (this.view === 'building') {
      if (FLOORS.includes(+k)) this.setView('floor', { floor: +k });
      else if (k === 'ArrowUp' || k === 'ArrowDown') {
        e.preventDefault();
        const cur = this._kbLevel ?? this._hoverLevel ?? 0;
        this._kbLevel = clamp(cur + (k === 'ArrowUp' ? 1 : -1), 1, SHELL_LEVELS[SHELL_LEVELS.length - 1]);
        if (!cur) this._kbLevel = 1;
        this._setHoverLevel(this._kbLevel, true);
      } else if (k === 'Enter' && this._kbLevel && FLOORS.includes(this._kbLevel)) this.setView('floor', { floor: this._kbLevel });
      else if (k === 'Escape') this.setView('map');
      return;
    }
    if (k === ' ' || k === 'k') { e.preventDefault(); this._control('play'); }
    else if (k === '[') this._control('slower');
    else if (k === ']') this._control('faster');
    else if (FLOORS.includes(+k)) this._control(`floor:${k}`);
    else if (k === 'PageUp' || k === 'PageDown') { e.preventDefault(); const i = FLOORS.indexOf(this.floor) + (k === 'PageUp' ? 1 : -1); if (FLOORS[i]) this._control(`floor:${FLOORS[i]}`); }
    else if (k === 'Escape' && this.pick) this._endPick('Cancelled');
    else if (k === 'Escape' && this.sel) this.select(null);
    else if (k === 'Escape') this.setView('building');
  }

  _interact() { if (!this._interacted) { this._interacted = true; this.ui.hideHint(); } }

  select(s) {
    if (typeof s === 'string') s = { type: s.length === 1 ? 'lift' : 'robot', id: s };
    if (!this.sim) { this._pendingSel = s; return; }          // lazy init: apply once the scene exists
    if (s && !(s.type === 'robot' ? this.sim.robots : this.sim.lifts).some((q) => q.id === s.id)) return;
    if (this.bare) {                                           // no card and no camera move: it is only marked in the scene
      if (s && this.sel && s.type === this.sel.type && s.id === this.sel.id) s = null;
      this.sel = s;
      this.dispatchEvent(new CustomEvent('olv-select', { detail: s, bubbles: true, composed: true }));
      this._kick();
      return;
    }
    if (s && (this.view !== 'floor' || this.vt)) {             // from the map or the building: go to its floor first
      const r = s.type === 'robot' ? this.sim.robots.find((q) => q.id === s.id) : null;
      this._afterSel = s;
      this.setView('floor', { floor: r && !r.inCab ? r.floor : this.floor });
      return;
    }
    this._interact();
    if (s && this.sel && s.type === this.sel.type && s.id === this.sel.id) s = null;
    if (this.pick && (!s || s.type !== 'robot' || s.id !== this.pick.id)) this._endPick(null);
    this.sel = s;
    this.ui.openCard(!!s);
    if (!s) { this._setFollow(false); this._clampPan(); }      // glide back once the card is gone
    if (s) {
      if (s.type === 'robot') {
        this._initPreview();
        const r = this._selRobot();
        if (r && r.floor !== this.floor && !r.inCab) this.setFloor(r.floor, { auto: true });
      }
      this._renderCard(true);
      requestAnimationFrame(() => { this.ui.measureCard(); this._ensureVisible(); this._kick(); });
      const name = s.type === 'robot' ? this.sim.robots.find((r) => r.id === s.id).model : `Lift ${s.id}`;
      this.ui.announce(`${s.id} selected: ${name}`);
    }
    this.dispatchEvent(new CustomEvent('olv-select', { detail: s, bubbles: true, composed: true }));
    this._kick();
  }
  _selRobot() { return this.sel && this.sel.type === 'robot' && this.sim ? this.sim.robots.find((q) => q.id === this.sel.id) : null; }

  /** which floors are drawn, and how visible their labels, tags and page shadows are (floor view) */
  _floorState(B = this._B) {
    const T = this._ft, lo = T ? Math.min(T.from, T.to) : this.floor, hi = T ? Math.max(T.from, T.to) : this.floor;
    const clip = levelY(this.lvl) + WALL_H, L = this._leave;
    const mode = B.mode, f = mode === 'floor' ? 1 : mode === 'mix' ? B.flr : 0;
    for (const k of FLOORS) {
      if (mode === 'bld') { this.df[k] = 0; continue; }
      if (mode === 'mix') { this.df[k] = k === B.target ? 1 : 0; continue; }
      this.df[k] = k >= Math.floor(lo + 1e-6) && k <= Math.ceil(hi - 1e-6) ? 1 : 0;
      // the floors passed on the way fade out briefly once the slide ends (their edges peek out below)
      if (!this.df[k] && L && L.floors.includes(k)) this.df[k] = Math.max(0, 1 - L.t / 0.35);
    }
    for (const k of FLOORS) {
      let a = this.df[k] ? smooth(clamp((clip - levelY(k) - 0.55) / 0.6, 0, 1)) : 0;
      if (this.df[k + 1]) a *= 1 - smooth(clamp((clip - levelY(k + 1)) / 0.42, 0, 1));   // covered by the slab above
      this.oa[k] = a * f;
      this.pa[k] = clamp(1 - Math.abs(this.lvl - k), 0, 1) * f;
    }
  }
  /** a robot is on screen when its floor is, or while it rides a lift above the cut */
  _visible(r) { return r.vis > 0.35 && (!r.inCab || r.y > levelY(this.floor) - 0.5); }

  _entityPos(s) {
    if (!s || !this.sim) return null;
    if (s.type === 'robot') { const r = this.sim.robots.find((q) => q.id === s.id); return r && this._visible(r) ? [r.x, r.y + r.h * 0.5, r.z] : null; }
    const l = this.sim.lifts.find((q) => q.id === s.id); return [l.x, Math.max(l.y, levelY(this.lvl)) + 1.1, l.z];
  }

  _freeArea() {
    const W = this.cssW, H = this.cssH, cr = this.ui.cardRect;
    if (!this.ui.cardOpen || !cr) return [W / 2, H / 2];
    if (this.narrow) return [W / 2, Math.max(80, cr.top / 2 + 20)];
    return [Math.max(140, (cr.left + 60) / 2), H / 2];
  }

  _ensureVisible() {
    const p = this._entityPos(this.sel); if (!p) return;
    const cam = this.cam, cr = this.ui.cardRect; if (!cr) return;
    const k = cam.h / (cam.baseH / this.tz);
    const [u, v] = cam.toCam(p[0], p[1], p[2]);
    const sx = this.cssW / 2 + (u - cam.ox - this.tpx) * k, sy = this.cssH / 2 - (v - cam.oy - this.tpy) * k;
    if (this.narrow) { const lim = cr.top - 70; if (sy > lim) this.tpy -= (sy - lim) / k; }
    else { const lim = cr.left - 80; if (sx > lim) this.tpx += (sx - lim) / k; }
    this._clampPan();
  }

  _toggleFollow() { this._setFollow(!this.follow); if (this.follow && this.tz < 1.7) this.tz = 1.7; this._kick(); }
  _setFollow(on) { this.follow = on && !!this.sel; this.ui.setFollow(this.follow); }

  /* ------------------------------------------------- operator actions */
  _resolve() { const r = this._selRobot(); if (r) this.resolveIssue(r.id); }
  /** operator action "Resolve issue" (the button of the robot card): a robot that waits at an incident drives on.
   *  Returns true if that robot had an issue to resolve. */
  resolveIssue(id) {
    const r = this.sim && this.sim.robots.find((q) => q.id === id);
    if (!r || !this.sim.resolveIssue(r)) return false;
    this.ui.announce(`${r.id}: issue resolved, resuming the route`);
    this._renderCard(); this._kick();
    return true;
  }
  /** "New task": the next click on a room or corridor sends the selected cleaner there */
  _startPick() {
    const r = this._selRobot();
    if (!r || !this.sim.canClean(r)) return;
    if (r.floor !== this.floor) this.setFloor(r.floor, { auto: true });
    this.pick = { id: r.id };
    this._hoverArea = null;
    this.ui.setPicking(true, r);
    this.ui.announce(`Select an area for ${r.id} to clean. Press Escape to cancel.`);
    this._renderCard(); this._kick();
  }
  _endPick(msg) {
    if (!this.pick) return;
    this.pick = null; this._hoverArea = null;
    this.ui.setPicking(false);
    this.ui.canvas.classList.remove('hover');
    if (msg) this.ui.announce(msg);
    this._renderCard(); this._kick();
  }
  /** the room or corridor section under the pointer (ok = the selected robot can clean it) */
  _areaAt(sx, sy) {
    const r = this.pick && this.sim.robots.find((q) => q.id === this.pick.id);
    if (!r) return null;
    const p = this.cam.unproject(sx, sy, levelY(this.floor));
    const a = this.sim.areaAt(this.floor, p[0], p[1]);
    return a ? { ...a, ok: !!this.sim.zoneFor(a, r) } : null;
  }

  /* -------------------------------------------------- building view */
  /** the level under a screen point: the ray along the view direction (+1,+1,+1) through it */
  _levelAt(sx, sy) {
    const p = this.cam.unproject(sx, sy, 0);
    let best = null, bestY = -Infinity;
    for (const l of SHELL_LEVELS) for (const [x0, y0, z0, x1, y1, z1] of levelBoxes(l)) {
      const lo = Math.max(x0 - p[0], z0 - p[1], y0), hi = Math.min(x1 - p[0], z1 - p[1], y1);
      if (lo <= hi && hi > bestY) { bestY = hi; best = l; }
    }
    return best;
  }
  _setHoverLevel(l, kb = false) {
    if (!kb && this._kbLevel && l == null) return;           // keyboard focus wins until the pointer moves onto a floor
    if (!kb && l != null) this._kbLevel = null;
    if (l === this._hoverLevel) return;
    this._hoverLevel = l;
    this.ui.canvas.classList.toggle('hover', !!(l && FLOORS.includes(l)));
    if (l) this.ui.announce(FLOORS.includes(l) ? `Floor ${l}, ${PLANS[l].name}. Press Enter to open.` : `Floor ${l} is not part of this demo.`);
    this._kick();
  }
  _hoverCard() {
    const l = this._hoverLevel;
    if (!l || this.view !== 'building' || this.vt) return null;
    const ok = FLOORS.includes(l);
    const n = ok ? this.sim.robots.filter((r) => r.floor === l && !r.inCab).length : 0;
    const p = this.cam.project(30, levelY(l) + 1.35, -4.4);
    let x = p[0] + 22, y = p[1];
    // keep clear of the controls on the right: flip to the left side of the building
    if (x + 190 > this.cssW - (this.narrow ? 12 : 24 + 52 + 16)) { const q = this.cam.project(0, levelY(l) + 1.35, 25.6); x = Math.max(12, q[0] - 200); y = q[1]; }
    return { title: `Floor ${l}`, sub: ok ? `${PLANS[l].name} · ${n} robot${n === 1 ? '' : 's'}` : 'Not part of this demo', action: ok ? 'Open floor' : 'Floors 1–3 are connected', ok, x, y };
  }

  /* ------------------------------------------------------------ input */
  _bindPointer() {
    const c = this.ui.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (this.vt) return;
      c.setPointerCapture(e.pointerId);
      this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this._pointers.size === 1) this.drag = { x: e.clientX, y: e.clientY, px: this.tpx, py: this.tpy, moved: false };
      else if (this._pointers.size === 2) { const [a, b] = [...this._pointers.values()]; this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.tz }; this.drag = null; }
      this._interact();
    });
    c.addEventListener('pointermove', (e) => {
      const rect = c.getBoundingClientRect();
      if (this._pointers.has(e.pointerId)) this._pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pinch && this._pointers.size === 2) {
        const [a, b] = [...this._pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        const target = clamp(this.pinch.z * d / this.pinch.d, ZMIN, ZMAX);
        this.zoomBy(target / this.tz, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top);
        this._setFollow(false);
        return;
      }
      if (this.drag) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        if (!this.drag.moved && Math.hypot(dx, dy) > 5) { this.drag.moved = true; c.classList.add('drag'); this._setFollow(false); this._setHoverLevel(null); }
        if (this.drag.moved) {
          const k = this.cam.h / (this.cam.baseH / this.tz);
          this.tpx = this.drag.px - dx / k; this.tpy = this.drag.py + dy / k; this._userCam = true;
          this._clampPan(); this._kick();
        }
        return;
      }
      this._hoverAt = [e.clientX - rect.left, e.clientY - rect.top];
      this._kick();
    });
    const up = (e) => {
      const rect = c.getBoundingClientRect();
      const wasDrag = this.drag && this.drag.moved, wasPinch = !!this.pinch;
      this._pointers.delete(e.pointerId);
      if (this._pointers.size < 2) this.pinch = null;
      if (this._pointers.size === 0) {
        c.classList.remove('drag');
        if (!wasDrag && !wasPinch && e.type === 'pointerup' && this.drag && !this.vt) {
          const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
          if (this.view === 'building') {
            const l = this._levelAt(sx, sy);
            if (l && FLOORS.includes(l)) this.setView('floor', { floor: l });
            else if (l) { this._setHoverLevel(l); this.ui.announce(`Floor ${l} is not part of this demo.`); }
          } else if (this.pick) {
            const a = this._areaAt(sx, sy), r = this.sim.robots.find((q) => q.id === this.pick.id);
            if (a && a.ok && r && this.sim.assignClean(r, a)) { this._endPick(null); this.ui.announce(`${r.id}: new task · cleaning ${a.name}`); }
          } else {
            const hit = this._pick(sx, sy);
            if (hit) this.select(hit); else if (this.sel) this.select(null);
          }
        }
        this.drag = null;
      }
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', () => { this._hoverAt = null; this._hoverArea = null; this._setHoverLevel(null); c.classList.remove('hover'); this._kick(); });
    c.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey) || this.vt) return;               // never hijack page scrolling
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      this._setFollow(false);
      this.zoomBy(Math.exp(-e.deltaY * 0.0022), e.clientX - rect.left, e.clientY - rect.top);
    }, { passive: false });
    c.addEventListener('dblclick', (e) => {
      if (this.vt || this.view === 'building') return;              // a double click on a floor opens it (the first click already did)
      const rect = c.getBoundingClientRect(); this._setFollow(false); this.zoomBy(1.45, e.clientX - rect.left, e.clientY - rect.top);
    });
  }

  /** the map: drag to pan, pinch / Ctrl-wheel / double click to zoom */
  _bindMap() {
    const c = this.ui.mapCanvas, P = new Map();
    let drag = null, pinch = null;
    const xy = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('pointerdown', (e) => {
      if (this.view !== 'map' || this.vt) return;
      c.setPointerCapture(e.pointerId);
      P.set(e.pointerId, xy(e));
      if (P.size === 1) { const [x, y] = xy(e); drag = { x, y, lx: x, ly: y, moved: false }; }
      else if (P.size === 2) { const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: this.map.s }; drag = null; }
      this._interact();
    });
    c.addEventListener('pointermove', (e) => {
      if (!P.has(e.pointerId)) return;
      P.set(e.pointerId, xy(e));
      if (pinch && P.size === 2) {
        const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const target = pinch.s * d / pinch.d;
        this.map.zoomAt(target / this.map.s, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        this._mapDirty = true; this._kick(); return;
      }
      if (drag) {
        const [x, y] = xy(e);
        if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) > 4) { drag.moved = true; c.classList.add('drag'); }
        if (drag.moved) { this.map.panBy(x - drag.lx, y - drag.ly); drag.lx = x; drag.ly = y; this._mapDirty = true; this._kick(); }
      }
    });
    const up = (e) => { P.delete(e.pointerId); if (P.size < 2) pinch = null; if (!P.size) { drag = null; c.classList.remove('drag'); } };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => {
      if (!(e.ctrlKey || e.metaKey) || this.view !== 'map' || this.vt) return;
      e.preventDefault();
      const [x, y] = xy(e);
      this.map.zoomAt(Math.exp(-e.deltaY * 0.0022), x, y); this._mapDirty = true; this._kick();
    }, { passive: false });
    c.addEventListener('dblclick', (e) => { if (this.view !== 'map' || this.vt) return; const [x, y] = xy(e); this.map.zoomAt(1.6, x, y); this._mapDirty = true; this._kick(); });
  }

  _pick(sx, sy) {
    if (!this.sim) return null;
    const cam = this.cam, k = cam.pxPerUnit, p = [0, 0];
    let best = null, bd = Infinity;
    for (const r of this.sim.robots) {
      if (!this._visible(r) || r.vis < 0.5) continue;
      cam.project(r.x, r.y + r.h * 0.5, r.z, p);
      const rad = Math.max(16, 0.62 * Math.max(r.len, r.h) * k), d = Math.hypot(sx - p[0], sy - p[1]);
      if (d < rad && d < bd) { bd = d; best = { type: 'robot', id: r.id }; }
    }
    if (!best) for (const l of this.sim.lifts) {
      cam.project(l.x, Math.max(l.y, levelY(this.lvl)) + 1.0, l.z, p);
      const d = Math.hypot(sx - p[0], sy - p[1]);
      if (d < 1.25 * k && d < bd) { bd = d; best = { type: 'lift', id: l.id }; }
    }
    return best;
  }

  /* -------------------------------------------------------------- loop */
  _kick() {
    if (this._raf || !this.renderer || !this.visible || !this.pageVisible) return;
    this._raf = requestAnimationFrame((t) => this._frame(t));
  }

  /**
   * How the views are mixed right now. mode: 'floor' (the floor view, v2), 'mix' (a floor opening out
   * of / closing into the building) or 'bld' (the building view, also while it rises out of the map).
   */
  _blend() {
    const V = this.vt, B = this._B;
    const steadyB = () => {
      B.mode = 'bld'; B.scene = 1; B.map = 0; B.flr = 0; B.ghost = 0; B.ctx = 1; B.target = null; B.guide = 0;
      for (const l of BLD_LEVELS) { B.shell[l] = 1; B.lift[l] = 0; B.inner[l] = 1; }
    };
    if (!V) {
      if (this.view === 'floor') {
        B.mode = 'floor'; B.scene = 1; B.map = 0; B.flr = 1; B.ghost = 1; B.ctx = 0; B.target = this.floor; B.guide = 0;
        for (const l of BLD_LEVELS) { B.shell[l] = 0; B.lift[l] = 0; B.inner[l] = 0; }
      } else { steadyB(); if (this.view === 'map') { B.scene = 0; B.map = 1; } }
      return B;
    }
    const t = V.t, p = clamp(t / V.dur, 0, 1);
    if (V.kind === 'mapIn' || V.kind === 'mapOut') {
      steadyB();
      if (V.kind === 'mapIn') { B.scene = smooth(span01(p, 0.2, 0.5)); B.map = 1 - smooth(span01(p, 0.18, 0.46)); }
      else { B.scene = 1 - smooth(span01(p, 0.22, 0.46)); B.map = smooth(span01(p, 0.3, 0.58)); }
      return B;
    }
    const k = V.k;
    B.mode = 'mix'; B.scene = 1; B.map = 0; B.target = k;
    if (V.kind === 'open') {
      // the floor's glass clears; the levels above lift apart (exploded) and then fly up out of the
      // frame at full strength; the levels below turn into their outlines
      B.flr = smooth(span01(p, 0.74, 1)); B.ghost = smooth(span01(p, 0.68, 1)); B.ctx = 1 - smooth(span01(p, 0.25, 0.75));
      for (const l of BLD_LEVELS) {
        if (l === k) { B.shell[l] = 1 - smooth(span01(p, 0.08, 0.42)); B.lift[l] = 0; B.inner[l] = 1; }
        else if (l > k) {
          const i = l - k;
          B.lift[l] = (2.4 + 1.6 * i) * easeOutC(span01(p, 0.02 + 0.05 * (i - 1), 0.42 + 0.05 * (i - 1))) + 30 * easeInC(span01(p, 0.42, 1));
          B.shell[l] = 1 - smooth(span01(p, 0.7, 0.9)); B.inner[l] = B.shell[l];
        } else { B.lift[l] = 0; B.shell[l] = 1 - smooth(span01(p, 0.34, 0.74)); B.inner[l] = 1 - smooth(span01(p, 0.16, 0.38)); }
      }
      B.guide = smooth(span01(p, 0.06, 0.24)) * (1 - smooth(span01(p, 0.42, 0.62)));
    } else {
      // back into the building: the outlines go, the levels below frost over, the levels above come
      // down from above the frame and settle one after the other, the floor's own glass frosts last
      B.flr = 1 - smooth(span01(p, 0, 0.16)); B.ghost = 1 - smooth(span01(p, 0, 0.3)); B.ctx = smooth(span01(p, 0.25, 0.8));
      for (const l of BLD_LEVELS) {
        if (l === k) { B.shell[l] = smooth(span01(p, 0.5, 0.86)); B.lift[l] = 0; B.inner[l] = 1; }
        else if (l > k) {
          const i = l - k, q = span01(p, 0.04 + 0.07 * (i - 1), 0.72 + 0.05 * (i - 1));
          B.lift[l] = (26 + 3 * i) * (1 - easeOutC(q));
          B.shell[l] = 1; B.inner[l] = 1;
        } else { B.lift[l] = 0; B.shell[l] = smooth(span01(p, 0.06, 0.42)); B.inner[l] = smooth(span01(p, 0.4, 0.64)); }
      }
      B.guide = smooth(span01(p, 0.3, 0.5)) * (1 - smooth(span01(p, 0.66, 0.88)));
    }
    return B;
  }

  _frame(now) {
    if (this.bare) return this._frameBare(now);
    this._raf = 0;
    if (!this.visible || !this.pageVisible || !this.renderer) return;
    const dt = this._last ? Math.min(0.1, (now - this._last) / 1000) : 1 / 60;
    this._last = now;
    this.time += dt;
    const V = this.vt;
    if (V) {
      V.t = this._hold != null ? this._hold * V.dur : V.t + dt;      // _hold: freeze a move at a fraction (for reviews)
      if (V.mapAt != null && !V.mapGo && V.t >= V.mapAt) { V.mapGo = true; V.mapStart(); }
      if (this._hold != null && this.map.anim) { this.map.anim.t = Math.max(0, V.t - (V.mapAt || 0)) - dt; this._mapDirty = true; }
    }
    const B = this._blend();
    this.ui.setSceneAlpha(B.scene);

    // ---- the map (drawn only when something changed)
    let mapMoving = false;
    const pinA = this.view === 'map' && !V ? 1 : 0;
    if (B.map > 0.001) {
      mapMoving = this.map.step(dt);
      if (mapMoving || this._mapDirty || B.map !== this.map.alpha || pinA !== this._pinA) {
        this.map.alpha = B.map; this._pinA = pinA; this.map.draw(); this._mapDirty = false;
      }
      this._mapDrawn = true;
    } else if (this._mapDrawn) { this.map.alpha = 0; this._pinA = 0; this.map.draw(); this._mapDrawn = false; }

    let busy = !!V || mapMoving;
    if (B.scene > 0.001) busy = this._sceneFrame(dt, B) || busy;
    if (V && V.t >= V.dur && this._hold == null) { this._endTransition(); busy = true; }
    if (busy) this._kick();
  }

  _sceneFrame(dt, B) {
    const sim = this.sim, cam = this.cam, V = this.vt;
    if (this.playing) sim.advance(dt * BASE_RATE * SPEEDS[this.speedIdx]);
    this._robotStates();

    // floors: slide the camera to the floor asked for; floors cross-fade around it
    const f0 = this.lvl;
    if (this._ft) {
      const T = this._ft; T.t += dt;
      const p = Math.min(1, T.t / Math.max(0.01, T.dur));
      this.lvl = T.from + (T.to - T.from) * easeInOut(p);
      if (p >= 1) {
        this.lvl = T.to; this._ft = null;
        this._leave = { floors: FLOORS.filter((k) => k !== T.to && k >= Math.min(T.from, T.to) - 1e-6 && k <= Math.max(T.from, T.to) + 1e-6), t: 0 };
      }
    }
    if (this._leave) { this._leave.t += dt; if (this._leave.t > 0.35) this._leave = null; }
    this._floorState(B);
    // a followed robot that arrives on another floor takes the view with it
    const sr = this._selRobot();
    if (!V && this.follow && sr && sr.floor !== this.floor && !sr.inCab) this.setFloor(sr.floor, { auto: true });
    for (const r of sim.robots) {
      r.vis = damp(r.vis ?? 0, (r.inCab ? 1 : this.oa[r.floor] || 0) * B.flr, 10, dt);
      // drawn at full strength on a floor that is drawn (the section plane hides it); fades when it
      // leaves / enters a lift on a floor that is not
      const d = this.df[r.floor] || 0;
      r.dv = d && !r.inCab ? d : damp(r.dv ?? 0, r.inCab ? 1 : 0, 6, dt);
    }

    // camera: a move between views is scripted; otherwise follow the user's zoom & pan
    const z0 = cam.zoom, x0 = cam.panX, y0 = cam.panY, cy0 = cam.center[1], bh0 = cam.baseH;
    let camMoving = false;
    if (V) {
      const e = V.ease(span01(V.t / V.dur, V.win[0], V.win[1]));
      this._setCamN(this._lerpCam(V.cam0, V.cam1, e, V.anchor));
      camMoving = true;
    } else {
      this._applyRig();
      if (this.follow) {
        const p = this._entityPos(this.sel);
        if (p) {
          const [fx, fy] = this._freeArea(), k = cam.h / (cam.baseH / this.tz);
          const [u, v] = cam.toCam(p[0], p[1], p[2]);
          this.tpx = u - cam.ox - (fx - this.cssW / 2) / k; this.tpy = v - cam.oy + (fy - this.cssH / 2) / k;
        }
      }
      const rate = this.reduced ? 60 : 9;
      cam.zoom = damp(cam.zoom, this.tz, rate, dt); cam.panX = damp(cam.panX, this.tpx, rate, dt); cam.panY = damp(cam.panY, this.tpy, rate, dt);
      camMoving = Math.abs(cam.zoom - this.tz) > 1e-4 || Math.abs(cam.panX - this.tpx) > 1e-4 || Math.abs(cam.panY - this.tpy) > 1e-4 || !!this._ft || !!this._leave;
    }
    const camChanged = camMoving || z0 !== cam.zoom || x0 !== cam.panX || y0 !== cam.panY || cy0 !== cam.center[1] || bh0 !== cam.baseH || f0 !== this.lvl
      || this._lastW !== this.cssW || this._lastH !== this.cssH || this._labelsDirty || this._settle > 0;
    this._labelsDirty = false;
    if (this._settle > 0) this._settle -= dt;
    this._lastW = this.cssW; this._lastH = this.cssH;

    // theme transition
    let themeMoving = false;
    if (this._palTo && this._palK < 1) {
      this._palK = Math.min(1, this._palK + dt / 0.45);
      const k = smooth(this._palK), A = this._palFrom, Bp = this._palTo, P = this._pal;
      for (let i = 0; i < P.length; i++) P[i] = A[i] + (Bp[i] - A[i]) * k;
      const u8 = Uint8Array.from(P);
      this.renderer.setPalette(u8, MAT_NAMES.length);
      if (this.pr) this.pr.setPalette(u8, MAT_NAMES.length);
      themeMoving = this._palK < 1;
    }

    // coverage textures (one per floor)
    for (const k of FLOORS) {
      const dirty = sim.covs[k].takeDirty();
      if (dirty) this.renderer.updateCoverage(dirty[0], dirty[1], dirty[2], dirty[3], `f${k}`);
    }

    // hover
    if (this._hoverAt && !this.drag && !V) {
      if (this.view === 'building') {
        if (camChanged || this._hoverDirty || !this._hoverSeen || this._hoverSeen[0] !== this._hoverAt[0] || this._hoverSeen[1] !== this._hoverAt[1]) {
          this._setHoverLevel(this._levelAt(this._hoverAt[0], this._hoverAt[1]));
          this._hoverSeen = this._hoverAt; this._hoverDirty = false;
        }
      } else if (this.pick) {
        const a = this._areaAt(this._hoverAt[0], this._hoverAt[1]), h = this._hoverArea;
        if ((a && a.id) !== (h && h.id)) { this._hoverArea = a; this.ui.setPickTarget(a ? a.name : null, null, a && !a.ok); }
        this.ui.canvas.classList.toggle('hover', !!(a && a.ok));
      } else {
        const h = this._pick(this._hoverAt[0], this._hoverAt[1]);
        this.ui.canvas.classList.toggle('hover', !!h);
      }
    }
    // the floor under the pointer lights up (eased)
    let tintMoving = false;
    for (const l of BLD_LEVELS) {
      const hl = this._hoverLevel === l || (l === ROOF_L && this._hoverLevel === 4);
      const target = this.view === 'building' && !V && hl ? 1 : 0;
      this._tintOk[l] = FLOORS.includes(l === ROOF_L ? 4 : l);
      this._tintA[l] = this.reduced ? target : damp(this._tintA[l], target, 14, dt);
      if (Math.abs(this._tintA[l] - target) > 0.003) tintMoving = true;
    }
    this.ui.setBuildingHover(this._hoverCard());

    // outlines of the levels that are not on screen (cached per camera height)
    if (this._ghostF !== this.lvl) { this._ghost = ghostLines(this.lvl).f32(); this._ghostF = this.lvl; }
    const fy = levelY(this.lvl);

    this._buildBatch(B);
    this.renderer.render({
      vp: cam.viewProj(), time: sim.t, plan: this.plan, fade: [1, 1, 1, 1], trailMat: M.trail, gradAmt: 0.12, gridMat: M.grid, blur: [3, 1.6],
      edge: this.narrow ? EDGE_NARROW : EDGE_WIDE,
      sets: this._sets(B),
      ghost: { data: this._ghost, n: this._ghost.length / LINE_STRIDE, cut: [fy + WALL_H, fy - SLAB_T], range: GHOST_RANGE, alpha: B.ghost },
      guides: this.guides.n ? { ...this.guides, alpha: B.guide } : null,
      clip: B.mode === 'bld' ? 1e9 : fy + WALL_H + 0.002,
      inst: this.batch.inst, decals: this.batch.decals, lines: this.batch.lines,
    });

    // overlay (tags, labels, chips) belongs to the floor view
    this.ui.root.classList.toggle('fl-on', B.flr > 0.5);
    if (camChanged || B.mode === 'mix') this.ui.layoutFloorLabels(cam, this.oa);
    for (const e of sim.events) {
      if (e.t <= this._evT) continue;
      this._evT = e.t;
      if (B.flr < 0.99) continue;
      const mine = this.sel && this.sel.type === 'robot' && e.robot === this.sel.id;
      const rob = e.robot && sim.robots.find((q) => q.id === e.robot);
      if (e.floor !== this.floor && !(rob && rob.inCab)) continue;   // news from floors that are not on screen
      if (e.type === 'door' && !mine) continue;          // door chips only for the selected robot
      if (e.type === 'ok' && !mine && /docked/.test(e.text)) continue;
      this.ui.pushEvent(e, this.time);
    }
    this.ui.frame(cam, sim, this.sel, this.time, (r) => this._visible(r), levelY(this.lvl));
    if (this.sel && this.time - this._cardT > 0.12) { this._cardT = this.time; this._renderCard(); }
    if (this.sel && this.sel.type === 'robot' && this.pr) this._renderPreview(dt);

    // the building view keeps drawing while lifts move inside it; the floor view while robots do
    return this.playing || camMoving || themeMoving || tintMoving || this._settle > 0 || this.ui.events.length > 0
      || (this.sel && this.sel.type === 'robot' && !this.reduced) || (this.pick && !this.reduced);
  }

  /** the static sets to draw: floors, their page shadows, the building's levels, the street */
  _sets(B) {
    const sim = this.sim, out = [];
    if (B.mode === 'floor') {
      for (const k of FLOORS) out.push({ id: `p${k}`, alpha: this.pa[k] }, { id: `f${k}`, alpha: this.df[k], fade: sim.fades[k] });
      return out;
    }
    for (const k of FLOORS) {
      if (k === B.target) { out.push({ id: `p${k}`, alpha: this.pa[k] }, { id: `f${k}`, alpha: 1, fade: sim.fades[k] }); continue; }
      out.push({ id: `f${k}`, alpha: B.inner[k], fade: sim.fades[k], offset: [0, B.lift[k], 0], noClip: true, noCrisp: true });
    }
    // level 4 has no model of its own: floor 2's offices stand in behind the frosted glass
    out.push({ id: 'f2', alpha: B.inner[4], fade: sim.fades[2], offset: [0, levelY(4) - levelY(2) + B.lift[4], 0], noClip: true, noCrisp: true });
    const pick = hexRgb(THEMES[this.theme].pick.t), no = hexRgb(THEMES[this.theme].pickNo.t);
    for (const l of BLD_LEVELS) {
      const ta = this._tintA[l], ok = this._tintOk[l];
      out.push({ id: `b${l}`, alpha: B.shell[l], offset: [0, B.lift[l], 0], noClip: true, clear: true,
        tint: ta > 0.002 ? [...(ok ? pick : no), (ok ? 0.42 : 0.2) * ta] : null });
    }
    out.push({ id: 'st', alpha: B.ctx, noClip: true, radial: [STREET_CENTRE[0], STREET_CENTRE[1], 30, 74] });
    return out;
  }

  _renderCard() {
    if (!this.sel || !this.sim) return;
    if (this.sel.type === 'robot') {
      const r = this.sim.robots.find((q) => q.id === this.sel.id);
      this.ui.renderRobot(r, this.sim, { resolve: this.sim.canResolve(r), clean: !!r.T.clean, cleanOk: this.sim.canClean(r), picking: !!this.pick, onScreen: this._visible(r) });
    } else this.ui.renderLift(this.sim.lifts.find((l) => l.id === this.sel.id));
  }

  _renderPreview(dt) {
    const c = this.ui.preview, r = this.sim.robots.find((q) => q.id === this.sel.id);
    const w = c.clientWidth, h = c.clientHeight; if (!w || !h || !r) return;
    this.pr.resize(w, h, this.dpr);
    const B = this.pBatch; B.reset();
    this._turn = (this._turn ?? 0.6) + (this.reduced || !this.playing ? 0 : dt * 0.45);
    robotParts(B, r, this.time, null, 1, 0, 0, 0, this._turn);
    B.decal(0, 0.002, 0, 0, Math.max(r.len, r.wid) * 1.8, Math.max(r.len, r.wid) * 1.8, 0, M.shadow, 1.1);
    const pc = this.pcam;
    pc.w = w; pc.h = h; pc.center = [0, r.h * 0.5, 0]; pc.ox = 0; pc.oy = -0.02; pc.panX = 0; pc.panY = 0; pc.zoom = 1;
    pc.baseH = Math.max(r.h, r.len, r.wid) * 1.55 + 0.15;
    this.pr.render({ vp: pc.viewProj(), time: this.sim.t, plan: this.plan, fade: [0, 0, 0, 0], trailMat: M.trail, gradAmt: 0.08, inst: B.inst, decals: B.decals, lines: B.lines });
  }

  /* ------------------------------------------------- dynamic geometry */
  _buildBatch(B) {
    const Bt = this.batch, sim = this.sim, t = sim.t, df = this.df, flr = B.flr;
    Bt.reset();
    const sel = this.sel, fy = levelY(this.lvl);

    // robots — negative alpha = not cut by the section plane (riding a lift, or fading on another floor)
    for (const r of sim.robots) {
      const a0 = r.alpha * r.dv * flr;
      if (r.hidden || a0 < 0.01) continue;
      const a = r.lift || !df[r.floor] ? -a0 : a0;     // r.lift: in the cab or just stepping out of it
      robotParts(Bt, r, t, sel, a);
      Bt.decal(r.x, r.y + 0.008, r.z, r.heading, r.len * 1.45, r.wid * 1.5, 0, M.shadow, a);
      const isSel = sel && sel.type === 'robot' && sel.id === r.id;
      const size = Math.max(r.len, r.wid) * 2.5;
      if (isSel) {
        Bt.decal(r.x, r.y + 0.01, r.z, 0, size, size, 1, M.ringSel, a, 0.62 + 0.04 * Math.sin(this.time * 3.2), 0.08);
        Bt.decal(r.x, r.y + 0.009, r.z, 0, size, size, 4, M.glow, 0.8 * a);
      }
      if (r.status === 'attention') {
        const ph = (t * 0.9) % 1;
        Bt.decal(r.x, r.y + 0.011, r.z, 0, size * 1.5, size * 1.5, 1, M.ringWarn, (1 - ph) * 0.9 * a, 0.25 + ph * 0.7, 0.07);
        Bt.decal(r.x, r.y + 0.009, r.z, 0, size, size, 4, M.glowWarn, 0.9 * a);
      }
      if (r.status === 'charging') Bt.decal(r.x, r.y + 0.009, r.z, 0, size, size, 4, M.glow, (0.45 + 0.35 * Math.sin(t * 2.4)) * a);
      // route (only on the floor that is on screen: lines have no per-item fade)
      if (flr > 0.99 && r.follow && !r.inCab && r.floor === this.floor && df[r.floor]) {
        const pts = r.follow.remaining();
        if (pts.length > 1) {
          pts[0] = [r.x, r.z];
          Bt.poly(pts, r.y + 0.03, isSel ? M.lnRouteSel : M.lnRoute, isSel ? 2.4 : 1.5, 0.3, 0.7);
          if (isSel) { const e = pts[pts.length - 1]; Bt.decal(e[0], r.y + 0.01, e[1], 0, 0.9, 0.9, 1, M.ringSel, 0.9, 0.55, 0.14); }
        }
      }
    }

    // lifts: glass cab (never cut: it rides through the floors; inside the frosted building it shows
    // as a soft shape moving up and down) + landing doors on the floors drawn
    for (const l of sim.lifts) {
      const y = l.y, [cw, cd] = l.cab, hx = cw / 2, hz = cd / 2, X = -1;
      Bt.part('box', l.x, y, l.z, 0, cw, 0.08, cd, M.liftFloor, X);
      for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) Bt.part('box', l.x + dx * (hx - 0.035), y + 0.08, l.z + dz * (hz - 0.035), 0, 0.07, 2.02, 0.07, M.liftFrame, X);
      for (const dz of [-1, 1]) Bt.part('box', l.x, y + 2.06, l.z + dz * (hz - 0.035), 0, cw, 0.07, 0.07, M.liftFrame, X);
      for (const dx of [-1, 1]) Bt.part('box', l.x + dx * (hx - 0.035), y + 2.06, l.z, 0, 0.07, 0.07, cd, M.liftFrame, X);
      Bt.part('box', l.x, y + 0.92, l.z - hz + 0.1, 0, cw - 0.3, 0.04, 0.04, M.liftFrame, X);
      Bt.part('box', l.x, y + 0.1, l.z - hz + 0.02, 0, cw - 0.12, 1.94, 0.03, M.liftGlass, X, true);
      for (const dx of [-1, 1]) Bt.part('box', l.x + dx * (hx - 0.02), y + 0.1, l.z, 0, 0.03, 1.94, cd - 0.12, M.liftGlass, X, true);
      if (l.door > 0.05) Bt.part('box', l.x, y + 0.08, l.z + hz - 0.06, 0, cw - 0.25, 0.015, 0.05, M.robotLight, X);
      for (const k of FLOORS) {
        if (!df[k]) continue;
        const ly = levelY(k), here = l.level === k && Math.abs(l.y - ly) < 0.02 && l.state !== 'moving';
        const o = here ? smooth(l.door) : 0;
        for (const s of [-1, 1]) Bt.part('box', l.x + s * (0.33 + 0.6 * o), ly, l.doorZ + T_LIFT / 2 + 0.035, 0, 0.66, WALL_H - 0.06, 0.05, o > 0.02 ? M.doorActive : M.liftDoor, df[k]);
        if (o > 0.02) Bt.decal(l.x, ly + 0.007, l.doorZ + 0.6, 0, 1.7, 1.2, 3, M.glow, o * flr, 0.5, 0.6);
      }
      const [sx0, sz0, sx1, sz1] = l.shaft;
      // the shaft above the floor on screen: a faint glass volume (its outline is in the ghost pass)
      if (flr > 0.01 && SHAFT_TOP > fy + WALL_H) Bt.part('box', (sx0 + sx1) / 2, fy + WALL_H, (sz0 + sz1) / 2, 0, sx1 - sx0, SHAFT_TOP - fy - WALL_H, sz1 - sz0, M.ghostGlass, -flr, true);
      if (flr > 0.99 && l.state === 'moving') {
        const ty = levelY(l.target), a = Math.min(y, ty), b = Math.max(y, ty) + 2.15;
        for (const [x, z] of [[sx0, sz0], [sx1, sz0], [sx1, sz1], [sx0, sz1]]) Bt.line([x, a, z], [x, b, z], M.lnGhostActive, -1.4, 0.3, 0, l.dir * 1.6);
      }
      const isSel = sel && sel.type === 'lift' && sel.id === l.id;
      if (isSel) {
        Bt.poly([[sx0, sz0], [sx1, sz0], [sx1, sz1], [sx0, sz1], [sx0, sz0]], y + 0.02, M.lnGhostActive, -2, 0, 0);
        Bt.decal(l.x, y + 0.095, l.z, 0, cw + 0.6, cd + 0.6, 4, M.glow, -0.9);
      }
    }

    // room doors of the floors on screen
    for (const d of sim.doors) {
      if (!df[d.floor]) continue;
      const a = df[d.floor];
      const o = smooth(d.open), zc = d.z + d.side * (T_INT / 2 + 0.03), h = WALL_H - 0.03, y0 = levelY(d.floor);
      const mat = o > 0.02 ? M.doorActive : M.door;
      const panels = d.double ? [[-1, d.w / 2], [1, d.w / 2]] : [[0, d.w]];
      for (const [s, w] of panels) {
        const cx = d.double ? d.x + s * (w / 2 + (w - 0.05) * o) : d.x + (w - 0.08) * o;
        if (d.glass) {
          Bt.part('box', cx, y0 + 0.04, zc, 0, w, h - 0.08, 0.04, M.glass, a, true);
          Bt.part('box', cx, y0 + h - 0.04, zc, 0, w, 0.05, 0.05, mat, a);
          Bt.part('box', cx, y0, zc, 0, w, 0.05, 0.05, mat, a);
        } else Bt.part('box', cx, y0, zc, 0, w, h, 0.05, mat, a);
      }
      if (o > 0.02) Bt.decal(d.x, y0 + 0.006, d.z, 0, d.w + 0.6, 1.5, 3, M.glow, o * 0.85 * a * flr, 0.5, 0.5);
    }

    // obstacles (incident)
    for (const ob of sim.obstacles) {
      const fl = df[ob.floor] || 0;
      const a = ob.gone == null ? Math.min(1, (t - ob.born) / 0.3) : Math.max(0, 1 - (t - ob.gone) / 0.4);
      const k = smooth(a);
      if (k <= 0.01 || fl < 0.01) continue;
      const y0 = levelY(ob.floor);
      Bt.part('rbox', ob.x, y0, ob.z, ob.rot, 0.66 * k, 0.5 * k, 0.56 * k, M.obstacle, fl);
      Bt.part('box', ob.x, y0 + 0.5 * k, ob.z, ob.rot, 0.5 * k, 0.03, 0.4 * k, M.ledWarn, fl);
      Bt.decal(ob.x, y0 + 0.008, ob.z, ob.rot, 1.0 * k, 0.9 * k, 0, M.shadow, fl);
    }

    // reserved cleaning areas
    for (const v of Object.values(sim.reserve)) {
      const Z = v.zone, a = (df[Z.floor] || 0) * flr;
      if (a < 0.01) continue;
      const [x0, z0, x1, z1] = Z.box || Z.r, y0 = levelY(Z.floor);
      Bt.decal((x0 + x1) / 2, y0 + 0.005, (z0 + z1) / 2, 0, x1 - x0 + 0.2, z1 - z0 + 0.2, 3, M.reserve, a, 0.08, 0.04);
      if (flr > 0.99) Bt.poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], y0 + 0.02, M.lnReserve, 1.2, 0.25, 0.25);
    }

    // "New task": the area under the pointer lights up in green
    const A = this.pick && this._hoverArea;
    if (A && df[A.floor]) {
      const [x0, z0, x1, z1] = A.r, y0 = levelY(A.floor), pulse = 0.85 + 0.15 * Math.sin(this.time * 4);
      Bt.decal((x0 + x1) / 2, y0 + 0.012, (z0 + z1) / 2, 0, x1 - x0, z1 - z0, 3, A.ok ? M.pick : M.pickNo, A.ok ? pulse : 1, 0.04, 0.015);
      Bt.poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], y0 + 0.03, A.ok ? M.lnPick : M.lnPickNo, A.ok ? 2.5 : 1.5, A.ok ? 0 : 0.25, 0);
    }

    // exploded view: dashed guides up the corners, from the floor that opens to the lifted levels
    const G = this.guides; G.n = 0;
    if (B.guide > 0.01 && B.target) {
      const k = B.target, y0 = levelY(k + 1) - SLAB_T, y1 = ROOF_Y + PARAPET_H + B.lift[ROOF_L];
      let i = 0;
      for (const [x, z] of OUTLINE) {
        G.data.set([x, y0, z, x, y1, z, M.lnGuide, -1, 0.34, 0, 0], i * LINE_STRIDE); i++;
      }
      G.n = i;
    }
  }

  /* ================================================= hero (bare) mode: chrome="off" */

  _resizeBare() {
    const w = this.clientWidth, h = this.clientHeight;
    if (!w || !h) return;
    this.cssW = w; this.cssH = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, BARE_DPR, Math.sqrt(BARE_MP / (w * h)));
    this.cam.w = w; this.cam.h = h;
    if (this.renderer) this.renderer.resize(w, h, this.dpr);
    this._fit();
    this._kick();
  }

  /** the fixed cameras of the bare views, each fitted into the element's box with a small margin */
  _fitBare(frame) {
    const s = clamp(Math.min(this.cssW / 960, this.cssH / 620), 0.45, 1.5), top = FLOORS[FLOORS.length - 1];
    if (this.stack) {
      const pts = [], y1 = levelY(top) * (1 + this.gap) + WALL_H + 0.4, m = 18 * s;
      for (const [x, z] of OUTLINE) pts.push([x, -SLAB_T, z], [x, y1, z]);
      for (const [x0, z0, x1, z1] of SLABS) pts.push([x1 + 3, -SLAB_T, z0], [x1 + 3, -SLAB_T, z1 + 1], [x0, -SLAB_T, z1 + 1]);   // its soft shadow
      this.rigS = frame(pts, { l: m, r: m, t: m, b: m });
    } else {
      // open: from the street up to the cut of floor 3 plus some air — the levels that hover above dip into it.
      // With lift="…" the levels stay close and the whole exploded building is in the frame. above="off" keeps
      // the frame of the default pose, so both register: the same picture without the levels above.
      const near = this.liftBy != null && !this.noAbove, pts = [], bp = [];
      const y1 = near ? ROOF_Y + PARAPET_H + 2.3 + this.liftBy + POSE_STEP * (ROOF_L - FLOORS[0] - 1) : levelY(top) + WALL_H + POSE_HEAD;
      for (const [x, z] of OUTLINE) { pts.push([x, GROUND_Y, z], [x, y1, z]); bp.push([x, GROUND_Y, z], [x, ROOF_Y + PARAPET_H + 2.3, z]); }
      this.rigO = frame(pts, { l: 40 * s, r: 40 * s, t: (near ? 34 : 4) * s, b: 46 * s });
      this.rigC = frame(bp, { l: 40 * s, r: 40 * s, t: 34 * s, b: 46 * s });
    }
    this._snapCam = true;
    this._bareCam(0);        // robots() and anchors() are right before the first frame is drawn
  }

  /** the camera a bare view rests at: H = log of the visible height, (u, v) = centre of the window */
  _camGoal() { const R = this.stack ? this.rigS : this.view === 'floor' ? this.rigO : this.rigC; return { H: Math.log(R.baseH), u: R.ox, v: R.oy }; }
  /** fixed in the stack; in the pose views it glides when the view changes and snaps when the box changes */
  _bareCam(dt) {
    const g = this._camGoal(), K = ['H', 'u', 'v'];
    let C = this._cs, moving = false;
    if (!C) C = this._cs = { H: { x: g.H, v: 0 }, u: { x: g.u, v: 0 }, v: { x: g.v, v: 0 } };
    if (!this._snapCam && !this.reduced && !this.stack && dt > 0) {
      const n = Math.max(1, Math.ceil(dt * 120));
      for (const k of K) {
        for (let i = 0; i < n; i++) springTo(C[k], g[k], POSE_W, dt / n);
        if (Math.abs(g[k] - C[k].x) > 4e-4 || Math.abs(C[k].v) > 4e-4) moving = true;
      }
    }
    if (!moving) for (const k of K) { C[k].x = g[k]; C[k].v = 0; }
    this._snapCam = false;
    this._setCamN({ H: Math.exp(C.H.x), u: C.u.x, v: C.v.x });
    return moving;
  }

  /* ----------------------------------------------- the building held open */
  /** floor k open: the levels above it are lifted, every other level stands behind frosted glass; k = 0: closed */
  _poseGoal() {
    const k = this.view === 'floor' ? this.floor : 0, g = { open: k, lift: [0], shell: [0] };
    const up = !k ? 0 : this.noAbove ? this._awayLift(k + 1) : this.liftBy != null ? this.liftBy : POSE_UP - levelY(k + 1);
    for (const l of BLD_LEVELS) {
      const i = l - k;                                        // 1 = the first level above the open floor
      g.lift[l] = k && i > 0 ? up + POSE_STEP * (i - 1) : 0;
      g.shell[l] = l === k ? 0 : 1;
    }
    return g;
  }
  /** above="off": how far level l has to rise until its lowest corner has left the resting frame by POSE_AWAY metres */
  _awayLift(l) {
    const R = this.rigO;
    if (!R) return 60;
    return Math.max(0, (R.oy + R.baseH / 2 - this._uv(PLAN.x1, levelY(l) - SLAB_T, 19)[1]) / CAM_UP[1]) + POSE_AWAY;
  }
  /**
   * How the pose draws what moves: Y(y) = the height a simulation height is drawn at, A(y) = how strongly (null = fully).
   * Default: heights are stretched with the lifted levels, so a cab rides up into the level that hovers above.
   * above="off": the levels above the open floor have flown out of the frame and nothing is drawn of them; in the gap
   * under them nothing is stretched — a cab that leaves upwards rides on at its own speed and dissolves above the cut.
   */
  _poseMap(S) {
    const k = S.open, lift = (l) => S.lift[l].x;
    if (!this.noAbove || !k) return { Y: (y) => this._liftedY(lift, y), A: null, gone: 0 };
    const y0 = levelY(k), y1 = levelY(k + 1), gone = smooth(span01(lift(k + 1), 3, 14));
    return {
      Y: (y) => (y > y0 && y < y1 ? y + lift(k + 1) * (1 - gone) * (y - y0) / FLOOR_H : this._liftedY(lift, y)),
      A: (y) => (y < y0 + 1e-3 ? 1 : y < y1 - 1e-3 ? 1 - gone * smooth(span01(y - y0, 0.4, 2.4)) : 1 - gone),
      gone,
    };
  }
  /** levels and glass move to the pose asked for; true while they are still on their way */
  _pose(dt) {
    const G = this._poseGoal();
    let S = this._ps, moving = false;
    if (!S) { S = this._ps = { lift: [], shell: [] }; for (const l of BLD_LEVELS) { S.lift[l] = { x: G.lift[l], v: 0 }; S.shell[l] = { x: G.shell[l], v: 0 }; } }
    S.open = G.open;
    if (!this.reduced && dt > 0) {
      const n = Math.max(1, Math.ceil(dt * 120));
      for (const l of BLD_LEVELS) {
        for (let i = 0; i < n; i++) { springTo(S.lift[l], G.lift[l], POSE_W, dt / n); springTo(S.shell[l], G.shell[l], POSE_W * 1.25, dt / n); }
        if (Math.abs(G.lift[l] - S.lift[l].x) > 0.004 || Math.abs(S.lift[l].v) > 0.004 || Math.abs(G.shell[l] - S.shell[l].x) > 0.002 || Math.abs(S.shell[l].v) > 0.002) moving = true;
      }
    }
    if (!moving) for (const l of BLD_LEVELS) { S.lift[l].x = G.lift[l]; S.lift[l].v = 0; S.shell[l].x = G.shell[l]; S.shell[l].v = 0; }
    return moving;
  }
  /** a simulation height → the height it is drawn at while levels are lifted (lift(l) = metres level l is lifted) */
  _liftedY(lift, y) {
    const f = clamp(y / FLOOR_H + 1, 0, ROOF_L), i = Math.floor(f), a = i >= 1 ? lift(i) : 0, b = lift(Math.min(ROOF_L, i + 1));
    return y + a + (b - a) * (f - i);
  }

  _drawPose(dt) {
    const sim = this.sim, cam = this.cam;
    let moving = this._pose(this._ps ? dt : 0);
    moving = this._bareCam(dt) || moving;
    const S = this._ps, k = S.open, Bt = this.batch, lift = (l) => S.lift[l].x, { Y, A, gone } = this._poseMap(S);
    const ga = 1 - gone;      // above="off": guides and the faint shafts above the open floor go with the levels
    Bt.reset();
    this._scene({ Y, A, at: () => Bt, route: (r) => r.floor === k });
    // where two levels stand apart: dashed guides up the corners; above the open floor the lift shafts go on as faint glass
    const Gd = this.guides;
    if (Gd.data.length < LINE_STRIDE * 64) Gd.data = new Float32Array(LINE_STRIDE * 64);
    let n = 0;
    for (let l = 1; l < ROOF_L; l++) {
      const y0 = levelY(l) + lift(l) + WALL_H + (FLOOR_H - SLAB_T - WALL_H) * clamp(S.shell[l].x, 0, 1), y1 = levelY(l + 1) + lift(l + 1) - SLAB_T;
      if (y1 - y0 < 0.3 || ga < 0.01) continue;
      for (const [x, z] of OUTLINE) Gd.data.set([x, y0, z, x, y1, z, M.lnGuide, -1, 0.34, 0, 0], n++ * LINE_STRIDE);
      if (l !== k) continue;
      for (const q of sim.lifts) {
        const [sx0, sz0, sx1, sz1] = q.shaft;
        for (const [x, z] of [[sx0, sz0], [sx1, sz0], [sx1, sz1], [sx0, sz1]]) Gd.data.set([x, y0, z, x, y1, z, M.lnGhost, -1, 0.22, 0, 0], n++ * LINE_STRIDE);
        Bt.part('box', (sx0 + sx1) / 2, y0, (sz0 + sz1) / 2, 0, sx1 - sx0, y1 - y0, sz1 - sz0, M.ghostGlass, -ga, true);
      }
    }
    Gd.n = n;
    // a moving lift: dashes run along its shaft in the direction of travel (above="off": up to the cut of the open floor)
    const cut = gone > 0 ? levelY(k) + WALL_H + (1 - gone) * 60 : 1e9;
    for (const q of sim.lifts) if (q.state === 'moving') {
      const [sx0, sz0, sx1, sz1] = q.shaft, a = Y(Math.min(q.y, levelY(q.target))), b = Math.min(cut, Y(Math.max(q.y, levelY(q.target))) + 2.15);
      if (b - a < 0.05) continue;
      for (const [x, z] of [[sx0, sz0], [sx1, sz0], [sx1, sz1], [sx0, sz1]]) Bt.line([x, a, z], [x, b, z], M.lnGhostActive, -1.4, 0.3, 0, q.dir * 1.6);
    }
    this.renderer.render({
      vp: cam.viewProj(), time: sim.t, plan: this.plan, fade: [1, 1, 1, 1], trailMat: M.trail, gradAmt: 0.12, gridMat: M.grid, blur: [3, 1.6],
      edge: this.narrow ? EDGE_NARROW : EDGE_WIDE,
      sets: this._poseSets(S),
      guides: n ? { data: Gd.data, n, alpha: ga } : null,
      clip: 1e9,
      inst: Bt.inst, decals: Bt.decals, lines: Bt.lines,
    });
    return moving;
  }

  /** the static sets of the pose: every floor at its (lifted) height, the frosted levels, the street */
  _poseSets(S) {
    const sim = this.sim, out = [], top = this.cam.window()[3] + 0.5;
    // a lifted level whose lowest corner is above the frame is not drawn at all
    const seen = (l) => S.lift[l].x < 0.5 || this._uv(PLAN.x1, levelY(l) - SLAB_T + S.lift[l].x, 19)[1] < top;
    for (const l of FLOORS) if (seen(l)) out.push({ id: `f${l}`, alpha: 1, fade: sim.fades[l], offset: [0, S.lift[l].x, 0], noCrisp: S.shell[l].x > 0.5 });
    // level 4 has no model of its own: floor 2's offices stand in behind the frosted glass (as in the building view)
    if (seen(4)) out.push({ id: 'f2', alpha: 1, fade: sim.fades[2], offset: [0, levelY(4) - levelY(2) + S.lift[4].x, 0], noCrisp: true });
    for (const l of BLD_LEVELS) {
      const a = clamp(S.shell[l].x, 0, 1);
      if (a > 0.002 && seen(l)) out.push({ id: `b${l}`, alpha: a, offset: [0, S.lift[l].x, 0], clear: true });
    }
    out.push({ id: 'st', alpha: 1, radial: [STREET_CENTRE[0], STREET_CENTRE[1], 30, 74] });
    return out;
  }

  /* ------------------------------------------------------------ the stack */
  /** per floor one set each for the room floors, the slab, the walls and the furniture, so each has its own strength */
  _initStack() {
    const R = this.renderer, sim = this.sim, L = STACK_LOOK;
    const part = (a, stride, from, to) => a.subarray(from * stride, to == null ? a.length : to * stride);
    for (const k of FLOORS) {
      const F = this.world.floors[k], c = F.cut;
      R.setStatic('floor', F.floor, `k${k}`);
      R.setStatic('opaque', part(F.opaque, MESH_STRIDE, 0, c.slab.opaque), `e${k}`);
      R.setStatic('lines', part(F.lines, LINE_STRIDE, 0, c.slab.lines), `e${k}`);
      R.setStatic('opaque', part(F.opaque, MESH_STRIDE, c.slab.opaque, c.walls.opaque), `w${k}`);
      R.setStatic('lines', part(F.lines, LINE_STRIDE, c.slab.lines, c.walls.lines), `w${k}`);
      R.setStatic('decals', part(F.decals, DECAL_STRIDE, 0, c.walls.decals), `w${k}`);
      R.setStatic('glass', part(F.glass, MESH_STRIDE, 0, c.walls.glass), `w${k}`);
      R.setStatic('glassLines', part(F.glassLines, LINE_STRIDE, 0, c.walls.glassLines), `w${k}`);
      R.setStatic('opaque', part(F.opaque, MESH_STRIDE, c.walls.opaque), `u${k}`);
      R.setStatic('lines', part(F.lines, LINE_STRIDE, c.walls.lines), `u${k}`);
      R.setStatic('decals', part(F.decals, DECAL_STRIDE, c.walls.decals), `u${k}`);
      R.setStatic('glass', part(F.glass, MESH_STRIDE, c.walls.glass), `u${k}`);
      const cov = sim.covs[k];
      R.initCoverage(cov.w, cov.h, cov.data, `k${k}`);
    }
    R.setStatic('decals', this.world.floors[FLOORS[0]].page, 'p1');      // the soft shadow under the lowest level
    this.lb = FLOORS.map(() => new Batch());
    this.xb = new Batch();                                               // cabs and riders, seen through the levels above
    this._layers = FLOORS.map((k, i) => {
      const v = (pair) => pair[i ? 1 : 0];
      return {
        offset: [0, 0, 0],
        sets: [
          { id: `k${k}`, opac: v(L.plate), fade: sim.fades[k] },
          { id: `e${k}`, opac: v(L.slab), line: 1 },
          ...(i ? [] : [{ id: 'p1', decal: 1 }]),
          { id: `w${k}`, opac: 1, decal: v(L.wallDecal), line: 1, glass: 1 },
          // furniture is see-through and comes after the robots, so a robot is never cut out by a faint desk in front of it
          { id: `u${k}`, opac: v(L.furn), decal: v(L.furnDecal), line: v(L.furnLine), glass: v(L.furnGlass), late: true },
        ],
        inst: this.lb[i].inst, decals: this.lb[i].decals, lines: this.lb[i].lines,
      };
    });
  }

  _drawStack() {
    const sim = this.sim, g = this.gap, top = FLOORS.length - 1, lb = this.lb;
    this._bareCam(0);
    const Y = (y) => y * (1 + g), at = (y) => lb[clamp(Math.floor(y / FLOOR_H + 1e-3), 0, top)];
    const lo = levelY(FLOORS[0]), hi = levelY(FLOORS[top]);
    for (const b of lb) b.reset();
    this._scene({ Y, at, route: () => true, liftY: (l) => clamp(l.y, lo, hi) });
    // between two levels: dashed guides at the corners, the lift shafts as faint glass with dashed edges
    for (let i = 0; i < top; i++) {
      const Bt = lb[i], y0 = Y(levelY(FLOORS[i])) + WALL_H, y1 = Y(levelY(FLOORS[i + 1])) - SLAB_T;
      if (y1 - y0 < 0.3) continue;
      for (const [x, z] of OUTLINE) Bt.line([x, y0, z], [x, y1, z], M.lnGuide, 1, 0.34);
      for (const q of sim.lifts) {
        const [sx0, sz0, sx1, sz1] = q.shaft;
        for (const [x, z] of [[sx0, sz0], [sx1, sz0], [sx1, sz1], [sx0, sz1]]) Bt.line([x, y0, z], [x, y1, z], M.lnGhost, 1, 0.22);
        Bt.part('box', (sx0 + sx1) / 2, y0, (sz0 + sz1) / 2, 0, sx1 - sx0, y1 - y0, sz1 - sz0, M.ghostGlass, 1, true);
      }
    }
    // a moving lift: dashes run along its shaft in the direction of travel — cut level by level, so every piece
    // is drawn with the layer it stands in
    for (const q of sim.lifts) if (q.state === 'moving') {
      // only the part of the trip between the floors of the stack (a trip to the basement or the top level leaves it)
      const [sx0, sz0, sx1, sz1] = q.shaft, ty = levelY(q.target), a0 = clamp(Math.min(q.y, ty), lo, hi), b0 = clamp(Math.max(q.y, ty), lo, hi);
      if (b0 - a0 < 0.05) continue;
      const a = Y(a0), b = Y(b0) + 2.15;
      for (let i = 0; i <= top; i++) {
        const s0 = Math.max(a, Y(levelY(FLOORS[i]))), s1 = i < top ? Math.min(b, Y(levelY(FLOORS[i + 1]))) : b;
        if (s1 - s0 < 0.05) continue;
        for (const [x, z] of [[sx0, sz0], [sx1, sz0], [sx1, sz1], [sx0, sz1]]) lb[i].line([x, s0, z], [x, s1, z], M.lnGhostActive, 1.4, 0.3, s0 - a, q.dir * 1.6);
      }
    }
    // The shafts stand at the back of the plan, so a cab on its way spends most of the ride behind the level above
    // it. Cabs and their riders are drawn once more on top of everything, faintly: the ride stays readable.
    const X = this.xb; X.reset();
    for (const q of sim.lifts) cabFrame(X, q, Y(clamp(q.y, lo, hi)), 1);
    for (const r of sim.robots) if (r.inCab && !r.hidden && r.alpha > 0.01) robotParts(X, r, sim.t, null, r.alpha, r.x, Y(r.y), r.z, r.heading);
    for (let i = 0; i <= top; i++) this._layers[i].offset[1] = levelY(FLOORS[i]) * g;
    this.renderer.renderStack({ vp: this.cam.viewProj(), time: sim.t, plan: this.plan, trailMat: M.trail, gradAmt: 0.12, edge: [10, 10], layers: this._layers, top: { inst: X.inst, opac: STACK_LOOK.xray } });
    return false;
  }

  /**
   * Dynamic geometry of the bare views: every robot on its own floor, the lifts, doors, obstacles and reserved
   * areas. o.Y(y) = the height a simulation height is drawn at, o.at(y) = the batch (layer) it belongs to,
   * o.route(r) = whether the robot's route is drawn, o.A(y) = how strongly what stands at that height is drawn
   * (optional; 0 = left out), o.liftY(l) = the simulation height a lift's cab is shown at (optional; the stack keeps
   * the cabs between its floors). Nothing here is cut by a section plane: every strength is negative.
   */
  _scene(o) {
    const sim = this.sim, t = sim.t, sel = this.sel, A = o.A, X = -1;
    for (const r of sim.robots) {
      const ra = A ? r.alpha * A(r.y) : r.alpha;
      if (r.hidden || ra < 0.01) continue;
      const y = o.Y(r.y), Bt = o.at(r.y), a = -ra;
      robotParts(Bt, r, t, sel, a, r.x, y, r.z, r.heading);
      Bt.decal(r.x, y + 0.008, r.z, r.heading, r.len * 1.45, r.wid * 1.5, 0, M.shadow, a);
      const isSel = sel && sel.type === 'robot' && sel.id === r.id, size = Math.max(r.len, r.wid) * 2.5;
      if (isSel) {
        Bt.decal(r.x, y + 0.01, r.z, 0, size, size, 1, M.ringSel, a, 0.62 + 0.04 * Math.sin(t * 6.4), 0.08);
        Bt.decal(r.x, y + 0.009, r.z, 0, size, size, 4, M.glow, 0.8 * a);
      }
      if (r.status === 'attention') {
        const ph = (t * 0.9) % 1;
        Bt.decal(r.x, y + 0.011, r.z, 0, size * 1.5, size * 1.5, 1, M.ringWarn, (1 - ph) * 0.9 * a, 0.25 + ph * 0.7, 0.07);
        Bt.decal(r.x, y + 0.009, r.z, 0, size, size, 4, M.glowWarn, 0.9 * a);
      }
      if (r.status === 'charging') Bt.decal(r.x, y + 0.009, r.z, 0, size, size, 4, M.glow, (0.45 + 0.35 * Math.sin(t * 2.4)) * a);
      if (r.follow && !r.inCab && o.route(r)) {
        const pts = r.follow.remaining();
        if (pts.length > 1) {
          pts[0] = [r.x, r.z];
          Bt.poly(pts, y + 0.03, isSel ? M.lnRouteSel : M.lnRoute, isSel ? 2.4 : 1.5, 0.3, 0.7);
          if (isSel) { const e = pts[pts.length - 1]; Bt.decal(e[0], y + 0.01, e[1], 0, 0.9, 0.9, 1, M.ringSel, -0.9, 0.55, 0.14); }
        }
      }
    }

    // lifts: the glass cab, and the landing doors on every floor
    for (const l of sim.lifts) {
      const sy = o.liftY ? o.liftY(l) : l.y, y = o.Y(sy), Bt = o.at(sy), [cw, cd] = l.cab, hx = cw / 2, hz = cd / 2, C = A ? -A(sy) : X, cab = C < -0.01;
      if (cab) {
        cabFrame(Bt, l, y, C);
        Bt.part('box', l.x, y + 0.1, l.z - hz + 0.02, 0, cw - 0.12, 1.94, 0.03, M.liftGlass, C, true);
        for (const dx of [-1, 1]) Bt.part('box', l.x + dx * (hx - 0.02), y + 0.1, l.z, 0, 0.03, 1.94, cd - 0.12, M.liftGlass, C, true);
        if (l.door > 0.05 && sy === l.y) Bt.part('box', l.x, y + 0.08, l.z + hz - 0.06, 0, cw - 0.25, 0.015, 0.05, M.robotLight, C);
      }
      for (const k of FLOORS) {
        const K = A ? -A(levelY(k)) : X;
        if (K > -0.01) continue;
        const ly = o.Y(levelY(k)), Bk = o.at(levelY(k)), here = l.level === k && Math.abs(l.y - levelY(k)) < 0.02 && l.state !== 'moving';
        const op = here ? smooth(l.door) : 0;
        for (const s of [-1, 1]) Bk.part('box', l.x + s * (0.33 + 0.6 * op), ly, l.doorZ + T_LIFT / 2 + 0.035, 0, 0.66, WALL_H - 0.06, 0.05, op > 0.02 ? M.doorActive : M.liftDoor, K);
        if (op > 0.02) Bk.decal(l.x, ly + 0.007, l.doorZ + 0.6, 0, 1.7, 1.2, 3, M.glow, op * K, 0.5, 0.6);
      }
      if (cab && sel && sel.type === 'lift' && sel.id === l.id) {
        const [sx0, sz0, sx1, sz1] = l.shaft;
        if (C < -0.5) Bt.poly([[sx0, sz0], [sx1, sz0], [sx1, sz1], [sx0, sz1], [sx0, sz0]], y + 0.02, M.lnGhostActive, -2, 0, 0);
        Bt.decal(l.x, y + 0.095, l.z, 0, cw + 0.6, cd + 0.6, 4, M.glow, 0.9 * C);
      }
    }

    // room doors
    for (const d of sim.doors) {
      const K = A ? -A(levelY(d.floor)) : X;
      if (K > -0.01) continue;
      const y0 = o.Y(levelY(d.floor)), Bt = o.at(levelY(d.floor));
      const op = smooth(d.open), zc = d.z + d.side * (T_INT / 2 + 0.03), h = WALL_H - 0.03;
      const mat = op > 0.02 ? M.doorActive : M.door;
      const panels = d.double ? [[-1, d.w / 2], [1, d.w / 2]] : [[0, d.w]];
      for (const [s, w] of panels) {
        const cx = d.double ? d.x + s * (w / 2 + (w - 0.05) * op) : d.x + (w - 0.08) * op;
        if (d.glass) {
          Bt.part('box', cx, y0 + 0.04, zc, 0, w, h - 0.08, 0.04, M.glass, K, true);
          Bt.part('box', cx, y0 + h - 0.04, zc, 0, w, 0.05, 0.05, mat, K);
          Bt.part('box', cx, y0, zc, 0, w, 0.05, 0.05, mat, K);
        } else Bt.part('box', cx, y0, zc, 0, w, h, 0.05, mat, K);
      }
      if (op > 0.02) Bt.decal(d.x, y0 + 0.006, d.z, 0, d.w + 0.6, 1.5, 3, M.glow, op * 0.85 * K, 0.5, 0.5);
    }

    // obstacles (incident)
    for (const ob of sim.obstacles) {
      const a = ob.gone == null ? Math.min(1, (t - ob.born) / 0.3) : Math.max(0, 1 - (t - ob.gone) / 0.4), k = smooth(a);
      const K = A ? -A(levelY(ob.floor)) : X;
      if (k <= 0.01 || K > -0.01) continue;
      const y0 = o.Y(levelY(ob.floor)), Bt = o.at(levelY(ob.floor));
      Bt.part('rbox', ob.x, y0, ob.z, ob.rot, 0.66 * k, 0.5 * k, 0.56 * k, M.obstacle, K);
      Bt.part('box', ob.x, y0 + 0.5 * k, ob.z, ob.rot, 0.5 * k, 0.03, 0.4 * k, M.ledWarn, K);
      Bt.decal(ob.x, y0 + 0.008, ob.z, ob.rot, 1.0 * k, 0.9 * k, 0, M.shadow, K);
    }

    // areas reserved for cleaning
    for (const v of Object.values(sim.reserve)) {
      const Z = v.zone, K = A ? -A(levelY(Z.floor)) : X;
      if (K > -0.01) continue;
      const [x0, z0, x1, z1] = Z.box || Z.r, y0 = o.Y(levelY(Z.floor)), Bt = o.at(levelY(Z.floor));
      Bt.decal((x0 + x1) / 2, y0 + 0.005, (z0 + z1) / 2, 0, x1 - x0 + 0.2, z1 - z0 + 0.2, 3, M.reserve, K, 0.08, 0.04);
      if (K < -0.5) Bt.poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], y0 + 0.02, M.lnReserve, 1.2, 0.25, 0.25);
    }
  }

  /* --------------------------------------------------------- frame loop */
  _frameBare(now) {
    this._raf = 0;
    if (!this.visible || !this.pageVisible || !this.renderer) return;
    const t0 = performance.now(), gap = this._last ? now - this._last : 0;
    const dt = this._last ? Math.min(0.1, gap / 1000) : 1 / 60;
    this._last = now;
    this.time += dt;
    if (gap > 0 && gap < 400) this._fms = this._fms ? this._fms + (gap - this._fms) * 0.1 : gap;
    if (this.playing) { this.sim.advance(dt * BASE_RATE * SPEEDS[this.speedIdx]); if (this._simOver()) this._simAgain(); }
    const sim = this.sim;
    this._robotStates();
    const themeMoving = this._themeStep(dt);
    for (const k of FLOORS) {
      const d = sim.covs[k].takeDirty();
      if (d) this.renderer.updateCoverage(d[0], d[1], d[2], d[3], `${this.stack ? 'k' : 'f'}${k}`);
    }
    const P = this._probe;
    if (P) this._probeBegin(P);
    const moving = this.stack ? this._drawStack() : this._drawPose(dt);
    if (P) this._probeEnd(P);
    const c = performance.now() - t0;
    this._cms = this._cms ? this._cms + (c - this._cms) * 0.1 : c;
    // nothing moves while the simulation is paused and the pose has settled: one still frame stays up
    if (this.playing || themeMoving || moving) this._kick();
  }

  /** true when the simulation has run its checked span, or a robot has been standing on its path for too long */
  _simOver() {
    const sim = this.sim, t = sim.t, W = this._w || (this._w = { t, still: {} });
    if (t > BARE_SPAN) return true;
    const dt = t - W.t;
    if (dt < 1) return false;                       // looked at once per simulated second
    W.t = t;
    let stuck = false;
    for (const r of sim.robots) {
      const s = r.follow && r.v < 0.02 && !r.inCab ? (W.still[r.id] || 0) + dt : 0;
      W.still[r.id] = s;
      if (s > BARE_STUCK) stuck = true;
    }
    return stuck;
  }
  /** the simulation from its beginning: the same world, robots at their starting places, floors uncleaned. The
   *  selection stays; olv-robot reports every state that is different now. */
  _simAgain() {
    const R = this.renderer, sim = this.sim = new Sim(this.world);
    for (let i = 0; i < 60 * BARE_WARM; i++) sim.step(1 / 60);
    for (const k of FLOORS) { const c = sim.covs[k]; R.initCoverage(c.w, c.h, c.data, `${this.stack ? 'k' : 'f'}${k}`); c.takeDirty(); }
    if (this._layers) FLOORS.forEach((k, i) => { this._layers[i].sets[0].fade = sim.fades[k]; });
    this._w = null; this.restarts = (this.restarts || 0) + 1;
  }

  _themeStep(dt) {
    if (!this._palTo || this._palShown === this._palTo) return false;
    this._palK = Math.min(1, this._palK + dt / 0.45);
    const k = smooth(this._palK), A = this._palFrom, B = this._palTo, P = this._pal;
    for (let i = 0; i < P.length; i++) P[i] = A[i] + (B[i] - A[i]) * k;
    this.renderer.setPalette(Uint8Array.from(P), MAT_NAMES.length);
    if (this._palK >= 1) this._palShown = this._palTo;
    return this._palK < 1;
  }

  /* ------------------------------------------------------- API for the page */
  /** olv-robot: a robot's state changed (the states of the simulation: working, waiting, lift, attention, charging, ready) */
  _robotStates() {
    const S = this._st;
    for (const r of this.sim.robots) {
      const was = S[r.id];
      if (was === r.status) continue;
      S[r.id] = r.status;
      if (was !== undefined) this.dispatchEvent(new CustomEvent('olv-robot', { detail: { id: r.id, type: r.type, kind: r.kind, state: r.status, floor: r.floor }, bubbles: true, composed: true }));
    }
  }

  /** how the view on screen draws heights, and which floors lie open in it */
  _shown() {
    if (this.stack) {
      // a lift that has left the stack (a trip to the basement or to the top level) is shown resting at the end of
      // its shaft: lift(l) = where and how it is shown
      const g = this.gap, F0 = FLOORS[0], F1 = FLOORS[FLOORS.length - 1], lo = levelY(F0), hi = levelY(F1);
      return {
        Y: (y) => y * (1 + g), open: () => true,
        lift: (l) => {
          const y = clamp(l.y, lo, hi);
          if (y !== l.y) return { y, level: y === lo ? F0 : F1, state: 'idle' };
          const rest = l.state === 'moving' && Math.abs(clamp(levelY(l.target), lo, hi) - y) < 1e-3;     // about to leave
          return { y, level: clamp(l.level, F0, F1), state: rest ? 'idle' : l.state };
        },
      };
    }
    if (this.bare) {
      if (!this._ps) this._pose(0);
      const S = this._ps, k = S.open, top = this.noAbove ? levelY(k) + 1.4 : levelY(k + 1) - 0.2;
      // a rider is in the open while its cab is at the open floor or in the gap above it (above="off": until it has dissolved)
      return { Y: this._poseMap(S).Y, open: (r) => !!k && (r.inCab ? r.y > levelY(k) - 0.2 && r.y < top : r.floor === k) };
    }
    return { Y: (y) => y, open: (r) => this.view === 'floor' && !this.vt && this._visible(r) };
  }

  /**
   * Every robot with its state and where it is on screen right now: [{ id, type, kind, floor, state, x, y, open }].
   * x, y = the middle of its body in CSS pixels, measured from the top left corner of the element's box;
   * open = it stands on a floor that lies open in this view (not behind frosted glass, not on a floor off screen);
   * in the stack: it is not behind a level above it.
   */
  robots() {
    if (!this.sim || !this.cssW || this._failed) return [];      // nothing is drawn without WebGL 2: nothing to point at
    const V = this._shown(), p = [0, 0];
    return this.sim.robots.map((r) => {
      this.cam.project(r.x, V.Y(r.y) + r.h * 0.5, r.z, p);
      const open = this.stack ? !this._under(p[0], p[1], r.y) : !!V.open(r);
      return { id: r.id, type: r.type, kind: r.kind, floor: r.floor, state: r.status, x: Math.round(p[0] * 10) / 10, y: Math.round(p[1] * 10) / 10, open };
    });
  }

  /** stack: does the slab of a level above hide (or veil) what is seen at a point of the box (CSS px) and stands
   *  at simulation height y? The view ray is followed up to the slabs of the levels above. */
  _under(sx, sy, y) {
    const g = this.gap, q = [0, 0];       // the stack's camera never glides: the live one is the resting one
    for (const j of FLOORS) {
      if (levelY(j) <= y + 0.01) continue;
      for (const dy of [0, -SLAB_T]) {
        this.cam.unproject(sx, sy, levelY(j) * (1 + g) + dy, q);
        for (const [x0, z0, x1, z1] of SLABS) if (q[0] > x0 && q[0] < x1 && q[1] > z0 && q[1] < z1) return true;
      }
    }
    return false;
  }

  /**
   * Fixed places for callouts, in CSS pixels from the top left corner of the element's box, for the view as it
   * rests (not mid-move): { lifts: [{ id, x, y, cabX, cabY, level, state }], doors: [{ id, floor, x, y, open }],
   * building: { x, y, w, h } }. A lift's x, y is its landing on the open floor (the top floor in the stack);
   * cabX, cabY follow the cab; level and state are the simulation's (idle, moving, opening, open, closing; level 0 =
   * basement, 4 = top level) — in the stack as shown there: a lift away on another level rests idle at the end of
   * its shaft. clear = not behind a level above (always true outside the stack); cabClear the same for the cab.
   * Doors: the main entrance when the ground level stands closed, then a few doors on
   * the main corridor of each open floor, the eastern one first. building = the box around the building's body.
   */
  anchors() {
    const out = { lifts: [], doors: [], building: null };
    if (!this.sim || !this.cssW || this._failed || (this.bare && !this.rigO && !this.rigS)) return out;
    const sim = this.sim, top = FLOORS[FLOORS.length - 1], p = [0, 0];
    let cam = this.cam, Y = (y) => y, floors = [], y0 = GROUND_Y, y1 = ROOF_Y + PARAPET_H, entrance = false;
    if (this.bare) {
      // the resting camera, not the one that may still be gliding
      const g = this._camGoal();
      cam = this._acam || (this._acam = new IsoCamera());
      cam.w = this.cssW; cam.h = this.cssH; cam.center = [this.cam.center[0], 0, this.cam.center[2]];
      cam.baseH = Math.exp(g.H); cam.ox = g.u; cam.oy = g.v;
      if (this.stack) { const gp = this.gap; Y = (y) => y * (1 + gp); floors = [...FLOORS].reverse(); y0 = -SLAB_T; y1 = Y(levelY(top)) + WALL_H; }
      else {
        const G = this._poseGoal(), k = G.open;
        Y = (y) => this._liftedY((l) => G.lift[l], y);
        if (k) { floors = [k]; y1 = levelY(k) + WALL_H; }
        entrance = k !== 1;
      }
    } else if (this.view === 'floor') { floors = [this.floor]; y0 = levelY(this.floor) - SLAB_T; y1 = levelY(this.floor) + WALL_H; }
    else if (this.view === 'building') entrance = true;
    else return out;                                    // the map has none of these
    const at = (x, y, z) => { cam.project(x, y, z, p); return [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]; };
    const now = this._shown(), f0 = floors[0] || 1;
    for (const l of sim.lifts) {
      const [x, y] = at(l.x, Y(levelY(f0)) + 1.1, l.doorZ + 0.1), L = now.lift ? now.lift(l) : l;
      this.cam.project(l.x, now.Y(L.y) + 1.1, l.z, p);
      out.lifts.push({ id: l.id, x, y, cabX: Math.round(p[0] * 10) / 10, cabY: Math.round(p[1] * 10) / 10, level: L.level, state: L.state, cabClear: !this.stack || !this._under(p[0], p[1], L.y) });
    }
    if (entrance) { const [x, y] = at(ENTRANCE[0], ENTRANCE[1], ENTRANCE[2]); out.doors.push({ id: 'entrance', floor: 1, x, y, open: 0, clear: true }); }
    for (const k of floors) for (const id of ANCHOR_DOORS[k] || []) {
      const d = sim.doors.find((q) => q.key === `${k}:${id}`);
      if (!d) continue;
      const [x, y] = at(d.x, Y(levelY(k)) + 1.0, d.z + d.side * (T_INT / 2 + 0.03));
      out.doors.push({ id: d.key, floor: k, x, y, open: Math.round(d.open * 100) / 100, clear: !this.stack || !this._under(x, y, levelY(k)) });
    }
    let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
    for (const [x, z] of OUTLINE) for (const y of [y0, y1]) { const [sx, sy] = at(x, y, z); bx0 = Math.min(bx0, sx); bx1 = Math.max(bx1, sx); by0 = Math.min(by0, sy); by1 = Math.max(by1, sy); }
    out.building = { x: bx0, y: by0, w: Math.round((bx1 - bx0) * 10) / 10, h: Math.round((by1 - by0) * 10) / 10 };
    return out;
  }

  /**
   * Numbers for a performance read-out (bare views): canvas size in device pixels, the render scale, frame
   * interval and script time per frame (ms, smoothed), draw calls and triangles of the last frame, and gpu — the
   * GPU time of the building's own drawing in ms where the browser offers timer queries, else null, and restarts —
   * how often the simulation began again (see BARE_SPAN). The first call switches the counters on.
   */
  stats() {
    const R = this.renderer;
    if (!R) return null;
    if (!this._probe && this.bare) this._probeOn();
    const P = this._probe || {}, r1 = (v) => (v == null ? null : Math.round(v * 100) / 100);
    return { width: R.w, height: R.h, scale: r1(this.dpr), frame: r1(this._fms), script: r1(this._cms), gpu: r1(P.gpu), calls: P.lastCalls ?? null, triangles: P.lastTris ?? null, playing: this.playing, restarts: this.restarts || 0 };
  }
  _probeOn() {
    const gl = this.renderer.gl, P = this._probe = { calls: 0, tris: 0, lastCalls: null, lastTris: null, gpu: null, q: null, open: false };
    const dA = gl.drawArrays.bind(gl), dI = gl.drawArraysInstanced.bind(gl);
    gl.drawArrays = (mode, first, n) => { P.calls++; P.tris += n / 3; dA(mode, first, n); };
    gl.drawArraysInstanced = (mode, first, n, inst) => { P.calls++; P.tris += (n / 3) * inst; dI(mode, first, n, inst); };
    P.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this._kick();
  }
  _probeBegin(P) {
    const gl = this.renderer.gl, X = P.ext;
    P.calls = 0; P.tris = 0;
    if (!X || this.renderer.lost) return;
    if (P.q && !P.open) {                         // the result of an earlier frame, once it is in
      if (gl.getQueryParameter(P.q, gl.QUERY_RESULT_AVAILABLE)) {
        const ms = gl.getQueryParameter(P.q, gl.QUERY_RESULT) / 1e6;
        if (!gl.getParameter(X.GPU_DISJOINT_EXT)) P.gpu = P.gpu == null ? ms : P.gpu + (ms - P.gpu) * 0.15;
        gl.deleteQuery(P.q); P.q = null;
      } else return;
    }
    if (!P.q) { P.q = gl.createQuery(); gl.beginQuery(X.TIME_ELAPSED_EXT, P.q); P.open = true; }
  }
  _probeEnd(P) {
    P.lastCalls = P.calls; P.lastTris = Math.round(P.tris);
    if (P.open) { this.renderer.gl.endQuery(P.ext.TIME_ELAPSED_EXT); P.open = false; }
  }
}

if (!customElements.get('olivaw-building')) customElements.define('olivaw-building', OlivawBuilding);

})();
