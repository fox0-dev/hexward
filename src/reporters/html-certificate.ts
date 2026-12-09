import { ScanReport } from "../types";

function esc(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildInlineRadarSvg(report: ScanReport): string {
  const s = report.score;
  const vals = [s.security, s.secrets, s.architecture, s.dependencies, s.overall];
  const labels = ["SAST", "Segredos", "Arquitetura", "Pacotes", "Geral"];
  const cx = 120;
  const cy = 96;
  const r = 64;

  const toPt = (idx: number, ratio: number): string => {
    const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / 5;
    return `${(cx + Math.cos(ang) * r * ratio).toFixed(1)},${(cy + Math.sin(ang) * r * ratio).toFixed(1)}`;
  };

  const outer = [0, 1, 2, 3, 4].map((i) => toPt(i, 1)).join(" ");
  const mid = [0, 1, 2, 3, 4].map((i) => toPt(i, 0.55)).join(" ");
  const poly = vals.map((v, i) => toPt(i, Math.max(0.1, v / 100))).join(" ");
  const stroke = s.overall >= 90 ? "#10b981" : s.overall >= 70 ? "#6366f1" : "#f59e0b";

  const textNodes = labels
    .map((lb, i) => {
      const [x, y] = toPt(i, 1.25).split(",");
      return `<text x="${x}" y="${y}" text-anchor="middle" fill="#475569" font-size="10" font-family="monospace">${lb} ${vals[i]}</text>`;
    })
    .join("");

  return `<svg viewBox="0 0 240 192" width="240" height="192" xmlns="http://www.w3.org/2000/svg">
    <polygon points="${outer}" fill="none" stroke="#cbd5e1" stroke-width="1"/>
    <polygon points="${mid}" fill="none" stroke="#e2e8f0" stroke-width="1"/>
    <polygon points="${poly}" fill="${stroke}26" stroke="${stroke}" stroke-width="2.5"/>
    ${textNodes}
  </svg>`;
}

export function toHtmlCertificate(
  report: ScanReport,
  langMode: "simple" | "engineer" = "simple",
  initialScore?: number
): string {
  const isSimple = langMode === "simple";
  const sc = report.score.overall;
  const accent = sc >= 90 ? "#059669" : sc >= 75 ? "#4f46e5" : "#d97706";
  const evolutionHtml =
    typeof initialScore === "number" && initialScore !== sc
      ? `<div class="evo">Evolução nesta sessão: <strong>${initialScore}/100</strong> -&gt; <strong>${sc}/100 (${esc(report.score.grade)})</strong></div>`
      : "";

  const rows = report.findings
    .slice(0, 40)
    .map((f) => {
      const title = isSimple ? f.simpleTitle || f.title : `${f.ruleId} · ${f.title}`;
      const desc = isSimple ? f.simpleDescription || f.description : f.description;
      const rec = isSimple ? f.simpleRecommendation || f.recommendation : f.recommendation;
      return `<tr>
        <td><span class="sev sev-${esc(f.severity)}">${esc(f.severity.toUpperCase())}</span></td>
        <td><strong>${esc(title)}</strong><div class="sub">${esc(desc)}</div></td>
        <td class="mono">${esc(f.file)}:${f.line}</td>
        <td>${esc(rec)}</td>
      </tr>`;
    })
    .join("");

  const emptyRow = `<tr><td colspan="4" class="clean">Nenhuma vulnerabilidade ou falha arquitetural encontrada. Projeto certificado com integridade máxima!</td></tr>`;

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <title>Certificado HexWard 2.0 · ${esc(report.targetName)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f1f5f9; color: #0f172a; margin: 0; padding: 32px; }
    .sheet { max-width: 980px; margin: 0 auto; background: #ffffff; border-radius: 18px; border: 1px solid #cbd5e1; padding: 32px; box-shadow: 0 16px 40px rgba(15,23,42,0.08); }
    .head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 20px; gap: 20px; flex-wrap: wrap; }
    .brand { font-weight: 900; letter-spacing: 0.14em; color: #4f46e5; font-size: 14px; }
    h1 { margin: 6px 0 4px; font-size: 24px; }
    .meta { color: #64748b; font-size: 13px; }
    .hero { display: flex; justify-content: space-between; align-items: center; gap: 24px; padding: 20px 0; border-bottom: 1px solid #e2e8f0; flex-wrap: wrap; }
    .score-num { font-size: 52px; font-weight: 900; color: ${accent}; line-height: 1; }
    .evo { margin-top: 8px; display: inline-block; padding: 5px 10px; border-radius: 8px; background: #ecfdf5; color: #047857; font-size: 13px; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 20px 0; }
    .kpi { padding: 12px 14px; border-radius: 12px; background: #f8fafc; border: 1px solid #e2e8f0; font-size: 13px; }
    .kpi b { display: block; font-size: 18px; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-top: 12px; }
    th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
    th { background: #f8fafc; color: #475569; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
    .sub { color: #64748b; font-size: 12px; margin-top: 3px; }
    .mono { font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
    .sev { padding: 3px 7px; border-radius: 6px; font-size: 11px; font-weight: 700; }
    .sev-critical, .sev-high { background: #ffe4e6; color: #be123c; }
    .sev-medium { background: #fef3c7; color: #b45309; }
    .sev-low, .sev-info { background: #e0f2fe; color: #0369a1; }
    .clean { text-align: center; padding: 24px; color: #047857; font-weight: 700; background: #ecfdf5; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div>
        <div class="brand">HEXWARD 2.0 · ${isSimple ? "LAUDO EXECUTIVO EM LINGUAGEM SIMPLES" : "DOSSIÊ TÉCNICO DE ENGENHARIA APPSEC"}</div>
        <h1>${esc(report.targetName)}</h1>
        <div class="meta">Gerado em ${esc(report.scannedAt)} · ${report.summary.totalFiles} arquivos (${report.summary.totalLines} linhas) · ${report.summary.durationMs}ms</div>
      </div>
      <div>${buildInlineRadarSvg(report)}</div>
    </div>
    <div class="hero">
      <div>
        <div class="meta">${isSimple ? "Índice Geral de Saúde e Segurança" : "Score Consolidado (AST Taint + Segredos + Arquitetura + OSV)"}</div>
        <div class="score-num">${sc}/100 [${esc(report.score.grade)}]</div>
        ${evolutionHtml}
      </div>
      <div class="meta">
        Rotas HTTP mapeadas: <strong>${report.surface?.endpoints.length || 0}</strong><br>
        Ciclos arquiteturais: <strong>${report.surface?.cycles.length || 0}</strong><br>
        Pacotes auditados: <strong>${report.packages.length}</strong>
      </div>
    </div>
    <div class="kpis">
      <div class="kpi">Segurança de Código<b>${report.score.security}/100</b></div>
      <div class="kpi">Proteção de Segredos<b>${report.score.secrets}/100</b></div>
      <div class="kpi">Qualidade Arquitetural<b>${report.score.architecture}/100</b></div>
      <div class="kpi">Supply-Chain (OSV)<b>${report.score.dependencies}/100</b></div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Nível</th>
          <th>${isSimple ? "O Que Encontramos" : "Regra & Diagnóstico Técnico"}</th>
          <th>Arquivo</th>
          <th>${isSimple ? "Como Resolver" : "Diretriz de Remediação"}</th>
        </tr>
      </thead>
      <tbody>${rows || emptyRow}</tbody>
    </table>
  </div>
</body>
</html>`;
}
