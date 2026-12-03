import { fetchFileSource } from "./api.js";
import { clearNode, el } from "./dom.js";

export async function renderCodeExplorerView(container, report, explorerState, callbacks) {
  clearNode(container);

  const files = report.filesIndex || [];
  if (!files.length) {
    container.appendChild(el("div", { className: "pane-box empty-placeholder" }, "Nenhum arquivo disponivel neste relatorio."));
    return;
  }

  const q = (explorerState.fileFilter || "").trim().toLowerCase();
  const visibleFiles = files.filter((f) => !q || f.file.toLowerCase().includes(q));
  const currentFile = explorerState.selectedFile || visibleFiles[0]?.file || files[0].file;

  const filterInput = el("input", {
    type: "search",
    className: "input-ctrl",
    placeholder: "Filtrar arvore de arquivos...",
    value: explorerState.fileFilter || "",
  });
  filterInput.addEventListener("input", () => callbacks.onFilterTree(filterInput.value));

  const treeRows = visibleFiles.map((item) => {
    const sevBadge = item.findingsCount > 0
      ? el("span", { className: `badge-sev badge-${item.highestSeverity || "low"}` }, String(item.findingsCount))
      : el("span", { className: "mono text-muted" }, `${item.lines}L`);

    return el(
      "button",
      {
        type: "button",
        className: `tree-row${item.file === currentFile ? " active" : ""}`,
        onClick: () => callbacks.onSelectFile(item.file),
      },
      el("span", {}, item.file),
      sevBadge
    );
  });

  const treePane = el(
    "aside",
    { className: "pane-box" },
    el("div", { className: "pane-toolbar" }, filterInput),
    el("div", { className: "scroll-list" }, ...treeRows)
  );

  const sourcePane = el("section", { className: "pane-box inspector-body" }, el("div", { className: "empty-placeholder" }, "Carregando codigo-fonte..."));
  container.appendChild(el("div", { className: "explorer-split" }, treePane, sourcePane));

  try {
    const payload = await fetchFileSource(report.scanId, currentFile);
    clearNode(sourcePane);

    const byLine = new Map();
    for (const f of payload.findings || []) {
      if (!byLine.has(f.line)) byLine.set(f.line, []);
      byLine.get(f.line).push(f);
    }

    const header = el(
      "div",
      { className: "inspector-top" },
      el(
        "div",
        { className: "tag-row" },
        el("span", { className: "mono" }, payload.file),
        el(
          "div",
          { className: "tag-cluster" },
          el("span", { className: "code-pill" }, payload.language),
          el("span", { className: "code-pill" }, `${payload.lines.length} linhas`),
          el(
            "span",
            { className: `badge-sev ${payload.findings.length ? "badge-high" : "badge-ok"}` },
            `${payload.findings.length} achado(s)`
          )
        )
      )
    );

    const codeNodes = [];
    for (let i = 0; i < payload.lines.length; i++) {
      const ln = i + 1;
      const lineFindings = byLine.get(ln) || [];
      const isTarget = explorerState.highlightLine === ln || lineFindings.length > 0;

      const rowNode = el(
        "div",
        { className: `src-row${isTarget ? " flagged" : ""}`, id: `explorer-ln-${ln}` },
        el("span", { className: "src-ln" }, String(ln)),
        el("span", { className: "src-code" }, payload.lines[i])
      );
      codeNodes.push(rowNode);

      for (const lf of lineFindings) {
        codeNodes.push(
          el(
            "div",
            { className: "inline-finding-banner" },
            el(
              "span",
              {},
              el("span", { className: `badge-sev badge-${lf.severity}` }, lf.severity),
              ` ${lf.ruleId}: ${lf.title}`
            ),
            el(
              "button",
              { type: "button", className: "btn btn-secondary btn-sm", onClick: () => callbacks.onJumpFinding(lf.id) },
              "Ver Patch no Inspetor"
            )
          )
        );
      }
    }

    sourcePane.appendChild(header);
    sourcePane.appendChild(el("div", { className: "code-frame scroll-list" }, ...codeNodes));

    if (explorerState.highlightLine) {
      const targetEl = document.getElementById(`explorer-ln-${explorerState.highlightLine}`);
      targetEl?.scrollIntoView({ block: "center" });
    }
  } catch (err) {
    clearNode(sourcePane);
    sourcePane.appendChild(
      el("div", { className: "empty-placeholder" }, err instanceof Error ? err.message : "Erro ao abrir arquivo.")
    );
  }
}
