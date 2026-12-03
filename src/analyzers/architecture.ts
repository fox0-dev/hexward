import ts from "typescript";
import { FileMetric, Finding } from "../types";
import { ScannedFile } from "../utils/fs-walk";
import { createFindingId, extractSnippet } from "../utils/text";

const MONOLITH_WARN_LINES = 450;
const MONOLITH_HIGH_LINES = 1000;
const INLINE_HTML_ASSET_LIMIT = 150;
const COMPLEXITY_WARN_LIMIT = 20;
const COMPLEXITY_HIGH_LIMIT = 35;

function countCodeLines(lines: string[]): number {
  let count = 0;
  for (const raw of lines) {
    const t = raw.trim();
    if (!t || t.startsWith("//") || t.startsWith("#") || t.startsWith("*") || t.startsWith("/*")) {
      continue;
    }
    count++;
  }
  return count;
}

function isFunctionLike(node: ts.Node): node is ts.FunctionLikeDeclaration {
  return (
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node)
  );
}

function inferFunctionName(node: ts.FunctionLikeDeclaration, sf: ts.SourceFile): string {
  if (node.name && ts.isIdentifier(node.name)) return node.name.text;
  if (node.parent && ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name)) {
    return node.parent.name.text;
  }
  if (node.parent && ts.isPropertyAssignment(node.parent)) {
    return node.parent.name.getText(sf);
  }
  return "anonymous";
}

function measureNodeComplexity(fnNode: ts.Node): number {
  let score = 1;

  function walk(node: ts.Node): void {
    if (node !== fnNode && isFunctionLike(node)) {
      // Nao acumula funcoes internas aninhadas na complexidade da funcao externa
      return;
    }
    switch (node.kind) {
      case ts.SyntaxKind.IfStatement:
      case ts.SyntaxKind.ForStatement:
      case ts.SyntaxKind.ForInStatement:
      case ts.SyntaxKind.ForOfStatement:
      case ts.SyntaxKind.WhileStatement:
      case ts.SyntaxKind.DoStatement:
      case ts.SyntaxKind.CaseClause:
      case ts.SyntaxKind.CatchClause:
      case ts.SyntaxKind.ConditionalExpression:
        score++;
        break;
      case ts.SyntaxKind.BinaryExpression: {
        const op = (node as ts.BinaryExpression).operatorToken.kind;
        if (
          op === ts.SyntaxKind.AmpersandAmpersandToken ||
          op === ts.SyntaxKind.BarBarToken ||
          op === ts.SyntaxKind.QuestionQuestionToken
        ) {
          score++;
        }
        break;
      }
    }
    ts.forEachChild(node, walk);
  }

  walk(fnNode);
  return score;
}

