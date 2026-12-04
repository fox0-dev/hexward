import { clearNode, copyToClipboard, el, showToast } from "./dom.js";
import { icon } from "./icons.js";

function renderUnifiedDiff(diffText) {
  const rows = String(diffText || "")
    .split(/\r?\n/)
    .map((line) => {
      let cls = "diff-row";
      if (line.startsWith("-")) cls += " diff-del";
      else if (line.startsWith("+")) cls += " diff-add";
      return el("div", { className: cls }, line);
    });
  return el("div", { className: "code-frame" }, ...rows);
}

function renderSplitDiff(diffText) {
  const lines = String(diffText || "").split(/\r?\n/);
  const leftRows = [];
  const rightRows = [];
  let delBuf = [];
  let addBuf = [];

  const flushHunk = () => {
    const max = Math.max(delBuf.length, addBuf.length);
    for (let i = 0; i < max; i++) {
      leftRows.push(
        i < delBuf.length
          ? el("div", { className: "diff-row diff-del" }, delBuf[i])
          : el("div", { className: "diff-row" }, " ")
      );
      rightRows.push(
        i < addBuf.length
          ? el("div", { className: "diff-row diff-add" }, addBuf[i])
          : el("div", { className: "diff-row" }, " ")
      );
    }
    delBuf = [];
    addBuf = [];
  };

  for (const line of lines) {
    if (line.startsWith("-")) {
      delBuf.push(line.slice(1).trimStart());
    } else if (line.startsWith("+")) {
      addBuf.push(line.slice(1).trimStart());
    } else {
      flushHunk();
      leftRows.push(el("div", { className: "diff-row" }, line || " "));
      rightRows.push(el("div", { className: "diff-row" }, line || " "));
    }
  }
  flushHunk();

  return el(
    "div",
    { className: "diff-split-grid" },
    el("div", { className: "diff-col" }, el("div", { className: "diff-col-head" }, "Código Atual (Vulnerável)"), ...leftRows),
    el("div", { className: "diff-col" }, el("div", { className: "diff-col-head" }, "Código Proposto (Corrigido)"), ...rightRows)
  );
}

function renderCodeEvidence(snippet) {
  if (!snippet || !snippet.length) {
    return el("div", { className: "empty-placeholder" }, "Trecho de codigo indisponivel.");
  }

  const rows = snippet.map((item) =>
    el(
      "div",
      { className: `src-row${item.highlight ? " flagged" : ""}` },
      el("span", { className: "src-ln" }, String(item.lineNumber)),
      el("span", { className: "src-code" }, item.content)
    )
  );
  return el("div", { className: "code-frame" }, ...rows);
}

function buildGroupedList(findings, groupBy, selectedId, triageMap, onSelect) {
  if (!findings.length) {
    return [el("div", { className: "empty-placeholder" }, "Nenhum achado corresponde aos filtros selecionados.")];
  }

  const makeCard = (f) => {
    const tStatus = triageMap[f.id] || "open";
    return el(
      "div",
      {
        className: `finding-card${f.id === selectedId ? " selected" : ""}${tStatus === "mitigated" ? " mitigated" : ""}`,
        onClick: () => onSelect(f.id),
      },
      el(
        "div",
        { className: "tag-row" },
        el("span", { className: `badge-sev badge-${f.severity}` }, f.severity),
        el("span", { className: "mono" }, tStatus === "mitigated" ? `${f.ruleId} [mitigado]` : f.ruleId)
      ),
      el("div", { className: "finding-row-title" }, f.title),
      el("div", { className: "mono text-muted" }, `${f.file}:${f.line}`)
    );
  };

  if (groupBy === "none") return findings.map(makeCard);

  const buckets = new Map();
  for (const f of findings) {
    const key = groupBy === "file" ? f.file : f.ruleId;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(f);
  }

  const nodes = [];
  for (const [groupKey, list] of buckets.entries()) {
    nodes.push(el("div", { className: "group-divider" }, `${groupKey} (${list.length})`));
    for (const item of list) nodes.push(makeCard(item));
  }
  return nodes;
}

