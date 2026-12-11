import assert from 'node:assert/strict'
import test from 'node:test'
import {
  checkAdminAccess,
  createAlbum,
  deletePhotoAndObject,
  loadAdminData,
  setPhotoTags,
  signInAdmin,
  updateAlbum,
  updatePhoto,
} from './admin-data.js'

function createClient({
  session = null,
  profile = null,
  data = {},
  errors = {},
  errorsByAction = {},
} = {}) {
  const calls = []
  const client = {
    auth: {
      async getSession() {
        return { data: { session }, error: errors.session }
      },
      async signInWithPassword(credentials) {
        calls.push({ table: 'auth', action: 'signInWithPassword', credentials })
        return { data: { session }, error: errors.signIn }
      },
      async signOut() {
        calls.push({ table: 'auth', action: 'signOut' })
        return { error: null }
      },
    },
    storage: {
      from(bucket) {
        return {
          async remove(paths) {
            calls.push({ table: `storage:${bucket}`, action: 'remove', paths })
            return { data: paths, error: errors.storage }
          },
        }
      },
    },
    from(table) {
      const query = { table, action: 'select', filters: [], payload: null }
      const chain = {}
      for (const method of ['delete', 'eq', 'in', 'insert', 'order', 'select', 'upsert', 'update', 'limit']) {
        chain[method] = (...args) => {
          if (['delete', 'insert', 'upsert', 'update'].includes(method)) {
            query.action = method
          }
          if (['eq', 'in', 'order', 'limit', 'select'].includes(method)) {
            query.filters.push([method, ...args])
          }
          if (['insert', 'upsert', 'update'].includes(method)) {
            query.payload = args[0]
          }
          return chain
        }
      }
      chain.maybeSingle = async () => {
        calls.push(query)
        return table === 'profiles'
          ? { data: profile, error: errors[table] }
          : { data: data[table] ?? null, error: errorsByAction[`${table}:${query.action}`] || errors[table] }
      }
      chain.single = async () => {
        calls.push(query)
        return {
          data: data[table] ?? { id: 'created-id' },
          error: errorsByAction[`${table}:${query.action}`] || errors[table],
        }
      }
      chain.then = (resolve, reject) => {
        calls.push(query)
        return Promise.resolve({
          data: data[table] ?? [],
          error: errorsByAction[`${table}:${query.action}`] || errors[table],
          count: data[`${table}:count`] ?? 0,
        }).then(resolve, reject)
      }
      return chain
    },
  }
  return { client, calls }
}

const session = { user: { id: 'user-1' }, access_token: 'session-token' }

test('checkAdminAccess does not query profiles without an authenticated session', async () => {
  const { client, calls } = createClient()
  assert.deepEqual(await checkAdminAccess(client), {
    isAdmin: false,
    session: null,
  })
  assert.equal(calls.length, 0)
})

test('checkAdminAccess reads the current user admin flag', async () => {
  const { client, calls } = createClient({
    session,
    profile: { is_admin: true },
  })
  assert.deepEqual(await checkAdminAccess(client), { isAdmin: true, session })
  assert.equal(calls[0].table, 'profiles')
  assert.deepEqual(calls[0].filters.at(-1), ['eq', 'id', 'user-1'])
})

test('checkAdminAccess surfaces profile permission errors', async () => {
  const { client } = createClient({
    session,
    errors: { profiles: new Error('profile denied') },
  })
  await assert.rejects(checkAdminAccess(client), /profile denied/)
})

test('signInAdmin trims email and signs out when the account is not an admin', async () => {
  const { client, calls } = createClient({
    session,
    profile: { is_admin: false },
  })
  await assert.rejects(
    signInAdmin(client, '  admin@example.com ', 'password'),
    /không có quyền quản trị/i,
  )
  assert.deepEqual(calls[0].credentials, {
    email: 'admin@example.com',
    password: 'password',
  })
  assert.deepEqual(calls.at(-1), { table: 'auth', action: 'signOut' })
})

test('signInAdmin signs out if it cannot verify the profile', async () => {
  const { client, calls } = createClient({
    session,
    errors: { profiles: new Error('profile unavailable') },
  })
  await assert.rejects(signInAdmin(client, 'admin@example.com', 'password'), /profile unavailable/)
  assert.deepEqual(calls.at(-1), { table: 'auth', action: 'signOut' })
})

test('signInAdmin returns an authenticated admin session', async () => {
  const { client } = createClient({ session, profile: { is_admin: true } })
  assert.equal(await signInAdmin(client, 'admin@example.com', 'password'), session)
})

