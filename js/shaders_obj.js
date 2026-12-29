// GLSL sources for the object pass and shared shading helpers.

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

export { TONEMAP, SHADING, OBJ_VS, OBJ_FS };
