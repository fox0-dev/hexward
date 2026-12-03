import { clearNode, el } from "./dom.js";

export function renderCommandPalette(listContainer, query, actions, onClose) {
  clearNode(listContainer);
  const q = query.trim().toLowerCase();

  const visible = actions.filter(
    (item) =>
      !q ||
      item.label.toLowerCase().includes(q) ||
      (item.hint && item.hint.toLowerCase().includes(q))
  );

  if (!visible.length) {
    listContainer.appendChild(el("div", { className: "empty-placeholder" }, "Nenhum comando ou arquivo correspondente."));
    return;
  }

  for (const act of visible.slice(0, 24)) {
    const row = el(
      "button",
      {
        type: "button",
        className: "palette-item",
        onClick: () => {
          onClose();
          act.run();
        },
      },
      el("span", {}, act.label),
      act.hint ? el("kbd", {}, act.hint) : null
    );
    listContainer.appendChild(row);
  }
}
