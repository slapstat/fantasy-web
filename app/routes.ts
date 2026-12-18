import { type RouteConfig, layout, route } from '@react-router/dev/routes';

// Each route here is owned by React in route-owners.json too, or nginx never sends its URL to
// React; routes.spec.ts fails when the two disagree.
export default [
  // What Angular's root component draws around its router outlet, around each of React's pages.
  layout('shell/shell.tsx', [
    route('privacy', 'routes/privacy/privacy.tsx'),
    route('terms', 'routes/terms/terms.tsx'),
    route('admin', 'routes/admin/admin.tsx'),
    route('feedback', 'routes/feedback/feedback.tsx'),
    route('home', 'routes/home/home.tsx'),
    route('projections', 'routes/projections/projections.tsx'),
    route('profile', 'routes/profile/profile.tsx'),
  ]),
  route('refunds', 'routes/refunds/refunds.tsx'),
  route('*', 'routes/other-app.tsx'),
] satisfies RouteConfig;
