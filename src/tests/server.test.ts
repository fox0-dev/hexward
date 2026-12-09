import assert from "node:assert/strict";
import { AddressInfo } from "node:net";
import test from "node:test";
import { startWebServer } from "../server";

test("API HTTP v2.0 aplica CSP estrito, bloqueia pasta fantasma/CSRF e exporta CycloneDX/HTML/SVG", async () => {
  const server = await startWebServer({ port: 0, host: "127.0.0.1" });
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    const metaRes = await fetch(`${base}/api/meta`);
    assert.equal(metaRes.status, 200);
    const metaJson = (await metaRes.json()) as { version: string; mcpCommand: string };
    assert.equal(metaJson.version, "2.0.0");
    assert.equal(metaJson.mcpCommand, "npx hexward mcp");

    const indexRes = await fetch(`${base}/`);
    assert.equal(indexRes.status, 200);
    const csp = indexRes.headers.get("content-security-policy") || "";
    assert.ok(csp.includes("script-src 'self'") && !csp.includes("unsafe-inline"));
    assert.equal(indexRes.headers.get("x-frame-options"), "DENY");

    const traversalRes = await fetch(`${base}/..%2fpackage.json`);
    assert.equal(traversalRes.status, 404);

    const csrfRes = await fetch(`${base}/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://attacker.example" },
      body: JSON.stringify({ mode: "demo", offline: true }),
    });
    assert.equal(csrfRes.status, 403);

    const ghostDirRes = await fetch(`${base}/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "local", targetPath: "C:/pasta-inexistente-hexward-xyz", offline: true }),
    });
    assert.equal(ghostDirRes.status, 400, "Pasta inexistente nao pode receber nota 100 falsa");

    const pingRes = await fetch(`${base}/api/ai/ping`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.equal(pingRes.status, 200);
    const pingJson = (await pingRes.json()) as { ok: boolean; message: string };
    assert.equal(pingJson.ok, false, "Sem IA configurada deve alertar claramente que a IA nao esta ativa");
    assert.ok(pingJson.message.includes("Nenhuma IA"));

    const scanRes = await fetch(`${base}/api/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "demo", offline: true }),
    });
    assert.equal(scanRes.status, 200);
    const report = (await scanRes.json()) as {
      scanId: string;
      findings: Array<{ id: string; simpleTitle?: string }>;
      timeline?: unknown[];
      surface?: { endpoints: unknown[] };
    };
    assert.ok(report.scanId);
    assert.ok(report.findings.length >= 12);
    assert.ok(Boolean(report.findings[0].simpleTitle));
    assert.ok((report.timeline || []).length >= 3);
    assert.ok((report.surface?.endpoints || []).length >= 4);

    const cdxRes = await fetch(`${base}/api/export/${report.scanId}?format=cyclonedx`);
    assert.equal(cdxRes.status, 200);
    const cdxJson = (await cdxRes.json()) as { specVersion: string };
    assert.equal(cdxJson.specVersion, "1.5");

    const htmlRes = await fetch(`${base}/api/export/${report.scanId}?format=html&lang=simple&initialScore=35`);
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.ok(htmlText.includes("Evolução nesta sessão"));

    const svgRes = await fetch(`${base}/api/export/${report.scanId}?format=svg`);
    assert.equal(svgRes.status, 200);
    assert.ok((await svgRes.text()).includes("<svg"));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
