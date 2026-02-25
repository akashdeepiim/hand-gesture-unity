using UnityEngine;
using UnityEngine.Events;

namespace GestureBridge
{
    /// <summary>
    /// Raycasts from the gesture pointer position into the scene each frame.
    /// When the pointer hovers over an object, <see cref="OnHoverEnter"/>
    /// fires. When a pinch-click occurs on a hit object,
    /// <see cref="OnClick"/> fires with the hit <see cref="GameObject"/>.
    ///
    /// Attach to the same <see cref="Camera"/> that renders the scene,
    /// or assign <see cref="raycastCamera"/> explicitly.
    /// </summary>
    [AddComponentMenu("Gesture Bridge/Gesture Raycaster")]
    public class GestureRaycaster : MonoBehaviour
    {
        [Header("Camera")]
        [Tooltip("Camera used for viewport-to-ray conversion. Auto-detects if null.")]
        public Camera raycastCamera;

        [Header("Raycast")]
        [Tooltip("Maximum raycast distance.")]
        public float maxDistance = 100f;
        [Tooltip("Layers to include in raycasts.")]
        public LayerMask layerMask = ~0;

        [Header("Highlight")]
        [Tooltip("If true, sets a '_Highlighted' shader keyword on hovered objects.")]
        public bool enableHighlight = false;
        [Tooltip("Outline color applied when hovering (requires a compatible shader).")]
        public Color highlightColor = new Color(0.23f, 0.51f, 0.96f, 1f);

        [Header("Events")]
        public UnityEvent<GameObject> OnHoverEnter;
        public UnityEvent<GameObject> OnHoverExit;
        public UnityEvent<GameObject, Vector3> OnClick;

        private GameObject _currentHover;
        private MaterialPropertyBlock _propBlock;
        private static readonly int HighlightColorID = Shader.PropertyToID("_HighlightColor");

        void Awake()
        {
            if (raycastCamera == null)
                raycastCamera = GetComponent<Camera>() ?? Camera.main;

            _propBlock = new MaterialPropertyBlock();
        }

        void Update()
        {
            var bridge = GestureBridgeInput.Instance;
            if (bridge == null || raycastCamera == null) return;

            if (!bridge.PointerActive)
            {
                ClearHover();
                return;
            }

            Vector3 viewportPoint = new Vector3(bridge.PointerX, 1f - bridge.PointerY, 0f);
            Ray ray = raycastCamera.ViewportPointToRay(viewportPoint);

            if (Physics.Raycast(ray, out RaycastHit hit, maxDistance, layerMask))
            {
                GameObject hitObj = hit.collider.gameObject;

                if (hitObj != _currentHover)
                {
                    ClearHover();
                    _currentHover = hitObj;
                    OnHoverEnter?.Invoke(hitObj);

                    if (enableHighlight)
                        ApplyHighlight(hitObj, true);
                }

                if (bridge.PointerClick)
                    OnClick?.Invoke(hitObj, hit.point);
            }
            else
            {
                ClearHover();
            }
        }

        private void ClearHover()
        {
            if (_currentHover == null) return;

            if (enableHighlight)
                ApplyHighlight(_currentHover, false);

            OnHoverExit?.Invoke(_currentHover);
            _currentHover = null;
        }

        private void ApplyHighlight(GameObject go, bool on)
        {
            var renderer = go.GetComponent<Renderer>();
            if (renderer == null) return;

            if (on)
            {
                renderer.GetPropertyBlock(_propBlock);
                _propBlock.SetColor(HighlightColorID, highlightColor);
                renderer.SetPropertyBlock(_propBlock);
            }
            else
            {
                renderer.SetPropertyBlock(null);
            }
        }
    }
}
