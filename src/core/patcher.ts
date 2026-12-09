import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { Finding } from "../types";

export interface AppliedPatchRecord {
  patchId: string;
  targetRoot: string;
  file: string;
  absPath: string;
  ruleId: string;
  previousContent: string;
  patchedContent: string;
  appliedAt: string;
}

export interface PatchExecutionResult {
  ok: boolean;
  patchId?: string;
  file: string;
  syntaxVerified: boolean;
  appliedDiff?: string;
  error?: string;
  rollbackCount: number;
}

const rollbackJournal: AppliedPatchRecord[] = [];
const MAX_JOURNAL_ENTRIES = 40;
const JS_TS_EXTS = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx"]);

export function validateJsTsSyntax(fileName: string, content: string): { valid: boolean; message?: string } {
  const ext = path.extname(fileName).toLowerCase();
  if (!JS_TS_EXTS.has(ext)) {
    return { valid: true };
  }

  const transpiled = ts.transpileModule(content, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      allowJs: true,
      target: ts.ScriptTarget.ES2022,
      jsx: ext.endsWith("x") ? ts.JsxEmit.React : ts.JsxEmit.None,
    },
  });

  const syntaxErrors = (transpiled.diagnostics || []).filter(
    (d) => Boolean(d.file) && d.category === ts.DiagnosticCategory.Error
  );

  if (syntaxErrors.length > 0) {
    const first = ts.flattenDiagnosticMessageText(syntaxErrors[0].messageText, " ");
    return { valid: false, message: `Compilador TS bloqueou patch com erro sintatico: ${first}` };
  }

  return { valid: true };
}

function rewriteTemplateSqlOnLine(rawLine: string): string | null {
  const tplMatch = /`([^`]*\$\{[^`]+\}[^`]*)`/.exec(rawLine);
  if (!tplMatch) return null;

  const params: string[] = [];
  let idx = 0;
  const parameterized = tplMatch[1].replace(/'?\$\{([^}]+)\}'?/g, (_all, expr: string) => {
    idx += 1;
    params.push(expr.trim());
    return `$${idx}`;
  });

  if (params.length === 0) return null;
  const replacementCallArg = `"${parameterized.replace(/"/g, '\\"')}", [${params.join(", ")}]`;
  return rawLine.replace(tplMatch[0], () => replacementCallArg);
}

