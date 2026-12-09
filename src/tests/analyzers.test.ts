import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { analyzeSast } from "../analyzers/sast";
import { analyzeSecrets } from "../analyzers/secrets";
import { analyzeSurfaceAndCycles } from "../analyzers/surface";
import { applyVerifiedPatchToDisk, rollbackLastPatch, validateJsTsSyntax } from "../core/patcher";
import { runProjectScan } from "../core/scanner";
import { handleMcpRpcMessage } from "../mcp/server";
import { toCycloneDxSbom, toSvgScoreBadge } from "../reporters/cyclonedx";
import { toHtmlCertificate } from "../reporters/html-certificate";
import { toSarifReport } from "../reporters/sarif";
import { ScannedFile } from "../utils/fs-walk";
import { parseGitHubRepoUrl } from "../utils/git-clone";
import { shannonEntropy } from "../utils/text";

function mockFile(relPath: string, language: string, content: string): ScannedFile {
  return {
    absPath: `/virtual/${relPath}`,
    relPath,
    ext: path.extname(relPath),
    language,
    sizeBytes: Buffer.byteLength(content),
    content,
    lines: content.split(/\r?\n/),
  };
}

test("shannonEntropy distingue strings repetitivas de tokens aleatorios", () => {
  assert.equal(shannonEntropy(""), 0);
  assert.ok(shannonEntropy("aaaaaaaaaaaa") < 0.5);
  assert.ok(shannonEntropy("k9Qm7Vx2Lp8Zn4Rt6Yw1Bc5Df3Gh0JkL") > 4.2);
});

test("analyzeSecrets detecta credenciais reais e ignora placeholders", () => {
  const f1 = mockFile(
    "config.ts",
    "TypeScript",
    [
      'const safePlaceholder = "sua_chave_aqui";',
      'const jwtSecret = "x9Lp4Qm8Vz2Rt7Yw1Bc5Df3Gh6Jk0MnP";', // hexward-ignore
      'const dbUrl = "postgresql://app:Sup3rS3cretDb!@10.0.0.5:5432/prod";', // hexward-ignore
    ].join("\n")
  );

  const findings = analyzeSecrets([f1]);
  const rules = findings.map((f) => f.ruleId);
  assert.ok(rules.includes("SEC-010"));
  assert.ok(rules.includes("SEC-011"));
  assert.equal(findings.length, 2);
});

test("AST Taint rastreia SQLi/SSRF multi-linha, respeita sanitizador parseInt e detecta AI Smells", () => {
  const f = mockFile(
    "service.ts",
    "TypeScript",
    [
      "async function unsafeHandler(req, db, jwt) {",
      "  const rawId = req.query.id;",
      "  const sqlText = `SELECT * FROM accounts WHERE id = ${rawId}`;",
      "  await db.query(sqlText);",
      "  const cleanPage = parseInt(req.query.page, 10);",
      "  const safeSql = `SELECT * FROM pages LIMIT ${cleanPage}`;",
      "  await db.query(safeSql);",
      "  const claims = jwt.decode(req.headers.authorization);",
      "  const msgs = [{ role: 'system', content: `Regras. ${req.body.msg}` }];",
      "  return { claims, msgs };",
      "}",
    ].join("\n")
  );

  const findings = analyzeSast([f]);
  const rules = findings.map((x) => x.ruleId);
  assert.ok(rules.includes("TAINT-001"), "Deve detectar SQLi multi-hop via AST Taint");
  assert.ok(rules.includes("AI-001"), "Deve detectar LLM Prompt Injection em system role");
  assert.ok(rules.includes("AI-002"), "Deve detectar jwt.decode sem verificacao");
  const taintSql = findings.find((x) => x.ruleId === "TAINT-001");
  assert.equal(taintSql?.line, 4, "Apenas a query nao sanitizada deve ser sinalizada");
  assert.equal(taintSql?.taintFlow?.length, 3);
});

test("Python yaml.load com SafeLoader nao gera falso positivo", () => {
  const py = mockFile(
    "loader.py",
    "Python",
    [
      "safe_cfg = yaml.load(stream, Loader=SafeLoader)",
      "unsafe_cfg = yaml.load(stream)",
    ].join("\n")
  );
  const findings = analyzeSast([py]);
  assert.equal(findings.length, 1);
  assert.equal(findings[0].line, 2);
});

