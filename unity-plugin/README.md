# Gesture Bridge — Hand Gesture Control for Unity WebGL

A Unity plugin that adds real-time hand gesture control to any WebGL build. Uses MediaPipe hand tracking in the browser — no extra hardware required.

## Supported Gestures

| Gesture | Action |
|---------|--------|
| **Fist drag** | Orbit / rotate the camera |
| **Two-hand pinch** | Zoom in and out |
| **Point finger** | Aim a pointer at objects |
| **Quick pinch** | Click / select the pointed object |
| **Pinch + hold** | Grab and drag an object |
| **Two open hands apart** | Break apart / explode the model |
| **Two fists (hold 1 s)** | Reset the view |

## Requirements

- Unity **2020.3** or later
- **WebGL** build target
- The host web page must load the companion JavaScript library (`UnityGesturePlugin`)

---

## Installation

### Option A — Unity Package Manager (Git URL)

1. Open your Unity project.
2. Go to **Window → Package Manager**.
3. Click the **+** button (top-left) → **Add package from git URL…**
4. Paste:

```
https://github.com/akashdeepiim/hand-gesture-unity.git?path=unity-plugin
```

5. Click **Add**. Unity will download and import the package.

### Option B — Local folder

1. Clone or download this repository.
2. In Package Manager, click **+** → **Add package from disk…**
3. Navigate to the `unity-plugin` folder and select `package.json`.

### Option C — Copy into Assets

1. Copy the entire `unity-plugin` folder into your project's `Assets/` directory.
2. Rename it to something like `Assets/GestureBridge/`.
3. Unity will compile the scripts automatically.

---

## Quick Start (5 minutes)

### Step 1 — Add the GestureBridge singleton

Create an empty GameObject in your scene and name it `GestureBridge`. Add the component:

**Add Component → Gesture Bridge → Gesture Bridge**

This singleton persists across scene loads and receives gesture data from the browser every frame.

### Step 2 — Add the Camera Controller (optional)

Select your **Main Camera** and add:

**Add Component → Gesture Bridge → Gesture Camera Controller**

Configure the inspector:
- **Target** — the Transform to orbit around (leave empty to use the default position).
- **Rotate Speed** — sensitivity of fist-drag rotation (default: 3.5).
- **Zoom Speed** — sensitivity of pinch zoom (default: 5).
- **Min / Max Distance** — zoom limits.
- **Default Position / Target** — where the camera resets to on the two-fist gesture.

### Step 3 — Add the Raycaster (optional)

On the same camera, add:

**Add Component → Gesture Bridge → Gesture Raycaster**

This component raycasts from the gesture pointer into the scene. Use the Inspector events:
- **OnHoverEnter(GameObject)** — fired when the pointer enters an object.
- **OnHoverExit(GameObject)** — fired when the pointer leaves an object.
- **OnClick(GameObject, Vector3)** — fired on pinch-click, with the hit object and world point.

### Step 4 — Build for WebGL

