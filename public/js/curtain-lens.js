import { clearNode, copyToClipboard, el, showToast } from "./dom.js";
import { icon } from "./icons.js";

function splitBeforeAfterLines(diffText, fallbackSnippet) {
  const raw = String(diffText || "").split(/\r?\n/);
  const before = [];
  const after = [];

  for (const line of raw) {
    if (line.startsWith("---") || line.startsWith("+++")) continue;
    if (line.startsWith("-")) before.push(line.slice(1));
    else if (line.startsWith("+")) after.push(line.slice(1));
  }

  if (before.length === 0 && fallbackSnippet?.length) {
    const flagged = fallbackSnippet.filter((s) => s.highlight);
    const pick = flagged.length ? flagged : fallbackSnippet.slice(0, 2);
    for (const s of pick) before.push(s.content);
  }
  if (after.length === 0) after.push(...before);

  return { beforeText: before.join("\n"), afterText: after.join("\n") };
}

function buildWizFlowSection(finding, isSimple) {
  const steps = finding.taintFlow && finding.taintFlow.length >= 3 ? finding.taintFlow.slice(0, 3) : [];
  if (!steps.length) return null;

  let activeIdx = 0;
  const cardsBox = el("div", { className: "wiz-steps-3" });
  const lensBox = el("div", { className: "wiz-lens-box" });

  function paintWiz() {
    clearNode(cardsBox);
    clearNode(lensBox);

    steps.forEach((st, idx) => {
      const card = el(
        "div",
        {
          className: `wiz-step-card${activeIdx === idx ? " active" : ""}`,
          onClick: (ev) => {
            ev.stopPropagation();
            activeIdx = idx;
            paintWiz();
          },
        },
        el("div", { className: "wiz-step-title" }, isSimple ? st.simpleLabel : st.label),
        el("div", { className: "wiz-step-code" }, st.code || `linha ${st.line}`)
      );
      card.addEventListener("mouseenter", () => {
        if (activeIdx !== idx) {
          activeIdx = idx;
          paintWiz();
        }
      });
      cardsBox.appendChild(card);
    });

    const cur = steps[activeIdx];
    lensBox.appendChild(
      el("span", { className: "badge-sev badge-info" }, isSimple ? `${cur.simpleLabel} · L${cur.line}` : `${cur.label} · L${cur.line}`)
    );
    lensBox.appendChild(el("span", { className: "text-muted" }, isSimple ? cur.simpleDetail : cur.detail));
  }

  paintWiz();
  return el("div", { className: "wiz-flow-stack" }, cardsBox, lensBox);
}

function formatBlastLabel(blast, isSimple) {
  if (!blast || (blast.affectedRoutes <= 0 && blast.dependentFiles <= 0)) return null;
  if (isSimple) {
    return `Protege ${blast.affectedRoutes || 1} rota(s) e ${blast.dependentFiles + 1} arquivo(s)`;
  }
  return `Blast Radius: ${blast.affectedRoutes} rota(s) · ${blast.dependentFiles} dep(s)`;
}

function buildCurtainCompareBox(finding, isSimple, isSimulated, beforeText, afterText) {
  const initialStep = isSimulated ? 95 : 55;
  const afterTag = isSimple ? "Depois · Código Corrigido" : "Depois · Patch Validado (TS AST)";
  const beforeTag = isSimple ? "Antes · Trecho Atual" : `Antes · ${finding.ruleId} (${finding.file}:${finding.line})`;

  const afterLayer = el(
    "div",
    { className: "curtain-after-layer", "data-curtain": String(initialStep) },
    el("div", { className: "curtain-inner-wide" }, el("div", { className: "curtain-tag-pill" }, afterTag), el("div", {}, afterText))
  );

  const beforeLayer = el(
    "div",
    { className: "curtain-before-layer" },
    el("div", { className: "curtain-tag-pill" }, beforeTag),
    el("div", {}, beforeText)
  );

  const slider = el("input", {
    type: "range",
    className: "scrubber-range",
    min: "5",
    max: "100",
    step: "5",
    value: String(initialStep),
    "aria-label": "Arrastar cortina comparadora antes e depois",
  });
  slider.addEventListener("click", (ev) => ev.stopPropagation());
  slider.addEventListener("input", () => {
    afterLayer.setAttribute("data-curtain", slider.value);
  });

  return el(
    "div",
    {},
    el("div", { className: "curtain-stage" }, beforeLayer, afterLayer),
    el(
      "div",
      { className: "curtain-slider-row" },
      el("span", { className: "curtain-end-pill badge-critical" }, "Antes"),
      slider,
      el("span", { className: "curtain-end-pill badge-ok" }, isSimple ? "Depois (Arraste)" : "Curado (Arraste)")
    )
  );
}

