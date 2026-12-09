import path from "node:path";
import ts from "typescript";
import { ApiEndpointInfo, BlastRadiusInfo, CircularDependency, Finding, SurfaceReport } from "../types";
import { ScannedFile } from "../utils/fs-walk";
import { createFindingId, extractSnippet } from "../utils/text";

const HTTP_VERBS = new Set(["get", "post", "put", "delete", "patch"]);
const AUTH_HINT_RE = /\b(?:auth|authenticate|requireAuth|verifyToken|jwt\.verify|checkPermission|isAdmin|hmac|timingSafeEqual|apiKey)\b/i;
const VALIDATION_HINT_RE = /\b(?:zod|z\.object|validate|schema|parseInt|Number|safeParse|sanitize)\b/i;

export interface SurfaceAnalysisOutput {
  surface: SurfaceReport;
  findings: Finding[];
  reverseImports: Map<string, Set<string>>;
  routesByFile: Map<string, ApiEndpointInfo[]>;
}

function resolveRelativeImport(fromRelFile: string, spec: string, knownFiles: Set<string>): string | null {
  if (!spec.startsWith(".")) return null;
  const baseDir = path.posix.dirname(fromRelFile);
  const candidateBase = path.posix.normalize(path.posix.join(baseDir, spec));
  const candidates = [
    candidateBase,
    `${candidateBase}.ts`,
    `${candidateBase}.tsx`,
    `${candidateBase}.js`,
    `${candidateBase}.mjs`,
    `${candidateBase}/index.ts`,
    `${candidateBase}/index.js`,
  ];
  for (const c of candidates) {
    if (knownFiles.has(c)) return c;
  }
  return null;
}

