import { fetchDirectoryList, loadAiConfig, saveAiConfig } from "./api.js";
import { clearNode, el, showToast } from "./dom.js";
import { icon } from "./icons.js";

export function refreshAiHeaderBadge(labelEl) {
  const cfg = loadAiConfig();
  if (!labelEl) return;
  labelEl.textContent = cfg ? `IA Ativa: ${cfg.provider.toUpperCase()}` : "IA & Auto-Patch";
}

export function decorateSidebarFooterIcons() {
  const pairs = [
    ["btn-start-tour", "play"],
    ["btn-open-glossary", "search"],
    ["btn-ai-settings", "spark"],
    ["btn-theme-toggle", "sun"],
  ];
  for (const [id, ic] of pairs) {
    const left = document.querySelector(`#${id} .nav-btn-left`);
    if (left && !left.querySelector("svg")) left.prepend(icon(ic, 15));
  }
}

export function openAiConfigModal(aiModalEl) {
  const cfg = loadAiConfig();
  document.getElementById("ai-provider").value = cfg?.provider || "none";
  document.getElementById("ai-model").value = cfg?.model || "";
  document.getElementById("ai-baseurl").value = cfg?.baseUrl || "";
  document.getElementById("ai-apikey").value = cfg?.apiKey || "";
  aiModalEl.classList.remove("hidden");
}

export function handleAiConfigSubmit(ev, aiModalEl, labelEl, onUpdated) {
  ev.preventDefault();
  saveAiConfig({
    provider: document.getElementById("ai-provider").value,
    model: document.getElementById("ai-model").value.trim(),
    baseUrl: document.getElementById("ai-baseurl").value.trim() || undefined,
    apiKey: document.getElementById("ai-apikey").value.trim() || undefined,
  });
  aiModalEl.classList.add("hidden");
  refreshAiHeaderBadge(labelEl);
  onUpdated();
  showToast("Motor de IA atualizado!");
}

export async function openFolderPickerModal(modalEl, bodyEl, initialPath, callbacks) {
  modalEl.classList.remove("hidden");

  async function loadDir(dirPath) {
    clearNode(bodyEl);
    bodyEl.appendChild(el("div", { className: "empty-placeholder" }, "Lendo pastas do computador..."));

    try {
      const data = await fetchDirectoryList(dirPath);
      clearNode(bodyEl);

      const shortcutsRow = el(
        "div",
        { className: "folder-shortcuts" },
        ...data.shortcuts.map((sc) =>
          el(
            "button",
            {
              type: "button",
              className: `chip-btn${sc.fullPath === data.currentPath ? " active" : ""}`,
              onClick: () => void loadDir(sc.fullPath),
            },
            sc.label
          )
        )
      );

      const currentBar = el(
        "div",
        { className: "folder-current-bar" },
        el("span", {}, data.currentPath),
        el(
          "div",
          { className: "toolbar-row" },
          data.parentPath
            ? el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: () => void loadDir(data.parentPath) }, "Subir pasta (..)")
            : null,
          el(
            "button",
            {
              type: "button",
              className: "btn btn-primary btn-sm",
              onClick: () => {
                modalEl.classList.add("hidden");
                callbacks.onPickAndScan(data.currentPath);
              },
            },
            "Analisar esta pasta"
          )
        )
      );

      const listBox = el("div", { className: "folder-list-scroll" });
      if (!data.dirs.length) {
        listBox.appendChild(el("div", { className: "empty-placeholder" }, "Nenhuma subpasta visível aqui. Clique em 'Analisar esta pasta' acima."));
      } else {
        for (const d of data.dirs) {
          listBox.appendChild(
            el(
              "div",
              { className: "folder-row" },
              el(
                "button",
                { type: "button", className: "folder-open-btn", onClick: () => void loadDir(d.fullPath) },
                icon("folder", 15),
                el("span", {}, d.name),
                d.isProject ? el("span", { className: "badge-sev badge-ok" }, "PROJETO") : null
              ),
              el(
                "button",
                {
                  type: "button",
                  className: d.isProject ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm",
                  onClick: () => {
                    modalEl.classList.add("hidden");
                    callbacks.onPickAndScan(d.fullPath);
                  },
                },
                "Analisar"
              )
            )
          );
        }
      }

      bodyEl.appendChild(shortcutsRow);
      bodyEl.appendChild(currentBar);
      bodyEl.appendChild(listBox);
    } catch (err) {
      clearNode(bodyEl);
      bodyEl.appendChild(el("div", { className: "empty-placeholder" }, err instanceof Error ? err.message : "Erro ao abrir pastas."));
    }
  }

  await loadDir(initialPath);
}
