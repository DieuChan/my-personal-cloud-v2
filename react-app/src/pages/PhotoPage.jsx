import { useEffect, useMemo, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { Section } from '@astryxdesign/core/Section'
import { Text } from '@astryxdesign/core/Text'
import LoadState from '../components/LoadState.jsx'
import PhotoImage from '../components/PhotoImage.js'
import {
  fetchAdjacentPhotos,
  fetchPhoto,
  photoPageHref,
} from '../lib/public-data.js'
import { useSupabaseClient } from '../lib/useSupabaseClient.js'
import { formatDate } from '../lib/storage.js'
import { usePhotoLightbox } from '../lib/usePhotoLightbox.js'

function PhotoPage() {
  const search = new URLSearchParams(window.location.search)
  const id = search.get('id')
  const albumId = search.get('album')
  const [photo, setPhoto] = useState(null)
  const [neighbors, setNeighbors] = useState({ previous: null, next: null })
  const [loading, setLoading] = useState(Boolean(id))
  const [error, setError] = useState('')
  const [shareMessage, setShareMessage] = useState('')
  const { client, error: clientError } = useSupabaseClient()
  const lightboxPhotos = useMemo(() => (photo ? [photo] : []), [photo])
  const photoLightbox = usePhotoLightbox(client, lightboxPhotos)

  useEffect(() => {
    let active = true
    async function load() {
      setLoading(true)
      setError('')
      setPhoto(null)
      if (!id) {
        setLoading(false)
        return
      }
      if (!client) return

      try {
        const loadedPhoto = await fetchPhoto(client, id)
        if (!active) return
        if (!loadedPhoto) {
          setPhoto(null)
          return
        }
        setPhoto(loadedPhoto)
        document.title = `${loadedPhoto.title} – My Personal Cloud`
        setNeighbors(await fetchAdjacentPhotos(client, loadedPhoto, albumId))
      } catch (cause) {
        if (active) setError(cause.message || 'Không thể tải ảnh.')
      } finally {
        if (active) setLoading(false)
      }
    }

    load()
    return () => {
      active = false
    }
  }, [albumId, client, clientError, id])

  useEffect(() => {
    function onKeyDown(event) {
      if (event.target instanceof HTMLElement && event.target.isContentEditable) {
        return
      }
      if (event.key === 'ArrowLeft' && neighbors.previous) {
        window.location.href = photoPageHref(neighbors.previous, albumId)
      }
      if (event.key === 'ArrowRight' && neighbors.next) {
        window.location.href = photoPageHref(neighbors.next, albumId)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [albumId, neighbors])

  async function sharePhoto() {
    const url = new URL(photoPageHref(id, albumId), window.location.href).href
    try {
      if (navigator.share) {
        await navigator.share({ title: photo.title, url })
      } else {
        await navigator.clipboard.writeText(url)
        setShareMessage('Đã sao chép liên kết ảnh.')
      }
    } catch (cause) {
      if (cause.name !== 'AbortError') {
        setShareMessage(cause.message || 'Không thể chia sẻ liên kết.')
      }
    }
  }

  const visibleError = clientError || error
  const isLoading = loading && !clientError

  return (
    <Section className="page-content photo-page" padding={0}>
      <Button
        href={albumId ? `gallery.html?album=${encodeURIComponent(albumId)}` : 'gallery.html'}
        label="← Trở về thư viện"
        variant="ghost"
      />
      {!id ? (
        <LoadState message="Thiếu mã ảnh." />
      ) : isLoading ? (
        <LoadState isLoading message="Đang tải ảnh…" />
      ) : visibleError ? (
        <LoadState isError message={visibleError} />
      ) : !photo ? (
        <LoadState message="Không tìm thấy ảnh, hoặc ảnh không được công khai." />
      ) : (
        <>
          <nav aria-label="Điều hướng ảnh" className="photo-navigation">
            {neighbors.previous ? (
              <Button
                href={photoPageHref(neighbors.previous, albumId)}
                label="← Ảnh trước"
                variant="secondary"
              />
            ) : <Text aria-hidden="true"> </Text>}
            <Button
              label="Chia sẻ ảnh"
              onClick={sharePhoto}
              variant="secondary"
            />
            {neighbors.next ? (
              <Button
                href={photoPageHref(neighbors.next, albumId)}
                label="Ảnh tiếp →"
                variant="secondary"
              />
            ) : <Text aria-hidden="true"> </Text>}
          </nav>
          <button
            aria-label={`Mở ảnh ${photo.title} toàn màn hình`}
            aria-haspopup="dialog"
            className="photo-viewer-trigger"
            onClick={() => void photoLightbox.open()}
            type="button"
          >
            <PhotoImage
              alt={photo.title}
              client={client}
              height={photo.height || undefined}
              loading="eager"
              storagePath={photo.storage_path}
              width={photo.width || undefined}
            />
          </button>
          <article className="photo-details">
            <Heading level={1}>{photo.title}</Heading>
            {photo.description ? (
              <Text as="p" color="secondary">
                {photo.description}
              </Text>
            ) : null}
            <Text as="p" color="secondary">
              Tải lên ngày {formatDate(photo.created_at)}
              {photo.albums ? (
                <>
                  {' · Album: '}
                  <a href={`gallery.html?album=${encodeURIComponent(photo.album_id)}`}>
                    {photo.albums.title}
                  </a>
                </>
              ) : null}
            </Text>
            {photo.photo_tags?.length ? (
              <nav aria-label="Tags của ảnh" className="photo-tags">
                {photo.photo_tags
                  .filter((entry) => entry.tags)
                  .map(({ tags }) => (
                    <Button
                      href={`gallery.html?tag=${encodeURIComponent(tags.id)}`}
                      key={tags.id}
                      label={`#${tags.name}`}
                      variant="ghost"
                    />
                  ))}
              </nav>
            ) : null}
          </article>
          {shareMessage ? (
            <Text aria-live="polite" as="p" role="status">
              {shareMessage}
            </Text>
          ) : null}
          {photoLightbox.error ? (
            <section>
              <Text as="p" role="alert">{photoLightbox.error}</Text>
              <Button
                label="Thử tạo lại liên kết ảnh"
                onClick={() => void photoLightbox.retry()}
                variant="secondary"
              />
            </section>
          ) : null}
          {photoLightbox.lightbox.element}
        </>
      )}
    </Section>
  )
}

export default PhotoPage
