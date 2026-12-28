import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Headphones,
  Loader2,
  PenLine,
  Share2,
  Trash2,
  Upload,
} from 'lucide-react';
import { formatDateVi } from '../../shared/vi.ts';
import { deleteCachedAudio, getCachedAudio } from '../services/audioIdbCache.ts';
import { AudioStore } from '../services/audioStore.ts';
import {
  closeAndFreeGlobalPlayer,
  useGlobalPlayerState,
} from '../services/globalPlayer.ts';
import { downloadMp3Bytes, mergeMp3Segments } from '../services/segmentedPlayer.ts';
import {
  deleteContentDoc,
  unlinkContentPodcast,
  type ContentDoc,
  type ContentPodcastMeta,
  type UserProfile,
} from '../services/store.ts';
import { isContentAudioStale } from '../utils/libraryFilter.ts';
import {
  buildSocialSharePlainText,
  buildYoutubeManualDescription,
  formatBytesVi,
  markdownToPlainText,
  performSmartShare,
} from '../utils/shareFormat.ts';
import { AudioPlayerCard } from './AudioPlayerCard.tsx';
import { BottomSheet } from './ui/BottomSheet.tsx';
import { Button } from './ui/Button.tsx';
import { Chip } from './ui/Chip.tsx';
import { useToast } from './ui/Toast.tsx';

export interface ContentDetailSheetProps {
  open: boolean;
  uid: string;
  doc: ContentDoc | null;
  profile: UserProfile | null;
  genreNameMap: ReadonlyMap<string, string>;
  styleNameMap: ReadonlyMap<string, string>;
  online: boolean;
  initialFocusPodcast?: boolean;
  onClose: () => void;
  onOpenInWrite: (doc: ContentDoc, openPodcastPanel?: boolean) => void;
  onDocPodcastUpdated: (contentId: string, next: ContentPodcastMeta | null) => void;
  onDocDeleted: (contentId: string) => void;
}

async function resolveDocMp3Bytes(
  uid: string,
  audioId: string
): Promise<Uint8Array | null> {
  const cached = await getCachedAudio(audioId).catch(() => null);
  if (cached && cached.mp3Bytes.byteLength > 0) {
    return cached.mp3Bytes;
  }
  const meta = await AudioStore.getMeta(uid, audioId).catch(() => null);
  if (!meta || meta.segments.length === 0) {
    return null;
  }
  const parts: Uint8Array[] = [];
  for (const seg of meta.segments) {
    const bytes = await AudioStore.getSegment(uid, audioId, seg.index, seg.partCount);
    parts.push(bytes);
  }
  return mergeMp3Segments(parts);
}

