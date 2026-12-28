// Interface language: English by default source, switching without losing unsaved work, server replies per request.
import { expect, test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, startServer, tmp } from './helpers'

test('the language switches at once and keeps unsaved work', async () => {
  const file = join(tmp(), 'plugin-cs_CZ.po')
  writeFileSync(file, 'msgid ""\nmsgstr ""\n"Language: cs_CZ\\n"\n\nmsgid "Save %s"\nmsgstr ""\n')
  const { app, page } = await launch({ file, language: 'en' })
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.getByRole('textbox', { name: 'Translation', exact: true }).fill('Uložit')
  await expect(page.getByText('Placeholders (%s, %d…) do not match the source.')).toBeVisible()
  await expect(page.getByText('1 string', { exact: false }).first()).toBeVisible()

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Interface language').selectOption('cs')
  await page.getByRole('button', { name: 'Save settings' }).click()

  await expect(page.locator('html')).toHaveAttribute('lang', 'cs')
  await expect(page.getByRole('textbox', { name: 'Překlad', exact: true })).toHaveValue('Uložit')
  await expect(page.getByText('Zástupné symboly (%s, %d…) neodpovídají originálu.')).toBeVisible()
  await app.close()
})

test('an installation from before the language choice stays Czech', async () => {
  const userData = tmp()
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ locale: 'cs' }))
  const { app, page } = await launch({ userData })
  await expect(page.locator('html')).toHaveAttribute('lang', 'cs')
  await app.close()
})

test('the server answers each device in its own language', async () => {
  const server = await startServer({})
  const error = async (language: string) =>
    ((await (await fetch(server.url + '/api/status', { headers: { 'Accept-Language': language } })).json()) as { error: string }).error
  const replies = await Promise.all(['cs-CZ,cs;q=0.9', 'en', 'xx', 'cs'].map(error))
  expect(replies).toEqual([
    'Neplatný nebo zneplatněný klíč zařízení.',
    'Invalid or revoked device key.',
    'Invalid or revoked device key.',
    'Neplatný nebo zneplatněný klíč zařízení.'
  ])
  await server.stop()
})
