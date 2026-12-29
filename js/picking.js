import { S, view, cells, canvas, PIECES, CELL_EMPTY, BOARD_PIECE_SCALE } from './state.js';
import { norm3 } from './math.js';
import { boardPieceYaw } from './items.js';

function screenRay(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
  const ndcY = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
  const aspect = rect.width / Math.max(1, rect.height);
  const target = [view.targetX, view.targetY, view.targetZ];
  const cosE = Math.cos(view.elevation);
  const eye = [
    target[0] + Math.sin(view.azimuth) * cosE * view.distance,
    target[1] + Math.sin(view.elevation) * view.distance,
    target[2] + Math.cos(view.azimuth) * cosE * view.distance,
  ];
  const forward = norm3([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
  const right = norm3([-forward[2], 0, forward[0]]);
  const up = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const tanHalf = Math.tan((32 * Math.PI) / 360);
  const sx = ndcX * aspect * tanHalf;
  const sy = ndcY * tanHalf;
  const dir = norm3([
    forward[0] + right[0] * sx + up[0] * sy,
    forward[1] + right[1] * sx + up[1] * sy,
    forward[2] + right[2] * sx + up[2] * sy,
  ]);
  return { ox: eye[0], oy: eye[1], oz: eye[2], dx: dir[0], dy: dir[1], dz: dir[2] };
}

function rayCylinder(ray, cx, cz, radius, y0, y1) {
  const ox = ray.ox - cx;
  const oz = ray.oz - cz;
  const a = ray.dx * ray.dx + ray.dz * ray.dz;
  const b = 2 * (ox * ray.dx + oz * ray.dz);
  const c = ox * ox + oz * oz - radius * radius;
  let tSideMin = -Infinity;
  let tSideMax = Infinity;
  if (a > 1e-9) {
    const disc = b * b - 4 * a * c;
    if (disc < 0) return -1;
    const root = Math.sqrt(disc);
    tSideMin = (-b - root) / (2 * a);
    tSideMax = (-b + root) / (2 * a);
  } else if (c > 0) {
    return -1;
  }
  let tYMin = -Infinity;
  let tYMax = Infinity;
  if (Math.abs(ray.dy) > 1e-9) {
    const t1 = (y0 - ray.oy) / ray.dy;
    const t2 = (y1 - ray.oy) / ray.dy;
    tYMin = Math.min(t1, t2);
    tYMax = Math.max(t1, t2);
  } else if (ray.oy < y0 || ray.oy > y1) {
    return -1;
  }
  const lo = Math.max(tSideMin, tYMin);
  const hi = Math.min(tSideMax, tYMax);
  if (lo > hi || hi < 0) return -1;
  return Math.max(lo, 0);
}

function rayMeshT(ox, oy, oz, dx, dy, dz, vertices, indices) {
  let best = Infinity;
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 8;
    const ib = indices[i + 1] * 8;
    const ic = indices[i + 2] * 8;
    const ax = vertices[ia], ay = vertices[ia + 1], az = vertices[ia + 2];
    const e1x = vertices[ib] - ax;
    const e1y = vertices[ib + 1] - ay;
    const e1z = vertices[ib + 2] - az;
    const e2x = vertices[ic] - ax;
    const e2y = vertices[ic + 1] - ay;
    const e2z = vertices[ic + 2] - az;
    const px = dy * e2z - dz * e2y;
    const py = dz * e2x - dx * e2z;
    const pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (det > -1e-9 && det < 1e-9) continue;
    const inv = 1 / det;
    const tx = ox - ax, ty = oy - ay, tz = oz - az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y;
    const qy = tz * e1x - tx * e1z;
    const qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 1e-4 && t < best) best = t;
  }
  return best;
}

function pickSquare(clientX, clientY) {
  const ray = screenRay(clientX, clientY);
  let bestT = Infinity;
  let bestSq = -1;
  for (let s = 0; s < 64; s++) {
    const code = cells[s];
    if (code === CELL_EMPTY) continue;
    const kind = code & 7;
    const color = (code & 8) !== 0 ? 1 : 0;
    const file = s % 8;
    const rank = (s - file) / 8;
    const cx = (file - 3.5) * S.boardSquare;
    const cz = (rank - 3.5) * S.boardSquare;
    const radius = PIECES[kind].baseR * BOARD_PIECE_SCALE * 1.08;
    const top = S.boardTop + PIECES[kind].height * BOARD_PIECE_SCALE;
    if (rayCylinder(ray, cx, cz, radius, S.boardTop, top) < 0) continue;
    const geom = S.piecePick[kind];
    if (!geom) continue;
    const yaw = boardPieceYaw(color, kind);
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const wx = ray.ox - cx;
    const wy = ray.oy - S.boardTop;
    const wz = ray.oz - cz;
    const lox = (c * wx - sn * wz) / BOARD_PIECE_SCALE;
    const loy = wy / BOARD_PIECE_SCALE;
    const loz = (sn * wx + c * wz) / BOARD_PIECE_SCALE;
    const ldx = (c * ray.dx - sn * ray.dz) / BOARD_PIECE_SCALE;
    const ldy = ray.dy / BOARD_PIECE_SCALE;
    const ldz = (sn * ray.dx + c * ray.dz) / BOARD_PIECE_SCALE;
    const t = rayMeshT(lox, loy, loz, ldx, ldy, ldz, geom.vertices, geom.indices);
    if (t < bestT) {
      bestT = t;
      bestSq = s;
    }
  }
  if (bestSq >= 0) return bestSq;
  if (Math.abs(ray.dy) < 1e-6) return -1;
  const t = (S.boardTop - ray.oy) / ray.dy;
  if (t <= 0) return -1;
  const hx = ray.ox + ray.dx * t;
  const hz = ray.oz + ray.dz * t;
  const half = S.boardSquare * 4;
  const file = Math.floor((hx + half) / S.boardSquare);
  const rank = Math.floor((hz + half) / S.boardSquare);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return -1;
  return rank * 8 + file;
}

export { screenRay, rayCylinder, rayMeshT, pickSquare };
