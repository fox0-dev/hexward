import ts from "typescript";
import { Finding } from "../../types";
import { ScannedFile } from "../../utils/fs-walk";
import { createFindingId, extractSnippet } from "../../utils/text";

const SQL_VERB_RE = /\b(SELECT|INSERT|UPDATE|DELETE|DROP|ALTER|UNION|FROM|WHERE)\b/i;
const SECRET_IDENT_RE = /(?:token|secret|hmac|signature|apikey|api_key|webhook_secret)/i;
const RANDOM_SEC_IDENT_RE = /(?:token|secret|otp|pin|salt|nonce|session|csrf|password|key)/i;
const USER_INPUT_RE = /\b(?:req\.(?:body|query|params)|request\.(?:body|query|params)|searchParams\.get)\b/;

function getScriptKind(ext: string): ts.ScriptKind {
  switch (ext) {
    case ".tsx": return ts.ScriptKind.TSX;
    case ".jsx": return ts.ScriptKind.JSX;
    case ".js":
    case ".mjs":
    case ".cjs": return ts.ScriptKind.JS;
    default: return ts.ScriptKind.TS;
  }
}

function isDynamicExpr(node: ts.Expression): boolean {
  if (ts.isTemplateExpression(node)) return node.templateSpans.length > 0;
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return !ts.isStringLiteral(node.left) || !ts.isStringLiteral(node.right);
  }
  return false;
}

function getCalleeName(expr: ts.LeftHandSideExpression): { obj?: string; prop: string } | null {
  if (ts.isIdentifier(expr)) {
    return { prop: expr.text };
  }
  if (ts.isPropertyAccessExpression(expr)) {
    return {
      obj: expr.expression.getText(),
      prop: expr.name.text,
    };
  }
  return null;
}

