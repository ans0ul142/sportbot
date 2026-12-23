import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { authReturn } from './lib/supabase'
import { BasketProvider } from './lib/basket'
import AppLayout from './components/AppLayout'
import PublicLayout from './components/PublicLayout'
import RouteTitle from './components/RouteTitle'
import PageLoader from './components/PageLoader'
import RequireAdmin from './components/RequireAdmin'
import { RequireAccess } from './components/Locked'

// Routes lazy : le bundle initial ne contient que le shell, les layouts et React.
const Funnel = lazy(() => import('./pages/Funnel'))
const Auth = lazy(() => import('./pages/Auth'))
const NewPassword = lazy(() => import('./pages/NewPassword'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Analyse = lazy(() => import('./pages/Analyse'))
const Strategie = lazy(() => import('./pages/Strategie'))
const ComboDetail = lazy(() => import('./pages/ComboDetail'))
const Matches = lazy(() => import('./pages/Matches'))
const Pronos = lazy(() => import('./pages/Pronos'))
const Profile = lazy(() => import('./pages/Profile'))
const Basket = lazy(() => import('./pages/Basket'))
const Subscription = lazy(() => import('./pages/Subscription'))
const PaymentSuccess = lazy(() => import('./pages/PaymentSuccess'))
const Blog = lazy(() => import('./pages/Blog'))
const BlogArticle = lazy(() => import('./pages/BlogArticle'))
const Legal = lazy(() => import('./pages/Legal'))
const Presentation = lazy(() => import('./pages/Presentation'))
const History = lazy(() => import('./pages/History'))
const Install = lazy(() => import('./pages/Install'))
const Admin = lazy(() => import('./pages/Admin'))
const CotesAnormales = lazy(() => import('./pages/CotesAnormales'))
const Partner = lazy(() => import('./pages/Partner'))
const NotFound = lazy(() => import('./pages/NotFound'))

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

/** Si le lien de réinitialisation ouvre une autre page, on amène à la bonne. */
function RecoveryRedirect() {
  const navigate = useNavigate()
  useEffect(() => {
    if (authReturn.recovery) navigate('/nouveau-mot-de-passe', { replace: true })
    // Une seule fois, à l'ouverture du lien.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

export default function App() {
  return (
    <AuthProvider>
      <BasketProvider>
        <RouteTitle />
        <RecoveryRedirect />
        <Suspense fallback={<PageLoader />}>
          <Routes>
          {/* Tunnel public */}
          <Route path="/" element={<Funnel />} />
          <Route path="/login" element={<Auth />} />
          <Route path="/nouveau-mot-de-passe" element={<NewPassword />} />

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
            <Route path="/dashboard/analyse" element={<RequireAccess title="Les analyses" text="Fiche de match, mode expert, Analyse Pro et direct : réservés aux abonnés."><Analyse /></RequireAccess>} />
            <Route path="/dashboard/strategie" element={<RequireAccess title="La Stratégie" text="Les règles et leurs cotes minimum sont réservées aux abonnés."><Strategie /></RequireAccess>} />
            <Route path="/dashboard/matchs" element={<Matches />} />
            <Route path="/dashboard/live" element={<Navigate to="/dashboard/analyse?tab=live" replace />} />
            <Route path="/dashboard/pronos" element={<RequireAccess title="Tes pronos sur mesure" text="Combiné personnalisé et Sécurisé 50 : réservés aux abonnés."><Pronos /></RequireAccess>} />
            <Route path="/dashboard/profil" element={<Profile />} />
            <Route path="/dashboard/historique" element={<History embedded />} />
            <Route path="/combines/:id" element={<ComboDetail />} />
            <Route path="/basket" element={<Basket />} />
            <Route path="/partenaires" element={<Partner />} />
            <Route
              path="/dashboard/cotes"
              element={
                <RequireAdmin>
                  <CotesAnormales />
                </RequireAdmin>
              }
            />
            <Route
              path="/admin"
              element={
                <RequireAdmin>
                  <Admin />
                </RequireAdmin>
              }
            />
          </Route>

          <Route path="/payment-success" element={<PaymentSuccess />} />
          <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </BasketProvider>
    </AuthProvider>
  )
}
