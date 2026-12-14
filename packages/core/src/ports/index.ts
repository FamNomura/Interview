import type { AppPersistedData, SpeechSettings } from "../types/index.js";

export interface SpeechVoiceInfo {
  id: string;
  name: string;
  lang: string;
}

export interface SpeechSpeakOptions {
  rate: number;
  pitch: number;
  voiceId: string | null;
  onEnd: () => void;
  onError: (reason: string) => void;
}

export interface SpeechPort {
  isSupported(): boolean;
  getVoices(): SpeechVoiceInfo[];
  unlock(): void; // iOS Safari等の初回タップアンロック用
  speak(text: string, options: SpeechSpeakOptions): void;
  cancel(): void;
}

export type SoundCueType = "thinkingStart" | "thinkingEnd" | "complete";

export interface SoundCuePort {
  unlock(): void;
  play(type: SoundCueType): void;
}

export interface StoragePort {
  load(): string | null;
  save(serialized: string): void;
  clear(): void;
}

/**
 * フェーズ2（簡易録音・聞き返し）用の予約ポート。
 * フェーズ1では NoopAudioRecorder を接続する。
 */
export interface AudioRecorderPort {
  isSupported(): boolean;
  startRecording(questionId: string): Promise<void>;
  stopRecording(): Promise<string | null>; // 再生用Blob URL等を返す想定
  dispose(): void;
}

export class NoopAudioRecorder implements AudioRecorderPort {
  isSupported(): boolean {
    return false;
  }
  async startRecording(): Promise<void> {
    // Phase 2 hook
  }
  async stopRecording(): Promise<string | null> {
    return null;
  }
  dispose(): void {
    // no-op
  }
}

export interface TimerPort {
  setTimeout(fn: () => void, ms: number): number;
  clearTimeout(id: number): void;
  setInterval(fn: () => void, ms: number): number;
  clearInterval(id: number): void;
}

export const defaultTimerPort: TimerPort = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms) as unknown as number,
  clearTimeout: (id) => globalThis.clearTimeout(id),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms) as unknown as number,
  clearInterval: (id) => globalThis.clearInterval(id),
};

export interface PresetLoaderResult {
  data: AppPersistedData;
  recoveredFromError: boolean;
  errorMessage?: string;
}
