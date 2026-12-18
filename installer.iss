[Setup]
AppId=com.kurucaberk.aurora
AppName=Aurora
AppVersion=3.1.3
DefaultDirName={localappdata}\Programs\Aurora
DisableDirPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=dist
OutputBaseFilename=Aurora
SetupIconFile=aurora-logo.ico
UninstallDisplayIcon={app}\Aurora.exe
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
Compression=lzma2
[Languages]
Name: "turkish"; MessagesFile: "compiler:Languages\Turkish.isl"
[Files]
Source: "src-tauri\target\release\Aurora.exe"; DestDir: "{app}"; Flags: ignoreversion
[Icons]
Name: "{userprograms}\Aurora"; Filename: "{app}\Aurora.exe"
[Run]
Filename: "{app}\Aurora.exe"; Description: "Aurora’yı aç"; Flags: postinstall nowait skipifsilent
[Code]
var Vault: TInputDirWizardPage;
procedure InitializeWizard();
begin
  Vault := CreateInputDirPage(wpWelcome,'Planlarım ve notlarım','Eski verilerinizi kullanmak için önce Aurora’yı kapatın.',
    'Önceki sürümden geçiyorsanız AuroraKasa klasörünüzü seçin. Dosyalar taşınmaz. Yeni kurulumda önerilen konumu kullanın.',False,'');
  Vault.Add('AuroraKasa klasörü');
  Vault.Values[0] := GetPreviousData('Vault',ExpandConstant('{localappdata}\Aurora\AuroraKasa'));
end;
function NextButtonClick(CurPageID: Integer): Boolean;
var Path: String;
begin
  Result := True;
  if CurPageID <> Vault.ID then exit;
  Path := RemoveBackslashUnlessRoot(Vault.Values[0]);
  Result := (CompareText(ExtractFileName(Path),'AuroraKasa')=0) and
    (DirExists(Path) or (CompareText(Path,ExpandConstant('{localappdata}\Aurora\AuroraKasa'))=0));
  if not Result then MsgBox('AuroraKasa adlı klasörü seçin.',mbError,MB_OK);
end;
procedure RegisterPreviousData(PreviousDataKey: Integer);
begin
  SetPreviousData(PreviousDataKey,'Vault',Vault.Values[0]);
end;
procedure CurStepChanged(CurStep: TSetupStep);
begin
  if CurStep = ssPostInstall then
    if not SaveStringToFile(ExpandConstant('{app}\vault.path'),Utf8Encode(RemoveBackslashUnlessRoot(Vault.Values[0])),False) then
      RaiseException('Kasa konumu kaydedilemedi.');
end;
[UninstallDelete]
Type: files; Name: "{app}\vault.path"
