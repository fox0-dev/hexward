import { Finding } from "../../types";
import { ScannedFile } from "../../utils/fs-walk";
import { analyzeAiCodeSmells } from "./ai-smells";
import { analyzeJsTsAst } from "./ast-js";
import { analyzePolyglotSast } from "./polyglot";
import { analyzeJsTaint } from "./taint-js";

const JS_TS_LANGUAGES = new Set(["JavaScript", "TypeScript"]);

function mergeJsFindings(astList: Finding[], taintList: Finding[], aiList: Finding[]): Finding[] {
  const out = [...astList];
  const indexByLocCwe = new Map<string, Finding>();

  for (const item of out) {
    indexByLocCwe.set(`${item.file}:${item.line}:${item.cwe || item.ruleId}`, item);
  }

  for (const tf of taintList) {
    const key = `${tf.file}:${tf.line}:${tf.cwe || tf.ruleId}`;
    const existing = indexByLocCwe.get(key);
    if (existing) {
      existing.taintFlow = tf.taintFlow;
      existing.simpleTitle = existing.simpleTitle || tf.simpleTitle;
      existing.simpleDescription = existing.simpleDescription || tf.simpleDescription;
      existing.simpleRecommendation = existing.simpleRecommendation || tf.simpleRecommendation;
    } else {
      out.push(tf);
      indexByLocCwe.set(key, tf);
    }
  }

  for (const af of aiList) {
    const key = `${af.file}:${af.line}:${af.ruleId}`;
    if (!indexByLocCwe.has(key)) {
      out.push(af);
      indexByLocCwe.set(key, af);
    }
  }

  return out;
}

export function analyzeSast(files: ScannedFile[]): Finding[] {
  const findings: Finding[] = [];

  for (const file of files) {
    if (JS_TS_LANGUAGES.has(file.language)) {
      const astFindings = analyzeJsTsAst(file);
      const taintFindings = analyzeJsTaint(file);
      const aiFindings = analyzeAiCodeSmells(file);
      findings.push(...mergeJsFindings(astFindings, taintFindings, aiFindings));
    } else {
      findings.push(...analyzePolyglotSast(file));
    }
  }

  return findings;
}
