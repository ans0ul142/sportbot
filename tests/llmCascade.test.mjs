import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

import {
  AI_PROVIDERS,
  normalizeAiProvider,
} from '../src/lib/adminStats.js'

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8')

test('cascade LLM : Mistral direct, OpenAI OSS, Groq, Gemini, Qwen/Mistral free, DeepSeek', async () => {
  const fn = await read('supabase/functions/sports-ai-advisor/index.ts')
  const start = fn.indexOf('const PROVIDERS = [')
  const end = fn.indexOf('];', start)
  assert.ok(start >= 0 && end > start, 'tableau PROVIDERS présent')
  const block = fn.slice(start, end)
  const providers = [...block.matchAll(
    /\{\s*name:\s*"([^"]+)",\s*url:\s*"([^"]+)",\s*apiKey:\s*Deno\.env\.get\("([^"]+)"\),\s*model:\s*"([^"]+)",?\s*\}/g,
  )].map((match) => ({
    name: match[1],
    url: match[2],
    apiKey: match[3],
    model: match[4],
  }))

  assert.deepEqual(providers, [
    {
      name: 'Mistral Small (Direct Free)',
      url: 'https://api.mistral.ai/v1/chat/completions',
      apiKey: 'MISTRAL_API_KEY',
      model: 'mistral-small-latest',
    },
    {
      name: 'OpenAI OSS Free (OpenRouter)',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: 'OPENROUTER_API_KEY',
      model: 'openai/gpt-oss-120b:free',
    },
    {
      name: 'Groq (Llama 3.3)',
      url: 'https://api.groq.com/openai/v1/chat/completions',
      apiKey: 'GROQ_API_KEY',
      model: 'llama-3.3-70b-versatile',
    },
    {
      name: 'Gemini Flash Free',
      url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
      apiKey: 'GEMINI_API_KEY',
      model: 'gemini-2.5-flash',
    },
    {
      name: 'Mistral / Qwen Free (OpenRouter)',
      url: 'https://openrouter.ai/api/v1/chat/completions',
      apiKey: 'OPENROUTER_API_KEY',
      model: 'mistralai/mistral-small-3.1-24b-instruct:free',
    },
    {
      name: 'DeepSeek',
      url: 'https://api.deepseek.com/chat/completions',
      apiKey: 'DEEPSEEK_API_KEY',
      model: 'deepseek-chat',
    },
  ])

  // DeepSeek reste le dernier recours.
  assert.equal(providers[0].name, 'Mistral Small (Direct Free)')
  assert.equal(providers[providers.length - 1].name, 'DeepSeek')
  assert.match(fn, /for \(const provider of PROVIDERS\)/)
})

test('répartition Admin : Mistral, Qwen, OpenRouter, Groq, Gemini, DeepSeek', () => {
  assert.deepEqual(AI_PROVIDERS, [
    'Mistral',
    'Qwen',
    'OpenRouter',
    'Groq',
    'Gemini',
    'DeepSeek',
    'Autre',
  ])
  assert.equal(normalizeAiProvider('Mistral Small (Direct Free)'), 'Mistral')
  assert.equal(normalizeAiProvider('Mistral / Qwen Free (OpenRouter)'), 'Qwen')
  assert.equal(normalizeAiProvider('OpenAI OSS Free (OpenRouter)'), 'OpenRouter')
  assert.equal(normalizeAiProvider('Groq (Llama 3.3)'), 'Groq')
  assert.equal(normalizeAiProvider('Gemini Flash Free'), 'Gemini')
  assert.equal(normalizeAiProvider('DeepSeek'), 'DeepSeek')
  // Anciens libellés déjà enregistrés dans ai_analyses.
  assert.equal(normalizeAiProvider('deepseek-chat'), 'DeepSeek')
  assert.equal(normalizeAiProvider('groq'), 'Groq')
  assert.equal(normalizeAiProvider('openrouter'), 'OpenRouter')
  assert.equal(normalizeAiProvider('mistral'), 'Mistral')
  assert.equal(normalizeAiProvider('qwen'), 'Qwen')
  assert.equal(normalizeAiProvider('gemini'), 'Gemini')
  assert.equal(normalizeAiProvider('inconnu'), 'Autre')
})
