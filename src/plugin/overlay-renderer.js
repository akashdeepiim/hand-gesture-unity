const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],
  [10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]
];

const GESTURE_COLORS = {
  fist: "#fb923c", point: "#60a5fa", pinch: "#4ade80",
  "point+pinch": "#4ade80", open: "#c084fc", neutral: "#c084fc"
};

export class GestureOverlayRenderer {
  constructor(canvasElement) {
    this.canvas = canvasElement;
    this.ctx = this.canvas.getContext("2d");
    this.visible = false;
    this.viewWidth = 0;
    this.viewHeight = 0;
    this.dpr = 1;

    this._onResize = this.resize.bind(this);
    window.addEventListener("resize", this._onResize);
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    this.viewWidth = Math.max(1, rect.width);
    this.viewHeight = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewWidth * this.dpr);
    this.canvas.height = Math.round(this.viewHeight * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  setVisible(v) {
    this.visible = v;
    if (!v) this.clear();
  }

  clear() { this.ctx.clearRect(0, 0, this.viewWidth, this.viewHeight); }

  draw(interpretation) {
    if (!this.visible) return;
    if (this.canvas.clientWidth !== this.viewWidth || this.canvas.clientHeight !== this.viewHeight) this.resize();
    this.clear();

    const hands = interpretation?.debugHands ?? [];
    if (hands.length === 0) return;

    const w = this.viewWidth, h = this.viewHeight;

    hands.forEach((hand) => {
      const color = GESTURE_COLORS[hand.gesture] ?? "#c084fc";
      const lm = hand.landmarks2d;

      this.ctx.strokeStyle = color;
      this.ctx.lineWidth = 2;
      this.ctx.globalAlpha = 0.8;

      HAND_CONNECTIONS.forEach(([a, b]) => {
        this.ctx.beginPath();
        this.ctx.moveTo(lm[a].x * w, lm[a].y * h);
        this.ctx.lineTo(lm[b].x * w, lm[b].y * h);
        this.ctx.stroke();
      });

      this.ctx.globalAlpha = 1;
      lm.forEach((p, i) => {
        this.ctx.beginPath();
        this.ctx.fillStyle = i === 8 ? "#ffffff" : color;
        this.ctx.arc(p.x * w, p.y * h, i === 8 ? 4.3 : 2.8, 0, Math.PI * 2);
        this.ctx.fill();
      });

      const lx = lm[0].x * w + 10, ly = lm[0].y * h - 10;
      const label = `${hand.handedness}: ${hand.gesture}`;
      this.ctx.font = "600 12px Inter, system-ui, sans-serif";
      const tw = this.ctx.measureText(label).width;
      this.ctx.fillStyle = "rgba(10, 15, 26, 0.78)";
      this.ctx.fillRect(lx - 6, ly - 14, tw + 12, 18);
      this.ctx.fillStyle = "#eef4ff";
      this.ctx.fillText(label, lx, ly);
    });
  }

  destroy() {
    window.removeEventListener("resize", this._onResize);
    this.clear();
  }
}
