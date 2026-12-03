import fs from "node:fs";
import path from "node:path";
import { DependencyVulnerability, Finding, Severity } from "../types";
import { ScannedFile } from "../utils/fs-walk";
import { createFindingId, extractSnippet } from "../utils/text";

interface ParsedDep {
  ecosystem: "npm" | "PyPI";
  name: string;
  version: string;
  manifestFile: string;
  line: number;
}

const RISKY_HOOK_RE = /\b(?:curl|wget|powershell|pwsh|nc|ncat|bash\s+-c|sh\s+-c|Invoke-WebRequest)\b/i;

function cleanSemver(raw: string): string | null {
  const cleaned = raw.trim().replace(/^[~^>=<v\s]+/, "");
  if (/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(cleaned)) {
    return cleaned;
  }
  return null;
}

function findLineOfKey(lines: string[], key: string): number {
  const idx = lines.findIndex((l) => l.includes(`"${key}"`) || l.startsWith(key));
  return idx >= 0 ? idx + 1 : 1;
}

function collectManifestDeps(rootDir: string, files: ScannedFile[]): { deps: ParsedDep[]; findings: Finding[] } {
  const deps: ParsedDep[] = [];
  const findings: Finding[] = [];

  for (const file of files) {
    const base = path.basename(file.relPath);

    if (base === "package.json") {
      try {
        const pkg = JSON.parse(file.content) as Record<string, unknown>;
        const scripts = (pkg.scripts || {}) as Record<string, string>;

        for (const hook of ["preinstall", "install", "postinstall"]) {
          const cmd = scripts[hook];
          if (cmd && RISKY_HOOK_RE.test(cmd)) {
            const ln = findLineOfKey(file.lines, hook);
            findings.push({
              id: createFindingId("DEP-002", file.relPath, ln, hook),
              ruleId: "DEP-002",
              title: `Script de ciclo de vida '${hook}' executa comando de rede/shell externo`,
              description: `O hook '${hook}' no package.json dispara utilitarios de rede ou interpretadores shell durante o 'npm install', padrao comum em ataques de supply-chain.`,
              severity: "high",
              category: "dependencies",
              cwe: "CWE-829",
              owasp: "A08:2021 - Software and Data Integrity Failures",
              file: file.relPath,
              line: ln,
              snippet: extractSnippet(file.lines, ln),
              recommendation: "Remova downloads remotos de scripts preinstall/postinstall e fixe dependencias auditadas.",
              confidence: "high",
            });
          }
        }

        const allDeps = {
          ...((pkg.dependencies as Record<string, string>) || {}),
          ...((pkg.devDependencies as Record<string, string>) || {}),
        };

        for (const [depName, spec] of Object.entries(allDeps)) {
          const ln = findLineOfKey(file.lines, depName);
          if (spec === "*" || spec === "latest" || /^https?:\/\//i.test(spec)) {
            findings.push({
              id: createFindingId("DEP-001", file.relPath, ln, depName),
              ruleId: "DEP-001",
              title: `Dependencia '${depName}' sem versao fixa ('${spec}')`,
              description:
                "Especificadores abertos (*, latest ou URL HTTP direta) quebram builds reproduziveis e expoem o projeto a atualizacoes maliciosas.",
              severity: "medium",
              category: "dependencies",
              cwe: "CWE-1104",
              owasp: "A06:2021 - Vulnerable and Outdated Components",
              file: file.relPath,
              line: ln,
              snippet: extractSnippet(file.lines, ln),
              recommendation: "Defina intervalo semantico restrito (ex.: ^1.2.3) e versione o arquivo package-lock.json.",
              confidence: "high",
            });
          }

          const exact = cleanSemver(spec);
          if (exact) {
            deps.push({ ecosystem: "npm", name: depName, version: exact, manifestFile: file.relPath, line: ln });
          }
        }
      } catch {
        // Ignora package.json malformado
      }
    }

    if (base === "requirements.txt") {
      for (let i = 0; i < file.lines.length; i++) {
        const line = file.lines[i].trim();
        if (!line || line.startsWith("#")) continue;
        const m = /^([A-Za-z0-9_.-]+)\s*==\s*([0-9A-Za-z_.-]+)/.exec(line);
        if (m) {
          deps.push({
            ecosystem: "PyPI",
            name: m[1],
            version: m[2],
            manifestFile: file.relPath,
            line: i + 1,
          });
        }
      }
    }
  }

  // Caso exista package-lock.json na raiz, enriquece com versoes exatas resolvidas
  const lockPath = path.join(rootDir, "package-lock.json");
  if (fs.existsSync(lockPath)) {
    try {
      const lock = JSON.parse(fs.readFileSync(lockPath, "utf8")) as {
        packages?: Record<string, { version?: string }>;
      };
      if (lock.packages) {
        const known = new Set(deps.map((d) => `${d.ecosystem}:${d.name}`));
        for (const [pkgKey, meta] of Object.entries(lock.packages)) {
          if (!pkgKey.startsWith("node_modules/") || !meta?.version) continue;
          const pkgName = pkgKey.replace(/^.*node_modules\//, "");
          if (known.has(`npm:${pkgName}`)) continue;
          known.add(`npm:${pkgName}`);
          deps.push({
            ecosystem: "npm",
            name: pkgName,
            version: meta.version,
            manifestFile: "package-lock.json",
            line: 1,
          });
        }
      }
    } catch {
      // Ignora falha de parsing no lockfile
    }
  }

  return { deps: deps.slice(0, 120), findings };
}

function mapOsvSeverity(vuln: Record<string, unknown>): Severity {
  const dbSpecific = (vuln.database_specific || {}) as Record<string, unknown>;
  const rawSev = String(dbSpecific.severity || "").toUpperCase();
  if (rawSev === "CRITICAL") return "critical";
  if (rawSev === "HIGH") return "high";
  if (rawSev === "MODERATE" || rawSev === "MEDIUM") return "medium";
  if (rawSev === "LOW") return "low";
  return "high";
}

function extractFixedVersion(vuln: Record<string, unknown>): string | undefined {
  const affected = Array.isArray(vuln.affected) ? (vuln.affected as Record<string, unknown>[]) : [];
  for (const item of affected) {
    const ranges = Array.isArray(item.ranges) ? (item.ranges as Record<string, unknown>[]) : [];
    for (const r of ranges) {
      const events = Array.isArray(r.events) ? (r.events as Record<string, string>[]) : [];
      for (const ev of events) {
        if (ev.fixed) return ev.fixed;
      }
    }
  }
  return undefined;
}

export async function analyzeDependencies(
  rootDir: string,
  files: ScannedFile[],
  onlineLookup = true
): Promise<{ vulnerabilities: DependencyVulnerability[]; findings: Finding[] }> {
  const { deps, findings } = collectManifestDeps(rootDir, files);
  const vulnerabilities: DependencyVulnerability[] = [];

  if (!onlineLookup || deps.length === 0) {
    return { vulnerabilities, findings };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);

  try {
    const queries = deps.map((d) => ({
      version: d.version,
      package: { name: d.name, ecosystem: d.ecosystem },
    }));

    const res = await fetch("https://api.osv.dev/v1/querybatch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queries }),
      signal: controller.signal,
    });

    if (!res.ok) return { vulnerabilities, findings };

    const payload = (await res.json()) as { results?: Array<{ vulns?: Array<Record<string, unknown>> }> };
    const results = payload.results || [];

    for (let i = 0; i < results.length; i++) {
      const vulns = results[i]?.vulns || [];
      const dep = deps[i];
      if (!dep || vulns.length === 0) continue;

      const top = vulns[0];
      const vulnId = String(top.id || "OSV-UNKNOWN");
      const summary = String(top.summary || top.details || `Vulnerabilidade conhecida em ${dep.name}@${dep.version}`).slice(0, 220);
      const severity = mapOsvSeverity(top);
      const fixedVersion = extractFixedVersion(top);
      const refs = Array.isArray(top.references)
        ? (top.references as Array<{ url?: string }>).map((r) => r.url || "").filter(Boolean).slice(0, 3)
        : [];

      vulnerabilities.push({
        id: vulnId,
        packageName: dep.name,
        version: dep.version,
        severity,
        summary,
        fixedVersion,
        references: refs,
      });

      const manifestObj = files.find((f) => f.relPath === dep.manifestFile);
      findings.push({
        id: createFindingId("DEP-003", dep.manifestFile, dep.line, `${dep.name}:${vulnId}`),
        ruleId: "DEP-003",
        title: `Vulnerabilidade conhecida (${vulnId}) em ${dep.name}@${dep.version}`,
        description: summary,
        severity,
        category: "dependencies",
        cwe: "CWE-1395",
        owasp: "A06:2021 - Vulnerable and Outdated Components",
        file: dep.manifestFile,
        line: dep.line,
        snippet: manifestObj ? extractSnippet(manifestObj.lines, dep.line) : [],
        recommendation: fixedVersion
          ? `Atualize '${dep.name}' para a versao corrigida >= ${fixedVersion}.`
          : `Verifique o boletim ${vulnId} e atualize '${dep.name}' para uma versao suportada.`,
        confidence: "high",
      });
    }
  } catch {
    // Caso sem internet ou timeout na API OSV, preserva apenas os achados estaticos locais
  } finally {
    clearTimeout(timer);
  }

  return { vulnerabilities, findings };
}
