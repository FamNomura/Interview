import type { SoundCuePort, SoundCueType } from "@interview-app/core";

export class WebAudioCueAdapter implements SoundCuePort {
  private ctx: AudioContext | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    return this.ctx;
  }

  unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  }

  play(type: SoundCueType): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    if (type === "thinkingStart") {
      // 軽快な「ピッ」
      this.beep(ctx, 880, now, 0.12, 0.15);
    } else if (type === "thinkingEnd") {
      // 終了の「ピピッ」
      this.beep(ctx, 1046.5, now, 0.1, 0.15);
      this.beep(ctx, 1318.5, now + 0.13, 0.18, 0.15);
    } else if (type === "complete") {
      // 完了の「チーン」（2音和音）
      this.beep(ctx, 783.99, now, 0.15, 0.12);
      this.beep(ctx, 1046.5, now + 0.15, 0.35, 0.15);
    }
  }

  private beep(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    gainLevel: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, startTime);
    gain.gain.setValueAtTime(gainLevel, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration);
  }
}
