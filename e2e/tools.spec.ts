// Tools for the whole file: update from a .pot template, find and replace, the same text in more places, Czech typography.
import { expect, test } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fixTypography, typographyIssues } from '../src/shared/typography'
import { replacer } from '../src/shared/replace'
import { type App, fixture, launch, tmp } from './helpers'

const HEAD = 'msgid ""\nmsgstr ""\n"Project-Id-Version: Demo 1.0\\n"\n"Language: cs_CZ\\n"\n"Content-Type: text/plain; charset=UTF-8\\n"\n"Plural-Forms: nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;\\n"\n\n'
const file = (name: string, body: string) => {
  const p = join(tmp(), name)
  writeFileSync(p, HEAD + body)
  return p
}
const tool = async (page: App['page'], name: string) => {
  await page.getByRole('button', { name: 'Nástroje' }).click()
  await page.getByRole('button', { name }).click()
}

test('update from a template keeps translations and marks the similar ones', async () => {
  const po = fixture('ukazka-cs_CZ.po')
  const pot = file(
    'new.pot',
    [
      '#: src/new.php:1\nmsgid "Save Changes"\nmsgstr ""',
      '#: src/new.php:2\nmsgid "Delete all"\nmsgstr ""',
      '#: src/new.php:3\nmsgid "Completely new sentence"\nmsgstr ""',
      '#: src/new.php:4\nmsgid "%d item"\nmsgid_plural "%d items"\nmsgstr[0] ""\nmsgstr[1] ""'
    ].join('\n\n') + '\n'
  )
  // "Deleted all" is similar to "Delete all", "Open the dashboard" has a translation that nothing new resembles.
  writeFileSync(po, readFileSync(po, 'utf8').replace('msgid "Delete"', 'msgid "Deleted all"').replace(/(dashboard<\/strong>"\r?\nmsgstr) ""/, '$1 "Otevřít <strong>nástěnku</strong>"'))
  const { app, page } = await launch({ file: po })
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
  }, pot)
  await tool(page, 'Aktualizovat ze šablony…')
  const dlg = page.getByRole('dialog', { name: 'Aktualizovat ze šablony' })
  await expect(dlg.getByRole('row', { name: /Nové řetězce/ })).toContainText('2')
  await expect(dlg.getByRole('row', { name: /podobným starším/ })).toContainText('1')
  await expect(dlg.getByRole('row', { name: /Odebrané/ })).toContainText('3')
  await dlg.getByRole('button', { name: 'Aktualizovat' }).click()
  await expect(page.locator('.file-title')).toContainText('●')
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Uložit', exact: true }).click()
    await expect(page.locator('.file-title')).not.toContainText('●')
    const out = readFileSync(po, 'utf8')
    expect(out).toContain('#: src/new.php:1\nmsgid "Save Changes"\nmsgstr "Uložit změny"')
    expect(out).toContain('#: src/new.php:2\n#, fuzzy\n#| msgid "Deleted all"\nmsgid "Delete all"\nmsgstr "Smazat starý"')
    expect(out).toContain('msgid "Completely new sentence"\nmsgstr ""')
    expect(out).toContain('msgstr[2] ""')
    expect(out).not.toContain('src/admin.php')
    expect(out).toContain('"Project-Id-Version: Demo 1.0\\n"')
    expect(out.match(/#~ msgid "Open the <strong>dashboard<\/strong>"/g)).toHaveLength(1)
    expect(out.match(/#~ msgid "Old string"/g)).toHaveLength(1)
    // The second save (after an edit) must not add the removed strings again.
    if (!i) {
      await page.getByRole('listbox', { name: 'Řetězce' }).getByText('Completely new').click()
      await page.getByRole('textbox', { name: 'Překlad', exact: true }).pressSequentially('x')
      await page.getByRole('textbox', { name: 'Překlad', exact: true }).fill('')
    }
  }
  await app.close()
})

test('find and replace, the same text and typography in the whole file', async () => {
  const po = file(
    'demo-cs_CZ.po',
    [
      'msgid "One"\nmsgstr "Rubrika a rubrika"',
      'msgid "Two"\nmsgstr "Rubrikami"',
      'msgid "Three %s"\nmsgstr "Říká \\"%s\\"..."',
      'msgid "Same"\nmsgstr ""',
      'msgctxt "menu"\nmsgid "Same"\nmsgstr ""'
    ].join('\n\n') + '\n'
  )
  const { app, page } = await launch({ file: po })
  const saved = async () => {
    await page.getByRole('button', { name: 'Uložit', exact: true }).click()
    await expect(page.locator('.file-title')).not.toContainText('●')
    return readFileSync(po, 'utf8')
  }
  const tr = page.getByRole('textbox', { name: 'Překlad', exact: true })
  await tr.fill('Stejné')
  await expect(page.getByText('Stejný text není přeložený ještě na 1 dalším místě.')).toBeVisible()
  await page.getByRole('button', { name: 'Použít i tam' }).click()
  await expect(page.getByRole('tab', { name: /Ke kontrole/ })).toContainText('1')

  await page.keyboard.press('ControlOrMeta+h')
  const dlg = page.getByRole('dialog', { name: 'Najít a nahradit' })
  await dlg.getByLabel('Najít').pressSequentially('rubrika')
  await dlg.getByLabel('Nahradit za').fill('kategorie')
  await expect(dlg.locator('.change')).toHaveCount(1)
  await dlg.getByLabel('Rozlišovat velikost písmen').uncheck()
  await expect(dlg.locator('.change')).toHaveCount(2)
  await dlg.locator('.change', { hasText: 'Two' }).getByRole('checkbox').uncheck()
  await dlg.getByRole('button', { name: 'Změnit 1 řetězec' }).click()

  await page.getByRole('tab', { name: /Upozornění/ }).click()
  await page.getByRole('listbox', { name: 'Řetězce' }).getByText('Three').click()
  await expect(page.getByText('České uvozovky jsou „ a “.')).toBeVisible()
  await page.getByRole('tab', { name: /Vše/ }).click()
  await tool(page, 'Česká typografie…')
  const typo = page.getByRole('dialog', { name: 'Česká typografie' })
  await typo.getByRole('button', { name: /^Změnit/ }).click()

  const out = await saved()
  expect(out).toContain('msgstr "kategorie a\u00a0kategorie"')
  expect(out).toContain('msgstr "Rubrikami"')
  expect(out).toContain('msgstr "Říká „%s“…"')
  expect(out).toContain('msgctxt "menu"\nmsgid "Same"\nmsgstr "Stejné"')
  // Each tool is one undo step.
  await page.keyboard.press('ControlOrMeta+z')
  await page.keyboard.press('ControlOrMeta+z')
  expect(await saved()).toContain('msgstr "Rubrika a rubrika"')
  await app.close()
})

test('typography rules and plain replacement', () => {
  const nb = '\u00a0'
  const cases: [string, string][] = [
    ['Klikněte na "Uložit".', 'Klikněte na „Uložit“.'],
    ['Plugin “%s” je v pořádku', `Plugin „%s“ je v${nb}pořádku`],
    ['„Chyba”', '„Chyba“'],
    ['<a href="x.php">"Nápověda"</a>', '<a href="x.php">„Nápověda“</a>'],
    ['"<b>%s</b>" se nahrál', '„<b>%s</b>“ se nahrál'],
    ['Hotovo %d%% z %s', `Hotovo %d${nb}%% z${nb}%s`],
    ['20% sleva', `20${nb}% sleva`],
    ['[video src="a.mp4"] a `x="1"`', `[video src="a.mp4"] a${nb}\`x="1"\``],
    ['Načítání...', 'Načítání…'],
    ['Úhlopříčka 5" x 7"', 'Úhlopříčka 5" x 7"'],
    ['50%C3 https://a.cz/%20x...', '50%C3 https://a.cz/%20x...']
  ]
  for (const [a, b] of cases) expect(fixTypography(a)).toBe(b)
  for (const [, b] of cases) expect(fixTypography(b)).toBe(b)
  expect(typographyIssues('V textu 20 % a „citace“ …')).toEqual([])

  expect(replacer({ find: 'a+b', to: '$&', matchCase: true, wholeWords: false })('a+b A+B')).toBe('$& A+B')
  expect(replacer({ find: 'řez', to: 'X', matchCase: false, wholeWords: true })('Řez řezy pořez')).toBe('X řezy pořez')
})
