import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Lightbox } from '@astryxdesign/core/Lightbox'
import {
  getPhotoSignedUrl,
  getPhotoUrlCacheVersion,
  getPhotoUrlRefreshDelay,
  subscribePhotoUrlCache,
} from './storage.js'

const placeholderSrc = 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='

export function usePhotoLightbox(client, photos) {
  const [index, setIndex] = useState(0)
  const [openState, setOpenState] = useState(() => ({
    version: getPhotoUrlCacheVersion(),
    photos,
    value: false,
  }))
  const [mediaState, setMediaState] = useState(() => ({
    version: getPhotoUrlCacheVersion(),
    photos,
    value: {},
  }))
  const [errorState, setErrorState] = useState(() => ({
    version: getPhotoUrlCacheVersion(),
    photos,
    value: '',
  }))
  const [loadingState, setLoadingState] = useState(() => ({
    version: getPhotoUrlCacheVersion(),
    photos,
    value: false,
  }))
  const [retryIndex, setRetryIndex] = useState(0)
  const [navigationRequest, setNavigationRequest] = useState(null)
  const requestIdRef = useRef(0)
  const cacheVersion = useSyncExternalStore(
    subscribePhotoUrlCache,
    getPhotoUrlCacheVersion,
    getPhotoUrlCacheVersion,
  )
  const mediaByPath = mediaState.version === cacheVersion &&
    mediaState.photos === photos
    ? mediaState.value
    : {}
  const error = errorState.version === cacheVersion &&
    errorState.photos === photos
    ? errorState.value
    : ''
  const loading = loadingState.version === cacheVersion &&
    loadingState.photos === photos &&
    loadingState.value
  const isOpen = openState.version === cacheVersion &&
    openState.photos === photos &&
    openState.value
  const media = photos.map((photo) => ({
    src: mediaByPath[photo.storage_path] || placeholderSrc,
    alt: photo.title,
    caption: photo.title,
  }))

  const loadIndex = useCallback(async (nextIndex, openAfterLoad) => {
    const photo = photos[nextIndex]
    if (!client || !photo?.storage_path) return false

    const requestId = ++requestIdRef.current
    const requestCacheVersion = cacheVersion
    setLoadingState({ version: requestCacheVersion, photos, value: true })
    setErrorState({ version: requestCacheVersion, photos, value: '' })
    try {
      const signedUrl = await getPhotoSignedUrl(client, photo.storage_path)
      if (
        requestId !== requestIdRef.current ||
        requestCacheVersion !== getPhotoUrlCacheVersion()
      ) {
        return false
      }
      setMediaState((current) => ({
        version: requestCacheVersion,
        photos,
        value: {
          ...(current.version === requestCacheVersion &&
            current.photos === photos
            ? current.value
            : {}),
          [photo.storage_path]: signedUrl,
        },
      }))
      setIndex(nextIndex)
      setRetryIndex(nextIndex)
      if (openAfterLoad) {
        setOpenState({ version: requestCacheVersion, photos, value: true })
      }
      return true
    } catch (cause) {
      if (
        requestId === requestIdRef.current &&
        requestCacheVersion === getPhotoUrlCacheVersion()
      ) {
        setRetryIndex(nextIndex)
        setErrorState({
          version: requestCacheVersion,
          photos,
          value: cause.message || 'Không thể tạo liên kết an toàn cho ảnh.',
        })
        setOpenState({ version: requestCacheVersion, photos, value: false })
      }
      return false
    } finally {
      if (requestId === requestIdRef.current) {
        setLoadingState({ version: requestCacheVersion, photos, value: false })
      }
    }
  }, [cacheVersion, client, photos])

  const open = useCallback(
    (nextIndex = 0) => loadIndex(nextIndex, true),
    [loadIndex],
  )
  const onIndexChange = useCallback((nextIndex) => {
    setNavigationRequest({ index: nextIndex })
  }, [])
  const retry = useCallback(
    () => loadIndex(retryIndex, true),
    [loadIndex, retryIndex],
  )
  const close = useCallback(() => {
    setLoadingState({ version: cacheVersion, photos, value: false })
    setOpenState({ version: cacheVersion, photos, value: false })
  }, [cacheVersion, photos])

  useEffect(() => {
    requestIdRef.current += 1
  }, [cacheVersion, photos])

  useEffect(() => {
    if (!navigationRequest) return undefined

    let active = true
    void Promise.resolve().then(() => {
      if (!active) return
      void loadIndex(navigationRequest.index, false).finally(() => {
        if (active) {
          setNavigationRequest((current) =>
            current === navigationRequest ? null : current,
          )
        }
      })
    })
    return () => {
      active = false
    }
  }, [loadIndex, navigationRequest])

  useEffect(() => {
    if (!isOpen) requestIdRef.current += 1
  }, [isOpen])

  useEffect(() => {
    const photo = photos[index]
    if (!isOpen || !client || !photo?.storage_path) return undefined

    let active = true
    let timer

    function scheduleRefresh() {
      const delay = getPhotoUrlRefreshDelay(photo.storage_path)
      if (delay !== null) timer = setTimeout(refreshCurrent, delay)
    }

    async function refreshCurrent() {
      try {
        const signedUrl = await getPhotoSignedUrl(
          client,
          photo.storage_path,
          { forceRefresh: true },
        )
        if (active) {
          setMediaState((current) => ({
            version: cacheVersion,
            photos,
            value: {
              ...(current.version === cacheVersion &&
                current.photos === photos
                ? current.value
                : {}),
              [photo.storage_path]: signedUrl,
            },
          }))
          scheduleRefresh()
        }
      } catch (cause) {
        if (active) {
          requestIdRef.current += 1
          setRetryIndex(index)
          setErrorState({
            version: cacheVersion,
            photos,
            value: cause.message || 'Không thể làm mới liên kết ảnh an toàn.',
          })
          setOpenState({ version: cacheVersion, photos, value: false })
        }
      }
    }

    scheduleRefresh()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [cacheVersion, client, index, isOpen, photos])

  const onOpenChange = useCallback((nextOpen) => {
    if (nextOpen) {
      setOpenState({ version: cacheVersion, photos, value: true })
    } else {
      close()
    }
  }, [cacheVersion, close, photos])

  const element = createElement(Lightbox, {
    isOpen,
    onOpenChange,
    media,
    index,
    onIndexChange,
    hasZoom: true,
  })

  return {
    error,
    lightbox: { close, element, index, isOpen, onIndexChange },
    loading,
    open,
    retry,
  }
}