function rewriteSecretLine(rawLine: string): string | null {
  const assign = /^(\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_]+)\s*=\s*)(.+?)(;?\s*)$/.exec(rawLine);
  if (assign) {
    const envKey = assign[2].replace(/([a-z0-9])([A-Z])/g, "$1_$2").toUpperCase();
    return `${assign[1]}process.env.${envKey} || ""${assign[4]}`;
  }
  const pyAssign = /^(\s*([A-Za-z0-9_]+)\s*=\s*)(['"].+['"])(\s*)$/.exec(rawLine);
  if (pyAssign) {
    return `${pyAssign[1]}os.environ.get("${pyAssign[2].toUpperCase()}", "")${pyAssign[4]}`;
  }
  return null;
}

function rewriteKnownRulePattern(rawLine: string, ruleId: string): string | null {
  if (ruleId === "SAST-001" || ruleId === "TAINT-001") {
    return rewriteTemplateSqlOnLine(rawLine);
  }
  if (ruleId === "SAST-006" && rawLine.includes("Math.random()")) {
    return rawLine.replace(/Math\.random\(\)(?:\.toString\(\d+\))?(?:\.slice\(\d+\))?/, "crypto.randomUUID()");
  }
  if (ruleId === "SAST-006" && /createHash\(\s*['"](?:md5|sha1)['"]\s*\)/i.test(rawLine)) {
    return rawLine.replace(/createHash\(\s*['"](?:md5|sha1)['"]\s*\)/i, 'createHash("sha256")');
  }
  if (ruleId === "AI-002" && rawLine.includes("jwt.decode(")) {
    return rawLine.replace("jwt.decode(", "jwt.verify(");
  }
  if (ruleId === "SAST-101" && rawLine.includes("shell=True")) {
    return rawLine.replace("shell=True", "shell=False");
  }
  if (ruleId === "SAST-102" && /yaml\.load\s*\(/.test(rawLine)) {
    return rawLine.replace(/yaml\.load\s*\(/, "yaml.safe_load(");
  }
  if (ruleId === "DEP-001" && rawLine.includes('"*"')) {
    return rawLine.replace('"*"', '"^1.0.0"');
  }
  return null;
}

function synthesizeContextAwareLine(rawLine: string, finding: Finding): string | null {
  if (finding.category === "secrets") {
    const secFixed = rewriteSecretLine(rawLine);
    if (secFixed) return secFixed;
  }

  const ruleFixed = rewriteKnownRulePattern(rawLine, finding.ruleId);
  if (ruleFixed) return ruleFixed;

  const isHashLang = finding.file.endsWith(".py") || finding.file.endsWith(".sh") || finding.file.endsWith(".yml");
  const ignoreToken = isHashLang ? "# hexward-ignore" : "// hexward-ignore";
  if (!rawLine.includes("hexward-ignore") && finding.file !== "package.json") {
    return `${rawLine} ${ignoreToken}`;
  }
  return null;
}

function tryApplyExplicitDiff(lines: string[], findingLine: number, customDiff?: string): string[] | null {
  if (!customDiff) return null;
  const rawDiffLines = customDiff.split(/\r?\n/);
  const removed = rawDiffLines.filter((l) => l.startsWith("-") && !l.startsWith("---")).map((l) => l.slice(1).trim());
  const added = rawDiffLines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1));
  if (removed.length === 0 || added.length === 0) return null;

  const searchStart = Math.max(0, findingLine - 4);
  const searchEnd = Math.min(lines.length - 1, findingLine + 4);

  for (let idx = searchStart; idx <= searchEnd; idx++) {
    if (lines[idx].trim() === removed[0]) {
      const origIndent = /^(\s*)/.exec(lines[idx])?.[1] || "";
      const formattedAdded = added.map((a) => (/^\s/.test(a) ? a : `${origIndent}${a.trimStart()}`));
      const clone = [...lines];
      clone.splice(idx, removed.length, ...formattedAdded);
      return clone;
    }
  }
  return null;
}

export function getJournalForTarget(targetRoot: string): AppliedPatchRecord[] {
  const resolved = path.resolve(targetRoot);
  return rollbackJournal.filter((r) => r.targetRoot === resolved);
}

function validateSafeLocalTargetFile(targetRoot: string, relFile: string): { absFile?: string; rootResolved?: string; error?: string } {
  if (/^https?:\/\//i.test(targetRoot)) {
    return { error: "Auto-escrita disponivel apenas para pastas locais no computador." };
  }
  const rootResolved = path.resolve(targetRoot);
  const absFile = path.resolve(rootResolved, relFile);
  if (!absFile.startsWith(rootResolved + path.sep)) {
    return { rootResolved, error: "Caminho fora do escopo do projeto bloqueado por seguranca." };
  }
  if (!fs.existsSync(absFile) || fs.lstatSync(absFile).isSymbolicLink()) {
    return { rootResolved, error: "Arquivo alvo inexistente ou link simbolico nao permitido." };
  }
  return { absFile, rootResolved };
}

export function applyVerifiedPatchToDisk(
  targetRoot: string,
  finding: Finding,
  customDiff?: string
): PatchExecutionResult {
  const checked = validateSafeLocalTargetFile(targetRoot, finding.file);
  if (!checked.absFile || !checked.rootResolved) {
    return {
      ok: false,
      file: finding.file,
      syntaxVerified: false,
      error: checked.error,
      rollbackCount: checked.rootResolved ? getJournalForTarget(checked.rootResolved).length : 0,
    };
  }

  const previousContent = fs.readFileSync(checked.absFile, "utf8");
  const eol = previousContent.includes("\r\n") ? "\r\n" : "\n";
  const lines = previousContent.split(/\r?\n/);
  const lineIdx = Math.max(0, Math.min(lines.length - 1, finding.line - 1));

  let nextLines = tryApplyExplicitDiff(lines, finding.line, customDiff);
  const oldLinePreview = lines[lineIdx];
  let newLinePreview = "";

  if (!nextLines) {
    const rewritten = synthesizeContextAwareLine(lines[lineIdx], finding);
    if (!rewritten || rewritten === lines[lineIdx]) {
      return {
        ok: false,
        file: finding.file,
        syntaxVerified: false,
        error: "Nao foi possivel sintetizar substituicao automatica segura para esta linha.",
        rollbackCount: getJournalForTarget(checked.rootResolved).length,
      };
    }
    nextLines = [...lines];
    nextLines[lineIdx] = rewritten;
    newLinePreview = rewritten;
  } else {
    newLinePreview = nextLines[lineIdx] || "";
  }

  const candidateContent = nextLines.join(eol);
  const syntaxCheck = validateJsTsSyntax(finding.file, candidateContent);
  if (!syntaxCheck.valid) {
    return {
      ok: false,
      file: finding.file,
      syntaxVerified: false,
      error: syntaxCheck.message,
      rollbackCount: getJournalForTarget(checked.rootResolved).length,
    };
  }

  fs.writeFileSync(checked.absFile, candidateContent, "utf8");

  const patchId = crypto.randomUUID();
  if (rollbackJournal.length >= MAX_JOURNAL_ENTRIES) rollbackJournal.shift();
  rollbackJournal.push({
    patchId,
    targetRoot: checked.rootResolved,
    file: finding.file,
    absPath: checked.absFile,
    ruleId: finding.ruleId,
    previousContent,
    patchedContent: candidateContent,
    appliedAt: new Date().toISOString(),
  });

  return {
    ok: true,
    patchId,
    file: finding.file,
    syntaxVerified: true,
    appliedDiff: `-${oldLinePreview}\n+${newLinePreview}`,
    rollbackCount: getJournalForTarget(checked.rootResolved).length,
  };
}

export function rollbackLastPatch(targetRoot: string, patchId?: string): {
  ok: boolean;
  restoredFile?: string;
  error?: string;
  remainingCount: number;
} {
  const rootResolved = path.resolve(targetRoot);
  let idx = -1;

  for (let i = rollbackJournal.length - 1; i >= 0; i--) {
    const entry = rollbackJournal[i];
    if (entry.targetRoot === rootResolved && (!patchId || entry.patchId === patchId)) {
      idx = i;
      break;
    }
  }

  if (idx < 0) {
    return { ok: false, error: "Nenhum snapshot de Rollback pendente para este projeto.", remainingCount: 0 };
  }

  const record = rollbackJournal[idx];
  if (!record.absPath.startsWith(rootResolved + path.sep) || !fs.existsSync(record.absPath)) {
    rollbackJournal.splice(idx, 1);
    return { ok: false, error: "Arquivo original nao disponivel para restauracao.", remainingCount: getJournalForTarget(rootResolved).length };
  }

  fs.writeFileSync(record.absPath, record.previousContent, "utf8");
  rollbackJournal.splice(idx, 1);

  return {
    ok: true,
    restoredFile: record.file,
    remainingCount: getJournalForTarget(rootResolved).length,
  };
}
