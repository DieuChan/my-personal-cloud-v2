
import React from 'react'
import ReactDOM from 'react-dom/client'
import { Theme } from '@astryxdesign/core/theme'
import { themes, defaultThemeSlug } from './astryx-themes'
import App from './App.jsx'
import './index.css'

const mount = document.getElementById('root')

if (!mount) {
  throw new Error('Missing React mount element #root.')
}

ReactDOM.createRoot(mount).render(
  <React.StrictMode>
    <Theme theme={themes[defaultThemeSlug]}>
      <App page={mount.closest('[data-page]')?.dataset.page ?? 'home'} />
    </Theme>
  </React.StrictMode>,
)
