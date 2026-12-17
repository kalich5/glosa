// Odeslání na WordPress.org: editor překladu smí uložit rovnou schválené, ostatní jen návrhy.
import { expect, test } from '@playwright/test'
import { launch, mock } from './helpers'

const PO = 'msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n\nmsgid "Hello"\nmsgstr ""\n'

// Formulář jako v GlotPressu: editor má výběr stavu (předvybrané „current“), ostatní skryté „waiting“.
const form = (editor: boolean) =>
  `<form method="post" enctype="multipart/form-data" action="/projects/wp-plugins/demo/stable/cs/default/import-translations/?done"><input type="file" name="import-file">` +
  (editor
    ? '<select name="status"><option value="current" selected="selected">Current</option><option value="waiting">Waiting</option></select>'
    : '<input type="hidden" name="status" value="waiting" />') +
  '<input type="hidden" name="_gp_route_nonce" value="n1"><input type="submit"></form>'

test('odeslání na WordPress.org: schválené jen pro editora překladu', async () => {
  let editor = true
  const glotpress = await mock((path) => {
    if (!path.startsWith('/projects/wp-plugins/demo/stable/cs/default/')) return undefined
    if (path.includes('/export-translations/')) return [200, PO]
    if (path.endsWith('/import-translations/')) return [200, form(editor)]
    return [200, '<div class="notice">Překlady přidány.</div>']
  })
  const { app, page } = await launch({ env: { GLOSA_WPORG_URL: glotpress.url } })
  const sentStatus = () => glotpress.requests.filter((r) => r.method === 'POST').map((r) => r.body.match(/name="status"\r\n\r\n(\w+)/)?.[1])
  try {
    await app.evaluate(({ session }, url) => session.fromPartition('persist:wporg').cookies.set({ url, name: 'wordpress_logged_in_test', value: 'tester|1|t|s' }), glotpress.url)
    await page.getByRole('button', { name: 'Z WordPress.org…' }).click()
    await page.getByLabel('Slug nebo odkaz z translate.wordpress.org').fill('demo')
    await page.getByRole('dialog').getByRole('button', { name: 'Otevřít', exact: true }).click()
    await page.getByRole('listbox', { name: 'Řetězce' }).getByText('Hello', { exact: true }).click()
    await page.getByRole('textbox', { name: 'Překlad', exact: true }).fill('Ahoj')

    // Editor: volba je vidět a zaškrtnutá → status=current.
    await page.getByRole('button', { name: 'Odeslat na WordPress.org' }).click()
    let dlg = page.getByRole('dialog')
    await expect(dlg.getByLabel('Uložit rovnou jako schválené')).toBeChecked()
    await dlg.getByRole('button', { name: 'Odeslat 1 řetězec' }).click()
    await expect(dlg).toContainText('Překlady přidány.')
    expect(sentStatus()).toEqual(['current'])
    await dlg.getByText('Zavřít', { exact: true }).click()

    // Editor bez zaškrtnutí → jen návrh, i když GlotPress předvybírá „current“.
    await page.getByRole('button', { name: 'Odeslat na WordPress.org' }).click()
    dlg = page.getByRole('dialog')
    await dlg.getByLabel('Uložit rovnou jako schválené').uncheck()
    await dlg.getByRole('button', { name: 'Odeslat 1 řetězec' }).click()
    await expect(dlg).toContainText('Překlady přidány.')
    expect(sentStatus()).toEqual(['current', 'waiting'])
    await dlg.getByText('Zavřít', { exact: true }).click()

    // Bez oprávnění: volba se neukáže, posílá se návrh.
    editor = false
    await page.getByRole('button', { name: 'Odeslat na WordPress.org' }).click()
    dlg = page.getByRole('dialog')
    await expect(dlg).toContainText('objeví jako návrhy ke schválení')
    await expect(dlg.getByLabel('Uložit rovnou jako schválené')).toHaveCount(0)
    await dlg.getByRole('button', { name: 'Odeslat 1 řetězec' }).click()
    await expect(dlg).toContainText('Překlady přidány.')
    expect(sentStatus()).toEqual(['current', 'waiting', 'waiting'])
  } finally {
    await app.close()
    await glotpress.close()
  }
})
