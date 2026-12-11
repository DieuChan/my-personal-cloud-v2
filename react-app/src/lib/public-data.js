export const GALLERY_PAGE_SIZE = 24
const uuidPattern = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i

export function parseGalleryFilters(search) {
  const params = new URLSearchParams(search)

  return {
    album: params.get('album') || '',
    tag: params.get('tag') || '',
    q: params.get('q') || '',
    sort: 'desc',
  }
}

export function buildGallerySearch(filters) {
  const params = new URLSearchParams()

  for (const key of ['album', 'tag', 'q']) {
    const value = String(filters[key] ?? '').trim()
    if (value) params.set(key, value)
  }

  const query = params.toString()
  return query ? `?${query}` : ''
}

export function getGalleryRange(page, pageSize = GALLERY_PAGE_SIZE) {
  if (!Number.isInteger(page) || page < 0) {
    throw new RangeError('Gallery page must be a non-negative integer.')
  }
  if (!Number.isInteger(pageSize) || pageSize < 1) {
    throw new RangeError('Gallery page size must be a positive integer.')
  }

  const from = page * pageSize
  return { from, to: from + pageSize - 1 }
}

export function sanitizeSearchTerm(value) {
  return String(value ?? '')
    .replace(/[^\p{L}\p{M}\p{N}\s'-]/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

export function photoPageHref(id, albumId) {
  const params = new URLSearchParams({ id: String(id) })
  if (albumId) params.set('album', String(albumId))
  return `photo.html?${params}`
}

export async function fetchFeaturedPhotos(client, limit = 8) {
  const query = () =>
    client
      .from('photos')
      .select('*')
      .eq('is_public', true)
      .order('created_at', { ascending: false })
      .limit(limit)

  const featured = await query().eq('is_featured', true)
  if (featured.error) throw featured.error
  if (featured.data?.length) return featured.data

  const latest = await query()
  if (latest.error) throw latest.error
  return latest.data ?? []
}

export async function fetchAlbums(client, limit) {
  let query = client.from('albums').select('*').order('created_at', {
    ascending: false,
  })
  if (limit) query = query.limit(limit)

  const { data: albums, error } = await query
  if (error) throw error
  if (!albums?.length) return []

  const { data: photos, error: photosError } = await client
    .from('photos')
    .select('id,storage_path,album_id')
    .eq('is_public', true)
    .in(
      'album_id',
      albums.map((album) => album.id),
    )
    .order('created_at', { ascending: false })

  if (photosError) throw photosError

  return albums.map((album) => {
    const albumPhotos = (photos ?? []).filter(
      (photo) => photo.album_id === album.id,
    )
    const cover =
      albumPhotos.find((photo) => photo.id === album.cover_photo_id) ??
      albumPhotos[0]

    return {
      ...album,
      photoCount: albumPhotos.length,
      coverPath: cover?.storage_path ?? null,
    }
  })
}

export async function fetchGalleryOptions(client) {
  const [albumsResult, tagsResult] = await Promise.all([
    client.from('albums').select('id,title').order('title'),
    client.from('tags').select('id,name').order('name'),
  ])

  if (albumsResult.error) throw albumsResult.error
  if (tagsResult.error) throw tagsResult.error

  return {
    albums: albumsResult.data ?? [],
    tags: tagsResult.data ?? [],
  }
}

export async function fetchGalleryPage(client, filters, page) {
  if (
    (filters.album && !uuidPattern.test(String(filters.album))) ||
    (filters.tag && !uuidPattern.test(String(filters.tag)))
  ) {
    throw new Error('Bộ lọc album hoặc tag không hợp lệ.')
  }

  const { from, to } = getGalleryRange(page)
  const search = sanitizeSearchTerm(filters.q)
  let query = client
    .from('photos')
    .select(filters.tag ? '*, photo_tags!inner(tag_id)' : '*')
    .eq('is_public', true)
    .order('created_at', { ascending: filters.sort === 'asc' })
    .range(from, to)

  if (filters.album) query = query.eq('album_id', filters.album)
  if (filters.tag) query = query.eq('photo_tags.tag_id', filters.tag)
  if (search) {
    query = query.or(
      `title.ilike.%${search}%,description.ilike.%${search}%`,
    )
  }

  const { data, error } = await query
  if (error) throw error

  const photos = data ?? []
  return { data: photos, hasMore: photos.length === GALLERY_PAGE_SIZE }
}

export async function fetchAlbum(client, id) {
  if (!uuidPattern.test(String(id ?? ''))) return null

  const { data, error } = await client
    .from('albums')
    .select('id,title,description,created_at')
    .eq('id', id)
    .maybeSingle()

  if (error) throw error
  return data
}

export async function fetchPhoto(client, id) {
  if (!uuidPattern.test(String(id ?? ''))) return null

  const { data, error } = await client
    .from('photos')
    .select('*, albums!photos_album_id_fkey(title), photo_tags(tags(id,name))')
    .eq('id', id)
    .eq('is_public', true)
    .maybeSingle()

  if (error) throw error
  return data
}

export async function fetchAdjacentPhotos(client, photo, albumId) {
  async function findNeighbor(isPrevious) {
    let query = client
      .from('photos')
      .select('id')
      .eq('is_public', true)
      .order('created_at', { ascending: isPrevious })

    query = isPrevious
      ? query.gt('created_at', photo.created_at)
      : query.lt('created_at', photo.created_at)
    if (albumId) query = query.eq('album_id', albumId)

    const { data, error } = await query.limit(1)
    if (error) throw error
    return data?.[0]?.id ?? null
  }

  const [previous, next] = await Promise.all([
    findNeighbor(true),
    findNeighbor(false),
  ])
  return { previous, next }
}
