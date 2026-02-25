/**
 * Gesture control layer — loaded as ES module AFTER Unity boots.
 * Creates all DOM elements dynamically so the original Unity page
 * is never touched. The overlay canvas is hidden by default and only
 * shown when gesture mode is active, ensuring zero interference with
 * native mouse/touch/AR/VR interactions.
 *
 * Includes pseudo-AR fallback: on devices without WebXR AR (iOS, desktop)
 * the back camera is shown behind a semi-transparent Unity canvas.
 */
import { UnityGesturePlugin } from "./plugin/index.js";

let gesturePlugin = null;
let mode = "mouse";
let pseudoARActive = false;
let arCameraStream = null;
let els = {};

// ─────────── Inject CSS ───────────

function injectStyles() {
  const s = document.createElement("style");
  s.textContent = `
    #g-overlay {
      position:fixed;inset:0;width:100%;height:100%;
      pointer-events:none;z-index:10;
      display:none;
    }
    #g-overlay.on { display:block; }
    #g-video {
      position:fixed;bottom:50px;left:14px;z-index:20;
      width:160px;height:120px;border-radius:10px;
      border:1px solid rgba(100,140,220,.15);
      object-fit:cover;background:#111;
      transform:scaleX(-1);pointer-events:none;
      opacity:0;transition:opacity .3s;
    }
    #g-video.on { opacity:1;pointer-events:auto; }
    #g-dot {
      position:fixed;z-index:30;width:18px;height:18px;
      border-radius:50%;pointer-events:none;
      background:radial-gradient(circle,#fff 30%,#3b82f6 100%);
      box-shadow:0 0 12px rgba(59,130,246,.5),0 0 4px #fff;
      transform:translate(-50%,-50%);opacity:0;
      transition:opacity .12s;
    }
    #g-dot.on { opacity:1; }
    #g-fab {
      position:fixed;top:10px;right:10px;z-index:60;
      width:44px;height:44px;border-radius:50%;
      border:1px solid rgba(100,140,220,.15);
      background:rgba(12,16,28,.88);color:#3b82f6;
      display:flex;align-items:center;justify-content:center;
      cursor:pointer;font-size:22px;
      backdrop-filter:blur(12px);box-shadow:0 4px 16px rgba(0,0,0,.4);
      -webkit-tap-highlight-color:transparent;
      touch-action:manipulation;
    }
    #g-panel {
      position:fixed;top:10px;right:10px;z-index:61;
      width:240px;padding:14px;border-radius:12px;
      background:rgba(12,16,28,.92);border:1px solid rgba(100,140,220,.12);
      backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);
      color:#e4ecf7;
      font-family:Inter,system-ui,-apple-system,sans-serif;font-size:13px;
      box-shadow:0 8px 32px rgba(0,0,0,.55);
      display:none;flex-direction:column;gap:12px;
      user-select:none;-webkit-user-select:none;
      max-height:calc(100vh - 70px);overflow-y:auto;
      -webkit-overflow-scrolling:touch;
    }
    #g-panel.open { display:flex; }
    .gp-row { display:flex;gap:5px; }
    .gp-btn {
      flex:1;padding:10px 0;border-radius:8px;
      border:1px solid rgba(100,140,220,.12);background:transparent;
      color:#8899b4;font:600 13px/1 Inter,system-ui,sans-serif;
      cursor:pointer;transition:all .2s;
      -webkit-tap-highlight-color:transparent;
      touch-action:manipulation;
    }
    .gp-btn:hover { border-color:#3b82f6;color:#e4ecf7; }
    .gp-btn.on { background:#3b82f6;border-color:#3b82f6;color:#fff;box-shadow:0 0 10px rgba(59,130,246,.35); }
    .gp-status { display:none; }
    .gp-status.on { display:block; }
    .gp-label {
      padding:6px 10px;border-radius:7px;font-weight:600;
      background:rgba(25,32,52,.9);min-height:30px;
      display:flex;align-items:center;
    }
    .gp-dot {
      display:inline-block;width:8px;height:8px;border-radius:50%;
      background:#8899b4;margin-right:8px;vertical-align:middle;
    }
    .gp-dot.on { background:#22c55e;box-shadow:0 0 6px rgba(34,197,94,.5); }
    .gp-dot.warn { background:#f59e0b; }
    .gp-guide { list-style:none;margin:0;padding:0; }
    .gp-guide li {
      display:flex;justify-content:space-between;padding:5px 8px;
      border-radius:5px;background:rgba(25,32,52,.9);margin-bottom:4px;
      font-size:12px;
    }
    .gp-guide span { color:#8899b4; }
    .gp-close {
      float:right;background:none;border:none;color:#8899b4;
      cursor:pointer;font-size:17px;padding:2px 6px;
      border-radius:4px;
      -webkit-tap-highlight-color:transparent;
    }
    .gp-close:hover { color:#e4ecf7;background:rgba(255,255,255,.08); }
    .gp-hdr { display:flex;align-items:center;gap:6px; }
    .gp-hdr b { color:#3b82f6;font-size:16px; }
    .gp-hdr span { font-weight:600; }
    #g-toast {
      position:fixed;top:12px;left:50%;transform:translateX(-50%);
      z-index:200;display:flex;flex-direction:column;align-items:center;
      gap:6px;pointer-events:none;
    }
    .g-t {
      padding:8px 18px;border-radius:20px;
      font:500 13px/1 Inter,system-ui,sans-serif;
      color:#e4ecf7;background:rgba(20,26,44,.92);
      border:1px solid rgba(100,140,220,.12);
      backdrop-filter:blur(10px);animation:gti .3s;
      pointer-events:auto;
    }
    .g-t.out { animation:gto .3s forwards; }
    @keyframes gti { from { opacity:0;transform:translateY(-10px); } }
    @keyframes gto { to { opacity:0;transform:translateY(-8px); } }
    #g-ar-info {
      position:fixed;bottom:50px;left:50%;transform:translateX(-50%);
      z-index:100;padding:10px 22px;border-radius:20px;
      font:500 13px/1.3 Inter,system-ui,sans-serif;
      color:#e4ecf7;background:rgba(20,26,44,.92);
      border:1px solid rgba(100,140,220,.12);
      backdrop-filter:blur(10px);text-align:center;
      display:none;pointer-events:none;
    }
    #g-ar-info.on { display:block; }
    #enterar {
      position:fixed;bottom:14px;left:50%;transform:translateX(-50%);
      z-index:60;padding:10px 28px;border-radius:24px;
      border:1px solid rgba(100,140,220,.2);
      background:rgba(12,16,28,.88);color:#3b82f6;
      font:600 14px/1 Inter,system-ui,sans-serif;
      cursor:pointer;
      backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);
      box-shadow:0 4px 16px rgba(0,0,0,.4);
      -webkit-tap-highlight-color:transparent;
      touch-action:manipulation;
      transition:all .2s;
      letter-spacing:.02em;
    }
    #enterar:hover { background:rgba(59,130,246,.15);border-color:#3b82f6; }
    #enterar:active { transform:translateX(-50%) scale(.96); }
    body.pseudo-ar #enterar { display:none; }
    #g-ar-camera {
      position:fixed;inset:0;width:100vw;height:100vh;
      object-fit:cover;z-index:0;display:none;background:#000;
    }
    body.pseudo-ar { background:transparent !important; }
    body.pseudo-ar #g-ar-camera { display:block; }
    body.pseudo-ar #unity-container {
      background:transparent !important;
      position:relative;z-index:1;
    }
    body.pseudo-ar #unity-canvas-container { background:transparent !important; }
    body.pseudo-ar #unity-canvas {
      background:transparent !important;
      mix-blend-mode:screen;
    }
    #unity-footer { display:none !important; }
    #g-ar-exit {
      position:fixed;top:12px;left:12px;z-index:100;
      padding:8px 18px;border-radius:20px;
      border:1px solid rgba(255,100,100,.3);
      background:rgba(200,30,30,.85);color:#fff;
      font:600 13px/1 Inter,system-ui,sans-serif;
      cursor:pointer;display:none;
      backdrop-filter:blur(10px);
      -webkit-tap-highlight-color:transparent;
      touch-action:manipulation;
    }
    body.pseudo-ar #g-ar-exit { display:block; }
    @media(max-width:700px){
      #g-panel { width:calc(100vw - 24px);top:auto;bottom:46px;right:12px; }
      #g-fab { top:auto;bottom:4px;right:12px; }
      #g-video { width:100px;height:75px;bottom:46px;left:8px; }
    }
  `;
  document.head.appendChild(s);
}

