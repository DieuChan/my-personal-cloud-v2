import { Button } from '@astryxdesign/core/Button'
import { Text } from '@astryxdesign/core/Text'
import { photoPageHref } from '../lib/public-data.js'
import PhotoImage from './PhotoImage.js'
import { usePhotoLightbox } from '../lib/usePhotoLightbox.js'

function PhotoGallery({ photos, client, albumId }) {
  const photoLightbox = usePhotoLightbox(client, photos)

  if (!photos.length) return null

  return (
    <>
      <ol aria-label="Ảnh trong thư viện" className="photo-gallery">
        {photos.map((photo, index) => (
          <li className="photo-tile" key={photo.id}>
            <a
              aria-label={`Xem chi tiết ảnh ${photo.title}`}
              className="photo-link"
              href={photoPageHref(photo.id, albumId)}
            >
              <PhotoImage
                alt={photo.title}
                client={client}
                height={photo.height || undefined}
                loading="lazy"
                storagePath={photo.storage_path}
                width={photo.width || undefined}
              />
              <Text as="p" className="photo-caption">
                {photo.title}
              </Text>
            </a>
            <Button
              aria-haspopup="dialog"
              className="photo-lightbox-trigger"
              isDisabled={photoLightbox.loading}
              isIconOnly
              label={`Mở ảnh ${photo.title} toàn màn hình`}
              onClick={() => void photoLightbox.open(index)}
              variant="secondary"
            >
              ⛶
            </Button>
          </li>
        ))}
      </ol>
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
  )
}

export default PhotoGallery
