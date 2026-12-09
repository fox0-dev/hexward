import { createHotspotTreemap } from "./charts.js";
import { clearNode, el } from "./dom.js";

function renderCloneSnippet(lines) {
  if (!lines || !lines.length) return el("div", { className: "diff-row" }, "// Sem prévia");
  return lines.map((l) => el("div", { className: "diff-row" }, `${String(l.lineNumber).padStart(3, " ")} | ${l.content}`));
}

function buildSurfaceSection(report, isSimple, onOpenFile) {
  const endpoints = report.surface?.endpoints || [];
  const cycles = report.surface?.cycles || [];

  const routeCards = endpoints.length
    ? endpoints.map((ep) => {
        const badgeCls = ep.riskLevel === "high" ? "badge-critical" : ep.riskLevel === "medium" ? "badge-medium" : "badge-ok";
        const badgeTxt =
          ep.riskLevel === "high"
            ? isSimple ? "SEM TRAVA DE LOGIN" : "SEM AUTH GUARD"
            : ep.riskLevel === "medium"
              ? isSimple ? "SEM FILTRO" : "SEM VALIDAÇÃO"
              : isSimple ? "PROTEGIDA" : "GUARD OK";

        return el(
          "div",
          { className: "route-card" },
          el(
            "div",
            { className: "tag-row" },
            el("strong", { className: "mono" }, `${ep.method} ${ep.path}`),
            el("span", { className: `badge-sev ${badgeCls}` }, badgeTxt)
          ),
          el(
            "div",
            { className: "tag-row text-muted" },
            el(
              "button",
              { type: "button", className: "file-jump-btn", onClick: () => onOpenFile(ep.file, ep.line) },
              `${ep.file}:${ep.line}`
            ),
            el("span", {}, ep.hasValidation ? (isSimple ? "Filtro ativo" : "Schema OK") : (isSimple ? "Entrada aberta" : "Raw Input"))
          )
        );
      })
    : [
        el(
          "div",
          { className: "empty-placeholder" },
          isSimple ? "Nenhuma rota web direta detectada neste projeto." : "Nenhum endpoint HTTP Express/Fastify/Flask mapeado."
        ),
      ];

  const cycleNotice = cycles.length
    ? el(
        "div",
        { className: "alert-strip" },
        isSimple
          ? `Atenção: ${cycles.length} par(es) de arquivos importam um ao outro em loop (${cycles.map((c) => c.files.join(" <-> ")).join(", ")}).`
          : `Dependências Circulares Detectadas (${cycles.length}): ${cycles.map((c) => c.files.join(" <-> ")).join(" | ")}`
      )
    : null;

  return el(
    "div",
    { className: "panel-card sec-block" },
    el(
      "div",
      { className: "panel-title-row" },
      el(
        "h3",
        { className: "panel-title" },
        isSimple ? "Páginas e Endereços (Rotas) Descobertos no Projeto" : "Raio-X de Superfície de API & Acoplamento Modular"
      ),
      el("span", { className: "code-pill" }, `${endpoints.length} rota(s) · ${report.surface?.moduleEdgesCount || 0} conexões`)
    ),
    cycleNotice,
    el("div", { className: "surface-routes-grid" }, ...routeCards)
  );
}

