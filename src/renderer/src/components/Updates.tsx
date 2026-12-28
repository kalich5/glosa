import { useEffect, useState } from 'react'
import type { UpdateState } from '@shared/types'
import { api } from '../util'

export function useUpdateState(): UpdateState | null {
  const [u, setU] = useState<UpdateState | null>(null)
  useEffect(() => {
    api().updateState().then(setU)
    return api().onUpdateState(setU)
  }, [])
  return u
}

export function describeUpdate(u: UpdateState): string {
  switch (u.status) {
    case 'disabled':
      return u.message ?? 'Aktualizace jsou vypnuté.'
    case 'idle':
      return 'Zatím nezkontrolováno.'
    case 'checking':
      return 'Hledám novou verzi…'
    case 'none':
      // Hláška nese důvod, např. že na GitHubu zatím žádné vydání není.
      return u.message ?? 'Máte nejnovější verzi.'
    case 'available':
      return `Je k dispozici verze ${u.version}.${u.portable ? ' Tahle instalace se neaktualizuje sama – stáhněte si novou verzi z GitHubu.' : ''}`
    case 'downloading':
      return `Stahuji verzi ${u.version}… ${u.percent ?? 0} %`
    case 'ready':
      return `Verze ${u.version} je stažená. Nainstaluje se po restartu (nebo při příštím zavření aplikace).`
    case 'error':
      return `Kontrola selhala: ${u.message ?? 'neznámá chyba'}`
  }
}

/** Restart a instalace – s dotazem, pokud jsou neuložené změny. */
export function installNow(dirty: boolean): void {
  if (dirty && !window.confirm('Máte neuložené změny. Restartovat bez uložení?')) return
  api().installUpdate()
}

export function UpdateSection({ dirty, auto, onAuto }: { dirty: boolean; auto: boolean; onAuto: (v: boolean) => void }) {
  const u = useUpdateState()
  if (!u) return null
  return (
    <div className="settings-section">
      <h3>
        Aktualizace <span className="badge gray">Glosa {u.current}</span>
        {u.portable && <span className="badge gray">aktualizuje se ručně</span>}
      </h3>
      <div className="field">
        <small>{describeUpdate(u)}</small>
        {u.status === 'downloading' && (
          <div className="bar">
            <div className="g" style={{ width: `${u.percent ?? 0}%` }} />
          </div>
        )}
      </div>
      {u.status !== 'disabled' && (
        <>
          <label className="field check">
            <input type="checkbox" checked={auto} onChange={(e) => onAuto(e.target.checked)} />
            <span>Kontrolovat aktualizace automaticky</span>
          </label>
          <small className="muted">Glosa se po spuštění a pak každých 6 hodin zeptá GitHubu na novou verzi. Nic dalšího se neposílá. Vypnuté = jen po kliknutí na tlačítko.</small>
        </>
      )}
      <div className="row">
        {u.status === 'ready' ? (
          <button className="btn primary" onClick={() => installNow(dirty)}>
            Restartovat a nainstalovat
          </button>
        ) : u.status === 'available' && u.portable ? (
          <a className="btn primary" href={u.url} target="_blank" rel="noreferrer">
            Stáhnout z GitHubu
          </a>
        ) : (
          <button className="btn" disabled={u.status === 'disabled' || u.status === 'checking' || u.status === 'downloading'} onClick={() => api().checkUpdates()}>
            Zkontrolovat aktualizace
          </button>
        )}
      </div>
    </div>
  )
}
