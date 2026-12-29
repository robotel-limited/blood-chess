// Shared DOM references, constants and mutable application state.
import { norm3 } from './math.js';

export const canvas = document.getElementById('scene');
export const loadingEl = document.getElementById('loading');
export const fatalEl = document.getElementById('fatal');
export const spinBtn = document.getElementById('spinBtn');
export const themeButtons = Array.from(document.querySelectorAll('[data-theme]'));

export const CELL_EMPTY = 255;

export const MOVE_TINT_MS = 220;
export const MOVE_SLIDE_MS = 480;
export const MOVE_FADE_MS = 260;
export const MOVE_TOTAL_MS = MOVE_TINT_MS + MOVE_SLIDE_MS + MOVE_FADE_MS;
export const MOVE_LIFT = 0.55;
export const MAX_UNDO = 256;

export const PIECES = [
  { kind: 0, name: 'King', baseR: 1.00, height: 4.20 },
  { kind: 1, name: 'Queen', baseR: 0.98, height: 3.83 },
  { kind: 2, name: 'Bishop', baseR: 0.89, height: 3.75 },
  { kind: 3, name: 'Knight', baseR: 0.95, height: 3.44 },
  { kind: 4, name: 'Rook', baseR: 0.93, height: 3.20 },
  { kind: 5, name: 'Pawn', baseR: 0.81, height: 2.25 },
];
export const LINEUP_ORDER = [5, 4, 3, 2, 1, 0];
export const BACK_RANK = [4, 3, 2, 1, 0, 2, 3, 4];
export const BOARD_PIECE_SCALE = 0.78;

export const titleEl = document.getElementById('pieceTitle');
export const ledeEl = document.getElementById('pieceLede');
export const themeGroup = document.getElementById('themeGroup');
export const sideGroup = document.getElementById('sideGroup');
export const sideButtons = Array.from(sideGroup.querySelectorAll('[data-side]'));
export const levelWrap = document.getElementById('levelWrap');
export const levelSelect = document.getElementById('levelSelect');
export const undoBtn = document.getElementById('undoBtn');
export const replayBtn = document.getElementById('replayBtn');
export const replayBar = document.getElementById('replayBar');
export const replayPrevBtn = document.getElementById('replayPrevBtn');
export const replayPlayBtn = document.getElementById('replayPlayBtn');
export const replayPauseBtn = document.getElementById('replayPauseBtn');
export const replayNextBtn = document.getElementById('replayNextBtn');
export const replayStopBtn = document.getElementById('replayStopBtn');
export const replaySpeedSelect = document.getElementById('replaySpeedSelect');
export const resetBtn = document.getElementById('resetBtn');
export const statusEl = document.getElementById('status');
export const pieceButtons = Array.from(document.querySelectorAll('.pieces [data-kind]'));

export const IDENTITY4 = new Float32Array([
  1, 0, 0, 0,
  0, 1, 0, 0,
  0, 0, 1, 0,
  0, 0, 0, 1,
]);

export const KEY_DIR = norm3([0.82, 0.62, 0.22]);
export const FILL_DIR = norm3([-0.75, 0.35, 0.30]);
export const RIM_DIR = norm3([-0.25, 0.45, -0.85]);
export const LIGHT_CENTER = [0, 2.1, 0];
export const SHADOW_SIZE = 2048;

export const view = {
  mode: 'board',
  kind: 0,
  azimuth: 0,
  azimuthTarget: 0,
  elevation: 0.785398,
  elevationTarget: 0.785398,
  distance: 31.2,
  distanceTarget: 31.2,
  targetX: -0.55,
  targetXTarget: -0.55,
  targetY: 0.9,
  targetYTarget: 0.9,
  targetZ: 0.9,
  targetZTarget: 0.9,
  autoSpin: false,
  theme: 0,
  dragging: false,
  pointerId: null,
  pointerType: 'mouse',
  downX: 0,
  downY: 0,
  lastX: 0,
  lastY: 0,
  lastInteract: -1e9,
  spinWeight: 1,
};

export const cells = new Uint8Array(64);
export const undoStack = [];

export const replay = {
  history: [],
  active: false,
  playing: false,
  index: 0,
  autoTimer: null,
  autoDone: false,
  speed: 1,
};

export const S = {
  groundVao: null,
  highlightVao: null,
  skyVao: null,
  shadowTex: null,
  shadowFbo: null,
  pieceMeshes: [],
  piecePick: [],
  boardMesh: null,
  boardTop: 0.32,
  boardSquare: 2.15,
  wasm: null,
  gameStatePtr: 0,
  boardBufPtr: 0,
  movesBufPtr: 0,
  selectedSq: -1,
  targetSquares: [],
  gameSide: 0,
  gameStatus: 0,
  inCheck: false,
  humanSide: 0,
  aiSide: 1,
  aiLevel: 2,
  aiTimer: null,
  aiThinking: false,
  moveAnim: null,
  lastPortrait: false,
  lastTime: 0,
};
