// Kontrola před testy na Linuxu: bez klíčenky by spadla většina testů a příčina by nebyla vidět.
const { app, safeStorage } = require('electron')
app.whenReady().then(() => {
  const ok = safeStorage.isEncryptionAvailable()
  console.log(`Electron: úložiště ${safeStorage.getSelectedStorageBackend()}, šifrování ${ok}`)
  app.exit(ok ? 0 : 1)
})
