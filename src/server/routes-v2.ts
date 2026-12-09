import http from "node:http";
import { pingAiProvider } from "../ai/remediator";
import { applyVerifiedPatchToDisk, getJournalForTarget, rollbackLastPatch } from "../core/patcher";
import { runProjectScanWithSources } from "../core/scanner";
import {
  buildGitHubActionWorkflow,
  buildPreCommitHookScript,
  installGitPreCommitHook,
  toCycloneDxSbom,
  toSvgScoreBadge,
} from "../reporters/cyclonedx";
import { toHtmlCertificate } from "../reporters/html-certificate";
import { toMarkdownReport, toSarifReport } from "../reporters/sarif";
import { AiProviderConfig, ScanReport } from "../types";
import { readJsonBody, SECURITY_HEADERS, sendJson } from "./http-helpers";

export interface SessionStoreAdapter {
  get(scanId: string): { report: ScanReport; sources: Map<string, { language: string; lines: string[] }> } | undefined;
  put(report: ScanReport, sources: Map<string, { language: string; lines: string[] }>): void;
}

function sendAttachment(res: http.ServerResponse, contentType: string, filename: string, content: string): void {
  const buf = Buffer.from(content, "utf8");
  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${filename}"`,
    ...SECURITY_HEADERS,
  });
  res.end(buf);
}

export function handleExtendedExport(
  scanId: string,
  parsedUrl: URL,
  store: SessionStoreAdapter,
  res: http.ServerResponse
): void {
  const session = store.get(scanId);
  if (!session) {
    sendJson(res, 404, { error: "Relatorio nao encontrado em memoria." });
    return;
  }

  const report = session.report;
  const format = (parsedUrl.searchParams.get("format") || "json").toLowerCase();
  const langParam = parsedUrl.searchParams.get("lang") === "engineer" ? "engineer" : "simple";
  const initRaw = parsedUrl.searchParams.get("initialScore");
  const initialScore = initRaw && /^\d+$/.test(initRaw) ? Number(initRaw) : undefined;
  const slug = report.targetName.replace(/[^A-Za-z0-9_.-]+/g, "-");

  if (format === "sarif") {
    sendAttachment(res, "application/sarif+json; charset=utf-8", `hexward-${slug}.sarif`, JSON.stringify(toSarifReport(report), null, 2));
    return;
  }
  if (format === "md") {
    sendAttachment(res, "text/markdown; charset=utf-8", `hexward-${slug}.md`, toMarkdownReport(report));
    return;
  }
  if (format === "cyclonedx") {
    sendAttachment(res, "application/vnd.cyclonedx+json; charset=utf-8", `hexward-${slug}.cdx.json`, JSON.stringify(toCycloneDxSbom(report), null, 2));
    return;
  }
  if (format === "html") {
    sendAttachment(res, "text/html; charset=utf-8", `hexward-certificado-${slug}.html`, toHtmlCertificate(report, langParam, initialScore));
    return;
  }
  if (format === "svg") {
    sendAttachment(res, "image/svg+xml; charset=utf-8", `hexward-badge-${slug}.svg`, toSvgScoreBadge(report));
    return;
  }
  if (format === "precommit") {
    sendAttachment(res, "text/x-shellscript; charset=utf-8", "pre-commit", buildPreCommitHookScript());
    return;
  }
  if (format === "gh-action") {
    sendAttachment(res, "text/yaml; charset=utf-8", "hexward-security.yml", buildGitHubActionWorkflow());
    return;
  }

  sendAttachment(res, "application/json; charset=utf-8", `hexward-${slug}.json`, JSON.stringify(report, null, 2));
}

export async function handleApplyPatchPost(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  store: SessionStoreAdapter
): Promise<void> {
  const body = await readJsonBody<{ scanId?: string; findingId?: string; customDiff?: string; offline?: boolean }>(req);
  if (!body.scanId || !body.findingId) {
    sendJson(res, 400, { error: "scanId e findingId sao obrigatorios." });
    return;
  }

  const session = store.get(body.scanId);
  const finding = session?.report.findings.find((f) => f.id === body.findingId);
  if (!session || !finding) {
    sendJson(res, 404, { error: "Sessao ou achado nao encontrado. Execute uma nova varredura." });
    return;
  }

  const patch = applyVerifiedPatchToDisk(session.report.targetPath, finding, body.customDiff);
  if (!patch.ok) {
    sendJson(res, 422, { error: patch.error || "Nao foi possivel aplicar o patch.", patch });
    return;
  }

  const { report, sourceMap } = await runProjectScanWithSources({
    targetPath: session.report.targetPath,
    targetLabel: session.report.targetName,
    checkDependenciesOnline: !body.offline,
  });
  store.put(report, sourceMap);

  sendJson(res, 200, {
    patch,
    report,
    rollbackCount: getJournalForTarget(report.targetPath).length,
  });
}

export async function handleRollbackPost(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  store: SessionStoreAdapter
): Promise<void> {
  const body = await readJsonBody<{ scanId?: string; patchId?: string; offline?: boolean }>(req);
  if (!body.scanId) {
    sendJson(res, 400, { error: "scanId e obrigatorio para Rollback." });
    return;
  }

  const session = store.get(body.scanId);
  if (!session) {
    sendJson(res, 404, { error: "Sessao expirada." });
    return;
  }

  const rb = rollbackLastPatch(session.report.targetPath, body.patchId);
  if (!rb.ok) {
    sendJson(res, 422, { error: rb.error || "Falha no Rollback.", rollback: rb });
    return;
  }

  const { report, sourceMap } = await runProjectScanWithSources({
    targetPath: session.report.targetPath,
    targetLabel: session.report.targetName,
    checkDependenciesOnline: !body.offline,
  });
  store.put(report, sourceMap);

  sendJson(res, 200, {
    rollback: rb,
    report,
    rollbackCount: rb.remainingCount,
  });
}

export async function handlePreCommitInstallPost(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  store: SessionStoreAdapter
): Promise<void> {
  const body = await readJsonBody<{ scanId?: string }>(req);
  const session = body.scanId ? store.get(body.scanId) : undefined;
  if (!session) {
    sendJson(res, 404, { error: "Execute uma analise local antes de instalar o hook." });
    return;
  }

  const result = installGitPreCommitHook(session.report.targetPath);
  sendJson(res, 200, {
    ...result,
    script: buildPreCommitHookScript(),
  });
}

export async function handleAiPingPost(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const body = await readJsonBody<{ aiConfig?: AiProviderConfig }>(req);
  const ping = await pingAiProvider(body.aiConfig);
  sendJson(res, 200, ping);
}
