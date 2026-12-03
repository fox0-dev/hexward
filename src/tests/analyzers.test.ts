import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { analyzeSast } from "../analyzers/sast";
import { analyzeSecrets } from "../analyzers/secrets";
import { runProjectScan } from "../core/scanner";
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
  assert.ok(rules.includes("SEC-010"), "Deve detectar URI de banco com senha");
  assert.ok(rules.includes("SEC-011"), "Deve detectar segredo de alta entropia");
  assert.equal(findings.length, 2, "Nao deve gerar falso positivo no placeholder");
});

test("analyzeSast identifica SQLi, webhook sem HMAC e ignora RegExp.exec()", () => {
  const f = mockFile(
    "routes.js",
    "JavaScript",
    [
      "const okMatch = /^abc/.exec(input);",
      "app.get('/u', (req, res) => db.query(`SELECT * FROM users WHERE name = '${req.query.n}'`));",
      "app.post('/webhook/events', (req, res) => { res.json({ ok: true }); });",
      "app.post('/webhook/secure', (req, res) => { const h = crypto.createHmac('sha256', key); res.end(); });",
    ].join("\n")
  );

  const findings = analyzeSast([f]);
  const rules = findings.map((x) => x.ruleId);
  assert.ok(rules.includes("SAST-001"), "Deve apontar SQLi interpolado");
  assert.ok(rules.includes("SAST-004"), "Deve apontar webhook sem verificacao HMAC");
  assert.ok(!rules.includes("SAST-002"), "Nao deve confundir RegExp.exec com child_process.exec");
  assert.equal(findings.filter((x) => x.ruleId === "SAST-004").length, 1);
});

test("parseGitHubRepoUrl aceita apenas repositorios HTTPS validos do GitHub", () => {
  assert.deepEqual(parseGitHubRepoUrl("https://github.com/fox0-dev/hexward"), {
    cleanUrl: "https://github.com/fox0-dev/hexward.git",
    label: "fox0-dev/hexward",
  });
  assert.equal(parseGitHubRepoUrl("http://github.com/fox0-dev/hexward"), null);
  assert.equal(parseGitHubRepoUrl("https://evil.com/fox0-dev/hexward"), null);
  assert.equal(parseGitHubRepoUrl("https://github.com/../etc/passwd"), null);
});

test("runProjectScan gera SARIF 2.1.0 valido no alvo demo e aprova auto-auditoria 100/100", async () => {
  const projectRoot = path.resolve(__dirname, "..", "..");
  const demoDir = path.join(projectRoot, "examples", "vulnerable-target");

  const demoReport = await runProjectScan({
    targetPath: demoDir,
    checkDependenciesOnline: false,
  });

  assert.ok(demoReport.findings.length >= 10, "Alvo demo deve acionar multiplos detectores");
  assert.ok(demoReport.duplicates.length >= 1, "Deve identificar duplicacao entre modulos do demo");

  const sarif = toSarifReport(demoReport) as { version: string; runs: Array<{ results: unknown[] }> };
  assert.equal(sarif.version, "2.1.0");
  assert.equal(sarif.runs[0].results.length, demoReport.findings.length);

  const selfReport = await runProjectScan({
    targetPath: projectRoot,
    checkDependenciesOnline: false,
    includeTests: false,
  });

  assert.equal(
    selfReport.findings.length,
    0,
    `Auto-auditoria do hexward deve ter 0 achados, mas encontrou: ${selfReport.findings.map((f) => `${f.ruleId}@${f.file}:${f.line}`).join(", ")}`
  );
  assert.equal(selfReport.score.overall, 100);
  assert.equal(selfReport.score.grade, "A+");
});
