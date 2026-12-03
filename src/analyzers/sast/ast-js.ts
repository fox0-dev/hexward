import ts from "typescript";
import { Finding } from "../../types";
import { ScannedFile } from "../../utils/fs-walk";
import { createFindingId, extractSnippet } from "../../utils/text";

const SQL_VERB_RE = /\b(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|UNION|FROM|WHERE)\b/i;
const SECRET_VAR_RE =
  /\b(?:token|authToken|accessToken|clientToken|secret|apiSecret|webhookSharedSecret|webhookSecret|hmac|signature|apiKey|api_key)\b/;
const RANDOM_SEC_IDENT_RE = /(?:token|secret|otp|pin|salt|nonce|session|csrf|password|key)/i;
const USER_INPUT_RE = /\b(?:req\.(?:body|query|params)|request\.(?:body|query|params)|searchParams\.get)\b/;

interface AstContext {
  file: ScannedFile;
  sf: ts.SourceFile;
  findings: Finding[];
}

function getScriptKind(ext: string): ts.ScriptKind {
  if (ext === ".tsx") return ts.ScriptKind.TSX;
  if (ext === ".jsx") return ts.ScriptKind.JSX;
  if (ext === ".js" || ext === ".mjs" || ext === ".cjs") return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

function isDynamicExpr(node: ts.Expression): boolean {
  if (ts.isTemplateExpression(node)) return node.templateSpans.length > 0;
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return !ts.isStringLiteral(node.left) || !ts.isStringLiteral(node.right);
  }
  return false;
}

function getCalleeName(expr: ts.LeftHandSideExpression): { obj?: string; prop: string } | null {
  if (ts.isIdentifier(expr)) return { prop: expr.text };
  if (ts.isPropertyAccessExpression(expr)) {
    return { obj: expr.expression.getText(), prop: expr.name.text };
  }
  return null;
}

function emitFinding(
  ctx: AstContext,
  node: ts.Node,
  meta: {
    ruleId: string;
    title: string;
    description: string;
    severity: Finding["severity"];
    cwe: string;
    owasp: string;
    recommendation: string;
    suggestedPatch?: string;
  }
): void {
  const start = ctx.sf.getLineAndCharacterOfPosition(node.getStart(ctx.sf));
  const end = ctx.sf.getLineAndCharacterOfPosition(node.getEnd());
  const line = start.line + 1;
  const endLine = end.line + 1;

  if (ctx.file.lines[line - 1]?.includes("hexward-ignore")) return;

  ctx.findings.push({
    id: createFindingId(meta.ruleId, ctx.file.relPath, line, meta.title.slice(0, 10)),
    ruleId: meta.ruleId,
    title: meta.title,
    description: meta.description,
    severity: meta.severity,
    category: "sast",
    cwe: meta.cwe,
    owasp: meta.owasp,
    file: ctx.file.relPath,
    line,
    endLine,
    column: start.character + 1,
    snippet: extractSnippet(ctx.file.lines, line, endLine),
    recommendation: meta.recommendation,
    suggestedPatch: meta.suggestedPatch,
    confidence: "high",
  });
}

function inspectDatabaseAndShellCalls(
  ctx: AstContext,
  node: ts.CallExpression,
  callee: { obj?: string; prop: string },
  firstArg: ts.Expression
): void {
  if (
    ["query", "execute", "raw", "$queryRawUnsafe", "$executeRawUnsafe", "all", "get"].includes(callee.prop) &&
    isDynamicExpr(firstArg) &&
    SQL_VERB_RE.test(firstArg.getText(ctx.sf))
  ) {
    emitFinding(ctx, node, {
      ruleId: "SAST-001",
      title: "Possivel SQL Injection por construcao dinamica de query",
      description: `A chamada '${callee.prop}()' recebe uma query SQL montada por concatenacao ou interpolacao, permitindo manipulacao sintatica da consulta.`,
      severity: "critical",
      cwe: "CWE-89",
      owasp: "A03:2021 - Injection",
      recommendation: "Utilize Prepared Statements com placeholders posicionais ($1, $2 ou ?) e parametros separados.",
      suggestedPatch: `- db.${callee.prop}(\`SELECT * FROM users WHERE id = \${userId}\`)\n+ db.${callee.prop}("SELECT * FROM users WHERE id = $1", [userId])`,
    });
  }

  if (callee.prop === "eval" || (callee.prop === "Function" && callee.obj === undefined)) {
    emitFinding(ctx, node, {
      ruleId: "SAST-002",
      title: `Uso de interpretador dinamico '${callee.prop}()'`,
      description: "A avaliacao dinamica de strings em tempo de execucao abre margem para Remote Code Execution (RCE) ou XSS.",
      severity: "critical",
      cwe: "CWE-95",
      owasp: "A03:2021 - Injection",
      recommendation: "Substitua eval()/Function() por JSON.parse ou despacho estatico de funcoes.",
    });
  }

  const isRegexReceiver =
    (ts.isPropertyAccessExpression(node.expression) &&
      ts.isRegularExpressionLiteral(node.expression.expression)) ||
    Boolean(callee.obj && /RegExp|pattern|re|regex|sig|_RE\b/i.test(callee.obj));

  if (
    (callee.prop === "exec" || callee.prop === "execSync") &&
    !isRegexReceiver &&
    (isDynamicExpr(firstArg) || ts.isIdentifier(firstArg))
  ) {
    emitFinding(ctx, node, {
      ruleId: "SAST-002",
      title: `Possivel Command Injection em '${callee.prop}()'`,
      description: "child_process.exec invoca um shell (/bin/sh ou cmd.exe). Argumentos dinamicos permitem encadeamento via metacaracteres.",
      severity: "critical",
      cwe: "CWE-78",
      owasp: "A03:2021 - Injection",
      recommendation: "Substitua exec/execSync por execFile/spawn com shell desabilitado e array de argumentos validados.",
      suggestedPatch: `- exec(\`ping -c 1 \${targetHost}\`)\n+ execFile("ping", ["-c", "1", targetHost])`,
    });
  }
}

