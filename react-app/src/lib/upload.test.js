import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createStoragePath,
  insertUploadedPhoto,
  uploadFileWithProgress,
  validatePhotoFile,
} from './upload.js'

test('validatePhotoFile accepts the existing image types under 10 MB', () => {
  for (const [name, type] of [
    ['image.jpg', 'image/jpeg'],
    ['image.jpeg', 'image/jpeg'],
    ['image.png', 'image/png'],
    ['image.webp', 'image/webp'],
  ]) {
    assert.equal(
      validatePhotoFile({ name, type, size: 1024 }),
      null,
    )
  }
})

test('validatePhotoFile rejects mismatched types, unsupported extensions, empty files, and files over 10 MB', () => {
  assert.match(
    validatePhotoFile({ name: 'image.svg', type: 'image/svg+xml', size: 10 }),
    /JPG, JPEG, PNG, WebP/,
  )
  assert.match(
    validatePhotoFile({ name: 'image.png', type: 'image/jpeg', size: 10 }),
    /JPG, JPEG, PNG, WebP/,
  )
  assert.match(
    validatePhotoFile({ name: 'image.jpg', type: 'image/jpeg', size: 0 }),
    /rỗng/,
  )
  assert.match(
    validatePhotoFile({
      name: 'image.jpg',
      type: 'image/jpeg',
      size: 10 * 1024 * 1024 + 1,
    }),
    /10 MB/,
  )
})

test('createStoragePath preserves the existing per-user year and uuid path format', () => {
  assert.equal(
    createStoragePath('user-1', 'image.jpeg', new Date('2026-12-10'), 'abc-123'),
    'user-1/2026/abc-123.jpg',
  )
})

test('uploadFileWithProgress uses the signed-in token and reports progress', async () => {
  const requests = []
  class FakeXhr {
    upload = {}
    headers = {}
    open(method, url) {
      this.method = method
      this.url = url
    }
    setRequestHeader(name, value) {
      this.headers[name] = value
    }
    send(body) {
      this.body = body
      this.upload.onprogress({ lengthComputable: true, loaded: 3, total: 4 })
      this.status = 201
      this.onload()
      requests.push(this)
    }
  }
  const progress = []
  const file = { type: 'image/jpeg' }
  const client = {
    auth: {
      async getSession() {
        return { data: { session: { access_token: 'user-token' } }, error: null }
      },
    },
  }
  await uploadFileWithProgress({
    client,
    file,
    storagePath: 'user-1/2026/my photo.jpg',
    supabaseUrl: 'https://project.supabase.co/',
    anonKey: 'publishable',
    onProgress: (value) => progress.push(value),
    xhrFactory: () => new FakeXhr(),
  })

  assert.equal(requests[0].method, 'POST')
  assert.equal(
    requests[0].url,
    'https://project.supabase.co/storage/v1/object/photos/user-1/2026/my%20photo.jpg',
  )
  assert.equal(requests[0].headers.Authorization, 'Bearer user-token')
  assert.equal(requests[0].headers.apikey, 'publishable')
  assert.deepEqual(progress, [75])
})

test('uploadFileWithProgress aborts the active request when its signal is cancelled', async () => {
  class FakeXhr {
    upload = {}
    open() {}
    setRequestHeader() {}
    send() {}
    abort() {
      this.onabort()
    }
  }
  const controller = new AbortController()
  const client = {
    auth: {
      async getSession() {
        return { data: { session: { access_token: 'user-token' } }, error: null }
      },
    },
  }
  const upload = uploadFileWithProgress({
    client,
    file: { type: 'image/jpeg' },
    storagePath: 'user-1/2026/photo.jpg',
    supabaseUrl: 'https://project.supabase.co',
    anonKey: 'publishable',
    signal: controller.signal,
    xhrFactory: () => new FakeXhr(),
  })

  test('uploadFileWithProgress marks network failures as an unknown Storage outcome', async () => {
    class FakeXhr {
      upload = {}
      open() {}
      setRequestHeader() {}
      send() {
        this.onerror()
      }
    }
    const client = {
      auth: {
        async getSession() {
          return { data: { session: { access_token: 'user-token' } }, error: null }
        },
      },
    }

    await assert.rejects(
      uploadFileWithProgress({
        client,
        file: { type: 'image/jpeg' },
        storagePath: 'user-1/2026/photo.jpg',
        supabaseUrl: 'https://project.supabase.co',
        anonKey: 'publishable',
        xhrFactory: () => new FakeXhr(),
      }),
      (error) => {
        assert.equal(error.uploadStatusUnknown, true)
        assert.match(error.message, /Lỗi mạng/)
        return true
      },
    )
  })
  controller.abort()
  await assert.rejects(
    upload,
    (cause) => cause.name === 'AbortError' && /Đã hủy tải lên/.test(cause.message),
  )
})

test('insertUploadedPhoto returns the photo ID used by tag linking', async () => {
  const calls = []
  const client = {
    from(table) {
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return { data: null, error: null }
                },
              }
            },
          }
        },
        insert(payload) {
          calls.push({ table, payload })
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
  const id = await insertUploadedPhoto(
    client,
    { title: 'Beach' },
    'user-1/2026/beach.jpg',
  )
  assert.equal(id, 'photo-1')
  assert.deepEqual(calls, [
    {
      table: 'photos',
      payload: {
        title: 'Beach',
        storage_path: 'user-1/2026/beach.jpg',
      },
    },
  ])
})

test('insertUploadedPhoto does not delete the Storage object when metadata insert fails', async () => {
  const calls = { insert: 0, lookup: 0, remove: 0 }
  const client = {
    storage: {
      from() {
        return {
          async remove() {
            calls.remove += 1
            return { error: null }
          },
        }
      },
    },
    from() {
      return {
        select() {
          return this
        },
        eq() {
          return this
        },
        async maybeSingle() {
          calls.lookup += 1
          return { data: null, error: null }
        },
        insert() {
          calls.insert += 1
          return {
            select() {
              return {
                async single() {
                  return { data: null, error: new Error('metadata insert failed') }
                },
              }
            },
          }
        },
      }
    },
  }

  await assert.rejects(
    insertUploadedPhoto(client, { title: 'Beach' }, 'user/2026/beach.jpg'),
    /metadata insert failed/,
  )
  assert.deepEqual(calls, { insert: 1, lookup: 2, remove: 0 })
})

test('insertUploadedPhoto reuses metadata already saved for the same upload path', async () => {
  let inserted = false
  let insertCalls = 0
  const client = {
    from() {
      return {
        select() {
          return this
        },
        eq() {
          return this
        },
        async maybeSingle() {
          return {
            data: inserted ? { id: 'existing-photo' } : null,
            error: null,
          }
        },
        insert() {
          insertCalls += 1
          inserted = true
          return {
            select() {
              return {
                async single() {
                  return { data: { id: 'existing-photo' }, error: null }
                },
              }
            },
          }
        },
      }
    },
  }

  assert.equal(
    await insertUploadedPhoto(client, { title: 'Beach' }, 'user/2026/beach.jpg'),
    'existing-photo',
  )
  assert.equal(inserted, true)
  assert.equal(
    await insertUploadedPhoto(client, { title: 'Beach' }, 'user/2026/beach.jpg'),
    'existing-photo',
  )
  assert.equal(insertCalls, 1)
})
