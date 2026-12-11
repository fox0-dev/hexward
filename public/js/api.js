const AI_STORAGE_KEY = "hexward_ai_config_v1";
const IGNORED_STORAGE_KEY = "hexward_ignored_v2";

async function postJson(url, payload) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Falha na requisição ao servidor.");
  return data;
}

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

export function runScanApi(payload) {
  return postJson("/api/scan", payload);
}

export function requestRemediationApi(scanId, findingId, aiConfig) {
  return postJson("/api/remediate", { scanId, findingId, aiConfig });
}

export function applyVerifiedPatchApi(scanId, findingId, customDiff, offline) {
  return postJson("/api/patch/apply", { scanId, findingId, customDiff, offline });
}

export function rollbackPatchApi(scanId, offline) {
  return postJson("/api/patch/rollback", { scanId, offline });
}

export function installPreCommitApi(scanId) {
  return postJson("/api/guard/precommit", { scanId });
}

export async function pingAiProviderApi(aiConfig) {
  const res = await fetch("/api/ai/ping", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ aiConfig }),
  });
  return res.json();
}

export function readStoredPrefs() {
  const prefs = { theme: "dark", lang: "simple", motion: "full" };
  try {
    prefs.theme = localStorage.getItem("hw-theme") || prefs.theme;
    prefs.lang = localStorage.getItem("hw-lang") || prefs.lang;
    prefs.motion = localStorage.getItem("hw-motion") || prefs.motion;
  } catch {
    /* armazenamento bloqueado */
  }
  try {
    const raw = JSON.parse(window.name || "{}");
    if (raw && raw.hwPrefs) {
      prefs.theme = raw.hwPrefs.theme || prefs.theme;
      prefs.lang = raw.hwPrefs.lang || prefs.lang;
      prefs.motion = raw.hwPrefs.motion || prefs.motion;
    }
  } catch {
    /* window.name livre */
  }
  return prefs;
}

export function writeStoredPrefs(prefs) {
  try {
    localStorage.setItem("hw-theme", prefs.theme);
    localStorage.setItem("hw-lang", prefs.lang);
    localStorage.setItem("hw-motion", prefs.motion);
  } catch {
    /* ignora */
  }
  try {
    window.name = JSON.stringify({ hwPrefs: prefs });
  } catch {
    /* ignora */
  }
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

export function loadIgnoredSet(targetKey) {
  try {
    const all = JSON.parse(localStorage.getItem(IGNORED_STORAGE_KEY) || "{}");
    return new Set(Array.isArray(all[targetKey]) ? all[targetKey] : []);
  } catch {
    return new Set();
  }
}

export function saveIgnoredSet(targetKey, idSet) {
  try {
    const all = JSON.parse(localStorage.getItem(IGNORED_STORAGE_KEY) || "{}");
    all[targetKey] = [...idSet];
    localStorage.setItem(IGNORED_STORAGE_KEY, JSON.stringify(all));
  } catch {
    /* ignora */
  }
}
