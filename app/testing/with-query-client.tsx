import { QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { createQueryClient } from '../http/query-client';

/** A spec's own query client, as the app's root provides one, so no cache outlives the spec. */
export function WithQueryClient({ children }: { readonly children: ReactNode }) {
  return <QueryClientProvider client={createQueryClient()}>{children}</QueryClientProvider>;
}
