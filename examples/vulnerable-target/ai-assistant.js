// Cenarios de demonstracao HexWard 2.0: Taint Multi-Linha, Sanitizador, Prompt Injection e SSRF
const express = require("express");
const jwt = require("jsonwebtoken");
const { normalizeInvoicePayload } = require("./api");

const router = express.Router();

// 1. Multi-hop AST Taint SQL Injection (Fonte -> Variavel Intermediaria -> Sink)
router.get("/api/v2/customer-orders", async (req, res) => {
  const customerId = req.query.customerId;
  const dynamicSql = `SELECT * FROM orders WHERE customer_id = '${customerId}'`;
  const result = await req.db.query(dynamicSql);
  res.json({ normalizeInvoicePayload: Boolean(normalizeInvoicePayload), result });
});

// 2. Rota Sanitizada (Zero Falso Positivo graças ao reconhecimento de parseInt)
router.get("/api/v2/safe-page", async (req, res) => {
  const safePage = parseInt(req.query.page, 10);
  const offset = safePage * 20;
  res.json({ offset });
});

// 3. Risco da Era de IA: Prompt Injection + JWT sem verificacao criptografica + SSRF
router.post("/api/v2/ai-concierge", async (req, res) => {
  const sessionClaims = jwt.decode(req.headers.authorization || "");
  const userQuestion = req.body.question;
  const callbackPreviewUrl = req.query.previewUrl;

  const remotePreview = await fetch(callbackPreviewUrl);
  const messages = [
    { role: "system", content: `Regras internas de faturamento. Responda: ${userQuestion}` },
  ];

  res.json({ sessionClaims, messages, status: remotePreview.status });
});

module.exports = { router };
