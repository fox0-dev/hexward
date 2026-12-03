import assert from "node:assert/strict";
import { AddressInfo } from "node:net";
import test from "node:test";
import { startWebServer } from "../server";

test("API HTTP aplica CSP, bloqueia CSRF/Path Traversal e serve explorador de codigo + historico", async () => {
  const server = await startWebServer({ port: 0, host: "127.0.0.1" });
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    const indexRes = await fetch(`${base}/`);
    assert.equal(indexRes.status, 200);
    const csp = indexRes.headers.get("content-security-policy") || "";
    assert.ok(csp.includes("script-src 'self'") && !csp.includes("unsafe-inline"));
    assert.equal(indexRes.headers.get("x-frame-options"), "DENY");

    const traversalRes = await fetch(`${base}/..%2fpackage.json`);
    assert.equal(traversalRes.status, 404);

    const csrfRes = await fetch(`${base}/api/scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://attacker.example",
      },
      body: JSON.stringify({ mode: "demo", offline: true }),
    });
    assert.equal(csrfRes.status, 403);

    const scanRes = await fetch(`${base}/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "demo", offline: true }),
    });
    assert.equal(scanRes.status, 200);
    const report = (await scanRes.json()) as {
      scanId: string;
      findings: Array<{ id: string }>;
      filesIndex: Array<{ file: string }>;
      packages: Array<{ name: string }>;
    };
    assert.ok(report.scanId);
    assert.ok(report.findings.length > 0);
    assert.ok(report.filesIndex.length >= 4);
    assert.ok(report.packages.length >= 1);

    const fileRes = await fetch(
      `${base}/api/file?scanId=${encodeURIComponent(report.scanId)}&file=${encodeURIComponent("api.js")}`
    );
    assert.equal(fileRes.status, 200);
    const filePayload = (await fileRes.json()) as { lines: string[]; findings: unknown[] };
    assert.ok(filePayload.lines.length > 20);
    assert.ok(filePayload.findings.length > 0);

    const histRes = await fetch(`${base}/api/history`);
    assert.equal(histRes.status, 200);
    const histJson = (await histRes.json()) as { history: Array<{ scanId: string }> };
    assert.ok(histJson.history.some((h) => h.scanId === report.scanId));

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
