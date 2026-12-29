import { TONEMAP, SHADING } from './shaders_obj.js';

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

export { BG_VS, BG_FS, GROUND_VS, GROUND_FS, DEPTH_VS, DEPTH_FS, HL_VS, HL_FS };
