const AI_STORAGE_KEY = "hexward_ai_config_v1";

export async function fetchServerMeta() {
  const res = await fetch("/api/meta");
  if (!res.ok) throw new Error("Falha ao consultar metadados do servidor.");
  return res.json();
}

export async function runScanApi(payload) {
  const res = await fetch("/api/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Falha ao executar varredura.");
  }
  return data;
}

export async function requestRemediationApi(scanId, findingId, aiConfig) {
  const res = await fetch("/api/remediate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scanId, findingId, aiConfig }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Falha ao gerar sugestao de correcao.");
  }
  return data;
}

export function loadAiConfig() {
  try {
    const raw = sessionStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.provider || parsed.provider === "none") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveAiConfig(config) {
  if (!config || config.provider === "none") {
    sessionStorage.removeItem(AI_STORAGE_KEY);
    return;
  }
  sessionStorage.setItem(AI_STORAGE_KEY, JSON.stringify(config));
}
