// Copies shared/landmark_spec.json into the web app and the inference service.
// Both sides must agree on the landmark subset; the Python test suite fails if they drift.
import { copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "shared", "landmark_spec.json");
const targets = [
  join(root, "web", "src", "lib", "vision", "landmark-spec.json"),
  join(root, "services", "inference", "app", "landmark_spec.json"),
];
for (const t of targets) {
  copyFileSync(src, t);
  console.log("synced", t);
}