function renderInspectorPane(finding, uiState, callbacks) {
  if (!finding) {
    return el("div", { className: "pane-box inspector-body empty-placeholder" }, "Selecione um apontamento na lista lateral.");
  }

  const currentStatus = uiState.triageMap[finding.id] || "open";
  const statusSelect = el(
    "select",
    {
      className: "select-ctrl",
      "aria-label": "Status de triagem",
      onChange: (ev) => callbacks.onChangeTriage(finding.id, ev.target.value),
    },
    el("option", { value: "open", selected: currentStatus === "open" }, "Status: Aberto"),
    el("option", { value: "review", selected: currentStatus === "review" }, "Status: Em Analise"),
    el("option", { value: "mitigated", selected: currentStatus === "mitigated" }, "Status: Mitigado / Aceito")
  );

  const badges = [
    el("span", { className: `badge-sev badge-${finding.severity}` }, finding.severity),
    el("span", { className: "code-pill" }, finding.ruleId),
    el("span", { className: "code-pill" }, finding.category.toUpperCase()),
  ];
  if (finding.cwe) badges.push(el("span", { className: "code-pill" }, finding.cwe));
  if (finding.owasp) badges.push(el("span", { className: "code-pill" }, finding.owasp));

  const cachedRem = uiState.remediationCache.get(finding.id);
  const diffText = cachedRem ? cachedRem.diff : finding.suggestedPatch;

  const diffToggle = el(
    "div",
    { className: "toolbar-row" },
    el(
      "button",
      {
        type: "button",
        className: `chip-btn${uiState.diffMode === "split" ? " active" : ""}`,
        onClick: () => callbacks.onSetDiffMode("split"),
      },
      "Lado a Lado"
    ),
    el(
      "button",
      {
        type: "button",
        className: `chip-btn${uiState.diffMode === "unified" ? " active" : ""}`,
        onClick: () => callbacks.onSetDiffMode("unified"),
      },
      "Unified"
    ),
    diffText
      ? el(
          "button",
          {
            type: "button",
            className: "btn btn-ghost btn-sm",
            onClick: async () => {
              await copyToClipboard(diffText);
              showToast("Patch copiado para a area de transferencia.");
            },
          },
          "Copiar Patch"
        )
      : null,
    el(
      "button",
      {
        type: "button",
        className: "btn btn-ai btn-sm",
        onClick: async (ev) => {
          ev.currentTarget.disabled = true;
          ev.currentTarget.textContent = "Gerando com IA...";
          await callbacks.onRequestAi(finding.id);
        },
      },
      icon("spark", 13),
      cachedRem && cachedRem.source === "ai" ? `Regerar com IA (${cachedRem.model})` : "Corrigir com IA / Auto-Patch"
    ),
    el(
      "button",
      {
        type: "button",
        className: "btn btn-ghost btn-sm",
        onClick: callbacks.onOpenAi,
      },
      "Configurar IA"
    )
  );

  return el(
    "article",
    { className: "pane-box inspector-body" },
    el(
      "div",
      { className: "inspector-top" },
      el("div", { className: "tag-row" }, el("div", { className: "tag-cluster" }, ...badges), statusSelect),
      el("h2", { className: "inspector-title" }, finding.title),
      el(
        "div",
        { className: "toolbar-row" },
        el(
          "button",
          { type: "button", className: "file-jump-btn", onClick: () => callbacks.onOpenInExplorer(finding.file, finding.line) },
          `Abrir ${finding.file}:${finding.line} no Explorador de Código`
        ),
        el(
          "button",
          {
            type: "button",
            className: "chip-btn",
            onClick: async () => {
              await copyToClipboard("// hexward-ignore");
              showToast("Diretiva // hexward-ignore copiada.");
            },
          },
          "Copiar supressão inline"
        )
      )
    ),
    el("div", { className: "sec-block" }, el("h3", { className: "sec-label" }, "Diagnóstico"), el("p", {}, finding.description)),
    el("div", { className: "sec-block" }, el("h3", { className: "sec-label" }, "Evidência no Código"), renderCodeEvidence(finding.snippet)),
    el("div", { className: "sec-block" }, el("h3", { className: "sec-label" }, "Como Resolver"), el("p", {}, finding.recommendation)),
    el(
      "div",
      { className: "sec-block" },
      el(
        "div",
        { className: "sec-block-head" },
        el("h3", { className: "sec-label" }, cachedRem?.source === "ai" ? `Correção Gerada por IA (${cachedRem.model})` : "Correção Sugerida (Antes vs. Depois)"),
        diffToggle
      ),
      cachedRem?.source === "ai" ? el("p", {}, cachedRem.explanation) : null,
      diffText
        ? uiState.diffMode === "split"
          ? renderSplitDiff(diffText)
          : renderUnifiedDiff(diffText)
        : el("div", { className: "empty-placeholder" }, "Clique no botão roxo 'Corrigir com IA / Auto-Patch' acima para gerar o código corrigido.")
    )
  );
}

