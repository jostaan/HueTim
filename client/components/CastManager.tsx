import { useMemo } from 'react';
import { Users, Info, Sparkles, User, Volume2 } from 'lucide-react';
import type { CastOverrideSetting, ScriptDialogueAnalysis } from '../../shared/scriptDialogue.ts';
import type { TtsVoiceItem } from '../services/api.ts';

export interface CastManagerProps {
  analysis: ScriptDialogueAnalysis;
  voices: readonly TtsVoiceItem[];
  castOverrides: Record<string, CastOverrideSetting>;
  onCastOverrideChange: (
    speaker: string,
    voicePresetId: string,
    voiceMode?: 'default' | 'alternate'
  ) => void;
  disabled?: boolean;
}

export function CastManager({
  analysis,
  voices,
  castOverrides,
  onCastOverrideChange,
  disabled = false,
}: CastManagerProps) {
  const voiceMap = useMemo(() => {
    return new Map(voices.map((v) => [v.id, v]));
  }, [voices]);

  const hasNamedCast =
    analysis.isMultiSpeaker ||
    (analysis.cast.length === 1 &&
      analysis.cast[0].speaker !== 'Người dẫn chuyện');

  if (!hasNamedCast) {
    return null;
  }

  return (
    <div className="p-3.5 rounded-[12px] bg-[var(--bg-subtle)] border border-[#245C36]/25 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#245C36]/15 pb-2">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
          <h4 className="text-xs font-bold text-[var(--color-ink)] uppercase tracking-wide">
            Bảng phân vai nhân vật ({analysis.cast.length} nhân vật)
          </h4>
        </div>
        <span className="text-[11px] text-[var(--color-muted)]">
          AI cất giọng đúng nhân vật · <strong>Không đọc tên nhân vật</strong>
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {analysis.cast.map((member) => {
          const override = castOverrides[member.speaker];
          const activePresetId = override?.voicePresetId ?? member.voicePresetId;
          const activeMode = override?.voiceMode ?? member.voiceMode ?? 'default';
          const resolvedVoice = voiceMap.get(activePresetId);

          return (
            <div
              key={member.speaker}
              className="p-2.5 rounded-[10px] bg-[var(--bg-card)] border border-[var(--color-hairline)] flex flex-col justify-between gap-2 shadow-2xs"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-[var(--color-ink)] truncate inline-flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196] shrink-0" aria-hidden="true" />
                  <span className="truncate">{member.speaker}</span>
                </span>
                <span className="text-[10px] text-[var(--color-muted)] shrink-0">
                  {member.lineCount} câu thoại · ~{member.wordCount} từ
                </span>
              </div>

              <div className="space-y-1.5">
                <label className="block">
                  <span className="block text-[10px] font-semibold text-[var(--color-muted)] mb-0.5">
                    Gán giọng đọc:
                  </span>
                  <select
                    value={activePresetId}
                    disabled={disabled}
                    onChange={(e) =>
                      onCastOverrideChange(member.speaker, e.target.value, activeMode)
                    }
                    aria-label={`Giọng đọc cho nhân vật ${member.speaker}`}
                    className="w-full min-h-[34px] px-2 py-1 rounded-[8px] border border-[var(--color-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
                  >
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} ({v.region})
                      </option>
                    ))}
                  </select>
                </label>

                {resolvedVoice?.alternateDeliveryStyle ? (
                  <div className="flex items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] font-medium text-[#245C36] dark:text-[#7CD196]">
                      Sắc thái:
                    </span>
                    <select
                      value={activeMode}
                      disabled={disabled}
                      onChange={(e) =>
                        onCastOverrideChange(
                          member.speaker,
                          activePresetId,
                          e.target.value as 'default' | 'alternate'
                        )
                      }
                      aria-label={`Sắc thái diễn xuất cho ${member.speaker}`}
                      className="flex-1 min-h-[30px] px-1.5 py-0.5 rounded-[6px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[11px] text-[var(--color-ink)]"
                    >
                      <option value="default">
                        {resolvedVoice.defaultModeLabel ?? 'Mặc định'}
                      </option>
                      <option value="alternate">
                        {resolvedVoice.alternateDeliveryStyle.label}
                      </option>
                    </select>
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {analysis.unrecognizedNotes.length > 0 ? (
        <div className="flex items-start gap-1.5 p-2 rounded-[8px] bg-[#FDF3DF] dark:bg-[#3A2B14] border border-[#8A5200]/30 text-[11px] text-[#8A5200] dark:text-[#F0B85A]">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Phát hiện {analysis.unrecognizedNotes.length} chỉ dẫn sân khấu ngoài lề ({analysis.unrecognizedNotes.slice(0, 2).join(', ')}...). Hệ thống tự động loại bỏ để AI không đọc thành tiếng.
          </p>
        </div>
      ) : null}
    </div>
  );
}

export interface DialogueScriptPreviewProps {
  analysis: ScriptDialogueAnalysis;
  voices: readonly TtsVoiceItem[];
  castOverrides: Record<string, CastOverrideSetting>;
}

export function DialogueScriptPreview({
  analysis,
  voices,
  castOverrides,
}: DialogueScriptPreviewProps) {
  const voiceMap = useMemo(() => {
    return new Map(voices.map((v) => [v.id, v]));
  }, [voices]);

  const renderSpeechWithHighlightedTags = (speechText: string) => {
    const parts = speechText.split(/(<[^>]+>)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('<') && part.endsWith('>')) {
        return (
          <span
            key={`${idx}-${part}`}
            className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-[var(--bg-subtle)] border border-[#245C36]/35 text-[11px] font-semibold text-[#245C36] dark:text-[#7CD196] mx-0.5"
            title="Thẻ biểu cảm: Mô hình AI phát ra âm thanh tự nhiên, không đọc chữ"
          >
            <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
            {part}
          </span>
        );
      }
      return <span key={`${idx}-${part.slice(0, 8)}`}>{part}</span>;
    });
  };

  if (analysis.turns.length === 0) {
    return (
      <div className="p-4 text-center text-xs text-[var(--color-muted)]">
        Chưa có lượt thoại nào trong kịch bản. Hãy nhập theo định dạng: <code>Vân Sơn: Lời thoại &lt;chuckle&gt;...</code>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-[var(--color-muted)] px-1">
        <span>
          Tổng cộng: <strong>{analysis.turns.length}</strong> lượt thoại ·{' '}
          <strong>{analysis.cast.length}</strong> nhân vật
        </span>
        <span className="text-[11px] text-[#245C36] dark:text-[#7CD196]">
          ✓ Đã lọc bỏ toàn bộ tiền tố tên nhân vật và dấu hai chấm
        </span>
      </div>

      <div className="space-y-2.5">
        {analysis.turns.map((turn, idx) => {
          const override = castOverrides[turn.speaker];
          const activePresetId = override?.voicePresetId ?? turn.voicePresetId;
          const voice = voiceMap.get(activePresetId);
          const isNarrator = turn.speaker === 'Người dẫn chuyện';

          return (
            <div
              key={`${turn.id}-${idx}`}
              className={`p-3 rounded-[12px] border transition-colors ${
                isNarrator
                  ? 'bg-[var(--bg-subtle)] border-[var(--color-hairline)]'
                  : 'bg-[var(--bg-card)] border-[#245C36]/25 shadow-2xs'
              }`}
            >
              <div className="flex items-center justify-between gap-2 border-b border-[var(--color-hairline)] pb-1.5 mb-2 text-xs">
                <span className="font-bold text-[var(--color-ink)] inline-flex items-center gap-1">
                  <User className="w-3.5 h-3.5 text-[#245C36] dark:text-[#7CD196] shrink-0" aria-hidden="true" />
                  <span>{turn.speaker}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-[#245C36] dark:text-[#7CD196] font-medium bg-[var(--bg-subtle)] px-2 py-0.5 rounded-[6px]">
                  <Volume2 className="w-3 h-3" aria-hidden="true" />
                  {voice?.label ?? activePresetId} ({voice?.region ?? ''})
                </span>
              </div>

              <div className="text-sm text-[var(--color-ink)] leading-relaxed">
                {renderSpeechWithHighlightedTags(turn.speechText)}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
