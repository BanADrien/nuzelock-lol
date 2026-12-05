# Serveur local de Nuzlocke LoL (Windows PowerShell 5.1, rien a installer)
# Lance par "Nuzlocke LoL.cmd" : ecoute sur 127.0.0.1 (port libre), ouvre la page dans le navigateur
# par defaut, s'arrete tout seul quand plus aucun onglet de l'appli n'est ouvert : la page envoie
# un signal de vie toutes les 10 s (/api/vivant) ; sans signal pendant 3 min, le serveur s'arrete
# (le navigateur ralentit les onglets en arriere-plan), mais jamais tant que LoL est ouvert.
# A la fermeture d'un onglet (/api/fermeture), le delai passe a 15 s (un rechargement renvoie un signal).
#
# Role du serveur : servir la page, garder la run sur le disque (%LOCALAPPDATA%\NuzlockeLoL),
# mettre en cache Data Dragon (champions + portraits) et les roles, relayer les deux API locales
# du jeu (partie en cours : port 2999 ; client : lockfile). Toute la logique des regles est dans la page.
#
# Securite : boucle locale seulement, en-tete Host verifie, jeton de session exige sur /api/*,
# actions en POST, fichiers servis depuis une liste fixe, mot de passe du client jamais renvoye.
#
# Parametres utiles aux tests : -Port, -DossierDonnees, -SansNavigateur, -HorsLigne, -FichierInfo,
# -DelaiSansSignal (s, 0 = jamais d'arret automatique), -DelaiDemarrage (s, attente du premier onglet),
# -SansMiseAJour (pas de verification sur GitHub au lancement)

