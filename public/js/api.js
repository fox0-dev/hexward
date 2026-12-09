const AI_STORAGE_KEY = "hexward_ai_config_v1";
const THEME_KEY = "hexward_theme_v1";
const LANG_MODE_KEY = "hexward_lang_mode_v2";
const TRIAGE_KEY = "hexward_triage_v1";

export async function fetchServerMeta() {
  const res = await fetch("/api/meta");
  if (!res.ok) throw new Error("Falha ao consultar metadados do servidor.");
  return res.json();
}

export async function fetchDirectoryList(dirPath) {
  const qs = dirPath ? `?path=${encodeURIComponent(dirPath)}` : "";
  const res = await fetch(`/api/fs/dirs${qs}`);
  if (!res.ok) throw new Error("Não foi possível listar as pastas locais.");
  return res.json();
}

export async function fetchHistory() {
  const res = await fetch("/api/history");
  if (!res.ok) return [];
  const data = await res.json();
  return data.history || [];
}

export async function fetchCachedReport(scanId) {
  const res = await fetch(`/api/report/${encodeURIComponent(scanId)}`);
  if (!res.ok) throw new Error("Relatório expirado em memória.");
  return res.json();
}

export async function fetchFileSource(scanId, relFile) {
  const url = `/api/file?scanId=${encodeURIComponent(scanId)}&file=${encodeURIComponent(relFile)}`;
  const res = await fetch(url);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Falha ao carregar arquivo.");
  return data;
}

export async function runScanApi(payload) {
  const res = await fetch("/api/scan", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Falha ao executar varredura.");
  return data;
}

export async function requestRemediationApi(scanId, findingId, aiConfig) {
  const res = await fetch("/api/remediate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scanId, findingId, aiConfig }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Falha ao gerar sugestão de correção.");
  return data;
}

export async function applyVerifiedPatchApi(scanId, findingId, customDiff, offline) {
  const res = await fetch("/api/patch/apply", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scanId, findingId, customDiff, offline }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Não foi possível aplicar o patch.");
  return data;
}

export async function rollbackPatchApi(scanId, offline) {
  const res = await fetch("/api/patch/rollback", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scanId, offline }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Falha ao desfazer alteração.");
  return data;
}

export async function installPreCommitApi(scanId) {
  const res = await fetch("/api/guard/precommit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scanId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Não foi possível instalar o hook.");
  return data;
}

export async function pingAiProviderApi(aiConfig) {
  const res = await fetch("/api/ai/ping", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ aiConfig }),
  });
  return res.json();
}

export function loadAiConfig() {
  try {
    const raw = sessionStorage.getItem(AI_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.provider && parsed.provider !== "none" ? parsed : null;
  } catch {
    return null;
  }
}

export function saveAiConfig(config) {
  if (!config || !config.provider || config.provider === "none") {
    sessionStorage.removeItem(AI_STORAGE_KEY);
    return;
  }
  sessionStorage.setItem(AI_STORAGE_KEY, JSON.stringify(config));
}

export function loadTheme() {
  return localStorage.getItem(THEME_KEY) || "dark";
}

export function saveTheme(theme) {
  localStorage.setItem(THEME_KEY, theme);
}

export function loadLangMode() {
  const v = localStorage.getItem(LANG_MODE_KEY);
  return v === "engineer" ? "engineer" : "simple";
}

export function saveLangMode(mode) {
  localStorage.setItem(LANG_MODE_KEY, mode === "engineer" ? "engineer" : "simple");
}

export function loadTriageMap() {
  try {
    return JSON.parse(localStorage.getItem(TRIAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

export function saveTriageStatus(findingId, status) {
  const map = loadTriageMap();
  if (status === "open") delete map[findingId];
  else map[findingId] = status;
  localStorage.setItem(TRIAGE_KEY, JSON.stringify(map));
}
