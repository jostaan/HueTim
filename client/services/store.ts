import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  MAX_AI_HISTORY,
  type AiHistoryEntry,
  type WorkflowState,
} from '../../shared/content.ts';
import {
  normalizeIdeaTitleKey,
  type IdeaCatalogItem,
} from '../../shared/ideas.ts';
import {
  normalizePronunciationEntries,
  type PronunciationEntry,
} from '../../shared/pronunciation.ts';
import { LIST_PAGE_SIZE } from '../config/app.ts';
import { compareVi, normalizeStringFieldsNfc } from '../utils/vi.ts';
import { recordError } from './errorLog.ts';
import { auth, db } from './firebase.ts';

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
} as const;

export type OperationTypeValue = (typeof OperationType)[keyof typeof OperationType];

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationTypeValue;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function isQuotaExceededFirestoreError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const msg = error instanceof Error ? error.message : String(error);
  return (
    code === 'resource-exhausted' ||
    msg.toLowerCase().includes('resource-exhausted') ||
    msg.toLowerCase().includes('quota exceeded')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationTypeValue,
  path: string | null
): never {
  if (isQuotaExceededFirestoreError(error)) {
    const quotaMsg =
      'Cơ sở dữ liệu Firestore đã chạm hạn mức ngày. Bản nháp vẫn được giữ cục bộ trên thiết bị, vui lòng thử đồng bộ lại sau.';
    recordError('firestore', 'resource-exhausted', quotaMsg);
    throw new Error(quotaMsg);
  }

  const rawMessage = error instanceof Error ? error.message : String(error);
  const errInfo: FirestoreErrorInfo = {
    error: rawMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };

  recordError('firestore', operationType, rawMessage);
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface UserProfile {
  penName: string;
  unit: string;
  role: string;
  viewpoint: string;
  audience: string;
  purpose: string;
  tone: string;
  updatedAt?: string;
}

export const EMPTY_PROFILE: UserProfile = {
  penName: '',
  unit: '',
  role: '',
  viewpoint: '',
  audience: '',
  purpose: '',
  tone: '',
};

export interface GlossaryItem {
  id: string;
  term: string;
  definition: string;
  usage: string;
  source: string;
  verified: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface GlossaryInput {
  term: string;
  definition: string;
  usage?: string;
  source?: string;
  verified: boolean;
}

function serializeFirestoreValue(value: unknown): unknown {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(serializeFirestoreValue);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = serializeFirestoreValue(v);
    }
    return out;
  }
  return value;
}

function timestampToIso(value: unknown): string | undefined {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return undefined;
}

