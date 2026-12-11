import assert from 'node:assert/strict'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import {
  buildGallerySearch,
  fetchAdjacentPhotos,
  fetchAlbum,
  fetchAlbums,
  fetchFeaturedPhotos,
  fetchGalleryOptions,
  fetchGalleryPage,
  fetchPhoto,
  getGalleryRange,
  parseGalleryFilters,
  photoPageHref,
  sanitizeSearchTerm,
} from './public-data.js'

function createClient(resolveQuery) {
  const queries = []
  const methods = [
    'eq',
    'gt',
    'in',
    'limit',
    'lt',
    'maybeSingle',
    'or',
    'order',
    'range',
    'select',
  ]

  return {
    queries,
    client: {
      from(table) {
        const query = { table, steps: [] }

        for (const method of methods) {
          query[method] = (...args) => {
            query.steps.push([method, ...args])
            return query
          }
        }

        query.then = (resolve, reject) =>
          Promise.resolve(resolveQuery(query, queries.length - 1)).then(
            resolve,
            reject,
          )
        queries.push(query)
        return query
      },
    },
  }
}

const response = (data, error = null) => ({ data, error })
const hasStep = (query, expected) =>
  query.steps.some((step) => isDeepStrictEqual(step, expected))

test('parseGalleryFilters reads legacy album, tag, and q parameters', () => {
  assert.deepEqual(
    parseGalleryFilters('?album=album+one&tag=tag%2F1&q=hoa%20sen'),
    { album: 'album one', tag: 'tag/1', q: 'hoa sen', sort: 'desc' },
  )
})

test('buildGallerySearch omits empty filters and encodes retained values', () => {
  assert.equal(
    buildGallerySearch({ album: 'album one', tag: '', q: 'hoa sen' }),
    '?album=album+one&q=hoa+sen',
  )
  assert.equal(buildGallerySearch({ album: '', tag: '', q: '  ' }), '')
})

test('getGalleryRange returns bounded zero-based 24-item pages', () => {
  assert.deepEqual(getGalleryRange(0), { from: 0, to: 23 })
  assert.deepEqual(getGalleryRange(2), { from: 48, to: 71 })
  assert.throws(() => getGalleryRange(-1), RangeError)
  assert.throws(() => getGalleryRange(0, 0), RangeError)
})

test('sanitizeSearchTerm removes PostgREST filter syntax and preserves Vietnamese text', () => {
  assert.equal(
    sanitizeSearchTerm('Hoa sen, biển% (đêm)!'),
    'Hoa sen biển đêm',
  )
})

test('photoPageHref preserves legacy photo URL and optional album context', () => {
  assert.equal(photoPageHref('photo-1'), 'photo.html?id=photo-1')
  assert.equal(
    photoPageHref('photo 1', 'album/1'),
    'photo.html?id=photo+1&album=album%2F1',
  )
})

test('fetchGalleryPage scopes reads to public photos and applies filters and range', async () => {
  const photos = Array.from({ length: 24 }, (_, index) => ({ id: index }))
  const { client, queries } = createClient(() => response(photos))
  const albumId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const tagId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'

  const result = await fetchGalleryPage(
    client,
    {
      album: albumId,
      tag: tagId,
      q: 'Hoa sen, biển%',
      sort: 'asc',
    },
    1,
  )

  assert.equal(result.hasMore, true)
  assert.equal(result.data.length, 24)
  assert.equal(queries[0].table, 'photos')
  assert.ok(hasStep(queries[0], ['eq', 'is_public', true]))
  assert.ok(hasStep(queries[0], ['eq', 'album_id', albumId]))
  assert.ok(hasStep(queries[0], ['eq', 'photo_tags.tag_id', tagId]))
  assert.ok(
    hasStep(queries[0], [
      'or',
      'title.ilike.%Hoa sen biển%,description.ilike.%Hoa sen biển%',
    ]),
  )
  assert.ok(
    hasStep(queries[0], [
      'select',
      '*, photo_tags!inner(tag_id)',
    ]),
  )
  assert.ok(
    hasStep(queries[0], ['order', 'created_at', { ascending: true }]),
  )
  assert.ok(hasStep(queries[0], ['range', 24, 47]))
})

test('fetchGalleryPage rejects malformed album and tag UUIDs before querying', async () => {
  const { client, queries } = createClient(() => response([]))

  await assert.rejects(
    fetchGalleryPage(client, { album: 'invalid-id', tag: '', q: '' }, 0),
    /Bộ lọc album hoặc tag không hợp lệ/,
  )
  await assert.rejects(
    fetchGalleryPage(client, { album: '', tag: 'invalid-id', q: '' }, 0),
    /Bộ lọc album hoặc tag không hợp lệ/,
  )
  assert.equal(queries.length, 0)
})

