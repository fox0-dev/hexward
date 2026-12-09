import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { SECURITY_HEADERS } from "./http-helpers";

interface WatcherGroup {
  dirPath: string;
  watcher: fs.FSWatcher | null;
  clients: Set<http.ServerResponse>;
  debounceTimer: NodeJS.Timeout | null;
  heartbeatTimer: NodeJS.Timeout;
}

const activeWatchers = new Map<string, WatcherGroup>();

const IGNORED_SEGMENTS = new Set([".git", "node_modules", "dist", "build", ".tmp-clones", "coverage"]);

function shouldIgnoreChange(filename: string | null): boolean {
  if (!filename) return false;
  const parts = filename.replace(/\\/g, "/").split("/");
  return parts.some((p) => IGNORED_SEGMENTS.has(p) || p.endsWith(".swp") || p.endsWith("~"));
}

function sendSseEvent(res: http.ServerResponse, eventName: string, payload: unknown): void {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
  } catch {
    // Cliente desconectado
  }
}

function teardownGroupIfEmpty(key: string): void {
  const grp = activeWatchers.get(key);
  if (!grp || grp.clients.size > 0) return;
  if (grp.debounceTimer) clearTimeout(grp.debounceTimer);
  clearInterval(grp.heartbeatTimer);
  try {
    grp.watcher?.close();
  } catch {
    // Ignora fechamento
  }
  activeWatchers.delete(key);
}

function ensureWatcherGroup(resolvedDir: string): WatcherGroup {
  const existing = activeWatchers.get(resolvedDir);
  if (existing) return existing;

  const clients = new Set<http.ServerResponse>();
  let watcher: fs.FSWatcher | null = null;

  const triggerBroadcast = (changedFile: string) => {
    const payload = {
      file: changedFile.replace(/\\/g, "/"),
      at: new Date().toISOString(),
    };
    for (const client of clients) {
      sendSseEvent(client, "change", payload);
    }
  };

  try {
    watcher = fs.watch(resolvedDir, { recursive: true }, (_event, filename) => {
      if (shouldIgnoreChange(filename)) return;
      const grp = activeWatchers.get(resolvedDir);
      if (!grp) return;
      if (grp.debounceTimer) clearTimeout(grp.debounceTimer);
      grp.debounceTimer = setTimeout(() => {
        triggerBroadcast(filename ? String(filename) : "projeto");
      }, 180);
    });
  } catch {
    watcher = null;
  }

  const heartbeatTimer = setInterval(() => {
    for (const client of clients) {
      sendSseEvent(client, "ping", { ts: Date.now() });
    }
  }, 15000);
  heartbeatTimer.unref();

  const group: WatcherGroup = {
    dirPath: resolvedDir,
    watcher,
    clients,
    debounceTimer: null,
    heartbeatTimer,
  };
  activeWatchers.set(resolvedDir, group);
  return group;
}

export function attachSentinelStream(rawDirPath: string, req: http.IncomingMessage, res: http.ServerResponse): void {
  if (!rawDirPath || /^https?:\/\//i.test(rawDirPath)) {
    res.writeHead(400, { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS });
    res.end(JSON.stringify({ error: "Modo Sentinela requer um diretorio local valido." }));
    return;
  }

  const resolved = path.resolve(rawDirPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS });
    res.end(JSON.stringify({ error: "Diretorio para monitoramento nao encontrado." }));
    return;
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    ...SECURITY_HEADERS,
  });

  const group = ensureWatcherGroup(resolved);
  group.clients.add(res);
  sendSseEvent(res, "ready", { watching: resolved, active: Boolean(group.watcher) });

  req.on("close", () => {
    group.clients.delete(res);
    teardownGroupIfEmpty(resolved);
  });
}

export function closeAllSentinelWatchers(): void {
  for (const [key, grp] of activeWatchers.entries()) {
    for (const client of grp.clients) {
      try {
        client.end();
      } catch {
        // Ignora
      }
    }
    grp.clients.clear();
    teardownGroupIfEmpty(key);
  }
}
