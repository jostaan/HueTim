import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardCopy,
  Download,
  HardDrive,
  KeyRound,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Smartphone,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  ARTICLE_FONT_SIZES,
  AUDIO_CLOUD_MAX_MB,
  AUDIO_LOCAL_MAX_MB,
  DEFAULT_ARTICLE_FONT_SIZE,
  MAX_KEY_LABEL_LENGTH,
  MAX_PERSONAL_KEYS,
  STORAGE_KEYS,
  type ArticleFontSize,
} from '../config/app.ts';
import {
  clearAllCachedAudio,
  getLocalCacheSummary,
  requestPersistentStorage,
  type LocalCacheSummary,
} from '../services/audioIdbCache.ts';
import {
  AudioStore,
  type CloudAudioUsage,
  type StoredAudioMeta,
} from '../services/audioStore.ts';
import {
  loadTtsUsageForToday,
  subscribeTtsUsage,
  type TtsDailyUsageRecord,
  type TtsUsageSlotKey,
} from '../services/ttsUsageStore.ts';
import {
  checkPersonalKeySlot,
  fetchGenresMeta,
  fetchStylesMeta,
  type GenreMetaItem,
  type StyleMetaItem,
} from '../services/api.ts';
import {
  clearErrorLogs,
  formatErrorLogsForCopy,
  getErrorLogs,
  subscribeErrorLogs,
  type ErrorLogEntry,
} from '../services/errorLog.ts';
import {
  addPersonalKeySlot,
  loadKeyStore,
  maskPersonalKey,
  movePersonalKeySlot,
  removePersonalKeySlot,
  saveKeyStore,
  type KeyCheckStatus,
  type KeyStoreState,
} from '../services/keyStore.ts';
import {
  EMPTY_PROFILE,
  exportAllUserData,
  getUserProfile,
  saveUserProfile,
  type UserProfile,
} from '../services/store.ts';
import { Button } from '../components/ui/Button.tsx';
import { Card } from '../components/ui/Card.tsx';
import { Chip } from '../components/ui/Chip.tsx';
import { useOnlineStatus } from '../components/ui/OfflineBanner.tsx';
import { Skeleton } from '../components/ui/Skeleton.tsx';
import { useToast } from '../components/ui/Toast.tsx';

function readStoredFontSize(): ArticleFontSize {
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEYS.fontSize));
    if ((ARTICLE_FONT_SIZES as readonly number[]).includes(raw)) {
      return raw as ArticleFontSize;
    }
  } catch {
    // Ignore storage error
  }
  return DEFAULT_ARTICLE_FONT_SIZE;
}

function KeyStatusBadge({ status }: { status: KeyCheckStatus }) {
  if (status === 'valid') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#245C36] dark:text-[#7CD196]">
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Hợp lệ</span>
      </span>
    );
  }
  if (status === 'invalid') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B42A1B] dark:text-[#FF8A7A]">
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Lỗi key</span>
      </span>
    );
  }
  if (status === 'quota') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#8A5200] dark:text-[#F0B85A]">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Nghi hết hạn mức</span>
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B42A1B] dark:text-[#FF8A7A]">
        <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Lỗi kiểm tra</span>
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-[var(--color-muted)]">Chưa kiểm</span>
  );
}

