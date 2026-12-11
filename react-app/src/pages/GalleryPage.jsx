import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { Section } from '@astryxdesign/core/Section'
import { Selector } from '@astryxdesign/core/Selector'
import { Text } from '@astryxdesign/core/Text'
import { TextInput } from '@astryxdesign/core/TextInput'
import LoadState from '../components/LoadState.jsx'
import PhotoGallery from '../components/PhotoGallery.jsx'
import {
  buildGallerySearch,
  fetchAlbum,
  fetchGalleryOptions,
  fetchGalleryPage,
  parseGalleryFilters,
} from '../lib/public-data.js'
import { useSupabaseClient } from '../lib/useSupabaseClient.js'

function GalleryPage() {
  const [filters, setFilters] = useState(() =>
    parseGalleryFilters(window.location.search),
  )
  const filtersRef = useRef(filters)
  const [searchText, setSearchText] = useState(filters.q)
  const [options, setOptions] = useState({ albums: [], tags: [] })
  const [photos, setPhotos] = useState([])
  const [album, setAlbum] = useState(null)
  const [albumError, setAlbumError] = useState('')
  const [hasMore, setHasMore] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [optionsError, setOptionsError] = useState('')
  const [shareMessage, setShareMessage] = useState('')
  const busyRef = useRef(false)
  const hasMoreRef = useRef(true)
  const nextPageRef = useRef(0)
  const requestIdRef = useRef(0)
  const sentinelRef = useRef(null)
  const { client, error: clientError } = useSupabaseClient()

  const changeFilters = useCallback((patch) => {
    const next = { ...filtersRef.current, ...patch }
    if (Object.keys(patch).every((key) => filtersRef.current[key] === next[key])) {
      return
    }
    filtersRef.current = next
    requestIdRef.current += 1
    busyRef.current = false
    hasMoreRef.current = true
    nextPageRef.current = 0
    setPhotos([])
    setHasMore(true)
    setLoading(false)
    setError('')
    if (Object.hasOwn(patch, 'album')) {
      setAlbum(null)
      setAlbumError('')
    }
    setFilters(next)
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${buildGallerySearch(next)}`,
    )
  }, [])

  const loadNextPage = useCallback(async () => {
    if (!client || busyRef.current || !hasMoreRef.current) return
    busyRef.current = true
    setLoading(true)
    setError('')
    const requestId = requestIdRef.current
    const page = nextPageRef.current

    try {
      const result = await fetchGalleryPage(client, filters, page)
      if (requestId !== requestIdRef.current) return

      setPhotos((current) => {
        const merged = page === 0 ? [] : current
        const ids = new Set(merged.map((photo) => photo.id))
        return [
          ...merged,
          ...result.data.filter((photo) => !ids.has(photo.id)),
        ]
      })
      nextPageRef.current = page + 1
      hasMoreRef.current = result.hasMore
      setHasMore(result.hasMore)
    } catch (cause) {
      if (requestId === requestIdRef.current) {
        setError(cause.message || 'Không thể tải ảnh.')
      }
    } finally {
      if (requestId === requestIdRef.current) {
        busyRef.current = false
        setLoading(false)
      }
    }
  }, [client, filters])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchText !== filtersRef.current.q) {
        changeFilters({ q: searchText })
      }
    }, 350)
    return () => window.clearTimeout(timer)
  }, [searchText, changeFilters])

  useEffect(() => {
    if (!client) return undefined

    requestIdRef.current += 1
    const requestId = requestIdRef.current
    busyRef.current = false
    hasMoreRef.current = true
    nextPageRef.current = 0
    void Promise.resolve().then(loadNextPage)
    return () => {
      if (requestIdRef.current === requestId) requestIdRef.current += 1
    }
  }, [client, loadNextPage])

  useEffect(() => {
    if (!client) return undefined

    let active = true
    fetchGalleryOptions(client)
      .then((data) => {
        if (active) setOptions(data)
      })
      .catch((cause) => {
        if (active) setOptionsError(cause.message || 'Không thể tải bộ lọc.')
      })
    return () => {
      active = false
    }
  }, [client])

  useEffect(() => {
    if (!client || !filters.album) return undefined

    let active = true
    fetchAlbum(client, filters.album)
      .then((data) => {
        if (active) setAlbum(data)
      })
      .catch((cause) => {
        if (active) setAlbumError(cause.message || 'Không thể tải album.')
      })
    return () => {
      active = false
    }
  }, [client, filters.album])

  useEffect(() => {
    const target = sentinelRef.current
    if (
      !target ||
      !hasMore ||
      error ||
      clientError ||
      !('IntersectionObserver' in window)
    ) {
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadNextPage()
      },
      { rootMargin: '600px' },
    )
    observer.observe(target)
    return () => observer.disconnect()
  }, [clientError, error, hasMore, loadNextPage])

  async function shareFilters() {
    const url = `${window.location.origin}${window.location.pathname}${buildGallerySearch(
      filters,
    )}`

    try {
      if (navigator.share) {
        await navigator.share({ title: 'My Personal Cloud', url })
      } else {
        await navigator.clipboard.writeText(url)
        setShareMessage('Đã sao chép liên kết bộ lọc.')
      }
    } catch (cause) {
      if (cause.name !== 'AbortError') {
        setShareMessage(cause.message || 'Không thể chia sẻ liên kết.')
      }
    }
  }

  const pageError = clientError || error
  const isLoading = loading && !clientError

  return (
    <Section className="page-content gallery-page" padding={0}>
      <header className="page-intro">
        <Text color="accent" type="label">
          Bộ sưu tập
        </Text>
        <Heading level={1}>Thư viện ảnh</Heading>
        <Text as="p" color="secondary">
          Tìm lại những khoảnh khắc yêu thích theo tên, album hoặc chủ đề.
        </Text>
      </header>
      {album ? (
        <section aria-label={`Album ${album.title}`} className="album-intro">
          <Text color="accent" type="label">
            Đang xem album
          </Text>
          <Heading level={2}>{album.title}</Heading>
          {album.description ? (
            <Text as="p" color="secondary">
              {album.description}
            </Text>
          ) : null}
        </section>
      ) : null}
      <form
        className="gallery-filters"
        onSubmit={(event) => event.preventDefault()}
      >
        <TextInput
          hasClear
          isLabelHidden
          label="Tìm ảnh theo tên hoặc mô tả"
          onChange={setSearchText}
          placeholder="Tìm theo tên hoặc mô tả"
          type="search"
          value={searchText}
        />
        <Selector
          isLabelHidden
          label="Lọc theo album"
          onChange={(value) => changeFilters({ album: value || '' })}
          options={[
            { value: '', label: 'Tất cả album' },
            ...options.albums.map(({ id, title }) => ({
              value: id,
              label: title,
            })),
          ]}
          value={filters.album || ''}
        />
        <Selector
          isLabelHidden
          label="Lọc theo tag"
          onChange={(value) => changeFilters({ tag: value || '' })}
          options={[
            { value: '', label: 'Tất cả tags' },
            ...options.tags.map(({ id, name }) => ({
              value: id,
              label: `#${name}`,
            })),
          ]}
          value={filters.tag || ''}
        />
        <Selector
          isLabelHidden
          label="Sắp xếp ảnh"
          onChange={(value) => changeFilters({ sort: value || 'desc' })}
          options={[
            { value: 'desc', label: 'Mới nhất trước' },
            { value: 'asc', label: 'Cũ nhất trước' },
          ]}
          value={filters.sort}
        />
        <Button
          label="Chia sẻ bộ lọc"
          onClick={shareFilters}
          type="button"
          variant="secondary"
        />
      </form>
      {albumError ? (
        <LoadState isError message={albumError} />
      ) : null}
      {optionsError ? (
        <LoadState isError message={optionsError} />
      ) : null}
      {pageError ? (
        <LoadState
          isError
          message={pageError}
          onRetry={client ? loadNextPage : undefined}
          isLoading={isLoading}
        />
      ) : null}
      {photos.length ? (
        <PhotoGallery
          albumId={filters.album}
          client={client}
          photos={photos}
        />
      ) : !isLoading && !pageError ? (
        <LoadState message="Không tìm thấy ảnh phù hợp." />
      ) : null}
      {isLoading ? <LoadState isLoading message="Đang tải ảnh…" /> : null}
      {hasMore && !pageError ? (
        <p aria-hidden="true" className="gallery-sentinel" ref={sentinelRef} />
      ) : null}
      {hasMore || pageError ? (
        <Button
          isDisabled={isLoading || !client}
          label={pageError ? 'Thử tải lại' : 'Tải thêm ảnh'}
          onClick={loadNextPage}
          variant="secondary"
        />
      ) : null}
      {shareMessage ? (
        <Text aria-live="polite" as="p" role="status">
          {shareMessage}
        </Text>
      ) : null}
    </Section>
  )
}

export default GalleryPage
