import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'
import { api, applyLanguage } from './util'

// The language has to be known before the first render; without it the app stays in English.
api()
  .getSettings()
  .then((s) => applyLanguage(s.uiLang), () => undefined)
  .then(() => createRoot(document.getElementById('root')!).render(<App />))
