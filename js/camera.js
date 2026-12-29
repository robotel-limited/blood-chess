import { canvas, S, view, PIECES } from './state.js';

function isPortrait() {
  return canvas.clientWidth / Math.max(1, canvas.clientHeight) < 0.85;
}

function cameraForMode(snap) {
  let cfg;
  if (view.mode === 'board') {
    const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const fit = 10.6 / (Math.tan((32 * Math.PI) / 360) * Math.max(aspect, 0.30));
    const flip = S.humanSide === 1 ? -1 : 1;
    cfg = {
      x: -0.55 * flip,
      y: 0.9,
      z: 0.9 * flip,
      dist: Math.max(31.2, fit),
      elev: 0.785398,
      az: S.humanSide === 1 ? Math.PI : 0.0,
    };
  } else if (view.mode === 'single') {
    const p = PIECES[view.kind];
    cfg = {
      x: 0,
      y: p.height * 0.49,
      z: 0,
      dist: Math.max(5.9, p.height * 2.35),
      elev: 0.19,
      az: 0.62,
    };
  } else if (isPortrait()) {
    cfg = { x: 0, y: 1.55, z: 0.2, dist: 30.0, elev: 0.44, az: 0.0 };
  } else {
    cfg = { x: -0.9, y: 1.95, z: -0.35, dist: 17.2, elev: 0.17, az: 0.0 };
  }
  view.targetXTarget = cfg.x;
  view.targetYTarget = cfg.y;
  view.targetZTarget = cfg.z;
  view.distanceTarget = cfg.dist;
  view.elevationTarget = cfg.elev;
  view.azimuthTarget = cfg.az;
  if (snap) {
    view.targetX = cfg.x;
    view.targetY = cfg.y;
    view.targetZ = cfg.z;
    view.distance = cfg.dist;
    view.elevation = cfg.elev;
    view.azimuth = cfg.az;
  }
}

export { isPortrait, cameraForMode };