export function analyzeJsTsAst(file: ScannedFile): Finding[] {
  const findings: Finding[] = [];
  const sf = ts.createSourceFile(
    file.relPath,
    file.content,
    ts.ScriptTarget.ES2022,
    true,
    getScriptKind(file.ext)
  );

  function report(
    node: ts.Node,
    ruleId: string,
    title: string,
    description: string,
    severity: Finding["severity"],
    cwe: string,
    owasp: string,
    recommendation: string,
    suggestedPatch?: string
  ): void {
    const start = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    const end = sf.getLineAndCharacterOfPosition(node.getEnd());
    const line = start.line + 1;
    const endLine = end.line + 1;

    if (file.lines[line - 1]?.includes("hexward-ignore")) return;

    findings.push({
      id: createFindingId(ruleId, file.relPath, line, title.slice(0, 10)),
      ruleId,
      title,
      description,
      severity,
      category: "sast",
      cwe,
      owasp,
      file: file.relPath,
      line,
      endLine,
      column: start.character + 1,
      snippet: extractSnippet(file.lines, line, endLine),
      recommendation,
      suggestedPatch,
      confidence: "high",
    });
  }

  function visit(node: ts.Node): void {
    // 1. Inspecao de chamadas de funcao / metodos
    if (ts.isCallExpression(node)) {
      const callee = getCalleeName(node.expression);
      const firstArg = node.arguments[0];

      if (callee && firstArg) {
        // SAST-001: SQL Injection por interpolacao/concatenacao
        if (
          ["query", "execute", "raw", "$queryRawUnsafe", "$executeRawUnsafe", "all", "get"].includes(callee.prop) &&
          isDynamicExpr(firstArg) &&
          SQL_VERB_RE.test(firstArg.getText(sf))
        ) {
          report(
            node,
            "SAST-001",
            "Possivel SQL Injection por construcao dinamica de query",
            `A chamada '${callee.prop}()' recebe uma query SQL montada via concatenacao ou template string interpolada, permitindo alteracao da arvore sintatica SQL caso haja entrada externa.`,
            "critical",
            "CWE-89",
            "A03:2021 - Injection",
            "Utilize exclusivamente Prepared Statements com placeholders posicionais ($1, $2 ou ?) passando os valores em array separado.",
            `- db.${callee.prop}(\`SELECT * FROM users WHERE id = \${userId}\`)\n+ db.${callee.prop}("SELECT * FROM users WHERE id = $1", [userId])`
          );
        }

        // SAST-002: Execucao arbitraria de codigo ou shell (RCE / Command Injection)
        if (callee.prop === "eval" || (callee.prop === "Function" && callee.obj === undefined)) {
          report(
            node,
            "SAST-002",
            `Uso de interpretador dinamico '${callee.prop}()'`,
            "A avaliacao dinamica de strings em tempo de execucao abre margem para Remote Code Execution (RCE) ou Cross-Site Scripting (XSS).",
            "critical",
            "CWE-95",
            "A03:2021 - Injection",
            "Substitua eval()/Function() por parsing estruturado (JSON.parse) ou mapeamento estatico de funcoes permitidas."
          );
        }

        if (
          (callee.prop === "exec" || callee.prop === "execSync") &&
          callee.obj !== "stmt" &&
          !ts.isRegularExpressionLiteral(node.expression) &&
          !(callee.obj && /RegExp|pattern|re|regex|sig/i.test(callee.obj)) &&
          (isDynamicExpr(firstArg) || ts.isIdentifier(firstArg))
        ) {
          report(
            node,
            "SAST-002",
            `Possivel Command Injection em '${callee.prop}()'`,
            "child_process.exec invoca um interpretador de shell (/bin/sh ou cmd.exe). Argumentos dinamicos permitem encadeamento de comandos via metacaracteres (; | && $()).",
            "critical",
            "CWE-78",
            "A03:2021 - Injection",
            "Substitua exec/execSync por execFile/spawn sem shell ({ shell: false }) passando argumentos em array validado.",
            `- exec(\`ping -c 1 \${targetHost}\`)\n+ execFile("ping", ["-c", "1", targetHost])`
          );
        }

        // SAST-003: document.write
        if (callee.obj === "document" && (callee.prop === "write" || callee.prop === "writeln")) {
          report(
            node,
            "SAST-003",
            "Uso inseguro de document.write()",
            "document.write injeta marcacao diretamente no fluxo do DOM e facilita vetores de DOM-based XSS.",
            "medium",
            "CWE-79",
            "A03:2021 - Injection",
            "Manipule o DOM via document.createElement() e atribuicao segura em textContent."
          );
        }

        // SAST-004: Rota de Webhook sem verificacao de assinatura HMAC ou middleware de autenticacao
        if (
          ["post", "all", "use"].includes(callee.prop) &&
          ts.isStringLiteralLike(firstArg) &&
          /webhook/i.test(firstArg.text) &&
          node.arguments.length === 2
        ) {
          const handlerText = node.arguments[1].getText(sf);
          const hasVerification =
            /(?:createHmac|timingSafeEqual|verify|signature|x-hub-signature|stripe-signature|apikey|authorization|secret)/i.test(
              handlerText
            );
          if (!hasVerification) {
            report(
              node,
              "SAST-004",
              `Endpoint de Webhook ('${firstArg.text}') sem validacao criptografica aparente`,
              "A rota de webhook aceita payloads POST diretamente no handler sem middleware de autenticacao e sem verificacao de assinatura HMAC, permitindo que terceiros forjem eventos JSON.",
              "high",
              "CWE-345",
              "A08:2021 - Software and Data Integrity Failures",
              "Valide a assinatura HMAC-SHA256 do cabecalho (ex.: X-Hub-Signature-256) usando crypto.timingSafeEqual sobre o raw body antes de processar o evento."
            );
          }
        }

        // SAST-006: Hash criptografico obsoleto
        if (callee.prop === "createHash" && ts.isStringLiteralLike(firstArg)) {
          const algo = firstArg.text.toLowerCase();
          if (algo === "md5" || algo === "sha1") {
            report(
              node,
              "SAST-006",
              `Algoritmo de hash obsoleto ('${algo}')`,
              `O algoritmo ${algo.toUpperCase()} sofre de colisoes praticas e e inadequado para integridade criptografica, tokens ou senhas.`,
              algo === "md5" ? "high" : "medium",
              "CWE-328",
              "A02:2021 - Cryptographic Failures",
              "Para senhas utilize scrypt/Argon2id/bcrypt; para integridade e assinaturas utilize SHA-256 ou superior.",
              `- crypto.createHash("${algo}")\n+ crypto.createHash("sha256")`
            );
          }
        }

        // SAST-008: Path Traversal em leitura/envio de arquivo com input direto da requisicao
        if (
          ["readFile", "readFileSync", "sendFile", "unlink", "unlinkSync", "createReadStream"].includes(callee.prop) &&
          USER_INPUT_RE.test(firstArg.getText(sf))
        ) {
          report(
            node,
            "SAST-008",
            `Possivel Path Traversal em '${callee.prop}()'`,
            "Dados controlados pelo cliente sao repassados diretamente para operacao de sistema de arquivos sem normalizacao canonica visivel.",
            "high",
            "CWE-22",
            "A01:2021 - Broken Access Control",
            "Resolva o caminho com path.resolve(BASE_DIR, input) e valide que o resultado inicia estritamente com BASE_DIR + path.sep."
          );
        }
      }

      // Math.random() em contexto de seguranca
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.expression.getText(sf) === "Math" &&
        node.expression.name.text === "random"
      ) {
        const parentText = node.parent ? node.parent.getText(sf) : "";
        if (RANDOM_SEC_IDENT_RE.test(parentText)) {
          report(
            node,
            "SAST-006",
            "Gerador pseudoaleatorio inseguro (Math.random) em contexto sensivel",
            "Math.random() nao e criptograficamente seguro (CSPRNG) e seus estados internos podem ser previstos por um atacante.",
            "high",
            "CWE-338",
            "A02:2021 - Cryptographic Failures",
            "Utilize crypto.randomBytes() ou crypto.randomUUID() para gerar tokens, chaves, codigos OTP ou identificadores de sessao.",
            `- const token = Math.random().toString(36).slice(2)\n+ const token = crypto.randomBytes(32).toString("hex")`
          );
        }
      }
    }

    // 2. new Function(...)
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "Function") {
      report(
        node,
        "SAST-002",
        "Construcao dinamica de codigo via 'new Function()'",
        "Equivalente ao eval(), permite execucao arbitraria caso receba fragmentos controlados pelo usuario.",
        "high",
        "CWE-95",
        "A03:2021 - Injection",
        "Remova a compilacao dinamica de strings em favor de funcoes predefinidas."
      );
    }

    // 3. SAST-003: Atribuicao direta a innerHTML / outerHTML com valor dinamico
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      (node.left.name.text === "innerHTML" || node.left.name.text === "outerHTML") &&
      !ts.isStringLiteral(node.right)
    ) {
      report(
        node,
        "SAST-003",
        `Atribuicao dinamica em '${node.left.name.text}' (risco de XSS)`,
        "Inserir strings dinamicas via innerHTML/outerHTML interpreta tags <script> e atributos on* caso os dados nao tenham passado por sanitizacao contextual.",
        "medium",
        "CWE-79",
        "A03:2021 - Injection",
        "Prefira textContent para texto puro ou construa elementos com document.createElement()."
      );
    }

    // 4. SAST-005: Comparacao direta === / !== de segredos ou assinaturas (Timing Attack)
    if (
      ts.isBinaryExpression(node) &&
      (node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken ||
        node.operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken ||
        node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsToken)
    ) {
      const leftTxt = node.left.getText(sf);
      const rightTxt = node.right.getText(sf);
      const isNullOrEmpty = (n: ts.Expression, t: string) =>
        ts.isStringLiteral(n) && n.text === "" ||
        t === "null" ||
        t === "undefined" ||
        n.kind === ts.SyntaxKind.NullKeyword;

      if (
        !isNullOrEmpty(node.left, leftTxt) &&
        !isNullOrEmpty(node.right, rightTxt) &&
        (SECRET_IDENT_RE.test(leftTxt) || SECRET_IDENT_RE.test(rightTxt)) &&
        !leftTxt.includes("length") &&
        !rightTxt.includes("length") &&
        !leftTxt.includes("typeof")
      ) {
        report(
          node,
          "SAST-005",
          "Comparacao de segredo/assinatura vulneravel a Timing Attack",
          "Operadores de igualdade padrao encerram no primeiro byte divergente, permitindo inferencia estatistica byte a byte de tokens ou assinaturas HMAC.",
          "medium",
          "CWE-208",
          "A02:2021 - Cryptographic Failures",
          "Compare buffers de mesmo tamanho utilizando crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))."
        );
      }
    }

    // 5. SAST-007: TLS rejectUnauthorized: false estatico
    if (
      ts.isPropertyAssignment(node) &&
      node.name.getText(sf) === "rejectUnauthorized" &&
      node.initializer.kind === ts.SyntaxKind.FalseKeyword
    ) {
      report(
        node,
        "SAST-007",
        "Validacao de certificado TLS desabilitada (rejectUnauthorized: false)",
        "Desativar a verificacao da cadeia X.509 expoe a comunicacao a interceptacao Man-in-the-Middle (MitM).",
        "medium",
        "CWE-295",
        "A02:2021 - Cryptographic Failures",
        "Mantenha rejectUnauthorized: true e forneca o certificado raiz confiavel na propriedade 'ca' caso utilize CA interna."
      );
    }

    ts.forEachChild(node, visit);
  }

  visit(sf);
  return findings;
}
