import { loadAiConfig, requestRemediationApi } from "./api.js";
import { $, clearNode, el, toast, updateScrollLock } from "./dom.js";
import { icon } from "./icons.js";
import { findingFixNote, findingSummary, findingTitle, fmtReach, parseDiffLines, SEV, state } from "./state.js";

let currentDrawerId = null;

export function buildCodeBlock(lines, startLine, highlightIdx, extraClass = "") {
  return el(
    "div",
    { className: `code-block${extraClass ? ` ${extraClass}` : ""}` },
    ...lines.map((line, i) =>
      el(
        "div",
        { className: `code-line${i === highlightIdx ? " is-hl" : ""}` },
        el("span", { className: "ln" }, startLine + i),
        el("span", { className: "lc" }, line || " ")
      )
    )
  );
}

export function buildDiffBlock(f) {
  return el(
    "div",
    { className: "diff" },
    el(
      "div",
      { className: "diff-col" },
      el("div", { className: "diff-label" }, "Antes"),
      ...f.fixBefore.map((l) => el("div", { className: "diff-line del" }, el("span", {}, "-"), l))
    ),
    el(
      "div",
      { className: "diff-col" },
      el("div", { className: "diff-label" }, "Depois"),
      ...f.fixAfter.map((l) => el("div", { className: "diff-line add" }, el("span", {}, "+"), l))
    )
  );
}

function buildStatusBanner(f) {
  if (f.status === "fixed") {
    return el("div", { className: "status-banner fixed" }, icon("check"), "Corrigido nesta sessão. O score já inclui este ganho.");
  }
  if (f.status === "ignored") {
    return el("div", { className: "status-banner ignored" }, icon("x"), "Ignorado por decisão sua. Ele não conta mais no score.");
  }
  return null;
}

function buildTaintTrace(f) {
  if (!f.taintFlow || f.taintFlow.length === 0) return null;
  return el(
    "div",
    { className: "taint-steps" },
    ...f.taintFlow.map((step) =>
      el(
        "div",
        { className: "taint-step" },
        el("strong", {}, state.engineer ? step.label : step.simpleLabel),
        el("span", {}, state.engineer ? step.detail : step.simpleDetail),
        step.code ? el("code", {}, step.code) : null
      )
    )
  );
}

function paintDrawerContent(f, aiLoading = false) {
  const drawer = $("#drawer");
  if (!drawer) return;
  clearNode(drawer);

  const isAi = f.aiSource === "ai";
  const aiBtnLabel = aiLoading ? "Consultando IA…" : isAi ? `Regerar IA (${f.aiModel || "ativa"})` : "Gerar com IA";

  drawer.appendChild(
    el(
      "div",
      { className: "drawer-head" },
      el(
        "div",
        { className: "drawer-top" },
        el("span", { className: `badge sev-${f.severity}` }, SEV[f.severity]),
        el("button", { type: "button", className: "drawer-close", "data-action": "close-drawer", "aria-label": "Fechar detalhes" }, icon("x"))
      ),
      el("h2", { id: "drawer-title" }, findingTitle(f)),
      el(
        "div",
        { className: "drawer-meta" },
        el("span", { className: "mono" }, `${f.path}:${f.line}`),
        el("span", {}, f.category),
        el("span", { className: "eng-only" }, `${f.cwe} · ${f.owasp}`)
      )
    )
  );

  drawer.appendChild(
    el(
      "div",
      { className: "drawer-body" },
      buildStatusBanner(f),
      el("section", {}, el("h3", {}, "O que acontece"), el("p", {}, findingSummary(f))),
      el(
        "section",
        {},
        el(
          "div",
          { className: "sec-head" },
          el("h3", {}, "Evidência"),
          el("button", { type: "button", className: "link-btn", "data-action": "view-file", "data-path": f.path, "data-line": f.line }, icon("external"), "Ver arquivo inteiro")
        ),
        buildCodeBlock(f.evidence, f.startLine, f.highlight)
      ),
      el(
        "section",
        {},
        el(
          "div",
          { className: "sec-head" },
          el("h3", {}, "Correção proposta"),
          el(
            "button",
            { type: "button", className: "link-btn", "data-action": "ai-remediate", "data-id": f.id, disabled: aiLoading },
            aiLoading ? el("span", { className: "spin" }, icon("loader")) : icon("sparkle"),
            aiBtnLabel
          )
        ),
        buildDiffBlock(f),
        f.aiFallbackReason
          ? el("div", { className: "fix-note is-warn" }, icon("alert"), el("span", {}, `A IA configurada não respondeu (${f.aiFallbackReason}). Exibindo sugestão determinística offline.`))
          : null,
        el("div", { className: `fix-note${isAi ? " is-ai" : ""}` }, icon(isAi ? "sparkle" : "shield"), el("span", {}, findingFixNote(f)))
      ),
      el(
        "section",
        { className: "eng-only" },
        el("h3", {}, "Detalhes técnicos"),
        el(
          "dl",
          { className: "tech-list" },
          el("div", {}, el("dt", {}, "CWE"), el("dd", {}, f.cwe)),
          el("div", {}, el("dt", {}, "OWASP"), el("dd", {}, f.owasp)),
          el("div", {}, el("dt", {}, "Alcance"), el("dd", {}, fmtReach(f.reach))),
          el("div", {}, el("dt", {}, "Regra"), el("dd", {}, String(f.ruleId).toLowerCase()))
        ),
        buildTaintTrace(f)
      )
    )
  );

  drawer.appendChild(
    el(
      "div",
      { className: "drawer-foot" },
      f.status === "open"
        ? [
            el("button", { type: "button", className: "btn ghost", "data-action": "ignore-one", "data-id": f.id }, "Ignorar"),
            el("button", { type: "button", className: "btn primary", "data-action": "fix-one", "data-id": f.id }, icon("check"), "Aplicar correção"),
          ]
        : [
            el("button", { type: "button", className: "btn ghost", "data-action": "reopen-one", "data-id": f.id }, "Reabrir apontamento"),
            el("button", { type: "button", className: "btn primary", "data-action": "close-drawer" }, "Concluir"),
          ]
    )
  );
}

