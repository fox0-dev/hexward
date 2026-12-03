import fs from "node:fs";
import path from "node:path";

export interface ScannedFile {
  absPath: string;
  relPath: string;
  ext: string;
  language: string;
  sizeBytes: number;
  content: string;
  lines: string[];
}

const IGNORED_DIRS = new Set([
  ".git",
  ".svn",
  ".hg",
  "node_modules",
  "dist",
  "build",
  "out",
  ".next",
  ".nuxt",
  "coverage",
  "vendor",
  "__pycache__",
  ".venv",
  "venv",
  "target",
  ".tmp-clones",
]);

const BINARY_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".avif",
  ".mp4", ".webm", ".mov", ".mp3", ".wav", ".ogg",
  ".pdf", ".zip", ".tar", ".gz", ".7z", ".rar",
  ".exe", ".dll", ".so", ".dylib", ".bin", ".wasm",
  ".woff", ".woff2", ".ttf", ".eot", ".pyc", ".class", ".jar",
  ".sqlite", ".db", ".lockb",
]);

const LANGUAGE_MAP: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".py": "Python",
  ".sql": "SQL",
  ".sh": "Shell",
  ".bash": "Shell",
  ".ps1": "PowerShell",
  ".html": "HTML",
  ".htm": "HTML",
  ".css": "CSS",
  ".scss": "CSS",
  ".json": "JSON",
  ".yml": "YAML",
  ".yaml": "YAML",
  ".go": "Go",
  ".rs": "Rust",
  ".java": "Java",
  ".php": "PHP",
  ".rb": "Ruby",
  ".cs": "C#",
  ".c": "C/C++",
  ".cpp": "C/C++",
  ".h": "C/C++",
};

export function detectLanguage(filePath: string): string {
  const base = path.basename(filePath).toLowerCase();
  if (base === "dockerfile") return "Dockerfile";
  if (base.startsWith(".env")) return "Env";
  const ext = path.extname(base);
  return LANGUAGE_MAP[ext] || "Other";
}

function parseGitignoreSimple(rootDir: string): string[] {
  const giPath = path.join(rootDir, ".gitignore");
  if (!fs.existsSync(giPath)) return [];
  try {
    const raw = fs.readFileSync(giPath, "utf8");
    return raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#") && !l.startsWith("!"));
  } catch {
    return [];
  }
}

function matchesIgnoreEntry(relPosix: string, patterns: string[]): boolean {
  for (const raw of patterns) {
    const clean = raw.replace(/^\/+|\/+$/g, "");
    if (!clean || clean.startsWith(".env")) continue; // sempre inspeciona .env se existir no alvo
    if (clean.includes("*")) {
      const escaped = clean
        .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/\*/g, ".*");
      if (new RegExp(`(^|/)${escaped}($|/)`).test(relPosix)) return true;
    } else if (relPosix === clean || relPosix.startsWith(`${clean}/`)) {
      return true;
    }
  }
  return false;
}

function hasNullBytes(buf: Buffer): boolean {
  const sampleLen = Math.min(buf.length, 2048);
  for (let i = 0; i < sampleLen; i++) {
    if (buf[i] === 0) return true;
  }
  return false;
}

export function collectProjectFiles(
  rootDir: string,
  maxFileSizeBytes = 1_500_000,
  includeTests = true
): ScannedFile[] {
  const resolvedRoot = path.resolve(rootDir);
  if (!fs.existsSync(resolvedRoot)) {
    throw new Error(`Diretorio alvo nao encontrado: ${resolvedRoot}`);
  }

  const stat = fs.statSync(resolvedRoot);
  if (!stat.isDirectory()) {
    throw new Error(`O caminho informado nao e um diretorio: ${resolvedRoot}`);
  }

  const ignorePatterns = parseGitignoreSimple(resolvedRoot);
  const results: ScannedFile[] = [];

  function walk(currentDir: string): void {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;

      const full = path.resolve(currentDir, entry.name);
      // Garante confinamento estrito dentro da raiz analisada
      if (!full.startsWith(resolvedRoot + path.sep) && full !== resolvedRoot) {
        continue;
      }

      const relPosix = path.relative(resolvedRoot, full).split(path.sep).join("/");

      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        if (!includeTests && /^(test|tests|__tests__|fixtures)$/i.test(entry.name)) continue;
        if (matchesIgnoreEntry(relPosix, ignorePatterns)) continue;
        walk(full);
        continue;
      }

      if (!entry.isFile()) continue;

      const ext = path.extname(entry.name).toLowerCase();
      if (BINARY_EXTENSIONS.has(ext)) continue;
      if (entry.name === "package-lock.json" || entry.name === "yarn.lock" || entry.name === "pnpm-lock.yaml") {
        // Lockfiles sao lidos separadamente apenas pelo analisador de dependencias
        continue;
      }
      if (!includeTests && /\.(test|spec)\.[jt]sx?$/i.test(entry.name)) continue;
      if (matchesIgnoreEntry(relPosix, ignorePatterns)) continue;

      try {
        const fstat = fs.statSync(full);
        if (fstat.size === 0 || fstat.size > maxFileSizeBytes) continue;

        const buf = fs.readFileSync(full);
        if (hasNullBytes(buf)) continue;

        const content = buf.toString("utf8");
        const lines = content.split(/\r?\n/);

        results.push({
          absPath: full,
          relPath: relPosix,
          ext,
          language: detectLanguage(entry.name),
          sizeBytes: fstat.size,
          content,
          lines,
        });
      } catch {
        // Ignora arquivos sem permissao de leitura
      }
    }
  }

  walk(resolvedRoot);
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}
