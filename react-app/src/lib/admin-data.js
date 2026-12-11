import { PHOTO_BUCKET } from './storage.js'

export async function checkAdminAccess(client) {
  const { data: sessionData, error: sessionError } =
    await client.auth.getSession()
  if (sessionError) throw sessionError

  const session = sessionData.session
  if (!session) return { isAdmin: false, session: null }

  const { data: profile, error } = await client
    .from('profiles')
    .select('is_admin')
    .eq('id', session.user.id)
    .maybeSingle()
  if (error) throw error

  return { isAdmin: Boolean(profile?.is_admin), session }
}

export async function signInAdmin(client, email, password) {
  const { error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  })
  if (error) throw error

  try {
    const access = await checkAdminAccess(client)
    if (!access.isAdmin) throw new Error('Tài khoản này không có quyền quản trị.')
    return access.session
  } catch (cause) {
    const { error: signOutError } = await client.auth.signOut()
    if (signOutError) {
      throw new Error(
        `${cause.message} Không thể kết thúc phiên đăng nhập: ${signOutError.message}`,
        { cause },
      )
    }
    throw cause
  }
}

export async function loadAdminData(client) {
  const [albumsResult, photosResult, tagsResult] = await Promise.all([
    client.from('albums').select('*').order('created_at', { ascending: false }),
    client
      .from('photos')
      .select('*, photo_tags(tags(name))')
      .order('created_at', { ascending: false })
      .limit(500),
    client
      .from('tags')
      .select('*, photo_tags(count)')
      .order('name'),
  ])
  for (const result of [albumsResult, photosResult, tagsResult]) {
    if (result.error) throw result.error
  }

  return {
    albums: albumsResult.data ?? [],
    photos: photosResult.data ?? [],
    tags: tagsResult.data ?? [],
  }
}

export async function setPhotoTags(client, photoId, rawNames) {
  const names = [
    ...new Set(
      rawNames.map((name) => name.trim().toLowerCase()).filter(Boolean),
    ),
  ]
  const { data: existingLinks, error: existingError } = await client
    .from('photo_tags')
    .select('tag_id')
    .eq('photo_id', photoId)
  if (existingError) throw existingError

  let tags = []
  if (names.length) {
    const { data, error } = await client
      .from('tags')
      .upsert(names.map((name) => ({ name })), { onConflict: 'name' })
      .select()
    if (error) throw error
    tags = data
  }

  const existingIds = new Set((existingLinks || []).map(({ tag_id }) => tag_id))
  const desiredIds = new Set(tags.map(({ id }) => id))
  const linksToAdd = [...desiredIds]
    .filter((tagId) => !existingIds.has(tagId))
    .map((tagId) => ({ photo_id: photoId, tag_id: tagId }))

  if (linksToAdd.length) {
    const { error } = await client
      .from('photo_tags')
      .upsert(linksToAdd, {
        onConflict: 'photo_id,tag_id',
        ignoreDuplicates: true,
      })
    if (error) throw error
  }

  const staleIds = [...existingIds].filter((tagId) => !desiredIds.has(tagId))
  if (staleIds.length) {
    const { error } = await client
      .from('photo_tags')
      .delete()
      .eq('photo_id', photoId)
      .in('tag_id', staleIds)
    if (error) throw error
  }
}

export async function updatePhoto(client, photoId, fields) {
  const { error } = await client
    .from('photos')
    .update({
      title: fields.title.trim() || 'Không tên',
      description: fields.description.trim() || null,
      album_id: fields.album_id || null,
      is_public: Boolean(fields.is_public),
      is_featured: Boolean(fields.is_featured),
    })
    .eq('id', photoId)
  if (error) throw error
}

export async function createAlbum(client, title, description) {
  const { error } = await client.from('albums').insert({
    title: title.trim(),
    description: description.trim() || null,
  })
  if (error) throw error
}

export async function updateAlbum(client, albumId, title, description) {
  const { error } = await client
    .from('albums')
    .update({ title: title.trim(), description: description.trim() || null })
    .eq('id', albumId)
  if (error) throw error
}

export async function deleteAlbum(client, albumId) {
  const { error } = await client.from('albums').delete().eq('id', albumId)
  if (error) throw error
}

export async function setAlbumCover(client, albumId, photoId) {
  const { error } = await client
    .from('albums')
    .update({ cover_photo_id: photoId })
    .eq('id', albumId)
  if (error) throw error
}

export async function deleteTag(client, tagId) {
  const { error } = await client.from('tags').delete().eq('id', tagId)
  if (error) throw error
}

export async function deletePhotoAndObject(client, photo) {
  const { error: photoError } = await client
    .from('photos')
    .delete()
    .eq('id', photo.id)
  if (photoError) throw photoError

  try {
    await removePhotoObject(client, photo.storage_path)
  } catch (storageError) {
    const error = new Error(
      `Metadata đã xóa nhưng chưa dọn được tệp Storage: ${storageError.message}`,
      { cause: storageError },
    )
    error.name = 'PhotoStorageCleanupError'
    error.metadataDeleted = true
    error.storagePath = photo.storage_path
    error.photoTitle = photo.title
    throw error
  }
}

export async function removePhotoObject(client, storagePath) {
  const { error } = await client.storage
    .from(PHOTO_BUCKET)
    .remove([storagePath])
  if (error) throw error
}
