// Check before the tests on Linux: without a keyring most tests would fail and the cause would not be visible.
const { app, safeStorage } = require('electron')
app.whenReady().then(() => {
  const ok = safeStorage.isEncryptionAvailable()
  console.log(`Electron: storage ${safeStorage.getSelectedStorageBackend()}, encryption ${ok}`)
  app.exit(ok ? 0 : 1)
})