// ─────────── Create DOM ───────────

function createGestureDOM() {
  const canvas = document.querySelector("#unity-canvas");

  const overlay = document.createElement("canvas");
  overlay.id = "g-overlay";
  document.body.appendChild(overlay);

  const video = document.createElement("video");
  video.id = "g-video";
  video.autoplay = true;
  video.playsInline = true;
  video.muted = true;
  video.setAttribute("playsinline", "");
  video.setAttribute("webkit-playsinline", "");
  document.body.appendChild(video);

  const dot = document.createElement("div");
  dot.id = "g-dot";
  document.body.appendChild(dot);

  const fab = document.createElement("button");
  fab.id = "g-fab";
  fab.innerHTML = "&#9995;";
  fab.title = "Gesture Controls";
  document.body.appendChild(fab);

  const panel = document.createElement("div");
  panel.id = "g-panel";
  panel.innerHTML = `
    <div class="gp-hdr"><b>&#9995;</b> <span>Gesture Control</span> <button class="gp-close" id="g-close">&#x2715;</button></div>
    <div class="gp-row">
      <button class="gp-btn on" id="g-btn-mouse">Mouse / Touch</button>
      <button class="gp-btn" id="g-btn-gesture">Gesture</button>
    </div>
    <div class="gp-status" id="g-status">
      <div style="margin-bottom:5px"><span class="gp-dot" id="g-sdot"></span><span id="g-stext">Starting...</span></div>
      <div class="gp-label" id="g-slabel">—</div>
    </div>
    <div>
      <div style="font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:#8899b4;margin-bottom:6px">Gesture Guide</div>
      <ul class="gp-guide">
        <li><b style="color:#fb923c">Fist</b> <span>Rotate view</span></li>
        <li><b style="color:#60a5fa">Point</b> <span>Aim / highlight</span></li>
        <li><b style="color:#4ade80">Pinch</b> <span>Click / select</span></li>
        <li><b style="color:#e879f9">Pinch + Hold</b> <span>Grab &amp; move</span></li>
        <li><b style="color:#4ade80">2-Hand Pinch</b> <span>Zoom</span></li>
        <li><b style="color:#c084fc">2 Open Hands</b> <span>Break apart</span></li>
        <li><b style="color:#fb923c">2 Fists (1s)</b> <span>Reset view</span></li>
      </ul>
    </div>
  `;
  document.body.appendChild(panel);

  const toastC = document.createElement("div");
  toastC.id = "g-toast";
  document.body.appendChild(toastC);

  const arInfo = document.createElement("div");
  arInfo.id = "g-ar-info";
  arInfo.textContent = "AR Mode — Use gesture controls to interact with the model";
  document.body.appendChild(arInfo);

  const arCamera = document.createElement("video");
  arCamera.id = "g-ar-camera";
  arCamera.autoplay = true;
  arCamera.playsInline = true;
  arCamera.muted = true;
  arCamera.setAttribute("playsinline", "");
  arCamera.setAttribute("webkit-playsinline", "");
  document.body.insertBefore(arCamera, document.body.firstChild);

  const arExit = document.createElement("button");
  arExit.id = "g-ar-exit";
  arExit.textContent = "Exit AR";
  document.body.appendChild(arExit);

  els = {
    canvas, overlay, video, dot, fab, panel, toastC, arInfo, arCamera, arExit,
    btnMouse:   panel.querySelector("#g-btn-mouse"),
    btnGesture: panel.querySelector("#g-btn-gesture"),
    status:     panel.querySelector("#g-status"),
    sDot:       panel.querySelector("#g-sdot"),
    sText:      panel.querySelector("#g-stext"),
    sLabel:     panel.querySelector("#g-slabel"),
    closeBtn:   panel.querySelector("#g-close"),
  };
}

