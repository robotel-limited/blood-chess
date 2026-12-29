import { S, view, PIECES, pieceButtons, themeGroup, sideGroup, levelWrap, undoBtn, resetBtn, titleEl, ledeEl } from './state.js';
import { finishMoveAnim } from './animation.js';
import { clearSelection } from './selection.js';
import { updateUndoButton, cancelAi, updateBoardLede } from './game.js';
import { cameraForMode } from './camera.js';
import { stopReplay, refreshReplayControls } from './replay.js';

function selectPiece(mode, kind) {
  view.mode = mode;
  if (mode === 'single') view.kind = kind;
  if (mode !== 'board') stopReplay();
  else refreshReplayControls();
  if (mode !== 'board' && S.moveAnim) finishMoveAnim();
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
    titleEl.textContent = 'Chessboard';
    updateBoardLede();
  } else if (mode === 'all') {
    titleEl.textContent = 'Pieces';
    ledeEl.textContent = 'The full set: six chess pieces procedurally generated in Blood and rendered in real time with WebGL2.';
  } else {
    titleEl.textContent = PIECES[kind].name;
    ledeEl.textContent = 'Piece procedurally generated in Blood and rendered in real time with WebGL2.';
  }
  cameraForMode(false);
  view.lastInteract = performance.now();
}

export { selectPiece };
