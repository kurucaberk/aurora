[Setup]
AppId=com.kurucaberk.aurora
AppName=Aurora
UninstallDisplayName=Aurora
AppVersion=3.6.6
DefaultDirName={localappdata}\Programs\Aurora
DisableDirPage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=dist
OutputBaseFilename=Aurora
SetupIconFile=aurora-logo.ico
UninstallDisplayIcon={app}\Aurora.exe
WizardStyle=modern
UsePreviousTasks=yes
CloseApplications=yes
RestartApplications=no
Compression=lzma2
[Languages]
Name: "turkish"; MessagesFile: "compiler:Languages\Turkish.isl"
[Files]
Source: "src-tauri\target\release\Aurora.exe"; DestDir: "{app}"; Flags: ignoreversion
[Tasks]
Name: "desktopicon"; Description: "Masaüstünde Aurora kısayolu oluştur"; GroupDescription: "Kısayollar"
Name: "startmenu"; Description: "Başlat menüsüne Aurora’yı ekle"; GroupDescription: "Kısayollar"
Name: "autostart"; Description: "Windows’ta oturum açtığımda Aurora’yı başlat"; GroupDescription: "Başlangıç"; Flags: unchecked
[Icons]
Name: "{userdesktop}\Aurora"; Filename: "{app}\Aurora.exe"; Tasks: desktopicon
Name: "{userstartup}\Aurora"; Filename: "{app}\Aurora.exe"; Tasks: autostart
Name: "{userprograms}\Aurora"; Filename: "{app}\Aurora.exe"; AppUserModelID: "com.kurucaberk.aurora"; Tasks: startmenu
[InstallDelete]
Type: files; Name: "{userstartup}\Aurora.lnk"; Check: RemoveShortcut('autostart', '{userstartup}\Aurora.lnk')
Type: files; Name: "{userdesktop}\Aurora.lnk"; Check: RemoveShortcut('desktopicon', '{userdesktop}\Aurora.lnk')
Type: files; Name: "{userprograms}\Aurora.lnk"; Check: RemoveShortcut('startmenu', '{userprograms}\Aurora.lnk')
[Run]
Filename: "{app}\Aurora.exe"; Description: "Aurora’yı aç"; Flags: postinstall nowait; Check: ShouldLaunchAfterInstall
[Code]
var Vault: TInputDirWizardPage;
function DefaultVaultDir(): String;
begin
  Result := ExpandConstant('{userdocs}\AuroraKasa');
end;
function IsLegacyVaultDir(Path, AppVaultDir: String): Boolean;
var Clean: String;
begin
  Clean := RemoveBackslashUnlessRoot(Trim(Path));
  Result := (CompareText(Clean, ExpandConstant('{localappdata}\Aurora\AuroraKasa')) = 0) or
            (CompareText(Clean, ExpandConstant('{localappdata}\Programs\Aurora\AuroraKasa')) = 0) or
            ((AppVaultDir <> '') and (CompareText(Clean, RemoveBackslashUnlessRoot(AppVaultDir)) = 0));
end;
procedure CopyVaultTree(SrcDir, DstDir: String);
var
  FindRec: TFindRec;
  SrcPath, DstPath: String;
begin
  if not DirExists(SrcDir) then exit;
  ForceDirectories(DstDir);
  if FindFirst(AddBackslash(SrcDir) + '*', FindRec) then
  begin
    try
      repeat
        if (FindRec.Name <> '.') and (FindRec.Name <> '..') then
        begin
          SrcPath := AddBackslash(SrcDir) + FindRec.Name;
          DstPath := AddBackslash(DstDir) + FindRec.Name;
          if (FindRec.Attributes and FILE_ATTRIBUTE_DIRECTORY) <> 0 then
            CopyVaultTree(SrcPath, DstPath)
          else
            FileCopy(SrcPath, DstPath, True);
        end;
      until not FindNext(FindRec);
    finally
      FindClose(FindRec);
    end;
  end;
end;
procedure MigrateVaultDir(SrcDir, DstDir: String);
begin
  if (not DirExists(SrcDir)) or (CompareText(RemoveBackslashUnlessRoot(SrcDir), RemoveBackslashUnlessRoot(DstDir)) = 0) then exit;
  ForceDirectories(ExtractFileDir(DstDir));
  if not DirExists(DstDir) then
  begin
    if RenameFile(SrcDir, DstDir) then exit;
  end;
  CopyVaultTree(SrcDir, DstDir);
end;
function RemoveShortcut(TaskName, LinkName: String): Boolean;
var Shell, Link: Variant;
begin
  Result := False;
  if WizardIsTaskSelected(TaskName) or not FileExists(ExpandConstant(LinkName)) then exit;
  try
    Shell := CreateOleObject('WScript.Shell');
    Link := Shell.CreateShortcut(ExpandConstant(LinkName));
    Result := CompareText(Link.TargetPath, ExpandConstant('{app}\Aurora.exe')) = 0;
  except
    Log('Aurora shortcut could not be verified, keeping it.');
  end;
end;
procedure InitializeWizard();
var PrevVault: String;
begin
  Vault := CreateInputDirPage(wpWelcome,'Planlarım ve notlarım','Verileriniz varsayılan olarak Belgeler\AuroraKasa klasöründe saklanır.',
    'Eski konumdaki AuroraKasa verileriniz kurulumda otomatik olarak Belgeler\AuroraKasa klasörüne taşınır. İsterseniz başka bir AuroraKasa klasörü seçebilirsiniz.',False,'');
  Vault.Add('AuroraKasa klasörü');
  PrevVault := RemoveBackslashUnlessRoot(Trim(GetPreviousData('Vault', '')));
  if (PrevVault = '') or IsLegacyVaultDir(PrevVault, '') then
    Vault.Values[0] := DefaultVaultDir()
  else
    Vault.Values[0] := PrevVault;
