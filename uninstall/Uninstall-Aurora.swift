import AppKit
import UniformTypeIdentifiers

let files = FileManager.default
let id = "com.kurucaberk.aurora"
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
app.activate(ignoringOtherApps: true)

func message(_ title: String, _ detail: String, confirm: Bool = false) -> Bool {
    let alert = NSAlert()
    alert.messageText = title
    alert.informativeText = detail
    alert.addButton(withTitle: confirm ? "Vazgeç" : "Tamam")
    if confirm { alert.addButton(withTitle: "Kaldır") }
    return alert.runModal() == .alertSecondButtonReturn
}

func removeCopy() throws {
    var url = URL(fileURLWithPath: "/Applications/Aurora.app")
    if !files.fileExists(atPath: url.path) {
        let picker = NSOpenPanel()
        picker.title = "Kaldırılacak Aurora.app dosyasını seçin"
        picker.allowedContentTypes = [.applicationBundle]
        guard picker.runModal() == .OK, let choice = picker.url else { return }
        url = choice
    }
    guard url.pathExtension == "app", url.resolvingSymlinksInPath().path == url.path,
          let bundle = Bundle(url: url), bundle.bundleIdentifier == id,
          let binary = bundle.executableURL else {
        _ = message("Aurora doğrulanamadı", url.path)
        return
    }
    guard NSRunningApplication.runningApplications(withBundleIdentifier: id).isEmpty else {
        _ = message("Aurora açık", "Önce menü çubuğundan Aurora’yı kapatın.")
        return
    }
    guard message("Aurora Çöp Sepeti’ne taşınsın mı?", url.path + "\nPlanlar, notlar, yedekler ve kayıtlı anahtarlar korunacak.", confirm:true) else { return }
    try files.trashItem(at:url, resultingItemURL:nil)
    let login = files.homeDirectoryForCurrentUser.appendingPathComponent("Library/LaunchAgents/" + id + ".plist")
    if let record = NSDictionary(contentsOf:login), let arguments = record["ProgramArguments"] as? [String],
       arguments.first == binary.path {
        try files.trashItem(at:login, resultingItemURL:nil)
    }
    _ = message("Aurora kaldırıldı", "Kişisel verileriniz korundu.")
}
do { try removeCopy() } catch { _ = message("Kaldırma tamamlanamadı", error.localizedDescription) }
