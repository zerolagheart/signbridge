// Self-hosts the MediaPipe WASM runtime under /public so the camera pipeline
// does not depend on a third-party CDN at runtime and always matches the
// installed @mediapipe/tasks-vision version. Runs on postinstall.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const dest = join(root, "public", "mediapipe", "wasm");

if (!existsSync(src)) {
  console.warn("[mediapipe] tasks-vision not installed yet; skipping wasm copy");
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
console.log("[mediapipe] wasm copied to public/mediapipe/wasm");
