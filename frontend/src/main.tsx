import { StrictMode, useEffect, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Redirect, Route, Switch } from 'wouter';
import { AuthProvider, useAuth } from './app/auth-context';
import { Layout, LoadingPage } from './components/layout';
import { AuthPage } from './features/auth/auth-page';
import { DashboardPage } from './features/dashboard/dashboard-page';
import { HistoryPage } from './features/practice/history-page';
import { PracticeSessionPage } from './features/practice/practice-session-page';
import { PracticeSetupPage } from './features/practice/practice-setup-page';
import { UploadDetailPage } from './features/uploads/upload-detail-page';
import './styles/style.css';

function Protected({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingPage />;
  if (!user) return <Redirect to="/login" />;
  return <Layout>{children}</Layout>;
}

function AppRoutes() {
  useEffect(() => {
    // Wouter emits pushState on new navigation. Leave Back and Forward to the browser.
    const scrollToStart = () => window.scrollTo(0, 0);
    window.addEventListener('pushState', scrollToStart);
    return () => window.removeEventListener('pushState', scrollToStart);
  }, []);

  return (
    <Switch>
      <Route path="/login"><AuthPage mode="login" /></Route>
      <Route path="/register"><AuthPage mode="register" /></Route>
      <Route path="/"><Protected><DashboardPage /></Protected></Route>
      <Route path="/uploads/:id">
        {({ id }) => <Protected><UploadDetailPage key={id} id={id} /></Protected>}
      </Route>
      <Route path="/practice"><Protected><PracticeSetupPage /></Protected></Route>
      <Route path="/practice/session/:id">
        {({ id }) => <Protected><PracticeSessionPage key={id} id={id} /></Protected>}
      </Route>
      <Route path="/history"><Protected><HistoryPage /></Protected></Route>
      <Route>
        <Protected>
          <section className="panel empty-panel">
            <h1>Page not found</h1>
            <p>Check the address and try again.</p>
          </section>
        </Protected>
      </Route>
    </Switch>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('React root element is missing');
createRoot(root).render(
  <StrictMode>
    <AuthProvider><AppRoutes /></AuthProvider>
  </StrictMode>,
);