export function renderArchitectureView(container, report, langMode, onOpenFile, onBackUnified) {
  clearNode(container);
  const isSimple = langMode === "simple";

  const topBackBar = el(
    "div",
    { className: "guard-pills-bar sec-block" },
    el(
      "button",
      { type: "button", className: "btn btn-secondary btn-sm", onClick: onBackUnified },
      "<- Voltar para Fila 4-em-1"
    ),
    el(
      "span",
      { className: "text-muted" },
      isSimple
        ? "Veja abaixo todas as rotas web, tamanho dos arquivos e trechos repetidos."
        : "Mapeamento AST de endpoints HTTP, ciclos de importação, hotspots ciclomáticos e clones SHA-256."
    )
  );

  const surfacePanel = buildSurfaceSection(report, isSimple, onOpenFile);

  const treemapPanel = el(
    "div",
    { className: "panel-card sec-block" },
    el(
      "div",
      { className: "panel-title-row" },
      el(
        "h3",
        { className: "panel-title" },
        isSimple ? "Mapa Visual de Tamanho dos Arquivos (Clique para abrir)" : "Mapa Proporcional de Complexidade e Densidade"
      ),
      el("span", { className: "code-pill" }, `${report.hotspots.length} módulos`)
    ),
    createHotspotTreemap(report.filesIndex, (file) => onOpenFile(file), isSimple)
  );

  const hotspotRows = report.hotspots.map((h) =>
    el(
      "tr",
      {},
      el("td", {}, el("button", { type: "button", className: "file-jump-btn", onClick: () => onOpenFile(h.file) }, h.file)),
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
    el(
      "div",
      { className: "pane-toolbar" },
      el("span", { className: "panel-title" }, isSimple ? "Arquivos Mais Complexos do Projeto" : "Ranking de Complexidade Ciclomática por Módulo")
    ),
    report.hotspots.length
      ? el(
          "table",
          { className: "clean-table" },
          el(
            "thead",
            {},
            el("tr", {}, el("th", {}, "Arquivo"), el("th", {}, "Linguagem"), el("th", {}, "Linhas"), el("th", {}, "Código Útil"), el("th", {}, "Complexidade"))
          ),
          el("tbody", {}, ...hotspotRows)
        )
      : el("div", { className: "empty-placeholder" }, "Nenhuma métrica estrutural coletada.")
  );

  const cloneCards = report.duplicates.length
    ? report.duplicates.map((dup) =>
        el(
          "div",
          { className: "panel-card sec-block" },
          el(
            "div",
            { className: "panel-title-row" },
            el("span", { className: "mono" }, `Trecho repetido (${dup.linesCount} linhas equivalentes)`),
            el("span", { className: "badge-sev badge-low" }, "CLONE")
          ),
          el(
            "div",
            { className: "diff-split-grid" },
            el("div", { className: "diff-col" }, el("div", { className: "diff-col-head" }, `${dup.firstFile} (:${dup.firstStartLine})`), ...renderCloneSnippet(dup.firstSnippet)),
            el("div", { className: "diff-col" }, el("div", { className: "diff-col-head" }, `${dup.secondFile} (:${dup.secondStartLine})`), ...renderCloneSnippet(dup.secondSnippet))
          )
        )
      )
    : [el("div", { className: "pane-box empty-placeholder" }, "Zero blocos de código duplicados entre os módulos analisados.")];

  container.appendChild(topBackBar);
  container.appendChild(surfacePanel);
  container.appendChild(treemapPanel);
  container.appendChild(hotspotsTable);
  for (const c of cloneCards) container.appendChild(c);
}

export function renderDependenciesView(container, report, depFilter, onSetFilter, onBackUnified) {
  clearNode(container);
  const pkgs = report.packages || [];
  const vulns = report.vulnerabilities || [];

  const filterBar = el(
    "div",
    { className: "pane-toolbar" },
    el(
      "div",
      { className: "toolbar-row" },
      el("button", { type: "button", className: "btn btn-secondary btn-sm", onClick: onBackUnified }, "<- Fila 4-em-1"),
      el("span", { className: "panel-title" }, `Inventário de Pacotes (${pkgs.length} pacotes, ${vulns.length} alertas OSV)`),
      el(
        "button",
        { type: "button", className: `chip-btn${depFilter === "all" ? " active" : ""}`, onClick: () => onSetFilter("all") },
        `Todos (${pkgs.length})`
      ),
      el(
        "button",
        { type: "button", className: `chip-btn${depFilter === "vuln" ? " active" : ""}`, onClick: () => onSetFilter("vuln") },
        `Com Falha (${vulns.length})`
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
        el("div", { className: "pane-toolbar" }, el("span", { className: "panel-title text-critical" }, "Alertas Oficiais OSV.dev Encontrados")),
        el(
          "table",
          { className: "clean-table" },
          el("thead", {}, el("tr", {}, el("th", {}, "Nível"), el("th", {}, "Código"), el("th", {}, "Pacote"), el("th", {}, "Versão Segura"), el("th", {}, "Resumo"))),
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
      el("td", {}, p.vulnerable ? el("span", { className: "badge-sev badge-critical" }, "ATUALIZAR") : el("span", { className: "badge-sev badge-ok" }, "SEGURO"))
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
            el("thead", {}, el("tr", {}, el("th", {}, "Tipo"), el("th", {}, "Biblioteca"), el("th", {}, "Versão"), el("th", {}, "Arquivo"), el("th", {}, "Status"))),
            el("tbody", {}, ...pkgRows)
          )
        : el("div", { className: "empty-placeholder" }, "Nenhum pacote listado neste filtro.")
    )
  );
}
