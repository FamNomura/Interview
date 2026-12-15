import type { StoragePort } from "@interview-app/core";

export class LocalStorageAdapter implements StoragePort {
  private readonly key: string;

  constructor(key = "wp_interview_practice_v1") {
    this.key = key;
  }

  load(): string | null {
    try {
      return window.localStorage.getItem(this.key);
    } catch {
      return null;
    }
  }

  save(serialized: string): void {
    try {
      window.localStorage.setItem(this.key, serialized);
    } catch {
      // プライベートブラウジング・容量超過時はメモリ動作を継続
    }
  }

  clear(): void {
    try {
      window.localStorage.removeItem(this.key);
    } catch {
      // no-op
    }
  }
}
