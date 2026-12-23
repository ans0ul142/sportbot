import { useState } from 'react'
import { Apple, Chrome, Download, Share, Smartphone } from 'lucide-react'
import { Button, SectionHead } from '../components/ui'

const TABS = {
  android: {
    label: 'Android',
    browser: 'Chrome',
    icon: Chrome,
    steps: [
      'Ouvre le site dans Chrome.',
      'Appuie sur le menu ⋮ en haut à droite.',
      'Choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».',
      'Confirme : l’icône Kôrô apparaît avec les autres applications.',
    ],
  },
  ios: {
    label: 'iPhone',
    browser: 'Safari',
    icon: Apple,
    steps: [
      'Ouvre le site dans Safari (obligatoire sur iPhone).',
      'Appuie sur le bouton Partager en bas de l’écran.',
      'Fais défiler et choisis « Sur l’écran d’accueil ».',
      'Appuie sur « Ajouter » : l’app s’ouvre en plein écran.',
    ],
  },
}

export default function Install() {
  const [tab, setTab] = useState('android')
  const data = TABS[tab]

  return (
    <div className="mx-auto max-w-2xl px-5 py-12">
      <SectionHead
        label="Application"
        title="Installer Kôrô Kalkul sur ton téléphone"
        description="Kôrô Kalkul est une Progressive Web App : elle s’installe comme une application native, sans passer par un store — et couvre les 5 sports depuis le même écran d’accueil."
        center
      />

      <div className="mt-8 flex justify-center">
        <div className="flex rounded-lg border border-white/8 bg-white/[0.02] p-1">
          {Object.entries(TABS).map(([id, t]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex items-center gap-2 rounded-md px-4 py-2 font-mono text-[0.62rem] uppercase tracking-[0.1em] transition ${
                tab === id ? 'bg-accent-red text-dark-bg' : 'text-gray-400'
              }`}
            >
              <t.icon className="h-3.5 w-3.5" /> {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="card mt-6 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-red/10">
            <Smartphone className="h-6 w-6 text-accent-red" />
          </div>
          <div>
            <div className="font-archivo text-base font-bold text-white">
              Navigateur requis : {data.browser}
            </div>
            <div className="font-mono text-[0.55rem] uppercase tracking-[0.14em] text-gray-500">
              Installation en 4 étapes
            </div>
          </div>
        </div>

        <ol className="mt-6 space-y-4">
          {data.steps.map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border border-accent-red/30 bg-accent-red/10 font-mono text-[0.6rem] font-bold text-accent-red">
                {i + 1}
              </span>
              <span className="pt-0.5 text-[0.84rem] leading-relaxed text-gray-300">{s}</span>
            </li>
          ))}
        </ol>

        <div className="mt-6 flex items-start gap-2 rounded-xl border border-accent-red/15 bg-accent-red/[0.05] p-3.5 text-[0.72rem] leading-relaxed text-gray-400">
          <Share className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-accent-red" />
          Astuce : une fois installée, l’application s’ouvre en plein écran, sans barre d’adresse, et
          se lance directement sur ton tableau de bord.
        </div>
      </div>

      <div className="mt-6 flex justify-center gap-3">
        <Button to="/dashboard">
          <Download className="h-4 w-4" /> Ouvrir le dashboard
        </Button>
      </div>
    </div>
  )
}
