import {
  S, cells, view, replay,
  replayBtn, replayBar, replayPrevBtn, replayPlayBtn, replayPauseBtn,
  replayNextBtn, replayStopBtn, replaySpeedSelect,
} from './state.js';
import { diffMoves, startMoveAnim } from './animation.js';
import { clearSelection } from './selection.js';

const AUTO_REPLAY_DELAY_MS = 900;

let notifyStatus = () => {};

function setReplayStatusListener(fn) {
  notifyStatus = fn;
}

function refreshStatus() {
  notifyStatus();
}

function canReplay() {
  return replay.history.length > 1 && S.gameStatus !== 0;
}

function refreshReplayControls() {
  const active = replay.active;
  const over = S.gameStatus !== 0;
  const boardView = view.mode === 'board';
  const total = Math.max(0, replay.history.length - 1);
  const showBar = boardView && over;
  if (replayBar) replayBar.hidden = !showBar;
  if (replayBtn) {
    replayBtn.hidden = !boardView || !over || active;
    replayBtn.disabled = active || !canReplay();
  }
  if (active) {
    replayPlayBtn.disabled = replay.playing;
    replayPlayBtn.classList.toggle('active', replay.playing);
    replayPauseBtn.disabled = !replay.playing;
    replayPauseBtn.classList.toggle('active', !replay.playing);
    replayPrevBtn.disabled = replay.index <= 0;
    replayNextBtn.disabled = replay.index >= total;
    replayStopBtn.disabled = false;
  } else {
    replayPlayBtn.disabled = !over || replay.history.length < 2;
    replayPlayBtn.classList.remove('active');
    replayPauseBtn.disabled = true;
    replayPauseBtn.classList.remove('active');
    replayPrevBtn.disabled = true;
    replayNextBtn.disabled = true;
    replayStopBtn.disabled = true;
  }
  document.body.classList.toggle('replay-open', showBar);
}

function replayStatusInfo() {
  const total = Math.max(0, replay.history.length - 1);
  const current = Math.min(Math.max(replay.index, 0), total);
  if (replay.playing) {
    return { text: `Replay — move ${current} of ${total}`, state: 'replaying' };
  }
  if (current >= total) {
    const label = total === 1 ? 'move' : 'moves';
    return { text: `Replay complete — ${total} ${label}`, state: 'replaying' };
  }
  return { text: `Replay paused — move ${current} of ${total}`, state: 'replaying' };
}

function cancelAutoReplay() {
  if (replay.autoTimer !== null) {
    clearTimeout(replay.autoTimer);
    replay.autoTimer = null;
    replay.autoDone = false;
  }
}

function resetHistory() {
  cancelAutoReplay();
  replay.active = false;
  replay.playing = false;
  replay.index = 0;
  replay.autoDone = false;
  replay.history = [cells.slice()];
  refreshReplayControls();
}

function recordHistory(board) {
  replay.history.push(board.slice());
  replay.autoDone = false;
  refreshReplayControls();
}

function truncateHistory(length) {
  const target = Math.max(1, Math.min(replay.history.length, Math.floor(length)));
  if (replay.history.length > target) replay.history.length = target;
  replay.autoDone = false;
  replay.index = Math.min(replay.index, replay.history.length - 1);
  refreshReplayControls();
}

function historyLength() {
  return replay.history.length;
}

function settleReplayMove() {
  if (!S.moveAnim) return;
  if (replay.active) cells.set(S.moveAnim.newCells);
  S.moveAnim = null;
}

function advanceReplay() {
  if (!replay.active || !replay.playing || S.moveAnim) return;
  const total = replay.history.length - 1;
  while (replay.index < total) {
    const before = replay.history[replay.index];
    const after = replay.history[replay.index + 1];
    const moves = diffMoves(before, after);
    cells.set(before);
    replay.index += 1;
    if (moves.length > 0) {
      startMoveAnim(moves, after, false, onReplayStepDone, replay.speed);
      refreshReplayControls();
      refreshStatus();
      return;
    }
    cells.set(after);
  }
  replay.playing = false;
  replay.index = total;
  refreshReplayControls();
  refreshStatus();
}

