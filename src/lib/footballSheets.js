/** Chargement des données football du site (index + championnats à la demande). */
import { unpackMatches } from './footballData.js'

const cache = new Map()

function load(file) {
  if (!cache.has(file)) {
    const request = fetch(`/data/foot/${file}.json`, { cache: 'no-cache' })
      .then((response) => {
        if (!response.ok) throw new Error('Statistiques momentanément indisponibles.')
        return response.json()
      })
      .catch((error) => {
        cache.delete(file) // un nouvel essai doit pouvoir réussir
        throw error
      })
    cache.set(file, request)
  }
  return cache.get(file)
}

export const loadFootballIndex = () => load('index')
export const loadLeagueMatches = async (id) => unpackMatches((await load(id)).matches)
