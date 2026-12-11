import { useCallback, useEffect, useState } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Heading } from '@astryxdesign/core/Heading'
import { Section } from '@astryxdesign/core/Section'
import { Text } from '@astryxdesign/core/Text'
import AlbumGrid from '../components/AlbumGrid.jsx'
import LoadState from '../components/LoadState.jsx'
import PhotoGallery from '../components/PhotoGallery.jsx'
import { fetchAlbums, fetchFeaturedPhotos } from '../lib/public-data.js'
import { useSupabaseClient } from '../lib/useSupabaseClient.js'

function HomePage() {
  const [photos, setPhotos] = useState([])
  const [albums, setAlbums] = useState([])
  const [photoError, setPhotoError] = useState('')
  const [albumError, setAlbumError] = useState('')
  const [loadingPhotos, setLoadingPhotos] = useState(true)
  const [loadingAlbums, setLoadingAlbums] = useState(true)
  const { client, error: clientError } = useSupabaseClient()

  const loadPhotos = useCallback(async () => {
    if (!client) return
    setLoadingPhotos(true)
    setPhotoError('')
    try {
      setPhotos(await fetchFeaturedPhotos(client, 8))
    } catch (error) {
      setPhotoError(error.message || 'Không thể tải ảnh nổi bật.')
    } finally {
      setLoadingPhotos(false)
    }
  }, [client])

  const loadAlbums = useCallback(async () => {
    if (!client) return
    setLoadingAlbums(true)
    setAlbumError('')
    try {
      setAlbums(await fetchAlbums(client, 3))
    } catch (error) {
      setAlbumError(error.message || 'Không thể tải album.')
    } finally {
      setLoadingAlbums(false)
    }
  }, [client])

  useEffect(() => {
    if (!client) return undefined

    let active = true
    void Promise.resolve().then(() => {
      if (active) {
        loadPhotos()
        loadAlbums()
      }
    })
    return () => {
      active = false
    }
  }, [client, loadAlbums, loadPhotos])

  return (
    <>
      <Section className="home-hero" padding={8}>
        <Text color="accent" type="label">
          Không gian lưu giữ của riêng bạn
        </Text>
        <Heading level={1} type="display-2" textWrap="balance">
          Những khoảnh khắc đẹp, luôn ở trong tầm tay.
        </Heading>
        <Text as="p" color="secondary" type="large">
          Một thư viện ảnh riêng tư, được sắp xếp gọn gàng để bạn dễ dàng tìm
          lại và chia sẻ những câu chuyện đáng nhớ.
        </Text>
        <nav aria-label="Khám phá thư viện" className="hero-actions">
          <Button
            href="gallery.html"
            label="Khám phá thư viện"
            variant="primary"
          />
          <Button
            href="albums.html"
            label="Duyệt album"
            variant="secondary"
          />
        </nav>
      </Section>
      <Section className="page-content" padding={0}>
        <section aria-labelledby="featured-title" className="content-section">
          <header className="section-heading">
            <section>
              <Text color="accent" type="label">
                Tuyển chọn
              </Text>
              <Heading id="featured-title" level={2}>
                Những khung hình nổi bật
              </Heading>
            </section>
            <Button
              href="gallery.html"
              label="Xem tất cả ảnh"
              variant="ghost"
            />
          </header>
          {loadingPhotos && !clientError ? (
            <LoadState isLoading message="Đang tải ảnh…" />
          ) : clientError || photoError ? (
            <LoadState
              isError
              message={clientError || photoError}
              onRetry={client ? loadPhotos : undefined}
            />
          ) : photos.length ? (
            <PhotoGallery client={client} photos={photos} />
          ) : (
            <LoadState message="Chưa có ảnh nào được công khai." />
          )}
        </section>
        <section aria-labelledby="albums-title" className="content-section">
          <header className="section-heading">
            <section>
              <Text color="accent" type="label">
                Sắp xếp theo câu chuyện
              </Text>
              <Heading id="albums-title" level={2}>
                Album mới
              </Heading>
            </section>
            <Button
              href="albums.html"
              label="Tất cả album"
              variant="ghost"
            />
          </header>
          {loadingAlbums && !clientError ? (
            <LoadState isLoading message="Đang tải album…" />
          ) : clientError || albumError ? (
            <LoadState
              isError
              message={clientError || albumError}
              onRetry={client ? loadAlbums : undefined}
            />
          ) : albums.length ? (
            <AlbumGrid albums={albums} client={client} />
          ) : (
            <LoadState message="Chưa có album nào." />
          )}
        </section>
      </Section>
    </>
  )
}

export default HomePage