function extractModuleImports(file: ScannedFile, knownFiles: Set<string>): string[] {
  if (file.language !== "JavaScript" && file.language !== "TypeScript") return [];
  const targets = new Set<string>();
  const importRe = /(?:import\s+(?:[^'"]+from\s+)?|require\s*\()\s*['"](\.[^'"]+)['"]/g;
  for (const m of file.content.matchAll(importRe)) {
    const resolved = resolveRelativeImport(file.relPath, m[1], knownFiles);
    if (resolved && resolved !== file.relPath) {
      targets.add(resolved);
    }
  }
  return Array.from(targets);
}

function extractJsEndpoints(file: ScannedFile): ApiEndpointInfo[] {
  const sf = ts.createSourceFile(file.relPath, file.content, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const endpoints: ApiEndpointInfo[] = [];

  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.arguments.length >= 2) {
      const verb = node.expression.name.text.toLowerCase();
      const firstArg = node.arguments[0];
      if (HTTP_VERBS.has(verb) && ts.isStringLiteralLike(firstArg) && firstArg.text.startsWith("/")) {
        const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
        const handlerText = node.arguments.slice(1).map((a) => a.getText(sf)).join(" ");
        const hasAuthGuard = node.arguments.length >= 3 || AUTH_HINT_RE.test(handlerText);
        const hasValidation = VALIDATION_HINT_RE.test(handlerText);
        const isSensitiveVerb = verb !== "get" || /admin|exec|export|debug|internal/i.test(firstArg.text);
        const riskLevel: ApiEndpointInfo["riskLevel"] =
          !hasAuthGuard && isSensitiveVerb ? "high" : !hasValidation && verb !== "get" ? "medium" : "ok";

        endpoints.push({
          method: verb.toUpperCase(),
          path: firstArg.text,
          file: file.relPath,
          line,
          hasAuthGuard,
          hasValidation,
          riskLevel,
        });
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sf);
  return endpoints;
}

function extractPythonEndpoints(file: ScannedFile): ApiEndpointInfo[] {
  const endpoints: ApiEndpointInfo[] = [];
  const pyRouteRe = /@(?:app|router|bp)\.(get|post|put|delete|patch|route)\(\s*['"]([^'"]+)['"]/i;
  for (let i = 0; i < file.lines.length; i++) {
    const m = pyRouteRe.exec(file.lines[i]);
    if (!m) continue;
    const method = m[1].toUpperCase() === "ROUTE" ? "ANY" : m[1].toUpperCase();
    const block = file.lines.slice(i, Math.min(file.lines.length, i + 10)).join("\n");
    const hasAuthGuard = /Depends|login_required|jwt|auth/i.test(block);
    const hasValidation = /BaseModel|int\(|float\(|Schema/i.test(block);
    endpoints.push({
      method,
      path: m[2],
      file: file.relPath,
      line: i + 1,
      hasAuthGuard,
      hasValidation,
      riskLevel: !hasAuthGuard && method !== "GET" ? "high" : "ok",
    });
  }
  return endpoints;
}

export function computeBlastRadius(
  targetFile: string,
  reverseImports: Map<string, Set<string>>,
  routesByFile: Map<string, ApiEndpointInfo[]>
): BlastRadiusInfo {
  const visited = new Set<string>([targetFile]);
  const queue = [targetFile];

  while (queue.length > 0 && visited.size < 40) {
    const cur = queue.shift()!;
    const dependents = reverseImports.get(cur);
    if (!dependents) continue;
    for (const dep of dependents) {
      if (!visited.has(dep)) {
        visited.add(dep);
        queue.push(dep);
      }
    }
  }

  let affectedRoutes = 0;
  for (const f of visited) {
    affectedRoutes += (routesByFile.get(f) || []).length;
  }
  visited.delete(targetFile);

  return {
    dependentFiles: visited.size,
    affectedRoutes,
    affectedList: Array.from(visited).slice(0, 6),
  };
}

export function analyzeSurfaceAndCycles(files: ScannedFile[]): SurfaceAnalysisOutput {
  const knownFiles = new Set(files.map((f) => f.relPath));
  const forwardImports = new Map<string, string[]>();
  const reverseImports = new Map<string, Set<string>>();
  const routesByFile = new Map<string, ApiEndpointInfo[]>();
  const endpoints: ApiEndpointInfo[] = [];
  const cycles: CircularDependency[] = [];
  const findings: Finding[] = [];
  let moduleEdgesCount = 0;

  for (const file of files) {
    const imported = extractModuleImports(file, knownFiles);
    forwardImports.set(file.relPath, imported);
    moduleEdgesCount += imported.length;

    for (const dest of imported) {
      if (!reverseImports.has(dest)) reverseImports.set(dest, new Set());
      reverseImports.get(dest)!.add(file.relPath);
    }

    let fileRoutes: ApiEndpointInfo[] = [];
    if (file.language === "JavaScript" || file.language === "TypeScript") {
      fileRoutes = extractJsEndpoints(file);
    } else if (file.language === "Python") {
      fileRoutes = extractPythonEndpoints(file);
    }
    if (fileRoutes.length > 0) {
      routesByFile.set(file.relPath, fileRoutes);
      endpoints.push(...fileRoutes);
    }
  }

  const seenCycleKeys = new Set<string>();
  for (const [fileA, targets] of forwardImports.entries()) {
    for (const fileB of targets) {
      const bTargets = forwardImports.get(fileB) || [];
      if (bTargets.includes(fileA)) {
        const sorted = [fileA, fileB].sort();
        const key = `${sorted[0]}<->${sorted[1]}`;
        if (seenCycleKeys.has(key)) continue;
        seenCycleKeys.add(key);

        cycles.push({ files: [sorted[0], sorted[1]], cycle: [sorted[0], sorted[1], sorted[0]] });
        const fileObj = files.find((f) => f.relPath === sorted[0]);
        if (fileObj && !fileObj.content.includes("hexward-ignore")) {
          findings.push({
            id: createFindingId("ARCH-004", sorted[0], 1, sorted[1]),
            ruleId: "ARCH-004",
            title: `Dependencia circular detectada entre '${sorted[0]}' e '${sorted[1]}'`,
            simpleTitle: `Dois arquivos dependem um do outro em loop (${path.posix.basename(sorted[0])} e ${path.posix.basename(sorted[1])})`,
            description: `Os módulos '${sorted[0]}' e '${sorted[1]}' importam-se mutuamente, dificultando inicialização limpa, tree-shaking e testes isolados.`,
            simpleDescription: "Um arquivo chama o outro em círculo, o que pode causar travamentos difíceis de rastrear ao crescer o sistema.",
            severity: "low",
            category: "architecture",
            file: sorted[0],
            line: 1,
            snippet: extractSnippet(fileObj.lines, 1, Math.min(4, fileObj.lines.length), 0),
            recommendation: "Extraia tipos, constantes ou contratos compartilhados para um terceiro módulo independente.",
            simpleRecommendation: "Mova as funções compartilhadas entre os dois para um terceiro arquivo separado.",
            confidence: "high",
          });
        }
      }
    }
  }

  return {
    surface: { endpoints: endpoints.slice(0, 60), cycles, moduleEdgesCount },
    findings,
    reverseImports,
    routesByFile,
  };
}
