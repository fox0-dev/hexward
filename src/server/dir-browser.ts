import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export interface DirectoryEntryInfo {
  name: string;
  fullPath: string;
  isProject: boolean;
}

export interface DirectoryListingPayload {
  currentPath: string;
  parentPath: string | null;
  drives: string[];
  shortcuts: Array<{ label: string; fullPath: string }>;
  dirs: DirectoryEntryInfo[];
}

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "$Recycle.Bin",
  "System Volume Information",
  "AppData",
]);

function detectAvailableDrives(): string[] {
  if (process.platform !== "win32") return ["/"];
  const letters = "CDEFGHIJKLMNOPQRSTUVWXYZ";
  const drives: string[] = [];
  for (const ch of letters) {
    const root = `${ch}:\\`;
    try {
      if (fs.existsSync(root)) drives.push(root);
    } catch {
      // Ignora unidade inacessivel
    }
  }
  return drives.length > 0 ? drives : ["C:\\"];
}

function hasProjectMarker(dirPath: string): boolean {
  const markers = ["package.json", ".git", "requirements.txt", "pyproject.toml", "Dockerfile", "tsconfig.json"];
  for (const m of markers) {
    try {
      if (fs.existsSync(path.join(dirPath, m))) return true;
    } catch {
      // Ignora pastas sem permissao de leitura
    }
  }
  return false;
}

function buildQuickShortcuts(cwd: string): Array<{ label: string; fullPath: string }> {
  const home = os.homedir();
  const candidates = [
    { label: "Pasta Inicial", fullPath: home },
    { label: "Downloads", fullPath: path.join(home, "Downloads") },
    { label: "Desktop", fullPath: path.join(home, "Desktop") },
    { label: "Documentos", fullPath: path.join(home, "Documents") },
    { label: "Diretório Atual", fullPath: cwd },
  ];

  const seen = new Set<string>();
  const valid: Array<{ label: string; fullPath: string }> = [];
  for (const item of candidates) {
    const resolved = path.resolve(item.fullPath);
    if (seen.has(resolved)) continue;
    try {
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        seen.add(resolved);
        valid.push({ label: item.label, fullPath: resolved });
      }
    } catch {
      // Ignora atalho inexistente
    }
  }
  return valid;
}

export function listLocalDirectories(requestedPath?: string): DirectoryListingPayload {
  const fallback = os.homedir() || process.cwd();
  const target = requestedPath && requestedPath.trim() ? path.resolve(requestedPath.trim()) : fallback;

  let currentPath = target;
  try {
    if (!fs.existsSync(currentPath) || !fs.statSync(currentPath).isDirectory()) {
      currentPath = fallback;
    }
  } catch {
    currentPath = fallback;
  }

  const parsedRoot = path.parse(currentPath).root;
  const parentCandidate = path.dirname(currentPath);
  const parentPath = currentPath === parsedRoot || parentCandidate === currentPath ? null : parentCandidate;

  const dirs: DirectoryEntryInfo[] = [];
  try {
    const entries = fs.readdirSync(currentPath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
      const fullPath = path.join(currentPath, entry.name);
      dirs.push({
        name: entry.name,
        fullPath,
        isProject: hasProjectMarker(fullPath),
      });
      if (dirs.length >= 110) break;
    }
  } catch {
    // Pasta protegida pelo sistema operacional
  }

  dirs.sort((a, b) => Number(b.isProject) - Number(a.isProject) || a.name.localeCompare(b.name));

  return {
    currentPath,
    parentPath,
    drives: detectAvailableDrives(),
    shortcuts: buildQuickShortcuts(process.cwd()),
    dirs,
  };
}
