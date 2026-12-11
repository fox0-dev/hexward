import { loadIgnoredSet, readStoredPrefs, saveIgnoredSet, writeStoredPrefs } from "./api.js";

export const SEV = { critical: "Crítico", high: "Alto", medium: "Médio", low: "Baixo" };
export const SEV_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };
export const STATUS = { open: "Aberto", fixed: "Corrigido", ignored: "Ignorado" };

const CATEGORY_MAP = {
  sast: "Código & IA",
  secrets: "Segredos",
  architecture: "Estrutura",
  duplication: "Estrutura",
  dependencies: "Pacotes",
};

const PENALTY_WEIGHT = { critical: 26, high: 14, medium: 6, low: 2 };
const BASE_IMPACT = { critical: 14, high: 8, medium: 4, low: 1 };

const initialPrefs = readStoredPrefs();

export const state = {
  view: "overview",
  report: null,
  project: { name: "hexward", branch: "main", files: 0, lines: 0, routes: 0, duration: "—" },
  findings: [],
  fixedArchive: new Map(),
  aiCache: new Map(),
  initialSessionScore: null,
  rollbackCount: 0,
  search: "",
  severityFilter: new Set(),
  category: "all",
  statusFilter: "open",
  sort: "severity",
  selected: new Set(),
  scanAt: Date.now(),
  scanning: false,
  offline: false,
  sentinelEnabled: true,
  sentinelSource: null,
  lastScanPayload: { mode: "demo" },
  meta: null,
  theme: initialPrefs.theme === "light" ? "light" : "dark",
  engineer: initialPrefs.lang === "eng",
  reduceMotion: initialPrefs.motion === "reduced",
};

function clampScore(val) {
  return Math.max(0, Math.min(100, Math.round(val)));
}

function penaltyFor(items) {
  let sum = 0;
  for (const item of items) sum += PENALTY_WEIGHT[item.severity] || 0;
  return Math.min(100, sum);
}

export function computeBreakdown(activeList) {
  const sec = clampScore(100 - penaltyFor(activeList.filter((f) => f.rawCategory === "sast")));
  const secrets = clampScore(100 - penaltyFor(activeList.filter((f) => f.rawCategory === "secrets")));
  const arch = clampScore(100 - penaltyFor(activeList.filter((f) => f.rawCategory === "architecture" || f.rawCategory === "duplication")));
  const deps = clampScore(100 - penaltyFor(activeList.filter((f) => f.rawCategory === "dependencies")));
  const overall = activeList.length === 0 ? 100 : clampScore(sec * 0.38 + secrets * 0.3 + arch * 0.18 + deps * 0.14);
  return { overall, security: sec, secrets, architecture: arch, dependencies: deps };
}

export function parseDiffLines(diffText, fallbackLine) {
  const lines = String(diffText || "").split(/\r?\n/);
  const fixBefore = lines.filter((l) => l.startsWith("-") && !l.startsWith("---")).map((l) => l.slice(1));
  const fixAfter = lines.filter((l) => l.startsWith("+") && !l.startsWith("+++")).map((l) => l.slice(1));
  return {
    fixBefore: fixBefore.length ? fixBefore : [fallbackLine || "// trecho original"],
    fixAfter: fixAfter.length ? fixAfter : [fallbackLine || "// trecho corrigido"],
  };
}

function basenameOf(relPath) {
  const parts = String(relPath || "").split(/[\\/]/);
  return parts[parts.length - 1] || relPath;
}

function formatDuration(ms) {
  if (!ms || ms < 1000) return `${ms || 1} ms`;
  return `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}

function normalizeSeverity(rawSev) {
  if (rawSev === "info") return "low";
  return SEV[rawSev] ? rawSev : "low";
}

function extractEvidenceBlock(raw) {
  const snippet = Array.isArray(raw.snippet) ? raw.snippet : [];
  if (!snippet.length) {
    return { evidence: [`// ${raw.file}:${raw.line}`], startLine: raw.line, highlight: 0 };
  }
  const hlIndex = Math.max(0, snippet.findIndex((s) => s.highlight));
  return {
    evidence: snippet.map((s) => s.content),
    startLine: snippet[0].lineNumber,
    highlight: hlIndex,
  };
}

