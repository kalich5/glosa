// Storing keys: always encrypted, not at all without a system keyring; an unreadable key must not prevent the start.
import { expect, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, openSettings } from './helpers'

test('a key is stored only encrypted, nothing without a keyring', async () => {
  const { app, page, userData } = await launch()
  const file = join(userData, 'settings.json')
  const save = () => page.getByRole('button', { name: 'Uložit nastavení' }).click()
  await openSettings(page)
  await page.getByLabel('API klíč DeepL').fill('tajny-klic:fx')
  await save()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const stored = readFileSync(file, 'utf8')
  expect(JSON.parse(stored).secrets.deeplKey).toMatch(/^enc:/)
  expect(stored).not.toContain('tajny-klic')

  await app.evaluate(({ safeStorage }) => {
    safeStorage.isEncryptionAvailable = () => false
  })
  await openSettings(page)
  await page.getByRole('radio', { name: 'Tmavý' }).click()
  await page.getByLabel('API klíč DeepL').fill('druhy-klic:fx')
  await save()
  await expect(page.getByText('Klíč nejde bezpečně uložit')).toBeVisible()
  expect(readFileSync(file, 'utf8')).toBe(stored)
  await app.close()
})

test('unreadable keys: the app starts anyway', async () => {
  const first = await launch()
  await first.app.close()
  writeFileSync(join(first.userData, 'settings.json'), JSON.stringify({ mode: 'server', serverUrl: 'http://127.0.0.1:9', secrets: { deviceKey: 'enc:AAAA' } }))
  const { app, page } = await launch({ userData: first.userData })
  await expect(page.getByRole('button', { name: 'Nastavení' })).toBeVisible()
  await app.close()
})
