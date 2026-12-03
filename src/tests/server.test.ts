import assert from "node:assert/strict";
import { AddressInfo } from "node:net";
import test from "node:test";
import { startWebServer } from "../server";

test("API HTTP aplica CSP, bloqueia CSRF/Path Traversal e executa scan + exportacao", async () => {
  const server = await startWebServer({ port: 0, host: "127.0.0.1" });
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Pagina inicial e cabecalhos de seguranca
    const indexRes = await fetch(`${base}/`);
    assert.equal(indexRes.status, 200);
    const csp = indexRes.headers.get("content-security-policy") || "";
    assert.ok(csp.includes("script-src 'self'") && !csp.includes("unsafe-inline"));
    assert.equal(indexRes.headers.get("x-frame-options"), "DENY");

    // 2. Bloqueio de tentativa de Path Traversal
    const traversalRes = await fetch(`${base}/..%2fpackage.json`);
    assert.equal(traversalRes.status, 404);

    // 3. Bloqueio Anti-CSRF quando Origin diverge do Host
    const csrfRes = await fetch(`${base}/api/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://attacker.example",
      },
      body: JSON.stringify({ mode: "demo", offline: true }),
    });
    assert.equal(csrfRes.status, 403);

    // 4. Scan valido no modo demo + remediacao deterministica + download SARIF
    const scanRes = await fetch(`${base}/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "demo", offline: true }),
    });
    assert.equal(scanRes.status, 200);
    const report = (await scanRes.json()) as { scanId: string; findings: Array<{ id: string }> };
    assert.ok(report.scanId);
    assert.ok(report.findings.length > 0);

    const remRes = await fetch(`${base}/api/remediate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scanId: report.scanId, findingId: report.findings[0].id }),
    });
    assert.equal(remRes.status, 200);
    const remJson = (await remRes.json()) as { diff: string; source: string };
    assert.equal(remJson.source, "rule");
    assert.ok(remJson.diff.length > 0);

    const sarifRes = await fetch(`${base}/api/export/${report.scanId}?format=sarif`);
    assert.equal(sarifRes.status, 200);
    const sarifJson = (await sarifRes.json()) as { version: string };
    assert.equal(sarifJson.version, "2.1.0");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
