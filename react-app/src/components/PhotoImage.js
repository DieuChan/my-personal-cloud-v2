import {
  createElement,
  Fragment,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Text } from '@astryxdesign/core/Text'
import {
  getPhotoSignedUrl,
  getPhotoUrlCacheVersion,
  getPhotoUrlRefreshDelay,
  subscribePhotoUrlCache,
} from '../lib/storage.js'

function PhotoImage({
  client,
  storagePath,
  loading = 'lazy',
  decoding = 'async',
  alt,
  ...imageProps
}) {
  const visibleRef = useRef(loading !== 'lazy')
  const observedPathRef = useRef(storagePath)
  const [refreshRequest, setRefreshRequest] = useState(0)
  const [refreshAttempt, setRefreshAttempt] = useState({
    path: storagePath,
    tried: false,
  })
  const [imageNode, setImageNode] = useState(null)
  const [image, setImage] = useState(null)
  const [imageError, setImageError] = useState(null)
  const cacheVersion = useSyncExternalStore(
    subscribePhotoUrlCache,
    getPhotoUrlCacheVersion,
    getPhotoUrlCacheVersion,
  )

  useEffect(() => {
    if (observedPathRef.current !== storagePath) {
      observedPathRef.current = storagePath
      visibleRef.current = loading !== 'lazy'
    }

    let active = true
    let timer
    let observer
    if (loading !== 'lazy') visibleRef.current = true

    async function load(forceRefresh) {
      if (!active) return
      try {
        const url = await getPhotoSignedUrl(client, storagePath, { forceRefresh })
        if (!active) return
        setImage({ path: storagePath, url, cacheVersion })
        setImageError(null)
        const delay = getPhotoUrlRefreshDelay(storagePath)
        if (delay !== null) {
          timer = setTimeout(() => load(true), delay)
        }
      } catch (cause) {
        if (!active) return
        setImage(null)
        setImageError({
          path: storagePath,
          cacheVersion,
          message: cause.message || 'Không thể tạo liên kết an toàn cho ảnh.',
        })
      }
    }

    function start() {
      if (!active) return
      visibleRef.current = true
      void load(refreshRequest > 0)
    }

    if (client && storagePath) {
      if (visibleRef.current ||
          typeof globalThis.IntersectionObserver === 'undefined') {
        start()
      } else if (imageNode) {
        observer = new globalThis.IntersectionObserver((entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect()
            start()
          }
        })
        observer.observe(imageNode)
      }
    }

    return () => {
      active = false
      clearTimeout(timer)
      observer?.disconnect()
    }
  }, [cacheVersion, client, imageNode, loading, refreshRequest, storagePath])

  function refreshFailedImage() {
    if (!image?.url ||
        image.path !== storagePath ||
        image.cacheVersion !== cacheVersion) {
      setImageError({
        path: storagePath,
        cacheVersion,
        message: 'Không thể tải ảnh bằng liên kết an toàn.',
      })
      setImage(null)
      return
    }
    if (refreshAttempt.path === storagePath && refreshAttempt.tried) {
      setImageError({
        path: storagePath,
        cacheVersion,
        message: 'Không thể tải ảnh bằng liên kết an toàn.',
      })
      setImage(null)
      return
    }
    setRefreshAttempt({ path: storagePath, tried: true })
    setImage(null)
    setRefreshRequest((current) => current + 1)
  }

  function retryImage() {
    setRefreshAttempt({ path: storagePath, tried: false })
    setImage(null)
    setImageError(null)
    setRefreshRequest((current) => current + 1)
  }

  const src = image?.path === storagePath && image.cacheVersion === cacheVersion
    ? image.url
    : undefined
  const error = client && !storagePath
    ? 'Ảnh không có storage path hợp lệ.'
    : imageError?.path === storagePath &&
        imageError.cacheVersion === cacheVersion
      ? imageError.message
      : ''

  return createElement(
    Fragment,
    null,
    createElement('img', {
      ...imageProps,
      alt,
      decoding,
      loading,
      onError: refreshFailedImage,
      onLoad: () => {
        setRefreshAttempt({ path: storagePath, tried: false })
        setImageError(null)
      },
      ref: setImageNode,
      src,
    }),
    error
      ? createElement(
          Fragment,
          null,
          createElement(
            Text,
            { as: 'p', role: 'alert' },
            'Không thể hiển thị ảnh: ',
            error,
          ),
          createElement(Button, {
            label: 'Thử tải lại ảnh',
            onClick: retryImage,
            variant: 'secondary',
          }),
        )
      : null,
  )
}

export default PhotoImage