export async function getUserProfile(uid: string): Promise<UserProfile> {
  const path = `users/${uid}/settings/profile`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'profile'));
    if (!snap.exists()) {
      return { ...EMPTY_PROFILE };
    }
    const data = snap.data();
    return {
      penName: String(data.penName ?? ''),
      unit: String(data.unit ?? ''),
      role: String(data.role ?? ''),
      viewpoint: String(data.viewpoint ?? ''),
      audience: String(data.audience ?? ''),
      purpose: String(data.purpose ?? ''),
      tone: String(data.tone ?? ''),
      updatedAt: timestampToIso(data.updatedAt),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfile(
  uid: string,
  profile: Omit<UserProfile, 'updatedAt'>
): Promise<void> {
  const path = `users/${uid}/settings/profile`;
  const clean = normalizeStringFieldsNfc({
    penName: profile.penName.trim().slice(0, 120),
    unit: profile.unit.trim().slice(0, 200),
    role: profile.role.trim().slice(0, 200),
    viewpoint: profile.viewpoint.trim().slice(0, 500),
    audience: profile.audience.trim().slice(0, 500),
    purpose: profile.purpose.trim().slice(0, 500),
    tone: profile.tone.trim().slice(0, 500),
  });
  try {
    await setDoc(doc(db, 'users', uid, 'settings', 'profile'), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getVoiceMappings(
  uid: string
): Promise<Record<string, string>> {
  const path = `users/${uid}/settings/voices`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', 'voices'));
    if (!snap.exists()) {
      return {};
    }
    const raw = snap.data().presets;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        out[k] = v.trim();
      }
    }
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveVoiceMappings(
  uid: string,
  presets: Record<string, string>
): Promise<void> {
  const path = `users/${uid}/settings/voices`;
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(presets)) {
    const key = k.trim().slice(0, 64);
    const val = v.trim().slice(0, 32);
    if (key && val) {
      clean[key] = val;
    }
  }
  try {
    await setDoc(doc(db, 'users', uid, 'settings', 'voices'), {
      presets: clean,
      updatedAt: serverTimestamp(),
    });
    sessionFirestoreWriteCount += 1;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getPronunciationDict(
  uid: string
): Promise<PronunciationEntry[]> {
  const path = `users/${uid}/settings/pronunciation`;
  try {
    const snap = await getDoc(
      doc(db, 'users', uid, 'settings', 'pronunciation')
    );
    if (!snap.exists()) {
      return [];
    }
    return normalizePronunciationEntries(snap.data().entries);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePronunciationDict(
  uid: string,
  entries: readonly PronunciationEntry[]
): Promise<PronunciationEntry[]> {
  const path = `users/${uid}/settings/pronunciation`;
  const clean = normalizePronunciationEntries(entries);
  try {
    await setDoc(doc(db, 'users', uid, 'settings', 'pronunciation'), {
      entries: clean,
      updatedAt: serverTimestamp(),
    });
    sessionFirestoreWriteCount += 1;
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeGlossary(
  uid: string,
  limitCount: number,
  onData: (items: GlossaryItem[], hasMore: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/glossary`;
  const safeLimit = Math.max(1, limitCount || LIST_PAGE_SIZE);
  const q = query(
    collection(db, 'users', uid, 'glossary'),
    orderBy('term'),
    limit(safeLimit + 1)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const hasMore = snapshot.docs.length > safeLimit;
      const docs = snapshot.docs.slice(0, safeLimit);
      const items: GlossaryItem[] = docs
        .map((d) => {
          const data = d.data();
          return {
            id: d.id,
            term: String(data.term ?? ''),
            definition: String(data.definition ?? ''),
            usage: String(data.usage ?? ''),
            source: String(data.source ?? ''),
            verified: Boolean(data.verified),
            createdAt: timestampToIso(data.createdAt),
            updatedAt: timestampToIso(data.updatedAt),
          };
        })
        .sort((a, b) => compareVi(a.term, b.term));
      onData(items, hasMore);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function createGlossaryTerm(
  uid: string,
  input: GlossaryInput
): Promise<string> {
  const ref = doc(collection(db, 'users', uid, 'glossary'));
  const path = `users/${uid}/glossary/${ref.id}`;
  const clean = normalizeStringFieldsNfc({
    term: input.term.trim().slice(0, 200),
    definition: input.definition.trim().slice(0, 2000),
    usage: (input.usage ?? '').trim().slice(0, 1000),
    source: (input.source ?? '').trim().slice(0, 200),
    verified: Boolean(input.verified),
  });
  try {
    await setDoc(ref, {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGlossaryTerm(
  uid: string,
  termId: string,
  input: GlossaryInput
): Promise<void> {
  const path = `users/${uid}/glossary/${termId}`;
  const clean = normalizeStringFieldsNfc({
    term: input.term.trim().slice(0, 200),
    definition: input.definition.trim().slice(0, 2000),
    usage: (input.usage ?? '').trim().slice(0, 1000),
    source: (input.source ?? '').trim().slice(0, 200),
    verified: Boolean(input.verified),
  });
  try {
    await setDoc(
      doc(db, 'users', uid, 'glossary', termId),
      {
        ...clean,
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteGlossaryTerm(
  uid: string,
  termId: string
): Promise<void> {
  const path = `users/${uid}/glossary/${termId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'glossary', termId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchImportGlossaryTerms(
  uid: string,
  items: readonly GlossaryInput[],
  existingTerms: readonly GlossaryItem[]
): Promise<{ added: number; skipped: number }> {
  const existingSet = new Set(
    existingTerms.map((item) => item.term.normalize('NFC').toLowerCase().trim())
  );
  const toInsert = items.filter((item) => {
    const norm = item.term.normalize('NFC').toLowerCase().trim();
    if (!norm || existingSet.has(norm)) {
      return false;
    }
    existingSet.add(norm);
    return true;
  });

  if (toInsert.length === 0) {
    return { added: 0, skipped: items.length };
  }

  const chunkSize = 400;
  for (let i = 0; i < toInsert.length; i += chunkSize) {
    const chunk = toInsert.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const entry of chunk) {
      const ref = doc(collection(db, 'users', uid, 'glossary'));
      const clean = normalizeStringFieldsNfc({
        term: entry.term.trim().slice(0, 200),
        definition: entry.definition.trim().slice(0, 2000),
        usage: (entry.usage ?? '').trim().slice(0, 1000),
        source: (entry.source ?? '').trim().slice(0, 200),
        verified: Boolean(entry.verified),
      });
      batch.set(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}/glossary`);
    }
  }

  return { added: toInsert.length, skipped: items.length - toInsert.length };
}

export interface ExportedUserData {
  exportedAt: string;
  app: string;
  contents: Array<Record<string, unknown>>;
  glossary: Array<Record<string, unknown>>;
  ideas: Array<Record<string, unknown>>;
  settings: {
    profile: Record<string, unknown> | null;
    voices: Record<string, unknown> | null;
    pronunciation: Record<string, unknown> | null;
  };
}

async function readCollectionForExport(
  uid: string,
  colName: 'contents' | 'glossary' | 'ideas'
): Promise<Array<Record<string, unknown>>> {
  const path = `users/${uid}/${colName}`;
  try {
    const snap = await getDocs(collection(db, 'users', uid, colName));
    return snap.docs.map((d) => ({
      id: d.id,
      ...(serializeFirestoreValue(d.data()) as Record<string, unknown>),
    }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function readSettingsDocForExport(
  uid: string,
  docId: 'profile' | 'voices' | 'pronunciation'
): Promise<Record<string, unknown> | null> {
  const path = `users/${uid}/settings/${docId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'settings', docId));
    if (!snap.exists()) {
      return null;
    }
    return serializeFirestoreValue(snap.data()) as Record<string, unknown>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function exportAllUserData(uid: string): Promise<ExportedUserData> {
  const [contents, glossary, ideas, profile, voices, pronunciation] =
    await Promise.all([
      readCollectionForExport(uid, 'contents'),
      readCollectionForExport(uid, 'glossary'),
      readCollectionForExport(uid, 'ideas'),
      readSettingsDocForExport(uid, 'profile'),
      readSettingsDocForExport(uid, 'voices'),
      readSettingsDocForExport(uid, 'pronunciation'),
    ]);

  return {
    exportedAt: new Date().toISOString(),
    app: 'Tòa soạn HUỆ TÍM',
    contents,
    glossary,
    ideas,
    settings: {
      profile,
      voices,
      pronunciation,
    },
  };
}

export type ContentKind = 'article' | 'podcast';
export type ContentStage = 'idea' | 'outline' | 'draft' | 'final';

export interface ContentPodcastMeta {
  voicePresetId: string;
  audioId: string;
  audioTextAt: string;
  lastVoicedAt: string;
}

export type { AiHistoryEntry, WorkflowState } from '../../shared/content.ts';

export interface ContentDoc {
  id: string;
  kind: ContentKind;
  title: string;
  idea: string;
  genreId: string;
  styleId: string;
  stage: ContentStage;
  outline: string;
  outlineCandidate?: string;
  text: string;
  textCandidate?: string;
  textUpdatedAt?: string;
  podcast?: ContentPodcastMeta;
  workflowState?: WorkflowState;
  aiHistory?: AiHistoryEntry[];
  createdAt?: string;
  updatedAt?: string;
}

export interface SaveContentPatch {
  kind?: ContentKind;
  title: string;
  idea: string;
  genreId: string;
  styleId: string;
  stage: ContentStage;
  outline: string;
  outlineCandidate?: string;
  text: string;
  textCandidate?: string;
  textChanged?: boolean;
  podcast?: ContentPodcastMeta | null;
  workflowState?: WorkflowState;
  aiHistory?: AiHistoryEntry[];
}

let sessionFirestoreWriteCount = 0;

export function getSessionFirestoreWriteCount(): number {
  return sessionFirestoreWriteCount;
}

export function resetSessionFirestoreWriteCount(): void {
  sessionFirestoreWriteCount = 0;
}

function mapPodcastField(raw: unknown): ContentPodcastMeta | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const rec = raw as Record<string, unknown>;
  const audioId = typeof rec.audioId === 'string' ? rec.audioId : '';
  const voicePresetId =
    typeof rec.voicePresetId === 'string' ? rec.voicePresetId : '';
  if (!audioId && !voicePresetId) {
    return undefined;
  }
  return {
    voicePresetId,
    audioId,
    audioTextAt:
      typeof rec.audioTextAt === 'string' ? rec.audioTextAt : '',
    lastVoicedAt:
      typeof rec.lastVoicedAt === 'string' ? rec.lastVoicedAt : '',
  };
}

function mapAiHistoryField(raw: unknown): AiHistoryEntry[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const entries: AiHistoryEntry[] = [];
  for (const item of raw.slice(0, MAX_AI_HISTORY)) {
    if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      if (typeof rec.textHash === 'string' && typeof rec.step === 'string') {
        const timestamp =
          rec.timestamp instanceof Timestamp
            ? rec.timestamp.toDate().toISOString()
            : typeof rec.timestamp === 'string' || typeof rec.timestamp === 'number'
              ? rec.timestamp
              : '';
        entries.push({
          textHash: rec.textHash,
          step: rec.step,
          timestamp,
        });
      }
    }
  }
  return entries;
}

function mapDocToContent(id: string, data: Record<string, unknown>): ContentDoc {
  return {
    id,
    kind: data.kind === 'podcast' ? 'podcast' : 'article',
    title: String(data.title ?? ''),
    idea: String(data.idea ?? ''),
    genreId: String(data.genreId ?? 'bc1-tin'),
    styleId: String(data.styleId ?? 'g1'),
    stage:
      data.stage === 'outline' ||
      data.stage === 'draft' ||
      data.stage === 'final'
        ? data.stage
        : 'idea',
    outline: String(data.outline ?? ''),
    outlineCandidate:
      typeof data.outlineCandidate === 'string'
        ? data.outlineCandidate
        : undefined,
    text: String(data.text ?? ''),
    textCandidate:
      typeof data.textCandidate === 'string' ? data.textCandidate : undefined,
    textUpdatedAt: timestampToIso(data.textUpdatedAt),
    podcast: mapPodcastField(data.podcast),
    workflowState:
      data.workflowState === 'outline' ||
      data.workflowState === 'draft' ||
      data.workflowState === 'polished' ||
      data.workflowState === 'podcastReady'
        ? data.workflowState
        : 'idea',
    aiHistory: mapAiHistoryField(data.aiHistory),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export function generateNewContentId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `cnt_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `cnt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function getContentById(
  uid: string,
  contentId: string
): Promise<ContentDoc | null> {
  const path = `users/${uid}/contents/${contentId}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'contents', contentId));
    if (!snap.exists()) {
      return null;
    }
    return mapDocToContent(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listRecentContents(
  uid: string,
  maxItems = 5
): Promise<ContentDoc[]> {
  const path = `users/${uid}/contents`;
  const safeLimit = Math.min(LIST_PAGE_SIZE, Math.max(1, maxItems));
  try {
    const q = query(
      collection(db, 'users', uid, 'contents'),
      orderBy('updatedAt', 'desc'),
      limit(safeLimit)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToContent(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface ContentsPageResult {
  items: ContentDoc[];
  hasMore: boolean;
  lastCursor: QueryDocumentSnapshot<DocumentData> | null;
}

export async function listContentsPage(
  uid: string,
  pageSize: number = LIST_PAGE_SIZE,
  cursor: QueryDocumentSnapshot<DocumentData> | null = null
): Promise<ContentsPageResult> {
  const path = `users/${uid}/contents`;
  const safeLimit = Math.min(LIST_PAGE_SIZE, Math.max(1, pageSize));
  try {
    const colRef = collection(db, 'users', uid, 'contents');
    const q = cursor
      ? query(colRef, orderBy('updatedAt', 'desc'), startAfter(cursor), limit(safeLimit + 1))
      : query(colRef, orderBy('updatedAt', 'desc'), limit(safeLimit + 1));
    const snap = await getDocs(q);
    const hasMore = snap.docs.length > safeLimit;
    const docs = snap.docs.slice(0, safeLimit);
    return {
      items: docs.map((d) => mapDocToContent(d.id, d.data())),
      hasMore,
      lastCursor: docs.length > 0 ? docs[docs.length - 1] : null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAllContents(
  uid: string,
  startCursor: QueryDocumentSnapshot<DocumentData> | null = null,
  maxPages = 20
): Promise<ContentDoc[]> {
  const collected: ContentDoc[] = [];
  let cursor = startCursor;
  for (let page = 0; page < maxPages; page += 1) {
    const res = await listContentsPage(uid, LIST_PAGE_SIZE, cursor);
    collected.push(...res.items);
    if (!res.hasMore || !res.lastCursor) {
      break;
    }
    cursor = res.lastCursor;
  }
  return collected;
}

export async function unlinkContentPodcast(
  uid: string,
  contentId: string
): Promise<void> {
  const path = `users/${uid}/contents/${contentId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'contents', contentId), {
      podcast: deleteField(),
      updatedAt: serverTimestamp(),
    });
    sessionFirestoreWriteCount += 1;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteContentDoc(
  uid: string,
  contentId: string
): Promise<void> {
  const path = `users/${uid}/contents/${contentId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'contents', contentId));
    sessionFirestoreWriteCount += 1;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveContentDoc(
  uid: string,
  contentId: string,
  patch: SaveContentPatch,
  isNew: boolean
): Promise<void> {
  const path = `users/${uid}/contents/${contentId}`;
  const ref = doc(db, 'users', uid, 'contents', contentId);

  const clean = {
    kind: (patch.kind === 'podcast' ? 'podcast' : 'article') as ContentKind,
    title: normalizeStringFieldsNfc({ title: patch.title }).title.trim().slice(0, 300),
    idea: normalizeStringFieldsNfc({ idea: patch.idea }).idea.slice(0, 4000),
    genreId: normalizeStringFieldsNfc({ genreId: patch.genreId }).genreId.slice(0, 64),
    styleId: normalizeStringFieldsNfc({ styleId: patch.styleId }).styleId.slice(0, 64),
    stage: patch.stage,
    outline: normalizeStringFieldsNfc({ outline: patch.outline }).outline.slice(0, 15000),
    outlineCandidate: normalizeStringFieldsNfc({
      outlineCandidate: patch.outlineCandidate ?? '',
    }).outlineCandidate.slice(0, 15000),
    text: normalizeStringFieldsNfc({ text: patch.text }).text.slice(0, 60000),
    textCandidate: normalizeStringFieldsNfc({
      textCandidate: patch.textCandidate ?? '',
    }).textCandidate.slice(0, 60000),
  };

  const buildCreatePayload = (): Record<string, unknown> => {
    const payload: Record<string, unknown> = {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (patch.podcast) {
      payload.podcast = {
        voicePresetId: patch.podcast.voicePresetId,
        audioId: patch.podcast.audioId,
        audioTextAt: patch.podcast.audioTextAt,
        lastVoicedAt: patch.podcast.lastVoicedAt,
      };
    }
    if (clean.text.trim().length > 0 || patch.textChanged) {
      payload.textUpdatedAt = serverTimestamp();
    }
    if (patch.workflowState) {
      payload.workflowState = patch.workflowState;
    }
    if (Array.isArray(patch.aiHistory)) {
      payload.aiHistory = patch.aiHistory.slice(0, MAX_AI_HISTORY);
    }
    return payload;
  };

  const buildUpdatePayload = (): Record<string, unknown> => {
    const updatePayload: Record<string, unknown> = {
      ...clean,
      updatedAt: serverTimestamp(),
    };
    if (patch.podcast) {
      updatePayload.podcast = {
        voicePresetId: patch.podcast.voicePresetId,
        audioId: patch.podcast.audioId,
        audioTextAt: patch.podcast.audioTextAt,
        lastVoicedAt: patch.podcast.lastVoicedAt,
      };
    } else if (patch.podcast === null) {
      updatePayload.podcast = deleteField();
    }
    if (patch.textChanged) {
      updatePayload.textUpdatedAt = serverTimestamp();
    }
    if (patch.workflowState !== undefined) {
      updatePayload.workflowState = patch.workflowState;
    }
    if (Array.isArray(patch.aiHistory)) {
      updatePayload.aiHistory = patch.aiHistory.slice(0, MAX_AI_HISTORY);
    }
    return updatePayload;
  };

  let attemptedOp: OperationTypeValue = isNew
    ? OperationType.CREATE
    : OperationType.UPDATE;

  try {
    if (isNew) {
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        attemptedOp = OperationType.UPDATE;
        await updateDoc(ref, buildUpdatePayload());
      } else {
        attemptedOp = OperationType.CREATE;
        await setDoc(ref, buildCreatePayload());
      }
      sessionFirestoreWriteCount += 1;
      return;
    }

    try {
      await updateDoc(ref, buildUpdatePayload());
    } catch (updateErr) {
      const code =
        typeof updateErr === 'object' && updateErr !== null && 'code' in updateErr
          ? String((updateErr as { code: unknown }).code)
          : '';
      if (code === 'not-found') {
        attemptedOp = OperationType.CREATE;
        await setDoc(ref, buildCreatePayload());
      } else {
        throw updateErr;
      }
    }
    sessionFirestoreWriteCount += 1;
  } catch (error) {
    handleFirestoreError(error, attemptedOp, path);
  }
}

export async function listGlossaryForPrompt(
  uid: string,
  maxItems = 250
): Promise<GlossaryItem[]> {
  const path = `users/${uid}/glossary`;
  try {
    const q = query(collection(db, 'users', uid, 'glossary'), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        term: String(data.term ?? ''),
        definition: String(data.definition ?? ''),
        usage: String(data.usage ?? ''),
        source: String(data.source ?? ''),
        verified: Boolean(data.verified),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface UserIdeaInput {
  title: string;
  description?: string;
  mainMessage?: string;
  audience?: string;
  genreIds?: readonly string[];
  groupId?: string;
  angle?: string;
  topic?: string;
  source: 'ai' | 'user';
}

function fnv1aHex(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x811c9dc5) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export async function computeIdeaDocId(title: string): Promise<string> {
  const normalized = normalizeIdeaTitleKey(title);
  if (!normalized) {
    return `ai_${Date.now().toString(36)}`;
  }
  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof TextEncoder !== 'undefined'
  ) {
    const bytes = new TextEncoder().encode(normalized);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 28);
    return `ai_${hex}`;
  }
  return `ai_${fnv1aHex(normalized)}`;
}

function sanitizeIdeaPayload(input: UserIdeaInput): Record<string, unknown> {
  const cleanStrings = normalizeStringFieldsNfc({
    title: input.title.trim().slice(0, 300),
    description: (input.description ?? '').trim().slice(0, 4000),
    mainMessage: (input.mainMessage ?? '').trim().slice(0, 1000),
    audience: (input.audience ?? '').trim().slice(0, 500),
    groupId: (input.groupId ?? '').trim().slice(0, 128),
    angle: (input.angle ?? '').trim().slice(0, 1000),
    topic: (input.topic ?? '').trim().slice(0, 500),
  });

  const cleanGenres = (input.genreIds ?? [])
    .map((g) => String(g).normalize('NFC').trim().slice(0, 64))
    .filter(Boolean)
    .slice(0, 10);

  return {
    ...cleanStrings,
    genreIds: cleanGenres,
    source: input.source === 'user' ? 'user' : 'ai',
  };
}

function mapDocToUserIdea(
  id: string,
  data: Record<string, unknown>
): IdeaCatalogItem {
  return {
    id,
    groupId: String(data.groupId ?? 'g01-lich-su-ban-sac'),
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    mainMessage: String(data.mainMessage ?? ''),
    audience: String(data.audience ?? ''),
    genreIds: Array.isArray(data.genreIds)
      ? data.genreIds.map((g) => String(g))
      : [],
    angle: String(data.angle ?? ''),
    topic: typeof data.topic === 'string' ? data.topic : undefined,
    source: data.source === 'user' ? 'user' : 'ai',
    createdAt: timestampToIso(data.createdAt),
  };
}

const inFlightIdeaSaves = new Map<string, Promise<IdeaCatalogItem>>();

export async function listUserIdeas(
  uid: string,
  maxItems = 200
): Promise<IdeaCatalogItem[]> {
  const path = `users/${uid}/ideas`;
  const safeLimit = Math.min(200, Math.max(1, maxItems));
  try {
    const q = query(
      collection(db, 'users', uid, 'ideas'),
      orderBy('createdAt', 'desc'),
      limit(safeLimit)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDocToUserIdea(d.id, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserIdea(
  uid: string,
  input: UserIdeaInput
): Promise<IdeaCatalogItem> {
  const ideaId = await computeIdeaDocId(input.title);
  const flightKey = `${uid}:${ideaId}`;
  const pending = inFlightIdeaSaves.get(flightKey);
  if (pending) {
    return pending;
  }

  const run = (async (): Promise<IdeaCatalogItem> => {
    const path = `users/${uid}/ideas/${ideaId}`;
    const payload = sanitizeIdeaPayload(input);
    try {
      await setDoc(doc(db, 'users', uid, 'ideas', ideaId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
      sessionFirestoreWriteCount += 1;
      return mapDocToUserIdea(ideaId, {
        ...payload,
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }
  })();

  inFlightIdeaSaves.set(flightKey, run);
  try {
    return await run;
  } finally {
    inFlightIdeaSaves.delete(flightKey);
  }
}

export async function batchSaveUserIdeas(
  uid: string,
  inputs: readonly UserIdeaInput[],
  existingIds: ReadonlySet<string> = new Set()
): Promise<IdeaCatalogItem[]> {
  const prepared: Array<{ id: string; payload: Record<string, unknown> }> = [];
  const seenIds = new Set(existingIds);

  for (const input of inputs) {
    const id = await computeIdeaDocId(input.title);
    if (seenIds.has(id)) {
      continue;
    }
    seenIds.add(id);
    prepared.push({ id, payload: sanitizeIdeaPayload(input) });
  }

  if (prepared.length === 0) {
    return [];
  }

  const batch = writeBatch(db);
  for (const entry of prepared) {
    const ref = doc(db, 'users', uid, 'ideas', entry.id);
    batch.set(ref, {
      ...entry.payload,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    sessionFirestoreWriteCount += 1;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/ideas`);
  }

  const nowIso = new Date().toISOString();
  return prepared.map((entry) =>
    mapDocToUserIdea(entry.id, { ...entry.payload, createdAt: nowIso })
  );
}

export async function deleteUserIdea(
  uid: string,
  ideaId: string
): Promise<void> {
  const path = `users/${uid}/ideas/${ideaId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'ideas', ideaId));
    sessionFirestoreWriteCount += 1;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
