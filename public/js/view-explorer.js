import { fetchFileSource } from "./api.js";
import { clearNode, el } from "./dom.js";

export async function renderCodeExplorerView(container, report, explorerState, callbacks) {
  clearNode(container);

  const files = report.filesIndex || [];
  if (!files.length) {
    container.appendChild(el("div", { className: "pane-box empty-placeholder" }, "Nenhum arquivo disponivel neste relatorio."));
    return;
  }

  const currentFile = explorerState.selectedFile || files[0].file;

  const filterInput = el("input", {
    type: "search",
    className: "input-ctrl",
    placeholder: "Filtrar arvore de arquivos...",
    value: explorerState.fileFilter || "",
    autocomplete: "off",
  });

  const treeListBox = el("div", { className: "scroll-list" });

  function paintFileTree() {
    clearNode(treeListBox);
    const q = (explorerState.fileFilter || "").trim().toLowerCase();
    const visibleFiles = files.filter((f) => !q || f.file.toLowerCase().includes(q));

    if (!visibleFiles.length) {
      treeListBox.appendChild(el("div", { className: "empty-placeholder" }, "Nenhum arquivo encontrado."));
      return;
    }

    for (const item of visibleFiles) {
      const sevBadge = item.findingsCount > 0
        ? el("span", { className: `badge-sev badge-${item.highestSeverity || "low"}` }, String(item.findingsCount))
        : el("span", { className: "mono text-muted" }, `${item.lines}L`);

      treeListBox.appendChild(
        el(
          "button",
          {
            type: "button",
            className: `tree-row${item.file === currentFile ? " active" : ""}`,
            onClick: () => callbacks.onSelectFile(item.file),
          },
          el("span", {}, item.file),
          sevBadge
        )
      );
    }
  }

  filterInput.addEventListener("input", () => {
    explorerState.fileFilter = filterInput.value;
    paintFileTree();
  });

  paintFileTree();

  const treePane = el(
    "aside",
    { className: "pane-box" },
    el("div", { className: "pane-toolbar" }, filterInput),
    treeListBox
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
        el(
          "div",
          { className: "toolbar-row" },
          callbacks.onBackUnified
            ? el("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: callbacks.onBackUnified }, "<- Fila 4-em-1")
            : null,
          el("span", { className: "mono" }, payload.file)
        ),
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
              "Abrir na Cortina 4-em-1"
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
