import { useCallback, useEffect, useState } from 'react'
import { Heading } from '@astryxdesign/core/Heading'
import { Section } from '@astryxdesign/core/Section'
import { Text } from '@astryxdesign/core/Text'
import AlbumGrid from '../components/AlbumGrid.jsx'
import LoadState from '../components/LoadState.jsx'
import { fetchAlbums } from '../lib/public-data.js'
import { useSupabaseClient } from '../lib/useSupabaseClient.js'

function AlbumsPage() {
  const [albums, setAlbums] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const { client, error: clientError } = useSupabaseClient()

  const load = useCallback(async () => {
    if (!client) return
    setLoading(true)
    setError('')
    try {
      setAlbums(await fetchAlbums(client))
    } catch (cause) {
      setError(cause.message || 'Không thể tải album.')
    } finally {
      setLoading(false)
    }
  }, [client])

  useEffect(() => {
    if (!client) return undefined

    let active = true
    void Promise.resolve().then(() => {
      if (active) load()
    })
    return () => {
      active = false
    }
  }, [client, load])

  return (
    <Section className="page-content" padding={0}>
      <header className="page-intro">
        <Text color="accent" type="label">
          Mọi khoảnh khắc, có câu chuyện riêng
        </Text>
        <Heading level={1}>Album</Heading>
        <Text as="p" color="secondary">
          Khám phá bộ sưu tập được sắp xếp theo chuyến đi, dịp đặc biệt và
          những điều thường ngày.
        </Text>
      </header>
      {loading && !clientError ? (
        <LoadState isLoading message="Đang tải album…" />
      ) : clientError || error ? (
        <LoadState
          isError
          message={clientError || error}
          onRetry={client ? load : undefined}
        />
      ) : albums.length ? (
        <AlbumGrid albums={albums} client={client} />
      ) : (
        <LoadState message="Chưa có album nào." />
      )}
    </Section>
  )
}

export default AlbumsPage
