import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath, pathToFileURL} from "node:url";

const QA_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(QA_DIR, "..");
const target = process.argv[2];
const allowed = new Set(["audit.mjs", "phase2.mjs", "buff-master-detail.mjs", "webkit-smoke.mjs"]);
if (!allowed.has(target)) {
  console.error("Usage: node run-local.mjs <audit.mjs|phase2.mjs|buff-master-detail.mjs|webkit-smoke.mjs>");
  process.exit(2);
}

const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".ico", "image/x-icon"],
  [".woff2", "font/woff2"],
]);

const server = http.createServer((request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405).end();
    return;
  }
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400).end();
    return;
  }
  const file = path.resolve(ROOT, `.${pathname}`);
  const relative = path.relative(ROOT, file);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    response.writeHead(403).end();
    return;
  }
  fs.stat(file, (error, stat) => {
    if (error) {
      response.writeHead(404).end();
      return;
    }
    const targetFile = stat.isDirectory() ? path.join(file, "index.html") : file;
    fs.stat(targetFile, (targetError, targetStat) => {
      if (targetError || !targetStat.isFile()) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        "content-type": contentTypes.get(path.extname(targetFile).toLowerCase()) ?? "application/octet-stream",
        "content-length": targetStat.size,
      "cache-control": "no-store",
      });
      if (request.method === "HEAD") response.end();
      else fs.createReadStream(targetFile).pipe(response);
    });
  });
});

await new Promise((resolve, reject) => {
  server.once("error", reject);
  server.listen(0, "127.0.0.1", resolve);
});
const address = server.address();
process.env.QA_BASE ??= `http://127.0.0.1:${address.port}/studio-9k4m2x/`;
try {
  await import(pathToFileURL(path.join(QA_DIR, target)));
} finally {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
