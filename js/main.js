// Application bootstrap, frame loop and lifecycle.
import { S, view, loadingEl, fatalEl, levelSelect } from './state.js';
import { gl, fatal, initPrograms } from './gl.js';
import {
  createShadowMap, createGround, createHighlight, createPieceGeometry,
} from './resources.js';
import { isPortrait, cameraForMode } from './camera.js';
import { selectPiece } from './views.js';
import { syncBoard, updateStatus } from './game.js';
import { updateMoveAnim } from './animation.js';
import { resetHistory, isReplayActive } from './replay.js';
import { render } from './render.js';
import { attachEvents } from './events.js';

function frame(now) {
  let dt = (now - S.lastTime) / 1000;
  S.lastTime = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.05) dt = 0.05;

  updateMoveAnim(now);

  const portrait = isPortrait();
  if (portrait !== S.lastPortrait) {
    S.lastPortrait = portrait;
    if (view.mode === 'board' || view.mode === 'all') cameraForMode(false);
  }

  const idle = now - view.lastInteract > 1400;
  const spinTarget = view.autoSpin && !view.dragging && idle && S.selectedSq < 0 && !S.aiThinking && !S.moveAnim && !isReplayActive() ? 1 : 0;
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
    fatal('Render error: ' + (err && err.message ? err.message : err));
  }
  requestAnimationFrame(frame);
}


async function boot() {
  const res = await fetch('./piece.wasm?v=squares1');
  if (!res.ok) fatal('Could not load piece.wasm (HTTP ' + res.status + ').\nRun the page through a local server.');
  const bytes = await res.arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  S.wasm = instance.exports;
  if (S.wasm.__wasm_call_ctors) S.wasm.__wasm_call_ctors();

  const maxV = S.wasm.piece_max_vertices() >>> 0;
  const maxI = S.wasm.piece_max_indices() >>> 0;
  const vFloats = maxV * 8;
  const vPtr = S.wasm.blood_alloc(vFloats * 4, 16) >>> 0;
  const iPtr = S.wasm.blood_alloc(maxI * 4, 16) >>> 0;
  if (!vPtr || !iPtr) fatal('Failed to allocate Wasm memory.');

  const gameSize = S.wasm.game_size() >>> 0;
  S.gameStatePtr = S.wasm.blood_alloc(gameSize, 16) >>> 0;
  S.boardBufPtr = S.wasm.blood_alloc(64, 16) >>> 0;
  S.movesBufPtr = S.wasm.blood_alloc(64, 16) >>> 0;
  if (!S.gameStatePtr || !S.boardBufPtr || !S.movesBufPtr) fatal('Failed to allocate the game state.');
  S.wasm.game_reset(S.gameStatePtr, 1);

  S.boardTop = S.wasm.board_top();
  S.boardSquare = S.wasm.board_square();

  createShadowMap();
  createGround();
  createHighlight();
  S.skyVao = gl.createVertexArray();
  S.pieceMeshes = [];
  S.piecePick = [];
  for (let kind = 0; kind < 6; kind++) {
    const packed = S.wasm.piece_build(kind, vPtr, vFloats, iPtr, maxI);
    const vCount = Number(packed >> 32n);
    const iCount = Number(packed & 0xffffffffn);
    if (!vCount || !iCount) fatal('Failed to generate piece ' + kind + '.');
    const vertices = new Float32Array(S.wasm.memory.buffer, vPtr, vCount * 8).slice();
    const indices = new Uint32Array(S.wasm.memory.buffer, iPtr, iCount).slice();
    S.pieceMeshes.push(createPieceGeometry(vertices, indices));
    S.piecePick.push({ vertices, indices });
  }

  const boardPacked = S.wasm.board_build(vPtr, vFloats, iPtr, maxI);
  const boardVerts = Number(boardPacked >> 32n);
  const boardIndices = Number(boardPacked & 0xffffffffn);
  if (!boardVerts || !boardIndices) fatal('Failed to generate the chessboard.');
  const boardVertices = new Float32Array(S.wasm.memory.buffer, vPtr, boardVerts * 8).slice();
  const boardIndicesArr = new Uint32Array(S.wasm.memory.buffer, iPtr, boardIndices).slice();
  S.boardMesh = createPieceGeometry(boardVertices, boardIndicesArr);

  S.lastPortrait = isPortrait();
  S.aiLevel = Number(levelSelect.value) || 0;
  selectPiece('board', 0);
  syncBoard();
  resetHistory();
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
  S.lastTime = performance.now();
  render(S.lastTime);
  loadingEl.classList.add('done');
  requestAnimationFrame(frame);
}

export function start() {
  initPrograms();
  attachEvents();
  boot().catch((err) => {
    console.error(err);
    if (fatalEl.hidden) fatal('Could not start the scene:\n' + (err && err.message ? err.message : err));
  });
}
