# Installe Nuzlocke LoL : raccourci sur le Bureau (et dans le menu Demarrer) avec l'icone de l'appli.
# Lance par "Installer.cmd" (Windows PowerShell 5.1, rien a telecharger).
#
# - Depuis un clone git : le raccourci pointe sur ce dossier ("git pull" suffit pour mettre a jour).
# - Sinon (ZIP telecharge depuis GitHub) : l'appli est copiee dans %LOCALAPPDATA%\Programs\Nuzlocke LoL.
#   Relancer l'installeur depuis un ZIP plus recent met l'appli a jour.
# Les runs ne sont jamais touchees : elles vivent a part, dans %LOCALAPPDATA%\NuzlockeLoL.
#
# Ensuite, l'appli se met a jour toute seule a chaque lancement (mise-a-jour.ps1).
#
# Parametres : -Copier (copie meme depuis un clone git), -Destination, -Bureau, -SansMenuDemarrer,
# -SansRaccourcis (mise a jour automatique : fichiers seulement)

param(
    [switch]$Copier,
    [string]$Destination,
    [string]$Bureau,
    [switch]$SansMenuDemarrer,
    [switch]$SansRaccourcis
)

$ErrorActionPreference = 'Stop'
$source = $PSScriptRoot
if (-not $Destination) { $Destination = Join-Path $env:LOCALAPPDATA 'Programs\Nuzlocke LoL' }
if (-not $Bureau) { $Bureau = [Environment]::GetFolderPath('Desktop') }

# fichiers et dossiers necessaires a l'appli (les maquettes du dossier "concepts" ne sont pas copiees)
$Fichiers = @('serveur.ps1', 'fonctions.ps1', 'mise-a-jour.ps1', 'Nuzlocke LoL.cmd', 'LISEZMOI.txt', 'nuzlocke.ico', 'Installer.cmd', 'installer.ps1')
$Dossiers = @('interface', 'donnees')

function Meme-Dossier([string]$A, [string]$B) {
    return ([System.IO.Path]::GetFullPath($A).TrimEnd('\') -ieq [System.IO.Path]::GetFullPath($B).TrimEnd('\'))
}

foreach ($f in $Fichiers + $Dossiers) {
    if (-not (Test-Path -LiteralPath (Join-Path $source $f))) { throw "Fichier manquant a cote de l'installeur : $f (dezipper tout le dossier avant de lancer)." }
}

$surPlace = (-not $Copier -and (Test-Path -LiteralPath (Join-Path $source '.git'))) -or (Meme-Dossier $source $Destination)
if ($surPlace) {
    $cible = $source
    Write-Host "Clone git (ou dossier deja installe) : l'appli reste ici, $cible"
} else {
    $cible = $Destination
    Write-Host "Copie de l'appli dans $cible ..."
    if (-not (Test-Path -LiteralPath $cible)) { [void](New-Item -ItemType Directory -Path $cible -Force) }
    # dossiers remplaces entierement (mise a jour propre), fichiers ecrases
    foreach ($d in $Dossiers) {
        $c = Join-Path $cible $d
        if (Test-Path -LiteralPath $c) { Remove-Item -LiteralPath $c -Recurse -Force }
        Copy-Item -LiteralPath (Join-Path $source $d) -Destination $c -Recurse -Force
    }
    foreach ($f in $Fichiers) { Copy-Item -LiteralPath (Join-Path $source $f) -Destination (Join-Path $cible $f) -Force }
}

# fichiers venus d'Internet (ZIP) : Windows les marque et peut bloquer ou avertir a chaque lancement
Get-ChildItem -LiteralPath $cible -Recurse -File | Unblock-File
if ($SansRaccourcis) { return }

# raccourcis : fenetre noire reduite, icone de l'appli
$shell = New-Object -ComObject WScript.Shell
function Creer-Raccourci([string]$Chemin) {
    $dossier = Split-Path -Parent $Chemin
    if (-not (Test-Path -LiteralPath $dossier)) { [void](New-Item -ItemType Directory -Path $dossier -Force) }
    $l = $shell.CreateShortcut($Chemin)
    $l.TargetPath = Join-Path $cible 'Nuzlocke LoL.cmd'
    $l.WorkingDirectory = $cible
    $l.IconLocation = (Join-Path $cible 'nuzlocke.ico') + ',0'
    $l.WindowStyle = 7
    $l.Description = 'Nuzlocke LoL'
    $l.Save()
    Write-Host "Raccourci cree : $Chemin"
}
Creer-Raccourci (Join-Path $Bureau 'Nuzlocke LoL.lnk')
if (-not $SansMenuDemarrer) { Creer-Raccourci (Join-Path ([Environment]::GetFolderPath('Programs')) 'Nuzlocke LoL.lnk') }

Write-Host ''
Write-Host 'Installation terminee : double-clique sur "Nuzlocke LoL" sur le Bureau pour jouer.'
