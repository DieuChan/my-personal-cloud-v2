let clientPromise

export function getSupabaseClient() {
  if (!clientPromise) {
    clientPromise = (async () => {
      const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anonKey } =
        import.meta.env ?? {}

      if (!url || !anonKey) {
        throw new Error(
          'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
        )
      }

      const { createClient } = await import('@supabase/supabase-js')
      return createClient(url, anonKey)
    })().catch((error) => {
      clientPromise = undefined
      throw error
    })
  }

  return clientPromise
}
