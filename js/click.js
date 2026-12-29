import { S, cells, view, undoStack, CELL_EMPTY, MAX_UNDO } from './state.js';
import { syncBoard, snapshotState, readBoard, updateStatus, maybeScheduleAi, updateUndoButton } from './game.js';
import { clearSelection, selectSquare } from './selection.js';
import { diffMoves, startMoveAnim } from './animation.js';
import { recordHistory, historyLength, isReplayActive } from './replay.js';
import { pickSquare } from './picking.js';

function onBoardClick(clientX, clientY) {
  if (view.mode !== 'board' || !S.wasm || S.moveAnim || isReplayActive()) return;
  if (S.aiLevel > 0 && S.gameSide === S.aiSide) return;
  const s = pickSquare(clientX, clientY);
  view.lastInteract = performance.now();
  if (s < 0) {
    clearSelection();
    return;
  }
  if (S.selectedSq >= 0) {
    if (s === S.selectedSq) {
      clearSelection();
      return;
    }
    for (const target of S.targetSquares) {
      if (target.sq === s) {
        const before = cells.slice();
        const snapshot = snapshotState();
        const historyLen = historyLength();
        const moved = S.wasm.game_move(S.gameStatePtr, 1, S.selectedSq, s) >>> 0;
        clearSelection();
        if (moved) {
          if (snapshot) {
            undoStack.push({ state: snapshot, historyLen });
            if (undoStack.length > MAX_UNDO) undoStack.shift();
            updateUndoButton();
          }
          const after = readBoard();
          recordHistory(after);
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
  if (S.gameStatus !== 0) {
    clearSelection();
    return;
  }
  const code = cells[s];
  if (code !== CELL_EMPTY && ((code & 8) !== 0 ? 1 : 0) === S.gameSide) {
    selectSquare(s);
  } else {
    clearSelection();
  }
}

export { onBoardClick };
