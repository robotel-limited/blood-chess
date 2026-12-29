import { S, cells, CELL_EMPTY, MOVE_TINT_MS, MOVE_SLIDE_MS, MOVE_FADE_MS, MOVE_TOTAL_MS, MOVE_LIFT } from './state.js';

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function animState(now) {
  if (!S.moveAnim) return null;
  const speed = S.moveAnim.speed > 0 ? S.moveAnim.speed : 1;
  const tintMs = MOVE_TINT_MS / speed;
  const slideMs = MOVE_SLIDE_MS / speed;
  const fadeMs = MOVE_FADE_MS / speed;
  const elapsed = Math.max(0, now - S.moveAnim.start);
  if (elapsed < tintMs) {
    return { t: 0, highlight: easeOutCubic(elapsed / tintMs), lift: 0 };
  }
  const slideEnd = tintMs + slideMs;
  if (elapsed < slideEnd) {
    const u = (elapsed - tintMs) / slideMs;
    return {
      t: easeInOutCubic(u),
      highlight: 1,
      lift: Math.sin(Math.PI * u) * MOVE_LIFT,
    };
  }
  const u = Math.min(1, (elapsed - slideEnd) / fadeMs);
  return { t: 1, highlight: 1 - easeOutCubic(u), lift: 0 };
}

function startMoveAnim(moves, after, ai, onDone, speed = 1) {
  S.moveAnim = {
    moves,
    fromSet: new Set(moves.map((m) => m.from)),
    newCells: after,
    start: performance.now(),
    ai,
    onDone,
    speed: speed > 0 ? speed : 1,
  };
}

function finishMoveAnim() {
  if (!S.moveAnim) return;
  const anim = S.moveAnim;
  S.moveAnim = null;
  cells.set(anim.newCells);
  if (anim.onDone) anim.onDone();
}

function updateMoveAnim(now) {
  if (!S.moveAnim) return;
  const speed = S.moveAnim.speed > 0 ? S.moveAnim.speed : 1;
  if (now - S.moveAnim.start >= MOVE_TOTAL_MS / speed) finishMoveAnim();
}

function findPromotionFrom(before, after, to, usedFrom) {
  const ncode = after[to];
  const color = (ncode & 8) !== 0 ? 1 : 0;
  const tf = to % 8;
  const tr = (to - tf) / 8;
  const promoRank = color === 0 ? 0 : 7;
  if (tr !== promoRank) return -1;
  const fromRank = color === 0 ? 1 : 6;
  for (let df = -1; df <= 1; df++) {
    const ff = tf + df;
    if (ff < 0 || ff > 7) continue;
    const from = fromRank * 8 + ff;
    if (usedFrom.has(from)) continue;
    const o = before[from];
    if (o === CELL_EMPTY) continue;
    if ((o & 7) !== 5) continue;
    if (((o & 8) !== 0 ? 1 : 0) !== color) continue;
    if (after[from] === o) continue;
    return from;
  }
  return -1;
}

function diffMoves(before, after) {
  const moves = [];
  const usedFrom = new Set();
  const unmatchedTo = [];
  for (let to = 0; to < 64; to++) {
    if (before[to] === after[to]) continue;
    const ncode = after[to];
    if (ncode === CELL_EMPTY) continue;
    let from = -1;
    for (let f = 0; f < 64; f++) {
      if (f === to || usedFrom.has(f)) continue;
      if (before[f] !== ncode) continue;
      if (after[f] === before[f]) continue;
      from = f;
      break;
    }
    if (from >= 0) {
      usedFrom.add(from);
      moves.push({ from, to, kind: ncode & 7, color: (ncode & 8) !== 0 ? 1 : 0 });
    } else {
      unmatchedTo.push(to);
    }
  }
  for (const to of unmatchedTo) {
    const from = findPromotionFrom(before, after, to, usedFrom);
    if (from < 0) continue;
    usedFrom.add(from);
    const o = before[from];
    moves.push({ from, to, kind: o & 7, color: (o & 8) !== 0 ? 1 : 0 });
  }
  return moves;
}

export { easeOutCubic, easeInOutCubic, animState, startMoveAnim, finishMoveAnim, updateMoveAnim, findPromotionFrom, diffMoves };
