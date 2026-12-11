import { Card } from '@astryxdesign/core/Card'
import { Grid } from '@astryxdesign/core/Grid'
import { Heading } from '@astryxdesign/core/Heading'
import { Text } from '@astryxdesign/core/Text'
import { formatDate } from '../lib/storage.js'
import PhotoImage from './PhotoImage.js'

function AlbumGrid({ albums, client }) {
  if (!albums.length) return null

  return (
    <Grid
      className="album-grid"
      columns={{ minWidth: 240, max: 4 }}
      gap={4}
    >
      {albums.map((album) => (
        <Card className="album-card" key={album.id} padding={2}>
          <a
            aria-label={`Mở album ${album.title}, ${album.photoCount} ảnh`}
            href={`gallery.html?album=${encodeURIComponent(album.id)}`}
          >
            {album.coverPath ? (
              <PhotoImage
                alt=""
                className="album-cover"
                client={client}
                loading="lazy"
                storagePath={album.coverPath}
              />
            ) : (
              <Text
                as="p"
                aria-hidden="true"
                className="album-cover album-cover-empty"
              >
                MPC
              </Text>
            )}
            <Heading level={3}>{album.title}</Heading>
            <Text as="p" color="secondary">
              {album.photoCount} ảnh · tạo ngày {formatDate(album.created_at)}
            </Text>
          </a>
        </Card>
      ))}
    </Grid>
  )
}

export default AlbumGrid
