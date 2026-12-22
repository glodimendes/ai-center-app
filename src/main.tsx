import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { Capture } from './views/Capture'
import 'katex/dist/katex.min.css'
import './styles.css'

// Electron applies the saved appearance to this media query in every window.
const scheme = window.matchMedia('(prefers-color-scheme: dark)')
const applyTheme = () => { document.documentElement.dataset.theme = scheme.matches ? 'dark' : 'light' }
applyTheme()
scheme.addEventListener('change', applyTheme)

const isCapture = location.hash === '#capture'
createRoot(document.getElementById('root')!).render(<StrictMode>{isCapture ? <Capture /> : <App />}</StrictMode>)
