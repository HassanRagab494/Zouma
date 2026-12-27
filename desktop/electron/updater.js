const { app, dialog } = require("electron");
const { autoUpdater } = require("electron-updater");

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

// Downloads new releases in the background. The update is installed when the user agrees,
// or by itself the next time the app is closed.
function startAutoUpdates(getWindow) {
  if (!app.isPackaged || process.platform !== "win32") return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("error", (error) => console.error("[updater]", error));

  autoUpdater.on("update-downloaded", async ({ version }) => {
    const options = {
      type: "info",
      title: "تحديث جديد",
      message: `نسخة جديدة من Zouma جاهزة (${version})`,
      detail: "لو اخترت بعدين، التحديث هيتثبت لوحده لما تقفل البرنامج.",
      buttons: ["تحديث دلوقتي", "بعدين"],
      defaultId: 0,
      cancelId: 1,
    };
    const window = getWindow();
    const { response } = window ? await dialog.showMessageBox(window, options) : await dialog.showMessageBox(options);
    if (response === 0) autoUpdater.quitAndInstall(true, true);
  });

  const check = () => autoUpdater.checkForUpdates().catch((error) => console.error("[updater]", error));
  check();
  setInterval(check, CHECK_INTERVAL_MS);
}

module.exports = { startAutoUpdates };