test('setPhotoTags saves new links before deleting old ones', async () => {
  const { client, calls } = createClient({
    data: {
      photo_tags: [{ tag_id: 'tag-old' }],
      tags: [{ id: 'tag-a' }, { id: 'tag-b' }],
    },
  })
  await setPhotoTags(client, 'photo-1', [' Bien ', 'bien', '', 'Đêm'])
  assert.deepEqual(
    calls.map(({ table, action }) => [table, action]),
    [
      ['photo_tags', 'select'],
      ['tags', 'upsert'],
      ['photo_tags', 'upsert'],
      ['photo_tags', 'delete'],
    ],
  )
  assert.deepEqual(calls[1].payload, [{ name: 'bien' }, { name: 'đêm' }])
})

test('setPhotoTags keeps old links when saving new links fails', async () => {
  const { client, calls } = createClient({
    data: {
      photo_tags: [{ tag_id: 'tag-old' }],
      tags: [{ id: 'tag-new' }],
    },
    errorsByAction: {
      'photo_tags:upsert': new Error('link insert failed'),
    },
  })

  await assert.rejects(setPhotoTags(client, 'photo-1', ['new']), /link insert failed/)
  assert.deepEqual(
    calls.map(({ table, action }) => [table, action]),
    [
      ['photo_tags', 'select'],
      ['tags', 'upsert'],
      ['photo_tags', 'upsert'],
    ],
  )
})

test('updatePhoto keeps existing metadata fields and tag relation separate', async () => {
  const { client, calls } = createClient()
  await updatePhoto(client, 'photo-1', {
    title: 'Biển',
    description: 'Buổi chiều',
    album_id: 'album-1',
    is_public: true,
    is_featured: false,
  })
  assert.equal(calls[0].table, 'photos')
  assert.equal(calls[0].action, 'update')
  assert.deepEqual(calls[0].payload, {
    title: 'Biển',
    description: 'Buổi chiều',
    album_id: 'album-1',
    is_public: true,
    is_featured: false,
  })
})

test('createAlbum trims title and converts empty description to null', async () => {
  const { client, calls } = createClient()
  await createAlbum(client, '  Du lịch  ', '  ')
  assert.deepEqual(calls[0].payload, {
    title: 'Du lịch',
    description: null,
  })
})

test('updateAlbum updates the existing album record', async () => {
  const { client, calls } = createClient()
  await updateAlbum(client, 'album-1', ' Biển ', ' Nghỉ hè ')
  assert.equal(calls[0].action, 'update')
  assert.deepEqual(calls[0].payload, {
    title: 'Biển',
    description: 'Nghỉ hè',
  })
  assert.deepEqual(calls[0].filters.at(-1), ['eq', 'id', 'album-1'])
})

test('deletePhotoAndObject deletes metadata then its existing storage object', async () => {
  const { client, calls } = createClient()
  await deletePhotoAndObject(client, {
    id: 'photo-1',
    storage_path: 'user-1/2026/photo.jpg',
  })

  test('deletePhotoAndObject reports metadata deletion when Storage cleanup fails', async () => {
    const { client, calls } = createClient({
      errors: { storage: new Error('storage unavailable') },
    })

    await assert.rejects(
      deletePhotoAndObject(client, {
        id: 'photo-1',
        storage_path: 'user-1/2026/photo.jpg',
      }),
      (error) => {
        assert.equal(error.name, 'PhotoStorageCleanupError')
        assert.equal(error.metadataDeleted, true)
        assert.equal(error.storagePath, 'user-1/2026/photo.jpg')
        assert.match(error.message, /storage unavailable/)
        return true
      },
    )
    assert.equal(calls[0].table, 'photos')
    assert.equal(calls[1].table, 'storage:photos')
  })
  assert.equal(calls[0].table, 'photos')
  assert.equal(calls[0].action, 'delete')
  assert.deepEqual(calls[1], {
    table: 'storage:photos',
    action: 'remove',
    paths: ['user-1/2026/photo.jpg'],
  })
})

test('loadAdminData preserves the 500-row photo limit and existing tag count relation', async () => {
  const { client, calls } = createClient()
  await loadAdminData(client)
  assert.equal(calls.length, 3)
  assert.ok(calls.some((call) => call.filters.some((filter) => filter[0] === 'limit' && filter[1] === 500)))
  assert.ok(
    calls.some((call) =>
      call.filters.some(
        (filter) => filter[0] === 'select' && filter[1] === '*, photo_tags(count)',
      ),
    ),
  )
})
