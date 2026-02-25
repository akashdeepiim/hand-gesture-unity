/**
 * Dispatches synthetic input events on a Unity WebGL canvas.
 *
 * Only active during gesture mode — never fires during mouse/touch mode,
 * so it cannot interfere with native user interaction.
 *
 * Dispatches MouseEvent, PointerEvent, and TouchEvent to cover all
 * Unity Emscripten input code paths (older builds use MouseEvent,
 * newer builds may use PointerEvent).
 */
export class InputSimulator {
  constructor(canvas) {
    this.canvas = canvas;
    this.dragging = false;
    this.cursorX = 0.5;
    this.cursorY = 0.5;
    this._lastCX = 0;
    this._lastCY = 0;
    this._tid = 0;
    this._pointerId = 1;
    this._pendingClick = null;
  }

  _c(nx, ny) {
    const r = this.canvas.getBoundingClientRect();
    const cx = r.left + nx * r.width;
    const cy = r.top  + ny * r.height;
    return {
      clientX: cx, clientY: cy,
      screenX: cx, screenY: cy,
      pageX: cx + window.scrollX,
      pageY: cy + window.scrollY,
    };
  }

  _mouse(type, nx, ny, extra = {}) {
    const c = this._c(nx, ny);
    const mx = c.clientX - this._lastCX;
    const my = c.clientY - this._lastCY;
    this._lastCX = c.clientX;
    this._lastCY = c.clientY;

    const common = {
      bubbles: true, cancelable: true, view: window,
      ...c, movementX: mx, movementY: my, ...extra,
    };

    this.canvas.dispatchEvent(new MouseEvent(type, common));

    try {
      const pType = type.replace("mouse", "pointer");
      this.canvas.dispatchEvent(new PointerEvent(pType, {
        ...common,
        pointerId: this._pointerId,
        pointerType: "mouse",
        isPrimary: true,
        width: 1, height: 1,
        pressure: extra.buttons ? 0.5 : 0,
      }));
    } catch { /* PointerEvent may not exist */ }
  }

  _touch(type, nx, ny) {
    try {
      const c = this._c(nx, ny);
      const t = new Touch({
        identifier: this._tid, target: this.canvas,
        clientX: c.clientX, clientY: c.clientY,
        pageX: c.pageX, pageY: c.pageY,
      });
      const active = type === "touchend" ? [] : [t];
      this.canvas.dispatchEvent(new TouchEvent(type, {
        bubbles: true, cancelable: true, view: window,
        touches: active, targetTouches: active, changedTouches: [t],
      }));
    } catch { /* Touch() constructor unavailable on some desktop browsers */ }
  }

  beginDrag(x, y) {
    this.cursorX = x ?? 0.5;
    this.cursorY = y ?? 0.5;
    const c = this._c(this.cursorX, this.cursorY);
    this._lastCX = c.clientX;
    this._lastCY = c.clientY;
    this._mouse("mousedown", this.cursorX, this.cursorY, { button: 0, buttons: 1 });
    this._touch("touchstart", this.cursorX, this.cursorY);
    this.dragging = true;
  }

  moveDrag(dx, dy) {
    if (!this.dragging) this.beginDrag(0.5, 0.5);
    this.cursorX += dx;
    this.cursorY += dy;
    this._mouse("mousemove", this.cursorX, this.cursorY, { button: 0, buttons: 1 });
    this._touch("touchmove", this.cursorX, this.cursorY);
  }

  moveDragTo(nx, ny) {
    if (!this.dragging) this.beginDrag(nx, ny);
    this.cursorX = nx;
    this.cursorY = ny;
    this._mouse("mousemove", nx, ny, { button: 0, buttons: 1 });
    this._touch("touchmove", nx, ny);
  }

  endDrag() {
    if (!this.dragging) return;
    this._mouse("mouseup", this.cursorX, this.cursorY, { button: 0, buttons: 0 });
    this._touch("touchend", this.cursorX, this.cursorY);
    this.dragging = false;
    this._tid++;
  }

  hover(x, y) {
    this._mouse("mousemove", x, y, { button: 0, buttons: 0 });
  }

  click(x, y) {
    if (this._pendingClick !== null) clearTimeout(this._pendingClick);

    const c = this._c(x, y);
    this._lastCX = c.clientX;
    this._lastCY = c.clientY;
    this._mouse("mousedown", x, y, { button: 0, buttons: 1 });
    this._touch("touchstart", x, y);
    this._pendingClick = setTimeout(() => {
      this._pendingClick = null;
      this._mouse("mouseup", x, y, { button: 0, buttons: 0 });
      this._mouse("click", x, y, { button: 0 });
      this._touch("touchend", x, y);
      this._tid++;
    }, 70);
  }

  cancelPendingClick() {
    if (this._pendingClick !== null) {
      clearTimeout(this._pendingClick);
      this._pendingClick = null;
    }
  }

  zoom(delta) {
    const c = this._c(0.5, 0.5);
    this.canvas.dispatchEvent(new WheelEvent("wheel", {
      bubbles: true, cancelable: true, view: window,
      ...c, deltaX: 0, deltaY: -delta * 300, deltaZ: 0, deltaMode: 0,
    }));
    this._simulatePinchZoom(delta);
  }

  _simulatePinchZoom(delta) {
    try {
      const spread = 0.15 + delta * 0.04;
      const c1 = this._c(0.5 - spread, 0.5);
      const c2 = this._c(0.5 + spread, 0.5);
      const t1 = new Touch({
        identifier: 100, target: this.canvas,
        clientX: c1.clientX, clientY: c1.clientY,
        pageX: c1.pageX, pageY: c1.pageY,
      });
      const t2 = new Touch({
        identifier: 101, target: this.canvas,
        clientX: c2.clientX, clientY: c2.clientY,
        pageX: c2.pageX, pageY: c2.pageY,
      });
      const all = [t1, t2];
      this.canvas.dispatchEvent(new TouchEvent("touchmove", {
        bubbles: true, cancelable: true, view: window,
        touches: all, targetTouches: all, changedTouches: all,
      }));
    } catch { /* Touch unavailable */ }
  }

  keyPress(key) {
    const o = {
      bubbles: true, cancelable: true, key,
      code: `Key${key.toUpperCase()}`,
      keyCode: key.toUpperCase().charCodeAt(0),
      which: key.toUpperCase().charCodeAt(0),
    };
    this.canvas.dispatchEvent(new KeyboardEvent("keydown", o));
    document.dispatchEvent(new KeyboardEvent("keydown", o));
    setTimeout(() => {
      this.canvas.dispatchEvent(new KeyboardEvent("keyup", o));
      document.dispatchEvent(new KeyboardEvent("keyup", o));
    }, 80);
  }
}
