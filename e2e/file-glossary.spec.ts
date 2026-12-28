// Glossary check in the whole file (Q3, Q4): the "Warnings" filter finds a violated term even in a string that was not opened.
import { expect, test } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launch, tmp } from './helpers'

test('the Warnings filter finds a violated term in the whole file', async () => {
  const file = join(tmp(), 'terminy-cs_CZ.po')
  const pair = (id: string, str: string) => `msgid "${id}"\nmsgstr "${str}"\n`
  writeFileSync(
    file,
    ['msgid ""\nmsgstr ""\n"Language: cs_CZ\\n"\n', pair('Save', 'Uložit'), pair('Enter a prompt', 'Zadejte výzvu'), pair('New prompt', 'Nové zadání')].join('\n')
  )
  const { app, page } = await launch({ file })
  const issues = page.getByRole('tab', { name: /Upozornění/ })
  const list = page.getByRole('listbox', { name: 'Řetězce' })
  await expect(issues).toContainText('1')
  await issues.click()
  await expect(list.getByRole('option')).toHaveCount(1)
  await list.getByText('Enter a prompt').click()
  await expect(page.getByText('Glosář: „prompt“')).toBeVisible()
  await page.getByRole('textbox', { name: 'Překlad', exact: true }).fill('Napište zadání')
  await expect(issues).toContainText('0')
  await app.close()
})