function resolveFindingCopy(raw, cachedAi) {
  const aiNote = cachedAi ? cachedAi.explanation : "";
  const aiSimple = cachedAi ? cachedAi.simpleExplanation || aiNote : "";
  return {
    rawFixNote: aiNote || raw.recommendation,
    simpleFixNote: aiSimple || raw.simpleRecommendation || raw.recommendation,
    aiSource: cachedAi ? cachedAi.source || "rule" : "rule",
    aiModel: cachedAi ? cachedAi.model || "" : "",
    aiFallbackReason: cachedAi ? cachedAi.aiFallbackReason || "" : "",
    activeDiff: (cachedAi && cachedAi.diff) || raw.suggestedPatch || "",
  };
}

function adaptFinding(raw, ignoredSet) {
  const sev = normalizeSeverity(raw.severity);
  const ev = extractEvidenceBlock(raw);
  const copy = resolveFindingCopy(raw, state.aiCache.get(raw.id));
  const diff = parseDiffLines(copy.activeDiff, ev.evidence[ev.highlight]);

  return {
    id: raw.id,
    ruleId: raw.ruleId || "HW-RULE",
    severity: sev,
    rawCategory: raw.category,
    category: CATEGORY_MAP[raw.category] || "Código & IA",
    rawTitle: raw.title,
    simpleTitle: raw.simpleTitle || raw.title,
    rawSummary: raw.description,
    simpleSummary: raw.simpleDescription || raw.description,
    rawFixNote: copy.rawFixNote,
    simpleFixNote: copy.simpleFixNote,
    aiSource: copy.aiSource,
    aiModel: copy.aiModel,
    aiFallbackReason: copy.aiFallbackReason,
    suggestedPatch: copy.activeDiff,
    file: basenameOf(raw.file),
    path: raw.file,
    line: raw.line,
    startLine: ev.startLine,
    highlight: ev.highlight,
    evidence: ev.evidence,
    fixBefore: diff.fixBefore,
    fixAfter: diff.fixAfter,
    cwe: raw.cwe || raw.ruleId || "CWE",
    owasp: raw.owasp || "OWASP Top 10",
    reach: raw.blastRadius?.affectedRoutes || 0,
    taintFlow: Array.isArray(raw.taintFlow) ? raw.taintFlow : [],
    impact: BASE_IMPACT[sev],
    status: ignoredSet.has(raw.id) ? "ignored" : "open",
  };
}

export function findingTitle(f) {
  return state.engineer ? f.rawTitle : f.simpleTitle;
}

export function findingSummary(f) {
  return state.engineer ? f.rawSummary : f.simpleSummary;
}

export function findingFixNote(f) {
  return state.engineer ? f.rawFixNote : f.simpleFixNote;
}

export function recomputeImpacts() {
  const active = openFindings();
  const base = computeBreakdown(active).overall;
  for (const f of state.findings) {
    if (f.status !== "open") continue;
    const without = computeBreakdown(active.filter((x) => x.id !== f.id)).overall;
    const marginal = Math.max(0, without - base);
    f.impact = Math.max(marginal, BASE_IMPACT[f.severity] || 1);
  }
}

