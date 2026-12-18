import { type RouteConfig, route } from '@react-router/dev/routes';

// Each route here is owned by React in route-owners.json too, or nginx never sends its URL to
// React; routes.spec.ts fails when the two disagree.
export default [route('*', 'routes/other-app.tsx')] satisfies RouteConfig;