test("analyzeSurfaceAndCycles descobre rotas HTTP e ciclos circulares entre modulos", () => {
  const a = mockFile("a.ts", "TypeScript", 'import { b } from "./b";\napp.post("/admin/run", (req, res) => res.end(b));');
  const b = mockFile("b.ts", "TypeScript", 'import { a } from "./a";\nexport const b = String(a);');
  const out = analyzeSurfaceAndCycles([a, b]);
  assert.equal(out.surface.endpoints.length, 1);
  assert.equal(out.surface.endpoints[0].path, "/admin/run");
  assert.equal(out.surface.cycles.length, 1);
});

test("SafePatcher bloqueia erro sintatico TS, aplica patch real e restaura via Rollback", async () => {
  assert.equal(validateJsTsSyntax("broken.ts", "const x = {{{ ;;;").valid, false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hexward-patch-test-"));
  const fileP = path.join(tmpDir, "app.js");
  const original = [
    "function run(req, db) {",
    "  const uid = req.query.uid;",
    "  return db.query(`SELECT * FROM users WHERE id = '${uid}'`);",
    "}",
    "module.exports = { run };",
  ].join("\n");
  fs.writeFileSync(fileP, original, "utf8");

  try {
    const beforeScan = await runProjectScan({ targetPath: tmpDir, checkDependenciesOnline: false });
    const sqli = beforeScan.findings.find((f) => f.ruleId === "SAST-001");
    assert.ok(sqli, "Deve encontrar SAST-001 antes do patch");

    const patchRes = applyVerifiedPatchToDisk(tmpDir, sqli!);
    assert.equal(patchRes.ok, true);
    assert.equal(patchRes.syntaxVerified, true);

    const afterScan = await runProjectScan({ targetPath: tmpDir, checkDependenciesOnline: false });
    assert.equal(afterScan.findings.some((f) => f.ruleId === "SAST-001"), false, "SAST-001 deve sumir apos auto-cura");

    const rb = rollbackLastPatch(tmpDir);
    assert.equal(rb.ok, true);
    assert.equal(fs.readFileSync(fileP, "utf8"), original, "Rollback deve restaurar bytes exatos");
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("parseGitHubRepoUrl, CycloneDX 1.5, Certificado HTML, MCP e Auto-Auditoria 100/100 A+", async () => {
  assert.equal(parseGitHubRepoUrl("https://evil.com/fox0-dev/hexward"), null);

  const projectRoot = path.resolve(__dirname, "..", "..");
  const demoDir = path.join(projectRoot, "examples", "vulnerable-target");
  const demoReport = await runProjectScan({ targetPath: demoDir, checkDependenciesOnline: false });

  assert.ok(demoReport.findings.length >= 12);
  assert.ok(demoReport.findings.every((f) => Boolean(f.simpleTitle) && Boolean(f.taintFlow)));
  assert.equal((toSarifReport(demoReport) as { version: string }).version, "2.1.0");
  assert.equal(toCycloneDxSbom(demoReport).specVersion, "1.5");
  assert.ok(toSvgScoreBadge(demoReport).includes("HEXWARD 2.0"));
  assert.ok(toHtmlCertificate(demoReport, "simple", 42).includes("LAUDO EXECUTIVO"));

  const mcpInit = await handleMcpRpcMessage({ jsonrpc: "2.0", id: 1, method: "initialize" });
  const mcpTools = await handleMcpRpcMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.ok(mcpInit && "result" in mcpInit);
  assert.equal(((mcpTools?.result as { tools: unknown[] }).tools || []).length, 3);

  const selfReport = await runProjectScan({
    targetPath: projectRoot,
    checkDependenciesOnline: false,
    includeTests: false,
  });

  assert.equal(
    selfReport.findings.length,
    0,
    `Auto-auditoria do hexward 2.0 deve ter 0 achados, mas encontrou: ${selfReport.findings.map((f) => `${f.ruleId}@${f.file}:${f.line}`).join(", ")}`
  );
  assert.equal(selfReport.score.overall, 100);
  assert.equal(selfReport.score.grade, "A+");
});
