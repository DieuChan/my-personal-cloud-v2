import assert from 'node:assert/strict'
import test from 'node:test'
import React, { act, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import { parseHTML } from 'linkedom'
import PhotoImage from './PhotoImage.js'
import {
  clearPhotoUrlCache,
  getPhotoUrlRefreshDelay,
} from '../lib/storage.js'
import { usePhotoLightbox } from '../lib/usePhotoLightbox.js'

function installGlobal(name, value) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value,
    writable: true,
  })
  return () => {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete globalThis[name]
  }
}

async function setupDom() {
  const dom = parseHTML('<html><body></body></html>')
  const observers = []
  class FakeIntersectionObserver {
    constructor(callback) {
      this.callback = callback
      observers.push(this)
    }
    observe(target) {
      this.target = target
    }
    disconnect() {}
    intersect() {
      this.callback([{ isIntersecting: true, target: this.target }])
    }
  }
  dom.window.IntersectionObserver = FakeIntersectionObserver
  const restore = [
    installGlobal('window', dom.window),
    installGlobal('document', dom.document),
    installGlobal('navigator', dom.window.navigator),
    installGlobal('HTMLElement', dom.window.HTMLElement),
    installGlobal('Node', dom.window.Node),
    installGlobal('IntersectionObserver', FakeIntersectionObserver),
    installGlobal('MutationObserver', dom.window.MutationObserver),
    installGlobal('IS_REACT_ACT_ENVIRONMENT', true),
  ]
  const root = createRoot(dom.document.body)
  return {
    dom,
    observers,
    root,
    async cleanup() {
      await act(async () => root.unmount())
      clearPhotoUrlCache()
      for (const restoreGlobal of restore.reverse()) restoreGlobal()
    },
  }
}

function createClient({ error = null } = {}) {
  const calls = { signed: [], public: [] }
  let signingError = error
  let signedHandler = null
  const client = {
    storage: {
      from() {
        return {
          async createSignedUrl(path, expiresIn) {
            calls.signed.push({ path, expiresIn })
            if (signedHandler) return signedHandler(path)
            if (signingError) return { data: null, error: signingError }
            return { data: { signedUrl: `https://signed.example/${path}` }, error: null }
          },
          getPublicUrl(path) {
            calls.public.push(path)
            return { data: { publicUrl: `https://public.example/${path}` } }
          },
        }
      },
    },
  }
  return {
    client,
    calls,
    setError(nextError) {
      signingError = nextError
    },
    setSignedHandler(handler) {
      signedHandler = handler
    },
  }
}

