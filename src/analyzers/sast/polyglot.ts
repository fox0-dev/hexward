import { Finding, Severity } from "../../types";
import { ScannedFile } from "../../utils/fs-walk";
import { createFindingId, extractSnippet } from "../../utils/text";

interface LineRule {
  ruleId: string;
  languages: string[];
  title: string;
  description: string;
  severity: Severity;
  cwe: string;
  owasp: string;
  pattern: RegExp;
  recommendation: string;
}

const POLYGLOT_RULES: LineRule[] = [
  {
    ruleId: "SAST-101",
    languages: ["Python"],
    title: "Execucao de subprocesso Python com shell=True",
    description:
      "Invocar subprocess.run/Popen/call com shell=True delega a string ao shell do sistema operacional, facilitando injecao de comandos.",
    severity: "critical",
    cwe: "CWE-78",
    owasp: "A03:2021 - Injection",
    pattern: /\bsubprocess\.(?:run|Popen|call|check_output|check_call)\s*\([^)]*\bshell\s*=\s*True\b/,
    recommendation: "Passe o comando como lista de argumentos e mantenha shell=False.",
  },
  {
    ruleId: "SAST-102",
    languages: ["Python"],
    title: "Desserializacao insegura com pickle ou yaml.load",
    description:
      "pickle.loads e yaml.load sem SafeLoader permitem instanciacao arbitraria de objetos Python e execucao remota de codigo.",
    severity: "critical",
    cwe: "CWE-502",
    owasp: "A08:2021 - Software and Data Integrity Failures",
    pattern: /\b(?:pickle\.loads?\s*\(|yaml\.load\s*\((?![^)]*\b(?:C?SafeLoader|BaseLoader)\b)[^)]*\))/,
    recommendation: "Utilize formatos seguros como JSON ou yaml.safe_load().",
  },
  {
    ruleId: "SAST-103",
    languages: ["Python"],
    title: "Query SQL montada com f-string ou .format() em Python",
    description:
      "Interpolacao direta em cursor.execute() permite SQL Injection.",
    severity: "critical",
    cwe: "CWE-89",
    owasp: "A03:2021 - Injection",
    pattern: /\.(?:execute|executemany)\s*\(\s*(?:f['"]|['"][^'"]*(?:SELECT|INSERT|UPDATE|DELETE)[^'"]*['"]\s*(?:%|\.format\())/i,
    recommendation: "Passe parametros separadamente usando placeholders (%s ou ?) do driver DB-API.",
  },
  {
    ruleId: "SAST-104",
    languages: ["PowerShell"],
    title: "Execucao arbitraria via Invoke-Expression (iex) no PowerShell",
    description:
      "Invoke-Expression avalia qualquer string como script PowerShell, abrindo vetor critico de injecao de comandos.",
    severity: "critical",
    cwe: "CWE-78",
    owasp: "A03:2021 - Injection",
    pattern: /\b(?:Invoke-Expression|iex)\b/i,
    recommendation: "Substitua Invoke-Expression por chamadas diretas de cmdlets ou Start-Process com ArgumentList tipado.",
  },
  {
    ruleId: "SAST-105",
    languages: ["Shell", "Dockerfile"],
    title: "Execucao direta de script remoto via pipe para shell (curl/wget | sh)",
    description:
      "Baixar e canalizar scripts diretamente para bash/sh sem verificacao de hash SHA-256 expoe o ambiente a ataques de supply-chain ou MitM.",
    severity: "high",
    cwe: "CWE-494",
    owasp: "A08:2021 - Software and Data Integrity Failures",
    pattern: /\b(?:curl|wget)\b[^\n|]*\|\s*(?:sudo\s+)?(?:ba)?sh\b/,
    recommendation: "Baixe o artefato em arquivo temporario, confira o checksum SHA-256 oficial e so entao execute.",
  },
  {
    ruleId: "SAST-106",
    languages: ["Dockerfile"],
    title: "Container configurado para rodar explicitamente como root ou imagem latest",
    description:
      "Uso de tag ':latest' reduz reprodutibilidade e ausencia de usuario nao-privilegiado amplia impacto de escape de container.",
    severity: "low",
    cwe: "CWE-250",
    owasp: "A05:2021 - Security Misconfiguration",
    pattern: /^\s*FROM\s+[^\s:]+:latest\b/i,
    recommendation: "Fixe versoes imutaveis (digest ou tag semantica especifica) e defina instrucao USER nao-root.",
  },
];

export function analyzePolyglotSast(file: ScannedFile): Finding[] {
  const applicable = POLYGLOT_RULES.filter((r) => r.languages.includes(file.language));
  if (applicable.length === 0) return [];

  const findings: Finding[] = [];

  for (let i = 0; i < file.lines.length; i++) {
    const line = file.lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("--") || trimmed.includes("hexward-ignore")) {
      continue;
    }

    for (const rule of applicable) {
      if (rule.pattern.test(line)) {
        const lineNumber = i + 1;
        findings.push({
          id: createFindingId(rule.ruleId, file.relPath, lineNumber),
          ruleId: rule.ruleId,
          title: rule.title,
          description: rule.description,
          severity: rule.severity,
          category: "sast",
          cwe: rule.cwe,
          owasp: rule.owasp,
          file: file.relPath,
          line: lineNumber,
          snippet: extractSnippet(file.lines, lineNumber),
          recommendation: rule.recommendation,
          confidence: "high",
        });
      }
    }
  }

  return findings;
}