// ─────────── Helpers ───────────

function toast(text, ms = 2200) {
  const t = document.createElement("div");
  t.className = "g-t";
  t.textContent = text;
  els.toastC.appendChild(t);
  setTimeout(() => {
    t.classList.add("out");
    t.addEventListener("animationend", () => t.remove());
  }, ms);
}

function setPointer(p) {
  if (!p?.active) { els.dot.classList.remove("on"); return; }
  els.dot.classList.add("on");
  els.dot.style.left = `${p.x * 100}%`;
  els.dot.style.top  = `${p.y * 100}%`;
}

function updateButtons() {
  const g = mode === "gesture";
  els.btnMouse.classList.toggle("on", !g);
  els.btnGesture.classList.toggle("on", g);
  els.status.classList.toggle("on", g);
}

// ─────────── Pseudo-AR ───────────

async function startPseudoAR() {
  if (pseudoARActive) { stopPseudoAR(); return; }

  try {
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

    arCameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: isMobile ? 1280 : 1920 },
        height: { ideal: isMobile ? 720 : 1080 },
      },
    });

    arCameraStream.getVideoTracks().forEach((track) => {
      track.addEventListener("ended", () => {
        if (pseudoARActive) {
          console.warn("[PseudoAR] Back camera track ended");
          toast("AR camera stopped", 2000);
        }
      });
    });

    els.arCamera.srcObject = arCameraStream;
    await els.arCamera.play();

    document.body.classList.add("pseudo-ar");
    pseudoARActive = true;

    toast("AR Mode active — model over camera", 2500);

    if (mode !== "gesture") {
      try {
        await switchToGesture();
        toast("Gesture control enabled for AR interaction", 2500);
      } catch (e) {
        console.warn("Gestures failed in AR mode, falling back to touch:", e);
        toast("Use touch controls to interact in AR", 3000);
      }
    } else if (gesturePlugin?.tracker && !gesturePlugin.tracker.isCameraActive) {
      try {
        await gesturePlugin.tracker.restartCamera();
        toast("Front camera restarted for gestures", 2000);
      } catch (e) {
        console.warn("Could not restart front camera:", e);
        toast("Gesture camera unavailable — use touch controls", 3000);
      }
    }
  } catch (err) {
    console.error("Pseudo-AR camera failed:", err);
    toast("Camera access failed — check permissions", 3000);
  }
}

