import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { analyzeArchitecture } from "../analyzers/architecture";
import { analyzeDependencies } from "../analyzers/dependencies";
import { analyzeDuplication } from "../analyzers/duplication";
import { analyzeSast } from "../analyzers/sast";
import { analyzeSecrets } from "../analyzers/secrets";
import { analyzeSurfaceAndCycles } from "../analyzers/surface";
import { Category, FileTreeEntry, Finding, ScanOptions, ScanReport, Severity } from "../types";
import { collectProjectFiles, ScannedFile } from "../utils/fs-walk";
import { enrichFindingsForV2 } from "./enricher";
import { buildSecurityTimeline, readGitBranch } from "./git-timeline";
import { calculateScore } from "./scoring";

const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export interface DetailedScanExecution {
  report: ScanReport;
  sourceMap: Map<string, { language: string; lines: string[] }>;
}

function buildFilesIndex(
  files: ScannedFile[],
  findings: Finding[],
  complexityByFile: Map<string, number>
): FileTreeEntry[] {
  const fileFindingStats = new Map<string, { count: number; highest?: Severity }>();

  for (const f of findings) {
    const prev = fileFindingStats.get(f.file) || { count: 0 };
    prev.count += 1;
    if (!prev.highest || SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[prev.highest]) {
      prev.highest = f.severity;
    }
    fileFindingStats.set(f.file, prev);
  }

  return files.map((file) => {
    const stat = fileFindingStats.get(file.relPath);
    return {
      file: file.relPath,
      language: file.language,
      lines: file.lines.length,
      findingsCount: stat?.count || 0,
      highestSeverity: stat?.highest,
      maxComplexity: complexityByFile.get(file.relPath) || 1,
    };
  });
}

export async function runProjectScanWithSources(options: ScanOptions): Promise<DetailedScanExecution> {
  const startedAt = Date.now();
  const resolvedPath = path.resolve(options.targetPath);

  if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isDirectory()) {
    throw new Error(`Diretorio nao encontrado ou invalido: ${resolvedPath}`);
  }

  const targetName = options.targetLabel || path.basename(resolvedPath) || "projeto";

  const files = collectProjectFiles(
    resolvedPath,
    options.maxFileSizeBytes ?? 1_500_000,
    options.includeTests ?? true
  );

  if (files.length === 0) {
    throw new Error("Nenhum arquivo de codigo auditavel foi encontrado neste diretorio.");
  }

  const secretFindings = analyzeSecrets(files);
  const sastFindings = analyzeSast(files);
  const archResult = analyzeArchitecture(files);
  const dupResult = analyzeDuplication(files);
  const surfaceResult = analyzeSurfaceAndCycles(files);
  const depResult = await analyzeDependencies(
    resolvedPath,
    files,
    options.checkDependenciesOnline ?? true
  );

  const rawFindings: Finding[] = [
    ...secretFindings,
    ...sastFindings,
    ...archResult.findings,
    ...surfaceResult.findings,
    ...dupResult.findings,
    ...depResult.findings,
  ].sort((a, b) => {
    const diff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    return diff !== 0 ? diff : a.file.localeCompare(b.file) || a.line - b.line;
  });

  const allFindings = enrichFindingsForV2(
    rawFindings,
    surfaceResult.reverseImports,
    surfaceResult.routesByFile
  );

  const bySeverity: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  const byCategory: Record<Category, number> = { secrets: 0, sast: 0, architecture: 0, duplication: 0, dependencies: 0 };

  for (const f of allFindings) {
    bySeverity[f.severity]++;
    byCategory[f.category]++;
  }

  const languages: Record<string, number> = {};
  let totalLines = 0;
  const sourceMap = new Map<string, { language: string; lines: string[] }>();
  const complexityMap = new Map<string, number>();

  for (const [rel, metric] of archResult.allMetrics.entries()) {
    complexityMap.set(rel, metric.maxFunctionComplexity);
  }

  for (const file of files) {
    totalLines += file.lines.length;
    if (file.language !== "Other") {
      languages[file.language] = (languages[file.language] || 0) + file.lines.length;
    }
    sourceMap.set(file.relPath, {
      language: file.language,
      lines: file.lines.slice(0, 2000),
    });
  }

  const score = calculateScore(allFindings);
  const timeline = buildSecurityTimeline(resolvedPath, score);
  const gitBranch = readGitBranch(resolvedPath);

  const report: ScanReport = {
    scanId: crypto.randomUUID(),
    targetName,
    targetPath: resolvedPath,
    gitBranch,
    scannedAt: new Date().toISOString(),
    score,
    summary: {
      totalFiles: files.length,
      totalLines,
      durationMs: Math.max(1, Date.now() - startedAt),
      bySeverity,
      byCategory,
      languages,
    },
    findings: allFindings,
    hotspots: archResult.metrics,
    filesIndex: buildFilesIndex(files, allFindings, complexityMap),
    duplicates: dupResult.duplicates,
    packages: depResult.packages,
    vulnerabilities: depResult.vulnerabilities,
    surface: surfaceResult.surface,
    timeline,
  };

  return { report, sourceMap };
}

export async function runProjectScan(options: ScanOptions): Promise<ScanReport> {
  const { report } = await runProjectScanWithSources(options);
  return report;
}
