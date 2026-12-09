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
      el("strong", {}, isSimple ? `${cur.simpleLabel} (linha ${cur.line})` : `${cur.label} · linha ${cur.line}`)
    );
    lensBox.appendChild(el("span", { className: "text-muted" }, isSimple ? cur.simpleDetail : cur.detail));
  }

  paintWiz();
  return el("div", { className: "wiz-flow-grid" }, cardsBox, lensBox);
}

function formatBlastLabel(blast, isSimple) {
  if (!blast || (blast.affectedRoutes <= 0 && blast.dependentFiles <= 0)) return null;
  if (isSimple) {
    return `Protege ${blast.affectedRoutes || 1} página(s) e ${blast.dependentFiles + 1} arquivo(s)`;
  }
  return `Blast Radius: ${blast.affectedRoutes} rota(s) · ${blast.dependentFiles} dep(s)`;
}

function buildCurtainCompareBox(finding, isSimple, isSimulated, beforeText, afterText) {
  const initialStep = isSimulated ? 95 : 55;
  const afterTag = isSimple ? "DEPOIS · Código Corrigido e Protegido" : "DEPOIS · Patch Seguro (Validação Sintática TS)";
  const beforeTag = isSimple ? "ANTES · Trecho com Problema" : `ANTES · ${finding.ruleId} (${finding.file}:${finding.line})`;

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
      el("span", { className: "text-critical" }, isSimple ? "Antes (Problema)" : "Código Vulnerável"),
      slider,
      el("span", { className: "text-ok" }, isSimple ? "Depois (Arraste a Cortina)" : "Curado + TS Validado")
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
            ev.currentTarget.textContent = isSimple ? "Validando e salvando..." : "Validando AST TS...";
            await callbacks.onApplyDiskPatch(finding.id, diffText);
          },
        },
        icon("shield", 13),
        isSimple ? "Aplicar Correção no Arquivo (Com Desfazer)" : "Aplicar no Disco & Revalidar AST"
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
        isSimulated ? "Remover da Simulação" : "Simular Correção na Nota"
      );

  const aiLabel = cachedRem?.source === "ai"
    ? `Regerar (${cachedRem.model})`
    : (isSimple ? "Pedir Explicação & Patch à IA" : "Gerar Patch via LLM");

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
            className: "chip-btn",
            onClick: (ev) => {
              ev.stopPropagation();
              callbacks.onToggleSimulate(finding.id);
            },
          },
          isSimulated ? "Simulado ✓" : "Só Simular na Nota"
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
      isSimple ? "Ver Arquivo Inteiro" : `Abrir ${finding.file}:${finding.line}`
    )
  );
}

function resolveFindingExplanation(finding, cachedRem, isSimple) {
  if (cachedRem) {
    return isSimple ? cachedRem.simpleExplanation || cachedRem.explanation : cachedRem.explanation;
  }
  return isSimple ? finding.simpleDescription || finding.description : finding.description;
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
          className: "btn btn-ghost btn-sm",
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
    buildWizFlowSection(finding, isSimple),
    buildCurtainCompareBox(finding, isSimple, isSimulated, beforeText, afterText),
    buildPeekActionsBar(finding, { isSimple, isLocalTarget, isSimulated, cachedRem, diffText, afterText }, callbacks)
  );
}