function inspectWebAndCryptoCalls(
  ctx: AstContext,
  node: ts.CallExpression,
  callee: { obj?: string; prop: string },
  firstArg: ts.Expression
): void {
  if (callee.obj === "document" && (callee.prop === "write" || callee.prop === "writeln")) {
    emitFinding(ctx, node, {
      ruleId: "SAST-003",
      title: "Uso inseguro de document.write()",
      description: "document.write injeta marcacao diretamente no fluxo do DOM e facilita vetores de DOM-based XSS.",
      severity: "medium",
      cwe: "CWE-79",
      owasp: "A03:2021 - Injection",
      recommendation: "Construa nos com document.createElement() e preencha texto via textContent.",
    });
  }

  if (
    ["post", "all", "use"].includes(callee.prop) &&
    ts.isStringLiteralLike(firstArg) &&
    /webhook/i.test(firstArg.text) &&
    node.arguments.length === 2
  ) {
    const handlerText = node.arguments[1].getText(ctx.sf);
    const verified = /(?:createHmac|timingSafeEqual|verify|signature|x-hub-signature|stripe-signature|apikey|authorization|secret)/i.test(
      handlerText
    );
    if (!verified) {
      emitFinding(ctx, node, {
        ruleId: "SAST-004",
        title: `Endpoint de Webhook ('${firstArg.text}') sem validacao criptografica aparente`,
        description: "A rota aceita payloads POST diretamente no handler sem middleware de autenticacao nem verificacao HMAC, permitindo forja de eventos.",
        severity: "high",
        cwe: "CWE-345",
        owasp: "A08:2021 - Software and Data Integrity Failures",
        recommendation: "Valide a assinatura HMAC-SHA256 do cabecalho usando crypto.timingSafeEqual sobre o payload bruto.",
      });
    }
  }

  if (callee.prop === "createHash" && ts.isStringLiteralLike(firstArg)) {
    const algo = firstArg.text.toLowerCase();
    if (algo === "md5" || algo === "sha1") {
      emitFinding(ctx, node, {
        ruleId: "SAST-006",
        title: `Algoritmo de hash obsoleto ('${algo}')`,
        description: `O algoritmo ${algo.toUpperCase()} possui colisoes conhecidas e nao deve ser usado para seguranca.`,
        severity: algo === "md5" ? "high" : "medium",
        cwe: "CWE-328",
        owasp: "A02:2021 - Cryptographic Failures",
        recommendation: "Utilize scrypt/Argon2id para senhas e SHA-256 ou superior para integridade.",
        suggestedPatch: `- crypto.createHash("${algo}")\n+ crypto.createHash("sha256")`,
      });
    }
  }

  if (
    ["readFile", "readFileSync", "sendFile", "unlink", "unlinkSync", "createReadStream"].includes(callee.prop) &&
    USER_INPUT_RE.test(firstArg.getText(ctx.sf))
  ) {
    emitFinding(ctx, node, {
      ruleId: "SAST-008",
      title: `Possivel Path Traversal em '${callee.prop}()'`,
      description: "Entrada controlada pelo cliente e repassada diretamente para operacao de sistema de arquivos.",
      severity: "high",
      cwe: "CWE-22",
      owasp: "A01:2021 - Broken Access Control",
      recommendation: "Normalize com path.resolve(BASE_DIR, input) e valide o prefixo BASE_DIR + path.sep.",
    });
  }
}

