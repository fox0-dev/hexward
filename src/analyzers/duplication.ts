import crypto from "node:crypto";
import { DuplicateBlock, Finding } from "../types";
import { ScannedFile } from "../utils/fs-walk";
import { createFindingId, extractSnippet } from "../utils/text";

const WINDOW_SIZE = 10;
const TARGET_LANGUAGES = new Set([
  "JavaScript",
  "TypeScript",
  "Python",
  "Go",
  "Java",
  "C#",
  "PHP",
  "Ruby",
  "Rust",
]);

interface NormalizedLine {
  originalLine: number;
  normalized: string;
}

function normalizeSourceLines(file: ScannedFile): NormalizedLine[] {
  const out: NormalizedLine[] = [];

  for (let i = 0; i < file.lines.length; i++) {
    const trimmed = file.lines[i].trim();
    if (!trimmed) continue;
    if (
      trimmed.startsWith("//") ||
      trimmed.startsWith("#") ||
      trimmed.startsWith("*") ||
      trimmed.startsWith("/*") ||
      trimmed.startsWith("import ") ||
      trimmed.startsWith("export type ") ||
      trimmed.startsWith("export interface ")
    ) {
      continue;
    }
    // Ignora linhas puramente estruturais (chaves/parenteses isolados)
    if (/^[{}()[\];,]+$/.test(trimmed)) continue;

    const normalized = trimmed.replace(/\s+/g, " ");
    if (normalized.length < 14) continue;

    out.push({ originalLine: i + 1, normalized });
  }

  return out;
}

export function analyzeDuplication(
  files: ScannedFile[]
): { duplicates: DuplicateBlock[]; findings: Finding[] } {
  const seenWindows = new Map<string, { file: string; line: number; preview: string }>();
  const reportedPairs = new Set<string>();
  const duplicates: DuplicateBlock[] = [];
  const findings: Finding[] = [];

  for (const file of files) {
    if (!TARGET_LANGUAGES.has(file.language)) continue;

    const normLines = normalizeSourceLines(file);
    if (normLines.length < WINDOW_SIZE) continue;

    for (let i = 0; i <= normLines.length - WINDOW_SIZE; i++) {
      const slice = normLines.slice(i, i + WINDOW_SIZE);
      const joined = slice.map((s) => s.normalized).join("\n");
      const digest = crypto.createHash("sha256").update(joined).digest("hex").slice(0, 20);
      const currentStart = slice[0].originalLine;
      const currentEnd = slice[slice.length - 1].originalLine;

      const previous = seenWindows.get(digest);
      if (!previous) {
        seenWindows.set(digest, {
          file: file.relPath,
          line: currentStart,
          preview: slice.slice(0, 3).map((s) => s.normalized).join(" | "),
        });
        continue;
      }

      // Evita reportar janelas sobrepostas na mesma regiao
      if (previous.file === file.relPath && Math.abs(previous.line - currentStart) < WINDOW_SIZE * 2) {
        continue;
      }

      const pairKey = `${previous.file}:${Math.floor(previous.line / 20)}->${file.relPath}:${Math.floor(currentStart / 20)}`;
      if (reportedPairs.has(pairKey)) continue;
      reportedPairs.add(pairKey);

      const blockCount = Math.max(WINDOW_SIZE, currentEnd - currentStart + 1);
      duplicates.push({
        linesCount: blockCount,
        firstFile: previous.file,
        firstStartLine: previous.line,
        secondFile: file.relPath,
        secondStartLine: currentStart,
        preview: previous.preview.slice(0, 140),
      });

      findings.push({
        id: createFindingId("DUP-001", file.relPath, currentStart, previous.file),
        ruleId: "DUP-001",
        title: `Bloco de codigo duplicado com '${previous.file}:${previous.line}'`,
        description: `Sequencia identica de pelo menos ${WINDOW_SIZE} instrucoes significativas repetida entre '${previous.file}' (linha ${previous.line}) e '${file.relPath}' (linha ${currentStart}).`,
        severity: "low",
        category: "duplication",
        file: file.relPath,
        line: currentStart,
        endLine: currentEnd,
        snippet: extractSnippet(file.lines, currentStart, Math.min(currentEnd, currentStart + 5)),
        recommendation:
          "Extraia a logica compartilhada para um modulo utilitario unico para evitar divergencia em futuras correcoes.",
        confidence: "high",
      });

      // Avanca o cursor para nao inundar o relatorio com cada linha subsequente do mesmo bloco
      i += WINDOW_SIZE - 1;
    }
  }

  return { duplicates: duplicates.slice(0, 25), findings: findings.slice(0, 25) };
}
