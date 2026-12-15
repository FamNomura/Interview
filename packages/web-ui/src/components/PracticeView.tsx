import React from "react";
import {
  buildAiReviewPrompt,
  buildPlainCopyText,
  type EngineSnapshot,
  type FeatureFlags,
  type PracticeSettings,
} from "@interview-app/core";

interface Props {
  snapshot: EngineSnapshot;
  settings: PracticeSettings;
  flags: FeatureFlags;
  onUpdateSettings: (patch: Partial<PracticeSettings>) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSpeakQuestion: () => void;
  onSpeakAnswer: () => void;
  onSkipThinking: () => void;
  onCopyText: (text: string, label: string) => void;
}

export const PracticeView: React.FC<Props> = ({
  snapshot,
  settings,
  flags,
  onUpdateSettings,
  onStart,
  onPause,
  onResume,
  onStop,
  onPrev,
  onNext,
  onSpeakQuestion,
  onSpeakAnswer,
  onSkipThinking,
  onCopyText,
}) => {
  const item = snapshot.currentItem;
  const isPlaying =
    snapshot.phase === "SPEAKING_QUESTION" ||
    snapshot.phase === "THINKING" ||
    snapshot.phase === "SPEAKING_ANSWER";

  return (
    <div className="panel">
      {/* クイックトグル（ながら練習向け） */}
      <div className="row" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className={`toggle-chip ${settings.mode === "auto" ? "on" : ""}`}
          onClick={() =>
            onUpdateSettings({
              mode: settings.mode === "auto" ? "manual" : "auto",
            })
          }
        >
          {settings.mode === "auto" ? "自動進行 ON" : "手動モード"}
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.shuffle ? "on" : ""}`}
          onClick={() => onUpdateSettings({ shuffle: !settings.shuffle })}
        >
          シャッフル
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.loop ? "on" : ""}`}
          onClick={() => onUpdateSettings({ loop: !settings.loop })}
        >
          ループ
        </button>
        <button
          type="button"
          className={`toggle-chip ${settings.focusOnly ? "on" : ""}`}
          onClick={() => onUpdateSettings({ focusOnly: !settings.focusOnly })}
        >
          ★集中練習のみ
        </button>
      </div>

      {snapshot.notice && <div className="banner warn">{snapshot.notice}</div>}

      {snapshot.phase === "THINKING" && (
        <div className="thinking-badge">
          <span>シンキングタイム：残り {snapshot.remainingThinkingSec} 秒</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onSkipThinking}
          >
            スキップして回答へ
          </button>
        </div>
      )}

      {/* 質問カード */}
      <div className="card">
        <div className="card-label">
          <span>
            質問{" "}
            {snapshot.playlist.length > 0
              ? `${snapshot.currentIndex + 1} / ${snapshot.playlist.length}`
              : "0 / 0"}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onUpdateSettings({ hideQuestion: !settings.hideQuestion })
            }
          >
            {settings.hideQuestion ? "質問を表示" : "質問を隠す"}
          </button>
        </div>
        {!item ? (
          <div className="masked-box">再生できる質問がありません</div>
        ) : settings.hideQuestion ? (
          <div className="masked-box">耳だけで聞き取り中（非表示）</div>
        ) : (
          <p className="question-text">{item.question}</p>
        )}
      </div>

      {/* 回答カード（AI連携コピー対応） */}
      <div className="card">
        <div className="card-label">
          <span>自分の回答</span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() =>
              onUpdateSettings({ hideAnswer: !settings.hideAnswer })
            }
          >
            {settings.hideAnswer ? "回答を表示" : "回答を隠す"}
          </button>
        </div>
        {!item ? (
          <div className="masked-box">-</div>
        ) : settings.hideAnswer ? (
          <div className="masked-box">記憶で回答中（非表示）</div>
        ) : item.answer.trim() ? (
          <p className="answer-text">{item.answer}</p>
        ) : (
          <div className="masked-box">回答は登録されていません</div>
        )}

        {item && (
          <div className="row" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onCopyText(buildPlainCopyText(item), "質問と回答をコピーしました")
              }
            >
              通常コピー
            </button>
            {flags.allowAiCopy && (
              <button
                type="button"
                className="btn btn-sm btn-accent"
                onClick={() =>
                  onCopyText(
                    buildAiReviewPrompt(item),
                    "AI添削用プロンプト付きでコピーしました"
                  )
                }
              >
                AI添削用プロンプト付きコピー
              </button>
            )}
          </div>
        )}
      </div>

      {/* メイン操作ボタン */}
      <div className="controls-grid">
        <button
          type="button"
          className="btn"
          disabled={!snapshot.canPlay}
          onClick={onPrev}
        >
          ◀ 前へ
        </button>

        {isPlaying ? (
          <button type="button" className="btn btn-primary" onClick={onPause}>
            ⏸ 一時停止
          </button>
        ) : snapshot.phase === "PAUSED" ? (
          <button type="button" className="btn btn-primary" onClick={onResume}>
            ▶ 再開
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!snapshot.canPlay}
            onClick={onStart}
          >
            ▶ 再生
          </button>
        )}

        <button
          type="button"
          className="btn"
          disabled={!snapshot.canPlay}
          onClick={onNext}
        >
          次へ ▶
        </button>
      </div>

      {/* 手動補助・停止 */}
      <div className="controls-grid">
        <button
          type="button"
          className="btn btn-sm"
          disabled={!snapshot.canPlay}
          onClick={onSpeakQuestion}
        >
          質問を読む
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={!snapshot.canPlay}
          onClick={onSpeakAnswer}
        >
          回答を読む
        </button>
        <button
          type="button"
          className="btn btn-sm btn-danger"
          disabled={snapshot.phase === "IDLE"}
          onClick={onStop}
        >
          ■ 停止
        </button>
      </div>
    </div>
  );
};
