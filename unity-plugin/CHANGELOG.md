# Changelog

## [1.0.0] — 2026-02-25

### Added
- `GestureBridge` singleton — polls gesture data from the JS layer every frame.
- `GestureCameraController` — orbit camera driven by fist-drag and pinch-zoom.
- `GestureRaycaster` — raycasts from pointer position and fires Unity events on hit objects.
- `GestureBridge.jslib` — JavaScript native plugin bridging MediaPipe hand data into Unity.
- Full grab gesture support (pinch + hold to drag objects).
- C# events: `OnReset`, `OnExplode`, `OnGrabStart`, `OnGrabEnd`, `OnPointerClick`.
- UPM package structure — install via Git URL.
