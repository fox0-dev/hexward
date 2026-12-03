import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const GITHUB_REPO_RE =
  /^https:\/\/github\.com\/([A-Za-z0-9_.-]{1,60})\/([A-Za-z0-9_.-]{1,100}?)(?:\.git)?\/?$/;

export interface ClonedRepoHandle {
  localPath: string;
  repoLabel: string;
  cleanup: () => void;
}

export function parseGitHubRepoUrl(input: string): { cleanUrl: string; label: string } | null {
  const trimmed = input.trim();
  const match = GITHUB_REPO_RE.exec(trimmed);
  if (!match) return null;

  const owner = match[1];
  const repo = match[2];
  if (owner.includes("..") || repo.includes("..")) return null;

  return {
    cleanUrl: `https://github.com/${owner}/${repo}.git`,
    label: `${owner}/${repo}`,
  };
}

export function cloneGitHubRepoShallow(rawUrl: string): Promise<ClonedRepoHandle> {
  const parsed = parseGitHubRepoUrl(rawUrl);
  if (!parsed) {
    return Promise.reject(
      new Error("URL invalida. Informe um repositorio publico no formato https://github.com/usuario/repositorio")
    );
  }

  const tempBase = path.join(os.tmpdir(), "hexward-clones");
  fs.mkdirSync(tempBase, { recursive: true });
  const targetDir = path.join(tempBase, `repo-${crypto.randomBytes(6).toString("hex")}`);

  return new Promise((resolve, reject) => {
    execFile(
      "git",
      [
        "-c", "core.symlinks=false",
        "-c", "protocol.file.allow=never",
        "clone",
        "--depth", "1",
        "--single-branch",
        "--no-tags",
        parsed.cleanUrl,
        targetDir,
      ],
      { timeout: 30_000, windowsHide: true },
      (err) => {
        if (err) {
          try {
            fs.rmSync(targetDir, { recursive: true, force: true });
          } catch {
            // Ignora falha na limpeza de tentativa abortada
          }
          reject(new Error(`Falha ao clonar '${parsed.label}': verifique se o repositorio e publico e se o Git esta instalado.`));
          return;
        }

        resolve({
          localPath: targetDir,
          repoLabel: parsed.label,
          cleanup: () => {
            try {
              fs.rmSync(targetDir, { recursive: true, force: true });
            } catch {
              // Ignora lock temporario do sistema operacional
            }
          },
        });
      }
    );
  });
}
