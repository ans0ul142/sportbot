import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import App from './App'
import ErrorBoundary from './components/ErrorBoundary'
import './index.css'

/**
 * En ouverture directe d'un fichier (file://), l'API History est bloquée :
 * on bascule sur HashRouter pour que la version « un seul fichier »
 * (npm run build:single) fonctionne par double-clic.
 */
const isFile = typeof window !== 'undefined' && window.location.protocol === 'file:'
const Router = isFile ? HashRouter : BrowserRouter

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <Router>
        <App />
      </Router>
    </ErrorBoundary>
  </React.StrictMode>,
)
