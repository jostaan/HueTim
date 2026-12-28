import { GoogleGenAI } from '@google/genai';
import {
  MODEL_DISCOVERY_TTL_MS,
  PAID_ONLY_TEXT_MODELS,
  TEXT_CHAIN,
  TEXT_MODEL_TIERS,
  type TextModelCandidate,
} from '../../config/ai.ts';

const KNOWN_SCORES = new Map<string, number>(
  TEXT_MODEL_TIERS.map((entry) => [entry.model, entry.score])
);

const PAID_MODEL_SCORES = new Map<string, number>([
  ['gemini-4-carbon', 490],
  ['gemini-4-neon', 470],
  ['gemini-4-argon', 440],
]);

const PAID_MODEL_SET = new Set<string>(PAID_ONLY_TEXT_MODELS);

const NON_TEXT_TOKENS = [
  '-tts',
  '-image',
  '-live',
  '-native-audio',
  '-transcribe',
  '-embedding',
  '-omni',
  '-robotics',
  '-computer-use',
  '-audio',
  '-vision',
  'lyria',
  'genie',
  'decision',
  'veo',
  'imagen',
  'learnlm',
  'aqa',
  'gemma',
  'deep-research',
  'antigravity',
];

const DEPRECATED_PREFIXES = [
  'gemini-1.',
  'gemini-2.0',
  'gemini-pro',
  'gemini-exp',
];

const AUTO_DISCOVERY_SAFE_PATTERN =
  /^gemini-(?:helium|4-hydrogen|[3-9]\.\d+-flash(?:-lite)?)$/;

const DISCOVERY_ERROR_BACKOFF_MS = 5 * 60_000;

export function normalizeModelId(raw: string): string {
  return raw.trim().toLowerCase().replace(/^models\//, '');
}

export function isEligibleFreeTextModel(
  rawModelId: string,
  options?: { includePaidModels?: boolean }
): boolean {
  const modelId = normalizeModelId(rawModelId);
  if (!modelId.startsWith('gemini-')) {
    return false;
  }

  for (const prefix of DEPRECATED_PREFIXES) {
    if (modelId === prefix || modelId.startsWith(prefix)) {
      return false;
    }
  }

  for (const token of NON_TEXT_TOKENS) {
    if (modelId.includes(token)) {
      return false;
    }
  }

  if (!options?.includePaidModels && PAID_MODEL_SET.has(modelId)) {
    return false;
  }

  return true;
}

export function scoreTextModel(rawModelId: string): number {
  const modelId = normalizeModelId(rawModelId);

  const known = KNOWN_SCORES.get(modelId);
  if (known !== undefined) {
    return known;
  }

  const paid = PAID_MODEL_SCORES.get(modelId);
  if (paid !== undefined) {
    return paid;
  }

  // Dynamic semantic version scoring for future Gemini text releases
  const versionMatch = modelId.match(/^gemini-(\d+)(?:\.(\d+))?(?:-(.+))?$/);
  if (!versionMatch) {
    return 0;
  }

  const major = Number(versionMatch[1]);
  const minor = versionMatch[2] ? Number(versionMatch[2]) : 0;
  const suffix = versionMatch[3] ?? '';

  let score = major * 100 + minor * 10;

  if (suffix.includes('lite')) {
    score -= 10;
  }
  if (suffix.includes('preview') || suffix.includes('experimental')) {
    score -= 2;
  }

  return score;
}

export function rankTextModelCandidates(
  availableIds: readonly string[],
  baseChain: readonly TextModelCandidate[] = TEXT_CHAIN,
  options?: {
    includePaidModels?: boolean;
    includeDiscoveredUnknown?: boolean;
  }
): TextModelCandidate[] {
  if (availableIds.length === 0) {
    return [...baseChain];
  }

  const baseMap = new Map<string, TextModelCandidate>(
    baseChain.map((item) => [normalizeModelId(item.model), item])
  );

  const uniqueEligible = new Set<string>();
  for (const raw of availableIds) {
    const id = normalizeModelId(raw);
    if (!isEligibleFreeTextModel(id, options)) {
      continue;
    }

    const inBase = baseMap.has(id);
    const isKnownPaid =
      Boolean(options?.includePaidModels) && PAID_MODEL_SET.has(id);
    const allowUnknown = Boolean(options?.includeDiscoveredUnknown);
    if (
      inBase ||
      isKnownPaid ||
      (allowUnknown && AUTO_DISCOVERY_SAFE_PATTERN.test(id))
    ) {
      uniqueEligible.add(id);
    }
  }

  if (uniqueEligible.size === 0) {
    return [...baseChain];
  }

  const ranked = Array.from(uniqueEligible)
    .sort((a, b) => {
      const diff = scoreTextModel(b) - scoreTextModel(a);
      if (diff !== 0) {
        return diff;
      }
      return a.localeCompare(b);
    })
    .map<TextModelCandidate>((modelId) => {
      const existing = baseMap.get(modelId);
      if (existing) {
        return { ...existing };
      }
      return { model: modelId };
    });

  return ranked;
}

export type ListModelsFn = (apiKey: string) => Promise<string[]>;

async function defaultListModels(apiKey: string): Promise<string[]> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  const pager = await ai.models.list({ config: { pageSize: 100 } });
  const ids: string[] = [];
  for await (const model of pager) {
    const name = typeof model.name === 'string' ? model.name : '';
    const supported = model.supportedActions;
    const supportsGenerate =
      !Array.isArray(supported) ||
      supported.length === 0 ||
      supported.includes('generateContent');
    if (name && supportsGenerate) {
      ids.push(normalizeModelId(name));
    }
  }
  return ids;
}

