import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { BasketProvider } from './lib/basket'
import AppLayout from './components/AppLayout'
import PublicLayout from './components/PublicLayout'
import RouteTitle from './components/RouteTitle'

import Funnel from './pages/Funnel'
import Auth from './pages/Auth'
import Dashboard from './pages/Dashboard'
import Analyse from './pages/Analyse'
import Strategie from './pages/Strategie'
import ComboDetail from './pages/ComboDetail'
import Matches from './pages/Matches'
import Pronos from './pages/Pronos'
import Profile from './pages/Profile'
import Basket from './pages/Basket'
import Subscription from './pages/Subscription'
import PaymentSuccess from './pages/PaymentSuccess'
import Blog from './pages/Blog'
import BlogArticle from './pages/BlogArticle'
import Legal from './pages/Legal'
import Presentation from './pages/Presentation'
import History from './pages/History'
import Install from './pages/Install'
import Admin from './pages/Admin'
import Partner from './pages/Partner'
import NotFound from './pages/NotFound'

function RequireAuth({ children }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-dark-bg">
        <span className="font-mono text-[0.62rem] uppercase tracking-[0.16em] text-gray-500">
          Chargement de la session…
        </span>
      </div>
    )
  }

  if (!user) return <Navigate to={`/login?redirect=${encodeURIComponent(location.pathname)}`} replace />
  return children
}

export default function App() {
  return (
    <AuthProvider>
      <BasketProvider>
        <RouteTitle />
        <Routes>
          {/* Tunnel public */}
          <Route path="/" element={<Funnel />} />
          <Route path="/login" element={<Auth />} />

          {/* Site vitrine + blog + légal */}
          <Route element={<PublicLayout />}>
            <Route path="/presentation" element={<Presentation />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/:slug" element={<BlogArticle />} />
            <Route path="/cgu" element={<Legal />} />
            <Route path="/confidentialite" element={<Legal />} />
            <Route path="/mentions-legales" element={<Legal />} />
            <Route path="/remboursement" element={<Legal />} />
            <Route path="/partenaires/conditions" element={<Legal />} />
            <Route path="/abonnement" element={<Subscription />} />
            <Route path="/install" element={<Install />} />
            <Route path="/historique" element={<History />} />
          </Route>

          {/* Application connectée */}
          <Route
            element={
              <RequireAuth>
                <AppLayout />
              </RequireAuth>
            }
          >
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/dashboard/analyse" element={<Analyse />} />
            <Route path="/dashboard/strategie" element={<Strategie />} />
            <Route path="/dashboard/matchs" element={<Matches />} />
            <Route path="/dashboard/live" element={<Navigate to="/dashboard/analyse?tab=live" replace />} />
            <Route path="/dashboard/pronos" element={<Pronos />} />
            <Route path="/dashboard/profil" element={<Profile />} />
            <Route path="/dashboard/historique" element={<History embedded />} />
            <Route path="/combines/:id" element={<ComboDetail />} />
            <Route path="/basket" element={<Basket />} />
            <Route path="/partenaires" element={<Partner />} />
            <Route path="/admin" element={<Admin />} />
          </Route>

          <Route path="/payment-success" element={<PaymentSuccess />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BasketProvider>
    </AuthProvider>
  )
}
