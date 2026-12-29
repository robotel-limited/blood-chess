import { S, cells, view, undoStack, MAX_UNDO, undoBtn, ledeEl, statusEl } from './state.js';
import { diffMoves, startMoveAnim } from './animation.js';
import { clearSelection } from './selection.js';

function readBoard() {
  const out = new Uint8Array(64);
  S.wasm.game_board(S.gameStatePtr, 1, S.boardBufPtr, 64);
  out.set(new Uint8Array(S.wasm.memory.buffer, S.boardBufPtr, 64));
  return out;
}

function syncBoard() {
  if (!S.wasm) return;
  cells.set(readBoard());
}

function snapshotState() {
  if (!S.wasm) return null;
  const size = S.wasm.game_size() >>> 0;
  return new Uint8Array(S.wasm.memory.buffer, S.gameStatePtr, size).slice();
}

function updateUndoButton() {
  undoBtn.disabled = undoStack.length === 0;
}

function refreshGameInfo() {
  S.gameSide = S.wasm.game_side(S.gameStatePtr, 1) >>> 0;
  S.gameStatus = S.wasm.game_status(S.gameStatePtr, 1) >>> 0;
  S.inCheck = (S.wasm.game_check(S.gameStatePtr, 1) >>> 0) !== 0;
}

function updateBoardLede() {
  if (view.mode !== 'board') return;
  const humanName = S.humanSide === 0 ? 'White' : 'Black';
  const aiName = S.humanSide === 0 ? 'Black' : 'White';
  ledeEl.textContent = S.aiLevel > 0
    ? `You play ${humanName}; the computer moves ${aiName}. Click a piece for its legal moves, then a highlighted square.`
    : `You play ${humanName}. Click a piece to see its legal moves, then click a highlighted square to move.`;
}

function updateStatus() {
  refreshGameInfo();
  let text = S.gameSide === 0 ? 'White to move' : 'Black to move';
  let state = '';
  if (S.moveAnim && S.moveAnim.ai) {
    text = 'Computer is moving…';
    state = 'thinking';
  } else if (S.gameStatus === 1) {
    text = 'Checkmate — White wins';
    state = 'over';
  } else if (S.gameStatus === 2) {
    text = 'Checkmate — Black wins';
    state = 'over';
  } else if (S.gameStatus === 3) {
    text = 'Draw — stalemate';
    state = 'over';
  } else if (S.gameStatus === 4) {
    text = 'Draw — threefold repetition';
    state = 'over';
  } else if (S.gameStatus === 5) {
    text = 'Draw — fifty-move rule';
    state = 'over';
  } else if (S.gameStatus === 6) {
    text = 'Draw — insufficient material';
    state = 'over';
  } else if (S.aiThinking && S.gameSide === S.aiSide) {
    text = 'Computer is thinking…';
    state = 'thinking';
  } else if (S.inCheck) {
    text = S.gameSide === 0 ? 'White is in check' : 'Black is in check';
    state = 'check';
  }
  statusEl.textContent = text;
  statusEl.classList.toggle('check', state === 'check');
  statusEl.classList.toggle('over', state === 'over');
  statusEl.classList.toggle('thinking', state === 'thinking');
}

function cancelAi() {
  if (S.aiTimer !== null) {
    clearTimeout(S.aiTimer);
    S.aiTimer = null;
  }
  S.aiThinking = false;
}

function maybeScheduleAi() {
  if (S.aiTimer !== null) {
    clearTimeout(S.aiTimer);
    S.aiTimer = null;
  }
  if (S.moveAnim) return;
  const active = view.mode === 'board' && S.aiLevel > 0 && S.gameStatus === 0 && S.gameSide === S.aiSide;
  if (!active) {
    if (S.aiThinking) {
      S.aiThinking = false;
      updateStatus();
    }
    return;
  }
  S.aiThinking = true;
  updateStatus();
  S.aiTimer = setTimeout(() => {
    S.aiTimer = null;
    if (!S.wasm || S.moveAnim || view.mode !== 'board' || S.aiLevel <= 0 || S.gameStatus !== 0 || S.gameSide !== S.aiSide) {
      S.aiThinking = false;
      if (S.wasm) updateStatus();
      return;
    }
    const before = cells.slice();
    S.wasm.game_ai(S.gameStatePtr, 1, S.aiLevel);
    S.aiThinking = false;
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

function resetGame() {
  if (!S.wasm) return;
  cancelAi();
  S.moveAnim = null;
  undoStack.length = 0;
  S.wasm.game_reset(S.gameStatePtr, 1);
  clearSelection();
  syncBoard();
  updateUndoButton();
  updateStatus();
  maybeScheduleAi();
  view.lastInteract = performance.now();
}

function undoLastMove() {
  if (!S.wasm || view.mode !== 'board' || undoStack.length === 0) return;
  cancelAi();
  S.moveAnim = null;
  const snap = undoStack.pop();
  new Uint8Array(S.wasm.memory.buffer, S.gameStatePtr, snap.length).set(snap);
  clearSelection();
  syncBoard();
  updateUndoButton();
  updateStatus();
  maybeScheduleAi();
  view.lastInteract = performance.now();
}

export { readBoard, syncBoard, snapshotState, updateUndoButton, refreshGameInfo, updateBoardLede, updateStatus, cancelAi, maybeScheduleAi, resetGame, undoLastMove };
