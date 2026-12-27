import { adminGuard } from '../../session/guards';
import { deferredModule } from '../../shared/defer';
import { LoadingIndicator } from '../../shared/loading-indicator/loading-indicator';

/** For whoever builds the app: reached by address only, and by an admin only. */
export const clientLoader = adminGuard;

/** Loaded on its own, with the theme: every component there is, which no other page should carry. */
const useDesignSystemPage = deferredModule(() => import('./design-system-page'));

export default function DesignSystem() {
  const page = useDesignSystemPage();
  return page ? <page.DesignSystemPage /> : <LoadingIndicator />;
}
