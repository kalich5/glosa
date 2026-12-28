// Files and the editor (F1, F2, E1, E2): opening a .po from the command line, editing, saving without needless changes.
import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { fixture, launch } from './helpers'

test('opens a .po, saves a translation and keeps the file structure', async () => {
  const file = fixture('ukazka-cs_CZ.po')
  const before = readFileSync(file, 'utf8')
  const { app, page } = await launch({ file })

  await expect(page.getByRole('listbox', { name: 'Řetězce' })).toBeVisible()
  await page.getByRole('tab', { name: /Nepřeložené/ }).click()
  await page.getByRole('listbox', { name: 'Řetězce' }).getByText('Welcome to %s').click()
  await page.getByRole('textbox', { name: 'Překlad', exact: true }).fill('Vítejte v %s')
  await page.keyboard.press('ControlOrMeta+s')

  await expect.poll(() => readFileSync(file, 'utf8')).toContain('msgstr "Vítejte v %s"')
  const after = readFileSync(file, 'utf8')
  // Comments, context, fuzzy and obsolete entries stay.
  for (const keep of ['#. Tlačítko v nastavení', '#: src/admin.php:12', 'msgctxt "menu"', '#, fuzzy', '#~ msgid "Old string"']) expect(after).toContain(keep)
  // Apart from the header, only the edited string changed.
  const body = (s: string) => s.slice(s.indexOf('#. Tlačítko'))
  expect(body(after)).toBe(body(before).replace('msgid "Welcome to %s"\nmsgstr ""', 'msgid "Welcome to %s"\nmsgstr "Vítejte v %s"'))

  await app.close()
})

test('opens a file passed as a file:// address (Linux file managers)', async () => {
  const { app, page } = await launch({ file: pathToFileURL(fixture('ukazka-cs_CZ.po')).href })
  await expect(page.getByRole('listbox', { name: 'Řetězce' })).toBeVisible()
  await app.close()
})
