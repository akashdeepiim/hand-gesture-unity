function distance3d(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function averagePoints(points) {
  const t = points.reduce((acc, p) => { acc.x += p.x; acc.y += p.y; acc.z += p.z ?? 0; return acc; }, { x: 0, y: 0, z: 0 });
  const n = Math.max(points.length, 1);
  return { x: t.x / n, y: t.y / n, z: t.z / n };
}

function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

function angleAtPoint(a, b, c) {
  const ab = { x: a.x - b.x, y: a.y - b.y, z: (a.z ?? 0) - (b.z ?? 0) };
  const cb = { x: c.x - b.x, y: c.y - b.y, z: (c.z ?? 0) - (b.z ?? 0) };
  const la = Math.hypot(ab.x, ab.y, ab.z), lc = Math.hypot(cb.x, cb.y, cb.z);
  if (la < 1e-6 || lc < 1e-6) return 0;
  return Math.acos(clamp((ab.x * cb.x + ab.y * cb.y + ab.z * cb.z) / (la * lc), -1, 1)) * (180 / Math.PI);
}

function fingerState(landmarks, mcp, pip, tip, palm) {
  const tipD = distance3d(landmarks[tip], palm);
  const mcpD = distance3d(landmarks[mcp], palm);
  const angle = angleAtPoint(landmarks[mcp], landmarks[pip], landmarks[tip]);
  return { extended: angle > 150 && tipD > mcpD * 1.28, curled: angle < 140 || tipD < mcpD * 1.15, pipAngle: angle, tipToPalm: tipD, mcpToPalm: mcpD };
}

function classifyHand(hand, index) {
  const lm = hand.landmarks;
  const palm = averagePoints([lm[0], lm[5], lm[9], lm[13], lm[17]]);
  const idx = fingerState(lm, 5, 6, 8, palm);
  const mid = fingerState(lm, 9, 10, 12, palm);
  const ring = fingerState(lm, 13, 14, 16, palm);
  const pinky = fingerState(lm, 17, 18, 20, palm);

  const palmW = distance3d(lm[5], lm[17]);
  const thumbIdx = distance3d(lm[4], lm[8]);
  const pinchRatio = thumbIdx / Math.max(palmW, 1e-6);
  const avgTip = averagePoints([lm[8], lm[12], lm[16], lm[20]]);
  const tipPalmDist = distance3d(avgTip, palm);

  const fingers = [idx, mid, ring, pinky];
  const ext = fingers.filter(f => f.extended).length;
  const cur = fingers.filter(f => f.curled).length;

  const point = idx.extended && !mid.extended && !ring.extended && !pinky.extended;
  const fist = !point && ((cur >= 2 && ext === 0 && tipPalmDist < palmW * 1.5) || (cur >= 3 && tipPalmDist < palmW * 1.4));
  const rawPinch = !fist && pinchRatio < 0.52;
  const gesture = fist ? "fist" : point && rawPinch ? "point+pinch" : point ? "point" : rawPinch ? "pinch" : ext >= 3 ? "open" : "neutral";

  return {
    id: `${hand.handedness}-${index}`, handedness: hand.handedness,
    fist, pinch: rawPinch, point, gesture,
    palmCenter: { x: 1 - palm.x, y: palm.y },
    pointer: { x: 1 - lm[8].x, y: lm[8].y },
    pinchCenter: { x: 1 - (lm[4].x + lm[8].x) * 0.5, y: (lm[4].y + lm[8].y) * 0.5 },
    metrics: { extendedCount: ext, curledCount: cur, pinchRatio, tipPalmDist, palmW },
    landmarks2d: lm.map(l => ({ x: 1 - l.x, y: l.y }))
  };
}

const ROTATE_SENS = 1.8;
const ROTATE_DEAD = 0.002;
const ROTATE_EMA = 0.45;
const ROTATE_MAX = 0.20;

const ZOOM_SENS = 5.0;
const ZOOM_DEAD = 0.006;
const ZOOM_EMA = 0.35;
const ZOOM_MAX = 0.30;

const PTR_SMOOTH = 0.45;
const PTR_MAX_D = 0.10;

const CLICK_DEBOUNCE = 300;
const CLICK_MIN_FRAMES = 2;
const GRAB_THRESHOLD_MS = 280;

const PINCH_ENTER = 0.48;
const PINCH_EXIT = 0.58;

const STAB_FRAMES = 2;

const SPREAD_THRESH = 0.14;
const SPREAD_MIN_SEP = 0.12;
const SPREAD_CD = 800;

const RESET_HOLD = 1000;
const RESET_CD = 1500;

export class GestureInterpreter {
  constructor() {
    this.previousRotateCenter = null;
    this.previousTwoHandDistance = null;
    this.pointer = { x: 0.5, y: 0.5 };
    this.resetHoldStart = null;
    this.lastResetTs = -Infinity;
    this.lastClickTs = -Infinity;
    this.previousSpreadDistance = null;
    this.spreadAccum = 0;
    this.lastExplodeTs = -Infinity;

    this._smoothedRotateX = 0;
    this._smoothedRotateY = 0;
    this._smoothedZoom = 0;

    this._pinchActive = {};
    this._prevRaw = {};
    this._gFrames = {};
    this._stableG = {};
    this._activeHandIds = new Set();

    this._pinchFC = 0;
    this._pinchStartTs = null;
    this._pinchStartPos = null;
  }

  _hysteresis(id, ratio) {
    const was = this._pinchActive[id] ?? false;
    this._pinchActive[id] = was ? ratio < PINCH_EXIT : ratio < PINCH_ENTER;
    return this._pinchActive[id];
  }

  _stabilize(id, raw) {
    if (raw === this._prevRaw[id]) {
      this._gFrames[id] = (this._gFrames[id] ?? 0) + 1;
    } else {
      this._gFrames[id] = 1;
      this._prevRaw[id] = raw;
    }
    if (this._gFrames[id] >= STAB_FRAMES) this._stableG[id] = raw;
    return this._stableG[id] ?? raw;
  }

  interpret(frame) {
    const ts = frame.timestamp ?? performance.now();

    const currentIds = new Set();
    const hands = (frame.hands ?? []).map((h, i) => {
      const c = classifyHand(h, i);
      currentIds.add(c.id);
      const pinchH = this._hysteresis(c.id, c.metrics.pinchRatio);

      let gesture = c.gesture;
      if (pinchH !== c.pinch) {
        gesture = c.fist ? "fist"
          : c.point && pinchH ? "point+pinch"
          : c.point ? "point"
          : pinchH ? "pinch"
          : c.metrics.extendedCount >= 3 ? "open" : "neutral";
      }

      const stable = this._stabilize(c.id, gesture);
      return {
        ...c,
        isPinch: pinchH,
        isFist: stable === "fist",
        isPoint: stable === "point" || stable === "point+pinch",
        gesture: stable,
        landmarks2d: c.landmarks2d,
      };
    });

    for (const oldId of this._activeHandIds) {
      if (!currentIds.has(oldId)) {
        delete this._pinchActive[oldId];
        delete this._prevRaw[oldId];
        delete this._gFrames[oldId];
        delete this._stableG[oldId];
      }
    }
    this._activeHandIds = currentIds;

    const out = {
      rotateDelta: { x: 0, y: 0 }, zoomDelta: 0,
      resetTriggered: false, explodeTriggered: false, resetProgress: 0,
      pointer: { active: false, x: this.pointer.x, y: this.pointer.y, click: false },
      grab: { active: false, x: 0.5, y: 0.5 },
      label: "No hands detected", detectedSummary: "none", debugHands: hands,
    };

    if (hands.length === 0) {
      this._resetOneHandState();
      this.previousTwoHandDistance = null;
      this.resetHoldStart = null;
      this._smoothedZoom = 0;
      return out;
    }

    out.detectedSummary = hands.map(h => `${h.handedness}:${h.gesture}`).join(" | ");

    // ── Two fists: hold 1s to reset ──
    const fists = hands.filter(h => h.isFist);
    const twoFists = fists.length >= 2;
    if (twoFists) {
      if (this.resetHoldStart === null) this.resetHoldStart = ts;
      const elapsed = ts - this.resetHoldStart;
      out.resetProgress = Math.min(elapsed / RESET_HOLD, 1);
      out.label = `Two fists: hold ${(elapsed / 1000).toFixed(1)}s / ${(RESET_HOLD / 1000).toFixed(1)}s`;
      if (elapsed >= RESET_HOLD && ts - this.lastResetTs > RESET_CD) {
        out.resetTriggered = true;
        out.label = "Reset triggered";
        this.lastResetTs = ts;
        this.resetHoldStart = null;
      }
    } else {
      this.resetHoldStart = null;
    }

    // ── Two-hand pinch: zoom ──
    const pinchers = hands.filter(h => h.isPinch);
    const twoHandPinch = !twoFists && pinchers.length >= 2;
    if (twoHandPinch) {
      const sorted = [...pinchers].sort((a, b) => a.palmCenter.x - b.palmCenter.x).slice(0, 2);
      const dist = distance3d(sorted[0].pinchCenter, sorted[1].pinchCenter);
      if (this.previousTwoHandDistance !== null) {
        const raw = dist - this.previousTwoHandDistance;
        if (Math.abs(raw) > ZOOM_DEAD) {
          const scaled = clamp(raw * ZOOM_SENS, -ZOOM_MAX, ZOOM_MAX);
          this._smoothedZoom = this._smoothedZoom * (1 - ZOOM_EMA) + scaled * ZOOM_EMA;
        } else {
          this._smoothedZoom *= 0.7;
        }
        out.zoomDelta = Math.abs(this._smoothedZoom) > 0.001 ? this._smoothedZoom : 0;
      }
      this.previousTwoHandDistance = dist;
      out.label = "Two-hand pinch: zoom";
      this.previousRotateCenter = null;
    } else {
      this.previousTwoHandDistance = null;
      this._smoothedZoom = 0;
    }

    // ── Two open hands: break apart ──
    const openH = hands.filter(h => h.gesture === "open" || h.gesture === "neutral");
    const twoOpen = !twoFists && !twoHandPinch && hands.length >= 2 && openH.length >= 2;
    if (twoOpen) {
      const sorted = [...openH].sort((a, b) => a.palmCenter.x - b.palmCenter.x).slice(0, 2);
      const spread = distance3d(sorted[0].palmCenter, sorted[1].palmCenter);
      if (spread >= SPREAD_MIN_SEP) {
        if (this.previousSpreadDistance !== null) this.spreadAccum += spread - this.previousSpreadDistance;
        this.previousSpreadDistance = spread;
        if (Math.abs(this.spreadAccum) > SPREAD_THRESH && ts - this.lastExplodeTs > SPREAD_CD) {
          out.explodeTriggered = true;
          out.label = this.spreadAccum > 0 ? "Spread: break apart" : "Push: assemble";
          this.spreadAccum = 0;
          this.lastExplodeTs = ts;
        } else {
          out.label = "Two open hands: spread / push";
        }
      } else {
        out.label = "Two open hands: move apart";
        this.previousSpreadDistance = null;
      }
    } else {
      this.previousSpreadDistance = null;
      this.spreadAccum = 0;
    }

    // ── One hand gestures ──
    const oneHand = hands.length === 1 && !twoFists && !twoHandPinch;
    if (oneHand) {
      const h = hands[0];

      if (h.isPoint || h.isPinch) {
        const src = h.isPoint ? h.pointer : h.pinchCenter;

        const dx = clamp(src.x - this.pointer.x, -PTR_MAX_D, PTR_MAX_D);
        const dy = clamp(src.y - this.pointer.y, -PTR_MAX_D, PTR_MAX_D);
        this.pointer.x += dx * PTR_SMOOTH;
        this.pointer.y += dy * PTR_SMOOTH;

        out.pointer.active = true;
        out.pointer.x = clamp(this.pointer.x, 0, 1);
        out.pointer.y = clamp(this.pointer.y, 0, 1);

        if (h.isPinch) {
          this._pinchFC++;
          if (this._pinchStartTs === null) {
            this._pinchStartTs = ts;
            this._pinchStartPos = { x: out.pointer.x, y: out.pointer.y };
          }

          const dur = ts - this._pinchStartTs;

          if (dur > GRAB_THRESHOLD_MS) {
            out.grab.active = true;
            out.grab.x = out.pointer.x;
            out.grab.y = out.pointer.y;
            out.pointer.click = false;
            out.label = "Grab: drag to move";
          } else {
            out.label = h.isPoint ? "Point + pinch" : "Pinching...";
          }
        } else {
          if (this._pinchStartTs !== null) {
            const dur = ts - this._pinchStartTs;
            if (dur <= GRAB_THRESHOLD_MS && this._pinchFC >= CLICK_MIN_FRAMES && ts - this.lastClickTs > CLICK_DEBOUNCE) {
              out.pointer.click = true;
              out.pointer.x = this._pinchStartPos.x;
              out.pointer.y = this._pinchStartPos.y;
              out.label = "Click gesture";
              this.lastClickTs = ts;
            }
          }
          this._pinchFC = 0;
          this._pinchStartTs = null;
          this._pinchStartPos = null;
          if (!out.pointer.click) out.label = "Point to target";
        }
        this.previousRotateCenter = null;

      } else if (h.isFist) {
        if (this.previousRotateCenter) {
          const rawDx = (h.palmCenter.x - this.previousRotateCenter.x) * ROTATE_SENS;
          const rawDy = (h.palmCenter.y - this.previousRotateCenter.y) * ROTATE_SENS;
          const adx = Math.abs(rawDx) > ROTATE_DEAD ? rawDx : 0;
          const ady = Math.abs(rawDy) > ROTATE_DEAD ? rawDy : 0;
          this._smoothedRotateX = this._smoothedRotateX * (1 - ROTATE_EMA) + adx * ROTATE_EMA;
          this._smoothedRotateY = this._smoothedRotateY * (1 - ROTATE_EMA) + ady * ROTATE_EMA;
          out.rotateDelta.x = clamp(this._smoothedRotateX, -ROTATE_MAX, ROTATE_MAX);
          out.rotateDelta.y = clamp(this._smoothedRotateY, -ROTATE_MAX, ROTATE_MAX);
        }
        this.previousRotateCenter = { ...h.palmCenter };
        this._pinchFC = 0;
        this._pinchStartTs = null;
        this._pinchStartPos = null;
        out.label = "One fist: rotate";

      } else {
        this._resetOneHandState();
        out.label = h.gesture === "open" ? "Open hand: idle" : "Hand detected";
      }
    } else {
      this._resetOneHandState();
    }

    if (out.resetTriggered) { out.pointer.active = false; out.pointer.click = false; out.grab.active = false; }
    return out;
  }

  _resetOneHandState() {
    this.previousRotateCenter = null;
    this._pinchFC = 0;
    this._pinchStartTs = null;
    this._pinchStartPos = null;
    this._smoothedRotateX = 0;
    this._smoothedRotateY = 0;
  }
}
