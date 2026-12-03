import http from "node:http";
import path from "node:path";
import { generateRemediation, probeLocalOllamaModels } from "../ai/remediator";
import { runProjectScan } from "../core/scanner";
import { toMarkdownReport, toSarifReport } from "../reporters/sarif";
import { AiProviderConfig, ScanReport } from "../types";
import { cloneGitHubRepoShallow } from "../utils/git-clone";
import { isSameOriginPost, readJsonBody, SECURITY_HEADERS, sendJson, serveStaticAsset } from "./http-helpers";

const reportCache = new Map<string, ScanReport>();
const MAX_CACHED_REPORTS = 20;

function storeReport(report: ScanReport): void {
  if (reportCache.size >= MAX_CACHED_REPORTS) {
    const oldestKey = reportCache.keys().next().value;
    if (oldestKey) reportCache.delete(oldestKey);
  }
  reportCache.set(report.scanId, report);
}

function resolveProjectRoot(): string {
  return path.resolve(__dirname, "..", "..");
}

interface ScanRequestBody {
  mode?: "local" | "github" | "demo" | "self";
  targetPath?: string;
  githubUrl?: string;
  offline?: boolean;
}

interface RemediateRequestBody {
  scanId?: string;
  findingId?: string;
  aiConfig?: AiProviderConfig;
}

async function handleScanEndpoint(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  projectRoot: string
): Promise<void> {
  const body = await readJsonBody<ScanRequestBody>(req);
  const mode = body.mode || "local";
  const checkOnline = !body.offline;

  if (mode === "github") {
    if (!body.githubUrl) {
      sendJson(res, 400, { error: "Informe a URL do repositorio GitHub." });
      return;
    }
    const handle = await cloneGitHubRepoShallow(body.githubUrl);
    try {
      const report = await runProjectScan({
        targetPath: handle.localPath,
        targetLabel: handle.repoLabel,
        checkDependenciesOnline: checkOnline,
      });
      report.targetPath = `https://github.com/${handle.repoLabel}`;
      storeReport(report);
      sendJson(res, 200, report);
    } finally {
      handle.cleanup();
    }
    return;
  }

  let targetDir = "";
  let label: string | undefined;

  if (mode === "demo") {
    targetDir = path.join(projectRoot, "examples", "vulnerable-target");
    label = "demo/vulnerable-target";
  } else if (mode === "self") {
    targetDir = projectRoot;
    label = "hexward (auto-auditoria)";
  } else {
    const rawTarget = (body.targetPath || "").trim();
    if (!rawTarget) {
      sendJson(res, 400, { error: "Informe o caminho local do diretorio a ser analisado." });
      return;
    }
    targetDir = path.resolve(rawTarget);
  }

  const report = await runProjectScan({
    targetPath: targetDir,
    targetLabel: label,
    checkDependenciesOnline: checkOnline,
  });
  storeReport(report);
  sendJson(res, 200, report);
}

async function handleRemediateEndpoint(
  req: http.IncomingMessage,
  res: http.ServerResponse
): Promise<void> {
  const body = await readJsonBody<RemediateRequestBody>(req);
  if (!body.scanId || !body.findingId) {
    sendJson(res, 400, { error: "scanId e findingId sao obrigatorios." });
    return;
  }

  const report = reportCache.get(body.scanId);
  const finding = report?.findings.find((f) => f.id === body.findingId);
  if (!report || !finding) {
    sendJson(res, 404, { error: "Relatorio ou achado nao localizado. Execute o scan novamente." });
    return;
  }

  const suggestion = await generateRemediation(finding, body.aiConfig);
  sendJson(res, 200, suggestion);
}

function handleExportEndpoint(
  pathname: string,
  parsedUrl: URL,
  res: http.ServerResponse
): void {
  const scanId = pathname.replace("/api/export/", "").trim();
  const report = reportCache.get(scanId);
  if (!report) {
    sendJson(res, 404, { error: "Relatorio nao encontrado em memoria." });
    return;
  }

  const format = (parsedUrl.searchParams.get("format") || "json").toLowerCase();
  const safeSlug = report.targetName.replace(/[^A-Za-z0-9_.-]+/g, "-");

  if (format === "sarif") {
    const buf = Buffer.from(JSON.stringify(toSarifReport(report), null, 2), "utf8");
    res.writeHead(200, {
      "Content-Type": "application/sarif+json; charset=utf-8",
      "Content-Disposition": `attachment; filename="hexward-${safeSlug}.sarif"`,
      ...SECURITY_HEADERS,
    });
    res.end(buf);
    return;
  }

  if (format === "md") {
    const buf = Buffer.from(toMarkdownReport(report), "utf8");
    res.writeHead(200, {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="hexward-${safeSlug}.md"`,
      ...SECURITY_HEADERS,
    });
    res.end(buf);
    return;
  }

  const buf = Buffer.from(JSON.stringify(report, null, 2), "utf8");
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="hexward-${safeSlug}.json"`,
    ...SECURITY_HEADERS,
  });
  res.end(buf);
}

export async function handleHttpRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse
): Promise<void> {
  const method = req.method || "GET";
  const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  const pathname = parsedUrl.pathname;

  if (method === "POST" && !isSameOriginPost(req)) {
    sendJson(res, 403, { error: "Requisicao cross-origin bloqueada." });
    return;
  }

  const projectRoot = resolveProjectRoot();

  try {
    if (pathname === "/api/meta" && method === "GET") {
      const ollamaModels = await probeLocalOllamaModels();
      sendJson(res, 200, {
        version: "1.0.0",
        cwd: process.cwd(),
        selfPath: projectRoot,
        demoAvailable: true,
        ollamaModels,
      });
      return;
    }

    if (pathname === "/api/scan" && method === "POST") {
      await handleScanEndpoint(req, res, projectRoot);
      return;
    }

    if (pathname === "/api/remediate" && method === "POST") {
      await handleRemediateEndpoint(req, res);
      return;
    }

    if (pathname.startsWith("/api/export/") && method === "GET") {
      handleExportEndpoint(pathname, parsedUrl, res);
      return;
    }

    if (method === "GET" && serveStaticAsset(path.join(projectRoot, "public"), pathname, res)) {
      return;
    }

    sendJson(res, 404, { error: "Rota nao encontrada." });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro interno durante o processamento.";
    sendJson(res, 500, { error: message });
  }
}
