import { ScanReport, Severity } from "../types";

const ANSI = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  magenta: "\x1b[35m",
};

function colorSeverity(sev: Severity): string {
  switch (sev) {
    case "critical": return `${ANSI.bold}${ANSI.magenta}CRITICAL${ANSI.reset}`;
    case "high": return `${ANSI.bold}${ANSI.red}HIGH    ${ANSI.reset}`;
    case "medium": return `${ANSI.yellow}MEDIUM  ${ANSI.reset}`;
    case "low": return `${ANSI.cyan}LOW     ${ANSI.reset}`;
    default: return `${ANSI.dim}INFO    ${ANSI.reset}`;
  }
}

function colorGrade(grade: string): string {
  if (grade.startsWith("A")) return `${ANSI.bold}${ANSI.green}${grade}${ANSI.reset}`;
  if (grade === "B") return `${ANSI.cyan}${grade}${ANSI.reset}`;
  if (grade === "C") return `${ANSI.yellow}${grade}${ANSI.reset}`;
  return `${ANSI.bold}${ANSI.red}${grade}${ANSI.reset}`;
}

export function printTerminalReport(report: ScanReport): void {
  const s = report.summary;
  console.log("");
  console.log(`${ANSI.bold}hexward${ANSI.reset} v1.0.0 - Relatorio de Auditoria Estatica`);
  console.log(`${ANSI.dim}--------------------------------------------------------------------${ANSI.reset}`);
  console.log(`Alvo       : ${report.targetName} (${report.targetPath})`);
  console.log(`Escopo     : ${s.totalFiles} arquivos | ${s.totalLines} linhas | ${s.durationMs}ms`);
  console.log(
    `Score      : ${ANSI.bold}${report.score.overall}/100${ANSI.reset} [${colorGrade(report.score.grade)}] ` +
      `${ANSI.dim}(SAST: ${report.score.security} | Segredos: ${report.score.secrets} | Arq: ${report.score.architecture} | Deps: ${report.score.dependencies})${ANSI.reset}`
  );
  console.log(
    `Severidade : ${s.bySeverity.critical} critical | ${s.bySeverity.high} high | ${s.bySeverity.medium} medium | ${s.bySeverity.low} low`
  );
  console.log(`${ANSI.dim}--------------------------------------------------------------------${ANSI.reset}`);

  if (report.findings.length === 0) {
    console.log(`${ANSI.green}[OK] Nenhum problema de seguranca ou arquitetura encontrado.${ANSI.reset}\n`);
    return;
  }

  console.log("");
  const previewList = report.findings.slice(0, 30);
  for (const f of previewList) {
    console.log(`${colorSeverity(f.severity)} ${ANSI.bold}${f.ruleId}${ANSI.reset}  ${f.title}`);
    console.log(`         ${ANSI.dim}${f.file}:${f.line}${f.cwe ? ` (${f.cwe})` : ""}${ANSI.reset}`);
    console.log(`         -> ${f.recommendation}`);
    console.log("");
  }

  if (report.findings.length > previewList.length) {
    console.log(
      `${ANSI.dim}... e mais ${report.findings.length - previewList.length} achado(s). Use --format json ou 'hexward serve' para inspecao completa.${ANSI.reset}\n`
    );
  }
}

export function shouldFailBuild(report: ScanReport, failOn?: string): boolean {
  if (!failOn || failOn === "none") return false;
  const order: Severity[] = ["critical", "high", "medium", "low", "info"];
  const idx = order.indexOf(failOn.toLowerCase() as Severity);
  if (idx < 0) return false;

  for (let i = 0; i <= idx; i++) {
    if (report.summary.bySeverity[order[i]] > 0) {
      return true;
    }
  }
  return false;
}
