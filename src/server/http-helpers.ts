import fs from "node:fs";
import http from "node:http";
import path from "node:path";

export const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Content-Security-Policy":
    "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
};

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

export function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    ...SECURITY_HEADERS,
  });
  res.end(body);
}

export function isSameOriginPost(req: http.IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // clientes CLI locais sem cabecalho Origin
  const host = req.headers.host || "";
  try {
    const parsed = new URL(origin);
    return parsed.host === host;
  } catch {
    return false;
  }
}

export function readJsonBody<T>(req: http.IncomingMessage, maxBytes = 262_144): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error("Payload excede o limite permitido."));
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch {
        reject(new Error("Corpo JSON malformado."));
      }
    });

    req.on("error", reject);
  });
}

export function serveStaticAsset(
  publicDir: string,
  urlPathname: string,
  res: http.ServerResponse
): boolean {
  const relativeReq = urlPathname === "/" ? "index.html" : urlPathname.replace(/^\/+/, "");
  let decoded: string;
  try {
    decoded = decodeURIComponent(relativeReq);
  } catch {
    return false;
  }

  const baseResolved = path.resolve(publicDir);
  const targetResolved = path.resolve(baseResolved, decoded);

  if (!targetResolved.startsWith(baseResolved + path.sep) && targetResolved !== baseResolved) {
    return false;
  }

  if (!fs.existsSync(targetResolved) || !fs.statSync(targetResolved).isFile()) {
    return false;
  }

  const ext = path.extname(targetResolved).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const content = fs.readFileSync(targetResolved);

  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": content.length,
    "Cache-Control": "no-cache",
    ...SECURITY_HEADERS,
  });
  res.end(content);
  return true;
}
