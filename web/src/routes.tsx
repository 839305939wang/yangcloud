import type { ReactNode } from 'react';
import { Route, Routes } from 'react-router-dom';
import OverviewPage from './pages/Overview';
import AgentsPage from './pages/Agents';
import AgentEditorPage from './pages/AgentEditor';
import TemplatesPage from './pages/Templates';
import SessionsPage from './pages/Sessions';
import SessionDetailPage from './pages/SessionDetail';
import AnswerBookmarksPage from './pages/AnswerBookmarks';
import SavedAnswerPage from './pages/SavedAnswer';
import DeploymentsPage from './pages/Deployments';
import EnvironmentsPage from './pages/Environments';
import FilesPage from './pages/Files';
import AttachmentsPage from './pages/Attachments';
import SkillsPage from './pages/Skills';
import MemoryPage from './pages/Memory';
import ApiKeysPage from './pages/ApiKeys';
import ModelsPage from './pages/Models';
import UsagePage from './pages/Usage';
import WebhooksPage from './pages/Webhooks';
import ApiReferencePage from './pages/ApiReference';
import NotFound from './layout/NotFound';
import ObservabilityPage from './pages/Observability';
import { ArchitecturePage } from './pages/Architecture';
import WorkspacePage from './pages/WorkspacePage';
import AccountPage from './pages/AccountPage';

type AppRoute = { path: string; element: ReactNode };

const APP_ROUTES: AppRoute[] = [
  { path: '/', element: <OverviewPage /> },
  { path: '/templates', element: <TemplatesPage /> },
  { path: '/agents', element: <AgentsPage /> },
  { path: '/agents/new', element: <AgentEditorPage /> },
  { path: '/agents/:id', element: <AgentEditorPage /> },
  { path: '/sessions', element: <SessionsPage /> },
  { path: '/sessions/:id', element: <SessionDetailPage /> },
  { path: '/bookmarks', element: <AnswerBookmarksPage /> },
  { path: '/bookmarks/:id', element: <SavedAnswerPage /> },
  { path: '/deployments', element: <DeploymentsPage /> },
  { path: '/environments', element: <EnvironmentsPage /> },
  { path: '/files', element: <FilesPage /> },
  { path: '/attachments', element: <AttachmentsPage /> },
  { path: '/skills', element: <SkillsPage /> },
  { path: '/memory', element: <MemoryPage /> },
  { path: '/api-keys', element: <ApiKeysPage /> },
  { path: '/models', element: <ModelsPage /> },
  { path: '/usage', element: <UsagePage /> },
  { path: '/architecture', element: <ArchitecturePage /> },
  { path: '/observability', element: <ObservabilityPage /> },
  { path: '/workspace', element: <WorkspacePage /> },
  { path: '/account', element: <AccountPage /> },
  { path: '/webhooks', element: <WebhooksPage /> },
  { path: '/api-reference', element: <ApiReferencePage /> },
  { path: '*', element: <NotFound /> },
 ];

export default function AppRoutes() {
  return <Routes>{APP_ROUTES.map(route => <Route key={route.path} path={route.path} element={route.element} />)}</Routes>;
}