export function renderFindingsWorkbench(container, filteredFindings, uiState, callbacks) {
  clearNode(container);

  const sevChips = ["all", "critical", "high", "medium", "low"].map((sev) =>
    el(
      "button",
      {
        type: "button",
        className: `chip-btn${uiState.severityFilter === sev ? " active" : ""}`,
        onClick: () => callbacks.onSetSeverity(sev),
      },
      sev === "all" ? "Todas" : sev.toUpperCase()
    )
  );

  const searchInput = el("input", {
    type: "search",
    id: "findings-search-input",
    className: "input-ctrl",
    placeholder: "Buscar arquivo, regra, CWE (/)",
    value: uiState.searchQuery,
  });
  searchInput.addEventListener("input", () => callbacks.onSearch(searchInput.value));

  const catSelect = el(
    "select",
    { className: "select-ctrl", onChange: (e) => callbacks.onSetCategory(e.target.value) },
    el("option", { value: "all", selected: uiState.categoryFilter === "all" }, "Todas categorias"),
    el("option", { value: "sast", selected: uiState.categoryFilter === "sast" }, "SAST / OWASP"),
    el("option", { value: "secrets", selected: uiState.categoryFilter === "secrets" }, "Segredos"),
    el("option", { value: "architecture", selected: uiState.categoryFilter === "architecture" }, "Arquitetura"),
    el("option", { value: "duplication", selected: uiState.categoryFilter === "duplication" }, "Duplicacao"),
    el("option", { value: "dependencies", selected: uiState.categoryFilter === "dependencies" }, "Dependencias")
  );

  const groupSelect = el(
    "select",
    { className: "select-ctrl", onChange: (e) => callbacks.onSetGroupBy(e.target.value) },
    el("option", { value: "none", selected: uiState.groupBy === "none" }, "Sem agrupamento"),
    el("option", { value: "file", selected: uiState.groupBy === "file" }, "Agrupar por arquivo"),
    el("option", { value: "rule", selected: uiState.groupBy === "rule" }, "Agrupar por regra")
  );

  const listNodes = buildGroupedList(
    filteredFindings,
    uiState.groupBy,
    uiState.selectedFindingId,
    uiState.triageMap,
    callbacks.onSelectFinding
  );

  const leftPane = el(
    "aside",
    { className: "pane-box" },
    el(
      "div",
      { className: "pane-toolbar" },
      el("div", { className: "toolbar-row" }, searchInput),
      el("div", { className: "toolbar-row" }, catSelect, groupSelect),
      el("div", { className: "toolbar-row" }, ...sevChips)
    ),
    el("div", { className: "scroll-list" }, ...listNodes)
  );

  const activeFinding = filteredFindings.find((f) => f.id === uiState.selectedFindingId) || null;
  const rightPane = renderInspectorPane(activeFinding, uiState, callbacks);

  container.appendChild(el("div", { className: "workbench-split" }, leftPane, rightPane));
}
