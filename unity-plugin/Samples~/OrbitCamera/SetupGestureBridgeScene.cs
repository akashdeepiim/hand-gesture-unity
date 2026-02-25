using UnityEngine;

namespace GestureBridge.Samples
{
    /// <summary>
    /// Editor helper — add this to any GameObject, enter Play mode,
    /// and it will auto-create the GestureBridge + Camera Controller
    /// setup for you. Remove this script after the initial setup.
    /// </summary>
    public class SetupGestureBridgeScene : MonoBehaviour
    {
        void Awake()
        {
            if (GestureBridgeInput.Instance == null)
            {
                var bridgeGO = new GameObject("GestureBridge");
                bridgeGO.AddComponent<GestureBridgeInput>();
                Debug.Log("[GestureBridge] Created GestureBridge singleton.");
            }

            var cam = Camera.main;
            if (cam != null && cam.GetComponent<GestureCameraController>() == null)
            {
                cam.gameObject.AddComponent<GestureCameraController>();
                Debug.Log("[GestureBridge] Added GestureCameraController to Main Camera.");
            }

            if (cam != null && cam.GetComponent<GestureRaycaster>() == null)
            {
                cam.gameObject.AddComponent<GestureRaycaster>();
                Debug.Log("[GestureBridge] Added GestureRaycaster to Main Camera.");
            }

            Debug.Log("[GestureBridge] Setup complete. You can remove this script now.");
        }
    }
}
