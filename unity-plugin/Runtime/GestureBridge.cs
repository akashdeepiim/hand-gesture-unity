using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace GestureBridge
{
    /// <summary>
    /// Singleton that receives real-time hand-gesture data from the JavaScript
    /// <c>UnityGesturePlugin</c> running in the host page.
    ///
    /// <b>Usage:</b> Drop this on any GameObject in your scene. Other scripts
    /// can read <c>GestureBridge.Instance</c> properties or subscribe to the
    /// C# events (<see cref="OnReset"/>, <see cref="OnExplode"/>, etc.).
    ///
    /// <b>Data flow:</b>
    /// <list type="number">
    ///   <item>MediaPipe detects hands in the browser webcam feed.</item>
    ///   <item>The JS plugin classifies gestures and writes data to
    ///         <c>window.__gestureBridge</c>.</item>
    ///   <item>The <c>.jslib</c> native plugin exposes that data via P/Invoke.</item>
    ///   <item>This MonoBehaviour polls it every <c>Update()</c> and fires events.</item>
    /// </list>
    /// </summary>
    [AddComponentMenu("Gesture Bridge/Gesture Bridge")]
    [HelpURL("https://github.com/akashdeepiim/hand-gesture-unity")]
    public class GestureBridgeInput : MonoBehaviour
    {
        // ──────────────────── Singleton ────────────────────

        public static GestureBridgeInput Instance { get; private set; }

        // ──────────────────── Gesture State ────────────────

        /// <summary>Fist-drag rotation delta (normalised, −1…1).</summary>
        public float RotateDeltaX { get; private set; }
        public float RotateDeltaY { get; private set; }

        /// <summary>Two-hand pinch zoom delta (positive = zoom in).</summary>
        public float ZoomDelta { get; private set; }

        /// <summary>Point-finger pointer position (0…1 viewport coords).</summary>
        public bool  PointerActive { get; private set; }
        public float PointerX      { get; private set; }
        public float PointerY      { get; private set; }

        /// <summary>True for exactly one frame when a pinch-click occurs.</summary>
        public bool PointerClick { get; private set; }

        /// <summary>Grab gesture (pinch + hold). When active, x/y track the hand.</summary>
        public bool  GrabActive { get; private set; }
        public float GrabX      { get; private set; }
        public float GrabY      { get; private set; }

        /// <summary>True for exactly one frame when two fists are held for 1 s.</summary>
        public bool ResetTriggered { get; private set; }

        /// <summary>0→1 progress toward the reset hold threshold.</summary>
        public float ResetProgress { get; private set; }

        /// <summary>True for one frame when two open hands spread apart.</summary>
        public bool ExplodeTriggered { get; private set; }

        /// <summary>How many hands are currently tracked (0, 1, or 2).</summary>
        public int HandCount { get; private set; }

        // ──────────────────── Events ───────────────────────

        /// <summary>Fired once when the two-fist reset gesture completes.</summary>
        public event Action OnReset;

        /// <summary>Fired once when the two-open-hand explode gesture triggers.</summary>
        public event Action OnExplode;

        /// <summary>Fired once when a pinch-click occurs. Args: viewport x, y.</summary>
        public event Action<float, float> OnPointerClick;

        /// <summary>Fired when a grab begins. Args: viewport x, y.</summary>
        public event Action<float, float> OnGrabStart;

        /// <summary>Fired each frame while grabbing. Args: viewport x, y.</summary>
        public event Action<float, float> OnGrabMove;

        /// <summary>Fired once when the grab ends.</summary>
        public event Action OnGrabEnd;

        // ──────────────────── Private ──────────────────────

        private bool _wasGrabbing;

        // ──────────────────── P/Invoke ─────────────────────

#if UNITY_WEBGL && !UNITY_EDITOR
        [DllImport("__Internal")] private static extern void  GestureBridge_Init();
        [DllImport("__Internal")] private static extern float GestureBridge_GetRotateDeltaX();
        [DllImport("__Internal")] private static extern float GestureBridge_GetRotateDeltaY();
        [DllImport("__Internal")] private static extern float GestureBridge_GetZoomDelta();
        [DllImport("__Internal")] private static extern int   GestureBridge_GetPointerActive();
        [DllImport("__Internal")] private static extern float GestureBridge_GetPointerX();
        [DllImport("__Internal")] private static extern float GestureBridge_GetPointerY();
        [DllImport("__Internal")] private static extern int   GestureBridge_GetPointerClick();
        [DllImport("__Internal")] private static extern int   GestureBridge_GetGrabActive();
        [DllImport("__Internal")] private static extern float GestureBridge_GetGrabX();
        [DllImport("__Internal")] private static extern float GestureBridge_GetGrabY();
        [DllImport("__Internal")] private static extern int   GestureBridge_GetResetTriggered();
        [DllImport("__Internal")] private static extern int   GestureBridge_GetExplodeTriggered();
        [DllImport("__Internal")] private static extern float GestureBridge_GetResetProgress();
        [DllImport("__Internal")] private static extern int   GestureBridge_GetHandCount();
        [DllImport("__Internal")] private static extern void  GestureBridge_ClearTriggers();
#endif

        // ──────────────────── Lifecycle ────────────────────

        void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(gameObject);
                return;
            }
            Instance = this;
            DontDestroyOnLoad(gameObject);

#if UNITY_WEBGL && !UNITY_EDITOR
            GestureBridge_Init();
#endif
        }

        void Update()
        {
#if UNITY_WEBGL && !UNITY_EDITOR
            RotateDeltaX     = GestureBridge_GetRotateDeltaX();
            RotateDeltaY     = GestureBridge_GetRotateDeltaY();
            ZoomDelta        = GestureBridge_GetZoomDelta();
            PointerActive    = GestureBridge_GetPointerActive() != 0;
            PointerX         = GestureBridge_GetPointerX();
            PointerY         = GestureBridge_GetPointerY();
            PointerClick     = GestureBridge_GetPointerClick() != 0;
            GrabActive       = GestureBridge_GetGrabActive() != 0;
            GrabX            = GestureBridge_GetGrabX();
            GrabY            = GestureBridge_GetGrabY();
            ResetTriggered   = GestureBridge_GetResetTriggered() != 0;
            ResetProgress    = GestureBridge_GetResetProgress();
            ExplodeTriggered = GestureBridge_GetExplodeTriggered() != 0;
            HandCount        = GestureBridge_GetHandCount();
            GestureBridge_ClearTriggers();
#endif

            FireEvents();
        }

        private void FireEvents()
        {
            if (ResetTriggered)   OnReset?.Invoke();
            if (ExplodeTriggered) OnExplode?.Invoke();

            if (PointerClick)
                OnPointerClick?.Invoke(PointerX, PointerY);

            if (GrabActive && !_wasGrabbing)
                OnGrabStart?.Invoke(GrabX, GrabY);
            else if (GrabActive && _wasGrabbing)
                OnGrabMove?.Invoke(GrabX, GrabY);
            else if (!GrabActive && _wasGrabbing)
                OnGrabEnd?.Invoke();

            _wasGrabbing = GrabActive;
        }

        void OnDestroy()
        {
            if (Instance == this) Instance = null;
        }

        // ──────────── SendMessage Fallback Targets ─────────

        public void ResetModel(string _)  { ResetTriggered = true; }
        public void BreakModel(string _)  { ExplodeTriggered = true; }
        public void OnGestureReset(string _)   { ResetTriggered = true; }
        public void OnGestureExplode(string _) { ExplodeTriggered = true; }
    }
}
