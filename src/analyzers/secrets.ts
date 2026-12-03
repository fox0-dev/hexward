import path from "node:path";
import { Finding, Severity } from "../types";
import { ScannedFile } from "../utils/fs-walk";
import { createFindingId, extractSnippet, maskSecretValue, shannonEntropy } from "../utils/text";

interface SecretSignature {
  ruleId: string;
  title: string;
  severity: Severity;
  pattern: RegExp;
  envHint: string;
  minEntropy?: number;
}

const PEM_HEADER_RE = new RegExp("-----BEGIN " + "(?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----");

const SIGNATURES: SecretSignature[] = [
  {
    ruleId: "SEC-001",
    title: "Chave privada criptografica versionada no codigo",
    severity: "critical",
    pattern: PEM_HEADER_RE,
    envHint: "PRIVATE_KEY_PATH",
  },
  {
    ruleId: "SEC-002",
    title: "AWS Access Key ID exposto",
    severity: "critical",
    pattern: /\b((?:AKIA|ASIA)[0-9A-Z]{16})\b/,
    envHint: "AWS_ACCESS_KEY_ID",
  },
  {
    ruleId: "SEC-003",
    title: "Token pessoal ou OAuth do GitHub exposto",
    severity: "critical",
    pattern: /\b((?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,255}|github_pat_[A-Za-z0-9_]{50,255})\b/,
    envHint: "GITHUB_TOKEN",
  },
  {
    ruleId: "SEC-004",
    title: "Token de Bot ou Webhook do Discord hardcoded",
    severity: "critical",
    pattern: /\b([MN][A-Za-z\d]{23,28}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,45})\b/,
    envHint: "DISCORD_BOT_TOKEN",
    minEntropy: 4.1,
  },
  {
    ruleId: "SEC-005",
    title: "Webhook URL do Discord com token exposto",
    severity: "high",
    pattern: /(https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d{17,20}\/[A-Za-z0-9_-]{60,80})/,
    envHint: "DISCORD_WEBHOOK_URL",
  },
  {
    ruleId: "SEC-006",
    title: "Chave secreta de producao da Stripe exposta",
    severity: "critical",
    pattern: /\b((?:sk|rk)_live_[0-9a-zA-Z]{24,99})\b/,
    envHint: "STRIPE_SECRET_KEY",
  },
  {
    ruleId: "SEC-007",
    title: "Chave de API OpenAI ou provedor LLM exposta",
    severity: "critical",
    pattern: /\b(sk-(?:proj-|svcacct-)?[A-Za-z0-9_-]{32,180})\b/,
    envHint: "OPENAI_API_KEY",
    minEntropy: 3.8,
  },
  {
    ruleId: "SEC-008",
    title: "Chave de API Google Cloud / Gemini exposta",
    severity: "high",
    pattern: /\b(AIza[0-9A-Za-z_-]{35})\b/,
    envHint: "GEMINI_API_KEY",
  },
  {
    ruleId: "SEC-009",
    title: "Token de Bot do Slack exposto",
    severity: "critical",
    pattern: /\b(xox[baprs]-[0-9]{10,13}-[0-9]{10,13}[a-zA-Z0-9-]*)\b/,
    envHint: "SLACK_BOT_TOKEN",
  },
  {
    ruleId: "SEC-010",
    title: "URI de conexao de banco de dados com credencial embutida",
    severity: "high",
    pattern: /\b((?:postgres|postgresql|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s'"`]+:([^@\s'"`]{4,})@[^\s'"`]+)/i,
    envHint: "DATABASE_URL",
  },
];

const GENERIC_ASSIGNMENT_RE =
  /\b([A-Za-z0-9_]*(?:secret|token|password|passwd|pwd|api[_-]?key|private[_-]?key|jwt[_-]?key|auth[_-]?key)[A-Za-z0-9_]*)\s*(?::|=)\s*(['"`])([^'"`\r\n]{12,160})\2/i;

const PLACEHOLDER_RE =
  /^(?:your[_-]|sua[_-]|seu[_-]|gere[_-]|preencha|example|changeme|placeholder|dummy|sample|test[_-]|mock[_-]|ci[_-]test|xxx+|0000+|\*+|\$\{|<\w+>|todo)/i;

function isTemplateFile(relPath: string): boolean {
  const base = path.basename(relPath).toLowerCase();
  return (
    base.endsWith(".example") ||
    base.endsWith(".sample") ||
    base.endsWith(".template") ||
    base === ".env.example" ||
    base === ".env.sample"
  );
}

function isLikelyPlaceholder(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (PLACEHOLDER_RE.test(trimmed)) return true;
  if (/^(?:password|secret|admin|12345678|postgres|chamados_pass)$/i.test(trimmed)) return true;
  if (trimmed.includes("process.env") || trimmed.includes("os.environ") || trimmed.includes("${")) return true;
  if (/^[a-z_]+$/i.test(trimmed)) return true; // identificadores simples sem entropia real
  return false;
}

function buildSecretDiff(rawLine: string, secretLiteral: string, envName: string, language: string): string {
  const replacement =
    language === "Python"
      ? `os.environ.get("${envName}", "")`
      : language === "Env"
        ? ""
        : `process.env.${envName}`;

  const cleanBefore = rawLine;
  let cleanAfter = rawLine;
  if (language === "Env") {
    const eqIdx = rawLine.indexOf("=");
    cleanAfter = eqIdx > 0 ? `${rawLine.slice(0, eqIdx + 1)}` : rawLine;
  } else {
    // Substitui tanto o literal com aspas quanto sem aspas se encontrado
    for (const q of ['"', "'", "`"]) {
      if (rawLine.includes(`${q}${secretLiteral}${q}`)) {
        cleanAfter = rawLine.replace(`${q}${secretLiteral}${q}`, replacement);
        break;
      }
    }
    if (cleanAfter === rawLine) {
      cleanAfter = rawLine.replace(secretLiteral, replacement);
    }
  }

  return [`- ${cleanBefore}`, `+ ${cleanAfter}`].join("\n");
}

export function analyzeSecrets(files: ScannedFile[]): Finding[] {
  const findings: Finding[] = [];

  for (const file of files) {
    if (isTemplateFile(file.relPath)) continue;

    // Alerta especifico se um arquivo .env real estiver presente no diretorio de codigo
    const baseName = path.basename(file.relPath).toLowerCase();
    if (baseName === ".env" || baseName === ".env.production" || baseName === ".env.local") {
      findings.push({
        id: createFindingId("SEC-ENV-FILE", file.relPath, 1),
        ruleId: "SEC-000",
        title: `Arquivo de ambiente sensivel (${path.basename(file.relPath)}) presente na arvore do projeto`,
        description:
          "Arquivos .env contem credenciais de execucao e nunca devem ser distribuidos junto ao repositorio. Garanta que esteja listado no .gitignore e remova do indice Git se ja tiver sido rastreado.",
        severity: "high",
        category: "secrets",
        cwe: "CWE-540",
        owasp: "A05:2021 - Security Misconfiguration",
        file: file.relPath,
        line: 1,
        snippet: extractSnippet(file.lines, 1, Math.min(3, file.lines.length), 0),
        recommendation:
          "Adicione `.env` e `.env.*` ao `.gitignore`, mantenha apenas um `.env.example` com valores vazios e rotacione as chaves caso ja tenham sido publicadas.",
        confidence: "high",
      });
    }

    for (let idx = 0; idx < file.lines.length; idx++) {
      const line = file.lines[idx];
      const lineNumber = idx + 1;

      if (!line || line.length > 1000) continue;
      if (line.includes("hexward-ignore")) continue;

      let matchedSpecific = false;

      for (const sig of SIGNATURES) {
        const match = sig.pattern.exec(line);
        if (!match) continue;

        const captured = match[1] || match[0];
        // Para URIs de banco, avalia a senha capturada no grupo 2
        const credentialPart = sig.ruleId === "SEC-010" && match[2] ? match[2] : captured;

        if (isLikelyPlaceholder(credentialPart)) continue;
        if (sig.minEntropy && shannonEntropy(credentialPart) < sig.minEntropy) continue;

        matchedSpecific = true;
        findings.push({
          id: createFindingId(sig.ruleId, file.relPath, lineNumber, captured.slice(0, 8)),
          ruleId: sig.ruleId,
          title: sig.title,
          description: `Valor sensivel detectado (${maskSecretValue(credentialPart)}) em codigo-fonte ou configuracao. Credenciais estaticas permitem comprometimento imediato caso o repositorio vaze ou seja tornado publico.`,
          severity: sig.severity,
          category: "secrets",
          cwe: "CWE-798",
          owasp: "A07:2021 - Identification and Authentication Failures",
          file: file.relPath,
          line: lineNumber,
          snippet: extractSnippet(file.lines, lineNumber),
          recommendation: `Remova o valor literal do codigo, revogue/rotacione a credencial no provedor de origem e injete via variavel de ambiente (${sig.envHint}).`,
          suggestedPatch: buildSecretDiff(line, captured, sig.envHint, file.language),
          confidence: "high",
        });
        break;
      }

      if (matchedSpecific) continue;

      // Deteccao generica combinando nome de identificador sensivel + entropia de Shannon
      const genericMatch = GENERIC_ASSIGNMENT_RE.exec(line);
      if (genericMatch) {
        const varName = genericMatch[1];
        const secretCandidate = genericMatch[3];
        if (isLikelyPlaceholder(secretCandidate)) continue;
        if (/\s/.test(secretCandidate)) continue; // frases/mensagens de erro nao sao tokens

        const entropy = shannonEntropy(secretCandidate);
        const hasMixedCharset =
          /[a-z]/.test(secretCandidate) &&
          /[A-Z0-9]/.test(secretCandidate) &&
          secretCandidate.length >= 16;

        if (entropy >= 3.75 && hasMixedCharset) {
          const envKey = varName
            .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
            .toUpperCase();

          findings.push({
            id: createFindingId("SEC-011", file.relPath, lineNumber, varName),
            ruleId: "SEC-011",
            title: `Segredo de alta entropia atribuido a '${varName}'`,
            description: `Literal com entropia de Shannon elevada (${entropy.toFixed(2)} bits/char, valor mascarado: ${maskSecretValue(secretCandidate)}) atribuido diretamente a variavel sensivel.`,
            severity: "high",
            category: "secrets",
            cwe: "CWE-798",
            owasp: "A02:2021 - Cryptographic Failures",
            file: file.relPath,
            line: lineNumber,
            snippet: extractSnippet(file.lines, lineNumber),
            recommendation: `Substitua o segredo hardcoded por leitura de variavel de ambiente (${envKey}) ou cofre de segredos.`,
            suggestedPatch: buildSecretDiff(line, secretCandidate, envKey, file.language),
            confidence: entropy >= 4.2 ? "high" : "medium",
          });
        }
      }
    }
  }

  return findings;
}
