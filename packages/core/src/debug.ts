// === DEBUG LOG BLOCK: BEGIN ===
export const DEBUG = true;

export interface DebugLogEntry {
  timestamp: string;
  level: "INFO" | "WARN" | "ERROR";
  category: string;
  message: string;
  detail?: unknown;
}

export interface DebugLoggerPort {
  info(category: string, message: string, detail?: unknown): void;
  warn(category: string, message: string, detail?: unknown): void;
  error(category: string, message: string, detail?: unknown): void;
  getEntries(): readonly DebugLogEntry[];
  formatAsText(): string;
  buildFilename(now?: Date): string;
  clear(): void;
}

export class InMemoryDebugLogger implements DebugLoggerPort {
  private entries: DebugLogEntry[] = [];
  private readonly maxEntries: number;

  constructor(maxEntries = 1000) {
    this.maxEntries = maxEntries;
  }

  info(category: string, message: string, detail?: unknown): void {
    this.push("INFO", category, message, detail);
  }

  warn(category: string, message: string, detail?: unknown): void {
    this.push("WARN", category, message, detail);
  }

  error(category: string, message: string, detail?: unknown): void {
    this.push("ERROR", category, message, detail);
  }

  private push(
    level: DebugLogEntry["level"],
    category: string,
    message: string,
    detail?: unknown
  ): void {
    if (!DEBUG) return;
    const entry: DebugLogEntry = {
      timestamp: new Date().toISOString(),
      level,
      category,
      message,
      detail,
    };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
  }

  getEntries(): readonly DebugLogEntry[] {
    return this.entries;
  }

  formatAsText(): string {
    return this.entries
      .map((e) => {
        const detailStr =
          e.detail !== undefined ? ` | ${safeStringify(e.detail)}` : "";
        return `[${e.timestamp}] [${e.level}] [${e.category}] ${e.message}${detailStr}`;
      })
      .join("\n");
  }

  buildFilename(now = new Date()): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    const stamp = [
      now.getFullYear(),
      pad(now.getMonth() + 1),
      pad(now.getDate()),
      "_",
      pad(now.getHours()),
      pad(now.getMinutes()),
      pad(now.getSeconds()),
    ].join("");
    return `log/debug_log_${stamp}.txt`;
  }

  clear(): void {
    this.entries = [];
  }
}

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}
// === DEBUG LOG BLOCK: END ===
