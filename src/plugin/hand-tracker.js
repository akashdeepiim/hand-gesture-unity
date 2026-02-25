import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

const WASM_ROOT =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm";
const MODEL_ASSET_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export class HandTracker {
  constructor(videoElement) {
    this.videoElement = videoElement;
    this.landmarker = null;
    this.stream = null;
    this.running = false;
    this.rafId = null;
    this.frameCallback = null;
    this.lastDetectTimestamp = -1;
    this.lastVideoTime = -1;
    this.frameCount = 0;
    this.emptyFrameStreak = 0;
  }

  async initialize() {
    if (this.landmarker) return;

    const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);

    try {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_ASSET_URL, delegate: "GPU" },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.4,
        minHandPresenceConfidence: 0.4,
        minTrackingConfidence: 0.4
      });
    } catch {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_ASSET_URL, delegate: "CPU" },
        runningMode: "VIDEO",
        numHands: 2,
        minHandDetectionConfidence: 0.4,
        minHandPresenceConfidence: 0.4,
        minTrackingConfidence: 0.4
      });
    }
  }

  async start(frameCallback) {
    this.frameCallback = frameCallback;
    await this.initialize();
    await this.startCamera();

    if (this.running) return;

    this.lastDetectTimestamp = -1;
    this.lastVideoTime = -1;
    this.frameCount = 0;
    this.emptyFrameStreak = 0;
    this.running = true;
    this.tick();
  }

  async startCamera() {
    if (this.stream?.active) return;

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } }
    });

    this.stream.getVideoTracks().forEach((track) => {
      track.addEventListener("ended", () => {
        console.warn("[HandTracker] Front camera track ended unexpectedly");
      });
    });

    this.videoElement.srcObject = this.stream;

    await new Promise((resolve) => {
      const checkReady = () => {
        if (this.videoElement.readyState >= 2 && this.videoElement.videoWidth > 0) { resolve(); return; }
        requestAnimationFrame(checkReady);
      };
      this.videoElement.addEventListener("loadeddata", () => resolve(), { once: true });
      checkReady();
    });

    await this.videoElement.play();
  }

  stop() {
    this.running = false;
    if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; }
    if (this.stream) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; }
    this.videoElement.pause();
    this.videoElement.srcObject = null;
  }

  async restartCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    await this.startCamera();
  }

  get isCameraActive() {
    return this.stream?.active ?? false;
  }

  dispose() {
    this.stop();
    this.landmarker?.close?.();
    this.landmarker = null;
  }

  tick() {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(() => { this.processFrame(); this.tick(); });
  }

  processFrame() {
    if (!this.landmarker) return;
    if (this.videoElement.readyState < 2 || this.videoElement.videoWidth < 1) return;

    const videoTime = this.videoElement.currentTime;
    if (videoTime === this.lastVideoTime) return;
    this.lastVideoTime = videoTime;

    const now = performance.now();
    const detectTimestamp = now > this.lastDetectTimestamp + 1 ? now : this.lastDetectTimestamp + 16;
    this.lastDetectTimestamp = detectTimestamp;

    let result;
    try { result = this.landmarker.detectForVideo(this.videoElement, detectTimestamp); }
    catch { return; }

    const hands = [];
    const count = result.landmarks?.length ?? 0;
    for (let i = 0; i < count; i++) {
      hands.push({
        handedness: result.handednesses?.[i]?.[0]?.categoryName ?? `hand-${i + 1}`,
        score: result.handednesses?.[i]?.[0]?.score ?? 0,
        landmarks: result.landmarks[i]
      });
    }

    this.frameCount++;
    this.emptyFrameStreak = hands.length === 0 ? this.emptyFrameStreak + 1 : 0;

    try {
      this.frameCallback?.({ timestamp: detectTimestamp, hands, diagnostics: { frameCount: this.frameCount, emptyFrameStreak: this.emptyFrameStreak, videoTime } });
    } catch (e) {
      console.error("Gesture callback error:", e);
    }
  }
}
