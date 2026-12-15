// === DEBUG LOG BLOCK: BEGIN ===
import { DEBUG, type DebugLoggerPort } from "@interview-app/core";

export function downloadDebugLog(logger: DebugLoggerPort): void {
  if (!DEBUG) return;
  const content = logger.formatAsText() || "(No log entries)";
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  // ブラウザDL時はスラッシュをアンダースコアに正規化しつつ指定命名に準拠
  a.download = logger.buildFilename().replace(/^log\//, "");
  a.href = url;
  a.click();
  URL.revokeObjectURL(url);
}
// === DEBUG LOG BLOCK: END ===