function inspectJsComplexity(
  file: ScannedFile
): { maxComplexity: number; maxFnName?: string; findings: Finding[] } {
  const findings: Finding[] = [];
  let maxComplexity = 1;
  let maxFnName: string | undefined;

  const sf = ts.createSourceFile(
    file.relPath,
    file.content,
    ts.ScriptTarget.ES2022,
    true,
    file.ext.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );

  function visit(node: ts.Node): void {
    if (isFunctionLike(node)) {
      const complexity = measureNodeComplexity(node);
      const fnName = inferFunctionName(node, sf);
      if (complexity > maxComplexity) {
        maxComplexity = complexity;
        maxFnName = fnName;
      }

      if (complexity > COMPLEXITY_WARN_LIMIT) {
        const pos = sf.getLineAndCharacterOfPosition(node.getStart(sf));
        const line = pos.line + 1;
        const isHigh = complexity >= COMPLEXITY_HIGH_LIMIT;

        findings.push({
          id: createFindingId("ARCH-003", file.relPath, line, fnName),
          ruleId: "ARCH-003",
          title: `Complexidade ciclomatica elevada (${complexity}) em '${fnName}'`,
          description: `A funcao '${fnName}' possui ${complexity} caminhos de decisao independentes (limite recomendado: ${COMPLEXITY_WARN_LIMIT}), dificultando testes unitarios e manutencao segura.`,
          severity: isHigh ? "high" : "medium",
          category: "architecture",
          file: file.relPath,
          line,
          snippet: extractSnippet(file.lines, line, Math.min(file.lines.length, line + 4)),
          recommendation:
            "Extraia validacoes, transformacoes e handlers especificos em funcoes auxiliares menores com responsabilidade unica.",
          confidence: "high",
        });
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sf);
  return { maxComplexity, maxFnName, findings };
}

function countInlineHtmlAssets(content: string): { scriptLines: number; styleLines: number } {
  let scriptLines = 0;
  let styleLines = 0;

  for (const m of content.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    if (m[1].trim()) scriptLines += m[1].split(/\r?\n/).length;
  }
  for (const m of content.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    if (m[1].trim()) styleLines += m[1].split(/\r?\n/).length;
  }
  return { scriptLines, styleLines };
}

export function analyzeArchitecture(
  files: ScannedFile[]
): { metrics: FileMetric[]; allMetrics: Map<string, FileMetric>; findings: Finding[] } {
  const metrics: FileMetric[] = [];
  const allMetrics = new Map<string, FileMetric>();
  const findings: Finding[] = [];

  for (const file of files) {
    if (file.language === "JSON" || file.language === "YAML" || file.language === "Other") {
      continue;
    }

    const totalLines = file.lines.length;
    const codeLines = countCodeLines(file.lines);
    let maxComplexity = 1;
    let maxFnName: string | undefined;
    let mixedConcerns = false;

    if (file.language === "JavaScript" || file.language === "TypeScript") {
      const comp = inspectJsComplexity(file);
      maxComplexity = comp.maxComplexity;
      maxFnName = comp.maxFnName;
      findings.push(...comp.findings);
    }

    if (file.language === "HTML") {
      const { scriptLines, styleLines } = countInlineHtmlAssets(file.content);
      if (scriptLines > INLINE_HTML_ASSET_LIMIT || styleLines > INLINE_HTML_ASSET_LIMIT) {
        mixedConcerns = true;
        findings.push({
          id: createFindingId("ARCH-002", file.relPath, 1),
          ruleId: "ARCH-002",
          title: `Acoplamento excessivo de JS/CSS inline em '${file.relPath}'`,
          description: `O documento HTML embute ${scriptLines} linhas de <script> e ${styleLines} linhas de <style> no mesmo arquivo, prejudicando cache HTTP, politica CSP (unsafe-inline) e modularizacao.`,
          severity: scriptLines + styleLines > 800 ? "high" : "medium",
          category: "architecture",
          file: file.relPath,
          line: 1,
          snippet: extractSnippet(file.lines, 1, Math.min(5, totalLines), 0),
          recommendation:
            "Separe estilos em arquivos .css dedicados e mova a logica de interface para modulos JavaScript externos (<script type=\"module\" src=\"...\">).",
          confidence: "high",
        });
      }
    }

    if (totalLines > MONOLITH_WARN_LINES) {
      const isSevere = totalLines >= MONOLITH_HIGH_LINES;
      findings.push({
        id: createFindingId("ARCH-001", file.relPath, 1),
        ruleId: "ARCH-001",
        title: `Arquivo monolitico detectado (${totalLines} linhas)`,
        description: `O arquivo '${file.relPath}' concentra ${totalLines} linhas (${codeLines} linhas uteis de codigo), indicando acumulo de multiplas responsabilidades no mesmo modulo.`,
        severity: isSevere ? "high" : "medium",
        category: "architecture",
        file: file.relPath,
        line: 1,
        snippet: extractSnippet(file.lines, 1, Math.min(4, totalLines), 0),
        recommendation:
          "Divida o modulo em camadas independentes (ex.: rotas, servicos de dominio, acesso a dados e middlewares).",
        confidence: "high",
      });
    }

    const entry: FileMetric = {
      file: file.relPath,
      language: file.language,
      lines: totalLines,
      codeLines,
      maxFunctionComplexity: maxComplexity,
      maxFunctionName: maxFnName,
      mixedConcerns,
    };
    metrics.push(entry);
    allMetrics.set(file.relPath, entry);
  }

  const sortedHotspots = metrics
    .sort((a, b) => b.maxFunctionComplexity * 12 + b.codeLines - (a.maxFunctionComplexity * 12 + a.codeLines))
    .slice(0, 25);

  return { metrics: sortedHotspots, allMetrics, findings };
}