export function openDrawer(id) {
  const f = state.findings.find((x) => x.id === id);
  if (!f) return;
  currentDrawerId = id;
  paintDrawerContent(f, false);
  const drawer = $("#drawer");
  const scrim = $("#drawer-scrim");
  drawer.hidden = false;
  scrim.hidden = false;
  requestAnimationFrame(() => {
    drawer.classList.add("open");
    scrim.classList.add("open");
  });
  updateScrollLock();
  drawer.querySelector(".drawer-close")?.focus();
}

export function refreshOpenDrawer() {
  if (!currentDrawerId || $("#drawer").hidden) return;
  const f = state.findings.find((x) => x.id === currentDrawerId);
  if (f) paintDrawerContent(f, false);
}

export function closeDrawer() {
  const drawer = $("#drawer");
  const scrim = $("#drawer-scrim");
  if (!drawer || drawer.hidden) return;
  currentDrawerId = null;
  drawer.classList.remove("open");
  scrim.classList.remove("open");
  setTimeout(() => {
    if (!drawer.classList.contains("open")) {
      drawer.hidden = true;
      scrim.hidden = true;
      updateScrollLock();
    }
  }, 240);
}

export async function runDrawerAiRemediation(findingId, onOpenSettings) {
  const f = state.findings.find((x) => x.id === findingId);
  if (!f || !state.report) return;

  const aiCfg = loadAiConfig();
  if (!aiCfg) {
    toast("Nenhuma IA configurada", "Conecte Ollama, OpenAI, Groq ou Gemini em Ajustes.", "warn", {
      label: "Configurar IA",
      run: () => {
        closeDrawer();
        onOpenSettings();
      },
    });
    return;
  }

  paintDrawerContent(f, true);
  try {
    const res = await requestRemediationApi(state.report.scanId, f.id, aiCfg);
    state.aiCache.set(f.id, res);
    f.suggestedPatch = res.diff || f.suggestedPatch;
    const parsed = parseDiffLines(f.suggestedPatch, f.evidence[f.highlight]);
    f.fixBefore = parsed.fixBefore;
    f.fixAfter = parsed.fixAfter;
    f.rawFixNote = res.explanation || f.rawFixNote;
    f.simpleFixNote = res.simpleExplanation || res.explanation || f.simpleFixNote;
    f.aiSource = res.source || "rule";
    f.aiModel = res.model || aiCfg.model || aiCfg.provider;
    f.aiFallbackReason = res.aiFallbackReason || "";
    paintDrawerContent(f, false);

    if (res.aiFallbackReason) {
      toast("IA indisponível", res.aiFallbackReason, "warn");
    } else {
      toast("Patch gerado pela IA", `Modelo ${f.aiModel} atualizado no painel.`, "ok");
    }
  } catch (err) {
    paintDrawerContent(f, false);
    toast("Falha ao consultar IA", err instanceof Error ? err.message : "Erro na requisição.", "warn");
  }
}