end;
function NextButtonClick(CurPageID: Integer): Boolean;
var Path: String;
begin
  Result := True;
  if CurPageID <> Vault.ID then exit;
  Path := RemoveBackslashUnlessRoot(Vault.Values[0]);
  Result := (CompareText(ExtractFileName(Path),'AuroraKasa')=0) and
    (DirExists(Path) or (CompareText(Path,DefaultVaultDir())=0) or (CompareText(Path,ExpandConstant('{userdocs}\AuroraKasa'))=0) or (CompareText(Path,ExpandConstant('{localappdata}\Aurora\AuroraKasa'))=0));
  if not Result then MsgBox('AuroraKasa adlı klasörü seçin.',mbError,MB_OK);
end;
procedure RegisterPreviousData(PreviousDataKey: Integer);
begin
  SetPreviousData(PreviousDataKey,'Vault',Vault.Values[0]);
end;
function ShouldLaunchAfterInstall(): Boolean;
begin
  Result := (not WizardSilent) or (ExpandConstant('{param:RELAUNCH|0}') = '1');
end;
procedure CurStepChanged(CurStep: TSetupStep);
var
  RawVault: AnsiString;
  ExistingVault, TargetVault, DocsVault, LegacyVault, AppVault: String;
begin
  if CurStep = ssPostInstall then
  begin
    // Remove legacy portable autostart entry to prevent duplicate launches after upgrade
    RegDeleteValue(HKEY_CURRENT_USER, 'Software\Microsoft\Windows\CurrentVersion\Run', 'AuroraPlanner');
    DocsVault := DefaultVaultDir();
    LegacyVault := ExpandConstant('{localappdata}\Aurora\AuroraKasa');
    AppVault := ExpandConstant('{app}\AuroraKasa');
    ExistingVault := '';
    if LoadStringFromFile(ExpandConstant('{app}\vault.path'), RawVault) then
      ExistingVault := RemoveBackslashUnlessRoot(Trim(Utf8Decode(RawVault)));
    if WizardSilent and (ExistingVault <> '') then
    begin
      if IsLegacyVaultDir(ExistingVault, AppVault) then
        TargetVault := DocsVault
      else
        TargetVault := ExistingVault;
    end
    else
    begin
      TargetVault := RemoveBackslashUnlessRoot(Trim(Vault.Values[0]));
      if TargetVault = '' then
        TargetVault := DocsVault;
    end;
    if CompareText(TargetVault, DocsVault) = 0 then
    begin
      MigrateVaultDir(LegacyVault, DocsVault);
      MigrateVaultDir(AppVault, DocsVault);
    end;
    if (not WizardSilent) or (ExistingVault = '') or (CompareText(ExistingVault, TargetVault) <> 0) then
    begin
      ForceDirectories(TargetVault);
      if not SaveStringToFile(ExpandConstant('{app}\vault.path'),Utf8Encode(TargetVault),False) then
        RaiseException('Kasa konumu kaydedilemedi.');
    end;
  end;
end;
// The first button in MB_YESNO is Yes. Silent runs never ask or delete data.
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  Raw: AnsiString;
  Dir: String;
  Shell, Parent, Folder: Variant;
  IsDirectory, IsLink: Boolean;
  ResolvedPath: String;
begin
  if (CurUninstallStep <> usUninstall) or UninstallSilent then exit;
  if not LoadStringFromFile(ExpandConstant('{app}\vault.path'), Raw) then exit;
  Dir := RemoveBackslashUnlessRoot(Trim(Utf8Decode(Raw)));
  if Dir = '' then exit;
  if (CompareText(ExtractFileName(Dir), 'AuroraKasa') <> 0) or
     (CompareText(ExpandFileName(Dir), Dir) <> 0) or
     (Length(Dir) < 4) or (Copy(Dir, 2, 2) <> ':\') or
     (not DirExists(Dir)) then exit;
  if SuppressibleMsgBox('AuroraKasa klasörünü korumak istiyor musun?' + #13#10 + Dir + #13#10 + #13#10 +
      'Evet’i seçersen etkinliklerin, notların, çekmecen, karalamaların ve ayarların bu klasörde kalır.' + #13#10 +
      'Yedeklerin ' + Dir + '\Yedekler içinde saklanır.' + #13#10 +
      'Windows Kimlik Bilgisi Yöneticisi’ndeki API anahtarın silinmez.' + #13#10 + #13#10 +
      'Hayır’ı seçersen silme seçenekleri açılır.', mbConfirmation, MB_YESNO, IDYES) <> IDNO then exit;
  if not FileExists(Dir + '\.aurora\planner.db') then
  begin
    MsgBox('Kasa doğrulanamadı. Dosyalarınız korundu.', mbInformation, MB_OK);
    exit;
  end;
  if SuppressibleMsgBox('Bu klasör ve içindeki tüm dosyalar silinsin mi?' + #13#10 + Dir,
      mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) <> IDYES then exit;
  try
    Shell := CreateOleObject('Shell.Application');
    Parent := Shell.NameSpace(ExtractFileDir(Dir));
    Folder := Parent.ParseName(ExtractFileName(Dir));
    IsDirectory := Folder.IsFolder;
    IsLink := Folder.IsLink;
    ResolvedPath := Folder.Path;
    if IsDirectory and (not IsLink) and (CompareText(ResolvedPath, Dir) = 0) then
      Folder.InvokeVerb('delete');
  except
    Log('Windows could not open the vault deletion action.');
  end;
end;
[UninstallDelete]
Type: files; Name: "{app}\vault.path"
