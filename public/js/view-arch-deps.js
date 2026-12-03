import { createHotspotTreemap } from "./charts.js";
import { clearNode, el } from "./dom.js";

function renderCloneSnippet(lines) {
  if (!lines || !lines.length) return el("div", { className: "diff-row" }, "// Sem previa");
  return lines.map((l) => el("div", { className: "diff-row" }, `${String(l.lineNumber).padStart(3, " ")} | ${l.content}`));
}

export function renderArchitectureView(container, report, onOpenFile) {
  clearNode(container);

  const treemapPanel = el(
    "div",
    { className: "panel-card sec-block" },
    el(
      "div",
      { className: "panel-title-row" },
      el("h3", { className: "panel-title" }, "Mapa Proporcional de Complexidade e Densidade (Clique no bloco para inspecionar)"),
      el("span", { className: "code-pill" }, `${report.hotspots.length} modulos monitorados`)
    ),
    createHotspotTreemap(report.filesIndex, onOpenFile)
  );

  const hotspotRows = report.hotspots.map((h) =>
    el(
      "tr",
      {},
      el(
        "td",
        {},
        el("button", { type: "button", className: "file-jump-btn", onClick: () => onOpenFile(h.file) }, h.file)
      ),
      el("td", {}, h.language),
      el("td", { className: "mono" }, String(h.lines)),
      el("td", { className: "mono" }, String(h.codeLines)),
      el(
        "td",
        { className: `mono ${h.maxFunctionComplexity > 20 ? "text-high" : "text-ok"}` },
        `${h.maxFunctionComplexity}${h.maxFunctionName ? ` (${h.maxFunctionName})` : ""}`
      )
    )
  );

  const hotspotsTable = el(
    "div",
    { className: "pane-box sec-block" },
    el("div", { className: "pane-toolbar" }, el("span", { className: "panel-title" }, "Ranking de Complexidade Ciclomatica por Modulo")),
    report.hotspots.length
      ? el(
          "table",
          { className: "clean-table" },
          el(
            "thead",
            {},
            el("tr", {}, el("th", {}, "Modulo"), el("th", {}, "Linguagem"), el("th", {}, "LOC Total"), el("th", {}, "LOC Util"), el("th", {}, "Maior Complexidade"))
          ),
          el("tbody", {}, ...hotspotRows)
        )
      : el("div", { className: "empty-placeholder" }, "Nenhuma metrica estrutural coletada.")
  );

  const cloneCards = report.duplicates.length
    ? report.duplicates.map((dup) =>
        el(
          "div",
          { className: "panel-card sec-block" },
          el(
            "div",
            { className: "panel-title-row" },
            el("span", { className: "mono" }, `Clone detectado (${dup.linesCount} linhas equivalentes)`),
            el("span", { className: "badge-sev badge-low" }, "DUP-001")
          ),
          el(
            "div",
            { className: "diff-split-grid" },
            el(
              "div",
              { className: "diff-col" },
              el("div", { className: "diff-col-head" }, `${dup.firstFile} (linha ${dup.firstStartLine})`),
              ...renderCloneSnippet(dup.firstSnippet)
            ),
            el(
              "div",
              { className: "diff-col" },
              el("div", { className: "diff-col-head" }, `${dup.secondFile} (linha ${dup.secondStartLine})`),
              ...renderCloneSnippet(dup.secondSnippet)
            )
          )
        )
      )
    : [el("div", { className: "pane-box empty-placeholder" }, "Zero blocos de codigo duplicados entre os modulos analisados.")];

  container.appendChild(treemapPanel);
  container.appendChild(hotspotsTable);
  for (const c of cloneCards) container.appendChild(c);
}

export function renderDependenciesView(container, report, depFilter, onSetFilter) {
  clearNode(container);
  const pkgs = report.packages || [];
  const vulns = report.vulnerabilities || [];

  const filterBar = el(
    "div",
    { className: "pane-toolbar" },
    el(
      "div",
      { className: "toolbar-row" },
      el("span", { className: "panel-title" }, `Inventario Supply-Chain (${pkgs.length} pacotes, ${vulns.length} CVEs OSV)`),
      el(
        "button",
        { type: "button", className: `chip-btn${depFilter === "all" ? " active" : ""}`, onClick: () => onSetFilter("all") },
        `Todos (${pkgs.length})`
      ),
      el(
        "button",
        { type: "button", className: `chip-btn${depFilter === "vuln" ? " active" : ""}`, onClick: () => onSetFilter("vuln") },
        `Vulneraveis (${vulns.length})`
      )
    )
  );

  if (vulns.length > 0) {
    const vulnRows = vulns.map((v) =>
      el(
        "tr",
        {},
        el("td", {}, el("span", { className: `badge-sev badge-${v.severity}` }, v.severity)),
        el(
          "td",
          { className: "mono" },
          el("a", { href: `https://osv.dev/vulnerability/${encodeURIComponent(v.id)}`, target: "_blank", rel: "noopener noreferrer", className: "file-jump-btn" }, v.id)
        ),
        el("td", { className: "mono" }, `${v.packageName}@${v.version}`),
        el("td", { className: "mono" }, v.fixedVersion || "-"),
        el("td", {}, v.summary)
      )
    );

    container.appendChild(
      el(
        "div",
        { className: "pane-box sec-block" },
        el("div", { className: "pane-toolbar" }, el("span", { className: "panel-title text-critical" }, "Boletins de Vulnerabilidade Ativos (OSV.dev)")),
        el(
          "table",
          { className: "clean-table" },
          el("thead", {}, el("tr", {}, el("th", {}, "Sev"), el("th", {}, "Advisory"), el("th", {}, "Pacote"), el("th", {}, "Versao Corrigida"), el("th", {}, "Resumo"))),
          el("tbody", {}, ...vulnRows)
        )
      )
    );
  }

  const filteredPkgs = depFilter === "vuln" ? pkgs.filter((p) => p.vulnerable) : pkgs;
  const pkgRows = filteredPkgs.map((p) =>
    el(
      "tr",
      {},
      el("td", { className: "mono" }, p.ecosystem),
      el("td", { className: "mono" }, p.name),
      el("td", { className: "mono" }, p.version),
      el("td", { className: "mono" }, p.manifestFile),
      el(
        "td",
        {},
        p.vulnerable
          ? el("span", { className: "badge-sev badge-critical" }, "VULNERAVEL")
          : el("span", { className: "badge-sev badge-ok" }, "OK")
      )
    )
  );

  container.appendChild(
    el(
      "div",
      { className: "pane-box" },
      filterBar,
      filteredPkgs.length
        ? el(
            "table",
            { className: "clean-table" },
            el("thead", {}, el("tr", {}, el("th", {}, "Ecossistema"), el("th", {}, "Pacote"), el("th", {}, "Versao"), el("th", {}, "Manifesto"), el("th", {}, "Estado"))),
            el("tbody", {}, ...pkgRows)
          )
        : el("div", { className: "empty-placeholder" }, "Nenhum pacote listado neste filtro.")
    )
  );
}