export function ContentDetailSheet({
  open,
  uid,
  doc,
  profile,
  genreNameMap,
  styleNameMap,
  online,
  initialFocusPodcast = false,
  onClose,
  onOpenInWrite,
  onDocPodcastUpdated,
  onDocDeleted,
}: ContentDetailSheetProps) {
  const { showToast } = useToast();
  const globalPlayer = useGlobalPlayerState();

  const [podcastOpen, setPodcastOpen] = useState(false);
  const [sharing, setSharing] = useState(false);

  // Manual Publish Sheet
  const [publishOpen, setPublishOpen] = useState(false);
  const [downloadingMp3, setDownloadingMp3] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Delete Podcast confirmation
  const [deletePodcastConfirmOpen, setDeletePodcastConfirmOpen] = useState(false);
  const [deletingPodcast, setDeletingPodcast] = useState(false);
  const [freedEstimate, setFreedEstimate] = useState<{
    cloudBytes: number;
    localBytes: number;
  } | null>(null);

  // Delete Content confirmation
  const [deleteDocConfirmOpen, setDeleteDocConfirmOpen] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState(false);

  useEffect(() => {
    if (!open || !doc) {
      return;
    }
    setPodcastOpen(
      initialFocusPodcast || doc.kind === 'podcast' || Boolean(doc.podcast?.audioId)
    );
    setPublishOpen(false);
    setDeletePodcastConfirmOpen(false);
    setDeleteDocConfirmOpen(false);
    setFreedEstimate(null);
    setCopiedKey(null);
  }, [open, doc?.id, initialFocusPodcast]);

  if (!doc) {
    return null;
  }

  const title =
    doc.title?.trim() ||
    (doc.kind === 'podcast' ? 'Tập podcast chưa đặt tên' : 'Bài viết chưa đặt tên');
  const genreLabel = genreNameMap.get(doc.genreId) || doc.genreId || 'Tin tức';
  const styleLabel = styleNameMap.get(doc.styleId) || doc.styleId || '';
  const hasDraftText = doc.text.trim().length > 0;
  const hasAudio = Boolean(doc.podcast?.audioId);
  const staleAudio = isContentAudioStale(doc);
  const plainBody = markdownToPlainText(doc.text || doc.idea || '');
  const socialText = buildSocialSharePlainText(
    title,
    doc.text || doc.idea || '',
    profile
  );

  const handleCopyText = async (key: string, value: string, toastLabel: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      showToast(toastLabel, 'success');
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1500);
    } catch {
      showToast('Không thể sao chép tự động trên trình duyệt này.', 'error');
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      let mp3Bytes: Uint8Array | null = null;
      if (doc.podcast?.audioId) {
        mp3Bytes = await resolveDocMp3Bytes(uid, doc.podcast.audioId);
      }

      const outcome = await performSmartShare(
        {
          title,
          plainText: socialText,
          mp3Bytes,
        },
        {
          canShare:
            typeof navigator !== 'undefined' && navigator.canShare
              ? (data) => navigator.canShare(data)
              : undefined,
          share:
            typeof navigator !== 'undefined' && navigator.share
              ? (data) => navigator.share(data)
              : undefined,
          writeClipboard: (txt) => navigator.clipboard.writeText(txt),
        }
      );

      if (outcome.method === 'web-share-file') {
        showToast('Đã mở chia sẻ kèm tệp MP3.', 'success');
      } else if (outcome.method === 'web-share-text') {
        showToast('Đã mở hộp thoại chia sẻ nội dung.', 'success');
      } else if (outcome.method === 'clipboard') {
        showToast(
          'Trình duyệt không hỗ trợ chia sẻ trực tiếp; đã sao chép nội dung vào bộ nhớ tạm.',
          'info'
        );
      }
    } catch {
      showToast('Không thể chia sẻ nội dung lúc này.', 'error');
    } finally {
      setSharing(false);
    }
  };

  const openDeletePodcastModal = async () => {
    const audioId = doc.podcast?.audioId;
    if (!audioId) return;
    setDeletePodcastConfirmOpen(true);
    const [cached, meta] = await Promise.all([
      getCachedAudio(audioId).catch(() => null),
      AudioStore.getMeta(uid, audioId).catch(() => null),
    ]);
    setFreedEstimate({
      cloudBytes: meta?.totalBytes ?? 0,
      localBytes: cached?.mp3Bytes.byteLength ?? 0,
    });
  };

  const handleConfirmDeletePodcast = async () => {
    const audioId = doc.podcast?.audioId;
    if (!audioId) return;
    setDeletingPodcast(true);
    try {
      if (globalPlayer.activeDoc?.id === doc.id) {
        closeAndFreeGlobalPlayer();
      }
      await Promise.all([
        AudioStore.deleteAudio(uid, audioId).catch(() => {}),
        deleteCachedAudio(audioId).catch(() => {}),
        unlinkContentPodcast(uid, doc.id),
      ]);
      onDocPodcastUpdated(doc.id, null);
      setDeletePodcastConfirmOpen(false);
      showToast('Đã xóa podcast và giải phóng dung lượng lưu trữ.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không xóa được podcast.',
        'error'
      );
    } finally {
      setDeletingPodcast(false);
    }
  };

  const handleConfirmDeleteContent = async () => {
    setDeletingDoc(true);
    try {
      if (globalPlayer.activeDoc?.id === doc.id) {
        closeAndFreeGlobalPlayer();
      }
      if (doc.podcast?.audioId) {
        await Promise.all([
          AudioStore.deleteAudio(uid, doc.podcast.audioId).catch(() => {}),
          deleteCachedAudio(doc.podcast.audioId).catch(() => {}),
        ]);
      }
      await deleteContentDoc(uid, doc.id);
      onDocDeleted(doc.id);
      setDeleteDocConfirmOpen(false);
      onClose();
      showToast(`Đã xóa "${title}".`, 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không xóa được nội dung.',
        'error'
      );
    } finally {
      setDeletingDoc(false);
    }
  };

  const handleDownloadForPublish = async () => {
    if (!doc.podcast?.audioId) {
      showToast('Nội dung này chưa có audio Podcast để tải.', 'warning');
      return;
    }
    setDownloadingMp3(true);
    try {
      const bytes = await resolveDocMp3Bytes(uid, doc.podcast.audioId);
      if (!bytes || bytes.byteLength === 0) {
        showToast('Không tìm thấy tệp âm thanh đã hoàn tất.', 'warning');
        return;
      }
      downloadMp3Bytes(bytes, title);
      showToast('Đã tải xuống tệp MP3 Podcast.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không tải được tệp MP3.',
        'error'
      );
    } finally {
      setDownloadingMp3(false);
    }
  };

  const youtubeDescription = buildYoutubeManualDescription(doc, profile);

  return (
    <>
      <BottomSheet open={open} onClose={onClose} title="Chi tiết nội dung">
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip
                label={doc.kind === 'podcast' ? 'Podcast' : 'Bài viết'}
                colorIndex={doc.kind === 'podcast' ? 0 : 1}
              />
              <Chip label={genreLabel} colorIndex={2} />
              {styleLabel ? <Chip label={styleLabel} colorIndex={3} /> : null}
            </div>

            <h3 className="font-article-title text-xl font-bold text-[var(--color-ink)] leading-snug">
              {title}
            </h3>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted)]">
              {doc.updatedAt ? <span>Cập nhật: {formatDateVi(doc.updatedAt)}</span> : null}
              {profile?.penName ? <span>· Bút danh: {profile.penName}</span> : null}
            </div>

            {staleAudio ? (
              <div className="p-2.5 rounded-[10px] bg-[#FDF3DF] dark:bg-[#3A2B14] border border-[#8A5200]/45 flex items-center gap-2 text-xs font-medium text-[#8A5200] dark:text-[#F0B85A]">
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Nội dung đã sửa sau khi tạo giọng</span>
              </div>
            ) : null}
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => onOpenInWrite(doc, initialFocusPodcast)}
            >
              <PenLine className="w-4 h-4" aria-hidden="true" />
              Mở trong Viết để sửa
            </Button>

            <Button
              variant="secondary"
              size="sm"
              loading={sharing}
              onClick={() => void handleShare()}
            >
              <Share2 className="w-4 h-4" aria-hidden="true" />
              Chia sẻ
            </Button>

            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                void handleCopyText(
                  'social',
                  socialText,
                  'Đã sao chép văn bản thuần để đăng Facebook / Zalo.'
                )
              }
            >
              {copiedKey === 'social' ? (
                <Check className="w-4 h-4 text-[#245C36] dark:text-[#7CD196]" aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4" aria-hidden="true" />
              )}
              Sao chép để đăng Facebook/Zalo
            </Button>

            <Button
              variant="accent"
              size="sm"
              onClick={() => setPublishOpen(true)}
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Chuẩn bị đăng thủ công
            </Button>
          </div>

          {/* Podcast studio section */}
          {hasDraftText ? (
            podcastOpen ? (
              <AudioPlayerCard
                uid={uid}
                contentId={doc.id}
                title={title}
                text={doc.text}
                genreId={doc.genreId || 'bc1-tin'}
                styleId={doc.styleId || 'g1'}
                mode={doc.kind}
                savedPodcast={doc.podcast}
                audioTextAt={doc.textUpdatedAt}
                online={online}
                onPodcastUpdated={(next) => onDocPodcastUpdated(doc.id, next)}
              />
            ) : (
              <div className="p-3 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[var(--color-muted)]">
                  Tạo bản đọc Podcast ngay từ nội dung này.
                </span>
                <Button
                  variant="accent"
                  size="sm"
                  onClick={() => setPodcastOpen(true)}
                >
                  <Headphones className="w-4 h-4" aria-hidden="true" />
                  Tạo Podcast
                </Button>
              </div>
            )
          ) : (
            <div className="p-3 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-subtle)] text-xs text-[var(--color-muted)]">
              Chưa có bản thảo hoàn chỉnh để đọc Podcast. Bấm &ldquo;Mở trong Viết để sửa&rdquo; để tạo nội dung trước.
            </div>
          )}

          {/* Content text preview */}
          <div className="p-3.5 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--bg-subtle)] space-y-2">
            <p className="text-xs font-semibold text-[var(--color-muted)]">
              {hasDraftText ? 'Nội dung bản thảo' : 'Ý tưởng'}
            </p>
            <div className="article-body text-sm text-[var(--color-ink)] whitespace-pre-wrap max-h-64 overflow-y-auto">
              {plainBody || 'Chưa có nội dung văn bản.'}
            </div>
          </div>

          {/* Delete actions */}
          <div className="pt-2 border-t border-[var(--color-hairline)] flex flex-wrap items-center justify-between gap-2">
            {hasAudio ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={!online}
                onClick={() => void openDeletePodcastModal()}
              >
                <Trash2 className="w-4 h-4 text-[#B42A1B] dark:text-[#FF8A7A]" aria-hidden="true" />
                Xóa podcast
              </Button>
            ) : (
              <span />
            )}

            <Button
              variant="danger"
              size="sm"
              disabled={!online}
              onClick={() => setDeleteDocConfirmOpen(true)}
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Xóa nội dung
            </Button>
          </div>
        </div>
      </BottomSheet>

      {/* Manual Podcast Publish Sheet */}
      <BottomSheet
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        title="Chuẩn bị đăng Podcast thủ công"
      >
        <div className="space-y-4 text-sm text-[var(--color-ink)]">
          <div className="p-3 rounded-[12px] bg-[var(--bg-subtle)] text-xs leading-relaxed space-y-1">
            <p className="font-semibold text-[#245C36] dark:text-[#7CD196]">Hướng dẫn đăng lên nền tảng podcast:</p>
            <p>1. Tải tệp MP3 bên dưới về máy (hoặc phối nhạc trước nếu muốn có nhạc nền).</p>
            <p>2. Sao chép tiêu đề và mô tả sẵn sàng để dán vào kênh của bạn.</p>
            <p>3. Mở YouTube Studio hoặc nền tảng bạn quản lý và tải tệp MP3 lên.</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              loading={downloadingMp3}
              disabled={!hasAudio}
              onClick={() => void handleDownloadForPublish()}
            >
              {downloadingMp3 ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" aria-hidden="true" />
              )}
              {hasAudio ? 'Tải tệp MP3' : 'Chưa có âm thanh MP3'}
            </Button>

            <a
              href="https://studio.youtube.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2 rounded-[10px] bg-[#20404A] text-white text-sm font-semibold hover:bg-[#004484]"
            >
              <ExternalLink className="w-4 h-4" aria-hidden="true" />
              Mở YouTube Studio
            </a>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Tiêu đề tập</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  void handleCopyText('pub-title', title, 'Đã sao chép tiêu đề.')
                }
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Sao chép tiêu đề
              </Button>
            </div>
            <p className="p-2.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--color-hairline)] text-xs font-medium">
              {title}
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--color-muted)]">Mô tả gợi ý</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  void handleCopyText(
                    'pub-desc',
                    youtubeDescription,
                    'Đã sao chép mô tả.'
                  )
                }
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Sao chép mô tả
              </Button>
            </div>
            <pre className="p-2.5 rounded-[10px] bg-[var(--bg-subtle)] border border-[var(--color-hairline)] text-xs whitespace-pre-wrap font-sans max-h-36 overflow-y-auto">
              {youtubeDescription}
            </pre>
          </div>

          <div className="flex justify-between items-center pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                void handleCopyText(
                  'pub-script',
                  socialText,
                  'Đã sao chép toàn bộ lời thoại.'
                )
              }
            >
              <Copy className="w-4 h-4" aria-hidden="true" />
              Sao chép lời thoại
            </Button>

            <Button variant="ghost" size="sm" onClick={() => setPublishOpen(false)}>
              Đóng
            </Button>
          </div>
        </div>
      </BottomSheet>

      {/* Confirm Delete Podcast Sheet */}
      <BottomSheet
        open={deletePodcastConfirmOpen}
        onClose={() => setDeletePodcastConfirmOpen(false)}
        title="Xóa bản ghi Podcast"
        footer={
          <>
            <Button
              variant="ghost"
              disabled={deletingPodcast}
              onClick={() => setDeletePodcastConfirmOpen(false)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={deletingPodcast}
              onClick={() => void handleConfirmDeletePodcast()}
            >
              Xóa podcast
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-[var(--color-ink)]">
          <p>
            Thao tác này chỉ xóa tệp âm thanh Podcast của <strong>{title}</strong>; bài viết và bản thảo văn bản vẫn được giữ nguyên.
          </p>
          <p className="text-xs text-[var(--color-muted)]">
            {freedEstimate
              ? `Dung lượng sẽ được giải phóng: ${formatBytesVi(
                  freedEstimate.cloudBytes
                )} trên đám mây và ${formatBytesVi(
                  freedEstimate.localBytes
                )} trên thiết bị này.`
              : 'Đang kiểm tra dung lượng sẽ được giải phóng…'}
          </p>
        </div>
      </BottomSheet>

      {/* Confirm Delete Content Sheet */}
      <BottomSheet
        open={deleteDocConfirmOpen}
        onClose={() => setDeleteDocConfirmOpen(false)}
        title="Xác nhận xóa nội dung"
        footer={
          <>
            <Button
              variant="ghost"
              disabled={deletingDoc}
              onClick={() => setDeleteDocConfirmOpen(false)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={deletingDoc}
              onClick={() => void handleConfirmDeleteContent()}
            >
              Xóa vĩnh viễn
            </Button>
          </>
        }
      >
        <p className="text-sm text-[var(--color-ink)]">
          Bạn có chắc muốn xóa vĩnh viễn <strong>{title}</strong>
          {hasAudio ? ' cùng bản âm thanh Podcast đi kèm' : ''}?
        </p>
      </BottomSheet>
    </>
  );
}
