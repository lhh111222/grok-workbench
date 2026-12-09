#!/usr/bin/env node
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFile } from "./lib/env.js";
import { mimeType } from "./lib/mime.js";
import { MAX_BODY_BYTES, validateChatBody } from "./lib/validate.js";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
loadEnvFile(rootDir);

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT) || 8787;
const PUBLIC_DIR = path.join(rootDir, "public");
const DEFAULT_BASE = "https://api.x.ai/v1";

const CSP = [
  "default-src 'self'",
  "connect-src 'self'",
  "img-src 'self' data:",
  "style-src 'self'",
  "script-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

function send(res, status, body, headers = {}) {
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8",
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(payload);
}

function resolvePublic(urlPath) {
  const clean = decodeURIComponent(urlPath.split("?")[0]);
  const relative = clean === "/" ? "/index.html" : clean;
  const resolved = path.resolve(PUBLIC_DIR, "." + relative);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep) && resolved !== PUBLIC_DIR) {
    return null;
  }
  return resolved;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error("Payload too large."), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function apiKeyFrom(req) {
  const header = req.headers["x-api-key"];
  if (typeof header === "string" && header.trim()) return header.trim();
  const envKey = process.env.XAI_API_KEY;
  return envKey && envKey.trim() ? envKey.trim() : "";
}

function baseUrlFrom(req) {
  const header = req.headers["x-base-url"];
  const candidate = typeof header === "string" && header.trim()
    ? header.trim()
    : (process.env.XAI_BASE_URL || DEFAULT_BASE);
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:") return null;
    return url.origin + url.pathname.replace(/\/$/, "");
  } catch {
    return null;
  }
}

async function proxyChat(req, res) {
  let raw;
  try {
    raw = await readBody(req);
  } catch (err) {
    send(res, err.status || 400, { error: err.message });
    return;
  }

  let parsed;
  try {
    parsed = JSON.parse(raw.toString("utf8") || "{}");
  } catch {
    send(res, 400, { error: "Body must be valid JSON." });
    return;
  }

  const checked = validateChatBody(parsed);
  if (!checked.ok) {
    send(res, 400, { error: checked.error });
    return;
  }

  const apiKey = apiKeyFrom(req);
  if (!apiKey) {
    send(res, 401, {
      error: "Missing API key. Set XAI_API_KEY in .env or save a key in Settings.",
    });
    return;
  }

  const base = baseUrlFrom(req);
  if (!base) {
    send(res, 400, { error: "Base URL must be a valid https:// endpoint." });
    return;
  }

  const upstream = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: checked.value.model,
      messages: checked.value.messages,
      temperature: checked.value.temperature,
      stream: true,
    }),
    signal: req.aborted ? AbortSignal.abort() : undefined,
  }).catch((err) => {
    send(res, 502, { error: `Could not reach Grok API: ${err.message}` });
    return null;
  });

  if (!upstream) return;

  if (!upstream.ok || !upstream.body) {
    const text = await upstream.text();
    let message = text.slice(0, 2000);
    try {
      const json = JSON.parse(text);
      message = json.error?.message || json.error || message;
    } catch {
      // keep raw snippet
    }
    send(res, upstream.status, { error: String(message) });
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    "Content-Security-Policy": CSP,
    "X-Content-Type-Options": "nosniff",
  });

  const reader = upstream.body.getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      res.write(value);
    }
  } catch {
    // client or upstream closed
  } finally {
    res.end();
  }
}

function serveStatic(req, res) {
  const filePath = resolvePublic(req.url || "/");
  if (!filePath) {
    send(res, 403, { error: "Forbidden." });
    return;
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      send(res, 404, { error: "Not found." });
      return;
    }
    res.writeHead(200, {
      "Content-Type": mimeType(filePath),
      "Content-Length": stat.size,
      "Content-Security-Policy": CSP,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": filePath.endsWith(".html") ? "no-store" : "public, max-age=3600",
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${HOST}`);

  if (req.method === "GET" && url.pathname === "/api/health") {
    send(res, 200, {
      ok: true,
      bind: `${HOST}:${PORT}`,
      hasEnvKey: Boolean(process.env.XAI_API_KEY),
    });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/chat") {
    await proxyChat(req, res);
    return;
  }

  if (req.method === "GET") {
    serveStatic(req, res);
    return;
  }

  send(res, 405, { error: "Method not allowed." });
});

server.listen(PORT, HOST, () => {
  process.stdout.write(`Grok Workbench → http://${HOST}:${PORT}\n`);
});
