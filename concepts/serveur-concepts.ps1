# Petit serveur local pour ouvrir les maquettes (les modules JS ne se chargent pas en file://).
# Lecture seule, 127.0.0.1 uniquement : concepts\, interface\lib\, interface\carte.js et interface\coffre3d.js (vraie carte, vrai coffre 3D).
# /lib/... (chemin utilise par carte.js) est servi depuis interface\lib\. -Tour : tour ouvert (2 par defaut).
param([int]$Port = 0, [int]$Tour = 3, [switch]$SansNavigateur)
$ErrorActionPreference = 'Stop'
$Racine = Split-Path -Parent $PSScriptRoot
$Types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.json' = 'application/json; charset=utf-8'; '.png' = 'image/png'; '.svg' = 'image/svg+xml'; '.webp' = 'image/webp'; '.woff2' = 'font/woff2'; '.txt' = 'text/plain; charset=utf-8' }

if (-not $Port) { $Port = Get-Random -Minimum 49200 -Maximum 49900 }
$Ecoute = New-Object System.Net.HttpListener
$Ecoute.Prefixes.Add("http://127.0.0.1:$Port/")
$Ecoute.Start()
$Adresse = "http://127.0.0.1:$Port/concepts/tour-$Tour/"
Write-Host "Maquettes : $Adresse"
Write-Host 'Fermer cette fenetre pour arreter.'
if (-not $SansNavigateur) { Start-Process $Adresse }

$CachePortraits = Join-Path $env:LOCALAPPDATA 'NuzlockeLoL\cache\portraits'
$FichierVersion = Join-Path $env:LOCALAPPDATA 'NuzlockeLoL\cache\version.txt'
function Lire-Portrait([string]$Id) {
  $f = Join-Path $CachePortraits "$Id.png"
  if (Test-Path -LiteralPath $f -PathType Leaf) { return ,[System.IO.File]::ReadAllBytes($f) }
  if (-not (Test-Path -LiteralPath $FichierVersion)) { return $null }
  $v = ([System.IO.File]::ReadAllText($FichierVersion)).Trim()
  if ($v -notmatch '^[0-9.]{3,20}$') { return $null }
  try {
    $wc = New-Object System.Net.WebClient
    $o = $wc.DownloadData("https://ddragon.leagueoflegends.com/cdn/$v/img/champion/$Id.png")
    if ($o.Length -lt 8 -or $o[0] -ne 0x89 -or $o[1] -ne 0x50) { return $null }
    if (-not (Test-Path -LiteralPath $CachePortraits)) { New-Item -ItemType Directory -Force $CachePortraits | Out-Null }
    $tmp = "$f.tmp"; [System.IO.File]::WriteAllBytes($tmp, $o); Move-Item -Force -LiteralPath $tmp -Destination $f
    return ,$o
  } catch { return $null }
}

$CarteReelle = Join-Path $Racine 'interface\carte.js'
$CoffreReel = Join-Path $Racine 'interface\coffre3d.js'
while ($Ecoute.IsListening) {
  $Ctx = $Ecoute.GetContext()
  $Rep = $Ctx.Response
  try {
    $Chemin = [System.Uri]::UnescapeDataString($Ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ($Chemin -eq '' -or $Chemin.EndsWith('/')) { $Chemin += 'index.html' }
    if ($Chemin -cmatch '^portrait/([A-Za-z0-9]{1,40})\.png$') {
      # vrais portraits : ceux deja en cache de l'appli, sinon telecharges sur Data Dragon (public, sans cle) et mis en cache
      $Png = Lire-Portrait $Matches[1]
      if ($Png) { $Rep.ContentType = 'image/png'; $Rep.Headers.Add('Cache-Control', 'max-age=86400'); $Rep.OutputStream.Write($Png, 0, $Png.Length) } else { $Rep.StatusCode = 404 }
      $Rep.Close(); continue
    }
    if ($Chemin.StartsWith('lib/')) { $Chemin = 'interface/' + $Chemin }
    $Fichier = [System.IO.Path]::GetFullPath((Join-Path $Racine $Chemin))
    $Permis = $Fichier.StartsWith((Join-Path $Racine 'concepts\'), 'OrdinalIgnoreCase') -or $Fichier.StartsWith((Join-Path $Racine 'interface\lib\'), 'OrdinalIgnoreCase') -or ($Fichier -eq $CarteReelle) -or ($Fichier -eq $CoffreReel)
    $Ext = [System.IO.Path]::GetExtension($Fichier).ToLower()
    if ($Ctx.Request.HttpMethod -ne 'GET' -or -not $Permis -or -not $Types.ContainsKey($Ext) -or -not (Test-Path -LiteralPath $Fichier -PathType Leaf)) {
      $Rep.StatusCode = 404
    } else {
      $Octets = [System.IO.File]::ReadAllBytes($Fichier)
      $Rep.ContentType = $Types[$Ext]
      $Rep.Headers.Add('Cache-Control', 'no-store')
      $Rep.OutputStream.Write($Octets, 0, $Octets.Length)
    }
  } catch { $Rep.StatusCode = 500 }
  $Rep.Close()
}
