import { Finding, ScanReport, Severity } from "../types";

function toSarifLevel(severity: Severity): "error" | "warning" | "note" {
  if (severity === "critical" || severity === "high") return "error";
  if (severity === "medium") return "warning";
  return "note";
}

export function toSarifReport(report: ScanReport): Record<string, unknown> {
  const rulesMap = new Map<string, Finding>();
  for (const f of report.findings) {
    if (!rulesMap.has(f.ruleId)) {
      rulesMap.set(f.ruleId, f);
    }
  }

  const rules = Array.from(rulesMap.values()).map((f) => ({
    id: f.ruleId,
    shortDescription: { text: f.title },
    fullDescription: { text: f.description },
    help: { text: f.recommendation },
    properties: {
      category: f.category,
      ...(f.cwe ? { tags: [f.cwe, ...(f.owasp ? [f.owasp] : [])] } : {}),
    },
  }));

  const results = report.findings.map((f) => ({
    ruleId: f.ruleId,
    level: toSarifLevel(f.severity),
    message: {
      text: `${f.title} - ${f.recommendation}`,
    },
    locations: [
      {
        physicalLocation: {
          artifactLocation: {
            uri: f.file,
          },
          region: {
            startLine: f.line,
            ...(f.endLine ? { endLine: f.endLine } : {}),
            ...(f.column ? { startColumn: f.column } : {}),
          },
        },
      },
    ],
  }));

  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "hexward",
            version: "1.0.0",
            informationUri: "https://github.com/fox0-dev/hexward",
            rules,
          },
        },
        results,
      },
    ],
  };
}

export function toMarkdownReport(report: ScanReport): string {
  const lines: string[] = [];
  lines.push(`# Relatorio de Auditoria - ${report.targetName}`);
  lines.push("");
  lines.push(`- **Data:** ${new Date(report.scannedAt).toLocaleString("pt-BR")}`);
  lines.push(`- **Score Geral:** ${report.score.overall}/100 (Conceito **${report.score.grade}**)`);
  lines.push(`- **Arquivos Analisados:** ${report.summary.totalFiles} (${report.summary.totalLines} linhas em ${report.summary.durationMs}ms)`);
  lines.push("");
  lines.push("## Resumo por Severidade");
  lines.push("");
  lines.push("| Critico | Alto | Medio | Baixo | Info |");
  lines.push("| :---: | :---: | :---: | :---: | :---: |");
  lines.push(
    `| ${report.summary.bySeverity.critical} | ${report.summary.bySeverity.high} | ${report.summary.bySeverity.medium} | ${report.summary.bySeverity.low} | ${report.summary.bySeverity.info} |`
  );
  lines.push("");

  if (report.findings.length === 0) {
    lines.push("Nenhum problema de seguranca ou arquitetura identificado.");
    return lines.join("\n");
  }

  lines.push("## Achados Detalhados");
  lines.push("");

  for (const f of report.findings) {
    lines.push(`### [${f.severity.toUpperCase()}] ${f.ruleId} - ${f.title}`);
    lines.push(`- **Arquivo:** \`${f.file}:${f.line}\``);
    if (f.cwe) lines.push(`- **Referencia:** ${f.cwe}${f.owasp ? ` / ${f.owasp}` : ""}`);
    lines.push(`- **Diagnostico:** ${f.description}`);
    lines.push(`- **Recomendacao:** ${f.recommendation}`);
    if (f.suggestedPatch) {
      lines.push("");
      lines.push("```diff");
      lines.push(f.suggestedPatch);
      lines.push("```");
    }
    lines.push("");
  }

  return lines.join("\n");
}
