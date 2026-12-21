import { computed, inject, Injectable } from '@angular/core';
import { EntitlementService } from '../../services/entitlement.service';
import { aiProjectionLocked, type PlanRead, readsWholeBoard } from './ai-projection-rules';

/**
 * Whether this account still has to buy the AI projection.
 *
 * <p>One answer for the two pages that offer it — the draft picker and the new-projection page —
 * so they cannot drift into locking the same starting point on different terms. The BFF refuses
 * a model-seeded board and the model's own lines to the same accounts; this is only what the
 * pages draw, and it is deliberately not a security boundary. The rules themselves are
 * `ai-projection-rules.ts`, which React's pages read too.
 *
 * <p>Locked is not the same as hidden. The card stays on both pages, marked and sold: someone
 * who cannot see the thing has no reason to pay for it. `FeatureService.aiProjection` is what
 * genuinely hides it, and it is a different question: an environment that does not serve the
 * model has nothing to sell either.
 */
@Injectable({ providedIn: 'root' })
export class AiProjectionAccess {
  private readonly entitlement = inject(EntitlementService);

  private readonly plan = computed<PlanRead>(() => ({
    premium: this.entitlement.premium(),
    loadState: this.entitlement.loadState(),
  }));

  /** Nothing is locked until the entitlement has landed (`aiProjectionLocked` says why). */
  readonly locked = computed(() => aiProjectionLocked(this.plan()));

  /**
   * Whether the BFF serves this account the model's whole board, and not only the free teaser;
   * null until the entitlement has landed (`readsWholeBoard` says why).
   */
  readonly readsWholeBoard = computed<boolean | null>(() => readsWholeBoard(this.plan()));
}