function stopPseudoAR() {
  if (!pseudoARActive) return;
  if (arCameraStream) {
    arCameraStream.getTracks().forEach(t => t.stop());
    arCameraStream = null;
  }
  els.arCamera.srcObject = null;
  document.body.classList.remove("pseudo-ar");
  pseudoARActive = false;
  toast("AR Mode ended");
}

// ─────────── Plugin ───────────

function ensurePlugin() {
  if (gesturePlugin) return;

  gesturePlugin = new UnityGesturePlugin({
    unityCanvas:   els.canvas,
    videoElement:  els.video,
    overlayCanvas: els.overlay,
    unityInstance: window.unityInstance ?? null,

    onGesture(g) {
      const n = g.debugHands.length;
      els.sLabel.textContent = n > 0 ? g.label : "—";
      els.sDot.className = "gp-dot " + (n > 0 ? "on" : "warn");
      els.sText.textContent = n > 0 ? "Tracking" : "No hands";
      setPointer(g.pointer);
    },

    onStateChange(state, detail) {
      if (state === "starting") {
        els.sDot.className = "gp-dot warn";
        els.sText.textContent = "Starting...";
      }
      if (state === "error") {
        console.error("Gesture error:", detail);
        switchToMouse();
        toast("Camera access failed — check permissions");
      }
      if (state === "action") {
        if (detail?.type === "break") toast("Break apart triggered");
        if (detail?.type === "reset") toast("Reset triggered");
      }
    }
  });
}

async function switchToGesture() {
  if (mode === "gesture") return;
  mode = "gesture";
  updateButtons();
  ensurePlugin();
  if (window.unityInstance) gesturePlugin.setUnityInstance(window.unityInstance);

  try {
    await gesturePlugin.start();
    els.overlay.classList.add("on");
    els.video.classList.add("on");
    toast("Gesture mode active");
  } catch (e) {
    console.error("Failed to start gesture mode:", e);
    switchToMouse();
  }
}

function switchToMouse() {
  mode = "mouse";
  gesturePlugin?.stop();
  els.overlay.classList.remove("on");
  els.video.classList.remove("on");
  setPointer(null);
  updateButtons();
}

// ─────────── AR/VR Integration ───────────

function setupXRHooks() {
  const arBtn = document.getElementById("enterar");

  const keepEnabled = () => { if (arBtn) arBtn.disabled = false; };
  document.addEventListener("onARSupportedCheck", keepEnabled, false);
  keepEnabled();

  window.addEventListener("xr-unsupported", () => { startPseudoAR(); });

  let xrChecks = 0;
  let xrCheckInterval = setInterval(() => {
    xrChecks++;
    if (xrChecks > 60) { clearInterval(xrCheckInterval); return; }

    const webxr = window.unityInstance?.Module?.WebXR;
    if (!webxr) return;
    clearInterval(xrCheckInterval);

    const origAR = webxr.toggleAR;
    if (origAR) {
      webxr.toggleAR = function () {
        els.arInfo.classList.add("on");
        toast("AR Mode — use gesture controls with front camera");
        setTimeout(() => els.arInfo.classList.remove("on"), 4000);
        return origAR.call(this);
      };
    }
  }, 500);
}

// ─────────── Init ───────────

injectStyles();
createGestureDOM();
updateButtons();

els.fab.addEventListener("click", () => {
  const open = els.panel.classList.toggle("open");
  els.fab.style.display = open ? "none" : "";
});
els.closeBtn.addEventListener("click", () => {
  els.panel.classList.remove("open");
  els.fab.style.display = "";
});
els.btnMouse.addEventListener("click", switchToMouse);
els.btnGesture.addEventListener("click", switchToGesture);
els.arExit.addEventListener("click", stopPseudoAR);

setupXRHooks();

window.addEventListener("unity-ready", (e) => {
  if (gesturePlugin) gesturePlugin.setUnityInstance(e.detail);
});

window.addEventListener("beforeunload", () => {
  gesturePlugin?.destroy();
  stopPseudoAR();
});
