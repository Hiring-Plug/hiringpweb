import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { Routes, Route, useLocation, useNavigate, Navigate } from 'react-router-dom'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import Home from './pages/Home'
import About from './pages/About'
import Projects from './pages/Projects'
import Solutions from './pages/Solutions'
import Resources from './pages/Resources'
import Admin from './pages/Admin'
import Communities from './pages/Communities'
import Login from './pages/Login'
import Signup from './pages/Signup'
import BdSignup from './pages/BdSignup'
import VerifyBd from './pages/VerifyBd'
import LegalDocument from './pages/LegalDocument'
import Onboarding from './pages/Onboarding'
import Litepaper from './pages/Litepaper'
import DashboardLayout from './components/DashboardLayout'
import Dashboard from './pages/dashboard/Dashboard'
import Profile from './pages/dashboard/Profile'
import PublicProfile from './pages/PublicProfile'
import Messages from './pages/dashboard/Messages'
import Freelance from './pages/dashboard/Freelance'
import AppProjects from './pages/dashboard/AppProjects'
import Jobs from './pages/dashboard/Jobs'
import JobDetail from './pages/dashboard/JobDetail'
import Applications from './pages/dashboard/Applications'
import Settings from './pages/dashboard/Settings'
import ProjectVerification from './pages/dashboard/ProjectVerification'
import BdDashboard from './pages/dashboard/BdDashboard'
import ProtectedRoute from './components/ProtectedRoute'
import ErrorBoundary from './components/ErrorBoundary'
import ScrollToTop from './components/ScrollToTop'
import { DataProvider } from './context/DataContext'
import { AuthProvider } from './context/AuthContext'
import { ToastProvider } from './context/ToastContext'
import { ConfirmProvider } from './components/ConfirmDialog'
import { useAuth } from './context/useAuth'
import { getPendingApply } from './utils/pendingApply'
import { captureReferralFromUrl } from './utils/referral'

import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RainbowKitProvider, darkTheme } from '@rainbow-me/rainbowkit'
import { config } from './utils/wagmi'

const queryClient = new QueryClient()

function ReferralCaptureHandler() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const captured = captureReferralFromUrl(search);
    const params = new URLSearchParams(search);
    if (pathname === '/' && params.get('ref') && captured) {
      navigate(`/signup?role=project&ref=${encodeURIComponent(captured)}`, { replace: true });
    }
  }, [pathname, search, navigate]);
  return null;
}

// Sub-component to handle global redirects, placed INSIDE AuthProvider
function AuthRedirectHandler() {
  const auth = useAuth();
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const user = auth?.user;
  const loading = auth?.loading;

  useEffect(() => {
    if (auth && !loading && user && (pathname === '/login' || pathname === '/signup')) {
      try {
        if (pathname === '/login' && sessionStorage.getItem('hp_choosing_profile') === '1') {
          return;
        }
      } catch {
        // Ignore
      }
      const needsOnboarding = user.user_metadata?.onboarding_completed === false;
      if (needsOnboarding) {
        navigate('/onboarding');
        return;
      }
      const params = new URLSearchParams(search);
      const nextParam = params.get('next');
      const pending = getPendingApply();
      if (pending?.returnTo) {
        navigate(pending.returnTo);
      } else if (nextParam && nextParam.startsWith('/')) {
        navigate(nextParam);
      } else {
        navigate('/app/profile');
      }
    }
  }, [auth, user, loading, pathname, search, navigate]);

  return null;
}

function BdOnlyRoute() {
  const { user } = useAuth();
  const [status, setStatus] = useState('checking'); // 'checking' | 'allowed' | 'denied'

  useEffect(() => {
    if (!user?.id || !supabase) {
      return;
    }
    let cancelled = false;
    supabase
      .from('profiles')
      .select('active_profile, role, account_type')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        const active = data?.active_profile || data?.role || user.user_metadata?.active_profile || user.user_metadata?.role;
        setStatus(active === 'bd' ? 'allowed' : 'denied');
      })
      .catch(() => {
        if (!cancelled) setStatus('denied');
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.user_metadata]);

  if (!user?.id || !supabase || status === 'denied') {
    return <Navigate to="/app/dashboard" replace />;
  }
  if (status === 'checking') {
    return <div style={{ color: '#fff', padding: '2rem' }}>Checking access...</div>;
  }
  return <BdDashboard />;
}

