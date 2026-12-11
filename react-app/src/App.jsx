import { lazy, Suspense, useEffect, useState } from 'react'
import { AppShell } from '@astryxdesign/core/AppShell'
import { Button } from '@astryxdesign/core/Button'
import {
  TopNav,
  TopNavHeading,
  TopNavItem,
} from '@astryxdesign/core/TopNav'
import { useSupabaseClient } from './lib/useSupabaseClient.js'
import LoadState from './components/LoadState.jsx'
import { clearPhotoUrlCache } from './lib/storage.js'
import './App.css'

const AdminPage = lazy(() => import('./pages/AdminPage.jsx'))
const AlbumsPage = lazy(() => import('./pages/AlbumsPage.jsx'))
const GalleryPage = lazy(() => import('./pages/GalleryPage.jsx'))
const HomePage = lazy(() => import('./pages/HomePage.jsx'))
const LoginPage = lazy(() => import('./pages/LoginPage.jsx'))
const PhotoPage = lazy(() => import('./pages/PhotoPage.jsx'))

function App({ page }) {
  const [hasSession, setHasSession] = useState(false)
  const [sessionError, setSessionError] = useState('')
  const { client, error: clientError } = useSupabaseClient()

  useEffect(() => {
    if (!client) return undefined

    let active = true
    client.auth.getSession().then(({ data, error }) => {
      if (error) throw error
      if (active) setHasSession(Boolean(data.session))
    }).catch((error) => {
      if (active) setSessionError(error.message || 'Không thể kiểm tra phiên đăng nhập.')
    })
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      clearPhotoUrlCache()
      if (active) setHasSession(Boolean(session))
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [client])

  const pages = {
    home: <HomePage />,
    gallery: <GalleryPage />,
    albums: <AlbumsPage />,
    photo: <PhotoPage />,
    login: <LoginPage />,
    admin: <AdminPage />,
  }
  const content = pages[page]

  if (!content) throw new Error(`Unknown page entry: ${page}`)

  return (
    <AppShell
      height="auto"
      contentPadding={0}
      topNav={
        <TopNav
          label="Điều hướng chính"
          heading={
            <TopNavHeading
              heading="My Personal Cloud"
              headingHref="index.html"
            />
          }
          startContent={
            <>
              <TopNavItem
                label="Trang chủ"
                href="index.html"
                isSelected={page === 'home'}
              />
              <TopNavItem
                label="Thư viện"
                href="gallery.html"
                isSelected={page === 'gallery'}
              />
              <TopNavItem
                label="Album"
                href="albums.html"
                isSelected={page === 'albums'}
              />
              {hasSession ? (
                <TopNavItem
                  label="Quản trị"
                  href="admin.html"
                  isSelected={page === 'admin'}
                />
              ) : null}
            </>
          }
          endContent={
            <Button
              label={hasSession ? 'Quản trị' : 'Đăng nhập'}
              href={hasSession ? 'admin.html' : 'login.html'}
              variant="primary"
            />
          }
        />
      }
    >
      {clientError || sessionError ? (
        <p className="session-error" role="alert">
          {clientError || sessionError}
        </p>
      ) : null}
      <Suspense fallback={<LoadState isLoading message="Đang mở trang…" />}>
        {content}
      </Suspense>
      <footer className="site-footer">
        My Personal Cloud · Lưu giữ những khoảnh khắc của bạn
      </footer>
    </AppShell>
  )
}

export default App
