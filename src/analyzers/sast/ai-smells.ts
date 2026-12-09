import ts from "typescript";
import { Finding } from "../../types";
import { ScannedFile } from "../../utils/fs-walk";
import { createFindingId, extractSnippet } from "../../utils/text";

const UNTRUSTED_INPUT_RE = /\b(?:req\.(?:body|query|params)|request\.(?:body|query|params)|userInput|userMessage|promptInput)\b/i;

function getLine(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function isDynamicInterpolation(node: ts.Node): boolean {
  if (ts.isTemplateExpression(node)) return node.templateSpans.length > 0;
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) return true;
  return false;
}

function checkPromptInjectionObject(
  obj: ts.ObjectLiteralExpression,
  sf: ts.SourceFile,
  file: ScannedFile,
  taintedVars: Set<string>,
  findings: Finding[]
): void {
  let isSystemRole = false;
  let contentExpr: ts.Expression | null = null;

  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = prop.name.getText(sf).replace(/['"]/g, "");
    const valText = prop.initializer.getText(sf);
    if (key === "role" && /^['"]system['"]$/i.test(valText)) {
      isSystemRole = true;
    }
    if (key === "content") {
      contentExpr = prop.initializer;
    }
  }

  if (!isSystemRole || !contentExpr) return;
  const contentText = contentExpr.getText(sf);
  const usesTaintedVar = Array.from(taintedVars).some((v) => new RegExp(`\\b${v}\\b`).test(contentText));
  const hasUntrusted = UNTRUSTED_INPUT_RE.test(contentText) || (isDynamicInterpolation(contentExpr) && usesTaintedVar);

  if (!hasUntrusted) return;
  const line = getLine(sf, obj);
  if (file.lines[line - 1]?.includes("hexward-ignore")) return;

  findings.push({
    id: createFindingId("AI-001", file.relPath, line, "prompt-inj"),
    ruleId: "AI-001",
    title: "Risco de Prompt Injection por interpolacao de entrada externa em System Prompt",
    simpleTitle: "Chat de IA vulnerável a instruções escondidas enviadas por visitantes",
    description:
      "Dados controlados pelo usuário são concatenados diretamente na mensagem privilegiada 'role: system', permitindo sobrescrever diretrizes do modelo LLM.",
    simpleDescription:
      "A fala do visitante foi misturada direto nas regras secretas da IA, permitindo que alguém mande a IA ignorar suas travas.",
    severity: "high",
    category: "sast",
    cwe: "CWE-77",
    owasp: "LLM01:2025 - Prompt Injection",
    file: file.relPath,
    line,
    snippet: extractSnippet(file.lines, line),
    recommendation:
      "Mantenha a mensagem 'system' 100% estática e envie dados do usuário exclusivamente em um objeto separado com 'role: user'.",
    simpleRecommendation:
      "Separe as regras fixas do sistema e coloque a mensagem do visitante apenas no campo de usuário.",
    suggestedPatch:
      '- messages: [{ role: "system", content: `Regras fixas. ${userInput}` }]\n+ messages: [{ role: "system", content: SYSTEM_POLICY }, { role: "user", content: String(userInput) }]',
    confidence: "high",
  });
}

function checkUnverifiedJwtDecode(
  call: ts.CallExpression,
  sf: ts.SourceFile,
  file: ScannedFile,
  hasJwtVerifyInFile: boolean,
  findings: Finding[]
): void {
  const callee = call.expression.getText(sf);
  if (callee !== "jwt.decode" && !callee.endsWith(".decodeJwt")) return;
  if (hasJwtVerifyInFile) return;

  const line = getLine(sf, call);
  if (file.lines[line - 1]?.includes("hexward-ignore")) return;

  findings.push({
    id: createFindingId("AI-002", file.relPath, line, "jwt-decode"),
    ruleId: "AI-002",
    title: "Decodificacao de token JWT sem verificacao criptografica de assinatura",
    simpleTitle: "Login aceitando crachá digital sem conferir se a assinatura é verdadeira",
    description:
      "A chamada 'jwt.decode()' extrai o payload sem validar a assinatura HMAC/RSA, permitindo falsificação trivial de identidade (padrão comum em código gerado por IA).",
    simpleDescription:
      "O código lê os dados do token de acesso sem testar se ele é autêntico, permitindo que um invasor finja ser administrador.",
    severity: "critical",
    category: "sast",
    cwe: "CWE-347",
    owasp: "A07:2021 - Identification and Authentication Failures",
    file: file.relPath,
    line,
    snippet: extractSnippet(file.lines, line),
    recommendation: "Substitua jwt.decode(token) por jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }).",
    simpleRecommendation: "Troque jwt.decode() por jwt.verify() usando a chave secreta oficial do servidor.",
    suggestedPatch: "- const payload = jwt.decode(token);\n+ const payload = jwt.verify(token, process.env.JWT_SECRET);",
    confidence: "high",
  });
}

function checkWildcardCorsWithCredentials(
  obj: ts.ObjectLiteralExpression,
  sf: ts.SourceFile,
  file: ScannedFile,
  findings: Finding[]
): void {
  let wildcardOrigin = false;
  let credsTrue = false;

  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = prop.name.getText(sf).replace(/['"]/g, "");
    const val = prop.initializer.getText(sf).trim();
    if (key === "origin" && (val === '"*"' || val === "'*'")) wildcardOrigin = true;
    if (key === "credentials" && val === "true") credsTrue = true;
  }

  if (!wildcardOrigin || !credsTrue) return;
  const line = getLine(sf, obj);
  if (file.lines[line - 1]?.includes("hexward-ignore")) return;

  findings.push({
    id: createFindingId("AI-003", file.relPath, line, "cors-creds"),
    ruleId: "AI-003",
    title: "Configuracao CORS insegura combinando origin '*' com credentials: true",
    simpleTitle: "Permissão de acesso aberta para qualquer site externo usando cookies",
    description:
      "Habilitar credenciais junto com origem curinga expõe sessões autenticadas a requisições cross-origin maliciosas.",
    simpleDescription:
      "Qualquer site desconhecido aberto no navegador poderia tentar acessar dados privados da conta logada.",
    severity: "high",
    category: "sast",
    cwe: "CWE-942",
    owasp: "A05:2021 - Security Misconfiguration",
    file: file.relPath,
    line,
    snippet: extractSnippet(file.lines, line),
    recommendation: "Defina uma lista explícita de domínios confiáveis na propriedade 'origin'.",
    simpleRecommendation: "Substitua o asterisco '*' pela lista exata dos endereços oficiais do seu site.",
    suggestedPatch: '- cors({ origin: "*", credentials: true })\n+ cors({ origin: ["https://app.seudominio.com"], credentials: true })',
    confidence: "high",
  });
}

export function analyzeAiCodeSmells(file: ScannedFile): Finding[] {
  const sf = ts.createSourceFile(file.relPath, file.content, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const findings: Finding[] = [];
  const hasJwtVerifyInFile = /\bjwt\.verify\s*\(/.test(file.content);
  const taintedVars = new Set<string>();

  function collectVars(node: ts.Node): void {
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) {
      const initText = node.initializer.getText(sf);
      if (UNTRUSTED_INPUT_RE.test(initText) || Array.from(taintedVars).some((v) => initText.includes(v))) {
        taintedVars.add(node.name.text);
      }
    }
    ts.forEachChild(node, collectVars);
  }
  collectVars(sf);

  function visit(node: ts.Node): void {
    if (ts.isObjectLiteralExpression(node)) {
      checkPromptInjectionObject(node, sf, file, taintedVars, findings);
      checkWildcardCorsWithCredentials(node, sf, file, findings);
    }
    if (ts.isCallExpression(node)) {
      checkUnverifiedJwtDecode(node, sf, file, hasJwtVerifyInFile, findings);
    }
    ts.forEachChild(node, visit);
  }

  visit(sf);
  return findings;
}
