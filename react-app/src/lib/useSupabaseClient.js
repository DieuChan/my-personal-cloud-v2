import { useEffect, useState } from 'react'
import { getSupabaseClient } from './supabase.js'

export function useSupabaseClient() {
  const [client, setClient] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getSupabaseClient()
      .then((value) => {
        if (active) setClient(value)
      })
      .catch((cause) => {
        if (active) {
          setError(cause.message || 'Không thể kết nối Supabase.')
        }
      })

    return () => {
      active = false
    }
  }, [])

  return { client, error }
}