function deferred() {
  let resolve
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

function LightboxHarness({ client, photos }) {
  const photoLightbox = usePhotoLightbox(client, photos)
  return React.createElement(
    Fragment,
    null,
    React.createElement(
      'button',
      {
        disabled: photoLightbox.loading,
        onClick: () => void photoLightbox.open(1),
      },
      'Open photos',
    ),
    React.createElement(
      'button',
      {
        onClick: () => void photoLightbox.open(0),
      },
      'Open first photo',
    ),
    React.createElement(
      'button',
      {
        onClick: () => void photoLightbox.lightbox.onIndexChange(0),
      },
      'Previous photo',
    ),
    React.createElement(
      'button',
      {
        onClick: () => void photoLightbox.retry(),
      },
      'Retry signed URL',
    ),
    React.createElement(
      'p',
      { 'data-lightbox-state': true },
      `${photoLightbox.lightbox.isOpen}:${photoLightbox.lightbox.index}`,
    ),
    photoLightbox.error
      ? React.createElement('p', { role: 'alert' }, photoLightbox.error)
      : null,
  )
}

test('PhotoImage signs lazily and renders the signed image when it becomes visible', async () => {
  const dom = await setupDom()
  const { client, calls } = createClient()
  try {
    await act(async () => {
      dom.root.render(
        React.createElement(PhotoImage, {
          alt: 'Gallery image',
          client,
          loading: 'lazy',
          storagePath: 'user/2026/gallery.jpg',
        }),
      )
    })

    assert.equal(calls.signed.length, 0)
    await act(async () => {
      dom.observers[dom.observers.length - 1].intersect()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    assert.equal(calls.signed.length, 1)
    assert.equal(calls.signed[0].expiresIn, 300)
    assert.equal(
      dom.dom.document.querySelector('img').getAttribute('src'),
      'https://signed.example/user/2026/gallery.jpg',
    )
  } finally {
    await dom.cleanup()
  }
})

test('Gallery and Photo lightboxes sign media only when opened and then open at the selected image', async () => {
  const dom = await setupDom()
  const { client, calls } = createClient()
  const photos = [
    { storage_path: 'user/2026/first.jpg', title: 'First' },
    { storage_path: 'user/2026/second.jpg', title: 'Second' },
  ]
  try {
    await act(async () => {
      dom.root.render(React.createElement(LightboxHarness, { client, photos }))
    })
    assert.equal(calls.signed.length, 0)

    await act(async () => {
      dom.dom.document.querySelector('button').dispatchEvent(
        new dom.dom.window.Event('click', { bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    assert.deepEqual(calls.signed.map(({ path }) => path), ['user/2026/second.jpg'])
    assert.equal(
      dom.dom.document.querySelector('[data-lightbox-state]').textContent,
      'true:1',
    )

    await act(async () => {
      dom.dom.document.querySelectorAll('button')[2].dispatchEvent(
        new dom.dom.window.Event('click', { bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    assert.deepEqual(
      calls.signed.map(({ path }) => path),
      ['user/2026/second.jpg', 'user/2026/first.jpg'],
    )
    assert.equal(
      dom.dom.document.querySelector('[data-lightbox-state]').textContent,
      'true:0',
    )
  } finally {
    await dom.cleanup()
  }
})

test('PhotoImage exposes signing errors and never falls back to a public object URL', async () => {
  const dom = await setupDom()
  const { client, calls } = createClient({ error: new Error('not authorized') })
  try {
    await act(async () => {
      dom.root.render(
        React.createElement(PhotoImage, {
          alt: 'Private image',
          client,
          loading: 'eager',
          storagePath: 'user/2026/private.jpg',
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    assert.equal(dom.dom.document.querySelector('img').getAttribute('src'), null)
    assert.match(dom.dom.document.querySelector('[role="alert"]').textContent, /not authorized/)
    assert.deepEqual(calls.public, [])
  } finally {
    await dom.cleanup()
  }
})

test('PhotoImage allows retrying after signed URL generation fails', async () => {
  const dom = await setupDom()
  const { client, calls, setError } = createClient({
    error: new Error('temporarily unavailable'),
  })
  try {
    await act(async () => {
      dom.root.render(
        React.createElement(PhotoImage, {
          alt: 'Retry image',
          client,
          loading: 'eager',
          storagePath: 'user/2026/retry.jpg',
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    assert.equal(calls.signed.length, 1)

    setError(null)
    await act(async () => {
      dom.dom.document.querySelector('button').dispatchEvent(
        new dom.dom.window.Event('click', { bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    assert.equal(calls.signed.length, 2)
    assert.equal(
      dom.dom.document.querySelector('img').getAttribute('src'),
      'https://signed.example/user/2026/retry.jpg',
    )
  } finally {
    await dom.cleanup()
  }
})

test('PhotoImage stops after a refreshed image fails and exposes manual retry', async () => {
  const dom = await setupDom()
  const { client, calls, setSignedHandler } = createClient()
  setSignedHandler(async () => ({
    data: { signedUrl: `https://signed.example/retry-${calls.signed.length}` },
    error: null,
  }))
  try {
    await act(async () => {
      dom.root.render(
        React.createElement(PhotoImage, {
          alt: 'Broken image',
          client,
          loading: 'eager',
          storagePath: 'user/2026/broken.jpg',
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    await act(async () => {
      dom.dom.document.querySelector('img').dispatchEvent(
        new dom.dom.window.Event('error'),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    assert.equal(calls.signed.length, 2)

    await act(async () => {
      dom.dom.document.querySelector('img').dispatchEvent(
        new dom.dom.window.Event('error'),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    assert.equal(calls.signed.length, 2)
    assert.ok(dom.dom.document.querySelector('button'))

    await act(async () => {
      dom.dom.document.querySelector('button').dispatchEvent(
        new dom.dom.window.Event('click', { bubbles: true }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    assert.equal(calls.signed.length, 3)
    assert.equal(
      dom.dom.document.querySelector('img').getAttribute('src'),
      'https://signed.example/retry-3',
    )
  } finally {
    await dom.cleanup()
  }
})

test('a stale lightbox signing request cannot replace the newer selection', async () => {
  const dom = await setupDom()
  const { client, calls, setSignedHandler } = createClient()
  const first = deferred()
  const second = deferred()
  setSignedHandler((path) =>
    path.endsWith('first.jpg') ? first.promise : second.promise,
  )
  const photos = [
    { storage_path: 'user/2026/first.jpg', title: 'First' },
    { storage_path: 'user/2026/second.jpg', title: 'Second' },
  ]
  try {
    await act(async () => {
      dom.root.render(React.createElement(LightboxHarness, { client, photos }))
    })
    const buttons = dom.dom.document.querySelectorAll('button')
    await act(async () => {
      buttons[0].dispatchEvent(new dom.dom.window.Event('click', { bubbles: true }))
      buttons[1].dispatchEvent(new dom.dom.window.Event('click', { bubbles: true }))
    })

    second.resolve({
      data: { signedUrl: 'https://signed.example/second' },
      error: null,
    })
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))
    first.resolve({
      data: { signedUrl: 'https://signed.example/first' },
      error: null,
    })
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)))

    assert.deepEqual(calls.signed.map(({ path }) => path), [
      'user/2026/second.jpg',
      'user/2026/first.jpg',
    ])
    assert.equal(
      dom.dom.document.querySelector('[data-lightbox-state]').textContent,
      'true:0',
    )
  } finally {
    await dom.cleanup()
  }
})

test('a failed signed URL refresh stops automatic retries and remains recoverable', async () => {
  const dom = await setupDom()
  const { client, calls, setError } = createClient()
  const realSetTimeout = globalThis.setTimeout
  const realClearTimeout = globalThis.clearTimeout
  const dateNowDescriptor = Object.getOwnPropertyDescriptor(Date, 'now')
  let now = Date.now()
  const timers = []
  installGlobal('setTimeout', (callback, delay = 0) => {
    const timer = { callback, delay, cleared: false }
    timers.push(timer)
    return timer
  })
  installGlobal('clearTimeout', (timer) => {
    if (timer) timer.cleared = true
  })
  Object.defineProperty(Date, 'now', { configurable: true, value: () => now })
  const photos = [{ storage_path: 'user/2026/refresh.jpg', title: 'Refresh' }]

  try {
    await act(async () => {
      dom.root.render(React.createElement(LightboxHarness, { client, photos }))
    })
    await act(async () => {
      dom.dom.document.querySelectorAll('button')[1].dispatchEvent(
        new dom.dom.window.Event('click', { bubbles: true }),
      )
      await new Promise((resolve) => realSetTimeout(resolve, 0))
    })
    assert.equal(
      dom.dom.document.querySelector('[data-lightbox-state]').textContent,
      'true:0',
    )
    assert.equal(getPhotoUrlRefreshDelay(photos[0].storage_path), 240_000)
    const refreshTimer = timers.find((timer) => timer.delay === 240_000)
    assert.ok(refreshTimer, JSON.stringify(timers.map(({ delay }) => delay)))

    setError(new Error('refresh denied'))
    now += refreshTimer.delay
    await act(async () => {
      refreshTimer.callback()
      await new Promise((resolve) => realSetTimeout(resolve, 0))
    })

    assert.equal(calls.signed.length, 2)
    assert.match(dom.dom.document.querySelector('[role="alert"]').textContent, /refresh denied/)
    assert.equal(
      dom.dom.document.querySelector('[data-lightbox-state]').textContent,
      'false:0',
    )
    assert.equal(
      timers.filter((timer) => !timer.cleared && timer.delay === 0).length,
      0,
    )
  } finally {
    await dom.cleanup()
    installGlobal('setTimeout', realSetTimeout)
    installGlobal('clearTimeout', realClearTimeout)
    if (dateNowDescriptor) Object.defineProperty(Date, 'now', dateNowDescriptor)
    else delete Date.now
  }
})

test('Gallery, album, photo detail, and Admin images use the shared signed-image component', async () => {
  const dom = await setupDom()
  const { client, calls } = createClient()
  const imagePaths = [
    ['Gallery image', 'gallery.jpg', 'lazy'],
    ['Album cover', 'cover.jpg', 'lazy'],
    ['Photo detail', 'detail.jpg', 'eager'],
    ['Admin thumbnail', 'admin.jpg', 'lazy'],
  ]
  try {
    await act(async () => {
      dom.root.render(
        imagePaths.map(([alt, path, loading]) =>
          React.createElement(PhotoImage, {
            alt,
            client,
            key: path,
            loading,
            storagePath: `user/2026/${path}`,
          }),
        ),
      )
    })

    assert.deepEqual(calls.signed.map(({ path }) => path), ['user/2026/detail.jpg'])
    await act(async () => {
      for (const observer of dom.observers) observer.intersect()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })

    assert.deepEqual(
      calls.signed.map(({ path }) => path).sort(),
      [
        'user/2026/admin.jpg',
        'user/2026/cover.jpg',
        'user/2026/detail.jpg',
        'user/2026/gallery.jpg',
      ],
    )
  } finally {
    await dom.cleanup()
  }
})
