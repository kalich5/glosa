// WordPress core (W4): opening subprojects as one file and submitting suggestions to the right subprojects.
import { expect, test } from '@playwright/test'
import { launch, mock } from './helpers'

const po = (...ids: string[]) =>
  'msgid ""\nmsgstr ""\n"Content-Type: text/plain; charset=UTF-8\\n"\n"Plural-Forms: nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;\\n"\n\n' +
  ids.map((id) => `msgid "${id}"\nmsgstr ""\n`).join('\n')

// "Settings" is both in the front end and in the administration, as on the real translate.wordpress.org.
const PARTS: Record<string, string[]> = {
  'wp/dev': ['Hello World', 'Settings'],
  'wp/dev/admin': ['Settings', 'Dashboard'],
  'wp/dev/admin/network': ['Network Admin'],
  'wp/dev/cc': ['Prague']
}

test('WordPress core: open as one file and submit to the subprojects', async () => {
  const glotpress = await mock((path) => {
    const m = path.match(/^\/projects\/(.+)\/cs\/default\/(export-translations|import-translations)\//)
    if (!m || !PARTS[m[1]]) return undefined
    if (m[2] === 'export-translations') return [200, po(...PARTS[m[1]])]
    if (path.endsWith('/import-translations/'))
      return [200, `<form method="post" enctype="multipart/form-data" action="/projects/${m[1]}/cs/default/import-translations/?done"><input type="file" name="import-file"><input type="hidden" name="_gp_route_nonce" value="n1"><input type="submit"></form>`]
    return [200, '<div class="notice">Návrhy přidány.</div>']
  })
  const { app, page } = await launch({ env: { GLOSA_WPORG_URL: glotpress.url } })
  try {
    // WordPress.org sign-in = a cookie in a separate session (Glosa never sees the password).
    await app.evaluate(({ session }, url) => session.fromPartition('persist:wporg').cookies.set({ url, name: 'wordpress_logged_in_test', value: 'tester|1|t|s' }), glotpress.url)

    await page.getByRole('button', { name: 'Z WordPress.org…' }).click()
    await page.getByLabel('Typ').selectOption('core')
    await page.getByRole('dialog').getByRole('button', { name: 'Otevřít', exact: true }).click()
    await expect(page.locator('.file-title')).toContainText('wordpress-cs_CZ.po')
    await expect(page.locator('.file-sub')).toContainText('5 řetězců')

    const list = page.getByRole('listbox', { name: 'Řetězce' })
    const tr = page.getByRole('textbox', { name: 'Překlad', exact: true })
    for (const [src, cs] of [['Hello World', 'Ahoj světe'], ['Settings', 'Nastavení'], ['Prague', 'Praha']]) {
      await list.getByText(src, { exact: true }).click()
      await tr.fill(cs)
    }

    await page.getByRole('button', { name: 'Odeslat na WordPress.org' }).click()
    const dlg = page.getByRole('dialog')
    await expect(dlg.getByLabel('Projekt')).toHaveValue('wp/dev,wp/dev/admin,wp/dev/admin/network,wp/dev/cc')
    await dlg.getByRole('button', { name: 'Odeslat 3 řetězce' }).click()
    await expect(dlg).toContainText('wp/dev/cc: Návrhy přidány.')

    const sent = Object.fromEntries(
      glotpress.requests
        .filter((r) => r.method === 'POST')
        .map((r) => [r.path.split('/cs/')[0].replace('/projects/', ''), [...r.body.matchAll(/^msgid "(.+)"$/gm)].map((m) => m[1])])
    )
    expect(sent).toEqual({ 'wp/dev': ['Hello World', 'Settings'], 'wp/dev/admin': ['Settings'], 'wp/dev/cc': ['Prague'] })
  } finally {
    await app.close()
    await glotpress.close()
  }
})
