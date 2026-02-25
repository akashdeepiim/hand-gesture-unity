# Unity Gesture Bridge

Hand gesture control plugin for Unity WebGL builds — powered by MediaPipe.

Two-part system:
1. **JavaScript plugin** (`src/plugin/`) — runs in the browser, detects hand gestures via webcam, and feeds them to Unity
2. **Unity C# plugin** (`unity-plugin/`) — receives gesture data inside Unity and drives camera orbit, zoom, click, etc.

## Supported Gestures

| Gesture | Action |
|---------|--------|
| **One Fist** | Rotate / orbit the camera |
| **Point** | Aim a virtual cursor |
| **Pinch** | Click / select at the cursor |
| **Two-Hand Pinch** | Zoom in and out |
| **Two Open Hands (spread/push)** | Explode / assemble |
| **Two Fists (hold 700 ms)** | Reset the view |

---

## Quick Start (Showcase Demo)

```bash
npm install
npm run dev      # → http://localhost:5174
```

The demo loads the Macmillan WebXR brain model and overlays gesture controls.
Click **Gesture** in the panel to start the webcam.

---

## Adding the Plugin to a Unity Project

### 1. Copy the Unity package

Copy the `unity-plugin/` folder into your Unity project's `Packages/` directory
(or import via the Package Manager → "Add package from disk" → select `unity-plugin/package.json`).

### 2. Scene setup

1. Create an empty GameObject named **GestureBridge**
2. Add `GestureBridge.cs` to it
3. Add `GestureCameraController.cs` to your **Main Camera**
4. Configure the camera controller's target, speed, and distance limits in the Inspector

### 3. Build for WebGL

Build your project as WebGL. The `GestureBridge.jslib` is automatically included.

### 4. Host page setup

In the HTML page that loads your WebGL build, add the gesture plugin:

```html
<!-- hidden video for webcam -->
<video id="camera-feed" autoplay playsinline muted style="display:none"></video>
<!-- overlay for hand skeleton -->
<canvas id="gesture-overlay" style="position:absolute;inset:0;pointer-events:none;z-index:2;display:none"></canvas>

<script type="module">
import { UnityGesturePlugin } from "./src/plugin/index.js";

// after createUnityInstance resolves:
const plugin = new UnityGesturePlugin({
  unityCanvas:   document.querySelector("#unity-canvas"),
  videoElement:  document.querySelector("#camera-feed"),
  overlayCanvas: document.querySelector("#gesture-overlay"),
  unityInstance, // from createUnityInstance()
});

await plugin.start();
</script>
```

---

## How It Works

```
Camera  →  HandTracker (MediaPipe)  →  GestureInterpreter
                                           │
              ┌────────────────────────────┤
              │                            │
    window.__gestureBridge_push()    InputSimulator
              │                       (Mouse / Touch /
       GestureBridge.jslib            Wheel / Keyboard
              │                       events on canvas)
       GestureBridge.cs
              │
    GestureCameraController.cs
              │
         Unity Camera
```

**Two parallel paths** ensure maximum compatibility:

- **jslib path** — gesture data is written directly into shared memory via the `.jslib` plugin. `GestureBridge.cs` reads it every frame and `GestureCameraController.cs` applies camera transforms. This is the reliable path for projects that include the Unity plugin.

- **DOM event path** — the `InputSimulator` dispatches synthetic `MouseEvent`, `TouchEvent`, and `WheelEvent` objects on the Unity canvas. Unity's Emscripten input layer picks them up as regular input. This path works with **any** Unity WebGL build — no C# changes needed — as long as the project already processes mouse/touch input.

---

## API Reference

### `UnityGesturePlugin`

```js
const plugin = new UnityGesturePlugin({
  unityCanvas,           // HTMLCanvasElement — the Unity WebGL canvas
  videoElement,          // HTMLVideoElement  — hidden <video> for camera
  overlayCanvas,         // HTMLCanvasElement — transparent overlay for hand skeleton
  unityInstance,         // Object (optional) — from createUnityInstance()
  onGesture(g) {},       // Function (optional) — called every frame
  onStateChange(s) {},   // Function (optional) — "starting" | "active" | "stopped" | "error"
});

await plugin.start();   // request camera, begin tracking
plugin.stop();          // stop camera & tracking
plugin.destroy();       // full cleanup
```

### Gesture interpretation object (`g`)

```js
{
  rotateDelta: { x, y },       // normalised orbit deltas
  zoomDelta: number,           // normalised zoom delta
  pointer: { active, x, y, click },
  resetTriggered: boolean,
  explodeTriggered: boolean,
  label: string,               // human-readable gesture name
  debugHands: [...]             // per-hand classification data
}
```

---

## Build for Production

```bash
npm run build    # → dist/
npm run preview  # preview the build
```

## Requirements

- Modern browser with WebGL 2 and `getUserMedia`
- Webcam access (requested on gesture mode start)
- Unity 2020.3+ for the C# plugin
