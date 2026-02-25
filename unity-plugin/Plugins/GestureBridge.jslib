/*
 * GestureBridge.jslib  —  Unity WebGL ⟷ JavaScript native plugin
 *
 * Loaded automatically by a Unity WebGL build when GestureBridge.cs
 * calls [DllImport("__Internal")].
 *
 * Data flow:
 *   1. The host page runs UnityGesturePlugin (MediaPipe hand tracking).
 *   2. Every frame the plugin calls  window.__gestureBridge_push(data).
 *   3. This jslib stores that data in GestureBridgeState.
 *   4. C# polls the getters below via P/Invoke each Update().
 */
var GestureBridgeLib = {

    $GestureBridgeState: {
        rotateDeltaX: 0,
        rotateDeltaY: 0,
        zoomDelta: 0,
        pointerActive: false,
        pointerX: 0.5,
        pointerY: 0.5,
        pointerClick: false,
        grabActive: false,
        grabX: 0.5,
        grabY: 0.5,
        resetTriggered: false,
        explodeTriggered: false,
        resetProgress: 0,
        handCount: 0,
        label: ""
    },

    GestureBridge_Init: function () {
        window.__gestureBridge = GestureBridgeState;

        window.__gestureBridge_push = function (data) {
            GestureBridgeState.rotateDeltaX    = data.rotateDelta.x;
            GestureBridgeState.rotateDeltaY    = data.rotateDelta.y;
            GestureBridgeState.zoomDelta       = data.zoomDelta;
            GestureBridgeState.pointerActive   = data.pointer.active;
            GestureBridgeState.pointerX        = data.pointer.x;
            GestureBridgeState.pointerY        = data.pointer.y;
            GestureBridgeState.pointerClick    = data.pointer.click;
            GestureBridgeState.grabActive      = data.grab ? data.grab.active : false;
            GestureBridgeState.grabX           = data.grab ? data.grab.x : 0.5;
            GestureBridgeState.grabY           = data.grab ? data.grab.y : 0.5;
            GestureBridgeState.resetTriggered  = data.resetTriggered;
            GestureBridgeState.explodeTriggered = data.explodeTriggered;
            GestureBridgeState.resetProgress   = data.resetProgress || 0;
            GestureBridgeState.handCount       = (data.debugHands || []).length;
            GestureBridgeState.label           = data.label || "";
        };

        console.log("[GestureBridge] Initialised — waiting for gesture data");
    },

    /* ——— Continuous values (polled every frame) ——— */

    GestureBridge_GetRotateDeltaX:     function () { return GestureBridgeState.rotateDeltaX; },
    GestureBridge_GetRotateDeltaY:     function () { return GestureBridgeState.rotateDeltaY; },
    GestureBridge_GetZoomDelta:        function () { return GestureBridgeState.zoomDelta; },

    GestureBridge_GetPointerActive:    function () { return GestureBridgeState.pointerActive ? 1 : 0; },
    GestureBridge_GetPointerX:         function () { return GestureBridgeState.pointerX; },
    GestureBridge_GetPointerY:         function () { return GestureBridgeState.pointerY; },
    GestureBridge_GetPointerClick:     function () { return GestureBridgeState.pointerClick ? 1 : 0; },

    GestureBridge_GetGrabActive:       function () { return GestureBridgeState.grabActive ? 1 : 0; },
    GestureBridge_GetGrabX:            function () { return GestureBridgeState.grabX; },
    GestureBridge_GetGrabY:            function () { return GestureBridgeState.grabY; },

    GestureBridge_GetResetTriggered:   function () { return GestureBridgeState.resetTriggered ? 1 : 0; },
    GestureBridge_GetExplodeTriggered: function () { return GestureBridgeState.explodeTriggered ? 1 : 0; },
    GestureBridge_GetResetProgress:    function () { return GestureBridgeState.resetProgress; },
    GestureBridge_GetHandCount:        function () { return GestureBridgeState.handCount; },

    /* ——— Clear one-shot triggers after C# reads them ——— */

    GestureBridge_ClearTriggers: function () {
        GestureBridgeState.pointerClick     = false;
        GestureBridgeState.resetTriggered   = false;
        GestureBridgeState.explodeTriggered = false;
    }
};

autoAddDeps(GestureBridgeLib, '$GestureBridgeState');
mergeInto(LibraryManager.library, GestureBridgeLib);
