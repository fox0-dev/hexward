import { Finding, ScoreBreakdown, Severity } from "../types";

const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 26,
  high: 14,
  medium: 6,
  low: 2,
  info: 0,
};

function clampScore(raw: number): number {
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function penaltyFor(findings: Finding[], maxCap = 100): number {
  let total = 0;
  for (const f of findings) {
    total += SEVERITY_WEIGHT[f.severity] || 0;
  }
  return Math.min(maxCap, total);
}

function computeGrade(score: number): ScoreBreakdown["grade"] {
  if (score >= 97) return "A+";
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 65) return "C";
  if (score >= 50) return "D";
  return "F";
}

export function calculateScore(findings: Finding[]): ScoreBreakdown {
  const secretFindings = findings.filter((f) => f.category === "secrets");
  const sastFindings = findings.filter((f) => f.category === "sast");
  const archFindings = findings.filter((f) => f.category === "architecture" || f.category === "duplication");
  const depFindings = findings.filter((f) => f.category === "dependencies");

  const secrets = clampScore(100 - penaltyFor(secretFindings));
  const security = clampScore(100 - penaltyFor(sastFindings));
  const architecture = clampScore(100 - penaltyFor(archFindings));
  const dependencies = clampScore(100 - penaltyFor(depFindings));

  // Media ponderada dando maior peso a seguranca de codigo e exposicao de segredos
  const weighted =
    security * 0.38 +
    secrets * 0.30 +
    architecture * 0.18 +
    dependencies * 0.14;

  const overall = findings.length === 0 ? 100 : clampScore(weighted);

  return {
    overall,
    grade: computeGrade(overall),
    security,
    secrets,
    architecture,
    dependencies,
  };
}
