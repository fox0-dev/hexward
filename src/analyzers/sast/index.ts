import { Finding } from "../../types";
import { ScannedFile } from "../../utils/fs-walk";
import { analyzeJsTsAst } from "./ast-js";
import { analyzePolyglotSast } from "./polyglot";

const JS_TS_LANGUAGES = new Set(["JavaScript", "TypeScript"]);

export function analyzeSast(files: ScannedFile[]): Finding[] {
  const findings: Finding[] = [];

  for (const file of files) {
    if (JS_TS_LANGUAGES.has(file.language)) {
      findings.push(...analyzeJsTsAst(file));
    } else {
      findings.push(...analyzePolyglotSast(file));
    }
  }

  return findings;
}