export interface ModelChainResolver {
  getCachedChain: () => readonly TextModelCandidate[];
  resolveActiveChain: (options?: {
    apiKey?: string | null;
    forceRefresh?: boolean;
  }) => Promise<readonly TextModelCandidate[]>;
  reset: () => void;
}

export function createModelChainResolver(config?: {
  baseChain?: readonly TextModelCandidate[];
  ttlMs?: number;
  errorBackoffMs?: number;
  includeDiscoveredUnknown?: boolean;
  now?: () => number;
  listModelsFn?: ListModelsFn;
}): ModelChainResolver {
  const baseChain = config?.baseChain ?? TEXT_CHAIN;
  const ttlMs = config?.ttlMs ?? MODEL_DISCOVERY_TTL_MS;
  const errorBackoffMs = config?.errorBackoffMs ?? DISCOVERY_ERROR_BACKOFF_MS;
  const includeDiscoveredUnknown = config?.includeDiscoveredUnknown ?? false;
  const now = config?.now ?? (() => Date.now());
  const listModelsFn = config?.listModelsFn ?? defaultListModels;

  let cachedChain: readonly TextModelCandidate[] = [...baseChain];
  let expiresAtMs = 0;

  return {
    getCachedChain: () => cachedChain,
    resolveActiveChain: async (options) => {
      const apiKey = options?.apiKey?.trim() ?? '';
      if (!apiKey) {
        return cachedChain;
      }

      const currentNow = now();
      if (!options?.forceRefresh && currentNow < expiresAtMs) {
        return cachedChain;
      }

      try {
        const discoveredIds = await listModelsFn(apiKey);
        cachedChain = rankTextModelCandidates(discoveredIds, baseChain, {
          includeDiscoveredUnknown,
        });
        expiresAtMs = currentNow + ttlMs;
      } catch {
        // Keep last valid chain (or static TEXT_CHAIN) and back off briefly.
        expiresAtMs = currentNow + errorBackoffMs;
      }
      return cachedChain;
    },
    reset: () => {
      cachedChain = [...baseChain];
      expiresAtMs = 0;
    },
  };
}

export const defaultModelChainResolver = createModelChainResolver();
