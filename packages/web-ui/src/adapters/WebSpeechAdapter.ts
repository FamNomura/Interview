import type {
  DebugLoggerPort,
  SpeechPort,
  SpeechSpeakOptions,
  SpeechVoiceInfo,
} from "@interview-app/core";

export class WebSpeechAdapter implements SpeechPort {
  private unlocked = false;
  private readonly logger?: DebugLoggerPort;

  constructor(logger?: DebugLoggerPort) {
    this.logger = logger;
  }

  isSupported(): boolean {
    return (
      typeof window !== "undefined" &&
      "speechSynthesis" in window &&
      typeof SpeechSynthesisUtterance !== "undefined"
    );
  }

  getVoices(): SpeechVoiceInfo[] {
    if (!this.isSupported()) return [];
    const voices = window.speechSynthesis.getVoices();
    const jaVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("ja"));
    const list = jaVoices.length > 0 ? jaVoices : voices;
    return list.map((v) => ({
      id: v.voiceURI,
      name: `${v.name} (${v.lang})`,
      lang: v.lang,
    }));
  }

  /**
   * iOS Safari等の自動音声再生ブロック回避のため、
   * 初回のユーザー操作イベント内で無音発話を1回実行してアンロックする。
   */
  unlock(): void {
    if (this.unlocked || !this.isSupported()) return;
    try {
      const dummy = new SpeechSynthesisUtterance("");
      dummy.volume = 0;
      dummy.lang = "ja-JP";
      window.speechSynthesis.speak(dummy);
      this.unlocked = true;
      this.logger?.info("WebSpeechAdapter", "Audio unlocked");
    } catch (e) {
      this.logger?.warn("WebSpeechAdapter", "Unlock failed", String(e));
    }
  }

  speak(text: string, options: SpeechSpeakOptions): void {
    if (!this.isSupported()) {
      options.onError("not-supported");
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = "ja-JP";
      utterance.rate = Math.max(0.5, Math.min(2.0, options.rate));
      utterance.pitch = Math.max(0.5, Math.min(2.0, options.pitch));

      if (options.voiceId) {
        const matched = window.speechSynthesis
          .getVoices()
          .find((v) => v.voiceURI === options.voiceId);
        if (matched) utterance.voice = matched;
      }

      let settled = false;
      utterance.onend = () => {
        if (settled) return;
        settled = true;
        options.onEnd();
      };
      utterance.onerror = (event) => {
        if (settled) return;
        settled = true;
        // cancel() による意図的中断はエラー扱いしない
        if (event.error === "canceled" || event.error === "interrupted") {
          return;
        }
        this.logger?.warn("WebSpeechAdapter", "Utterance error", event.error);
        options.onError(event.error || "speech-error");
      };

      window.speechSynthesis.speak(utterance);
    } catch (e) {
      this.logger?.error("WebSpeechAdapter", "speak threw exception", String(e));
      options.onError("exception");
    }
  }

  cancel(): void {
    if (!this.isSupported()) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // no-op
    }
  }
}
