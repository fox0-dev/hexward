import { icon } from "./icons.js";

const SVG_NS = "http://www.w3.org/2000/svg";

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function clearNode(node) {
  if (!node) return;
  while (node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function applyAttribute(element, key, val) {
  if (val === undefined || val === null || val === false) return;
  if (key === "className") element.className = String(val);
  else if (key === "checked") element.checked = Boolean(val);
  else if (key === "selected") element.selected = Boolean(val);
  else if (key === "disabled") element.disabled = Boolean(val);
  else if (key === "hidden") element.hidden = Boolean(val);
  else if (key === "value") element.value = String(val);
  else if (key.startsWith("on") && typeof val === "function") {
    element.addEventListener(key.slice(2).toLowerCase(), val);
  } else if (val === true) {
    element.setAttribute(key, "");
  } else {
    element.setAttribute(key, String(val));
  }
}

export function el(tag, attrs = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    applyAttribute(element, key, val);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    element.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
}

export function svgEl(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs || {})) {
    if (val === undefined || val === null || val === false) continue;
    node.setAttribute(key, String(val));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function svgSingleBar(pct, toneClass, height = 5) {
  const w = Math.max(0, Math.min(100, Number(pct) || 0));
  return svgEl(
    "svg",
    { class: "bar-svg", viewBox: `0 0 100 ${height}`, preserveAspectRatio: "none", "aria-hidden": "true" },
    w > 0 ? svgEl("rect", { class: toneClass, x: 0, y: 0, width: w, height, rx: height / 2 }) : null
  );
}

export function svgStackedBar(segments, height = 6) {
  const active = segments.filter((s) => s.pct > 0);
  if (!active.length) {
    return svgSingleBar(100, "seg-ok", height);
  }
  let cursor = 0;
  const gap = active.length > 1 ? 0.6 : 0;
  const scale = (100 - gap * (active.length - 1)) / 100;
  const rects = active.map((seg) => {
    const w = Math.max(0.8, seg.pct * scale);
    const rect = svgEl("rect", { class: `seg-${seg.key}`, x: cursor.toFixed(2), y: 0, width: w.toFixed(2), height });
    cursor += w + gap;
    return rect;
  });
  return svgEl("svg", { class: "bar-svg", viewBox: `0 0 100 ${height}`, preserveAspectRatio: "none", "aria-hidden": "true" }, ...rects);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = el("textarea", { className: "sr-clip", value: text });
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }
}

export function updateScrollLock() {
  const drawerOpen = !$("#drawer").hidden;
  const open = drawerOpen || !$("#modal-root").hidden || !$("#palette-root").hidden;
  document.body.classList.toggle("no-scroll", open);
  document.body.classList.toggle("drawer-open", drawerOpen);
}

export function toast(title, message = "", tone = "ok", action = null) {
  const stack = $("#toast-stack");
  if (!stack) return;
  const iconName = tone === "warn" ? "alert" : tone === "info" ? "sparkle" : "check";
  const actionBtn = action ? el("button", { type: "button", className: "toast-action" }, action.label) : null;
  const node = el(
    "div",
    { className: "toast" },
    el("div", { className: `toast-ico ${tone}` }, icon(iconName)),
    el("div", { className: "toast-text" }, el("strong", {}, title), message ? el("span", {}, message) : null),
    actionBtn
  );
  stack.appendChild(node);

  const remove = () => {
    node.classList.add("leaving");
    setTimeout(() => node.remove(), 220);
  };
  const timer = setTimeout(remove, 6000);
  if (actionBtn && action) {
    actionBtn.addEventListener("click", () => {
      clearTimeout(timer);
      remove();
      action.run();
    });
  }
  while (stack.children.length > 3) stack.firstElementChild.remove();
}
