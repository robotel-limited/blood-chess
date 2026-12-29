import { S, cells, CELL_EMPTY, view } from './state.js';

function clearSelection() {
  S.selectedSq = -1;
  S.targetSquares = [];
}

function selectSquare(s) {
  S.selectedSq = s;
  S.targetSquares = [];
  const n = S.wasm.game_moves(S.gameStatePtr, 1, s, S.movesBufPtr, 64) >>> 0;
  const mv = new Uint8Array(S.wasm.memory.buffer, S.movesBufPtr, n);
  const fromCode = cells[s];
  const fromKind = fromCode & 7;
  const fromFile = s % 8;
  for (let i = 0; i < n; i++) {
    const to = mv[i];
    const toCode = cells[to];
    let capture = toCode !== CELL_EMPTY && (toCode & 8) !== (fromCode & 8);
    if (!capture && fromKind === 5 && to % 8 !== fromFile && toCode === CELL_EMPTY) capture = true;
    S.targetSquares.push({ sq: to, capture });
  }
  view.lastInteract = performance.now();
}

export { clearSelection, selectSquare };
