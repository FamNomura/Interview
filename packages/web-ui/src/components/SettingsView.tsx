import React from "react";
import type { PracticeSettings, SpeechVoiceInfo } from "@interview-app/core";

interface Props {
  settings: PracticeSettings;
  voices: SpeechVoiceInfo[];
  onUpdateSettings: (patch: Partial<PracticeSettings>) => void;
}

export const SettingsView: React.FC<Props> = ({
  settings,
  voices,
  onUpdateSettings,
}) => {
  return (
    <div className="panel">
      <div className="card">
        <div className="field">
          <label>
            シンキングタイム：{settings.thinkingSec === 0 ? "なし（0秒）" : `${settings.thinkingSec}秒`}
          </label>
          <input
            type="range"
            min={0}
            max={120}
            step={5}
            style={{ width: "100%" }}
            value={settings.thinkingSec}
            onChange={(e) =>
              onUpdateSettings({ thinkingSec: Number(e.target.value) })
            }
          />
        </div>

        <div className="field">
          <label>
            <input
              type="checkbox"
              checked={settings.soundCueEnabled}
              onChange={(e) =>
                onUpdateSettings({ soundCueEnabled: e.target.checked })
              }
            />{" "}
            合図音（ピッ／チーン）を鳴らす
          </label>
        </div>

        <div className="field">
          <label>読み上げ速度：{settings.speech.rate.toFixed(1)}倍</label>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            style={{ width: "100%" }}
            value={settings.speech.rate}
            onChange={(e) =>
              onUpdateSettings({
                speech: { ...settings.speech, rate: Number(e.target.value) },
              })
            }
          />
        </div>

        <div className="field">
          <label>声の高さ（ピッチ）：{settings.speech.pitch.toFixed(1)}</label>
          <input
            type="range"
            min={0.5}
            max={2.0}
            step={0.1}
            style={{ width: "100%" }}
            value={settings.speech.pitch}
            onChange={(e) =>
              onUpdateSettings({
                speech: { ...settings.speech, pitch: Number(e.target.value) },
              })
            }
          />
        </div>

        <div className="field">
          <label>音声の種類</label>
          <select
            className="select"
            value={settings.speech.voiceId ?? ""}
            onChange={(e) =>
              onUpdateSettings({
                speech: {
                  ...settings.speech,
                  voiceId: e.target.value || null,
                },
              })
            }
          >
            <option value="">ブラウザ標準（自動）</option>
            {voices.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
};
