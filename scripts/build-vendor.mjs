import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const vendorDir = path.join(root, "public", "vendor");

await mkdir(vendorDir, { recursive: true });
await Promise.all([
  copyFile(path.join(root, "node_modules", "marked", "lib", "marked.umd.js"), path.join(vendorDir, "marked.umd.js")),
  copyFile(path.join(root, "node_modules", "dompurify", "dist", "purify.min.js"), path.join(vendorDir, "purify.min.js")),
]);
await import("./build-lucide-subset.mjs");

console.log("Browser vendor files rebuilt from locked dependencies.");
