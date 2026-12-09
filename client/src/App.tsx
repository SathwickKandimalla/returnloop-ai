import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { AppModeProvider } from './context/AppModeContext';
import { AgentActivityPage } from './pages/AgentActivityPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { ItemDetailPage } from './pages/ItemDetailPage';
import { LandingPage } from './pages/LandingPage';
import { RecoveriesPage } from './pages/RecoveriesPage';
import { ReportItemPage } from './pages/ReportItemPage';

export function App() {
  return (
    <AppModeProvider>
      <BrowserRouter>
        <div className="min-h-screen flex flex-col bg-canvas text-ink">
          <Navbar />
          <main id="main-content" className="flex-1">
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/auth" element={<AuthPage />} />
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/report" element={<ReportItemPage />} />
              <Route path="/items/:id" element={<ItemDetailPage />} />
              <Route path="/recoveries" element={<RecoveriesPage />} />
              <Route path="/agents" element={<AgentActivityPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
          <footer className="border-t border-slate-200 bg-white py-6 px-4 text-center text-xs text-slate-500">
            ReturnLoop AI · Lost &amp; Found Detective · Powered by Google Gemini, Firebase, Cloud
            Firestore, Private GCS, Secret Manager &amp; Cloud Run
          </footer>
        </div>
      </BrowserRouter>
    </AppModeProvider>
  );
}

export default App;

