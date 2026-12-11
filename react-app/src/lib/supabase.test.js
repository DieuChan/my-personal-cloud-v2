import assert from 'node:assert/strict'
import test from 'node:test'
import { getSupabaseClient } from './supabase.js'

test('reports missing Supabase configuration clearly', async () => {
  await assert.rejects(
    async () => getSupabaseClient(),
    /Supabase is not configured/,
  )
})
