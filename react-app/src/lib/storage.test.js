import assert from 'node:assert/strict'
import test from 'node:test'
import { createPhotoUrlResolver } from './storage.js'
import { insertUploadedPhoto } from './upload.js'

function deferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function createStorageClient({ responses, getPublicUrl } = {}) {
  const calls = { signed: [], public: [], database: [] }
  const client = {
    storage: {
      from(bucket) {
        return {
          async createSignedUrl(path, expiresIn) {
            calls.signed.push({ bucket, path, expiresIn })
            if (responses) return responses.shift()
            return { data: { signedUrl: `https://signed.example/${path}` }, error: null }
          },
          getPublicUrl(path) {
            calls.public.push(path)
            return getPublicUrl?.(path) ?? { data: { publicUrl: `https://public.example/${path}` } }
          },
        }
      },
    },
    from(table) {
      return {
        select() {
          return this
        },
        eq() {
          return this
        },
        async maybeSingle() {
          return { data: null, error: null }
        },
        insert(payload) {
          calls.database.push({ table, payload })
          return {
            select() {
              return {
                async single() {
                  return { data: { id: 'photo-1' }, error: null }
                },
              }
            },
          }
        },
      }
    },
  }
  return { client, calls }
}

test('signed photo URLs are cached and refreshed before their five-minute expiry', async () => {
  let now = 1_000
  const { client, calls } = createStorageClient({
    responses: [
      { data: { signedUrl: 'https://signed.example/first' }, error: null },
      { data: { signedUrl: 'https://signed.example/refreshed' }, error: null },
    ],
  })
  const resolver = createPhotoUrlResolver({ now: () => now })

  assert.equal(await resolver.getSignedUrl(client, 'user/2026/a.jpg'), 'https://signed.example/first')
  assert.equal(await resolver.getSignedUrl(client, 'user/2026/a.jpg'), 'https://signed.example/first')
  assert.equal(calls.signed.length, 1)
  assert.equal(resolver.getRefreshDelay('user/2026/a.jpg'), 240_000)

  now += 240_000
  assert.equal(resolver.getRefreshDelay('user/2026/a.jpg'), 0)
  assert.equal(await resolver.getSignedUrl(client, 'user/2026/a.jpg'), 'https://signed.example/refreshed')
  assert.deepEqual(calls.signed, [
    { bucket: 'photos', path: 'user/2026/a.jpg', expiresIn: 300 },
    { bucket: 'photos', path: 'user/2026/a.jpg', expiresIn: 300 },
  ])
})

test('expired signed URLs are replaced rather than returned from cache', async () => {
  let now = 10_000
  const { client } = createStorageClient({
    responses: [
      { data: { signedUrl: 'https://signed.example/expired' }, error: null },
      { data: { signedUrl: 'https://signed.example/current' }, error: null },
    ],
  })
  const resolver = createPhotoUrlResolver({ now: () => now })

  await resolver.getSignedUrl(client, 'user/2026/a.jpg')
  now += 300_001

  assert.equal(await resolver.getSignedUrl(client, 'user/2026/a.jpg'), 'https://signed.example/current')
})

test('concurrent image refreshes share one signed URL request', async () => {
  const refresh = deferred()
  const { client, calls } = createStorageClient({
    responses: [
      { data: { signedUrl: 'https://signed.example/first' }, error: null },
      refresh.promise,
    ],
  })
  const resolver = createPhotoUrlResolver()

  await resolver.getSignedUrl(client, 'user/2026/a.jpg')
  const first = resolver.getSignedUrl(client, 'user/2026/a.jpg', { forceRefresh: true })
  const second = resolver.getSignedUrl(client, 'user/2026/a.jpg', { forceRefresh: true })
  assert.equal(calls.signed.length, 2)

  refresh.resolve({ data: { signedUrl: 'https://signed.example/refreshed' }, error: null })
  assert.deepEqual(await Promise.all([first, second]), [
    'https://signed.example/refreshed',
    'https://signed.example/refreshed',
  ])
})

test('legacy public object URLs are converted to storage paths before signing', async () => {
  const { client, calls } = createStorageClient()
  const resolver = createPhotoUrlResolver()

  await resolver.getSignedUrl(
    client,
    'https://project.supabase.co/storage/v1/object/public/photos/user%201/2026/a.jpg?token=legacy',
  )

  assert.equal(calls.public.length, 0)
  assert.equal(calls.signed[0].path, 'user 1/2026/a.jpg')
})

test('unsafe storage paths are rejected before a signing request is made', async () => {
  const { client, calls } = createStorageClient()
  const resolver = createPhotoUrlResolver()

  await assert.rejects(
    resolver.getSignedUrl(client, '../private/photo.jpg'),
    /không hợp lệ/i,
  )
  assert.deepEqual(calls.signed, [])
})

test('missing storage paths fail explicitly instead of producing an empty image URL', async () => {
  const { client, calls } = createStorageClient()
  const resolver = createPhotoUrlResolver()

  await assert.rejects(resolver.getSignedUrl(client, ''), /storage path/i)
  assert.deepEqual(calls.signed, [])
})

test('lightbox media is built from signed URLs only when the viewer requests it', async () => {
  const { client, calls } = createStorageClient()
  const resolver = createPhotoUrlResolver()
  const photos = [
    { storage_path: 'user/2026/one.jpg', title: 'One' },
    { storage_path: 'user/2026/two.jpg', title: 'Two' },
  ]

  assert.equal(calls.signed.length, 0)
  const media = await resolver.resolveMedia(client, photos)

  assert.deepEqual(media, [
    {
      src: 'https://signed.example/user/2026/one.jpg',
      alt: 'One',
      caption: 'One',
    },
    {
      src: 'https://signed.example/user/2026/two.jpg',
      alt: 'Two',
      caption: 'Two',
    },
  ])
})

test('signing errors are surfaced without falling back to a public URL', async () => {
  const { client, calls } = createStorageClient({
    responses: [{ data: null, error: new Error('not authorized') }],
  })
  const resolver = createPhotoUrlResolver()

  await assert.rejects(
    resolver.getSignedUrl(client, 'user/2026/private.jpg'),
    /not authorized/,
  )
  assert.deepEqual(calls.public, [])
})

test('signed display URLs are not written into photo metadata', async () => {
  const { client, calls } = createStorageClient()

  await insertUploadedPhoto(client, { title: 'Beach' }, 'user/2026/beach.jpg')

  assert.deepEqual(calls.database, [
    {
      table: 'photos',
      payload: { title: 'Beach', storage_path: 'user/2026/beach.jpg' },
    },
  ])
  assert.deepEqual(calls.signed, [])
})
