import { clearNode, copyToClipboard, el } from "./dom.js";

function renderSnippetBox(snippet) {
  if (!snippet || snippet.length === 0) {
    return el("div", { className: "empty-box" }, "Trecho de codigo indisponivel.");
  }

  const lines = snippet.map((item) =>
    el(
      "div",
      { className: `code-line${item.highlight ? " highlight" : ""}` },
      el("span", { className: "line-num" }, String(item.lineNumber)),
      el("span", { className: "line-text" }, item.content)
    )
  );

  return el("div", { className: "code-viewer" }, lines);
}

function renderDiffBox(diffText) {
  const lines = String(diffText || "")
    .split(/\r?\n/)
    .map((line) => {
      let cls = "diff-line";
      if (line.startsWith("-")) cls += " diff-del";
      else if (line.startsWith("+")) cls += " diff-add";
      return el("div", { className: cls }, line);
    });

  return el("div", { className: "diff-viewer" }, lines);
}

export function renderFindingDetail(container, finding, remediationCache, onRequestAi) {
  clearNode(container);

  if (!finding) {
    container.appendChild(
      el(
        "div",
        { className: "empty-box" },
        "Projeto aprovado sem apontamentos ou nenhum achado selecionado na lista lateral."
      )
    );
    return;
  }

  const tags = [
    el("span", { className: `badge-sev badge-${finding.severity}` }, finding.severity),
    el("span", { className: "meta-tag" }, finding.ruleId),
    el("span", { className: "meta-tag" }, finding.category.toUpperCase()),
  ];
  if (finding.cwe) tags.push(el("span", { className: "meta-tag" }, finding.cwe));
  if (finding.owasp) tags.push(el("span", { className: "meta-tag" }, finding.owasp));

  const header = el(
    "div",
    { className: "detail-header" },
    el("div", { className: "detail-badges" }, tags),
    el("h2", { className: "detail-title" }, finding.title),
    el("div", { className: "detail-loc" }, `${finding.file} (linha ${finding.line})`)
  );

  const diagSection = el(
    "div",
    { className: "detail-section" },
    el("h3", {}, "Diagnostico Tecnico"),
    el("p", { className: "detail-text" }, finding.description)
  );

  const codeSection = el(
    "div",
    { className: "detail-section" },
    el("h3", {}, "Evidencia no Codigo"),
    renderSnippetBox(finding.snippet)
  );

  const recSection = el(
    "div",
    { className: "detail-section" },
    el("h3", {}, "Diretriz de Correcao"),
    el("p", { className: "detail-text" }, finding.recommendation)
  );

  const cachedRem = remediationCache.get(finding.id);
  const currentPatch = cachedRem ? cachedRem.diff : finding.suggestedPatch;

  const aiBtn = el(
    "button",
    {
      type: "button",
      className: "btn btn-secondary btn-sm",
      onClick: async (ev) => {
        const targetBtn = ev.currentTarget;
        targetBtn.disabled = true;
        targetBtn.textContent = "Gerando patch...";
        await onRequestAi(finding.id);
      },
    },
    cachedRem && cachedRem.source === "ai"
      ? `Regerar Patch (${cachedRem.model || "IA"})`
      : "Gerar Patch Contextual"
  );

  const copyBtn = currentPatch
    ? el(
        "button",
        {
          type: "button",
          className: "btn btn-ghost btn-sm",
          onClick: async (ev) => {
            const btn = ev.currentTarget;
            await copyToClipboard(currentPatch);
            btn.textContent = "Copiado";
            setTimeout(() => {
              btn.textContent = "Copiar Diff";
            }, 1400);
          },
        },
        "Copiar Diff"
      )
    : null;

  const patchChildren = [
    el(
      "div",
      { className: "remediate-bar" },
      el(
        "h3",
        {},
        cachedRem && cachedRem.source === "ai"
          ? `Patch Sugerido (${cachedRem.model})`
          : "Patch de Referencia (Unified Diff)"
      ),
      el("div", { className: "export-group" }, copyBtn, aiBtn)
    ),
  ];

  if (cachedRem && cachedRem.source === "ai") {
    patchChildren.push(el("p", { className: "detail-text" }, cachedRem.explanation));
  }

  if (currentPatch) {
    patchChildren.push(renderDiffBox(currentPatch));
  } else {
    patchChildren.push(
      el("div", { className: "empty-box" }, "Clique em 'Gerar Patch Contextual' para construir um exemplo de correcao.")
    );
  }

  const patchSection = el("div", { className: "detail-section" }, patchChildren);

  container.appendChild(header);
  container.appendChild(diagSection);
  container.appendChild(codeSection);
  container.appendChild(recSection);
  container.appendChild(patchSection);
}
