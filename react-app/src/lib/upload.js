import { MAX_PHOTO_SIZE_BYTES, PHOTO_BUCKET } from './storage.js'

const allowedTypes = new Map([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
])

function createAbortError(uploadStarted = false) {
  const error = new Error('Đã hủy tải lên')
  error.name = 'AbortError'
  error.uploadStarted = uploadStarted
  return error
}

export function validatePhotoFile(file) {
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (!allowedTypes.has(extension) || allowedTypes.get(extension) !== file.type) {
    return `${file.name}: chỉ hỗ trợ JPG, JPEG, PNG, WebP`
  }
  if (!file.size) return `${file.name}: tệp ảnh rỗng`
  if (file.size > MAX_PHOTO_SIZE_BYTES) {
    return `${file.name}: lớn hơn 10 MB`
  }
  return null
}

export function createStoragePath(
  userId,
  fileName,
  now = new Date(),
  id = globalThis.crypto.randomUUID(),
) {
  const extension = fileName.split('.').pop()?.toLowerCase()
  const normalizedExtension = extension === 'jpeg' ? 'jpg' : extension
  return `${userId}/${now.getFullYear()}/${id}.${normalizedExtension}`
}

export async function uploadFileWithProgress({
  client,
  file,
  storagePath,
  supabaseUrl,
  anonKey,
  onProgress,
  signal,
  xhrFactory = () => new XMLHttpRequest(),
}) {
  if (signal?.aborted) throw createAbortError()
  const { data, error } = await client.auth.getSession()
  if (error) throw error
  if (signal?.aborted) throw createAbortError()
  if (!data.session) {
    throw new Error('Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.')
  }

  const encodedPath = storagePath.split('/').map(encodeURIComponent).join('/')
  const xhr = xhrFactory()

  return new Promise((resolve, reject) => {
    xhr.open(
      'POST',
      `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${PHOTO_BUCKET}/${encodedPath}`,
    )
    xhr.setRequestHeader('Authorization', `Bearer ${data.session.access_token}`)
    xhr.setRequestHeader('apikey', anonKey)
    xhr.setRequestHeader('Content-Type', file.type)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(Math.round((event.loaded / event.total) * 100))
      }
    }
    const abort = () => xhr.abort()
    xhr.onload = () => {
      signal?.removeEventListener('abort', abort)
      if (xhr.status < 300) {
        resolve(xhr)
      } else {
        reject(
          new Error(
            `Lỗi ${xhr.status}: ${xhr.responseText.slice(0, 120) || 'Tải ảnh thất bại.'}`,
          ),
        )
      }
    }
    xhr.onerror = () => {
      signal?.removeEventListener('abort', abort)
      if (signal?.aborted) {
        reject(createAbortError(true))
      } else {
        const error = new Error('Lỗi mạng khi tải lên')
        error.uploadStatusUnknown = true
        reject(error)
      }
    }
    xhr.onabort = () => {
      signal?.removeEventListener('abort', abort)
      reject(createAbortError(true))
    }
    if (signal?.aborted) {
      reject(createAbortError())
      return
    }
    signal?.addEventListener('abort', abort, { once: true })
    xhr.send(file)
  })
}

export async function insertUploadedPhoto(client, photo, storagePath) {
  const findExistingPhoto = () =>
    client
      .from('photos')
      .select('id')
      .eq('storage_path', storagePath)
      .maybeSingle()
  const { data: existingPhoto, error: lookupError } = await findExistingPhoto()
  if (lookupError) throw lookupError
  if (existingPhoto?.id) return existingPhoto.id

  const { data, error } = await client
    .from('photos')
    .insert({ ...photo, storage_path: storagePath })
    .select('id')
    .single()
  if (!error) {
    if (!data?.id) throw new Error('Supabase không trả về mã metadata ảnh.')
    return data.id
  }

  const { data: confirmedPhoto, error: confirmationError } =
    await findExistingPhoto()
  if (confirmationError) {
    throw new Error(
      `${error.message} Không thể xác minh metadata đã được lưu: ${confirmationError.message}`,
      { cause: error },
    )
  }
  if (confirmedPhoto?.id) return confirmedPhoto.id
  throw error
}

export function getImageDimensions(file) {
  return new Promise((resolve) => {
    const image = new Image()
    const objectUrl = URL.createObjectURL(file)
    image.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve({ width: image.naturalWidth, height: image.naturalHeight })
    }
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      resolve({ width: null, height: null })
    }
    image.src = objectUrl
  })
}
