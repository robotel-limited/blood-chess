const canvas = document.getElementById('scene');
const loadingEl = document.getElementById('loading');
const fatalEl = document.getElementById('fatal');
const spinBtn = document.getElementById('spinBtn');
const themeButtons = Array.from(document.querySelectorAll('[data-theme]'));

const gl = canvas.getContext('webgl2', {
  antialias: true,
  alpha: false,
  depth: true,
  stencil: false,
  powerPreference: 'high-performance',
});

function fatal(message) {
  fatalEl.hidden = false;
  fatalEl.style.display = 'grid';
  fatalEl.textContent = message;
  loadingEl.classList.add('done');
  throw new Error(message);
}

if (!gl) fatal('Acest browser nu are WebGL2.\nÎncearcă Chrome, Firefox sau Safari recent.');

const TONEMAP = `
const float PI = 3.14159265359;

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

vec3 toSRGB(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

vec3 finish(vec3 c) {
  return toSRGB(aces(c));
}
`;

const SHADING = `
uniform sampler2D uShadowMap;
uniform mat4 uLightVP;

vec3 envColor(vec3 d, float rough) {
  vec3 low = vec3(0.010, 0.012, 0.020);
  vec3 high = vec3(0.055, 0.070, 0.108);
  vec3 col = mix(low, high, smoothstep(-0.25, 0.90, d.y));

  float key = pow(max(dot(d, normalize(vec3(0.82, 0.62, 0.22))), 0.0), mix(24.0, 3.0, rough));
  col += vec3(1.0, 0.80, 0.52) * key * mix(6.5, 0.50, rough);

  float fill = pow(max(dot(d, normalize(vec3(-0.75, 0.35, 0.30))), 0.0), mix(14.0, 2.0, rough));
  col += vec3(0.55, 0.66, 0.90) * fill * mix(1.5, 0.26, rough);

  float rim = pow(max(dot(d, normalize(vec3(-0.25, 0.45, -0.85))), 0.0), mix(18.0, 2.5, rough));
  col += vec3(0.72, 0.82, 1.0) * rim * mix(2.7, 0.28, rough);

  return col;
}

float distributionGGX(float NdotH, float rough) {
  float a = rough * rough;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / (PI * denom * denom + 1e-7);
}

float geomSchlick(float nd, float rough) {
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  return nd / (nd * (1.0 - k) + k + 1e-6);
}

vec3 fresnelSchlick(float cosT, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosT, 0.0, 1.0), 5.0);
}

vec3 evalLight(vec3 N, vec3 V, vec3 L, vec3 radiance, vec3 albedo, float rough, float metal, vec3 F0) {
  float NdotL = max(dot(N, L), 0.0);
  if (NdotL <= 0.0) return vec3(0.0);
  vec3 H = normalize(V + L);
  float NdotV = max(dot(N, V), 1e-4);
  float NdotH = max(dot(N, H), 0.0);
  float HdotV = max(dot(H, V), 0.0);
  float D = distributionGGX(NdotH, rough);
  float G = geomSchlick(NdotV, rough) * geomSchlick(NdotL, rough);
  vec3 F = fresnelSchlick(HdotV, F0);
  vec3 spec = D * G * F / (4.0 * NdotV * NdotL + 1e-4);
  vec3 kd = (vec3(1.0) - F) * (1.0 - metal);
  return (kd * albedo / PI + spec) * radiance * NdotL;
}

float shadowFactor(vec3 worldPos, vec3 N, vec3 L) {
  vec4 sc = uLightVP * vec4(worldPos + N * 0.012, 1.0);
  vec3 proj = sc.xyz / sc.w * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
  float bias = 0.0006 + 0.0009 * (1.0 - max(dot(N, L), 0.0));
  vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
  float sum = 0.0;
  for (int x = -2; x <= 2; x++) {
    for (int y = -2; y <= 2; y++) {
      float d = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texel * 1.35).r;
      sum += proj.z - bias <= d ? 1.0 : 0.0;
    }
  }
  return sum / 25.0;
}
`;

const BG_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 1.0, 1.0);
}`;

const BG_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uAspect;
out vec4 outColor;
${TONEMAP}
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec2 p = vUv - vec2(0.5, 0.55);
  p.x *= uAspect;
  float d = length(p);

  vec3 col = mix(vec3(0.0030, 0.0038, 0.0072), vec3(0.0070, 0.0095, 0.0170), smoothstep(0.0, 0.9, vUv.y));
  col += vec3(0.024, 0.036, 0.064) * exp(-d * d * 5.2);

  float beam = exp(-pow((vUv.x - 0.5) * uAspect * 2.3, 2.0)) * smoothstep(0.12, 0.95, vUv.y);
  col += vec3(0.008, 0.011, 0.019) * beam;

  col *= 1.0 - 0.32 * smoothstep(0.55, 1.25, d);
  col += (hash21(gl_FragCoord.xy) - 0.5) * 0.0016;
  outColor = vec4(finish(col), 1.0);
}`;

const OBJ_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aMatAo;
uniform mat4 uViewProj;
uniform mat4 uModel;
uniform mat3 uNormalMat;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vMatAo;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vWorld = world.xyz;
  vNormal = uNormalMat * aNormal;
  vMatAo = aMatAo;
  gl_Position = uViewProj * world;
}`;

const OBJ_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
in vec3 vNormal;
in vec2 vMatAo;
uniform vec3 uCamPos;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uFillDir;
uniform vec3 uFillColor;
uniform vec3 uRimDir;
uniform vec3 uRimColor;
uniform float uShadowOn;
uniform float uTheme;
uniform float uDim;
uniform float uHighlight;
out vec4 outColor;
${TONEMAP}
${SHADING}
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCamPos - vWorld);
  float ao = vMatAo.y;

  vec3 albedo;
  float rough;
  float metal;
  if (vMatAo.x < 0.5) {
    if (uTheme < 0.5) {
      albedo = vec3(0.80, 0.735, 0.615);
      rough = 0.32;
    } else {
      albedo = vec3(0.030, 0.028, 0.032);
      rough = 0.21;
    }
    metal = 0.0;
  } else if (vMatAo.x < 1.5) {
    albedo = vec3(1.0, 0.65, 0.18);
    rough = 0.22;
    metal = 0.8;
  } else if (vMatAo.x < 2.5) {
    albedo = vec3(0.62, 0.53, 0.39);
    rough = 0.46;
    metal = 0.0;
  } else if (vMatAo.x < 3.5) {
    albedo = vec3(0.050, 0.034, 0.026);
    rough = 0.30;
    metal = 0.0;
  } else {
    albedo = vec3(0.045, 0.031, 0.021);
    rough = 0.38;
    metal = 0.0;
  }

  albedo = mix(albedo, vec3(1.0, 0.79, 0.16), uHighlight * 0.92);
  metal *= 1.0 - uHighlight * 0.65;
  rough = mix(rough, 0.44, uHighlight * 0.85);

  vec3 F0 = mix(vec3(0.045), albedo, metal);
  vec3 diffuseColor = albedo * (1.0 - metal);

  float shadow = 1.0;
  if (uShadowOn > 0.5) shadow = shadowFactor(vWorld, N, uKeyDir);

  vec3 color = vec3(0.0);
  color += evalLight(N, V, uKeyDir, uKeyColor, albedo, rough, metal, F0) * shadow;
  color += evalLight(N, V, uFillDir, uFillColor, albedo, rough, metal, F0);
  color += evalLight(N, V, uRimDir, uRimColor, albedo, rough, metal, F0);

  vec3 R = reflect(-V, N);
  float NdotV = max(dot(N, V), 1e-4);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - NdotV, 5.0);

  vec4 c0 = vec4(-1.0, -0.0275, -0.572, 0.022);
  vec4 c1 = vec4(1.0, 0.0425, 1.04, -0.04);
  vec4 rr = rough * c0 + c1;
  float a004 = min(rr.x * rr.x, exp2(-9.28 * NdotV)) * rr.x + rr.y;
  vec2 AB = vec2(-1.04, 1.04) * a004 + rr.zw;

  vec3 envSpec = envColor(R, rough) * (F * AB.x + AB.y);
  vec3 kd = (1.0 - F) * (1.0 - metal);
  vec3 envDiff = envColor(N, 1.0);

  color += kd * diffuseColor * envDiff * ao * 0.9;
  color += envSpec * ao * mix(0.72, 1.0, shadow);
  color += vec3(1.0, 0.68, 0.12) * uHighlight * 0.34;

  color *= uDim;
  outColor = vec4(finish(color), 1.0);
}`;

