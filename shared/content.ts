export const MAX_AI_HISTORY = 10;

export const WORKFLOW_STATES = [
  'idea',
  'outline',
  'draft',
  'polished',
  'podcastReady',
] as const;

export type WorkflowState = (typeof WORKFLOW_STATES)[number];

export const DEFAULT_WORKFLOW_STATE: WorkflowState = 'idea';

export interface AiHistoryEntry {
  textHash: string;
  step: string;
  timestamp: string | number;
}