export default function PersonalizationPage({ uid }: { uid: string }) {
  const { showToast } = useToast();
  const online = useOnlineStatus();

  const [profile, setProfile] = useState<UserProfile>(EMPTY_PROFILE);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileSaving, setProfileSaving] = useState(false);

  const [keyState, setKeyState] = useState<KeyStoreState>(() => loadKeyStore());
  const [newKeyLabel, setNewKeyLabel] = useState('');
  const [newKeyValue, setNewKeyValue] = useState('');
  const [checkingSlotId, setCheckingSlotId] = useState<string | null>(null);

  const [fontSize, setFontSize] = useState<ArticleFontSize>(() =>
    readStoredFontSize()
  );
  const [exporting, setExporting] = useState(false);

  const [errorLogs, setErrorLogs] = useState<ErrorLogEntry[]>(() =>
    getErrorLogs()
  );
  const [genres, setGenres] = useState<GenreMetaItem[]>([]);
  const [styles, setStyles] = useState<StyleMetaItem[]>([]);

  const [cloudUsage, setCloudUsage] = useState<CloudAudioUsage | null>(null);
  const [cloudMetas, setCloudMetas] = useState<StoredAudioMeta[]>([]);
  const [localCache, setLocalCache] = useState<LocalCacheSummary | null>(null);
  const [audioLoading, setAudioLoading] = useState(true);
  const [cleaningAudio, setCleaningAudio] = useState(false);
  const [ttsUsage, setTtsUsage] = useState<TtsDailyUsageRecord>(() =>
    loadTtsUsageForToday()
  );

  const refreshAudioStats = useCallback(async () => {
    setAudioLoading(true);
    try {
      const [usageRes, metasRes, localRes] = await Promise.all([
        AudioStore.usage(uid).catch(() => null),
        AudioStore.listMetas(uid).catch(() => []),
        getLocalCacheSummary().catch(() => null),
      ]);
      setCloudUsage(usageRes);
      setCloudMetas(metasRes);
      setLocalCache(localRes);
    } finally {
      setAudioLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    let active = true;
    setProfileLoading(true);
    getUserProfile(uid)
      .then((data) => {
        if (active) {
          setProfile(data);
        }
      })
      .catch((error) => {
        if (active) {
          showToast(
            error instanceof Error ? error.message : 'Không tải được hồ sơ.',
            'error'
          );
        }
      })
      .finally(() => {
        if (active) {
          setProfileLoading(false);
        }
      });

    fetchGenresMeta()
      .then((items) => {
        if (active) setGenres(items);
      })
      .catch(() => {});

    fetchStylesMeta()
      .then((items) => {
        if (active) setStyles(items);
      })
      .catch(() => {});

    AudioStore.cleanupExpiredPartials(uid)
      .then((removedCount) => {
        if (active && removedCount > 0) {
          showToast(
            `Đã tự động dọn ${removedCount} bản âm thanh dở quá 7 ngày.`,
            'info'
          );
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) {
          void refreshAudioStats();
        }
      });

    return () => {
      active = false;
    };
  }, [uid, showToast, refreshAudioStats]);

  useEffect(() => {
    return subscribeErrorLogs(() => {
      setErrorLogs(getErrorLogs());
    });
  }, []);

  useEffect(() => {
    return subscribeTtsUsage(() => {
      setTtsUsage(loadTtsUsageForToday());
    });
  }, []);

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setProfileSaving(true);
    try {
      await saveUserProfile(uid, profile);
      showToast('Đã lưu hồ sơ tác giả.', 'success');
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Không lưu được hồ sơ.',
        'error'
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const commitKeyState = (next: KeyStoreState) => {
    const saved = saveKeyStore(next);
    setKeyState(saved);
  };

  const handleAddKey = (event: FormEvent) => {
    event.preventDefault();
    const res = addPersonalKeySlot(keyState, newKeyLabel, newKeyValue);
    if (res.error) {
      showToast(res.error, 'warning');
      return;
    }
    commitKeyState(res.state);
    setNewKeyLabel('');
    setNewKeyValue('');
    showToast('Đã thêm key cá nhân vào thiết bị.', 'success');
  };

  const handleMoveKey = (index: number, direction: -1 | 1) => {
    commitKeyState(movePersonalKeySlot(keyState, index, direction));
  };

  const handleRemoveKey = (index: number) => {
    commitKeyState(removePersonalKeySlot(keyState, index));
    showToast('Đã xóa key khỏi thiết bị.', 'info');
  };

  const handleToggleFallback = (checked: boolean) => {
    commitKeyState({
      ...keyState,
      allowSystemFallback: checked,
    });
  };

  const handleCheckKey = async (index: number) => {
    const slot = keyState.slots[index];
    if (!slot || !online) {
      return;
    }
    setCheckingSlotId(slot.id);
    try {
      const result = await checkPersonalKeySlot(index);
      const nextSlots = keyState.slots.map((item, idx) =>
        idx === index
          ? {
              ...item,
              status: result.status,
              statusMessage: result.message,
              lastCheckedAt: new Date().toISOString(),
            }
          : item
      );
      commitKeyState({ ...keyState, slots: nextSlots });
      showToast(
        result.message,
        result.status === 'valid'
          ? 'success'
          : result.status === 'quota'
            ? 'warning'
            : 'error'
      );
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Không kiểm tra được key.';
      showToast(msg, 'error');
    } finally {
      setCheckingSlotId(null);
    }
  };

  const stepFontSize = (delta: -1 | 1) => {
    const idx = ARTICLE_FONT_SIZES.indexOf(fontSize);
    const nextIdx = Math.min(
      ARTICLE_FONT_SIZES.length - 1,
      Math.max(0, idx + delta)
    );
    const next = ARTICLE_FONT_SIZES[nextIdx];
    setFontSize(next);
    try {
      localStorage.setItem(STORAGE_KEYS.fontSize, String(next));
    } catch {
      // Ignore
    }
  };

  const handleExportJson = async () => {
    setExporting(true);
    try {
      const payload = await exportAllUserData(uid);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      const dateStr = new Date().toISOString().slice(0, 10);
      anchor.download = `hue-tim-du-lieu-${dateStr}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      showToast('Đã tải tệp sao lưu JSON.', 'success');
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Không xuất được dữ liệu.',
        'error'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleCopyErrorLog = async () => {
    try {
      await navigator.clipboard.writeText(formatErrorLogsForCopy());
      showToast('Đã sao chép nhật ký lỗi.', 'success');
    } catch {
      showToast('Không thể sao chép nhật ký lỗi.', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="mb-2">
        <h1 className="font-article-title text-[26px] font-bold text-[var(--color-ink)] leading-tight">Cá nhân hóa</h1>
        <p className="text-sm text-[var(--color-muted)] mt-1">
          Thiết lập hồ sơ người viết, nhóm API key dự phòng trên thiết bị và
          sao lưu dữ liệu.
        </p>
      </div>

      <Card
        title="Hồ sơ tác giả"
        subtitle="Chỉ những trường đã điền mới được đưa vào ngữ cảnh khi soạn bài hoặc làm podcast."
      >
        {profileLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : (
          <form onSubmit={handleSaveProfile} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
                  Bút danh (dùng khi ký cuối bài)
                </span>
                <input
                  type="text"
                  maxLength={120}
                  value={profile.penName}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, penName: e.target.value }))
                  }
                  placeholder="Ví dụ: Sóc Nâu"
                  className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
                />
              </label>

              <label className="block">
                <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
                  Đơn vị Hướng đạo (Liên đoàn / Đạo / Châu)
                </span>
                <input
                  type="text"
                  maxLength={200}
                  value={profile.unit}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, unit: e.target.value }))
                  }
                  placeholder="Ví dụ: Liên đoàn Non Nước"
                  className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
                />
              </label>

              <label className="block">
                <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
                  Vai trò / Chức vụ (định vị giọng văn)
                </span>
                <input
                  type="text"
                  maxLength={200}
                  value={profile.role}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, role: e.target.value }))
                  }
                  placeholder="Ví dụ: Thiếu trưởng / Phụ trách truyền thông"
                  className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
                />
              </label>

              <label className="block">
                <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
                  Góc nhìn
                </span>
                <input
                  type="text"
                  maxLength={500}
                  value={profile.viewpoint}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, viewpoint: e.target.value }))
                  }
                  placeholder="Ví dụ: Đồng hành cùng đoàn sinh từ thực tế đất trại"
                  className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
                />
              </label>
            </div>

            <label className="block">
              <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
                Đối tượng độc giả chính (điều chỉnh độ khó)
              </span>
              <input
                type="text"
                maxLength={500}
                value={profile.audience}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, audience: e.target.value }))
                }
                placeholder="Ví dụ: Phụ huynh, Thiếu sinh và Huynh trưởng trong đơn vị"
                className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
              />
            </label>

            <label className="block">
              <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
                Mục đích truyền thông
              </span>
              <input
                type="text"
                maxLength={500}
                value={profile.purpose}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, purpose: e.target.value }))
                }
                placeholder="Ví dụ: Kết nối phụ huynh và ghi nhận trưởng thành của đoàn sinh"
                className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
              />
            </label>

            <label className="block">
              <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
                Thiên hướng diễn đạt
              </span>
              <textarea
                rows={2}
                maxLength={500}
                value={profile.tone}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, tone: e.target.value }))
                }
                placeholder="Ví dụ: Mộc mạc, câu ngắn gọn, ưu tiên chi tiết thật"
                className="w-full px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
              />
            </label>

            <div className="pt-1 flex justify-end">
              <Button
                type="submit"
                variant="primary"
                loading={profileSaving}
                disabled={!online}
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                Lưu hồ sơ
              </Button>
            </div>
          </form>
        )}
      </Card>

      <Card
        title="Nhóm key Gemini dự phòng (tối đa 5 key)"
        subtitle="Key chỉ lưu cục bộ trong trình duyệt của thiết bị này, không đồng bộ lên máy chủ hay Firestore."
      >
        <div className="p-3 rounded-[12px] bg-[var(--bg-subtle)] text-sm text-[var(--color-ink)] leading-relaxed mb-4">
          Hạn mức tính theo project Google Cloud, không theo key. Hai key cùng
          project dùng chung hạn mức. Hãy tạo mỗi key ở một project khác nhau
          (AI Studio → Get API key → Create API key in new project).
        </div>

        <div className="space-y-2.5 mb-4">
          {keyState.slots.length === 0 ? (
            <p className="text-sm text-[var(--color-muted)] py-2">
              Chưa có key cá nhân nào. Khi để trống, ứng dụng sẽ dùng key hệ
              thống (nếu máy chủ đã cấu hình).
            </p>
          ) : (
            keyState.slots.map((slot, index) => (
              <div
                key={slot.id}
                className="p-3 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#245C36] dark:text-[#7CD196] tabular-nums">
                      #{index + 1}
                    </span>
                    <span className="text-sm font-semibold text-[var(--color-ink)] truncate">
                      {slot.label}
                    </span>
                    <code className="text-xs text-[var(--color-muted)] font-mono">
                      {maskPersonalKey(slot.key)}
                    </code>
                    <KeyStatusBadge status={slot.status} />
                  </div>
                  {slot.statusMessage ? (
                    <p className="text-xs text-[var(--color-muted)] mt-1">
                      {slot.statusMessage}
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleMoveKey(index, -1)}
                    disabled={index === 0}
                    aria-label={`Đưa ${slot.label} lên ưu tiên`}
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleMoveKey(index, 1)}
                    disabled={index === keyState.slots.length - 1}
                    aria-label={`Đưa ${slot.label} xuống`}
                  >
                    <ArrowDown className="w-4 h-4" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={checkingSlotId === slot.id}
                    disabled={!online}
                    onClick={() => handleCheckKey(index)}
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    Kiểm tra
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handleRemoveKey(index)}
                    aria-label={`Xóa ${slot.label}`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    Xóa
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleAddKey} className="space-y-3 pt-2 border-t border-[var(--color-hairline)]">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="block">
              <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
                Nhãn key (≤ {MAX_KEY_LABEL_LENGTH} ký tự)
              </span>
              <input
                type="text"
                maxLength={MAX_KEY_LABEL_LENGTH}
                value={newKeyLabel}
                onChange={(e) => setNewKeyLabel(e.target.value)}
                placeholder="Ví dụ: Dự án A"
                className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
              />
            </label>

            <label className="block md:col-span-2">
              <span className="block text-sm font-medium text-[var(--color-ink)] mb-1">
                Gemini API Key
              </span>
              <input
                type="password"
                autoComplete="off"
                value={newKeyValue}
                onChange={(e) => setNewKeyValue(e.target.value)}
                placeholder="Dán API key từ Google AI Studio"
                className="w-full min-h-[44px] px-3 py-2 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--bg-card)] text-[var(--color-ink)] focus:outline-2 focus:outline-[#245C36]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2.5 min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={keyState.allowSystemFallback}
                onChange={(e) => handleToggleFallback(e.target.checked)}
                className="w-5 h-5 accent-[#245C36]"
              />
              <span className="text-sm text-[var(--color-ink)]">
                Dùng key hệ thống khi mọi key cá nhân hết hạn mức
              </span>
            </label>

            <Button
              type="submit"
              variant="primary"
              disabled={keyState.slots.length >= MAX_PERSONAL_KEYS}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              {keyState.slots.length >= MAX_PERSONAL_KEYS
                ? 'Đã đủ 5/5 key'
                : 'Thêm key'}
            </Button>
          </div>
        </form>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card
          title="Cỡ chữ đọc bài"
          subtitle="Áp dụng cho nội dung bài viết và kịch bản podcast."
        >
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => stepFontSize(-1)}
                disabled={fontSize === ARTICLE_FONT_SIZES[0]}
                aria-label="Giảm cỡ chữ"
              >
                A−
              </Button>
              <span className="text-sm font-semibold tabular-nums px-2">
                {fontSize} px
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => stepFontSize(1)}
                disabled={
                  fontSize === ARTICLE_FONT_SIZES[ARTICLE_FONT_SIZES.length - 1]
                }
                aria-label="Tăng cỡ chữ"
              >
                A+
              </Button>
            </div>
          </div>
          <p
            style={{ fontSize: `${fontSize}px` }}
            className="article-body text-[var(--color-ink)] p-3 rounded-[10px] bg-[var(--bg-subtle)]"
          >
            Sáng Chủ nhật, hơn 60 đoàn sinh kéo nhau ra bãi cỏ ven sông dựng
            lều và chuẩn bị trò chơi lớn.
          </p>
        </Card>

        <Card
          title="Sao lưu & xuất dữ liệu"
          subtitle="Tải toàn bộ bài viết, ý tưởng, thuật ngữ và hồ sơ dạng JSON (không gồm âm thanh)."
        >
          <p className="text-sm text-[var(--color-muted)] mb-4">
            Dữ liệu chỉ được đọc từ Firestore khi bạn bấm nút xuất bên dưới để
            tiết kiệm hạn mức đọc hằng ngày.
          </p>
          <Button
            variant="secondary"
            loading={exporting}
            disabled={!online}
            onClick={handleExportJson}
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Xuất dữ liệu (JSON)
          </Button>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card
          title="Dung lượng và hạn mức"
          subtitle="Theo dõi kho âm thanh đám mây (trần 600 MB), bộ nhớ trên máy (200 MB) và số lượt gọi TTS theo từng key."
        >
          {audioLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <div className="space-y-4 text-sm text-[var(--color-ink)]">
              {/* Cloud Firestore Audio Usage */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                    Kho âm thanh đám mây (Firestore)
                  </span>
                  <span className="tabular-nums font-semibold">
                    {((cloudUsage?.audioBytes ?? 0) / (1024 * 1024)).toFixed(2)} / {AUDIO_CLOUD_MAX_MB} MB
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      cloudUsage?.nearLimit ? 'bg-[#8A5200]' : 'bg-[#245C36] dark:bg-[#3A8C55]'
                    }`}
                    style={{ width: `${Math.min(100, cloudUsage?.percent ?? 0)}%` }}
                  />
                </div>
                {cloudUsage?.nearLimit ? (
                  <p className="text-xs text-[#8A5200] dark:text-[#F0B85A] bg-[#FDF3DF] dark:bg-[#3A2B14] px-2.5 py-2 rounded-[10px]">
                    Kho âm thanh đã dùng {cloudUsage.percent}% dung lượng ({'>'}= 80%). Hãy xóa bớt bản cũ hoặc bản dở để tránh chạm trần 600 MB.
                  </p>
                ) : null}

                {cloudMetas.length > 0 ? (
                  <div className="pt-1 space-y-1.5 max-h-36 overflow-y-auto">
                    {cloudMetas.map((m) => (
                      <div
                        key={m.audioId}
                        className="px-2.5 py-1.5 rounded-[10px] bg-[var(--bg-subtle)] flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-[var(--color-ink)]">
                            {m.audioId.slice(0, 8)}
                          </span>{' '}
                          <span className="text-[var(--color-muted)]">
                            • {m.segments.length}/{m.segmentsTotal} đoạn •{' '}
                            {(m.totalBytes / 1024).toFixed(0)} KB
                            {m.status === 'partial' ? ' (dở)' : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={cleaningAudio || !online}
                          onClick={async () => {
                            setCleaningAudio(true);
                            try {
                              await AudioStore.deleteAudio(uid, m.audioId);
                              await refreshAudioStats();
                              showToast('Đã xóa bản âm thanh trên đám mây.', 'info');
                            } catch (err) {
                              showToast(
                                err instanceof Error ? err.message : 'Không xóa được bản âm thanh.',
                                'error'
                              );
                            } finally {
                              setCleaningAudio(false);
                            }
                          }}
                          aria-label={`Xóa bản âm thanh ${m.audioId}`}
                          className="text-xs font-semibold text-[#B42A1B] dark:text-[#FF8A7A] px-2 py-1 rounded hover:bg-[var(--bg-card)] cursor-pointer"
                        >
                          Xóa
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--color-muted)]">
                    Chưa có tệp âm thanh nào lưu trên đám mây.
                  </p>
                )}
              </div>

              {/* Local IndexedDB Cache */}
              <div className="pt-3 border-t border-[var(--color-hairline)] space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold flex items-center gap-1.5">
                    <HardDrive className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
                    Bộ nhớ âm thanh trên máy ({localCache?.count ?? 0} bản)
                  </span>
                  <span className="tabular-nums font-semibold">
                    {((localCache?.totalBytes ?? 0) / (1024 * 1024)).toFixed(2)} / {AUDIO_LOCAL_MAX_MB} MB
                  </span>
                </div>
                {localCache?.estimateUsageBytes !== null &&
                localCache?.estimateQuotaBytes !== null &&
                localCache ? (
                  <p className="text-xs text-[var(--color-muted)] tabular-nums">
                    Ước tính trình duyệt:{' '}
                    {(localCache.estimateUsageBytes / (1024 * 1024)).toFixed(1)} MB /{' '}
                    {(localCache.estimateQuotaBytes / (1024 * 1024)).toFixed(0)} MB
                    {localCache.persisted ? ' (đã bật lưu bền)' : ''}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={cleaningAudio || (localCache?.count ?? 0) === 0}
                    onClick={async () => {
                      setCleaningAudio(true);
                      try {
                        await clearAllCachedAudio();
                        await refreshAudioStats();
                        showToast('Đã xóa bộ nhớ âm thanh trên thiết bị.', 'info');
                      } finally {
                        setCleaningAudio(false);
                      }
                    }}
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Xóa bộ nhớ âm thanh trên máy
                  </Button>
                  {localCache?.persisted !== true ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        const ok = await requestPersistentStorage();
                        await refreshAudioStats();
                        showToast(
                          ok
                            ? 'Trình duyệt đã bật lưu trữ bền cho bộ nhớ trên máy.'
                            : 'Trình duyệt chưa cấp quyền lưu bền tự động.',
                          ok ? 'success' : 'info'
                        );
                      }}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      Giữ dữ liệu trên máy
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Per-Key PT-day TTS Counter */}
              <div className="pt-3 border-t border-[var(--color-hairline)] space-y-2">
                <p className="text-xs font-semibold text-[var(--color-ink)]">
                  Lượt gọi TTS hôm nay ({ttsUsage.ptDate}, giờ Thái Bình Dương)
                </p>
                <div className="flex flex-wrap gap-2 text-xs">
                  {keyState.slots.map((slot, idx) => {
                    const keyId = `slot_${idx + 1}` as TtsUsageSlotKey;
                    const count = ttsUsage.counts[keyId] ?? 0;
                    return (
                      <span
                        key={slot.id}
                        className="px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] text-[var(--color-ink)] tabular-nums"
                      >
                        Key #{idx + 1} ({slot.label}): <strong>{count}</strong> lượt
                      </span>
                    );
                  })}
                  <span className="px-2.5 py-1 rounded-full bg-[var(--bg-subtle)] text-[var(--color-ink)] tabular-nums">
                    Key hệ thống: <strong>{ttsUsage.counts.sys ?? 0}</strong> lượt
                  </span>
                </div>
                <p className="text-[11px] text-[var(--color-muted)]">
                  Số liệu ước tính theo máy này; hạn mức thực tế tính theo project Google Cloud và đặt lại lúc nửa đêm giờ Thái Bình Dương.
                </p>
              </div>
            </div>
          )}
        </Card>

        <Card
          title="Nhật ký lỗi"
          subtitle={`Lưu tối đa 50 lỗi gần nhất trên thiết bị (đã che API key và nội dung bài). Hiện có ${errorLogs.length} mục.`}
        >
          <div className="flex flex-wrap gap-2 mb-3">
            <Button variant="secondary" size="sm" onClick={handleCopyErrorLog}>
              <ClipboardCopy className="w-4 h-4" aria-hidden="true" />
              Sao chép nhật ký lỗi
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={errorLogs.length === 0}
              onClick={() => {
                clearErrorLogs();
                showToast('Đã xóa nhật ký lỗi.', 'info');
              }}
            >
              Xóa nhật ký
            </Button>
          </div>

          {errorLogs.length > 0 ? (
            <div className="max-h-36 overflow-y-auto rounded-[10px] bg-[var(--bg-subtle)] p-2.5 text-xs font-mono text-[var(--color-ink)] space-y-1">
              {errorLogs
                .slice(-5)
                .reverse()
                .map((entry, idx) => (
                  <div key={`${entry.at}-${idx}`} className="break-words">
                    [{entry.code}] {entry.message}
                  </div>
                ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--color-muted)]">
              Chưa ghi nhận lỗi nào trên thiết bị này.
            </p>
          )}
        </Card>
      </div>

      <Card
        title="Cài vào màn hình chính"
        subtitle="Mở nhanh Tòa soạn HUỆ TÍM như ứng dụng độc lập trên điện thoại."
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-[var(--color-ink)]">
          <div className="p-3 rounded-[10px] bg-[var(--bg-subtle)]">
            <p className="font-semibold flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
              <span>iPhone / iPad (Safari)</span>
            </p>
            <p className="text-[var(--color-muted)] mt-1">
              Mở bằng Safari → bấm nút <strong>Chia sẻ</strong> (ô vuông có mũi
              tên lên) → chọn <strong>Thêm vào MH chính</strong>.
            </p>
          </div>
          <div className="p-3 rounded-[10px] bg-[var(--bg-subtle)]">
            <p className="font-semibold flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
              <span>Android (Chrome)</span>
            </p>
            <p className="text-[var(--color-muted)] mt-1">
              Mở bằng Chrome → bấm biểu tượng <strong>⋮</strong> (góc trên bên
              phải) → chọn <strong>Cài đặt ứng dụng</strong> hoặc{' '}
              <strong>Thêm vào màn hình chính</strong>.
            </p>
          </div>
        </div>
      </Card>

      {genres.length > 0 || styles.length > 0 ? (
        <Card
          title="Danh mục thể loại & giọng điệu hệ thống"
          subtitle={`Nạp từ nguồn duy nhất phía máy chủ: ${genres.length} thể loại, ${styles.length} giọng điệu.`}
        >
          <div className="space-y-3">
            <div>
              <p className="text-xs font-semibold text-[var(--color-muted)] mb-2">
                Thể loại ({genres.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {genres.map((g) => (
                  <Chip key={g.id} label={g.name} colorIndex={g.colorIndex} />
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-semibold text-[var(--color-muted)] mb-2">
                Giọng điệu ({styles.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {styles.map((s) => (
                  <Chip key={s.id} label={s.name} colorIndex={s.colorIndex} />
                ))}
              </div>
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
