import {
  applyVerifiedPatchApi,
  fetchFileSource,
  loadAiConfig,
  pingAiProviderApi,
  rollbackPatchApi,
  saveAiConfig,
} from "./api.js";
import { $, $$, clearNode, el, toast, updateScrollLock } from "./dom.js";
import { buildCodeBlock, buildDiffBlock, closeDrawer, refreshOpenDrawer } from "./drawer.js";
import { icon } from "./icons.js";
import {
  applyPrefsToDom,
  computeBreakdown,
  findingTitle,
  ingestScanReport,
  openFindings,
  persistIgnoredForCurrentTarget,
  recomputeImpacts,
  score,
  state,
} from "./state.js";
import { renderAll } from "./views-secondary.js";
import { syncHomeControls } from "./view-home.js";

let modalContext = null;

export function openModal(dialogNode) {
  const root = $("#modal-root");
  if (!root) return;
  clearNode(root);
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-labelledby", "modal-title");
  root.appendChild(el("div", { className: "modal-backdrop", "data-action": "close-modal" }));
  root.appendChild(dialogNode);
  root.hidden = false;
  updateScrollLock();
  root.querySelector(".modal-close")?.focus();
}

export function closeModal() {
  const root = $("#modal-root");
  if (!root) return;
  root.hidden = true;
  clearNode(root);
  modalContext = null;
  updateScrollLock();
}

