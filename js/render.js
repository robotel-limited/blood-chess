import { S, view, canvas, IDENTITY4, KEY_DIR, FILL_DIR, RIM_DIR, SHADOW_SIZE } from './state.js';
import { gl, gfx } from './gl.js';
import { perspective, ortho, lookAt, multiply, rotationY, mirrorY, normalMat3, translation, scaling } from './math.js';
import { currentItems } from './items.js';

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
  gl.useProgram(gfx.objProgram);
  gl.uniformMatrix4fv(gfx.objU.uViewProj, false, viewProj);
  gl.uniform3f(gfx.objU.uCamPos, eye[0], eye[1], eye[2]);
  gl.uniform3f(gfx.objU.uKeyDir, KEY_DIR[0], KEY_DIR[1], KEY_DIR[2]);
  gl.uniform3f(gfx.objU.uKeyColor, 2.9, 2.46, 1.84);
  gl.uniform3f(gfx.objU.uFillDir, FILL_DIR[0], FILL_DIR[1], FILL_DIR[2]);
  gl.uniform3f(gfx.objU.uFillColor, 0.34, 0.41, 0.58);
  gl.uniform3f(gfx.objU.uRimDir, RIM_DIR[0], RIM_DIR[1], RIM_DIR[2]);
  gl.uniform3f(gfx.objU.uRimColor, 0.90, 1.06, 1.52);
  gl.uniform1f(gfx.objU.uShadowOn, shadowOn);
  gl.uniform1f(gfx.objU.uDim, 1.0);
  gl.uniformMatrix4fv(gfx.objU.uLightVP, false, lightVP);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, S.shadowTex);
  gl.uniform1i(gfx.objU.uShadowMap, 0);
}

function drawObjMesh(mesh, model, theme, highlight = 0) {
  gl.uniformMatrix4fv(gfx.objU.uModel, false, model);
  gl.uniformMatrix3fv(gfx.objU.uNormalMat, false, normalMat3(model));
  gl.uniform1f(gfx.objU.uTheme, theme);
  gl.uniform1f(gfx.objU.uHighlight, highlight);
  gl.bindVertexArray(mesh.vao);
  gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0);
}

function drawHighlights(viewProj, now) {
  if (view.mode !== 'board' || (S.selectedSq < 0 && S.targetSquares.length === 0)) return;
  const y = S.boardTop + 0.022;
  gl.useProgram(gfx.hlProgram);
  gl.uniformMatrix4fv(gfx.hlU.uViewProj, false, viewProj);
  gl.uniform1f(gfx.hlU.uTime, now * 0.001);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.depthMask(false);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.CULL_FACE);
  gl.bindVertexArray(S.highlightVao);
  const drawAt = (s, shape, color, size) => {
    const file = s % 8;
    const rank = (s - file) / 8;
    gl.uniform3f(gfx.hlU.uCenter, (file - 3.5) * S.boardSquare, y, (rank - 3.5) * S.boardSquare);
    gl.uniform1f(gfx.hlU.uSize, size);
    gl.uniform4f(gfx.hlU.uColor, color[0], color[1], color[2], color[3]);
    gl.uniform1f(gfx.hlU.uShape, shape);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  };
  if (S.selectedSq >= 0) drawAt(S.selectedSq, 2, [1.0, 0.80, 0.42, 0.95], S.boardSquare * 0.99);
  for (const target of S.targetSquares) {
    if (target.capture) drawAt(target.sq, 1, [1.0, 0.40, 0.26, 0.95], S.boardSquare);
    else drawAt(target.sq, 0, [1.0, 0.80, 0.42, 0.88], S.boardSquare);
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

  gl.bindFramebuffer(gl.FRAMEBUFFER, S.shadowFbo);
  gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.FRONT);
  gl.colorMask(false, false, false, false);
  gl.useProgram(gfx.depthProgram);
  gl.uniformMatrix4fv(gfx.depthU.uLightVP, false, lightVP);
  for (const item of scene) {
    const mesh = S.pieceMeshes[item.kind];
    gl.uniformMatrix4fv(gfx.depthU.uModel, false, item.model);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0);
  }
  gl.colorMask(true, true, true, true);

  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, w, h);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

  gl.disable(gl.DEPTH_TEST);
  gl.depthMask(false);
  gl.useProgram(gfx.bgProgram);
  gl.uniform1f(gfx.bgU.uAspect, aspect);
  gl.bindVertexArray(S.skyVao);
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  gl.depthMask(true);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.CULL_FACE);

  const mirror = mirrorY();
  gl.cullFace(gl.FRONT);
  setObjShared(eye, viewProj, lightVP, 0.0);
  if (board) {
    drawObjMesh(S.boardMesh, mirror, 0);
  } else {
    for (const item of scene) {
      drawObjMesh(S.pieceMeshes[item.kind], multiply(mirror, item.model), item.theme);
    }
  }

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.blendEquation(gl.FUNC_ADD);
  gl.disable(gl.CULL_FACE);
  gl.useProgram(gfx.groundProgram);
  gl.uniformMatrix4fv(gfx.groundU.uViewProj, false, viewProj);
  gl.uniform3f(gfx.groundU.uCamPos, eye[0], eye[1], eye[2]);
  gl.uniform3f(gfx.groundU.uKeyDir, KEY_DIR[0], KEY_DIR[1], KEY_DIR[2]);
  gl.uniformMatrix4fv(gfx.groundU.uLightVP, false, lightVP);
  gl.uniform1f(gfx.groundU.uBoardMode, board ? 1.0 : 0.0);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, S.shadowTex);
  gl.uniform1i(gfx.groundU.uShadowMap, 0);
  baseUniform.fill(0);
  if (!board) {
    for (let i = 0; i < scene.length && i < 6; i++) {
      baseUniform[i * 4] = scene[i].x;
      baseUniform[i * 4 + 1] = scene[i].z;
      baseUniform[i * 4 + 2] = scene[i].baseR * 1.04;
      baseUniform[i * 4 + 3] = 1.0;
    }
  }
  gl.uniform4fv(gfx.groundU.uBases, baseUniform);
  gl.bindVertexArray(S.groundVao);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  gl.disable(gl.BLEND);

  gl.enable(gl.CULL_FACE);
  gl.cullFace(gl.BACK);
  setObjShared(eye, viewProj, lightVP, 1.0);
  if (board) {
    drawObjMesh(S.boardMesh, IDENTITY4, 0);
  }
  for (const item of scene) {
    drawObjMesh(S.pieceMeshes[item.kind], item.model, item.theme, item.highlight || 0);
  }
  drawHighlights(viewProj, now);

  gl.bindVertexArray(null);
}

export { resizeCanvas, setObjShared, drawObjMesh, drawHighlights, render };
