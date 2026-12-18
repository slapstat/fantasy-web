import {
  aiProjectionLocked,
  readsWholeBoard,
} from '../../src/app/shared/premium/ai-projection-rules';
import { entitlements } from '../app-services';
import { useValue } from '../store';

/** Whether this account still has to buy the AI projection, and what the BFF serves it of it. */
export interface AiProjectionAccess {
  /** Nothing is locked until the plan has been read; a read that failed counts as read. */
  readonly locked: boolean;
  /** Whether the model's whole board is served, not only the free teaser; null until known. */
  readonly readsWholeBoard: boolean | null;
}

/**
 * Angular's `AiProjectionAccess` (`shared/premium/ai-projection-access.ts`, whose comment says why
 * one answer serves every page that offers the AI projection, and why locked is not hidden), read
 * from the account's plan as it stands. The rules are the ones Angular's reads
 * (`ai-projection-rules.ts`), so the two apps cannot lock it on different terms.
 */
export function useAiProjectionAccess(): AiProjectionAccess {
  const plan = useValue(entitlements.snapshot);
  return { locked: aiProjectionLocked(plan), readsWholeBoard: readsWholeBoard(plan) };
}