param(
    [int]$Port = 0,
    [string]$DossierDonnees,
    [switch]$SansNavigateur,
    [switch]$HorsLigne,
    [string]$FichierInfo,
    [int]$DelaiSansSignal = 180,
    [int]$DelaiDemarrage = 120,
    [switch]$SansMiseAJour
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# Mise a jour automatique (copie installee seulement, voir mise-a-jour.ps1). Si les fichiers ont change,
# la nouvelle version de ce script est relancee a la place de celle-ci, avec les memes parametres.
if (-not $SansMiseAJour -and -not $HorsLigne) {
    $etatMaj = 'ignore'
    try { $etatMaj = @(& (Join-Path $PSScriptRoot 'mise-a-jour.ps1'))[-1] } catch { }
    if ($etatMaj -eq 'mis-a-jour') {
        & (Join-Path $PSScriptRoot 'serveur.ps1') @PSBoundParameters -SansMiseAJour
        exit $LASTEXITCODE
    }
}
. (Join-Path $PSScriptRoot 'fonctions.ps1')

if (-not $DossierDonnees) { $DossierDonnees = Join-Path $env:LOCALAPPDATA 'NuzlockeLoL' }
$DossierCache = Join-Path $DossierDonnees 'cache'
$DossierImages = Join-Path $DossierCache 'portraits'
$DossierIcones = Join-Path $DossierCache 'icones'
$DossierSplash = Join-Path $DossierCache 'splash'
foreach ($d in @($DossierDonnees, $DossierCache, $DossierImages, $DossierIcones, $DossierSplash)) {
    if (-not (Test-Path -LiteralPath $d)) { [void](New-Item -ItemType Directory -Path $d -Force) }
}
$FichierRun = Join-Path $DossierDonnees 'run.json'          # ancien format (une seule run) : migre vers runs\1.json, garde tel quel
$DossierRuns = Join-Path $DossierDonnees 'runs'             # une run par fichier : runs\{n}.json (+ {n}.precedent.json)
$DossierRunsSupprimees = Join-Path $DossierRuns 'supprimees' # runs supprimees depuis le menu : deplacees ici, jamais effacees
$FichierReglages = Join-Path $DossierDonnees 'reglages.json'
$FichierVersion = Join-Path $DossierCache 'version.txt'
$FichierChampions = Join-Path $DossierCache 'champions-fr_FR.json'
$FichierRolesCache = Join-Path $DossierCache 'roles.json'
$FichierRolesEmbarques = Join-Path $PSScriptRoot 'donnees\roles.json'
$FichierStyles = Join-Path $PSScriptRoot 'donnees\styles.json'
$FichierRegions = Join-Path $PSScriptRoot 'donnees\regions.json'

$UrlDDragon = 'https://ddragon.leagueoflegends.com'
$UrlMeraki = 'https://cdn.merakianalytics.com/riot/lol/resources/latest/en-US/champions.json'
$UrlLive = 'https://127.0.0.1:2999/liveclientdata'

function Dire([string]$Texte) { Write-Host $Texte }

try {
    [System.Net.ServicePointManager]::SecurityProtocol = [System.Net.ServicePointManager]::SecurityProtocol -bor [System.Net.SecurityProtocolType]::Tls12
} catch { }

# Certificat auto-signe des API locales du jeu : accepte seulement pour 127.0.0.1,
# les autres sites (Data Dragon, Meraki) restent verifies normalement.
if (-not ('NzlCertificats' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
public static class NzlCertificats {
    public static bool Valider(object expediteur, X509Certificate c, X509Chain ch, SslPolicyErrors erreurs) {
        if (erreurs == SslPolicyErrors.None) return true;
        HttpWebRequest r = expediteur as HttpWebRequest;
        return r != null && r.RequestUri.IsLoopback;
    }
    public static void Installer() { ServicePointManager.ServerCertificateValidationCallback = Valider; }
}
'@
}
[NzlCertificats]::Installer()

$DossierInterface = Join-Path $PSScriptRoot 'interface'
$Statiques = @{
    '/'              = @('index.html', 'text/html; charset=utf-8')
    '/index.html'    = @('index.html', 'text/html; charset=utf-8')
    '/style.css'     = @('style.css', 'text/css; charset=utf-8')
    '/regles.js'     = @('regles.js', 'application/javascript; charset=utf-8')
    '/lol.js'        = @('lol.js', 'application/javascript; charset=utf-8')
    '/simulation.js' = @('simulation.js', 'application/javascript; charset=utf-8')
    '/app.js'        = @('app.js', 'application/javascript; charset=utf-8')
    '/economie.js'   = @('economie.js', 'application/javascript; charset=utf-8')
    '/runs.js'       = @('runs.js', 'application/javascript; charset=utf-8')
    '/icones-styles.js' = @('icones-styles.js', 'application/javascript; charset=utf-8')
    '/carte.js'      = @('carte.js', 'application/javascript; charset=utf-8')
    '/coffre3d.js'   = @('coffre3d.js', 'application/javascript; charset=utf-8')
    '/obsidienne.css' = @('obsidienne.css', 'text/css; charset=utf-8')
    '/lib/three.module.js' = @('lib\three.module.js', 'application/javascript; charset=utf-8')
    '/lib/three.core.js'   = @('lib\three.core.js', 'application/javascript; charset=utf-8')
}
$Csp = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
$TailleMaxCorps = 8MB

# --- Jeton de session --------------------------------------------------------
$octetsJeton = New-Object byte[] 32
$alea = New-Object System.Security.Cryptography.RNGCryptoServiceProvider
$alea.GetBytes($octetsJeton)
$alea.Dispose()
$Jeton = -join ($octetsJeton | ForEach-Object { $_.ToString('x2') })

function Jetons-Egaux([string]$A, [string]$B) {
    if ([string]::IsNullOrEmpty($A) -or [string]::IsNullOrEmpty($B) -or $A.Length -ne $B.Length) { return $false }
    $diff = 0
    for ($i = 0; $i -lt $A.Length; $i++) { $diff = $diff -bor ([int][char]$A[$i] -bxor [int][char]$B[$i]) }
    return ($diff -eq 0)
}

# --- Acces reseau ------------------------------------------------------------
# Le serveur traite une requete a la fois : un port local ferme (jeu ou client LoL absent) doit
# repondre tout de suite. Windows met ~1 s a refuser une connexion : on sonde d'abord, 150 ms au plus.
function Port-Local-Ouvert([int]$PortLocal, [int]$DelaiMs = 150) {
    $tcp = New-Object System.Net.Sockets.TcpClient
    try {
        $essai = $tcp.BeginConnect('127.0.0.1', $PortLocal, $null, $null)
        if (-not $essai.AsyncWaitHandle.WaitOne($DelaiMs)) { return $false }
        try { $tcp.EndConnect($essai) } catch { return $false }
        return $tcp.Connected
    } catch { return $false } finally { $tcp.Close() }
}
function Lire-Url([string]$Url, [int]$DelaiMs, [string]$MotDePasse) {
    $req = [System.Net.HttpWebRequest]::Create($Url)
    $req.Timeout = $DelaiMs
    $req.ReadWriteTimeout = $DelaiMs
    $req.UserAgent = 'NuzlockeLoL'
    $req.Accept = 'application/json'
    if ($MotDePasse) {
        $b64 = [Convert]::ToBase64String([System.Text.Encoding]::ASCII.GetBytes("riot:$MotDePasse"))
        $req.Headers['Authorization'] = "Basic $b64"
    }
    $rep = $req.GetResponse()
    try {
        $flux = $rep.GetResponseStream()
        $memoire = New-Object System.IO.MemoryStream
        $flux.CopyTo($memoire)
        return [System.Text.Encoding]::UTF8.GetString($memoire.ToArray())
    } finally { $rep.Close() }
}

function Lire-Octets-Url([string]$Url, [int]$DelaiMs) {
    $req = [System.Net.HttpWebRequest]::Create($Url)
    $req.Timeout = $DelaiMs
    $req.ReadWriteTimeout = $DelaiMs
    $req.UserAgent = 'NuzlockeLoL'
    $rep = $req.GetResponse()
    try {
        $memoire = New-Object System.IO.MemoryStream
        $rep.GetResponseStream().CopyTo($memoire)
        return $memoire.ToArray()
    } finally { $rep.Close() }
}

function Lire-Texte([string]$Chemin) {
    if (Test-Path -LiteralPath $Chemin -PathType Leaf) { return [System.IO.File]::ReadAllText($Chemin, [System.Text.Encoding]::UTF8) }
    return $null
}

# --- Data Dragon : version et liste des champions (cache pour le hors ligne) ---
$Script:Version = Lire-Texte $FichierVersion
if ($Script:Version) { $Script:Version = $Script:Version.Trim() }

function Mettre-A-Jour-Champions {
    if ($HorsLigne) { return }
    try {
        $derniere = Lire-DerniereVersion (Lire-Url "$UrlDDragon/api/versions.json" 5000 $null)
        if (-not $derniere) { return }
        if ($derniere -eq $Script:Version -and (Test-Path -LiteralPath $FichierChampions)) { return }
        $texte = Lire-Url "$UrlDDragon/cdn/$derniere/data/fr_FR/champion.json" 15000 $null
        if (-not (Test-JsonValide $texte)) { return }
        Ecrire-Atomique $FichierChampions ([System.Text.Encoding]::UTF8.GetBytes($texte)) $null
        Ecrire-Atomique $FichierVersion ([System.Text.Encoding]::UTF8.GetBytes($derniere)) $null
        $Script:Version = $derniere
        Dire "Liste des champions mise a jour (version $derniere)."
    } catch {
        Dire 'Data Dragon injoignable : la liste en cache est utilisee.'
    }
}

# --- Roles : fichier Meraki rafraichi en arriere-plan au plus une fois par semaine ---
$Script:TelechargementRoles = $null
$Script:FichierMerakiTmp = Join-Path $DossierCache 'meraki.tmp'
function Lancer-MiseAJour-Roles {
    if ($HorsLigne) { return }
    if ((Test-Path -LiteralPath $FichierRolesCache) -and ((Get-Item -LiteralPath $FichierRolesCache).LastWriteTime -gt (Get-Date).AddDays(-7))) { return }
    try {
        $client = New-Object System.Net.WebClient
        $client.Headers['User-Agent'] = 'NuzlockeLoL'
        $Script:TelechargementRoles = @{ Client = $client; Tache = $client.DownloadFileTaskAsync($UrlMeraki, $Script:FichierMerakiTmp) }
    } catch { $Script:TelechargementRoles = $null }
}
function Suivre-MiseAJour-Roles {
    $t = $Script:TelechargementRoles
    if ($null -eq $t -or -not $t.Tache.IsCompleted) { return }
    $Script:TelechargementRoles = $null
    try {
        if ($t.Tache.Status -eq 'RanToCompletion') {
            $compact = Extraire-RolesMeraki ([System.IO.File]::ReadAllText($Script:FichierMerakiTmp, [System.Text.Encoding]::UTF8))
            Ecrire-Atomique $FichierRolesCache ([System.Text.Encoding]::UTF8.GetBytes($compact)) $null
        }
    } catch { } finally {
        try { $t.Client.Dispose() } catch { }
        if (Test-Path -LiteralPath $Script:FichierMerakiTmp) { Remove-Item -LiteralPath $Script:FichierMerakiTmp -Force -ErrorAction SilentlyContinue }
    }
}

# --- Reponses ----------------------------------------------------------------
function Ecrire-Reponse($Ctx, [int]$Code, [byte[]]$Octets, [string]$Type, [string]$Cache = 'no-store') {
    $rep = $Ctx.Response
    try {
        $rep.StatusCode = $Code
        $rep.ContentType = $Type
        $rep.AddHeader('X-Content-Type-Options', 'nosniff')
        $rep.AddHeader('Cache-Control', $Cache)
        $rep.AddHeader('Referrer-Policy', 'no-referrer')
        $rep.AddHeader('X-Frame-Options', 'DENY')
        $rep.AddHeader('Content-Security-Policy', $Csp)
        $rep.ContentLength64 = $Octets.Length
        $rep.OutputStream.Write($Octets, 0, $Octets.Length)
    } finally { $rep.Close() }
}
function Repondre-Texte-Json($Ctx, [int]$Code, [string]$Json) {
    Ecrire-Reponse $Ctx $Code ([System.Text.Encoding]::UTF8.GetBytes($Json)) 'application/json; charset=utf-8'
}
function Repondre-Json($Ctx, [int]$Code, $Objet) {
    Repondre-Texte-Json $Ctx $Code (ConvertTo-Json -InputObject $Objet -Depth 6 -Compress)
}
function Repondre-Erreur($Ctx, [int]$Code, [string]$Message) { Repondre-Json $Ctx $Code @{ erreur = $Message } }
function Chaine-Json([string]$Texte) { return (Nouveau-Serialiseur).Serialize($Texte) }

function Lire-Corps($Requete) {
    if ($Requete.ContentLength64 -gt $TailleMaxCorps) { throw 'trop gros' }
    $memoire = New-Object System.IO.MemoryStream
    $tampon = New-Object byte[] 65536
    $flux = $Requete.InputStream
    while (($n = $flux.Read($tampon, 0, $tampon.Length)) -gt 0) {
        $memoire.Write($tampon, 0, $n)
        if ($memoire.Length -gt $TailleMaxCorps) { throw 'trop gros' }
    }
    return [System.Text.Encoding]::UTF8.GetString($memoire.ToArray()).Trim()
}

# --- Actions -----------------------------------------------------------------
# Passage a plusieurs runs : au premier demarrage (dossier runs absent), l'ancienne run.json devient la run 1.
# run.json n'est ni modifie ni supprime (copie de secours).
function Migrer-Runs {
    if (Test-Path -LiteralPath $DossierRuns) { return }
    [void](New-Item -ItemType Directory -Path $DossierRuns -Force)
    $ancienne = Lire-Texte $FichierRun
    if ((Test-JsonValide $ancienne) -and $ancienne.TrimStart().StartsWith('{')) {
        Ecrire-Atomique (Join-Path $DossierRuns '1.json') ([System.Text.Encoding]::UTF8.GetBytes($ancienne)) $null
    }
}
function Fichier-Run([string]$N) { return (Join-Path $DossierRuns ([string]([int]$N) + '.json')) }

function Action-Etat($Ctx) {
    $reglages = Lire-Texte $FichierReglages
    if (-not (Test-JsonValide $reglages)) { $reglages = 'null' }
    $entrees = New-Object System.Collections.Generic.List[string]
    if (Test-Path -LiteralPath $DossierRuns) {
        Get-ChildItem -LiteralPath $DossierRuns -File | Where-Object { $_.Name -match '^([0-9]{1,6})\.json$' } | ForEach-Object {
            $n = [int]($_.Name -replace '\.json$', '')
            $texte = Lire-Texte $_.FullName
            if ((Test-JsonValide $texte) -and $texte.TrimStart().StartsWith('{')) { $entrees.Add('{"n":' + $n + ',"run":' + $texte + '}') }
        }
    }
    Repondre-Texte-Json $Ctx 200 ('{"runs":[' + ($entrees -join ',') + '],"reglages":' + $reglages + ',"dossier":' + (Chaine-Json $DossierDonnees) + '}')
}

function Action-Sauver($Ctx, [string]$Corps, [string]$Fichier, [bool]$GarderPrecedent) {
    if (-not (Test-JsonValide $Corps) -or -not $Corps.StartsWith('{')) { Repondre-Erreur $Ctx 400 'Donnees illisibles.'; return }
    $precedent = $null
    if ($GarderPrecedent) { $precedent = [System.IO.Path]::ChangeExtension($Fichier, '.precedent.json') }
    Ecrire-Atomique $Fichier ([System.Text.Encoding]::UTF8.GetBytes($Corps)) $precedent
    Repondre-Json $Ctx 200 @{ ok = $true }
}

# Suppression depuis le menu : la run (et sa copie precedente) part dans runs\supprimees, horodatee
function Action-Supprimer-Run($Ctx, [string]$N) {
    $f = Fichier-Run $N
    if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { Repondre-Erreur $Ctx 404 'Run introuvable.'; return }
    if (-not (Test-Path -LiteralPath $DossierRunsSupprimees)) { [void](New-Item -ItemType Directory -Path $DossierRunsSupprimees -Force) }
    $marque = ([string]([int]$N)) + '-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
    Move-Item -LiteralPath $f -Destination (Join-Path $DossierRunsSupprimees ($marque + '.json')) -Force
    $p = [System.IO.Path]::ChangeExtension($f, '.precedent.json')
    if (Test-Path -LiteralPath $p -PathType Leaf) { Move-Item -LiteralPath $p -Destination (Join-Path $DossierRunsSupprimees ($marque + '.precedent.json')) -Force }
    Repondre-Json $Ctx 200 @{ ok = $true }
}

function Action-Champions($Ctx) {
    $champions = Lire-Texte $FichierChampions
    if (-not (Test-JsonValide $champions)) {
        Repondre-Json $Ctx 200 @{ erreur = 'Liste des champions absente : connectez le PC a Internet puis relancez Nuzlocke LoL.cmd (une seule fois suffit).' }
        return
    }
    $roles = $null; $source = 'merakianalytics.com'
    $rolesCache = Lire-Texte $FichierRolesCache
    if (Test-JsonValide $rolesCache) { $roles = $rolesCache }
    else { $roles = Lire-Texte $FichierRolesEmbarques; $source = 'fichier embarque' }
    if (-not (Test-JsonValide $roles)) { $roles = '{}'; $source = 'aucune' }
    # Styles de build : fichier embarque editable a la main (illisible -> styles deduits des classes)
    $styles = Lire-Texte $FichierStyles
    if (-not (Test-JsonValide $styles)) { $styles = 'null' }
    # Regions (reroll) : fichier embarque editable a la main
    $regions = Lire-Texte $FichierRegions
    if (-not (Test-JsonValide $regions)) { $regions = 'null' }
    Repondre-Texte-Json $Ctx 200 ('{"version":' + (Chaine-Json $Script:Version) + ',"sourceRoles":' + (Chaine-Json $source) + ',"roles":' + $roles + ',"styles":' + $styles + ',"regions":' + $regions + ',"champions":' + $champions + '}')
}

# Partie en cours : Live Client Data API (port 2999, seulement pendant une partie)
function Action-Live($Ctx) {
    try {
        if (-not (Port-Local-Ouvert 2999)) { throw 'pas de partie' }
        $partie = Lire-Url "$UrlLive/allgamedata" 1500 $null
        $joueur = 'null'
        try {
            $nom = Lire-Url "$UrlLive/activeplayername" 800 $null
            if ($nom.Trim().StartsWith('"')) { $joueur = $nom.Trim() } else { $joueur = Chaine-Json $nom.Trim() }
        } catch { }
        if (-not $partie.TrimStart().StartsWith('{')) { throw 'reponse inattendue' }
        Repondre-Texte-Json $Ctx 200 ('{"disponible":true,"joueur":' + $joueur + ',"partie":' + $partie + '}')
    } catch {
        Repondre-Json $Ctx 200 @{ disponible = $false }
    }
}

# Client LoL (LCU) : port et mot de passe dans le lockfile, sinon dans la ligne de commande du client
# Recherche du client mise en cache 15 s (la lecture des processus Windows est lente)
$Script:ClientTrouve = $null; $Script:ClientCherche = [datetime]::MinValue
function Trouver-Client {
    if (((Get-Date) - $Script:ClientCherche).TotalSeconds -lt 15) { $c = $Script:ClientTrouve }
    else { $c = Chercher-Client; $Script:ClientTrouve = $c; $Script:ClientCherche = Get-Date }
    if ($c -and -not (Port-Local-Ouvert ([int]$c.port))) { $Script:ClientTrouve = $null; return $null }
    return $c
}
function Chercher-Client {
    $candidats = @('C:\Riot Games\League of Legends\lockfile', 'D:\Riot Games\League of Legends\lockfile',
        (Join-Path ${env:ProgramFiles} 'Riot Games\League of Legends\lockfile'))
    foreach ($c in $candidats) {
        if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) {
            try {
                # le client garde le fichier ouvert : lecture en partage
                $flux = New-Object System.IO.FileStream($c, 'Open', 'Read', 'ReadWrite')
                try { $texte = (New-Object System.IO.StreamReader($flux)).ReadToEnd() } finally { $flux.Close() }
                $info = Lire-Lockfile $texte
                if ($info) { return $info }
            } catch { }
        }
    }
    try {
        $proc = Get-CimInstance -ClassName Win32_Process -Filter "Name='LeagueClientUx.exe'" -ErrorAction Stop | Select-Object -First 1
        if ($proc) { return (Lire-LigneCommandeClient ([string]$proc.CommandLine)) }
    } catch { }
    return $null
}

function Action-Classement($Ctx) {
    $client = Trouver-Client
    if (-not $client) { Repondre-Json $Ctx 200 @{ disponible = $false; raison = 'Client LoL introuvable (lance le client, ou saisis les LP a la main).' }; return }
    try {
        $texte = Lire-Url "https://127.0.0.1:$($client.port)/lol-ranked/v1/current-ranked-stats" 3000 $client.motDePasse
        if (-not (Test-JsonValide $texte)) { throw 'illisible' }
        Repondre-Texte-Json $Ctx 200 ('{"disponible":true,"classement":' + $texte + '}')
    } catch {
        Repondre-Json $Ctx 200 @{ disponible = $false; raison = 'Le client LoL ne repond pas (saisis les LP a la main).' }
    }
}

# Icone de profil du joueur (client LoL) : seulement le numero de l'icone et le pseudo (Nom#TAG)
function Action-Icone($Ctx) {
    $client = Trouver-Client
    if (-not $client) { Repondre-Json $Ctx 200 @{ disponible = $false }; return }
    try {
        $texte = Lire-Url "https://127.0.0.1:$($client.port)/lol-summoner/v1/current-summoner" 3000 $client.motDePasse
        $s = $texte | ConvertFrom-Json
        $nom = [string]$s.gameName
        if (-not $nom) { $nom = [string]$s.displayName }
        Repondre-Json $Ctx 200 @{ disponible = $true; icone = [int]$s.profileIconId; nom = $nom; tag = [string]$s.tagLine }
    } catch {
        Repondre-Json $Ctx 200 @{ disponible = $false }
    }
}

# Icone de profil : cache local, sinon Data Dragon
function Servir-Icone($Ctx, [string]$Id) {
    $chemin = Join-Path $DossierIcones "$Id.png"
    if (-not (Test-Path -LiteralPath $chemin -PathType Leaf)) {
        if ($HorsLigne -or -not $Script:Version) { Ecrire-Reponse $Ctx 404 ([byte[]]@()) 'image/png'; return }
        try {
            $octets = Lire-Octets-Url "$UrlDDragon/cdn/$($Script:Version)/img/profileicon/$Id.png" 8000
            if ($octets.Length -lt 8 -or $octets[0] -ne 0x89 -or $octets[1] -ne 0x50) { throw 'pas un png' }
            Ecrire-Atomique $chemin $octets $null
        } catch { Ecrire-Reponse $Ctx 404 ([byte[]]@()) 'image/png'; return }
    }
    Ecrire-Reponse $Ctx 200 ([System.IO.File]::ReadAllBytes($chemin)) 'image/png' 'max-age=86400'
}

# Portrait : cache local, sinon Data Dragon
function Servir-Portrait($Ctx, [string]$Id) {
    $chemin = Join-Path $DossierImages "$Id.png"
    if (-not (Test-Path -LiteralPath $chemin -PathType Leaf)) {
        if ($HorsLigne -or -not $Script:Version) { Ecrire-Reponse $Ctx 404 ([byte[]]@()) 'image/png'; return }
        try {
            $octets = Lire-Octets-Url "$UrlDDragon/cdn/$($Script:Version)/img/champion/$Id.png" 8000
            if ($octets.Length -lt 8 -or $octets[0] -ne 0x89 -or $octets[1] -ne 0x50) { throw 'pas un png' }
            Ecrire-Atomique $chemin $octets $null
        } catch { Ecrire-Reponse $Ctx 404 ([byte[]]@()) 'image/png'; return }
    }
    Ecrire-Reponse $Ctx 200 ([System.IO.File]::ReadAllBytes($chemin)) 'image/png' 'max-age=86400'
}

# Illustration (splash art) : cache local, sinon Data Dragon ; jpeg uniquement
function Servir-Splash($Ctx, [string]$Id) {
    $chemin = Join-Path $DossierSplash "$Id.jpg"
    if (-not (Test-Path -LiteralPath $chemin -PathType Leaf)) {
        if ($HorsLigne) { Ecrire-Reponse $Ctx 404 ([byte[]]@()) 'image/jpeg'; return }
        try {
            # les splash arts ne sont pas versionnes chez Data Dragon (cdn/img/..., sans numero de patch)
            $octets = Lire-Octets-Url "$UrlDDragon/cdn/img/champion/splash/$($Id)_0.jpg" 15000
            if ($octets.Length -lt 4 -or $octets[0] -ne 0xFF -or $octets[1] -ne 0xD8) { throw 'pas un jpeg' }
            Ecrire-Atomique $chemin $octets $null
        } catch { Ecrire-Reponse $Ctx 404 ([byte[]]@()) 'image/jpeg'; return }
    }
    Ecrire-Reponse $Ctx 200 ([System.IO.File]::ReadAllBytes($chemin)) 'image/jpeg' 'max-age=86400'
}

# --- Aiguillage --------------------------------------------------------------
function Traiter-Requete($Ctx) {
    $req = $Ctx.Request
    if (-not [System.Net.IPAddress]::IsLoopback($req.RemoteEndPoint.Address)) { Repondre-Erreur $Ctx 403 'Acces refuse.'; return }
    $hote = ([string]$req.Headers['Host']).ToLowerInvariant()
    if ($HotesAutorises -notcontains $hote) { Repondre-Erreur $Ctx 403 'Hote refuse.'; return }
    $chemin = $req.Url.AbsolutePath

    if ($chemin.StartsWith('/api/')) {
        if ($req.HttpMethod -ne 'POST') { Repondre-Erreur $Ctx 405 'Methode refusee.'; return }
        $origine = [string]$req.Headers['Origin']
        if ($origine -and $OriginesAutorisees -notcontains $origine.ToLowerInvariant()) { Repondre-Erreur $Ctx 403 'Origine refusee.'; return }
        if (-not (Jetons-Egaux ([string]$req.Headers['X-Jeton']) $Jeton)) { Repondre-Erreur $Ctx 403 'Session expiree : relance Nuzlocke LoL.cmd.'; return }
        try { $corps = Lire-Corps $req } catch { Repondre-Erreur $Ctx 400 'Requete illisible.'; return }
        # toute demande authentifiee prouve qu'un onglet est ouvert ; la fermeture d'un onglet raccourcit le delai
        if ($chemin -eq '/api/fermeture') { $Script:FermetureDemandee = $true; Prolonger-Vie ([Math]::Min(15, $DelaiSansSignal)); Repondre-Json $Ctx 200 @{ ok = $true }; return }
        $Script:FermetureDemandee = $false
        Prolonger-Vie $DelaiSansSignal
        # runs : numero strict (1 a 6 chiffres, pas de zero), le nom du fichier en decoule
        if ($chemin -cmatch '^/api/sauver-run/([1-9][0-9]{0,5})$') { Action-Sauver $Ctx $corps (Fichier-Run $Matches[1]) $true; return }
        if ($chemin -cmatch '^/api/supprimer-run/([1-9][0-9]{0,5})$') { Action-Supprimer-Run $Ctx $Matches[1]; return }
        switch ($chemin) {
            '/api/etat'            { Action-Etat $Ctx }
            '/api/sauver-reglages' { Action-Sauver $Ctx $corps $FichierReglages $false }
            '/api/champions'       { Action-Champions $Ctx }
            '/api/live'            { Action-Live $Ctx }
            '/api/classement'      { Action-Classement $Ctx }
            '/api/icone'           { Action-Icone $Ctx }
            '/api/vivant'          { Repondre-Json $Ctx 200 @{ ok = $true } }
            default                { Repondre-Erreur $Ctx 404 'Action inconnue.' }
        }
        return
    }
    if (($req.HttpMethod -eq 'GET' -or $req.HttpMethod -eq 'HEAD') -and $chemin -cmatch '^/portrait/([A-Za-z0-9]{1,40})\.png$') {
        Servir-Portrait $Ctx $Matches[1]; return
    }
    if (($req.HttpMethod -eq 'GET' -or $req.HttpMethod -eq 'HEAD') -and $chemin -cmatch '^/splash/([A-Za-z0-9]{1,40})\.jpg$') {
        Servir-Splash $Ctx $Matches[1]; return
    }
    # images de l'habillage (interface\assets\obsidienne) : nom strict, fichier du dossier seulement
    if (($req.HttpMethod -eq 'GET' -or $req.HttpMethod -eq 'HEAD') -and $chemin -cmatch '^/assets/obsidienne/([a-z0-9_-]{1,40})\.png$') {
        $f = Join-Path $DossierInterface ('assets\obsidienne\' + $Matches[1] + '.png')
        if (Test-Path -LiteralPath $f -PathType Leaf) { Ecrire-Reponse $Ctx 200 ([System.IO.File]::ReadAllBytes($f)) 'image/png' 'max-age=86400' }
        else { Ecrire-Reponse $Ctx 404 ([byte[]]@()) 'image/png' }
        return
    }
    if (($req.HttpMethod -eq 'GET' -or $req.HttpMethod -eq 'HEAD') -and $chemin -cmatch '^/icone/([0-9]{1,6})\.png$') {
        Servir-Icone $Ctx $Matches[1]; return
    }
    if (($req.HttpMethod -eq 'GET' -or $req.HttpMethod -eq 'HEAD') -and $Statiques.ContainsKey($chemin)) {
        $f = $Statiques[$chemin]
        Ecrire-Reponse $Ctx 200 ([System.IO.File]::ReadAllBytes((Join-Path $DossierInterface $f[0]))) $f[1]
        return
    }
    Ecrire-Reponse $Ctx 404 ([System.Text.Encoding]::UTF8.GetBytes('Introuvable')) 'text/plain; charset=utf-8'
}

# --- Demarrage ---------------------------------------------------------------
function Port-Libre {
    $tcp = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
    $tcp.Start(); $p = $tcp.LocalEndpoint.Port; $tcp.Stop()
    return $p
}

$Serveur = $null; $hoteEcoute = $null
for ($tentative = 1; $tentative -le 5 -and $null -eq $Serveur; $tentative++) {
    $p = $Port
    if ($p -le 0) { $p = Port-Libre }
    foreach ($h in @('127.0.0.1', 'localhost')) {
        $l = New-Object System.Net.HttpListener
        $l.Prefixes.Add("http://${h}:$p/")
        try { $l.Start(); $Serveur = $l; $Port = $p; $hoteEcoute = $h; break } catch { $l.Close() }
    }
    if ($null -eq $Serveur -and $PSBoundParameters.ContainsKey('Port')) { break }
}
if ($null -eq $Serveur) { Dire 'ERREUR : impossible de demarrer le serveur local.'; exit 1 }
$HotesAutorises = @("127.0.0.1:$Port", "localhost:$Port")
$OriginesAutorisees = @("http://127.0.0.1:$Port", "http://localhost:$Port")
$Script:Quitter = $false
# arret automatique : echeance repoussee a chaque signal de la page ; d'abord le temps d'ouvrir le navigateur
$Script:Echeance = (Get-Date).AddSeconds([Math]::Max($DelaiDemarrage, $DelaiSansSignal))
function Prolonger-Vie([int]$Secondes) { if ($DelaiSansSignal -gt 0) { $Script:Echeance = (Get-Date).AddSeconds($Secondes) } }
function Delai-Expire { return ($DelaiSansSignal -gt 0 -and (Get-Date) -gt $Script:Echeance) }
# Pendant une partie, le navigateur ralentit (voire gele) l'onglet en arriere-plan : ses signaux de vie
# n'arrivent plus. Tant que le jeu ou le client LoL est ouvert, le serveur reste donc allume,
# sauf si l'onglet a ete ferme (signal /api/fermeture, annule par toute demande suivante).
$Script:FermetureDemandee = $false
function LoL-Ouvert { return ((Port-Local-Ouvert 2999) -or ($null -ne (Trouver-Client))) }
function Doit-Quitter {
    if (-not (Delai-Expire)) { return $false }
    if (-not $Script:FermetureDemandee -and (LoL-Ouvert)) { Prolonger-Vie $DelaiSansSignal; return $false }
    return $true
}

Migrer-Runs
Mettre-A-Jour-Champions
Lancer-MiseAJour-Roles

if ($FichierInfo) {
    [System.IO.File]::WriteAllText($FichierInfo, (ConvertTo-Json -InputObject @{ port = $Port; jeton = $Jeton } -Compress))
}
if (-not $SansNavigateur) { Start-Process "http://${hoteEcoute}:${Port}/#$Jeton" }
Dire 'Nuzlocke LoL est ouvert dans le navigateur. Fermer l''onglet suffit : le serveur s''arrete tout seul.'
Dire "Donnees de la run : $DossierDonnees"

try {
    while (-not $Script:Quitter -and $Serveur.IsListening) {
        $attente = $Serveur.BeginGetContext($null, $null)
        while (-not $attente.AsyncWaitHandle.WaitOne(500)) {
            Suivre-MiseAJour-Roles
            if (Doit-Quitter) { $Script:Quitter = $true; break }
        }
        if ($Script:Quitter) { Dire 'Plus aucun onglet ouvert : arret du serveur.'; break }
        try { $ctx = $Serveur.EndGetContext($attente) } catch { break }
        try { Traiter-Requete $ctx } catch {
            try { Repondre-Erreur $ctx 500 'Erreur interne.' } catch { }
        }
        Suivre-MiseAJour-Roles
    }
} finally {
    try { $Serveur.Stop(); $Serveur.Close() } catch { }
}
exit 0
