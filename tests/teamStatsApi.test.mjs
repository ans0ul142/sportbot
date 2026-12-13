import test from 'node:test'
import assert from 'node:assert/strict'

import handler from '../api/team-stats.js'

test('/api/team-stats : cache 6 h et repli estimation sans réseau', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => {
    throw new Error('réseau bloqué pour le test')
  }

  const headers = {}
  let payload = ''
  const res = {
    statusCode: 0,
    setHeader(key, value) {
      headers[key] = value
    },
    end(body) {
      payload = body
    },
  }
  const req = {
    url: '/api/team-stats?home=Arsenal&away=Chelsea&league=Premier%20League&sport=football',
    headers: { host: 'localhost' },
  }

  try {
    await handler(req, res)
  } finally {
    globalThis.fetch = originalFetch
  }

  assert.equal(res.statusCode, 200)
  assert.match(headers['Content-Type'], /application\/json/)
  assert.match(headers['Cache-Control'], /s-maxage=21600/)
  const data = JSON.parse(payload)
  assert.ok(data.formStats.home.goalsFor > 0)
  assert.ok(data.formStats.away.goalsAgainst > 0)
  assert.equal(data.teamStats.Arsenal.source, 'estimate')
  assert.ok(Array.isArray(data.attempts))
})