const GROUND_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uViewProj;
out vec3 vWorld;
void main() {
  vWorld = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;

const GROUND_FS = `#version 300 es
precision highp float;
in vec3 vWorld;
uniform vec3 uCamPos;
uniform vec3 uKeyDir;
uniform vec4 uBases[6];
uniform float uBoardMode;
out vec4 outColor;
${TONEMAP}
${SHADING}
void main() {
  vec3 N = vec3(0.0, 1.0, 0.0);
  float r = length(vWorld.xz);

  vec3 col = vec3(0.0085, 0.0105, 0.016);
  float pool = exp(-r * r * 0.035);
  col += vec3(0.016, 0.021, 0.033) * pool;

  vec3 V = normalize(uCamPos - vWorld);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 5.0);
  vec3 R = reflect(-V, N);
  col += envColor(R, 0.22) * (0.020 + 0.16 * fres);

  float shadow = shadowFactor(vWorld, N, uKeyDir);
  col *= mix(0.42, 1.0, shadow);

  float contact = 1.0;
  for (int i = 0; i < 6; i++) {
    if (uBases[i].w > 0.5) {
      float d = length(vWorld.xz - uBases[i].xy) / uBases[i].z;
      contact *= mix(0.42, 1.0, smoothstep(0.72, 1.55, d));
    }
  }
  if (uBoardMode > 0.5) {
    float bd = max(abs(vWorld.x), abs(vWorld.z)) - 9.45;
    contact *= mix(0.30, 1.0, smoothstep(-0.05, 1.8, bd));
  }
  col *= contact;

  float alpha = 0.86 * (1.0 - smoothstep(11.0, 25.0, r));
  outColor = vec4(finish(col), alpha);
}`;

const DEPTH_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
uniform mat4 uLightVP;
uniform mat4 uModel;
void main() {
  gl_Position = uLightVP * uModel * vec4(aPos, 1.0);
}`;

const DEPTH_FS = `#version 300 es
precision highp float;
void main() {}`;

const HL_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform mat4 uViewProj;
uniform vec3 uCenter;
uniform float uSize;
out vec2 vUv;
void main() {
  vec3 world = uCenter + vec3(aPos.x * uSize, 0.0, aPos.y * uSize);
  vUv = aPos * 2.0;
  gl_Position = uViewProj * vec4(world, 1.0);
}`;

const HL_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec4 uColor;
uniform float uShape;
uniform float uTime;
out vec4 outColor;
void main() {
  vec2 p = vUv;
  float alpha = 0.0;
  if (uShape < 0.5) {
    float r = length(p);
    float core = 1.0 - smoothstep(0.22, 0.30, r);
    float glow = exp(-r * r * 4.5) * 0.34;
    alpha = max(core, glow);
  } else if (uShape < 1.5) {
    float r = length(p);
    float ring = smoothstep(0.44, 0.48, r) * (1.0 - smoothstep(0.50, 0.56, r));
    float d = (r - 0.50) * 5.0;
    float glow = exp(-d * d) * 0.28;
    alpha = max(ring, glow);
  } else {
    vec2 a = abs(p);
    float edge = max(a.x, a.y);
    float frame = smoothstep(0.84, 0.89, edge) * (1.0 - smoothstep(0.95, 1.0, edge));
    float g = (edge - 0.88) * 7.0;
    float glow = exp(-g * g) * 0.24;
    alpha = max(frame, glow);
  }
  float pulse = 0.88 + 0.12 * sin(uTime * 4.2);
  if (alpha <= 0.001) discard;
  outColor = vec4(uColor.rgb, uColor.a * alpha * pulse);
}`;

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'shader compile failed';
    gl.deleteShader(shader);
    throw new Error(log);
  }
  return shader;
}

function makeProgram(vsSource, fsSource) {
  const vs = compile(gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) || 'program link failed';
    gl.deleteProgram(program);
    throw new Error(log);
  }
  return program;
}

function uniforms(program, names) {
  const out = {};
  for (const name of names) out[name] = gl.getUniformLocation(program, name);
  return out;
}

let bgProgram;
let objProgram;
let groundProgram;
let depthProgram;
let hlProgram;
let bgU;
let objU;
let groundU;
let depthU;
let hlU;

try {
  bgProgram = makeProgram(BG_VS, BG_FS);
  objProgram = makeProgram(OBJ_VS, OBJ_FS);
  groundProgram = makeProgram(GROUND_VS, GROUND_FS);
  depthProgram = makeProgram(DEPTH_VS, DEPTH_FS);
  hlProgram = makeProgram(HL_VS, HL_FS);
  bgU = uniforms(bgProgram, ['uAspect']);
  objU = uniforms(objProgram, [
    'uViewProj', 'uModel', 'uNormalMat', 'uCamPos',
    'uKeyDir', 'uKeyColor', 'uFillDir', 'uFillColor', 'uRimDir', 'uRimColor',
    'uShadowOn', 'uTheme', 'uDim', 'uHighlight', 'uLightVP', 'uShadowMap',
  ]);
  groundU = uniforms(groundProgram, ['uViewProj', 'uCamPos', 'uKeyDir', 'uLightVP', 'uShadowMap', 'uBases', 'uBoardMode']);
  depthU = uniforms(depthProgram, ['uLightVP', 'uModel']);
  hlU = uniforms(hlProgram, ['uViewProj', 'uCenter', 'uSize', 'uColor', 'uShape', 'uTime']);
} catch (err) {
  console.error(err);
  fatal('Eroare la compilarea shader-elor:\n' + (err && err.message ? err.message : err));
}

function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function ortho(left, right, bottom, top, near, far) {
  const lr = 1 / (left - right);
  const bt = 1 / (bottom - top);
  const nf = 1 / (near - far);
  return new Float32Array([
    -2 * lr, 0, 0, 0,
    0, -2 * bt, 0, 0,
    0, 0, -2 * nf, 0,
    (left + right) * lr, (top + bottom) * bt, (far + near) * nf, 1,
  ]);
}

function lookAt(eye, center, up) {
  let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
  let zl = Math.hypot(zx, zy, zz) || 1;
  zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1;
  xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1,
  ]);
}

function multiply(a, b) {
  const o = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      o[col * 4 + row] =
        a[row] * b[col * 4] +
        a[4 + row] * b[col * 4 + 1] +
        a[8 + row] * b[col * 4 + 2] +
        a[12 + row] * b[col * 4 + 3];
    }
  }
  return o;
}

function rotationY(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return new Float32Array([
    c, 0, -s, 0,
    0, 1, 0, 0,
    s, 0, c, 0,
    0, 0, 0, 1,
  ]);
}

function mirrorY() {
  return new Float32Array([
    1, 0, 0, 0,
    0, -1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
}

function normalMat3(m) {
  return new Float32Array([
    m[0], m[1], m[2],
    m[4], m[5], m[6],
    m[8], m[9], m[10],
  ]);
}

function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function clamp(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x));
}

const KEY_DIR = norm3([0.82, 0.62, 0.22]);
const FILL_DIR = norm3([-0.75, 0.35, 0.30]);
const RIM_DIR = norm3([-0.25, 0.45, -0.85]);
const LIGHT_CENTER = [0, 2.1, 0];
const SHADOW_SIZE = 2048;

let groundVao = null;
let highlightVao = null;
let skyVao = null;
let shadowTex = null;
let shadowFbo = null;
let pieceMeshes = [];
let piecePick = [];
let boardMesh = null;
let boardTop = 0.32;
let boardSquare = 2.15;

let wasm = null;
let gameStatePtr = 0;
let boardBufPtr = 0;
let movesBufPtr = 0;
const cells = new Uint8Array(64);
let selectedSq = -1;
let targetSquares = [];
let gameSide = 0;
let gameStatus = 0;
let inCheck = false;

const CELL_EMPTY = 255;
let humanSide = 0;
let aiSide = 1;
let aiLevel = 2;
let aiTimer = null;
let aiThinking = false;

const MOVE_TINT_MS = 220;
const MOVE_SLIDE_MS = 480;
const MOVE_FADE_MS = 260;
const MOVE_TOTAL_MS = MOVE_TINT_MS + MOVE_SLIDE_MS + MOVE_FADE_MS;
const MOVE_LIFT = 0.55;
const MAX_UNDO = 256;
let moveAnim = null;
const undoStack = [];

const PIECES = [
  { kind: 0, name: 'Regele', baseR: 1.00, height: 4.20 },
  { kind: 1, name: 'Dama', baseR: 0.98, height: 3.83 },
  { kind: 2, name: 'Nebunul', baseR: 0.89, height: 3.75 },
  { kind: 3, name: 'Calul', baseR: 0.95, height: 3.44 },
  { kind: 4, name: 'Turnul', baseR: 0.93, height: 3.20 },
  { kind: 5, name: 'Pionul', baseR: 0.81, height: 2.25 },
];
const LINEUP_ORDER = [5, 4, 3, 2, 1, 0];
const BACK_RANK = [4, 3, 2, 1, 0, 2, 3, 4];
const BOARD_PIECE_SCALE = 0.78;

const titleEl = document.getElementById('pieceTitle');
const ledeEl = document.getElementById('pieceLede');
const themeGroup = document.getElementById('themeGroup');
const sideGroup = document.getElementById('sideGroup');
const sideButtons = Array.from(sideGroup.querySelectorAll('[data-side]'));
const levelWrap = document.getElementById('levelWrap');
const levelSelect = document.getElementById('levelSelect');
const undoBtn = document.getElementById('undoBtn');
const resetBtn = document.getElementById('resetBtn');
const statusEl = document.getElementById('status');
const pieceButtons = Array.from(document.querySelectorAll('.pieces [data-kind]'));
const IDENTITY4 = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);

function createShadowMap() {
  shadowTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.texImage2D(
    gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24,
    SHADOW_SIZE, SHADOW_SIZE, 0,
    gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null,
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  shadowFbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('Framebuffer-ul pentru umbre nu este complet (0x' + status.toString(16) + ').');
  }
}

function createGround() {
  const e = 34;
  const data = new Float32Array([
    -e, 0, -e, e, 0, -e, e, 0, e,
    -e, 0, -e, e, 0, e, -e, 0, e,
  ]);
  groundVao = gl.createVertexArray();
  gl.bindVertexArray(groundVao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
  gl.bindVertexArray(null);
}

function createHighlight() {
  const data = new Float32Array([
    -0.5, -0.5, 0.5, -0.5, 0.5, 0.5,
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5,
  ]);
  highlightVao = gl.createVertexArray();
  gl.bindVertexArray(highlightVao);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
  gl.bindVertexArray(null);
}

function createPieceGeometry(vertices, indices) {
  const strideFloats = 8;
  const strideBytes = strideFloats * 4;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, strideBytes, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, strideBytes, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 2, gl.FLOAT, false, strideBytes, 24);
  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, indexCount: indices.length };
}

function translation(x, y, z) {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ]);
}

function scaling(s) {
  return new Float32Array([
    s, 0, 0, 0,
    0, s, 0, 0,
    0, 0, s, 0,
    0, 0, 0, 1,
  ]);
}

function isPortrait() {
  return canvas.clientWidth / Math.max(1, canvas.clientHeight) < 0.85;
}

const view = {
  mode: 'board',
  kind: 0,
  azimuth: 0,
  azimuthTarget: 0,
  elevation: 0.785398,
  elevationTarget: 0.785398,
  distance: 31.2,
  distanceTarget: 31.2,
  targetX: -0.55,
  targetXTarget: -0.55,
  targetY: 0.9,
  targetYTarget: 0.9,
  targetZ: 0.9,
  targetZTarget: 0.9,
  autoSpin: false,
  theme: 0,
  dragging: false,
  pointerId: null,
  pointerType: 'mouse',
  downX: 0,
  downY: 0,
  lastX: 0,
  lastY: 0,
  lastInteract: -1e9,
  spinWeight: 1,
};

let lastPortrait = false;

function cameraForMode(snap) {
  let cfg;
  if (view.mode === 'board') {
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const fit = 10.6 / (Math.tan((32 * Math.PI) / 360) * Math.max(aspect, 0.30));
    const flip = humanSide === 1 ? -1 : 1;
    cfg = {
      x: -0.55 * flip,
      y: 0.9,
      z: 0.9 * flip,
      dist: Math.max(31.2, fit),
      elev: 0.785398,
      az: humanSide === 1 ? Math.PI : 0.0,
    };
  } else if (view.mode === 'single') {
    const p = PIECES[view.kind];
    cfg = {
      x: 0,
      y: p.height * 0.49,
      z: 0,
      dist: Math.max(5.9, p.height * 2.35),
      elev: 0.19,
      az: 0.62,
    };
  } else if (isPortrait()) {
    cfg = { x: 0, y: 1.55, z: 0.2, dist: 30.0, elev: 0.44, az: 0.0 };
  } else {
    cfg = { x: -0.9, y: 1.95, z: -0.35, dist: 17.2, elev: 0.17, az: 0.0 };
  }
  view.targetXTarget = cfg.x;
  view.targetYTarget = cfg.y;
  view.targetZTarget = cfg.z;
  view.distanceTarget = cfg.dist;
  view.elevationTarget = cfg.elev;
  view.azimuthTarget = cfg.az;
  if (snap) {
    view.targetX = cfg.x;
    view.targetY = cfg.y;
    view.targetZ = cfg.z;
    view.distance = cfg.dist;
    view.elevation = cfg.elev;
    view.azimuth = cfg.az;
  }
}

function selectPiece(mode, kind) {
  view.mode = mode;
  if (mode === 'single') view.kind = kind;
  if (mode !== 'board' && moveAnim) finishMoveAnim();
  clearSelection();
  const activeKind = mode === 'all' ? 'all' : mode === 'board' ? 'board' : String(kind);
  for (const button of pieceButtons) {
    button.classList.toggle('active', button.dataset.kind === activeKind);
  }
  themeGroup.hidden = mode === 'board';
  sideGroup.hidden = mode !== 'board';
  levelWrap.hidden = mode !== 'board';
  undoBtn.hidden = mode !== 'board';
  resetBtn.hidden = mode !== 'board';
  updateUndoButton();
  if (mode !== 'board') cancelAi();
  if (mode === 'board') {
    titleEl.textContent = 'Tabla de șah';
    updateBoardLede();
  } else if (mode === 'all') {
    titleEl.textContent = 'Piesele';
    ledeEl.textContent = 'Setul complet: șase piese de șah generate procedural în Blood, randate în timp real cu WebGL2.';
  } else {
    titleEl.textContent = PIECES[kind].name;
    ledeEl.textContent = 'Piesă generată procedural în Blood, randată în timp real cu WebGL2.';
  }
  cameraForMode(false);
  view.lastInteract = performance.now();
}

function boardPieceYaw(color, kind) {
  const base = color === 0 ? Math.PI / 2 : -Math.PI / 2;
  return kind === 0 ? base + Math.PI / 2 : base;
}

function boardItems(now) {
  const items = [];
  const sq = boardSquare;
  const anim = animState(now);
  for (let s = 0; s < 64; s++) {
    const code = cells[s];
    if (code === CELL_EMPTY) continue;
    if (anim && moveAnim.fromSet.has(s)) continue;
    const kind = code & 7;
    const color = (code & 8) !== 0 ? 1 : 0;
    const file = s % 8;
    const rank = (s - file) / 8;
    items.push({
      kind, sq: s,
      x: (file - 3.5) * sq,
      y: boardTop,
      z: (rank - 3.5) * sq,
      yaw: boardPieceYaw(color, kind),
      theme: color,
      scale: BOARD_PIECE_SCALE,
      baseR: PIECES[kind].baseR * BOARD_PIECE_SCALE,
    });
  }
  if (anim) {
    for (const m of moveAnim.moves) {
      const ff = m.from % 8;
      const fr = (m.from - ff) / 8;
      const tf = m.to % 8;
      const tr = (m.to - tf) / 8;
      const x0 = (ff - 3.5) * sq;
      const z0 = (fr - 3.5) * sq;
      const x1 = (tf - 3.5) * sq;
      const z1 = (tr - 3.5) * sq;
      items.push({
        kind: m.kind,
        sq: m.to,
        x: x0 + (x1 - x0) * anim.t,
        y: boardTop + anim.lift,
        z: z0 + (z1 - z0) * anim.t,
        yaw: boardPieceYaw(m.color, m.kind),
        theme: m.color,
        scale: BOARD_PIECE_SCALE,
        baseR: PIECES[m.kind].baseR * BOARD_PIECE_SCALE,
        highlight: anim.highlight,
      });
    }
  }
  return items;
}

function currentItems(aspect, now) {
  if (view.mode === 'board') return boardItems(now);
  if (view.mode === 'single') {
    const p = PIECES[view.kind];
    return [{
      kind: view.kind, x: 0, y: 0, z: 0, yaw: 0,
      theme: view.theme, scale: 1, baseR: p.baseR,
    }];
  }
  if (aspect < 0.85) {
    const grid = [
      { kind: 1, x: -1.45, z: -4.2 },
      { kind: 0, x: 1.75, z: -4.2 },
      { kind: 3, x: -1.75, z: 0.0 },
      { kind: 2, x: 1.45, z: 0.0 },
      { kind: 5, x: -1.45, z: 4.2 },
      { kind: 4, x: 1.75, z: 4.2 },
    ];
    return grid.map((o) => ({
      ...o, y: 0, yaw: 0, theme: view.theme, scale: 1, baseR: PIECES[o.kind].baseR,
    }));
  }
  const spacing = 2.08;
  return LINEUP_ORDER.map((kind, i) => {
    const x = (i - 2.5) * spacing;
    return {
      kind, x, y: 0, z: -0.028 * x * x, yaw: 0,
      theme: view.theme, scale: 1, baseR: PIECES[kind].baseR,
    };
  });
}

function readBoard() {
  const out = new Uint8Array(64);
  wasm.game_board(gameStatePtr, 1, boardBufPtr, 64);
  out.set(new Uint8Array(wasm.memory.buffer, boardBufPtr, 64));
  return out;
}

function syncBoard() {
  if (!wasm) return;
  cells.set(readBoard());
}

function snapshotState() {
  if (!wasm) return null;
  const size = wasm.game_size() >>> 0;
  return new Uint8Array(wasm.memory.buffer, gameStatePtr, size).slice();
}

function updateUndoButton() {
  undoBtn.disabled = undoStack.length === 0;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function animState(now) {
  if (!moveAnim) return null;
  const elapsed = Math.max(0, now - moveAnim.start);
  if (elapsed < MOVE_TINT_MS) {
    return { t: 0, highlight: easeOutCubic(elapsed / MOVE_TINT_MS), lift: 0 };
  }
  const slideEnd = MOVE_TINT_MS + MOVE_SLIDE_MS;
  if (elapsed < slideEnd) {
    const u = (elapsed - MOVE_TINT_MS) / MOVE_SLIDE_MS;
    return {
      t: easeInOutCubic(u),
      highlight: 1,
      lift: Math.sin(Math.PI * u) * MOVE_LIFT,
    };
  }
  const u = Math.min(1, (elapsed - slideEnd) / MOVE_FADE_MS);
  return { t: 1, highlight: 1 - easeOutCubic(u), lift: 0 };
}

function startMoveAnim(moves, after, ai, onDone) {
  moveAnim = {
    moves,
    fromSet: new Set(moves.map((m) => m.from)),
    newCells: after,
    start: performance.now(),
    ai,
    onDone,
  };
}

function finishMoveAnim() {
  if (!moveAnim) return;
  const anim = moveAnim;
  moveAnim = null;
  cells.set(anim.newCells);
  if (anim.onDone) anim.onDone();
}

function updateMoveAnim(now) {
  if (moveAnim && now - moveAnim.start >= MOVE_TOTAL_MS) finishMoveAnim();
}

function findPromotionFrom(before, after, to, usedFrom) {
  const ncode = after[to];
  const color = (ncode & 8) !== 0 ? 1 : 0;
  const tf = to % 8;
  const tr = (to - tf) / 8;
  const promoRank = color === 0 ? 0 : 7;
  if (tr !== promoRank) return -1;
  const fromRank = color === 0 ? 1 : 6;
  for (let df = -1; df <= 1; df++) {
    const ff = tf + df;
    if (ff < 0 || ff > 7) continue;
    const from = fromRank * 8 + ff;
    if (usedFrom.has(from)) continue;
    const o = before[from];
    if (o === CELL_EMPTY) continue;
    if ((o & 7) !== 5) continue;
    if (((o & 8) !== 0 ? 1 : 0) !== color) continue;
    if (after[from] === o) continue;
    return from;
  }
  return -1;
}

function diffMoves(before, after) {
  const moves = [];
  const usedFrom = new Set();
  const unmatchedTo = [];
  for (let to = 0; to < 64; to++) {
    if (before[to] === after[to]) continue;
    const ncode = after[to];
    if (ncode === CELL_EMPTY) continue;
    let from = -1;
    for (let f = 0; f < 64; f++) {
      if (f === to || usedFrom.has(f)) continue;
      if (before[f] !== ncode) continue;
      if (after[f] === before[f]) continue;
      from = f;
      break;
    }
    if (from >= 0) {
      usedFrom.add(from);
      moves.push({ from, to, kind: ncode & 7, color: (ncode & 8) !== 0 ? 1 : 0 });
    } else {
      unmatchedTo.push(to);
    }
  }
  for (const to of unmatchedTo) {
    const from = findPromotionFrom(before, after, to, usedFrom);
    if (from < 0) continue;
    usedFrom.add(from);
    const o = before[from];
    moves.push({ from, to, kind: o & 7, color: (o & 8) !== 0 ? 1 : 0 });
  }
  return moves;
}

function refreshGameInfo() {
  gameSide = wasm.game_side(gameStatePtr, 1) >>> 0;
  gameStatus = wasm.game_status(gameStatePtr, 1) >>> 0;
  inCheck = (wasm.game_check(gameStatePtr, 1) >>> 0) !== 0;
}

function updateBoardLede() {
  if (view.mode !== 'board') return;
  const humanName = humanSide === 0 ? 'albul' : 'negrul';
  const aiName = humanSide === 0 ? 'negrul' : 'albul';
  ledeEl.textContent = aiLevel > 0
    ? `Joci cu ${humanName}; calculatorul mută ${aiName}. Click pe o piesă pentru mutările legale, apoi pe o casetă luminată.`
    : `Joci cu ${humanName}. Click pe o piesă pentru a-i vedea mutările legale, apoi click pe o casetă luminată pentru a muta.`;
}

function updateStatus() {
  refreshGameInfo();
  let text = gameSide === 0 ? 'Alb la mutare' : 'Negru la mutare';
  let state = '';
  if (moveAnim && moveAnim.ai) {
    text = 'Calculatorul mută…';
    state = 'thinking';
  } else if (gameStatus === 1) {
    text = 'Mat — câștigă albul';
    state = 'over';
  } else if (gameStatus === 2) {
    text = 'Mat — câștigă negrul';
    state = 'over';
  } else if (gameStatus === 3) {
    text = 'Remiză — rege blocat';
    state = 'over';
  } else if (gameStatus === 4) {
    text = 'Remiză — repetiție de 3 ori';
    state = 'over';
  } else if (gameStatus === 5) {
    text = 'Remiză — 50 de mutări';
    state = 'over';
  } else if (gameStatus === 6) {
    text = 'Remiză — material insuficient';
    state = 'over';
  } else if (aiThinking && gameSide === aiSide) {
    text = 'Calculatorul gândește…';
    state = 'thinking';
  } else if (inCheck) {
    text = gameSide === 0 ? 'Albul este în șah' : 'Negrul este în șah';
    state = 'check';
  }
  statusEl.textContent = text;
  statusEl.classList.toggle('check', state === 'check');
  statusEl.classList.toggle('over', state === 'over');
  statusEl.classList.toggle('thinking', state === 'thinking');
}

function cancelAi() {
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
  aiThinking = false;
}

function maybeScheduleAi() {
  if (aiTimer !== null) {
    clearTimeout(aiTimer);
    aiTimer = null;
  }
  if (moveAnim) return;
  const active = view.mode === 'board' && aiLevel > 0 && gameStatus === 0 && gameSide === aiSide;
  if (!active) {
    if (aiThinking) {
      aiThinking = false;
      updateStatus();
    }
    return;
  }
  aiThinking = true;
  updateStatus();
  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (!wasm || moveAnim || view.mode !== 'board' || aiLevel <= 0 || gameStatus !== 0 || gameSide !== aiSide) {
      aiThinking = false;
      if (wasm) updateStatus();
      return;
    }
    const before = cells.slice();
    wasm.game_ai(gameStatePtr, 1, aiLevel);
    aiThinking = false;
    clearSelection();
    const after = readBoard();
    const moves = diffMoves(before, after);
    if (moves.length === 0) {
      syncBoard();
      updateStatus();
      view.lastInteract = performance.now();
      return;
    }
    startMoveAnim(moves, after, true, () => {
      updateStatus();
      view.lastInteract = performance.now();
    });
    updateStatus();
  }, 240);
}

function clearSelection() {
  selectedSq = -1;
  targetSquares = [];
}

function selectSquare(s) {
  selectedSq = s;
  targetSquares = [];
  const n = wasm.game_moves(gameStatePtr, 1, s, movesBufPtr, 64) >>> 0;
  const mv = new Uint8Array(wasm.memory.buffer, movesBufPtr, n);
  const fromCode = cells[s];
  const fromKind = fromCode & 7;
  const fromFile = s % 8;
  for (let i = 0; i < n; i++) {
    const to = mv[i];
    const toCode = cells[to];
    let capture = toCode !== CELL_EMPTY && (toCode & 8) !== (fromCode & 8);
    if (!capture && fromKind === 5 && to % 8 !== fromFile && toCode === CELL_EMPTY) capture = true;
    targetSquares.push({ sq: to, capture });
  }
  view.lastInteract = performance.now();
}

function resetGame() {
  if (!wasm) return;
  cancelAi();
  moveAnim = null;
  undoStack.length = 0;
  wasm.game_reset(gameStatePtr, 1);
  clearSelection();
  syncBoard();
  updateUndoButton();
  updateStatus();
  maybeScheduleAi();
  view.lastInteract = performance.now();
}

function undoLastMove() {
  if (!wasm || view.mode !== 'board' || undoStack.length === 0) return;
  cancelAi();
  moveAnim = null;
  const snap = undoStack.pop();
  new Uint8Array(wasm.memory.buffer, gameStatePtr, snap.length).set(snap);
  clearSelection();
  syncBoard();
  updateUndoButton();
  updateStatus();
  maybeScheduleAi();
  view.lastInteract = performance.now();
}

function screenRay(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
  const ndcY = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
  const aspect = rect.width / Math.max(1, rect.height);
  const target = [view.targetX, view.targetY, view.targetZ];
  const cosE = Math.cos(view.elevation);
  const eye = [
    target[0] + Math.sin(view.azimuth) * cosE * view.distance,
    target[1] + Math.sin(view.elevation) * view.distance,
    target[2] + Math.cos(view.azimuth) * cosE * view.distance,
  ];
  const forward = norm3([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
  const right = norm3([-forward[2], 0, forward[0]]);
  const up = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const tanHalf = Math.tan((32 * Math.PI) / 360);
  const sx = ndcX * aspect * tanHalf;
  const sy = ndcY * tanHalf;
  const dir = norm3([
    forward[0] + right[0] * sx + up[0] * sy,
    forward[1] + right[1] * sx + up[1] * sy,
    forward[2] + right[2] * sx + up[2] * sy,
  ]);
  return { ox: eye[0], oy: eye[1], oz: eye[2], dx: dir[0], dy: dir[1], dz: dir[2] };
}

function rayCylinder(ray, cx, cz, radius, y0, y1) {
  const ox = ray.ox - cx;
  const oz = ray.oz - cz;
  const a = ray.dx * ray.dx + ray.dz * ray.dz;
  const b = 2 * (ox * ray.dx + oz * ray.dz);
  const c = ox * ox + oz * oz - radius * radius;
  let tSideMin = -Infinity;
  let tSideMax = Infinity;
  if (a > 1e-9) {
    const disc = b * b - 4 * a * c;
    if (disc < 0) return -1;
    const root = Math.sqrt(disc);
    tSideMin = (-b - root) / (2 * a);
    tSideMax = (-b + root) / (2 * a);
  } else if (c > 0) {
    return -1;
  }
  let tYMin = -Infinity;
  let tYMax = Infinity;
  if (Math.abs(ray.dy) > 1e-9) {
    const t1 = (y0 - ray.oy) / ray.dy;
    const t2 = (y1 - ray.oy) / ray.dy;
    tYMin = Math.min(t1, t2);
    tYMax = Math.max(t1, t2);
  } else if (ray.oy < y0 || ray.oy > y1) {
    return -1;
  }
  const lo = Math.max(tSideMin, tYMin);
  const hi = Math.min(tSideMax, tYMax);
  if (lo > hi || hi < 0) return -1;
  return Math.max(lo, 0);
}

function rayMeshT(ox, oy, oz, dx, dy, dz, vertices, indices) {
  let best = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 8;
    const ib = indices[i + 1] * 8;
    const ic = indices[i + 2] * 8;
    const ax = vertices[ia], ay = vertices[ia + 1], az = vertices[ia + 2];
    const e1x = vertices[ib] - ax;
    const e1y = vertices[ib + 1] - ay;
    const e1z = vertices[ib + 2] - az;
    const e2x = vertices[ic] - ax;
    const e2y = vertices[ic + 1] - ay;
    const e2z = vertices[ic + 2] - az;
    const px = dy * e2z - dz * e2y;
    const py = dz * e2x - dx * e2z;
    const pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-9 && det < 1e-9) continue;
    const inv = 1 / det;
    const tx = ox - ax, ty = oy - ay, tz = oz - az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y;
    const qy = tz * e1x - tx * e1z;
    const qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 1e-4 && t < best) best = t;
  }
  return best;
}

function pickSquare(clientX, clientY) {
  const ray = screenRay(clientX, clientY);
  let bestT = Infinity;
  let bestSq = -1;
  for (let s = 0; s < 64; s++) {
    const code = cells[s];
    if (code === CELL_EMPTY) continue;
    const kind = code & 7;
    const color = (code & 8) !== 0 ? 1 : 0;
    const file = s % 8;
    const rank = (s - file) / 8;
    const cx = (file - 3.5) * boardSquare;
    const cz = (rank - 3.5) * boardSquare;
    const radius = PIECES[kind].baseR * BOARD_PIECE_SCALE * 1.08;
    const top = boardTop + PIECES[kind].height * BOARD_PIECE_SCALE;
    if (rayCylinder(ray, cx, cz, radius, boardTop, top) < 0) continue;
    const geom = piecePick[kind];
    if (!geom) continue;
    const yaw = boardPieceYaw(color, kind);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const wx = ray.ox - cx;
    const wy = ray.oy - boardTop;
    const wz = ray.oz - cz;
    const lox = (c * wx - sn * wz) / BOARD_PIECE_SCALE;
    const loy = wy / BOARD_PIECE_SCALE;
    const loz = (sn * wx + c * wz) / BOARD_PIECE_SCALE;
    const ldx = (c * ray.dx - sn * ray.dz) / BOARD_PIECE_SCALE;
    const ldy = ray.dy / BOARD_PIECE_SCALE;
    const ldz = (sn * ray.dx + c * ray.dz) / BOARD_PIECE_SCALE;
    const t = rayMeshT(lox, loy, loz, ldx, ldy, ldz, geom.vertices, geom.indices);
    if (t < bestT) {
      bestT = t;
      bestSq = s;
    }
  }
  if (bestSq >= 0) return bestSq;
  if (Math.abs(ray.dy) < 1e-6) return -1;
  const t = (boardTop - ray.oy) / ray.dy;
  if (t <= 0) return -1;
  const hx = ray.ox + ray.dx * t;
  const hz = ray.oz + ray.dz * t;
  const half = boardSquare * 4;
  const file = Math.floor((hx + half) / boardSquare);
  const rank = Math.floor((hz + half) / boardSquare);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return -1;
  return rank * 8 + file;
}

function onBoardClick(clientX, clientY) {
  if (view.mode !== 'board' || !wasm || moveAnim) return;
  if (aiLevel > 0 && gameSide === aiSide) return;
  const s = pickSquare(clientX, clientY);
  view.lastInteract = performance.now();
  if (s < 0) {
    clearSelection();
    return;
  }
  if (selectedSq >= 0) {
    if (s === selectedSq) {
      clearSelection();
      return;
    }
    for (const target of targetSquares) {
      if (target.sq === s) {
        const before = cells.slice();
        const snapshot = snapshotState();
        const moved = wasm.game_move(gameStatePtr, 1, selectedSq, s) >>> 0;
        clearSelection();
        if (moved) {
          if (snapshot) {
            undoStack.push(snapshot);
            if (undoStack.length > MAX_UNDO) undoStack.shift();
            updateUndoButton();
          }
          const after = readBoard();
          const moves = diffMoves(before, after);
          if (moves.length > 0) {
            startMoveAnim(moves, after, false, () => {
              updateStatus();
              maybeScheduleAi();
              view.lastInteract = performance.now();
            });
            updateStatus();
          } else {
            syncBoard();
            updateStatus();
            maybeScheduleAi();
          }
        }
        return;
      }
    }
  }
  if (gameStatus !== 0) {
    clearSelection();
    return;
  }
  const code = cells[s];
  if (code !== CELL_EMPTY && ((code & 8) !== 0 ? 1 : 0) === gameSide) {
    selectSquare(s);
  } else {
    clearSelection();
  }
}

for (const button of pieceButtons) {
  button.addEventListener('click', () => {
    const raw = button.dataset.kind;
    if (raw === 'board') selectPiece('board', view.kind);
    else if (raw === 'all') selectPiece('all', view.kind);
    else selectPiece('single', Number(raw) || 0);
    if (wasm) {
      updateStatus();
      if (raw === 'board') maybeScheduleAi();
    }
  });
}

levelSelect.addEventListener('change', () => {
  aiLevel = Number(levelSelect.value) || 0;
  cancelAi();
  updateBoardLede();
  updateStatus();
  maybeScheduleAi();
  view.lastInteract = performance.now();
});

for (const button of sideButtons) {
  button.addEventListener('click', () => {
    const side = button.dataset.side === '1' ? 1 : 0;
    if (side === humanSide) return;
    humanSide = side;
    aiSide = side === 0 ? 1 : 0;
    for (const other of sideButtons) other.classList.toggle('active', other === button);
    cameraForMode(true);
    resetGame();
    updateBoardLede();
    view.lastInteract = performance.now();
  });
}

undoBtn.addEventListener('click', undoLastMove);

resetBtn.addEventListener('click', resetGame);

canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  view.dragging = false;
  view.pointerId = e.pointerId;
  view.pointerType = e.pointerType;
  view.downX = e.clientX;
  view.downY = e.clientY;
  view.lastX = e.clientX;
  view.lastY = e.clientY;
  view.lastInteract = performance.now();
  try { canvas.setPointerCapture(e.pointerId); } catch {}
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== view.pointerId) return;
  if (!view.dragging) {
    const dx = e.clientX - view.downX;
    const dy = e.clientY - view.downY;
    const limit = view.pointerType === 'touch' ? 10 : 5;
    if (dx * dx + dy * dy <= limit * limit) return;
    view.dragging = true;
    canvas.classList.add('dragging');
  }
  const dx = e.clientX - view.lastX;
  const dy = e.clientY - view.lastY;
  view.lastX = e.clientX;
  view.lastY = e.clientY;
  view.azimuth -= dx * 0.0085;
  view.azimuthTarget = view.azimuth;
  const minElev = view.mode === 'board' ? 0.09 : -0.04;
  const maxElev = view.mode === 'board' ? 1.36 : 0.72;
  view.elevationTarget = clamp(view.elevationTarget + dy * 0.0045, minElev, maxElev);
  view.elevation = view.elevationTarget;
  view.lastInteract = performance.now();
});

function endDrag(e) {
  if (e.pointerId !== view.pointerId) return;
  const wasDragging = view.dragging;
  view.dragging = false;
  view.pointerId = null;
  canvas.classList.remove('dragging');
  view.lastInteract = performance.now();
  if (!wasDragging && e.type === 'pointerup') {
    onBoardClick(e.clientX, e.clientY);
  }
}

canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('lostpointercapture', (e) => {
  if (e.pointerId === view.pointerId) {
    view.dragging = false;
    view.pointerId = null;
    canvas.classList.remove('dragging');
  }
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const lo = view.mode === 'board' ? 12 : 5;
  const hi = view.mode === 'board' ? 95 : 26;
  view.distanceTarget = clamp(view.distanceTarget * Math.exp(e.deltaY * 0.0011), lo, hi);
  view.lastInteract = performance.now();
}, { passive: false });

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

for (const button of themeButtons) {
  button.addEventListener('click', () => {
    const theme = button.dataset.theme === 'ebony' ? 1 : 0;
    view.theme = theme;
    for (const other of themeButtons) other.classList.toggle('active', other === button);
    view.lastInteract = performance.now();
  });
}

spinBtn.addEventListener('click', () => {
  view.autoSpin = !view.autoSpin;
  spinBtn.classList.toggle('active', view.autoSpin);
  spinBtn.setAttribute('aria-pressed', String(view.autoSpin));
  view.lastInteract = performance.now();
});

function resizeCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { w, h };
}

function setObjShared(eye, viewProj, lightVP, shadowOn) {
  gl.useProgram(objProgram);
  gl.uniformMatrix4fv(objU.uViewProj, false, viewProj);
  gl.uniform3f(objU.uCamPos, eye[0], eye[1], eye[2]);
  gl.uniform3f(objU.uKeyDir, KEY_DIR[0], KEY_DIR[1], KEY_DIR[2]);
  gl.uniform3f(objU.uKeyColor, 2.9, 2.46, 1.84);
  gl.uniform3f(objU.uFillDir, FILL_DIR[0], FILL_DIR[1], FILL_DIR[2]);
  gl.uniform3f(objU.uFillColor, 0.34, 0.41, 0.58);
  gl.uniform3f(objU.uRimDir, RIM_DIR[0], RIM_DIR[1], RIM_DIR[2]);
  gl.uniform3f(objU.uRimColor, 0.90, 1.06, 1.52);
  gl.uniform1f(objU.uShadowOn, shadowOn);
  gl.uniform1f(objU.uDim, 1.0);
  gl.uniformMatrix4fv(objU.uLightVP, false, lightVP);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.uniform1i(objU.uShadowMap, 0);
}

function drawObjMesh(mesh, model, theme, highlight = 0) {
  gl.uniformMatrix4fv(objU.uModel, false, model);
  gl.uniformMatrix3fv(objU.uNormalMat, false, normalMat3(model));
  gl.uniform1f(objU.uTheme, theme);
  gl.uniform1f(objU.uHighlight, highlight);
  gl.bindVertexArray(mesh.vao);
  gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0);
}

function drawHighlights(viewProj, now) {
  if (view.mode !== 'board' || (selectedSq < 0 && targetSquares.length === 0)) return;
  const y = boardTop + 0.022;
  gl.useProgram(hlProgram);
  gl.uniformMatrix4fv(hlU.uViewProj, false, viewProj);
  gl.uniform1f(hlU.uTime, now * 0.001);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(false);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.CULL_FACE);
  gl.bindVertexArray(highlightVao);
  const drawAt = (s, shape, color, size) => {
    const file = s % 8;
    const rank = (s - file) / 8;
    gl.uniform3f(hlU.uCenter, (file - 3.5) * boardSquare, y, (rank - 3.5) * boardSquare);
    gl.uniform1f(hlU.uSize, size);
    gl.uniform4f(hlU.uColor, color[0], color[1], color[2], color[3]);
    gl.uniform1f(hlU.uShape, shape);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };
  if (selectedSq >= 0) drawAt(selectedSq, 2, [1.0, 0.80, 0.42, 0.95], boardSquare * 0.99);
  for (const target of targetSquares) {
    if (target.capture) drawAt(target.sq, 1, [1.0, 0.40, 0.26, 0.95], boardSquare);
    else drawAt(target.sq, 0, [1.0, 0.80, 0.42, 0.88], boardSquare);
  }
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  gl.bindVertexArray(null);
}

const baseUniform = new Float32Array(6 * 4);

function render(now) {
  const { w, h } = resizeCanvas();
  const aspect = w / h;

  const target = [view.targetX, view.targetY, view.targetZ];
  const cosE = Math.cos(view.elevation);
  const eye = [
    target[0] + Math.sin(view.azimuth) * cosE * view.distance,
    target[1] + Math.sin(view.elevation) * view.distance,
    target[2] + Math.cos(view.azimuth) * cosE * view.distance,
  ];
  const proj = perspective((32 * Math.PI) / 180, aspect, 0.1, 220);
  const camView = lookAt(eye, target, [0, 1, 0]);
  const viewProj = multiply(proj, camView);

  const items = currentItems(aspect, now);
  const scene = items.map((it) => {
    const rs = multiply(rotationY(it.yaw), scaling(it.scale));
    return { ...it, model: multiply(translation(it.x, it.y, it.z), rs) };
  });

  const board = view.mode === 'board';
  const single = view.mode === 'single';
  const half = board ? 11.6 : (single ? 3.1 : 7.7);
  const lightCenter = board ? [0, 1.8, 0] : (single ? [0, 2.1, 0] : [0, 2.2, -0.35]);
  const lightDist = board ? 32 : (single ? 12 : 28);
  const lightNear = board ? 16 : 1;
  const lightFar = board ? 50 : (single ? 25 : 55);
  const lightEye = [
    lightCenter[0] + KEY_DIR[0] * lightDist,
    lightCenter[1] + KEY_DIR[1] * lightDist,
    lightCenter[2] + KEY_DIR[2] * lightDist,
  ];
  const lightView = lookAt(lightEye, lightCenter, [0, 1, 0]);
  const lightProj = ortho(-half, half, -half, half, lightNear, lightFar);
  const lightVP = multiply(lightProj, lightView);

  gl.clearColor(0.02, 0.025, 0.04, 1);
  gl.clearDepth(1);
  gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.disable(gl.CULL_FACE);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, null);

  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowFbo);
  gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.FRONT);
  gl.colorMask(false, false, false, false);
  gl.useProgram(depthProgram);
  gl.uniformMatrix4fv(depthU.uLightVP, false, lightVP);
  for (const item of scene) {
    const mesh = pieceMeshes[item.kind];
    gl.uniformMatrix4fv(depthU.uModel, false, item.model);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0);
  }
  gl.colorMask(true, true, true, true);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, w, h);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.useProgram(bgProgram);
  gl.uniform1f(bgU.uAspect, aspect);
  gl.bindVertexArray(skyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.depthMask(true);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.CULL_FACE);

  const mirror = mirrorY();
  gl.cullFace(gl.FRONT);
  setObjShared(eye, viewProj, lightVP, 0.0);
  if (board) {
    drawObjMesh(boardMesh, mirror, 0);
  } else {
    for (const item of scene) {
      drawObjMesh(pieceMeshes[item.kind], multiply(mirror, item.model), item.theme);
    }
  }

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.blendEquation(gl.FUNC_ADD);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(groundProgram);
  gl.uniformMatrix4fv(groundU.uViewProj, false, viewProj);
  gl.uniform3f(groundU.uCamPos, eye[0], eye[1], eye[2]);
  gl.uniform3f(groundU.uKeyDir, KEY_DIR[0], KEY_DIR[1], KEY_DIR[2]);
  gl.uniformMatrix4fv(groundU.uLightVP, false, lightVP);
  gl.uniform1f(groundU.uBoardMode, board ? 1.0 : 0.0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, shadowTex);
  gl.uniform1i(groundU.uShadowMap, 0);
  baseUniform.fill(0);
  if (!board) {
    for (let i = 0; i < scene.length && i < 6; i++) {
      baseUniform[i * 4] = scene[i].x;
      baseUniform[i * 4 + 1] = scene[i].z;
      baseUniform[i * 4 + 2] = scene[i].baseR * 1.04;
      baseUniform[i * 4 + 3] = 1.0;
    }
  }
  gl.uniform4fv(groundU.uBases, baseUniform);
  gl.bindVertexArray(groundVao);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.disable(gl.BLEND);

  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  setObjShared(eye, viewProj, lightVP, 1.0);
  if (board) {
    drawObjMesh(boardMesh, IDENTITY4, 0);
  }
  for (const item of scene) {
    drawObjMesh(pieceMeshes[item.kind], item.model, item.theme, item.highlight || 0);
  }
  drawHighlights(viewProj, now);

  gl.bindVertexArray(null);
}

let lastTime = 0;

function frame(now) {
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.05) dt = 0.05;

  updateMoveAnim(now);

  const portrait = isPortrait();
  if (portrait !== lastPortrait) {
    lastPortrait = portrait;
    if (view.mode === 'board' || view.mode === 'all') cameraForMode(false);
  }

  const idle = now - view.lastInteract > 1400;
  const spinTarget = view.autoSpin && !view.dragging && idle && selectedSq < 0 && !aiThinking && !moveAnim ? 1 : 0;
  view.spinWeight += (spinTarget - view.spinWeight) * (1 - Math.exp(-dt * 2.2));
  const k = 1 - Math.exp(-dt * 4.2);
  view.azimuth += (view.azimuthTarget - view.azimuth) * k;
  view.elevation += (view.elevationTarget - view.elevation) * k;
  view.distance += (view.distanceTarget - view.distance) * k;
  view.targetX += (view.targetXTarget - view.targetX) * k;
  view.targetY += (view.targetYTarget - view.targetY) * k;
  view.targetZ += (view.targetZTarget - view.targetZ) * k;

  const speed = view.mode === 'board' ? 0.09 : 0.18;
  const spin = view.spinWeight * speed * dt;
  view.azimuth += spin;
  view.azimuthTarget += spin;

  try {
    render(now);
  } catch (err) {
    console.error(err);
    fatal('Eroare la randare: ' + (err && err.message ? err.message : err));
  }
  requestAnimationFrame(frame);
}

async function boot() {
  const res = await fetch('./piece.wasm');
  if (!res.ok) fatal('Nu pot încărca piece.wasm (HTTP ' + res.status + ').\nRulează pagina printr-un server local.');
  const bytes = await res.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  wasm = instance.exports;
  if (wasm.__wasm_call_ctors) wasm.__wasm_call_ctors();

  const maxV = wasm.piece_max_vertices() >>> 0;
  const maxI = wasm.piece_max_indices() >>> 0;
  const vFloats = maxV * 8;
  const vPtr = wasm.blood_alloc(vFloats * 4, 16) >>> 0;
  const iPtr = wasm.blood_alloc(maxI * 4, 16) >>> 0;
  if (!vPtr || !iPtr) fatal('Alocarea memoriei Wasm a eșuat.');

  const gameSize = wasm.game_size() >>> 0;
  gameStatePtr = wasm.blood_alloc(gameSize, 16) >>> 0;
  boardBufPtr = wasm.blood_alloc(64, 16) >>> 0;
  movesBufPtr = wasm.blood_alloc(64, 16) >>> 0;
  if (!gameStatePtr || !boardBufPtr || !movesBufPtr) fatal('Alocarea stării de joc a eșuat.');
  wasm.game_reset(gameStatePtr, 1);

  boardTop = wasm.board_top();
  boardSquare = wasm.board_square();

  createShadowMap();
  createGround();
  createHighlight();
  skyVao = gl.createVertexArray();
  pieceMeshes = [];
  piecePick = [];
  for (let kind = 0; kind < 6; kind++) {
    const packed = wasm.piece_build(kind, vPtr, vFloats, iPtr, maxI);
    const vCount = Number(packed >> 32n);
    const iCount = Number(packed & 0xffffffffn);
    if (!vCount || !iCount) fatal('Generarea piesei ' + kind + ' a eșuat.');
    const vertices = new Float32Array(wasm.memory.buffer, vPtr, vCount * 8).slice();
    const indices = new Uint32Array(wasm.memory.buffer, iPtr, iCount).slice();
    pieceMeshes.push(createPieceGeometry(vertices, indices));
    piecePick.push({ vertices, indices });
  }

  const boardPacked = wasm.board_build(vPtr, vFloats, iPtr, maxI);
  const boardVerts = Number(boardPacked >> 32n);
  const boardIndices = Number(boardPacked & 0xffffffffn);
  if (!boardVerts || !boardIndices) fatal('Generarea tablei de șah a eșuat.');
  const boardVertices = new Float32Array(wasm.memory.buffer, vPtr, boardVerts * 8).slice();
  const boardIndicesArr = new Uint32Array(wasm.memory.buffer, iPtr, boardIndices).slice();
  boardMesh = createPieceGeometry(boardVertices, boardIndicesArr);

  lastPortrait = isPortrait();
  aiLevel = Number(levelSelect.value) || 0;
  selectPiece('board', 0);
  syncBoard();
  updateStatus();
  view.distance = view.distanceTarget;
  view.elevation = view.elevationTarget;
  view.azimuth = view.azimuthTarget;
  view.targetX = view.targetXTarget;
  view.targetY = view.targetYTarget;
  view.targetZ = view.targetZTarget;
  view.spinWeight = 0;

  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  lastTime = performance.now();
  render(lastTime);
  loadingEl.classList.add('done');
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error(err);
  if (fatalEl.hidden) fatal('Nu am putut porni scena:\n' + (err && err.message ? err.message : err));
});
