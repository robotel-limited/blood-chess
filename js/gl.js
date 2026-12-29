// WebGL2 context, shader program compilation and shared uniform handles.
import { canvas, fatalEl, loadingEl } from './state.js';
import { OBJ_VS, OBJ_FS } from './shaders_obj.js';
import {
  BG_VS, BG_FS, GROUND_VS, GROUND_FS,
  DEPTH_VS, DEPTH_FS, HL_VS, HL_FS,
} from './shaders_scene.js';

export const gl = canvas.getContext('webgl2', {
  antialias: true,
  alpha: false,
  depth: true,
  stencil: false,
  powerPreference: 'high-performance',
});

export function fatal(message) {
  fatalEl.hidden = false;
  fatalEl.style.display = 'grid';
  fatalEl.textContent = message;
  loadingEl.classList.add('done');
  throw new Error(message);
}

if (!gl) fatal('This browser does not support WebGL2.\nTry a recent Chrome, Firefox, or Safari.');

function compile(type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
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
    const log = gl.getProgramInfoLog(program);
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

export const gfx = {
  bgProgram: null,
  objProgram: null,
  groundProgram: null,
  depthProgram: null,
  hlProgram: null,
  bgU: null,
  objU: null,
  groundU: null,
  depthU: null,
  hlU: null,
};

export function initPrograms() {
  try {
    gfx.bgProgram = makeProgram(BG_VS, BG_FS);
    gfx.objProgram = makeProgram(OBJ_VS, OBJ_FS);
    gfx.groundProgram = makeProgram(GROUND_VS, GROUND_FS);
    gfx.depthProgram = makeProgram(DEPTH_VS, DEPTH_FS);
    gfx.hlProgram = makeProgram(HL_VS, HL_FS);
    gfx.bgU = uniforms(gfx.bgProgram, ['uAspect']);
    gfx.objU = uniforms(gfx.objProgram, [
      'uViewProj', 'uModel', 'uNormalMat', 'uCamPos',
      'uKeyDir', 'uKeyColor', 'uFillDir', 'uFillColor', 'uRimDir', 'uRimColor',
      'uShadowOn', 'uTheme', 'uDim', 'uHighlight', 'uLightVP', 'uShadowMap',
    ]);
    gfx.groundU = uniforms(gfx.groundProgram, ['uViewProj', 'uCamPos', 'uKeyDir', 'uLightVP', 'uShadowMap', 'uBases', 'uBoardMode']);
    gfx.depthU = uniforms(gfx.depthProgram, ['uLightVP', 'uModel']);
    gfx.hlU = uniforms(gfx.hlProgram, ['uViewProj', 'uCenter', 'uSize', 'uColor', 'uShape', 'uTime']);
  } catch (err) {
    console.error(err);
    fatal('Error compiling shaders:\n' + (err && err.message ? err.message : err));
  }
}
