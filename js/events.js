// DOM event wiring for buttons, pointer drag, zoom and spin.
import {
  S, view, canvas, pieceButtons, sideButtons, levelSelect, undoBtn,
  replayBtn, replayPrevBtn, replayPlayBtn, replayPauseBtn, replayNextBtn,
  replayStopBtn, replaySpeedSelect, resetBtn, themeButtons, spinBtn,
} from './state.js';
import { clamp } from './math.js';
import { cameraForMode } from './camera.js';
import { selectPiece } from './views.js';
import {
  resetGame, undoLastMove, cancelAi, updateBoardLede, updateStatus,
  maybeScheduleAi,
} from './game.js';
import { onBoardClick } from './click.js';
import {
  startReplay, playReplay, pauseReplay, stepReplay, stopReplay, setReplaySpeed,
} from './replay.js';

export function attachEvents() {
for (const button of pieceButtons) {
  button.addEventListener('click', () => {
    const raw = button.dataset.kind;
    if (raw === 'board') selectPiece('board', view.kind);
    else if (raw === 'all') selectPiece('all', view.kind);
    else selectPiece('single', Number(raw) || 0);
    if (S.wasm) {
      updateStatus();
      if (raw === 'board') maybeScheduleAi();
    }
  });
}

levelSelect.addEventListener('change', () => {
  S.aiLevel = Number(levelSelect.value) || 0;
  cancelAi();
  updateBoardLede();
  updateStatus();
  maybeScheduleAi();
  view.lastInteract = performance.now();
});

for (const button of sideButtons) {
  button.addEventListener('click', () => {
    const side = button.dataset.side === '1' ? 1 : 0;
    if (side === S.humanSide) return;
    S.humanSide = side;
    S.aiSide = side === 0 ? 1 : 0;
    for (const other of sideButtons) other.classList.toggle('active', other === button);
    cameraForMode(true);
    resetGame();
    updateBoardLede();
    view.lastInteract = performance.now();
  });
}

undoBtn.addEventListener('click', undoLastMove);

replayBtn.addEventListener('click', startReplay);
replayPlayBtn.addEventListener('click', playReplay);
replayPauseBtn.addEventListener('click', pauseReplay);
replayPrevBtn.addEventListener('click', () => stepReplay(-1));
replayNextBtn.addEventListener('click', () => stepReplay(1));
replayStopBtn.addEventListener('click', stopReplay);
replaySpeedSelect.addEventListener('change', () => setReplaySpeed(replaySpeedSelect.value));
setReplaySpeed(replaySpeedSelect.value);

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
}
