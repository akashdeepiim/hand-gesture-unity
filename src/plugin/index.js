/**
 * Unity Gesture Bridge Plugin
 *
 * Drop-in gesture control for any Unity WebGL build.
 * Uses MediaPipe hand tracking to detect gestures and
 * translates them into synthetic DOM events (Mouse, Touch, Wheel)
 * on the Unity canvas — no C# changes required.
 *
 * Auto-discovers correct SendMessage targets by intercepting native
 * calls, then replays them from gesture triggers.
 */

import { HandTracker }            from "./hand-tracker.js";
import { GestureInterpreter }     from "./gesture-interpreter.js";
import { GestureOverlayRenderer } from "./overlay-renderer.js";
import { InputSimulator }         from "./input-simulator.js";

export { HandTracker, GestureInterpreter, GestureOverlayRenderer, InputSimulator };

const BREAK_TARGETS = [
  "ModelBreaker", "BrainAnatomyWrapper", "Brain", "BrainModel",
  "GameController", "ARController", "Model",
  "BrainDatsPanel", "Content", "Scene", "Managers",
  "ModelManager", "BrainManager", "UIManager", "AppController",
  "MainController", "SceneController", "InteractionManager",
];

const _discovered = {};

function hookSendMessage(inst) {
  if (!inst?.SendMessage || inst._gsmHooked) return;
  const orig = inst.SendMessage.bind(inst);
  inst.SendMessage = function (go, method, ...args) {
    if (!_discovered[method]) _discovered[method] = [];
    if (!_discovered[method].includes(go)) {
      _discovered[method].push(go);
      console.log(`[GestureBridge] Discovered: ${go}.${method}()`);
    }
    return orig(go, method, ...args);
  };
  inst._gsmHooked = true;
}

export class UnityGesturePlugin {
  constructor(opts) {
    this.unityCanvas   = opts.unityCanvas;
    this.videoElement   = opts.videoElement;
    this.overlayCanvas  = opts.overlayCanvas;
    this.onGesture      = opts.onGesture ?? null;
    this.onStateChange  = opts.onStateChange ?? null;
    this.unityInstance   = opts.unityInstance ?? null;

    this.tracker     = new HandTracker(this.videoElement);
    this.interpreter = new GestureInterpreter();
    this.overlay     = new GestureOverlayRenderer(this.overlayCanvas);
    this.simulator   = new InputSimulator(this.unityCanvas);

    this.active        = false;
    this._wasRotating  = false;
    this._wasZooming   = false;
    this._wasGrabbing  = false;
    this._hadHands     = false;

    if (this.unityInstance) hookSendMessage(this.unityInstance);
  }

  setUnityInstance(instance) {
    this.unityInstance = instance;
    hookSendMessage(instance);
  }

  async start() {
    if (this.active) return;
    this._emit("starting");
    try {
      await this.tracker.start((frame) => this._onFrame(frame));
      this.overlay.setVisible(true);
      this.active = true;
      this._emit("active");
    } catch (err) {
      this._emit("error", err);
      throw err;
    }
  }

  stop() {
    if (!this.active) return;
    this.tracker.stop();
    this.overlay.setVisible(false);
    this._endAllActions();
    this.active = false;
    this._emit("stopped");
  }

  destroy() {
    this.stop();
    this.tracker.dispose();
    this.overlay.destroy();
  }

  _emit(state, detail) {
    try { this.onStateChange?.(state, detail); } catch (e) { console.error("[GestureBridge] onStateChange error:", e); }
  }

  _endAllActions() {
    if (this.simulator.dragging) this.simulator.endDrag();
    this.simulator.cancelPendingClick();
    this._wasRotating = false;
    this._wasZooming  = false;
    this._wasGrabbing = false;
  }

  _onFrame(frame) {
    const g = this.interpreter.interpret(frame);
    this.overlay.draw(g);

    try { window.__gestureBridge_push?.(g); } catch {}
    try { this.onGesture?.(g); } catch {}

    if (!this.active) return;

    const handsNow = g.debugHands.length > 0;
    if (this._hadHands && !handsNow) this._endAllActions();
    this._hadHands = handsNow;

    if (handsNow) this._processGesture(g);
  }

  _processGesture(g) {
    // ── Grab (pinch + hold): click-drag at pointer position ──
    if (g.grab.active) {
      if (!this._wasGrabbing) {
        if (this._wasRotating) { this.simulator.endDrag(); this._wasRotating = false; }
        this.simulator.beginDrag(g.grab.x, g.grab.y);
        this._wasGrabbing = true;
      } else {
        this.simulator.moveDragTo(g.grab.x, g.grab.y);
      }
    } else if (this._wasGrabbing) {
      this.simulator.endDrag();
      this._wasGrabbing = false;
    }

    if (this._wasGrabbing) return;

    // ── Rotate (fist drag) ──
    const hasRotate = Math.abs(g.rotateDelta.x) > 1e-4 || Math.abs(g.rotateDelta.y) > 1e-4;
    if (hasRotate) {
      this.simulator.moveDrag(g.rotateDelta.x, g.rotateDelta.y);
      this._wasRotating = true;
    } else if (this._wasRotating) {
      this.simulator.endDrag();
      this._wasRotating = false;
    }

    // ── Zoom (two-hand pinch) ──
    const hasZoom = Math.abs(g.zoomDelta) > 1e-4;
    if (hasZoom) {
      this.simulator.zoom(g.zoomDelta);
      this._wasZooming = true;
    } else if (this._wasZooming) {
      this._wasZooming = false;
    }

    // ── Pointer: hover & click ──
    if (g.pointer.active && !g.grab.active) {
      if (g.pointer.click) {
        this.simulator.click(g.pointer.x, g.pointer.y);
      } else {
        this.simulator.hover(g.pointer.x, g.pointer.y);
      }
    }

    // ── Reset ──
    if (g.resetTriggered) {
      this._endAllActions();
      this._sendAction("ResetModel");
      this.simulator.keyPress("r");
      this._emit("action", { type: "reset" });
    }

    // ── Break apart ──
    if (g.explodeTriggered) {
      this._endAllActions();
      this._sendAction("BreakModel");
      this.simulator.keyPress("e");
      this._emit("action", { type: "break" });
    }
  }

  _sendAction(method) {
    if (!this.unityInstance?.SendMessage) return;

    const known = _discovered[method];
    if (known && known.length > 0) {
      for (const go of known) {
        try { this.unityInstance.SendMessage(go, method); } catch (e) { console.warn(`[GestureBridge] ${go}.${method}() error:`, e); }
      }
      return;
    }

    for (const go of BREAK_TARGETS) {
      try { this.unityInstance.SendMessage(go, method); } catch {}
    }

    try { this.unityInstance.SendMessage(method, method); } catch {}
    try { this.unityInstance.SendMessage(method, "OnClick"); } catch {}
  }
}
