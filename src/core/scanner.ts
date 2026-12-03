import crypto from "node:crypto";
import path from "node:path";
import { analyzeArchitecture } from "../analyzers/architecture";
import { analyzeDependencies } from "../analyzers/dependencies";
import { analyzeDuplication } from "../analyzers/duplication";
import { analyzeSast } from "../analyzers/sast";
import { analyzeSecrets } from "../analyzers/secrets";
import { Category, Finding, ScanOptions, ScanReport, Severity } from "../types";
import { collectProjectFiles } from "../utils/fs-walk";
import { calculateScore } from "./scoring";

const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export async function runProjectScan(options: ScanOptions): Promise<ScanReport> {
  const startedAt = Date.now();
  const resolvedPath = path.resolve(options.targetPath);
  const targetName = options.targetLabel || path.basename(resolvedPath) || "projeto";

  const files = collectProjectFiles(
    resolvedPath,
    options.maxFileSizeBytes ?? 1_500_000,
    options.includeTests ?? true
  );

  const secretFindings = analyzeSecrets(files);
  const sastFindings = analyzeSast(files);
  const archResult = analyzeArchitecture(files);
  const dupResult = analyzeDuplication(files);
  const depResult = await analyzeDependencies(
    resolvedPath,
    files,
    options.checkDependenciesOnline ?? true
  );

  const allFindings: Finding[] = [
    ...secretFindings,
    ...sastFindings,
    ...archResult.findings,
    ...dupResult.findings,
    ...depResult.findings,
  ].sort((a, b) => {
    const diff = SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
    if (diff !== 0) return diff;
    return a.file.localeCompare(b.file) || a.line - b.line;
  });

  const bySeverity: Record<Severity, number> = {
    critical: 0,
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };

  const byCategory: Record<Category, number> = {
    secrets: 0,
    sast: 0,
    architecture: 0,
    duplication: 0,
    dependencies: 0,
  };

  for (const f of allFindings) {
    bySeverity[f.severity]++;
    byCategory[f.category]++;
  }

  const languages: Record<string, number> = {};
  let totalLines = 0;

  for (const file of files) {
    totalLines += file.lines.length;
    if (file.language !== "Other") {
      languages[file.language] = (languages[file.language] || 0) + file.lines.length;
    }
  }

  const score = calculateScore(allFindings);
  const durationMs = Math.max(1, Date.now() - startedAt);

  return {
    scanId: crypto.randomUUID(),
    targetName,
    targetPath: resolvedPath,
    scannedAt: new Date().toISOString(),
    score,
    summary: {
      totalFiles: files.length,
      totalLines,
      durationMs,
      bySeverity,
      byCategory,
      languages,
    },
    findings: allFindings,
    hotspots: archResult.metrics,
    duplicates: dupResult.duplicates,
    vulnerabilities: depResult.vulnerabilities,
  };
}
