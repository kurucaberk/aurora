// Windows portable edition. Only the selected copy moves to the Recycle Bin.
using System;
using System.IO;
using System.Diagnostics;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.VisualBasic.FileIO;
[assembly:System.Reflection.AssemblyTitle("Aurora Kaldırma Aracı")]
[assembly:System.Reflection.AssemblyProduct("Aurora")]
class UninstallAurora {
    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        bool check = args.Length == 1 && args[0] == "--check";
        try {
            string exe = Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"Aurora.exe");
            if (!File.Exists(exe) && !check) {
                using (var pick = new OpenFileDialog { Filter="Aurora|Aurora.exe", Title="Kaldırılacak Aurora.exe dosyasını seçin" }) {
                    if (pick.ShowDialog() != DialogResult.OK) return 0;
                    exe = pick.FileName;
                }
            }
            if (!File.Exists(exe) || !Path.GetFileName(exe).Equals("Aurora.exe",StringComparison.OrdinalIgnoreCase)
                || (File.GetAttributes(exe) & FileAttributes.ReparsePoint) != 0 ||
                !String.Equals(FileVersionInfo.GetVersionInfo(exe).ProductName,"Aurora",StringComparison.OrdinalIgnoreCase))
                throw new Exception("Aurora.exe doğrulanamadı.");
            if (check) return 0;
            if (Process.GetProcessesByName("Aurora").Length > 0)
                throw new Exception("Önce sistem tepsisinden Aurora’yı kapatın.");
            if (MessageBox.Show(exe+"\n\nBu kopya Geri Dönüşüm Kutusu’na taşınsın mı?\nPlanlar, notlar, yedekler ve kayıtlı anahtarlar korunacak.",
                "Aurora’yı kaldır",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2) != DialogResult.Yes) return 0;
            FileSystem.DeleteFile(exe, UIOption.OnlyErrorDialogs, RecycleOption.SendToRecycleBin, UICancelOption.ThrowException);
            using (var key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run",true)) {
                if (key != null && String.Equals(key.GetValue("AuroraPlanner") as string,"\""+exe+"\" --minimized",StringComparison.OrdinalIgnoreCase))
                    key.DeleteValue("AuroraPlanner",false);
            }
            MessageBox.Show("Aurora kaldırıldı. Kaldırma aracını silebilirsiniz.");
            return 0;
        } catch(Exception ex) {
            if (!check) MessageBox.Show(ex.Message,"Aurora");
            return 1;
        }
    }
}
