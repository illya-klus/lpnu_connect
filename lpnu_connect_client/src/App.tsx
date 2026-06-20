import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import RequireAuth from "./components/RequireAuth";
import Layout from "./components/Layout";

import Landing from "./pages/Landing";
import Auth from "./pages/Auth";
import Home from "./pages/Home";
import Inbox from "./pages/inbox/Inbox";
import Community from "./pages/Community";
import Schedule from "./pages/Schedule";
import Profile from "./pages/Profile";
import Admin from "./pages/Admin";
import LabRequests from "./pages/LabRequests";
import People from "./pages/People";
import { ActiveChatProvider } from "./context/ActiveChatContext";
import { NotificationProvider } from "./context/NotificationContext";
import { ToastProvider } from "./context/ToastContext";

const AuthGate: React.FC = () => {
  const { isAuthenticated, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f3f2ef] text-[#666666]">
        Loading…
      </div>
    );
  }
  if (isAuthenticated) return <Navigate to="/feed" replace />;
  return <Auth />;
};

const AppContent: React.FC = () => (
  <BrowserRouter>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<AuthGate />} />

      <Route element={<RequireAuth />}>
        <Route element={<Layout />}>
          <Route path="/feed" element={<Home />} />
          <Route path="/inbox" element={<Inbox />} />
          <Route path="/community" element={<Community />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/labs" element={<LabRequests />} />
          <Route path="/people" element={<People />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/profile/:uid" element={<Profile />} />
          <Route path="/admin" element={<Admin />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </BrowserRouter>
);

const App: React.FC = () => (
  <AuthProvider>
    <ToastProvider>
      <ActiveChatProvider>
        <NotificationProvider>
          <AppContent />
        </NotificationProvider>
      </ActiveChatProvider>
    </ToastProvider>
  </AuthProvider>
);

export default App;
