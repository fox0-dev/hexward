import { fetchDirectoryList, loadAiConfig, pingAiProviderApi, saveAiConfig } from "./api.js";
import { clearNode, el, showToast } from "./dom.js";
import { icon } from "./icons.js";

export function refreshAiHeaderBadge(labelEl) {
  const cfg = loadAiConfig();
  if (!labelEl) return;
  if (!cfg || !cfg.provider || cfg.provider === "none") {
    labelEl.textContent = "IA & Auto-Patch";
    return;
  }
  labelEl.textContent = `IA: ${cfg.provider.toUpperCase()}`;
}

function readDraftAiConfigFromForm() {
  const provider = document.getElementById("ai-provider").value;
  if (!provider || provider === "none") return undefined;
  return {
    provider,
    model: document.getElementById("ai-model").value.trim(),
    baseUrl: document.getElementById("ai-baseurl").value.trim() || undefined,
    apiKey: document.getElementById("ai-apikey").value.trim() || undefined,
  };
}

export function openAiConfigModal(aiModalEl) {
  const cfg = loadAiConfig();
  document.getElementById("ai-provider").value = cfg?.provider || "none";
  document.getElementById("ai-model").value = cfg?.model || "";
  document.getElementById("ai-baseurl").value = cfg?.baseUrl || "";
  document.getElementById("ai-apikey").value = cfg?.apiKey || "";
  const statusEl = document.getElementById("ai-ping-status");
  if (statusEl) statusEl.textContent = "";
  aiModalEl.classList.remove("hidden");
}

export async function handleAiPingClick() {
  const statusEl = document.getElementById("ai-ping-status");
  const btn = document.getElementById("btn-ai-ping");
  if (!statusEl || !btn) return;

  btn.disabled = true;
  statusEl.textContent = "Testando conexão com o motor selecionado...";
  try {
    const draft = readDraftAiConfigFromForm();
    const res = await pingAiProviderApi(draft);
    statusEl.textContent = `${res.ok ? "[OK]" : "[FALHA]"} ${res.message} (${res.latencyMs}ms)`;
  } catch (err) {
    statusEl.textContent = `[FALHA] ${err instanceof Error ? err.message : "Erro ao testar conexão."}`;
  } finally {
    btn.disabled = false;
  }
}

export function handleAiConfigSubmit(ev, aiModalEl, labelEl, onUpdated) {
  ev.preventDefault();
  const draft = readDraftAiConfigFromForm();
  saveAiConfig(draft || null);
  aiModalEl.classList.add("hidden");
  refreshAiHeaderBadge(labelEl);
  onUpdated();
  showToast(draft ? `Motor IA (${draft.provider.toUpperCase()}) ativado!` : "Motor determinístico offline ativo!");
}

export async function openFolderPickerModal(modalEl, bodyEl, initialPath, callbacks) {
  modalEl.classList.remove("hidden");

  async function loadDir(dirPath) {
    clearNode(bodyEl);
    bodyEl.appendChild(el("div", { className: "empty-placeholder" }, "Lendo unidades e pastas do computador..."));

    try {
      const data = await fetchDirectoryList(dirPath);
      clearNode(bodyEl);

      const driveChips = (data.drives || []).map((drv) =>
        el(
          "button",
          {
            type: "button",
            className: `chip-btn${data.currentPath.toUpperCase().startsWith(drv.toUpperCase()) ? " active" : ""}`,
            onClick: () => void loadDir(drv),
          },
          `Disco ${drv}`
        )
      );

      const shortcutChips = data.shortcuts.map((sc) =>
        el(
          "button",
          {
            type: "button",
            className: `chip-btn${sc.fullPath === data.currentPath ? " active" : ""}`,
            onClick: () => void loadDir(sc.fullPath),
          },
          sc.label
        )
      );

      const shortcutsRow = el("div", { className: "folder-shortcuts" }, ...driveChips, ...shortcutChips);

      const currentBar = el(
        "div",
        { className: "folder-current-bar" },
        el("span", {}, data.currentPath),
        el(
          "div",
          { className: "toolbar-row" },
          data.parentPath
            ? el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: () => void loadDir(data.parentPath) }, "Subir (..)")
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

      const filterInput = el("input", {
        type: "search",
        className: "input-ctrl",
        placeholder: "Filtrar subpastas rapidamente pelo nome...",
        autocomplete: "off",
      });

      const listBox = el("div", { className: "folder-list-scroll" });

      const paintRows = (query) => {
        clearNode(listBox);
        const q = (query || "").trim().toLowerCase();
        const visible = q ? data.dirs.filter((d) => d.name.toLowerCase().includes(q)) : data.dirs;

        if (!visible.length) {
          listBox.appendChild(
            el("div", { className: "empty-placeholder" }, "Nenhuma subpasta correspondente. Clique em 'Analisar esta pasta' acima.")
          );
          return;
        }

        for (const d of visible) {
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
      };

      filterInput.addEventListener("input", () => paintRows(filterInput.value));
      paintRows("");

      bodyEl.appendChild(shortcutsRow);
      bodyEl.appendChild(currentBar);
      if (data.dirs.length > 5) bodyEl.appendChild(filterInput);
      bodyEl.appendChild(listBox);
    } catch (err) {
      clearNode(bodyEl);
      bodyEl.appendChild(el("div", { className: "empty-placeholder" }, err instanceof Error ? err.message : "Erro ao abrir pastas."));
    }
  }

  await loadDir(initialPath);
}
