import { useState } from 'react';
import { ChevronDown, ChevronUp, Play, Square, Volume2 } from 'lucide-react';
import { BASE_SPEED } from '../config/app.ts';
import {
  fetchTtsVoiceSample,
  type TtsVoiceItem,
  type TtsVoiceMode,
} from '../services/api.ts';
import {
  getCachedSampleAudio,
  putCachedSampleAudio,
} from '../services/audioIdbCache.ts';
import { playSampleAudioBytes, stopSampleAudio } from '../services/jingle.ts';
import { saveVoiceMappings } from '../services/store.ts';
import { recordTtsCallUsage } from '../services/ttsUsageStore.ts';
import { Button } from './ui/Button.tsx';
import { useToast } from './ui/Toast.tsx';

export interface VoicePickerProps {
  uid: string;
  voices: readonly TtsVoiceItem[];
  prebuiltVoices: readonly string[];
  selectedVoiceId: string;
  voiceMode?: TtsVoiceMode;
  voiceOverrides: Record<string, string>;
  disabled?: boolean;
  online: boolean;
  onSelectVoice: (voiceId: string) => void;
  onVoiceModeChange?: (nextMode: TtsVoiceMode) => void;
  onVoiceOverridesChange: (nextOverrides: Record<string, string>) => void;
}

const REGIONS: ReadonlyArray<'Sài Gòn' | 'Huế' | 'Miền Bắc'> = [
  'Sài Gòn',
  'Huế',
  'Miền Bắc',
];