function App() {
  const { pathname } = useLocation();
  const isConfigured = !!supabase;

  if (!isConfigured) {
    return (
      <div style={{
        backgroundColor: '#000',
        color: '#fff',
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
        textAlign: 'center',
        fontFamily: 'system-ui, sans-serif'
      }}>
        <h1 style={{ color: '#ED5000', marginBottom: '1rem' }}>Configuration Missing</h1>
        <p style={{ maxWidth: '600px', lineHeight: '1.6', color: '#888' }}>
          Sustainable environment variables are missing. Please add <strong>VITE_SUPABASE_URL</strong> and <strong>VITE_SUPABASE_ANON_KEY</strong> to your environment settings.
        </p>
        <div style={{ marginTop: '2rem', padding: '1rem', border: '1px solid #333', borderRadius: '8px', backgroundColor: '#111', textAlign: 'left' }}>
          <code style={{ fontSize: '0.9rem' }}>
            // Required Variables:<br />
            VITE_SUPABASE_URL=your_project_url<br />
            VITE_SUPABASE_ANON_KEY=your_anon_key
          </code>
        </div>
        <p style={{ marginTop: '2rem', fontSize: '0.8rem', color: '#444' }}>
          After adding these variables, please redeploy your application.
        </p>
      </div>
    );
  }

  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider theme={darkTheme({
          accentColor: '#ED5000',
          accentColorForeground: 'white',
          borderRadius: 'large',
          fontStack: 'system',
          overlayBlur: 'small',
        })}>
          <ErrorBoundary>
            <DataProvider>
              <AuthProvider>
                <AuthRedirectHandler />
                <ReferralCaptureHandler />
                <ToastProvider>
                  <ConfirmProvider>
                    <ScrollToTop />
                    <div className="app-container">
                      {/* Hide Navbar/Footer for Admin, Onboarding AND Dashboard routes to give full app feel */}
                      {!pathname.startsWith('/3476admin2025') && !pathname.startsWith('/app') && !pathname.startsWith('/onboarding') && <Navbar />}

                      <main style={{ minHeight: '80vh' }}>
                        <Routes>
                          {/* Public Routes */}
                          <Route path="/" element={<Home />} />
                          <Route path="/about" element={<About />} />
                          <Route path="/solutions" element={<Solutions />} />
                          <Route path="/resources" element={<Resources />} />
                          <Route path="/projects" element={<Projects />} />
                          <Route path="/jobs/:id" element={<JobDetail />} />

                          <Route path="/communities" element={<Communities />} />
                          <Route path="/login" element={<Login />} />
                          <Route path="/signup" element={<Signup />} />
                          <Route path="/bd/signup" element={<BdSignup />} />
                          <Route path="/verify-bd" element={<VerifyBd />} />
                          <Route path="/onboarding" element={
                            <ProtectedRoute>
                              <Onboarding />
                            </ProtectedRoute>
                          } />
                          <Route path="/litepaper" element={<Litepaper />} />
                          <Route path="/terms" element={<LegalDocument type="terms" />} />
                          <Route path="/privacy" element={<LegalDocument type="privacy" />} />
                          <Route path="/bd-terms" element={<LegalDocument type="bdTerms" />} />
                          <Route path="/u/:username" element={<PublicProfile />} />

                          {/* Protected App Routes */}
                          <Route path="/app" element={
                            <ProtectedRoute>
                              <DashboardLayout />
                            </ProtectedRoute>
                          }>
                            <Route path="dashboard" element={<Dashboard />} />
                            <Route path="profile" element={<Profile />} />
                            <Route path="messages" element={<Messages />} />
                            <Route path="freelance" element={<Freelance />} />
                            <Route path="projects" element={<AppProjects />} />
                            <Route path="jobs" element={<Jobs />} />
                            <Route path="jobs/:id" element={<JobDetail />} />
                            <Route path="applications" element={<Applications />} />
                            <Route path="verification" element={<ProjectVerification />} />
                            <Route path="bd" element={<BdOnlyRoute />} />
                            <Route path="settings" element={<Settings />} />
                            {/* Redirect /app to /app/dashboard */}
                            <Route index element={<Navigate to="dashboard" replace />} />
                          </Route>

                          {/* Admin Routes */}
                          <Route path="/3476admin2025" element={<Admin />} />
                          <Route path="*" element={<Navigate to="/" replace />} />
                        </Routes>
                      </main>
                      {!pathname.startsWith('/3476admin2025') && !pathname.startsWith('/app') && !pathname.startsWith('/onboarding') && pathname !== '/litepaper' && <Footer />}
                    </div>
                  </ConfirmProvider>
                </ToastProvider>
              </AuthProvider>
            </DataProvider>
          </ErrorBoundary>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}

export default App
