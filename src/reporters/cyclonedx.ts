import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ScanReport } from "../types";

export function toCycloneDxSbom(report: ScanReport): Record<string, unknown> {
  const components = report.packages.map((pkg) => {
    const purlType = pkg.ecosystem === "PyPI" ? "pypi" : "npm";
    const purl = `pkg:${purlType}/${encodeURIComponent(pkg.name)}@${encodeURIComponent(pkg.version)}`;
    return {
      type: "library",
      "bom-ref": purl,
      name: pkg.name,
      version: pkg.version,
      purl,
      properties: [
        { name: "hexward:ecosystem", value: pkg.ecosystem },
        { name: "hexward:manifest", value: pkg.manifestFile },
      ],
    };
  });

  const vulnerabilities = report.vulnerabilities.map((v) => ({
    id: v.id,
    source: { name: "OSV.dev", url: "https://osv.dev" },
    ratings: [{ severity: v.severity }],
    description: v.summary,
    recommendation: v.fixedVersion ? `Upgrade to ${v.fixedVersion}` : "Update package",
    affects: [
      {
        ref: `pkg:npm/${encodeURIComponent(v.packageName)}@${encodeURIComponent(v.version)}`,
      },
    ],
  }));

  return {
    bomFormat: "CycloneDX",
    specVersion: "1.5",
    serialNumber: `urn:uuid:${crypto.randomUUID()}`,
    version: 1,
    metadata: {
      timestamp: report.scannedAt,
      tools: [
        {
          vendor: "HexWard",
          name: "hexward",
          version: "2.0.0",
        },
      ],
      component: {
        type: "application",
        name: report.targetName,
      },
    },
    components,
    vulnerabilities,
  };
}

export function toSvgScoreBadge(report: ScanReport): string {
  const score = report.score.overall;
  const grade = report.score.grade;
  const color = score >= 90 ? "#10b981" : score >= 75 ? "#38bdf8" : score >= 55 ? "#f59e0b" : "#f43f5e";
  const rightText = `${score}/100 ${grade}`;

  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="188" height="24" viewBox="0 0 188 24" role="img" aria-label="HexWard Security Score">',
    '  <rect width="104" height="24" rx="5" fill="#0f172a"/>',
    `  <rect x="100" width="88" height="24" rx="5" fill="${color}"/>`,
    '  <rect x="100" width="6" height="24" fill="#0f172a"/>',
    '  <g fill="#ffffff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" font-weight="700">',
    '    <text x="12" y="16">HEXWARD 2.0</text>',
    `    <text x="144" y="16" text-anchor="middle" fill="#081018">${rightText}</text>`,
    "  </g>",
    "</svg>",
  ].join("\n");
}

export function buildPreCommitHookScript(): string {
  return [
    "#!/bin/sh",
    "# Guardiao automatico gerado pelo HexWard 2.0",
    "# Bloqueia commits contendo segredos expostos ou vulnerabilidades criticas",
    'echo "[HexWard Guard] Auditando seguranca estatica antes do commit..."',
    "npx --no-install hexward scan . --offline --fail-on high",
    "STATUS=$?",
    "if [ $STATUS -ne 0 ]; then",
    '  echo "[HexWard Guard] Commit bloqueado: corrija os achados HIGH/CRITICAL ou revise no painel HexWard."',
    "  exit 1",
    "fi",
    "exit 0",
    "",
  ].join("\n");
}

export function buildGitHubActionWorkflow(): string {
  return [
    "name: HexWard AppSec Gate",
    "on:",
    "  push:",
    "    branches: [main, master]",
    "  pull_request:",
    "permissions:",
    "  contents: read",
    "  security-events: write",
    "jobs:",
    "  hexward-audit:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@v4",
    "      - uses: actions/setup-node@v4",
    "        with:",
    "          node-version: '20'",
    "      - name: Run HexWard 2.0 Static Audit",
    "        run: npx hexward scan . --format sarif --out hexward.sarif --fail-on high",
    "      - name: Upload SARIF to GitHub Code Scanning",
    "        if: always()",
    "        uses: github/codeql-action/upload-sarif@v3",
    "        with:",
    "          sarif_file: hexward.sarif",
    "",
  ].join("\n");
}

export function installGitPreCommitHook(targetDir: string): {
  ok: boolean;
  hookPath?: string;
  message: string;
} {
  if (/^https?:\/\//i.test(targetDir)) {
    return { ok: false, message: "Instalacao de Pre-Commit disponivel apenas em pastas locais com Git." };
  }

  const resolved = path.resolve(targetDir);
  const gitDir = path.join(resolved, ".git");
  if (!fs.existsSync(gitDir) || !fs.statSync(gitDir).isDirectory()) {
    return { ok: false, message: "Esta pasta ainda nao possui repositorio Git inicializado (.git ausente)." };
  }

  const hooksDir = path.join(gitDir, "hooks");
  fs.mkdirSync(hooksDir, { recursive: true });
  const hookFile = path.join(hooksDir, "pre-commit");

  if (fs.existsSync(hookFile)) {
    const existing = fs.readFileSync(hookFile, "utf8");
    if (!existing.includes("HexWard Guard")) {
      return {
        ok: false,
        hookPath: hookFile,
        message: "Ja existe um hook pre-commit customizado neste projeto; baixe o script para mesclar manualmente.",
      };
    }
  }

  fs.writeFileSync(hookFile, buildPreCommitHookScript(), { encoding: "utf8", mode: 0o755 });
  return {
    ok: true,
    hookPath: hookFile,
    message: "Guardiao Pre-Commit instalado com sucesso em .git/hooks/pre-commit!",
  };
}
