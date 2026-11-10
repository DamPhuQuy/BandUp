import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Redirect, Route, Switch } from 'wouter';
import { AuthProvider, useAuth } from './app/auth-context';
import { Layout, LoadingPage } from './components/layout';
import { AuthPage } from './pages/auth-page';
import { DashboardPage } from './pages/dashboard-page';
import { HistoryPage } from './pages/history-page';
import { PracticePage, PracticeSessionPage } from './pages/practice-pages';
import { UploadDetailPage } from './pages/upload-detail-page';
import './styles/style.css';

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingPage />;
  if (!user) return <Redirect to="/login" />;
  return <Layout>{children}</Layout>;
}

function AppRoutes() {
  return <Switch>
    <Route path="/login"><AuthPage mode="login" /></Route>
    <Route path="/register"><AuthPage mode="register" /></Route>
    <Route path="/"><Protected><DashboardPage /></Protected></Route>
    <Route path="/uploads/:id">{(params) => <Protected><UploadDetailPage id={params.id} /></Protected>}</Route>
    <Route path="/practice"><Protected><PracticePage /></Protected></Route>
    <Route path="/practice/session/:id">{(params) => <Protected><PracticeSessionPage id={params.id} /></Protected>}</Route>
    <Route path="/history"><Protected><HistoryPage /></Protected></Route>
    <Route><Protected><section className="panel empty-panel"><div className="empty-icon">!</div><h1>Không tìm thấy trang</h1><p>Đường dẫn này không tồn tại.</p></section></Protected></Route>
  </Switch>;
}

function App() {
  return <AuthProvider><AppRoutes /></AuthProvider>;
}

const root = document.getElementById('root');
if (!root) throw new Error('React root element is missing');
createRoot(root).render(<StrictMode><App /></StrictMode>);