export function VoicePicker({
  uid,
  voices,
  prebuiltVoices,
  selectedVoiceId,
  voiceMode = 'default',
  voiceOverrides,
  disabled,
  online,
  onSelectVoice,
  onVoiceModeChange,
  onVoiceOverridesChange,
}: VoicePickerProps) {
  const { showToast } = useToast();
  const [expanded, setExpanded] = useState(false);
  const [testingVoiceId, setTestingVoiceId] = useState<string | null>(null);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [savingMapId, setSavingMapId] = useState<string | null>(null);

  const selectedVoice =
    voices.find((v) => v.id === selectedVoiceId) ?? voices[0] ?? null;

  const getEffectivePrebuilt = (voice: TtsVoiceItem): string => {
    const ov = voiceOverrides[voice.id];
    return ov && prebuiltVoices.includes(ov) ? ov : voice.prebuiltVoice;
  };

  const getActiveModeForVoice = (voice: TtsVoiceItem): TtsVoiceMode => {
    if (
      voice.id === selectedVoice?.id &&
      voiceMode === 'alternate' &&
      voice.alternateDeliveryStyle
    ) {
      return 'alternate';
    }
    return 'default';
  };

  const handleOverrideChange = async (voice: TtsVoiceItem, nextPrebuilt: string) => {
    const nextMap = { ...voiceOverrides };
    if (nextPrebuilt === voice.prebuiltVoice) {
      delete nextMap[voice.id];
    } else {
      nextMap[voice.id] = nextPrebuilt;
    }
    onVoiceOverridesChange(nextMap);
    setSavingMapId(voice.id);
    try {
      await saveVoiceMappings(uid, nextMap);
      showToast(
        `Đã lưu ánh xạ giọng nền "${nextPrebuilt}" cho ${voice.label}.`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không lưu được ánh xạ giọng.',
        'error'
      );
    } finally {
      setSavingMapId(null);
    }
  };

  const handleSamplePlay = async (voice: TtsVoiceItem) => {
    if (testingVoiceId !== null) {
      return;
    }
    if (playingVoiceId === voice.id) {
      stopSampleAudio();
      setPlayingVoiceId(null);
      return;
    }

    const effectivePrebuilt = getEffectivePrebuilt(voice);
    const activeMode = getActiveModeForVoice(voice);
    const cacheKey = `voice_${voice.id}_${effectivePrebuilt}_${voice.styleVersion}_${activeMode}`;

    stopSampleAudio();
    setPlayingVoiceId(null);

    try {
      const cached = await getCachedSampleAudio(cacheKey);
      if (cached && cached.mp3Bytes.byteLength > 0) {
        setPlayingVoiceId(voice.id);
        await playSampleAudioBytes(cached.mp3Bytes, BASE_SPEED, () => {
          setPlayingVoiceId((curr) => (curr === voice.id ? null : curr));
        });
        return;
      }

      if (!online) {
        showToast('Đang ngoại tuyến, chưa tải được mẫu giọng mới.', 'warning');
        return;
      }

      setTestingVoiceId(voice.id);
      const res = await fetchTtsVoiceSample({
        voicePresetId: voice.id,
        voiceMode: activeMode,
        voiceOverrides,
      });

      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }

      if (!res.cacheHit) {
        void recordTtsCallUsage(res.keySlot);
      }
      if (res.usedSystemFallback) {
        showToast(
          'Key cá nhân không khả dụng với TTS, đang dùng key hệ thống.',
          'info'
        );
      }

      await putCachedSampleAudio(
        cacheKey,
        res.mp3Bytes,
        res.durationMs,
        voice.id,
        res.model
      ).catch(() => false);

      setPlayingVoiceId(voice.id);
      await playSampleAudioBytes(res.mp3Bytes, BASE_SPEED, () => {
        setPlayingVoiceId((curr) => (curr === voice.id ? null : curr));
      });
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không phát được mẫu nghe thử.',
        'error'
      );
      setPlayingVoiceId(null);
    } finally {
      setTestingVoiceId(null);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2.5">
        <label className="block flex-1">
          <span className="block text-xs font-semibold text-[#5A5A5A] mb-1">
            Giọng đọc Podcast ({voices.length || 10} giọng vùng miền)
          </span>
          <select
            value={selectedVoice?.id ?? selectedVoiceId}
            disabled={disabled || voices.length === 0}
            onChange={(e) => onSelectVoice(e.target.value)}
            aria-label="Chọn giọng đọc Podcast"
            className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[#999999]/60 bg-white text-sm text-[#1F1535] focus:outline-2 focus:outline-[#622599]"
          >
            {REGIONS.map((region) => {
              const items = voices.filter((v) => v.region === region);
              if (items.length === 0) return null;
              return (
                <optgroup key={region} label={region}>
                  {items.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} ({getEffectivePrebuilt(v)} · {v.verificationLabel})
                    </option>
                  ))}
                </optgroup>
              );
            })}
          </select>
        </label>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {selectedVoice ? (
            <Button
              variant="secondary"
              size="sm"
              loading={testingVoiceId === selectedVoice.id}
              disabled={
                disabled ||
                (testingVoiceId !== null && testingVoiceId !== selectedVoice.id)
              }
              onClick={() => void handleSamplePlay(selectedVoice)}
            >
              {playingVoiceId === selectedVoice.id ? (
                <>
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  Dừng thử
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Nghe thử giọng này
                </>
              )}
            </Button>
          ) : null}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
          >
            {expanded ? (
              <>
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                Thu gọn bảng giọng
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                Nghe thử &amp; gán giọng nền ({voices.length || 10})
              </>
            )}
          </Button>
        </div>
      </div>

      {selectedVoice ? (
        <div className="text-xs text-[#5A5A5A] space-y-1.5">
          <p>
            {selectedVoice.description} · Giọng nền:{' '}
            <strong className="text-[#1F1535]">
              {getEffectivePrebuilt(selectedVoice)}
            </strong>{' '}
            <span className="inline-block px-1.5 py-0.5 rounded bg-[#FFF8EB] border border-[#DD7500]/35 text-[11px] font-semibold text-[#1F1535]">
              {selectedVoice.verificationLabel}
            </span>
          </p>
          {selectedVoice.pitchTimbre ||
          selectedVoice.cadenceControlVi ||
          (selectedVoice.suggestedVoices && selectedVoice.suggestedVoices.length > 0) ? (
            <p className="text-[11px] text-[#5A5A5A] space-y-0.5">
              {selectedVoice.pitchTimbre ? (
                <span className="block">
                  Âm sắc:{' '}
                  <strong className="text-[#1F1535]">
                    {selectedVoice.pitchTimbre}
                  </strong>
                  {selectedVoice.suggestedVoices &&
                  selectedVoice.suggestedVoices.length > 0 ? (
                    <>
                      {' · '}Gợi ý nền:{' '}
                      <strong className="text-[#1F1535]">
                        {selectedVoice.suggestedVoices.join(' / ')}
                      </strong>
                    </>
                  ) : null}
                </span>
              ) : null}
              {selectedVoice.cadenceControlVi ? (
                <span className="block">
                  Điều tiết nhịp:{' '}
                  <span className="text-[#1F1535]">
                    {selectedVoice.cadenceControlVi}
                  </span>
                </span>
              ) : null}
            </p>
          ) : null}

          {selectedVoice.alternateDeliveryStyle && onVoiceModeChange ? (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <span className="text-[11px] font-semibold text-[#622599]">
                Sắc thái diễn xuất:
              </span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onVoiceModeChange('default')}
                className={`px-2.5 py-1 rounded-[8px] border text-[11px] font-medium cursor-pointer transition-colors ${
                  voiceMode !== 'alternate'
                    ? 'bg-[#622599] text-white border-[#622599]'
                    : 'bg-white text-[#1F1535] border-[#999999]/40 hover:border-[#622599]'
                }`}
              >
                {selectedVoice.defaultModeLabel ?? 'Mặc định'}
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onVoiceModeChange('alternate')}
                className={`px-2.5 py-1 rounded-[8px] border text-[11px] font-medium cursor-pointer transition-colors ${
                  voiceMode === 'alternate'
                    ? 'bg-[#622599] text-white border-[#622599]'
                    : 'bg-white text-[#1F1535] border-[#999999]/40 hover:border-[#622599]'
                }`}
              >
                {selectedVoice.alternateDeliveryStyle.label}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {expanded ? (
        <div className="p-3 rounded-[12px] border border-[#622599]/25 bg-[#F4EEF9]/65 space-y-3">
          <div className="text-xs text-[#5A5A5A] space-y-1">
            <p>
              Chọn giọng ưu thích, bấm <strong>Nghe thử</strong> (tối đa 1 lượt TTS cho câu mẫu 2 câu về Hướng đạo, tự lưu bộ nhớ trình duyệt — không tốn dung lượng đám mây), hoặc đổi <strong>giọng nền</strong> và lưu vào cấu hình cá nhân.
            </p>
            <p className="text-[11px] text-[#5A5A5A]">
              Hệ thống tách lớp <strong>Nhân dạng giọng (vi-VN)</strong> và <strong>Diễn xuất/kỷ luật thanh điệu</strong> trong <code className="font-mono">speechMetadata.style</code> (không dùng tham số <code className="font-mono">temperature</code>), đồng thời tự chia đoạn dài thành từng phần ≤ 450 token để tránh trôi giọng.
            </p>
          </div>

          {REGIONS.map((region) => {
            const groupVoices = voices.filter((v) => v.region === region);
            if (groupVoices.length === 0) return null;

            return (
              <div key={region} className="space-y-2">
                <p className="text-xs font-bold text-[#622599] uppercase tracking-wide">
                  {region} ({groupVoices.length})
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {groupVoices.map((voice) => {
                    const isSelected = voice.id === selectedVoice?.id;
                    const effectivePrebuilt = getEffectivePrebuilt(voice);
                    const isBusy = testingVoiceId === voice.id;
                    const isPlayingSample = playingVoiceId === voice.id;

                    return (
                      <div
                        key={voice.id}
                        className={`p-3 rounded-[10px] border transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-2.5 ${
                          isSelected
                            ? 'border-[#622599] bg-white shadow-xs'
                            : 'border-[#999999]/30 bg-white/90'
                        }`}
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={disabled}
                              onClick={() => onSelectVoice(voice.id)}
                              className="text-left font-semibold text-sm text-[#1F1535] hover:text-[#622599] cursor-pointer"
                            >
                              {isSelected ? '✓ ' : ''}
                              {voice.label}
                            </button>
                            <span className="px-2 py-0.5 rounded bg-[#FFF8EB] border border-[#DD7500]/35 text-[10px] font-semibold text-[#1F1535]">
                              {voice.verificationLabel}
                            </span>
                            {voice.allowExpressiveTags === false ? (
                              <span className="px-2 py-0.5 rounded bg-[#F4EEF9] border border-[#622599]/25 text-[10px] font-semibold text-[#622599]">
                                Chuẩn phát thanh · chặn luyến láy
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-[#5A5A5A]">
                            {voice.description}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5A5A5A] pt-0.5">
                            {voice.pitchTimbre ? (
                              <span>
                                Âm sắc:{' '}
                                <strong className="text-[#1F1535]">
                                  {voice.pitchTimbre}
                                </strong>
                              </span>
                            ) : null}
                            {voice.suggestedVoices &&
                            voice.suggestedVoices.length > 0 ? (
                              <span className="inline-flex flex-wrap items-center gap-1">
                                <span>Gợi ý nền:</span>
                                {voice.suggestedVoices.map((sv) => {
                                  const activeSv = effectivePrebuilt === sv;
                                  return (
                                    <button
                                      key={sv}
                                      type="button"
                                      disabled={
                                        disabled || !online || savingMapId === voice.id
                                      }
                                      onClick={() => void handleOverrideChange(voice, sv)}
                                      className={`px-1.5 py-0.5 rounded border text-[11px] font-medium cursor-pointer transition-colors ${
                                        activeSv
                                          ? 'bg-[#622599] text-white border-[#622599]'
                                          : 'bg-[#FAF8FC] text-[#1F1535] border-[#999999]/40 hover:border-[#622599]'
                                      }`}
                                    >
                                      {sv}
                                    </button>
                                  );
                                })}
                              </span>
                            ) : null}
                          </div>
                          {voice.inlineTagGuideVi ? (
                            <p className="text-[11px] text-[#5A5A5A]">
                              Thẻ đọc: <span className="text-[#1F1535]">{voice.inlineTagGuideVi}</span>
                            </p>
                          ) : null}
                          {voice.voiceDesignPrompt && voice.deliveryStylePrompt ? (
                            <details className="pt-0.5 text-[11px] text-[#5A5A5A]">
                              <summary className="cursor-pointer font-medium text-[#622599] hover:underline">
                                Chi tiết cấu hình Voice Design &amp; Style
                              </summary>
                              <div className="mt-1.5 p-2 rounded bg-[#FAF8FC] border border-[#999999]/25 space-y-1">
                                <p>
                                  <strong>Nhân dạng (vi-VN):</strong>{' '}
                                  <span className="font-mono text-[10px]">
                                    {voice.voiceDesignPrompt}
                                  </span>
                                </p>
                                <p>
                                  <strong>Diễn xuất (style):</strong>{' '}
                                  <span className="font-mono text-[10px]">
                                    {voice.deliveryStylePrompt}
                                  </span>
                                </p>
                                {voice.alternateDeliveryStyle ? (
                                  <p>
                                    <strong>Phong cách kép:</strong>{' '}
                                    <span className="text-[#622599] font-medium">
                                      {voice.defaultModeLabel ?? 'Mặc định'}
                                    </span>{' '}
                                    ↔{' '}
                                    <span className="text-[#622599] font-medium">
                                      {voice.alternateDeliveryStyle.label}
                                    </span>
                                  </p>
                                ) : null}
                                {voice.evidenceNoteVi ? (
                                  <p>
                                    <strong>Cơ sở đối chiếu:</strong> {voice.evidenceNoteVi}
                                  </p>
                                ) : null}
                              </div>
                            </details>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <label className="flex items-center gap-1.5 text-xs text-[#5A5A5A]">
                            <span>Nền:</span>
                            <select
                              value={effectivePrebuilt}
                              disabled={
                                disabled || !online || savingMapId === voice.id
                              }
                              onChange={(e) =>
                                void handleOverrideChange(voice, e.target.value)
                              }
                              aria-label={`Giọng nền cho ${voice.label}`}
                              className="min-h-[36px] px-2 py-1 rounded-[8px] border border-[#999999]/50 bg-white text-xs text-[#1F1535] focus:outline-2 focus:outline-[#622599]"
                            >
                              {prebuiltVoices.map((pb) => (
                                <option key={pb} value={pb}>
                                  {pb}
                                </option>
                              ))}
                            </select>
                          </label>

                          <Button
                            variant={isPlayingSample ? 'danger' : 'secondary'}
                            size="sm"
                            loading={isBusy}
                            disabled={
                              disabled ||
                              (testingVoiceId !== null && testingVoiceId !== voice.id)
                            }
                            onClick={() => void handleSamplePlay(voice)}
                          >
                            {isPlayingSample ? (
                              <>
                                <Square className="w-3.5 h-3.5" aria-hidden="true" />
                                Dừng
                              </>
                            ) : (
                              <>
                                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                                Nghe thử
                              </>
                            )}
                          </Button>

                          {!isSelected ? (
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={disabled}
                              onClick={() => onSelectVoice(voice.id)}
                            >
                              Chọn
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