export function confirmFix(ids) {
  const list = state.findings.filter((f) => ids.includes(f.id) && f.status === "open");
  if (!list.length) return;
  const targetIds = new Set(list.map((f) => f.id));
  const projected = computeBreakdown(openFindings().filter((f) => !targetIds.has(f.id))).overall;
  const gain = Math.max(0, projected - score());
  modalContext = { kind: "fix", ids: list.map((f) => f.id) };

  const isLocal = Boolean(state.report && !/^https?:\/\//i.test(state.report.targetPath));
  const descNode =
    list.length === 1
      ? el(
          "p",
          {},
          isLocal ? "O HexWard vai atualizar " : "Repositório remoto somente leitura: simular correção de ",
          el("code", {}, `${list[0].path}:${list[0].line}`),
          isLocal ? ", validar a sintaxe no compilador TS e manter snapshot para rollback." : " no score desta sessão."
        )
      : el("p", {}, "O HexWard aplica cada correção em sequência, valida a sintaxe e mantém o histórico para rollback.");

  const listPreview =
    list.length > 1
      ? el(
          "ul",
          { className: "modal-list" },
          ...list.slice(0, 4).map((f) => el("li", {}, findingTitle(f), " ", el("span", { className: "mono muted" }, `${f.file}:${f.line}`))),
          list.length > 4 ? el("li", {}, `e mais ${list.length - 4}…`) : null
        )
      : null;

  openModal(
    el(
      "div",
      { className: "modal" },
      el(
        "div",
        { className: "modal-head" },
        el("h3", { id: "modal-title" }, list.length === 1 ? "Aplicar correção verificada?" : `Corrigir ${list.length} apontamentos?`),
        el("button", { type: "button", className: "modal-close", "data-action": "close-modal", "aria-label": "Fechar" }, icon("x"))
      ),
      el(
        "div",
        { className: "modal-body" },
        descNode,
        buildDiffBlock(list[0]),
        listPreview,
        el("div", { className: "modal-note" }, icon("shield"), "Score estimado após aplicar: ", el("strong", { className: "text-ok" }, projected), ` · ganho de +${gain} pts`),
        el(
          "div",
          { className: "modal-actions" },
          el("button", { type: "button", className: "btn ghost", "data-action": "close-modal" }, "Cancelar"),
          el("button", { type: "button", className: "btn primary", id: "confirm-fix-btn", "data-action": "confirm-fix" }, icon("check"), "Confirmar e aplicar")
        )
      )
    )
  );
}

export async function applyConfirmedFix() {
  if (!modalContext || modalContext.kind !== "fix") return;
  const ids = [...modalContext.ids];
  const btn = $("#confirm-fix-btn");
  if (btn) btn.disabled = true;

  const before = score();
  const isLocal = Boolean(state.report && !/^https?:\/\//i.test(state.report.targetPath));
  let diskCount = 0;
  const sessionPatchedIds = [];

  for (const id of ids) {
    const f = state.findings.find((x) => x.id === id && x.status === "open");
    if (!f) continue;

    if (isLocal && state.report) {
      try {
        const res = await applyVerifiedPatchApi(state.report.scanId, f.id, f.suggestedPatch, state.offline);
        state.fixedArchive.set(f.id, { ...f, status: "fixed" });
        ingestScanReport({ ...res.report, rollbackCount: res.rollbackCount }, true);
        diskCount++;
        continue;
      } catch {
        /* fallback para resolução em sessão quando não há substituição de linha única */
      }
    }
    f.status = "fixed";
    sessionPatchedIds.push(f.id);
  }

  recomputeImpacts();
  state.selected.clear();
  closeModal();
  closeDrawer();
  renderAll();

  const gained = Math.max(0, score() - before);
  const title = ids.length === 1 ? "Correção aplicada" : `${ids.length} correções aplicadas`;
  const detail = diskCount > 0 ? `+${gained} pts · gravado no disco (score ${score()})` : `+${gained} pts · simulado na sessão (score ${score()})`;

  toast(title, detail, "ok", {
    label: "Desfazer",
    run: () => void performRollback(diskCount, sessionPatchedIds),
  });
}

export async function performRollback(steps = 1, sessionIds = []) {
  for (const sid of sessionIds) {
    const f = state.findings.find((x) => x.id === sid);
    if (f) f.status = "open";
  }

  let restoredFiles = 0;
  const count = Math.max(steps, sessionIds.length ? 0 : 1);
  for (let i = 0; i < count; i++) {
    if (!state.report || state.rollbackCount <= 0) break;
    try {
      const res = await rollbackPatchApi(state.report.scanId, state.offline);
      state.fixedArchive.clear();
      ingestScanReport({ ...res.report, rollbackCount: res.rollbackCount }, true);
      restoredFiles++;
    } catch (err) {
      toast("Não foi possível desfazer", err instanceof Error ? err.message : "Erro no rollback.", "warn");
      break;
    }
  }

  recomputeImpacts();
  renderAll();
  if (restoredFiles > 0 || sessionIds.length > 0) {
    toast("Correção desfeita", `O arquivo e o score voltaram ao estado anterior (${score()}/100).`, "info");
  }
}

export function confirmIgnore(ids) {
  const list = state.findings.filter((f) => ids.includes(f.id) && f.status === "open");
  if (!list.length) return;
  modalContext = { kind: "ignore", ids: list.map((f) => f.id) };

  openModal(
    el(
      "div",
      { className: "modal" },
      el(
        "div",
        { className: "modal-head" },
        el("h3", { id: "modal-title" }, `Ignorar ${list.length === 1 ? "este apontamento" : `${list.length} apontamentos`}?`),
        el("button", { type: "button", className: "modal-close", "data-action": "close-modal", "aria-label": "Fechar" }, icon("x"))
      ),
      el(
        "div",
        { className: "modal-body" },
        el("p", {}, "Ignorados saem da lista e do score, mas continuam registrados. Use quando o risco for aceito conscientemente."),
        el("div", { className: "modal-note" }, icon("alert"), "Você pode reabrir depois em “Mostrar corrigidos e ignorados”."),
        el(
          "div",
          { className: "modal-actions" },
          el("button", { type: "button", className: "btn ghost", "data-action": "close-modal" }, "Cancelar"),
          el("button", { type: "button", className: "btn primary", "data-action": "confirm-ignore" }, "Ignorar")
        )
      )
    )
  );
}

export function applyConfirmedIgnore() {
  if (!modalContext || modalContext.kind !== "ignore") return;
  const ids = modalContext.ids;
  for (const f of state.findings) {
    if (ids.includes(f.id) && f.status === "open") f.status = "ignored";
  }
  persistIgnoredForCurrentTarget();
  recomputeImpacts();
  state.selected.clear();
  closeModal();
  closeDrawer();
  renderAll();
  toast(`${ids.length} apontamento${ids.length === 1 ? "" : "s"} ignorado${ids.length === 1 ? "" : "s"}`, "Eles podem ser reabertos a qualquer momento.", "info");
}

export function reopenFinding(id) {
  const f = state.findings.find((x) => x.id === id);
  if (!f) return;
  f.status = "open";
  state.fixedArchive.delete(id);
  persistIgnoredForCurrentTarget();
  recomputeImpacts();
  closeDrawer();
  renderAll();
  toast("Apontamento reaberto", "Ele voltou para a lista de abertos.", "info");
}

export async function openFileViewerModal(relPath, targetLine) {
  if (!state.report) return;
  try {
    const data = await fetchFileSource(state.report.scanId, relPath);
    const hlIdx = Math.max(0, Number(targetLine || 1) - 1);
    const codeEl = buildCodeBlock(data.lines || [], 1, hlIdx, "tall");
    openModal(
      el(
        "div",
        { className: "modal wide" },
        el(
          "div",
          { className: "modal-head" },
          el("h3", { id: "modal-title" }, `${data.file} (${data.language})`),
          el("button", { type: "button", className: "modal-close", "data-action": "close-modal", "aria-label": "Fechar" }, icon("x"))
        ),
        el(
          "div",
          { className: "modal-body" },
          codeEl,
          el("div", { className: "modal-actions" }, el("button", { type: "button", className: "btn primary", "data-action": "close-modal" }, "Fechar"))
        )
      )
    );
    requestAnimationFrame(() => {
      codeEl.querySelector(".code-line.is-hl")?.scrollIntoView({ block: "center" });
    });
  } catch (err) {
    toast("Não foi possível abrir o arquivo", err instanceof Error ? err.message : "Erro ao ler código.", "warn");
  }
}

const AI_PRESETS = {
  openai: { url: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  groq: { url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  openrouter: { url: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
  lmstudio: { url: "http://127.0.0.1:1234/v1", model: "local-model" },
};

function buildAiSection() {
  const saved = loadAiConfig();
  let provider = saved?.provider || "none";
  const modelIn = el("input", { className: "text-input", type: "text", placeholder: "Modelo (ex.: qwen2.5-coder:7b, gpt-4o-mini, gemini-2.5-flash)", value: saved?.model || "" });
  const urlIn = el("input", { className: "text-input", type: "text", placeholder: "Endpoint opcional (ex.: https://api.groq.com/openai/v1)", value: saved?.baseUrl || "" });
  const credIn = el("input", { className: "text-input", type: "password", placeholder: "Chave de API (mantida apenas na memória desta aba)", value: saved?.apiKey || "" });
  const statusBox = el("div", { className: "ai-alert warn" });
  const fieldsWrap = el("div", { className: "field-stack" });
  const presetsWrap = el(
    "div",
    { className: "preset-row" },
    ...Object.entries(AI_PRESETS).map(([k, p]) =>
      el("button", { type: "button", className: "chip", onClick: () => { urlIn.value = p.url; modelIn.value = p.model; } }, k)
    )
  );

  const readDraft = () => (provider === "none" ? null : {
    provider,
    model: modelIn.value.trim(),
    baseUrl: urlIn.value.trim() || undefined,
    apiKey: credIn.value.trim() || undefined,
  });

  const syncFields = () => {
    for (const b of $$("#ai-prov-seg button")) b.classList.toggle("active", b.dataset.prov === provider);
    fieldsWrap.hidden = provider === "none";
    presetsWrap.hidden = provider !== "openai";
    urlIn.hidden = provider === "gemini";
    credIn.hidden = provider === "ollama";
    if (provider === "none") {
      statusBox.className = "ai-alert warn";
      statusBox.textContent = "Sem IA ativa: o HexWard usa patches estáticos offline e avisa quando você clicar em Gerar com IA.";
    } else {
      statusBox.className = "ai-alert";
      statusBox.textContent = "Preencha os campos e clique em Testar e salvar IA.";
    }
  };

  const testAndSave = async () => {
    const draft = readDraft();
    if (!draft) {
      saveAiConfig(null);
      syncHomeControls();
      statusBox.className = "ai-alert warn";
      statusBox.textContent = "IA desativada. Apenas o motor determinístico offline está ativo.";
      toast("Motor offline ativo", "Nenhuma chave de IA armazenada.", "info");
      return;
    }
    statusBox.className = "ai-alert";
    statusBox.textContent = "Testando comunicação com o provedor…";
    const ping = await pingAiProviderApi(draft);
    saveAiConfig(draft);
    syncHomeControls();
    statusBox.className = `ai-alert ${ping.ok ? "ok" : "err"}`;
    statusBox.textContent = ping.ok ? `${ping.message} (${ping.latencyMs} ms)` : `Salvo, mas o provedor falhou: ${ping.message}`;
    toast(ping.ok ? "IA conectada" : "Falha na conexão da IA", ping.message, ping.ok ? "ok" : "warn");
  };

  const provSeg = el(
    "div",
    { className: "segmented", id: "ai-prov-seg" },
    ...[
      ["none", "Offline"],
      ["ollama", "Ollama"],
      ["openai", "OpenAI / Groq"],
      ["gemini", "Gemini"],
    ].map(([id, label]) =>
      el("button", { type: "button", "data-prov": id, className: provider === id ? "active" : "", onClick: () => { provider = id; syncFields(); } }, label)
    )
  );

  fieldsWrap.append(presetsWrap, modelIn, urlIn, credIn);
  const box = el(
    "div",
    { className: "ai-box" },
    el("div", { className: "ai-box-head" }, el("strong", {}, "Motor de IA (opcional)"), provSeg),
    fieldsWrap,
    statusBox,
    el("div", { className: "modal-actions" }, el("button", { type: "button", className: "btn sm primary", onClick: () => void testAndSave() }, icon("sparkle"), "Testar e salvar IA"))
  );
  queueMicrotask(syncFields);
  return box;
}

export function syncSettingsControls() {
  for (const b of $$("#theme-seg button")) b.classList.toggle("active", b.dataset.themeSet === state.theme);
  for (const b of $$("#lang-seg button")) b.classList.toggle("active", (b.dataset.langSet === "eng") === state.engineer);
  const sw = $('[data-action="toggle-motion"]');
  if (sw) {
    sw.classList.toggle("on", state.reduceMotion);
    sw.setAttribute("aria-checked", String(state.reduceMotion));
  }
}

export function setTheme(theme) {
  state.theme = theme === "light" ? "light" : "dark";
  applyPrefsToDom();
  syncSettingsControls();
  syncHomeControls();
  toast(state.theme === "dark" ? "Tema escuro ativado" : "Tema claro ativado", "", "info");
}

export function setLanguageMode(isEngineer) {
  state.engineer = Boolean(isEngineer);
  applyPrefsToDom();
  syncSettingsControls();
  syncHomeControls();
  if (state.report) renderAll();
  refreshOpenDrawer();
  toast(state.engineer ? "Modo técnico ativado" : "Modo simples ativado", state.engineer ? "CWE, OWASP e trilha AST visíveis." : "Títulos traduzidos sem siglas.", "info");
}

export function openSettings() {
  openModal(
    el(
      "div",
      { className: "modal" },
      el("div", { className: "modal-head" }, el("h3", { id: "modal-title" }, "Preferências"), el("button", { type: "button", className: "modal-close", "data-action": "close-modal", "aria-label": "Fechar" }, icon("x"))),
      el(
        "div",
        { className: "modal-body" },
        el(
          "div",
          { className: "setting-row" },
          el("div", {}, el("strong", {}, "Tema"), el("small", {}, "O workbench foi desenhado primeiro para o escuro.")),
          el("div", { className: "segmented", id: "theme-seg" }, el("button", { type: "button", "data-theme-set": "dark", className: state.theme === "dark" ? "active" : "" }, "Escuro"), el("button", { type: "button", "data-theme-set": "light", className: state.theme === "light" ? "active" : "" }, "Claro"))
        ),
        el(
          "div",
          { className: "setting-row" },
          el("div", {}, el("strong", {}, "Linguagem dos achados"), el("small", {}, "Simples esconde siglas. Técnico mostra CWE, OWASP e regra.")),
          el("div", { className: "segmented", id: "lang-seg" }, el("button", { type: "button", "data-lang-set": "simple", className: !state.engineer ? "active" : "" }, "Simples"), el("button", { type: "button", "data-lang-set": "eng", className: state.engineer ? "active" : "" }, "Técnico"))
        ),
        el(
          "div",
          { className: "setting-row" },
          el("div", {}, el("strong", {}, "Reduzir animações"), el("small", {}, "Desliga transições e movimentos de entrada.")),
          el("button", { type: "button", className: `switch${state.reduceMotion ? " on" : ""}`, "data-action": "toggle-motion", role: "switch", "aria-checked": String(state.reduceMotion), "aria-label": "Reduzir animações" })
        ),
        buildAiSection(),
        el("div", { className: "settings-foot" }, el("span", {}, "HexWard 2.0.0 · MIT"), el("span", {}, "100% local · MCP pronto (npx hexward mcp)"))
      )
    )
  );
}