function buildPeekActionsBar(finding, opts, callbacks) {
  const { isSimple, isLocalTarget, isSimulated, cachedRem, diffText, afterText } = opts;

  const primaryBtn = isLocalTarget
    ? el(
        "button",
        {
          type: "button",
          className: "btn btn-primary btn-sm",
          onClick: async (ev) => {
            ev.stopPropagation();
            ev.currentTarget.disabled = true;
            ev.currentTarget.textContent = isSimple ? "Salvando..." : "Validando AST...";
            await callbacks.onApplyDiskPatch(finding.id, diffText);
          },
        },
        icon("shield", 13),
        isSimple ? "Aplicar Correção" : "Aplicar & Validar AST"
      )
    : el(
        "button",
        {
          type: "button",
          className: "btn btn-primary btn-sm",
          onClick: (ev) => {
            ev.stopPropagation();
            callbacks.onToggleSimulate(finding.id);
          },
        },
        isSimulated ? "Remover Simulação" : "Simular na Nota"
      );

  const aiLabel = cachedRem?.source === "ai"
    ? `Regerar (${cachedRem.model})`
    : (isSimple ? "Gerar com IA" : "Patch via LLM");

  const askAiBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn-ai btn-sm",
      onClick: async (ev) => {
        ev.stopPropagation();
        ev.currentTarget.disabled = true;
        ev.currentTarget.textContent = "Consultando IA...";
        await callbacks.onRequestAi(finding.id);
      },
    },
    icon("spark", 13),
    aiLabel
  );

  return el(
    "div",
    { className: "toolbar-row" },
    primaryBtn,
    askAiBtn,
    isLocalTarget
      ? el(
          "button",
          {
            type: "button",
            className: `chip-btn${isSimulated ? " active" : ""}`,
            onClick: (ev) => {
              ev.stopPropagation();
              callbacks.onToggleSimulate(finding.id);
            },
          },
          isSimulated ? "Simulado" : "Simular Nota"
        )
      : null,
    el(
      "button",
      {
        type: "button",
        className: "chip-btn",
        onClick: async (ev) => {
          ev.stopPropagation();
          await copyToClipboard(diffText || afterText);
          showToast("Código corrigido copiado!");
        },
      },
      "Copiar Patch"
    ),
    el(
      "button",
      {
        type: "button",
        className: "chip-btn",
        onClick: (ev) => {
          ev.stopPropagation();
          callbacks.onOpenInExplorer(finding.file, finding.line);
        },
      },
      isSimple ? "Abrir Arquivo" : `${finding.file}:${finding.line}`
    )
  );
}

function resolveFindingExplanation(finding, cachedRem, isSimple) {
  if (cachedRem) {
    return isSimple ? cachedRem.simpleExplanation || cachedRem.explanation : cachedRem.explanation;
  }
  return isSimple ? finding.simpleDescription || finding.description : finding.description;
}

function buildAiStatusWarningBanner(finding, uiState, callbacks) {
  const explicitWarn = uiState.aiWarnings?.get(finding.id);
  if (!explicitWarn) return null;

  const hasCfg = Boolean(uiState.hasAiConfigured);
  return el(
    "div",
    { className: `ai-warning-banner${explicitWarn.isError ? " is-error" : ""}` },
    el("span", { className: "ai-warning-text" }, explicitWarn.message),
    el(
      "button",
      {
        type: "button",
        className: "btn btn-secondary btn-sm",
        onClick: (ev) => {
          ev.stopPropagation();
          callbacks.onOpenAiConfig();
        },
      },
      hasCfg ? "Revisar Minha IA" : "Configurar IA"
    )
  );
}

export function createExpandedPeekCard(finding, uiState, callbacks) {
  const isSimple = uiState.langMode === "simple";
  const isLocalTarget = Boolean(uiState.report && !/^https?:\/\//i.test(uiState.report.targetPath));
  const isSimulated = uiState.simulatedFixed.has(finding.id);
  const cachedRem = uiState.remediationCache.get(finding.id);
  const diffText = cachedRem ? cachedRem.diff : finding.suggestedPatch;

  const { beforeText, afterText } = splitBeforeAfterLines(diffText, finding.snippet);
  const blastLabel = formatBlastLabel(finding.blastRadius, isSimple);
  const explanationText = resolveFindingExplanation(finding, cachedRem, isSimple);
  const aiWarnBanner = buildAiStatusWarningBanner(finding, uiState, callbacks);

  return el(
    "article",
    { className: "peek-expanded-card" },
    el(
      "div",
      { className: "tag-row" },
      el(
        "div",
        { className: "tag-cluster" },
        el("span", { className: `badge-sev badge-${finding.severity}` }, finding.severity.toUpperCase()),
        !isSimple ? el("span", { className: "code-pill" }, finding.ruleId) : null,
        !isSimple && finding.cwe ? el("span", { className: "code-pill" }, finding.cwe) : null,
        el("span", { className: "mono text-muted" }, `${finding.file}:${finding.line}`),
        blastLabel ? el("span", { className: "blast-pill" }, blastLabel) : null
      ),
      el(
        "button",
        {
          type: "button",
          className: "chip-btn",
          onClick: (ev) => {
            ev.stopPropagation();
            callbacks.onCollapse();
          },
        },
        "Recolher"
      )
    ),
    el("div", { className: "inspector-title" }, isSimple ? finding.simpleTitle || finding.title : finding.title),
    el("p", { className: "text-muted" }, explanationText),
    aiWarnBanner,
    buildWizFlowSection(finding, isSimple),
    buildCurtainCompareBox(finding, isSimple, isSimulated, beforeText, afterText),
    buildPeekActionsBar(finding, { isSimple, isLocalTarget, isSimulated, cachedRem, diffText, afterText }, callbacks)
  );
}
