// Alvo intencionalmente vulneravel utilizado apenas para demonstracao local do hexward
const express = require("express");
const crypto = require("crypto");
const fs = require("fs");
const { exec } = require("child_process");

const app = express();
app.use(express.json());

const dbConnectionUri = "postgresql://billing_srv:Pr0dDbSecret98xQv2@10.20.0.15:5432/billing";
const webhookSharedSecret = "v8Kp3Nm9Qx4Lz7Rw2Yt6Bc1Df5Gh8JkM";

function normalizeInvoicePayload(payload) {
  const customerId = String(payload.customerId || "").trim();
  const currency = String(payload.currency || "BRL").toUpperCase();
  const items = Array.isArray(payload.items) ? payload.items : [];
  let subtotal = 0;
  for (const item of items) {
    const qty = Math.max(1, Number(item.qty || 1));
    const unitPrice = Math.max(0, Number(item.price || 0));
    subtotal += qty * unitPrice;
  }
  const tax = Math.round(subtotal * 0.0925 * 100) / 100;
  const total = Math.round((subtotal + tax) * 100) / 100;
  return { customerId, currency, subtotal, tax, total };
}

app.get("/api/invoices", async (req, res) => {
  const status = req.query.status || "open";
  const rows = await req.db.query(`SELECT * FROM invoices WHERE status = '${status}'`);
  res.json({ dbConnectionUri: Boolean(dbConnectionUri), rows });
});

app.post("/api/webhook/gateway", (req, res) => {
  const event = req.body;
  res.json({ processed: true, id: event.id });
});

app.post("/api/diagnostics", (req, res) => {
  const clientToken = req.headers["x-admin-token"];
  if (clientToken === webhookSharedSecret) {
    const host = req.body.host;
    exec(`ping -c 2 ${host}`, (err, stdout) => {
      res.send(stdout || String(err));
    });
  } else {
    res.status(401).end();
  }
});

app.get("/api/export", (req, res) => {
  const resetToken = Math.random().toString(36).slice(2);
  const checksum = crypto.createHash("md5").update(resetToken).digest("hex");
  const raw = fs.readFileSync(req.query.file, "utf8");
  res.json({ checksum, raw });
});

module.exports = { app, normalizeInvoicePayload };
