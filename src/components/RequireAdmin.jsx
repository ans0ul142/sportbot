import { Navigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import PageLoader from './PageLoader'

/**
 * Garde de route administrateur : la session et le profil Supabase doivent être
 * chargés, et `profiles.is_admin` doit être strictement vrai.
 * Le contrôle serveur (RLS + RPC approve_manual_payment) reste la référence.
 */
export default function RequireAdmin({ children }) {
  const { user, loading } = useAuth()

  if (loading) return <PageLoader label="Vérification des droits…" />
  if (!user) return <Navigate to="/dashboard" replace />

  const isAdmin =
    user.isAdmin === true ||
    user.is_admin === true ||
    user.profile?.is_admin === true

  if (!isAdmin) return <Navigate to="/dashboard" replace />
  return children
}