function inspectMathRandom(ctx: AstContext, node: ts.CallExpression): void {
  if (!ts.isPropertyAccessExpression(node.expression)) return;
  if (node.expression.expression.getText(ctx.sf) !== "Math" || node.expression.name.text !== "random") return;

  const parentText = node.parent ? node.parent.getText(ctx.sf) : "";
  if (RANDOM_SEC_IDENT_RE.test(parentText)) {
    emitFinding(ctx, node, {
      ruleId: "SAST-006",
      title: "Gerador pseudoaleatorio inseguro (Math.random) em contexto sensivel",
      description: "Math.random() nao e CSPRNG e permite predicao de tokens, chaves ou codigos de verificacao.",
      severity: "high",
      cwe: "CWE-338",
      owasp: "A02:2021 - Cryptographic Failures",
      recommendation: "Utilize crypto.randomBytes(32) ou crypto.randomUUID().",
      suggestedPatch: `- const token = Math.random().toString(36).slice(2)\n+ const token = crypto.randomBytes(32).toString("hex")`,
    });
  }
}

function inspectBinaryExpressions(ctx: AstContext, node: ts.BinaryExpression): void {
  const op = node.operatorToken.kind;

  if (
    op === ts.SyntaxKind.EqualsToken &&
    ts.isPropertyAccessExpression(node.left) &&
    (node.left.name.text === "innerHTML" || node.left.name.text === "outerHTML") &&
    !ts.isStringLiteral(node.right)
  ) {
    emitFinding(ctx, node, {
      ruleId: "SAST-003",
      title: `Atribuicao dinamica em '${node.left.name.text}' (risco de XSS)`,
      description: "Strings nao sanitizadas em innerHTML/outerHTML permitem injecao de scripts e handlers inline.",
      severity: "medium",
      cwe: "CWE-79",
      owasp: "A03:2021 - Injection",
      recommendation: "Prefira textContent ou criacao explicita de nos via document.createElement().",
    });
    return;
  }

  const isEq =
    op === ts.SyntaxKind.EqualsEqualsEqualsToken ||
    op === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
    op === ts.SyntaxKind.EqualsEqualsToken;
  if (!isEq) return;

  const leftTxt = node.left.getText(ctx.sf);
  const rightTxt = node.right.getText(ctx.sf);
  const isLiteralOrEnum = (n: ts.Expression, t: string) =>
    ts.isStringLiteralLike(n) ||
    ts.isNumericLiteral(n) ||
    t === "null" ||
    t === "undefined" ||
    t.includes("SyntaxKind.") ||
    n.kind === ts.SyntaxKind.NullKeyword;

  if (
    !isLiteralOrEnum(node.left, leftTxt) &&
    !isLiteralOrEnum(node.right, rightTxt) &&
    (SECRET_VAR_RE.test(leftTxt) || SECRET_VAR_RE.test(rightTxt)) &&
    !leftTxt.includes("length") &&
    !rightTxt.includes("length") &&
    !leftTxt.includes("typeof")
  ) {
    emitFinding(ctx, node, {
      ruleId: "SAST-005",
      title: "Comparacao de segredo/assinatura vulneravel a Timing Attack",
      description: "Operadores de igualdade padrao vazam informacao temporal sobre o prefixo correto do segredo.",
      severity: "medium",
      cwe: "CWE-208",
      owasp: "A02:2021 - Cryptographic Failures",
      recommendation: "Compare buffers de mesmo comprimento usando crypto.timingSafeEqual().",
    });
  }
}

export function analyzeJsTsAst(file: ScannedFile): Finding[] {
  const sf = ts.createSourceFile(file.relPath, file.content, ts.ScriptTarget.ES2022, true, getScriptKind(file.ext));
  const ctx: AstContext = { file, sf, findings: [] };

  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node)) {
      const callee = getCalleeName(node.expression);
      const firstArg = node.arguments[0];
      if (callee && firstArg) {
        inspectDatabaseAndShellCalls(ctx, node, callee, firstArg);
        inspectWebAndCryptoCalls(ctx, node, callee, firstArg);
      }
      inspectMathRandom(ctx, node);
    } else if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "Function") {
      emitFinding(ctx, node, {
        ruleId: "SAST-002",
        title: "Construcao dinamica de codigo via 'new Function()'",
        description: "Permite execucao arbitraria de codigo caso receba fragmentos controlados externamente.",
        severity: "high",
        cwe: "CWE-95",
        owasp: "A03:2021 - Injection",
        recommendation: "Substitua por funcoes estaticas predefinidas.",
      });
    } else if (ts.isBinaryExpression(node)) {
      inspectBinaryExpressions(ctx, node);
    } else if (
      ts.isPropertyAssignment(node) &&
      node.name.getText(sf) === "rejectUnauthorized" &&
      node.initializer.kind === ts.SyntaxKind.FalseKeyword
    ) {
      emitFinding(ctx, node, {
        ruleId: "SAST-007",
        title: "Validacao de certificado TLS desabilitada (rejectUnauthorized: false)",
        description: "Desativar a verificacao X.509 expoe a conexao a interceptacao Man-in-the-Middle (MitM).",
        severity: "medium",
        cwe: "CWE-295",
        owasp: "A02:2021 - Cryptographic Failures",
        recommendation: "Mantenha rejectUnauthorized: true e configure o certificado CA confiavel.",
      });
    }

    ts.forEachChild(node, visit);
  }

  visit(sf);
  return ctx.findings;
}
