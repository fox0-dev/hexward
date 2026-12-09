import http from "node:http";
import path from "node:path";
import { generateRemediation, probeLocalOllamaModels } from "../ai/remediator";
import { getJournalForTarget } from "../core/patcher";
import { runProjectScanWithSources } from "../core/scanner";
import { AiProviderConfig, ScanReport } from "../types";
import { cloneGitHubRepoShallow } from "../utils/git-clone";
import { listLocalDirectories } from "./dir-browser";
import { isSameOriginPost, readJsonBody, sendJson, serveStaticAsset } from "./http-helpers";
import { attachSentinelStream } from "./live-watcher";
import {
  handleAiPingPost,
  handleApplyPatchPost,
  handleExtendedExport,
  handlePreCommitInstallPost,
  handleRollbackPost,
  SessionStoreAdapter,
} from "./routes-v2";

interface CachedSession {
  report: ScanReport;
  sources: Map<string, { language: string; lines: string[] }>;
}

const sessionCache = new Map<string, CachedSession>();
const MAX_CACHED_SESSIONS = 12;

function storeSession(
  report: ScanReport,
  sources: Map<string, { language: string; lines: string[] }>
): void {
  for (const [id, entry] of sessionCache.entries()) {
    if (entry.report.targetPath === report.targetPath) {
      sessionCache.delete(id);
    }
  }
  if (sessionCache.size >= MAX_CACHED_SESSIONS) {
    const oldestKey = sessionCache.keys().next().value;
    if (oldestKey) sessionCache.delete(oldestKey);
  }
  sessionCache.set(report.scanId, { report, sources });
}

const storeAdapter: SessionStoreAdapter = {
  get: (id) => sessionCache.get(id),
  put: (report, sources) => storeSession(report, sources),
};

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
      const { report, sourceMap } = await runProjectScanWithSources({
        targetPath: handle.localPath,
        targetLabel: handle.repoLabel,
        checkDependenciesOnline: checkOnline,
      });
      report.targetPath = `https://github.com/${handle.repoLabel}`;
      storeSession(report, sourceMap);
      sendJson(res, 200, { ...report, rollbackCount: 0 });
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

  try {
    const { report, sourceMap } = await runProjectScanWithSources({
      targetPath: targetDir,
      targetLabel: label,
      checkDependenciesOnline: checkOnline,
    });
    storeSession(report, sourceMap);
    sendJson(res, 200, {
      ...report,
      rollbackCount: getJournalForTarget(report.targetPath).length,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Falha ao analisar diretorio.";
    const isClientErr = /nao encontrado|auditavel/i.test(msg);
    sendJson(res, isClientErr ? 400 : 500, { error: msg });
  }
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

  const session = sessionCache.get(body.scanId);
  const finding = session?.report.findings.find((f) => f.id === body.findingId);
  if (!session || !finding) {
    sendJson(res, 404, { error: "Relatorio ou achado nao localizado. Execute o scan novamente." });
    return;
  }

  const suggestion = await generateRemediation(finding, body.aiConfig);
  sendJson(res, 200, suggestion);
}

function handleFileSourceEndpoint(parsedUrl: URL, res: http.ServerResponse): void {
  const scanId = (parsedUrl.searchParams.get("scanId") || "").trim();
  const relFile = (parsedUrl.searchParams.get("file") || "").trim();
  const session = sessionCache.get(scanId);
  if (!session) {
    sendJson(res, 404, { error: "Sessao de scan nao encontrada." });
    return;
  }

  const source = session.sources.get(relFile);
  if (!source) {
    sendJson(res, 404, { error: "Arquivo nao consta no indice da varredura." });
    return;
  }

  const fileFindings = session.report.findings.filter((f) => f.file === relFile);
  sendJson(res, 200, {
    file: relFile,
    language: source.language,
    lines: source.lines,
    findings: fileFindings,
  });
}

function dispatchApiGet(
  pathname: string,
  parsedUrl: URL,
  projectRoot: string,
  req: http.IncomingMessage,
  res: http.ServerResponse
): boolean {
  if (pathname === "/api/watch") {
    const dir = (parsedUrl.searchParams.get("path") || "").trim();
    attachSentinelStream(dir, req, res);
    return true;
  }

  if (pathname === "/api/history") {
    const list = Array.from(sessionCache.values())
      .map((s) => ({
        scanId: s.report.scanId,
        targetName: s.report.targetName,
        scannedAt: s.report.scannedAt,
        score: s.report.score.overall,
        grade: s.report.score.grade,
        findingsCount: s.report.findings.length,
      }))
      .reverse();
    sendJson(res, 200, { history: list });
    return true;
  }

  if (pathname.startsWith("/api/report/")) {
    const id = pathname.replace("/api/report/", "").trim();
    const session = sessionCache.get(id);
    if (!session) sendJson(res, 404, { error: "Relatorio expirado." });
    else {
      sendJson(res, 200, {
        ...session.report,
        rollbackCount: /^https?:\/\//i.test(session.report.targetPath)
          ? 0
          : getJournalForTarget(session.report.targetPath).length,
      });
    }
    return true;
  }

  if (pathname === "/api/file") {
    handleFileSourceEndpoint(parsedUrl, res);
    return true;
  }

  if (pathname === "/api/fs/dirs") {
    const dirParam = parsedUrl.searchParams.get("path") || undefined;
    sendJson(res, 200, listLocalDirectories(dirParam));
    return true;
  }

  if (pathname.startsWith("/api/export/")) {
    const scanId = pathname.replace("/api/export/", "").trim();
    handleExtendedExport(scanId, parsedUrl, storeAdapter, res);
    return true;
  }

  return serveStaticAsset(path.join(projectRoot, "public"), pathname, res);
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
        version: "2.0.0",
        cwd: process.cwd(),
        selfPath: projectRoot,
        demoAvailable: true,
        mcpCommand: "npx hexward mcp",
        ollamaModels,
      });
      return;
    }

    if (method === "POST") {
      if (pathname === "/api/scan") { await handleScanEndpoint(req, res, projectRoot); return; }
      if (pathname === "/api/remediate") { await handleRemediateEndpoint(req, res); return; }
      if (pathname === "/api/patch/apply") { await handleApplyPatchPost(req, res, storeAdapter); return; }
      if (pathname === "/api/patch/rollback") { await handleRollbackPost(req, res, storeAdapter); return; }
      if (pathname === "/api/guard/precommit") { await handlePreCommitInstallPost(req, res, storeAdapter); return; }
      if (pathname === "/api/ai/ping") { await handleAiPingPost(req, res); return; }
    }

    if (method === "GET" && dispatchApiGet(pathname, parsedUrl, projectRoot, req, res)) {
      return;
    }

    sendJson(res, 404, { error: "Rota nao encontrada." });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro interno durante o processamento.";
    sendJson(res, 500, { error: message });
  }
}
