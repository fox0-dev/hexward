import crypto from "node:crypto";
import { CodeLine } from "../types";

export function shannonEntropy(input: string): number {
  if (!input || input.length === 0) return 0;
  const freq = new Map<string, number>();
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    freq.set(ch, (freq.get(ch) || 0) + 1);
  }

  let entropy = 0;
  const len = input.length;
  for (const count of freq.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

export function extractSnippet(
  lines: string[],
  targetLine: number,
  endLine = targetLine,
  contextRadius = 2
): CodeLine[] {
  const start = Math.max(1, targetLine - contextRadius);
  const end = Math.min(lines.length, Math.max(targetLine, endLine) + contextRadius);
  const out: CodeLine[] = [];

  for (let ln = start; ln <= end; ln++) {
    const raw = lines[ln - 1] ?? "";
    const clipped = raw.length > 220 ? `${raw.slice(0, 217)}...` : raw;
    out.push({
      lineNumber: ln,
      content: clipped,
      highlight: ln >= targetLine && ln <= Math.max(targetLine, endLine),
    });
  }
  return out;
}

export function maskSecretValue(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length <= 8) return "*".repeat(trimmed.length);
  return `${trimmed.slice(0, 4)}${"*".repeat(Math.min(12, trimmed.length - 8))}${trimmed.slice(-4)}`;
}

export function createFindingId(ruleId: string, file: string, line: number, extra = ""): string {
  return crypto
    .createHash("sha256")
    .update(`${ruleId}:${file}:${line}:${extra}`)
    .digest("hex")
    .slice(0, 12);
}

export function buildLineIndex(content: string): number[] {
  const offsets = [0];
  for (let i = 0; i < content.length; i++) {
    if (content.charCodeAt(i) === 10) {
      offsets.push(i + 1);
    }
  }
  return offsets;
}

export function offsetToLine(lineOffsets: number[], pos: number): number {
  let low = 0;
  let high = lineOffsets.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    if (lineOffsets[mid] <= pos) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return Math.max(1, high + 1);
}
