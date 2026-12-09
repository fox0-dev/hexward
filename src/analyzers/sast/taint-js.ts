import ts from "typescript";
import { Finding, TaintStep } from "../../types";
import { ScannedFile } from "../../utils/fs-walk";
import { createFindingId, extractSnippet } from "../../utils/text";

const SOURCE_RE =
  /\b(?:req\.(?:query|body|params|headers)|request\.(?:query|body|params|headers)|searchParams\.get|location\.(?:search|hash)|process\.argv)\b/;
const SANITIZER_RE =
  /\b(?:Number|parseInt|parseFloat|Boolean|encodeURIComponent|path\.basename|basename|escapeHtml|sanitize|\w+Schema\.(?:parse|safeParse))\s*\(/;
const SQL_VERB_RE = /\b(?:SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|UNION)\b/i;

interface TaintRecord {
  originExpr: string;
  originLine: number;
  hops: Array<{ varName: string; line: number; code: string }>;
   carriesSqlIntent: boolean;
}

type TaintScope = Map<string, TaintRecord>;

function getLine(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function isSanitizedText(exprText: string): boolean {
  return SANITIZER_RE.test(exprText);
}

function resolveExpressionTaint(expr: ts.Expression, sf: ts.SourceFile, scope: TaintScope): TaintRecord | null {
  const text = expr.getText(sf);
  if (isSanitizedText(text)) return null;

  if (SOURCE_RE.test(text)) {
    return {
      originExpr: text.trim().slice(0, 64),
      originLine: getLine(sf, expr),
      hops: [],
      carriesSqlIntent: SQL_VERB_RE.test(text),
    };
  }

  if (ts.isIdentifier(expr)) {
    return scope.get(expr.text) || null;
  }

  let matched: TaintRecord | null = null;
  function scanChild(child: ts.Node): void {
    if (matched) return;
    if (ts.isIdentifier(child) && scope.has(child.text)) {
      const base = scope.get(child.text)!;
      matched = {
        ...base,
        carriesSqlIntent: base.carriesSqlIntent || SQL_VERB_RE.test(text),
      };
      return;
    }
    ts.forEachChild(child, scanChild);
  }
  ts.forEachChild(expr, scanChild);
  return matched;
}

function registerVariableDecl(decl: ts.VariableDeclaration, sf: ts.SourceFile, fileLines: string[], scope: TaintScope): void {
  if (!decl.initializer) return;
  const initText = decl.initializer.getText(sf);
  const line = getLine(sf, decl);
  const rawLine = (fileLines[line - 1] || initText).trim();

  if (ts.isObjectBindingPattern(decl.name) && SOURCE_RE.test(initText) && !isSanitizedText(initText)) {
    for (const elem of decl.name.elements) {
      if (ts.isIdentifier(elem.name)) {
        scope.set(elem.name.text, {
          originExpr: `${initText}.${elem.name.text}`,
          originLine: line,
          hops: [],
          carriesSqlIntent: false,
        });
      }
    }
    return;
  }

  if (!ts.isIdentifier(decl.name)) return;
  const varName = decl.name.text;
  if (isSanitizedText(initText)) {
    scope.delete(varName);
    return;
  }

  const found = resolveExpressionTaint(decl.initializer, sf, scope);
  if (!found) return;

  const isDirectSource = found.originLine === line && found.hops.length === 0 && SOURCE_RE.test(initText);
  const nextHops = isDirectSource
    ? []
    : [...found.hops.slice(-2), { varName, line, code: rawLine.slice(0, 90) }];

  scope.set(varName, {
    originExpr: found.originExpr,
    originLine: found.originLine,
    hops: nextHops,
    carriesSqlIntent: found.carriesSqlIntent || SQL_VERB_RE.test(initText),
  });
}

function buildSteps(file: ScannedFile, taint: TaintRecord, sinkLine: number, sinkLabel: string): TaintStep[] {
  const srcCode = (file.lines[taint.originLine - 1] || taint.originExpr).trim();
  const sinkCode = (file.lines[sinkLine - 1] || sinkLabel).trim();
  const mid = taint.hops[0];

  const steps: TaintStep[] = [
    {
      stage: "source",
      label: `1. Source (${taint.originExpr})`,
      simpleLabel: "1. Entrada Externa",
      detail: `Dado externo capturado sem schema/sanitizador na linha ${taint.originLine}.`,
      simpleDetail: "Um visitante envia texto livre pela requisição ou URL.",
      line: taint.originLine,
      code: srcCode,
    },
    mid
      ? {
          stage: "propagation",
          label: `2. Hop (${mid.varName} :${mid.line})`,
          simpleLabel: "2. Caminho sem Filtro",
          detail: `Valor contaminado propagado para '${mid.varName}' na linha ${mid.line}.`,
          simpleDetail: "Esse texto viaja para outra variável sem limpeza nem bloqueio.",
          line: mid.line,
          code: mid.code,
        }
      : {
          stage: "propagation",
          label: "2. Fluxo Direto",
          simpleLabel: "2. Repasse Direto",
          detail: "Entrada repassada diretamente sem camada intermediária de validação.",
          simpleDetail: "O dado recebido segue direto sem passar por nenhum filtro de segurança.",
          line: taint.originLine,
          code: srcCode,
        },
    {
      stage: "sink",
      label: `3. Sink (${sinkLabel} :${sinkLine})`,
      simpleLabel: "3. Execução Crítica",
      detail: `Ponto sensível '${sinkLabel}' consome a variável contaminada na linha ${sinkLine}.`,
      simpleDetail: "O sistema executa o dado externo em uma operação sensível.",
      line: sinkLine,
      code: sinkCode,
    },
  ];
  return steps;
}

interface SinkSpec {
  ruleId: string;
  title: string;
  simpleTitle: string;
  description: string;
  simpleDescription: string;
  severity: Finding["severity"];
  cwe: string;
  owasp: string;
  recommendation: string;
  simpleRecommendation: string;
  suggestedPatch: string;
}

function classifySinkCall(calleeText: string, argNode: ts.Expression, taint: TaintRecord): SinkSpec | null {
  const prop = calleeText.split(".").pop() || calleeText;
  const isIdentifierHop = ts.isIdentifier(argNode) || taint.hops.length > 0;

  if (["query", "execute", "raw", "$queryRawUnsafe"].includes(prop) && isIdentifierHop && taint.carriesSqlIntent) {
    return {
      ruleId: "TAINT-001",
      title: "SQL Injection multi-linha detectado por rastreamento AST Taint",
      simpleTitle: "Banco de dados aberto para comandos externos (caminho em várias linhas)",
      description: `O dado de '${taint.originExpr}' (linha ${taint.originLine}) viaja por variáveis intermediárias até '${calleeText}()' sem parametrização.`,
      simpleDescription: "Um texto digitado pelo usuário passa por variáveis do código e chega direto ao banco de dados sem proteção.",
      severity: "critical",
      cwe: "CWE-89",
      owasp: "A03:2021 - Injection",
      recommendation: "Separe a string SQL dos valores utilizando placeholders posicionais ($1, ?) e array de parâmetros.",
      simpleRecommendation: "Envie o valor separado do comando do banco usando parâmetros protegidos ($1).",
      suggestedPatch: `- ${calleeText}(sqlQuery)\n+ ${calleeText}("SELECT * FROM records WHERE id = $1", [paramValue])`,
    };
  }

  if (["exec", "execSync"].includes(prop) && !/RegExp|re|pattern|_RE/i.test(calleeText) && isIdentifierHop) {
    return {
      ruleId: "TAINT-002",
      title: "Command Injection via propagação de variável contaminada (AST Taint)",
      simpleTitle: "Servidor executando comandos do sistema vindos de fora",
      description: `Entrada externa '${taint.originExpr}' propaga-se até '${calleeText}()', permitindo execução arbitrária no shell.`,
      simpleDescription: "Um dado enviado por fora chega até o executor de comandos do computador sem bloqueio.",
      severity: "critical",
      cwe: "CWE-78",
      owasp: "A03:2021 - Injection",
      recommendation: "Substitua exec() por execFile() com lista fixa de argumentos e valide o input por allowlist.",
      simpleRecommendation: "Troque exec() por execFile() com lista fechada de opções permitidas.",
      suggestedPatch: `- ${calleeText}(cmdString)\n+ execFile("/usr/bin/tool", [safeArg], callback)`,
    };
  }

  if ((prop === "fetch" || /^(?:axios|http|https)\.(?:get|post|request)$/.test(calleeText)) && taint) {
    return {
      ruleId: "TAINT-003",
      title: "Possível Server-Side Request Forgery (SSRF) em requisição externa",
      simpleTitle: "Servidor acessando links externos controlados pelo visitante (SSRF)",
      description: `A URL passada para '${calleeText}()' deriva de '${taint.originExpr}', permitindo forçar requisições para redes internas ou metadados cloud (169.254.169.254).`,
      simpleDescription: "O visitante pode mandar seu servidor abrir endereços internos secretos da sua rede.",
      severity: "high",
      cwe: "CWE-918",
      owasp: "A10:2021 - Server-Side Request Forgery",
      recommendation: "Valide o protocolo (HTTPS) e compare o hostname contra uma allowlist estrita antes de chamar fetch/axios.",
      simpleRecommendation: "Confira se o endereço pertence a uma lista de domínios permitidos antes de acessar.",
      suggestedPatch: `- await ${calleeText}(targetUrl)\n+ if (!ALLOWED_HOSTS.has(new URL(targetUrl).hostname)) throw new Error("Host bloqueado");\n+ await ${calleeText}(targetUrl)`,
    };
  }

  return null;
}

export function analyzeJsTaint(file: ScannedFile): Finding[] {
  const sf = ts.createSourceFile(file.relPath, file.content, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  const findings: Finding[] = [];

  function walkScope(root: ts.Node, inherited: TaintScope): void {
    const localScope: TaintScope = new Map(inherited);

    function visit(node: ts.Node): void {
      if (node !== root && (ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node) || ts.isMethodDeclaration(node))) {
        walkScope(node, localScope);
        return;
      }

      if (ts.isVariableDeclaration(node)) {
        registerVariableDecl(node, sf, file.lines, localScope);
      }

      if (ts.isCallExpression(node) && node.arguments.length > 0) {
        const line = getLine(sf, node);
        if (!file.lines[line - 1]?.includes("hexward-ignore")) {
          const calleeText = node.expression.getText(sf);
          const firstArg = node.arguments[0];
          const taint = resolveExpressionTaint(firstArg, sf, localScope);
          if (taint) {
            const spec = classifySinkCall(calleeText, firstArg, taint);
            if (spec) {
              findings.push({
                id: createFindingId(spec.ruleId, file.relPath, line, calleeText.slice(0, 12)),
                ruleId: spec.ruleId,
                title: spec.title,
                simpleTitle: spec.simpleTitle,
                description: spec.description,
                simpleDescription: spec.simpleDescription,
                severity: spec.severity,
                category: "sast",
                cwe: spec.cwe,
                owasp: spec.owasp,
                file: file.relPath,
                line,
                snippet: extractSnippet(file.lines, line),
                recommendation: spec.recommendation,
                simpleRecommendation: spec.simpleRecommendation,
                suggestedPatch: spec.suggestedPatch,
                taintFlow: buildSteps(file, taint, line, calleeText),
                confidence: "high",
              });
            }
          }
        }
      }

      ts.forEachChild(node, visit);
    }

    ts.forEachChild(root, visit);
  }

  walkScope(sf, new Map());
  return findings;
}
