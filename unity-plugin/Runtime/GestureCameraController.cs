using UnityEngine;

namespace GestureBridge
{
    /// <summary>
    /// Orbit camera controller driven by hand gestures.
    /// Attach to a GameObject with a <see cref="Camera"/> component.
    ///
    /// <b>Controls:</b>
    /// <list type="bullet">
    ///   <item><b>Fist drag</b> — orbit around the target.</item>
    ///   <item><b>Two-hand pinch</b> — zoom in / out.</item>
    ///   <item><b>Two fists (1 s)</b> — reset to default view.</item>
    /// </list>
    /// </summary>
    [AddComponentMenu("Gesture Bridge/Gesture Camera Controller")]
    [RequireComponent(typeof(Camera))]
    public class GestureCameraController : MonoBehaviour
    {
        [Header("Target")]
        [Tooltip("Transform to orbit around. Falls back to Default Target if null.")]
        public Transform target;

        [Header("Orbit")]
        [Tooltip("Multiplier for fist-drag rotation speed.")]
        public float rotateSpeed = 3.5f;
        [Range(1f, 89f)]
        public float minPolarAngle = 10f;
        [Range(91f, 179f)]
        public float maxPolarAngle = 170f;

        [Header("Zoom")]
        [Tooltip("Multiplier for two-hand pinch zoom speed.")]
        public float zoomSpeed = 5f;
        public float minDistance = 1.5f;
        public float maxDistance = 20f;

        [Header("Smoothing")]
        [Tooltip("Higher = snappier camera movement. 0 = no smoothing.")]
        [Range(1f, 30f)]
        public float smoothSpeed = 10f;

        [Header("Defaults (used on reset)")]
        public Vector3 defaultPosition = new Vector3(0, 3.4f, 7.6f);
        public Vector3 defaultTarget   = new Vector3(0, 1f, 0);

        private float   _azimuth;
        private float   _polar;
        private float   _distance;
        private Vector3 _targetPos;
        private bool    _subscribedToReset;

        void Start()
        {
            _targetPos = target != null ? target.position : defaultTarget;
            InitOrbitFromPosition(transform.position);
        }

        void OnDisable()
        {
            if (_subscribedToReset && GestureBridgeInput.Instance != null)
            {
                GestureBridgeInput.Instance.OnReset -= HandleReset;
                _subscribedToReset = false;
            }
        }

        void LateUpdate()
        {
            TrySubscribeToReset();

            var bridge = GestureBridgeInput.Instance;
            if (bridge == null || bridge.HandCount == 0) return;

            float dx = bridge.RotateDeltaX * rotateSpeed * 100f;
            float dy = bridge.RotateDeltaY * rotateSpeed * 100f;

            if (Mathf.Abs(dx) > 0.01f || Mathf.Abs(dy) > 0.01f)
            {
                _azimuth += dx;
                _polar = Mathf.Clamp(_polar + dy, minPolarAngle, maxPolarAngle);
            }

            if (Mathf.Abs(bridge.ZoomDelta) > 0.001f)
            {
                _distance = Mathf.Clamp(
                    _distance - bridge.ZoomDelta * zoomSpeed,
                    minDistance, maxDistance);
            }

            ApplyOrbit();
        }

        private void TrySubscribeToReset()
        {
            if (_subscribedToReset || GestureBridgeInput.Instance == null) return;
            GestureBridgeInput.Instance.OnReset += HandleReset;
            _subscribedToReset = true;
        }

        private void HandleReset()
        {
            _targetPos = target != null ? target.position : defaultTarget;
            InitOrbitFromPosition(defaultPosition);
            transform.position = defaultPosition;
            transform.LookAt(_targetPos);
        }

        private void InitOrbitFromPosition(Vector3 pos)
        {
            Vector3 offset = pos - _targetPos;
            _distance = Mathf.Max(offset.magnitude, 0.01f);
            _azimuth  = Mathf.Atan2(offset.x, offset.z) * Mathf.Rad2Deg;
            _polar    = Mathf.Acos(Mathf.Clamp(offset.y / _distance, -1f, 1f)) * Mathf.Rad2Deg;
        }

        private void ApplyOrbit()
        {
            float polarRad   = _polar   * Mathf.Deg2Rad;
            float azimuthRad = _azimuth * Mathf.Deg2Rad;

            Vector3 desired = _targetPos + new Vector3(
                _distance * Mathf.Sin(polarRad) * Mathf.Sin(azimuthRad),
                _distance * Mathf.Cos(polarRad),
                _distance * Mathf.Sin(polarRad) * Mathf.Cos(azimuthRad));

            float t = smoothSpeed > 0 ? Time.deltaTime * smoothSpeed : 1f;
            transform.position = Vector3.Lerp(transform.position, desired, t);
            transform.LookAt(_targetPos);
        }
    }
}