1. **File → Build Settings → WebGL → Switch Platform**.
2. Build your project.
3. Host the output folder on a web server (gesture tracking requires HTTPS for camera access).
4. Load the companion JavaScript in your `index.html` (see [Host Page Setup](#host-page-setup) below).

---

## Host Page Setup

The JavaScript side handles webcam access, MediaPipe hand detection, and gesture classification. It communicates with Unity through the `.jslib` plugin included in this package.

### Minimal index.html

After building your Unity WebGL project, add the gesture script to the generated `index.html`:

```html
<!-- After the Unity loader script, add: -->
<script type="module">
  import { UnityGesturePlugin } from "./gesture-plugin/index.js";

  // Wait for Unity to finish loading
  window.addEventListener("unity-ready", (e) => {
    const plugin = new UnityGesturePlugin({
      unityCanvas:   document.querySelector("#unity-canvas"),
      videoElement:  document.querySelector("#gesture-video"),   // small <video> for webcam preview
      overlayCanvas: document.querySelector("#gesture-overlay"), // <canvas> for hand skeleton overlay
      unityInstance: e.detail,
    });
    plugin.start();
  });
</script>
```

You need to host the `src/plugin/` folder (or a bundled version) alongside your Unity build. The plugin requires these npm dependencies at build time:

```
@mediapipe/tasks-vision
```

### Signal Unity-Ready

In your `index.html`, fire a custom event after `createUnityInstance` resolves:

```javascript
createUnityInstance(canvas, config, onProgress)
  .then((instance) => {
    window.dispatchEvent(
      new CustomEvent("unity-ready", { detail: instance })
    );
  });
```

---

## Using Gesture Data in Your Own Scripts

You don't have to use the included camera controller or raycaster. You can read gesture data directly:

```csharp
using GestureBridge;
using UnityEngine;

public class MyGestureHandler : MonoBehaviour
{
    void Update()
    {
        var g = GestureBridgeInput.Instance;
        if (g == null || g.HandCount == 0) return;

        // Rotation delta from fist drag (normalised)
        float rx = g.RotateDeltaX;
        float ry = g.RotateDeltaY;

        // Zoom delta from two-hand pinch
        float zoom = g.ZoomDelta;

        // Pointer position (0-1 viewport coordinates)
        if (g.PointerActive)
        {
            Vector2 ptr = new Vector2(g.PointerX, g.PointerY);
            // Use ptr for UI highlighting, raycasting, etc.
        }

        // One-shot click
        if (g.PointerClick)
            Debug.Log("Pinch click!");

        // Grab gesture (pinch + hold drag)
        if (g.GrabActive)
            Debug.Log($"Grabbing at ({g.GrabX:F2}, {g.GrabY:F2})");

        // Reset progress (0 to 1 as user holds two fists)
        if (g.ResetProgress > 0)
            Debug.Log($"Reset progress: {g.ResetProgress:P0}");
    }
}
```

### Using C# Events

```csharp
using GestureBridge;
using UnityEngine;

public class MyEventHandler : MonoBehaviour
{
    void OnEnable()
    {
        var g = GestureBridgeInput.Instance;
        if (g == null) return;

        g.OnReset        += HandleReset;
        g.OnExplode      += HandleExplode;
        g.OnPointerClick += HandleClick;
        g.OnGrabStart    += HandleGrabStart;
        g.OnGrabMove     += HandleGrabMove;
        g.OnGrabEnd      += HandleGrabEnd;
    }

    void OnDisable()
    {
        var g = GestureBridgeInput.Instance;
        if (g == null) return;

        g.OnReset        -= HandleReset;
        g.OnExplode      -= HandleExplode;
        g.OnPointerClick -= HandleClick;
        g.OnGrabStart    -= HandleGrabStart;
        g.OnGrabMove     -= HandleGrabMove;
        g.OnGrabEnd      -= HandleGrabEnd;
    }

    void HandleReset()            => Debug.Log("View reset!");
    void HandleExplode()          => Debug.Log("Explode / break apart!");
    void HandleClick(float x, float y)  => Debug.Log($"Click at ({x:F2}, {y:F2})");
    void HandleGrabStart(float x, float y) => Debug.Log($"Grab started at ({x:F2}, {y:F2})");
    void HandleGrabMove(float x, float y)  => Debug.Log($"Grabbing at ({x:F2}, {y:F2})");
    void HandleGrabEnd()          => Debug.Log("Grab ended");
}
```

---

## Package Structure

```
unity-plugin/
├── package.json                     # UPM package manifest
├── CHANGELOG.md
├── README.md                        # This file
├── Plugins/
│   └── GestureBridge.jslib          # JS native plugin (auto-included in WebGL builds)
├── Runtime/
│   ├── GestureBridge.Runtime.asmdef # Assembly definition
│   ├── GestureBridge.cs             # Core singleton — polls gesture data
│   ├── GestureCameraController.cs   # Orbit camera driven by gestures
│   └── GestureRaycaster.cs          # Pointer raycast + click events
└── Samples~/
    └── OrbitCamera/
        └── SetupGestureBridgeScene.cs  # Auto-setup helper
```

---

## API Reference

### GestureBridgeInput (singleton)

| Property | Type | Description |
|----------|------|-------------|
| `RotateDeltaX` | `float` | Fist-drag horizontal delta (−1 to 1) |
| `RotateDeltaY` | `float` | Fist-drag vertical delta (−1 to 1) |
| `ZoomDelta` | `float` | Two-hand pinch zoom delta |
| `PointerActive` | `bool` | True when a pointing finger is detected |
| `PointerX` | `float` | Pointer X in viewport coords (0–1) |
| `PointerY` | `float` | Pointer Y in viewport coords (0–1) |
| `PointerClick` | `bool` | True for one frame on pinch-click |
| `GrabActive` | `bool` | True while pinch-hold grab is active |
| `GrabX` | `float` | Grab X in viewport coords (0–1) |
| `GrabY` | `float` | Grab Y in viewport coords (0–1) |
| `ResetTriggered` | `bool` | True for one frame when reset fires |
| `ResetProgress` | `float` | 0–1 progress toward reset threshold |
| `ExplodeTriggered` | `bool` | True for one frame on break-apart |
| `HandCount` | `int` | Number of tracked hands (0, 1, or 2) |

| Event | Signature | When |
|-------|-----------|------|
| `OnReset` | `Action` | Two-fist hold completes |
| `OnExplode` | `Action` | Two open hands spread apart |
| `OnPointerClick` | `Action<float, float>` | Pinch-click (viewport x, y) |
| `OnGrabStart` | `Action<float, float>` | Grab begins (viewport x, y) |
| `OnGrabMove` | `Action<float, float>` | Each frame during grab |
| `OnGrabEnd` | `Action` | Grab releases |

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| No gesture data in editor | The `.jslib` only runs in WebGL builds. Test in a browser. |
| Camera not moving | Ensure `GestureBridgeInput` is in the scene and the JS plugin is loaded. |
| Pointer click not working | Make sure colliders exist on your objects and the raycaster's layer mask includes them. |
| HTTPS required | Browsers require HTTPS for camera access. Use `vite --host` with `@vitejs/plugin-basic-ssl` during development. |
| Gestures not detected | Check that the webcam preview (`<video>` element) is visible and streaming. |

---

## License

MIT
