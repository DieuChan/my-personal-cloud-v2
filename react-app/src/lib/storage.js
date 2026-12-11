export const PHOTO_BUCKET = 'photos'
export const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024
export const SIGNED_PHOTO_URL_TTL_SECONDS = 300
export const SIGNED_PHOTO_URL_REFRESH_MARGIN_MS = 60_000

function validateStoragePath(path) {
  const segments = path.split('/')
  if (
    path.startsWith('/') ||
    path.includes('\\') ||
    segments.some((segment) => !segment || segment === '.' || segment === '..')
  ) {
    throw new Error('Đường dẫn ảnh không hợp lệ.')
  }
  return path
}

export function normalizePhotoStoragePath(value) {
  if (typeof value !== 'string' || !value.trim()) return null

  if (/^https?:\/\//i.test(value)) {
    const url = new URL(value)
    const match = url.pathname.match(
      /\/storage\/v1\/object\/(?:public|sign)\/photos\/(.+)$/,
    )
    if (!match) throw new Error('URL ảnh cũ không thuộc bucket photos.')
    return validateStoragePath(
      match[1]
        .split('/')
        .map((segment) => decodeURIComponent(segment))
        .join('/'),
    )
  }

  return validateStoragePath(value)
}

export function createPhotoUrlResolver({
  now = () => Date.now(),
  refreshMarginMs = SIGNED_PHOTO_URL_REFRESH_MARGIN_MS,
} = {}) {
  const cache = new Map()
  const inFlight = new Map()
  const requestVersions = new Map()
  const listeners = new Set()
  let cacheEpoch = 0
  let version = 0

  async function getSignedUrl(client, value, { forceRefresh = false } = {}) {
    const storagePath = normalizePhotoStoragePath(value)
    if (!storagePath) throw new Error('Ảnh không có storage path hợp lệ.')

    const cached = cache.get(storagePath)
    if (!forceRefresh && cached &&
        cached.expiresAt > now() + refreshMarginMs) {
      return cached.url
    }
    if (inFlight.has(storagePath)) {
      return inFlight.get(storagePath).promise
    }

    const epoch = cacheEpoch
    const version = (requestVersions.get(storagePath) || 0) + 1
    requestVersions.set(storagePath, version)
    const request = client.storage
      .from(PHOTO_BUCKET)
      .createSignedUrl(storagePath, SIGNED_PHOTO_URL_TTL_SECONDS)
      .then(({ data, error }) => {
        if (error) throw error
        if (!data?.signedUrl) throw new Error('Supabase không trả về signed URL cho ảnh.')
        if (epoch === cacheEpoch && requestVersions.get(storagePath) === version) {
          cache.set(storagePath, {
            url: data.signedUrl,
            expiresAt: now() + SIGNED_PHOTO_URL_TTL_SECONDS * 1000,
          })
        }
        return data.signedUrl
      })
      .finally(() => {
        if (inFlight.get(storagePath)?.version === version) {
          inFlight.delete(storagePath)
        }
      })
    inFlight.set(storagePath, { promise: request, version })
    return request
  }

  function getRefreshDelay(value) {
    const storagePath = normalizePhotoStoragePath(value)
    if (!storagePath) return null
    const cached = cache.get(storagePath)
    if (!cached) return null
    return Math.max(0, cached.expiresAt - now() - refreshMarginMs)
  }

  async function resolveMedia(client, photos) {
    return Promise.all(photos.map(async (photo) => ({
      src: await getSignedUrl(client, photo.storage_path),
      alt: photo.title,
      caption: photo.title,
    })))
  }

  function clear() {
    cache.clear()
    inFlight.clear()
    requestVersions.clear()
    cacheEpoch += 1
    version += 1
    for (const listener of listeners) listener()
  }

  function subscribe(listener) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  function getVersion() {
    return version
  }

  return { clear, getRefreshDelay, getSignedUrl, getVersion, resolveMedia, subscribe }
}

const photoUrlResolver = createPhotoUrlResolver()

export function getPhotoSignedUrl(client, storagePath, options) {
  return photoUrlResolver.getSignedUrl(client, storagePath, options)
}

export function getPhotoUrlRefreshDelay(storagePath) {
  return photoUrlResolver.getRefreshDelay(storagePath)
}

export function resolvePhotoMedia(client, photos) {
  return photoUrlResolver.resolveMedia(client, photos)
}

export function clearPhotoUrlCache() {
  photoUrlResolver.clear()
}

export function subscribePhotoUrlCache(listener) {
  return photoUrlResolver.subscribe(listener)
}

export function getPhotoUrlCacheVersion() {
  return photoUrlResolver.getVersion()
}

export function formatDate(value) {
  return new Date(value).toLocaleDateString('vi-VN')
}

export function formatFileSize(bytes) {
  if (bytes > 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}
