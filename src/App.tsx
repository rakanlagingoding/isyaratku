import { Navigate, Route, Routes } from 'react-router-dom';
import BottomNav from './components/BottomNav';
import TranslatePage from './pages/TranslatePage';
import ConversationPage from './pages/ConversationPage';
import LearnPage from './pages/LearnPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  return (
    <div className="relative h-dvh bg-bg pt-[env(safe-area-inset-top)] text-ink">
      <main className="h-full overflow-y-auto pb-(--tabbar)">
        <Routes>
          <Route path="/" element={<TranslatePage />} />
          <Route path="/percakapan" element={<ConversationPage />} />
          <Route path="/belajar" element={<LearnPage />} />
          <Route path="/pengaturan" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <BottomNav />
    </div>
  );
}