function onReplayStepDone() {
  if (!replay.active) return;
  if (replay.playing) {
    advanceReplay();
    return;
  }
  refreshReplayControls();
  refreshStatus();
}

function startReplay() {
  if (!S.wasm || replay.active || !canReplay()) return;
  cancelAutoReplay();
  replay.autoDone = true;
  S.moveAnim = null;
  clearSelection();
  replay.active = true;
  replay.playing = true;
  replay.index = 0;
  cells.set(replay.history[0]);
  refreshReplayControls();
  advanceReplay();
  view.lastInteract = performance.now();
}

function playReplay() {
  if (!replay.active) {
    startReplay();
    return;
  }
  if (replay.playing) return;
  settleReplayMove();
  const total = replay.history.length - 1;
  if (replay.index >= total) replay.index = 0;
  cells.set(replay.history[replay.index]);
  replay.playing = true;
  advanceReplay();
  view.lastInteract = performance.now();
}

function pauseReplay() {
  if (!replay.active || !replay.playing) return;
  replay.playing = false;
  settleReplayMove();
  refreshReplayControls();
  refreshStatus();
  view.lastInteract = performance.now();
}

function stepReplay(delta) {
  if (!replay.active) return;
  replay.playing = false;
  settleReplayMove();
  const total = replay.history.length - 1;
  const next = Math.max(0, Math.min(total, replay.index + delta));
  if (next !== replay.index) {
    replay.index = next;
    cells.set(replay.history[next]);
  }
  refreshReplayControls();
  refreshStatus();
  view.lastInteract = performance.now();
}

function stopReplay() {
  const wasActive = replay.active;
  cancelAutoReplay();
  replay.active = false;
  replay.playing = false;
  if (wasActive) {
    S.moveAnim = null;
    const total = replay.history.length - 1;
    replay.index = total;
    if (total >= 0) cells.set(replay.history[total]);
    clearSelection();
  }
  refreshReplayControls();
  if (wasActive) refreshStatus();
  view.lastInteract = performance.now();
}

function setReplaySpeed(value) {
  const raw = Number(value);
  const speed = raw > 0 ? Math.min(8, Math.max(0.25, raw)) : 1;
  replay.speed = speed;
  if (replaySpeedSelect && Number(replaySpeedSelect.value) !== speed) {
    replaySpeedSelect.value = String(speed);
  }
  if (replay.active && S.moveAnim) {
    const now = performance.now();
    const prev = S.moveAnim.speed > 0 ? S.moveAnim.speed : 1;
    if (prev !== speed) {
      const baseElapsed = Math.max(0, now - S.moveAnim.start) * prev;
      S.moveAnim.speed = speed;
      S.moveAnim.start = now - baseElapsed / speed;
    }
  }
  view.lastInteract = performance.now();
}

function scheduleAutoReplay() {
  if (replay.active || replay.autoDone || replay.autoTimer !== null) return;
  if (S.gameStatus !== 1 && S.gameStatus !== 2) return;
  if (view.mode !== 'board' || S.moveAnim || replay.history.length < 2) return;
  replay.autoDone = true;
  replay.autoTimer = setTimeout(() => {
    replay.autoTimer = null;
    if (replay.active) return;
    if (S.gameStatus !== 1 && S.gameStatus !== 2) {
      replay.autoDone = false;
      return;
    }
    if (view.mode !== 'board' || S.moveAnim) {
      replay.autoDone = false;
      return;
    }
    startReplay();
  }, AUTO_REPLAY_DELAY_MS);
}

function isReplayActive() {
  return replay.active;
}

export {
  setReplayStatusListener, resetHistory, recordHistory, truncateHistory, historyLength,
  refreshReplayControls, replayStatusInfo, scheduleAutoReplay, cancelAutoReplay,
  startReplay, playReplay, pauseReplay, stepReplay, stopReplay, setReplaySpeed,
  isReplayActive,
};
