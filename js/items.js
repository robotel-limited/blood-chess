import { S, view, cells, PIECES, LINEUP_ORDER, BOARD_PIECE_SCALE, CELL_EMPTY } from './state.js';
import { animState } from './animation.js';

function boardPieceYaw(color, kind) {
  const base = color === 0 ? Math.PI / 2 : -Math.PI / 2;
  return kind === 0 ? base + Math.PI / 2 : base;
}

function boardItems(now) {
  const items = [];
  const sq = S.boardSquare;
  const anim = animState(now);
  for (let s = 0; s < 64; s++) {
    const code = cells[s];
    if (code === CELL_EMPTY) continue;
    if (anim && S.moveAnim.fromSet.has(s)) continue;
    const kind = code & 7;
    const color = (code & 8) !== 0 ? 1 : 0;
    const file = s % 8;
    const rank = (s - file) / 8;
    items.push({
      kind, sq: s,
      x: (file - 3.5) * sq,
      y: S.boardTop,
      z: (rank - 3.5) * sq,
      yaw: boardPieceYaw(color, kind),
      theme: color,
      scale: BOARD_PIECE_SCALE,
      baseR: PIECES[kind].baseR * BOARD_PIECE_SCALE,
    });
  }
  if (anim) {
    for (const m of S.moveAnim.moves) {
      const ff = m.from % 8;
      const fr = (m.from - ff) / 8;
      const tf = m.to % 8;
      const tr = (m.to - tf) / 8;
      const x0 = (ff - 3.5) * sq;
      const z0 = (fr - 3.5) * sq;
      const x1 = (tf - 3.5) * sq;
      const z1 = (tr - 3.5) * sq;
      items.push({
        kind: m.kind,
        sq: m.to,
        x: x0 + (x1 - x0) * anim.t,
        y: S.boardTop + anim.lift,
        z: z0 + (z1 - z0) * anim.t,
        yaw: boardPieceYaw(m.color, m.kind),
        theme: m.color,
        scale: BOARD_PIECE_SCALE,
        baseR: PIECES[m.kind].baseR * BOARD_PIECE_SCALE,
        highlight: anim.highlight,
      });
    }
  }
  return items;
}

function currentItems(aspect, now) {
  if (view.mode === 'board') return boardItems(now);
  if (view.mode === 'single') {
    const p = PIECES[view.kind];
    return [{
      kind: view.kind, x: 0, y: 0, z: 0, yaw: 0,
      theme: view.theme, scale: 1, baseR: p.baseR,
    }];
  }
  if (aspect < 0.85) {
    const grid = [
      { kind: 1, x: -1.45, z: -4.2 },
      { kind: 0, x: 1.75, z: -4.2 },
      { kind: 3, x: -1.75, z: 0.0 },
      { kind: 2, x: 1.45, z: 0.0 },
      { kind: 5, x: -1.45, z: 4.2 },
      { kind: 4, x: 1.75, z: 4.2 },
    ];
    return grid.map((o) => ({
      ...o, y: 0, yaw: 0, theme: view.theme, scale: 1, baseR: PIECES[o.kind].baseR,
    }));
  }
  const spacing = 2.08;
  return LINEUP_ORDER.map((kind, i) => {
    const x = (i - 2.5) * spacing;
    return {
      kind, x, y: 0, z: -0.028 * x * x, yaw: 0,
      theme: view.theme, scale: 1, baseR: PIECES[kind].baseR,
    };
  });
}

export { boardPieceYaw, boardItems, currentItems };
