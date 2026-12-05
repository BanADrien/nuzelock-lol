# Mise a jour automatique de Nuzlocke LoL, appelee par serveur.ps1 au lancement.
# Compare la version installee (version.txt) au dernier commit de la branche sur GitHub ;
# si elle a change, telecharge cette version et la reinstalle par-dessus (installer.ps1 du ZIP,
# sans recreer les raccourcis). Les runs ne sont jamais touchees (%LOCALAPPDATA%\NuzlockeLoL).
# Clone git : rien a faire ici ("git pull"). Hors ligne ou GitHub injoignable : on lance la version actuelle.
# Renvoie 'mis-a-jour', 'a-jour' ou 'ignore' ; les messages passent par Write-Host.

param(
    [string]$Dossier = $PSScriptRoot,
    [string]$Depot = 'BanADrien/nuzelock-lol',
    [string]$Branche = 'main'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
if (Test-Path -LiteralPath (Join-Path $Dossier '.git')) { return 'ignore' }
try {
    [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor [System.Net.SecurityProtocolType]::Tls12
} catch { }

# dernier commit de la branche (l'API renvoie juste son identifiant avec ce format)
try {
    $req = [System.Net.HttpWebRequest]::Create("https://api.github.com/repos/$Depot/commits/$Branche")
    $req.Timeout = 4000; $req.ReadWriteTimeout = 4000
    $req.UserAgent = 'NuzlockeLoL'
    $req.Accept = 'application/vnd.github.sha'
    $rep = $req.GetResponse()
    try { $sha = (New-Object System.IO.StreamReader($rep.GetResponseStream())).ReadToEnd().Trim() } finally { $rep.Close() }
    if ($sha -notmatch '^[0-9a-f]{40}$') { return 'ignore' }
} catch { return 'ignore' }

$fichierVersion = Join-Path $Dossier 'version.txt'
$actuelle = ''
if (Test-Path -LiteralPath $fichierVersion) { $actuelle = ([System.IO.File]::ReadAllText($fichierVersion)).Trim() }
if ($actuelle -eq $sha) { return 'a-jour' }

Write-Host 'Mise a jour de Nuzlocke LoL...'
$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('NuzlockeLoL-maj-' + [guid]::NewGuid().ToString('N'))
try {
    [void](New-Item -ItemType Directory -Path $tmp -Force)
    $zip = Join-Path $tmp 'maj.zip'
    $client = New-Object System.Net.WebClient
    $client.Headers['User-Agent'] = 'NuzlockeLoL'
    try { $client.DownloadFile("https://codeload.github.com/$Depot/zip/$sha", $zip) } finally { $client.Dispose() }
    Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $tmp 'x') -Force
    $racine = Get-ChildItem -LiteralPath (Join-Path $tmp 'x') -Directory | Select-Object -First 1
    if (-not $racine -or -not (Test-Path -LiteralPath (Join-Path $racine.FullName 'installer.ps1'))) { throw 'archive inattendue' }
    & (Join-Path $racine.FullName 'installer.ps1') -Copier -Destination $Dossier -SansRaccourcis
    [System.IO.File]::WriteAllText($fichierVersion, $sha)
    Write-Host 'Nuzlocke LoL est a jour.'
    return 'mis-a-jour'
} catch {
    Write-Host "Mise a jour impossible ($($_.Exception.Message)) : la version actuelle est lancee."
    return 'ignore'
} finally {
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
