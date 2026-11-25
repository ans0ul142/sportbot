import { Component } from 'react'

/**
 * Filet de sécurité : si un composant lève une erreur à l'exécution,
 * l'application affiche un écran lisible au lieu d'une page blanche.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    // En production, envoyez plutôt l'erreur à votre service de monitoring.
    console.error('[Pronobot] erreur non gérée :', error, info?.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children

    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-dark-bg px-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-accent-red/30 bg-accent-red/10">
          <span className="font-archivo text-2xl font-black text-accent-red">!</span>
        </div>
        <h1 className="mt-5 font-archivo text-2xl font-black text-white">
          Quelque chose s'est mal passé
        </h1>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-gray-400">
          Une erreur inattendue a interrompu l'affichage. Vos données locales (compte, panier,
          analyses) ne sont pas affectées.
        </p>

        <pre className="mt-4 max-w-lg overflow-auto rounded-lg border border-white/8 bg-black/40 p-3 text-left font-mono text-[0.62rem] leading-relaxed text-gray-500">
          {String(this.state.error?.message || this.state.error)}
        </pre>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => window.location.reload()}
            className="rounded-lg bg-gradient-to-r from-accent-red-hi to-accent-red-deep px-4 py-2.5 font-mono text-[0.62rem] font-bold uppercase tracking-[0.1em] text-white"
          >
            Recharger la page
          </button>
          <a
            href="/"
            className="rounded-lg border border-white/10 px-4 py-2.5 font-mono text-[0.62rem] uppercase tracking-[0.1em] text-gray-300"
          >
            Retour à l'accueil
          </a>
        </div>
      </div>
    )
  }
}
