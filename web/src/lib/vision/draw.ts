import type { Landmarks, Point } from "./types";

const HAND_EDGES: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];
const POSE_EDGES: Array<[number, number]> = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
];

function edges(ctx: CanvasRenderingContext2D, pts: Point[], list: Array<[number, number]>, w: number, h: number) {
  ctx.beginPath();
  for (const [a, b] of list) {
    const pa = pts[a];
    const pb = pts[b];
    if (!pa || !pb) continue;
    ctx.moveTo(pa.x * w, pa.y * h);
    ctx.lineTo(pb.x * w, pb.y * h);
  }
  ctx.stroke();
}

function dots(ctx: CanvasRenderingContext2D, pts: Point[], r: number, w: number, h: number) {
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x * w, p.y * h, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Draws a lightweight skeleton overlay; the canvas is mirrored via CSS like the video. */
export function drawLandmarks(canvas: HTMLCanvasElement, lm: Landmarks | null, accent = "#7c9cff") {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  ctx.clearRect(0, 0, w, h);
  if (!lm) return;
  const unit = Math.max(1.5, w / 400);
  ctx.lineCap = "round";

  if (lm.pose) {
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = unit * 1.5;
    edges(ctx, lm.pose, POSE_EDGES, w, h);
  }
  for (const [hand, color] of [
    [lm.leftHand, "#5eead4"],
    [lm.rightHand, accent],
  ] as const) {
    if (!hand) continue;
    ctx.strokeStyle = color;
    ctx.fillStyle = "#ffffff";
    ctx.lineWidth = unit * 1.6;
    edges(ctx, hand, HAND_EDGES, w, h);
    dots(ctx, hand, unit * 1.6, w, h);
  }
}