test('fetchFeaturedPhotos falls back to newest public photos when no featured photos exist', async () => {
  const latest = [{ id: 'latest' }]
  const { client, queries } = createClient((query) =>
    response(
      query.steps.some((step) => step[0] === 'eq' && step[1] === 'is_featured')
        ? []
        : latest,
    ),
  )

  assert.deepEqual(await fetchFeaturedPhotos(client), latest)
  assert.equal(queries.length, 2)
  assert.ok(
    queries.every((query) =>
      query.steps.some(
        (step) => step[0] === 'eq' && step[1] === 'is_public' && step[2],
      ),
    ),
  )
})

test('fetchFeaturedPhotos surfaces Supabase errors', async () => {
  const { client } = createClient(() => response(null, new Error('offline')))
  await assert.rejects(fetchFeaturedPhotos(client), /offline/)
})

test('fetchAlbums maps public covers and counts without exposing private photos', async () => {
  const albums = [
    { id: 'a', cover_photo_id: 'a-cover' },
    { id: 'b', cover_photo_id: null },
  ]
  const photos = [
    { id: 'a-cover', album_id: 'a', storage_path: 'a/cover.jpg' },
    { id: 'b-latest', album_id: 'b', storage_path: 'b/latest.jpg' },
    { id: 'b-old', album_id: 'b', storage_path: 'b/old.jpg' },
  ]
  const { client, queries } = createClient((_, index) =>
    response(index === 0 ? albums : photos),
  )

  assert.deepEqual(await fetchAlbums(client), [
    { ...albums[0], photoCount: 1, coverPath: 'a/cover.jpg' },
    { ...albums[1], photoCount: 2, coverPath: 'b/latest.jpg' },
  ])
  assert.ok(
    queries[1].steps.some(
      (step) => step[0] === 'eq' && step[1] === 'is_public' && step[2],
    ),
  )
  assert.ok(
    queries[1].steps.some(
      (step) => step[0] === 'in' && step[1] === 'album_id',
    ),
  )
})

test('fetchGalleryOptions loads alphabetized album and tag selectors', async () => {
  const { client, queries } = createClient((query) =>
    response(query.table === 'albums' ? [{ id: 'a' }] : [{ id: 't' }]),
  )

  assert.deepEqual(await fetchGalleryOptions(client), {
    albums: [{ id: 'a' }],
    tags: [{ id: 't' }],
  })
  assert.deepEqual(
    queries.map(({ table }) => table).sort(),
    ['albums', 'tags'],
  )
  assert.ok(queries.every((query) => query.steps.some((step) => step[0] === 'order')))
})

test('fetchAlbum and fetchPhoto use the existing IDs and public-photo relations', async () => {
  const album = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }
  const photo = { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }
  const { client, queries } = createClient((query) =>
    response(query.table === 'albums' ? album : photo),
  )

  assert.equal(await fetchAlbum(client, album.id), album)
  assert.equal(await fetchPhoto(client, photo.id), photo)
  assert.ok(
    queries[0].steps.some(
      (step) => step[0] === 'eq' && step[1] === 'id' && step[2] === album.id,
    ),
  )
  assert.ok(
    queries[1].steps.some(
      (step) => step[0] === 'eq' && step[1] === 'is_public' && step[2],
    ),
  )
  assert.ok(
    queries[1].steps.some(
      (step) =>
        step[0] === 'select' &&
        step[1] ===
          '*, albums!photos_album_id_fkey(title), photo_tags(tags(id,name))',
    ),
  )
})

test('fetchAlbum and fetchPhoto skip malformed UUIDs before querying Supabase', async () => {
  const { client, queries } = createClient(() =>
    response(null, new Error('invalid input syntax for type uuid')),
  )

  assert.equal(await fetchAlbum(client, 'invalid-id'), null)
  assert.equal(await fetchPhoto(client, 'invalid-id'), null)
  assert.equal(queries.length, 0)
})

test('fetchAdjacentPhotos scopes both public neighbors to the selected album', async () => {
  const { client, queries } = createClient((query) =>
    response([
      {
        id: query.steps.some((step) => step[0] === 'gt') ? 'newer' : 'older',
      },
    ]),
  )

  assert.deepEqual(
    await fetchAdjacentPhotos(
      client,
      { created_at: '2026-01-02T00:00:00Z' },
      'album-1',
    ),
    { previous: 'newer', next: 'older' },
  )
  assert.equal(queries.length, 2)
  assert.ok(
    queries.every((query) =>
      query.steps.some(
        (step) => step[0] === 'eq' && step[1] === 'is_public' && step[2],
      ),
    ),
  )
  assert.ok(
    queries.every((query) =>
      query.steps.some(
        (step) => step[0] === 'eq' && step[1] === 'album_id' && step[2] === 'album-1',
      ),
    ),
  )
})
