import { spawn } from "node:child_process";

export function openBrowserUrl(rawUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return;
  }

  const safeUrl = parsed.toString();

  try {
    let cmd = "xdg-open";
    let args = [safeUrl];

    if (process.platform === "win32") {
      cmd = "cmd.exe";
      args = ["/c", "start", "", safeUrl];
    } else if (process.platform === "darwin") {
      cmd = "open";
      args = [safeUrl];
    }

    const child = spawn(cmd, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", () => {});
    child.unref();
  } catch {
    // Ambientes sem interface grafica ignoram abertura automatica
  }
}