export function ingestScanReport(report, isSameTarget = false) {
  const prevTarget = state.report?.targetPath;
  const sameTarget = isSameTarget || (prevTarget && prevTarget === report.targetPath);
  if (!sameTarget) {
    state.fixedArchive.clear();
    state.initialSessionScore = report.score.overall;
  }

  state.report = report;
  state.rollbackCount = Number(report.rollbackCount || 0);
  state.scanAt = new Date(report.scannedAt || Date.now()).getTime();
  const isRemote = /^https?:\/\//i.test(report.targetPath || "");
  state.project = {
    name: report.targetName || basenameOf(report.targetPath),
    branch: report.gitBranch || (isRemote ? "github" : "local"),
    files: report.summary?.totalFiles || 0,
    lines: report.summary?.totalLines || 0,
    routes: report.surface?.endpoints?.length || 0,
    duration: formatDuration(report.summary?.durationMs),
  };

  const ignoredSet = loadIgnoredSet(report.targetPath);
  const liveIds = new Set(report.findings.map((f) => f.id));
  for (const archivedId of state.fixedArchive.keys()) {
    if (liveIds.has(archivedId)) state.fixedArchive.delete(archivedId);
  }

  const adapted = report.findings.map((f) => adaptFinding(f, ignoredSet));
  const archived = [...state.fixedArchive.values()].map((f) => ({ ...f, status: "fixed" }));
  state.findings = [...adapted, ...archived];
  state.selected.clear();
  recomputeImpacts();
}

export function persistIgnoredForCurrentTarget() {
  if (!state.report?.targetPath) return;
  const ids = new Set(state.findings.filter((f) => f.status === "ignored").map((f) => f.id));
  saveIgnoredSet(state.report.targetPath, ids);
}

export const openFindings = () => state.findings.filter((f) => f.status === "open");
export const liveAreas = () => {
  const b = computeBreakdown(openFindings());
  return [
    { label: "Código", value: b.security },
    { label: "Senhas", value: b.secrets },
    { label: "Estrutura", value: b.architecture },
    { label: "Pacotes", value: b.dependencies },
  ];
};
export const score = () => computeBreakdown(openFindings()).overall;
export const sessionDelta = () => (typeof state.initialSessionScore === "number" ? score() - state.initialSessionScore : 0);
export const grade = (n) => (n >= 90 ? "A" : n >= 80 ? "B" : n >= 65 ? "C" : n >= 50 ? "D" : "E");
export const ringClass = (n) => (n >= 80 ? "is-ok" : n >= 65 ? "is-warn" : n >= 50 ? "is-high" : "is-critical");
export const gradeClass = (g) => `grade-${g.toLowerCase()}`;
export const fmtReach = (n) => (n ? `${n} ${n === 1 ? "rota" : "rotas"}` : "—");

export function counts() {
  const c = { critical: 0, high: 0, medium: 0, low: 0 };
  for (const f of openFindings()) c[f.severity]++;
  return c;
}

export function ago(ts) {
  const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (s < 45) return "agora";
  const m = Math.floor(s / 60);
  return m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h`;
}

export function sortFindings(list) {
  const arr = [...list];
  if (state.sort === "impact") return arr.sort((a, b) => b.impact - a.impact);
  if (state.sort === "file") return arr.sort((a, b) => a.path.localeCompare(b.path) || a.line - b.line);
  return arr.sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity] || b.impact - a.impact);
}

export function filteredFindings() {
  let list = state.findings;
  if (state.statusFilter === "open") list = list.filter((f) => f.status === "open");
  if (state.severityFilter.size) list = list.filter((f) => state.severityFilter.has(f.severity));
  if (state.category !== "all") list = list.filter((f) => f.category === state.category);
  const q = state.search.trim().toLowerCase();
  if (q) {
    list = list.filter((f) =>
      [findingTitle(f), f.rawTitle, f.file, f.path, f.cwe, f.ruleId, f.category].join(" ").toLowerCase().includes(q)
    );
  }
  return sortFindings(list);
}

export function applyPrefsToDom() {
  document.documentElement.dataset.theme = state.theme;
  document.body.classList.toggle("engineer", state.engineer);
  document.body.classList.toggle("reduce-motion", state.reduceMotion);
  writeStoredPrefs({
    theme: state.theme,
    lang: state.engineer ? "eng" : "simple",
    motion: state.reduceMotion ? "reduced" : "full",
  });
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", state.theme === "light" ? "#f4f6fb" : "#0b0d12");
}
