import http from "node:http";
import { closeAllSentinelWatchers } from "./live-watcher";
import { handleHttpRequest } from "./routes";

export interface ServerOptions {
  port: number;
  host?: string;
}

export function startWebServer(options: ServerOptions): Promise<http.Server> {
  const host = options.host || "127.0.0.1";
  const server = http.createServer((req, res) => {
    void handleHttpRequest(req, res);
  });

  server.on("close", () => {
    closeAllSentinelWatchers();
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, host, () => {
      resolve(server);
    });
  });
}
