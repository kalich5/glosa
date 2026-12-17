// Aktualizace (U1–U3): kontrola nové verze proti napodobenině GitHub Releases (GLOSA_UPDATE_URL).
import { expect, test } from '@playwright/test'
import { launch, mock, openSettings } from './helpers'

const feed = (version: string) => mock((path) => (path.split('?')[0] === '/latest.yml' ? [200, `version: ${version}\npath: Glosa-Setup-${version}.exe\nsha512: x\n`] : undefined))

test('přenosná verze: najde novější vydání a nabídne stažení z GitHubu', async () => {
  const gh = await feed('99.0.0')
  const { app, page } = await launch({ env: { GLOSA_UPDATE_URL: gh.url, PORTABLE_EXECUTABLE_DIR: 'C:\\Glosa' } })
  try {
    await openSettings(page)
    await page.getByRole('button', { name: 'Zkontrolovat aktualizace' }).click()
    await expect(page.getByText('Je k dispozici verze 99.0.0.')).toBeVisible()
    await expect(page.getByRole('link', { name: 'Stáhnout z GitHubu' })).toBeVisible()
  } finally {
    await app.close()
    await gh.close()
  }
})

test('instalační verze: stejná nebo starší verze na GitHubu = nejnovější', async () => {
  const gh = await feed('0.0.1')
  const { app, page } = await launch({ env: { GLOSA_UPDATE_URL: gh.url } })
  try {
    await openSettings(page)
    await page.getByRole('button', { name: 'Zkontrolovat aktualizace' }).click()
    await expect(page.getByText('Máte nejnovější verzi.')).toBeVisible()
  } finally {
    await app.close()
    await gh.close()
  }
})

test('bez vydání na GitHubu ukáže srozumitelnou hlášku', async () => {
  const gh = await mock(() => undefined)
  const { app, page } = await launch({ env: { GLOSA_UPDATE_URL: gh.url, PORTABLE_EXECUTABLE_DIR: 'C:\\Glosa' } })
  try {
    await openSettings(page)
    await page.getByRole('button', { name: 'Zkontrolovat aktualizace' }).click()
    await expect(page.getByText('Na GitHubu zatím není žádné vydání.')).toBeVisible()
  } finally {
    await app.close()
    await gh.close()
  }
})
