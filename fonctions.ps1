# Fonctions sans effet de bord du serveur Nuzlocke LoL (Windows PowerShell 5.1).
# Chargees par serveur.ps1 et par les tests (aucun appel reseau ici).

Add-Type -AssemblyName System.Web.Extensions

function Nouveau-Serialiseur {
    $s = New-Object System.Web.Script.Serialization.JavaScriptSerializer
    $s.MaxJsonLength = [int]::MaxValue
    $s.RecursionLimit = 200
    return $s
}

# Vrai si le texte est un JSON lisible (objet ou tableau)
function Test-JsonValide([string]$Texte) {
    if ([string]::IsNullOrWhiteSpace($Texte)) { return $false }
    $t = $Texte.TrimStart()
    if (-not ($t.StartsWith('{') -or $t.StartsWith('['))) { return $false }
    try { [void](Nouveau-Serialiseur).DeserializeObject($Texte); return $true } catch { return $false }
}

# Premiere version du fichier versions.json de Data Dragon, ou $null
function Lire-DerniereVersion([string]$Texte) {
    try {
        $liste = (Nouveau-Serialiseur).DeserializeObject($Texte)
        foreach ($v in $liste) { if ([string]$v -match '^\d+\.\d+\.\d+$') { return [string]$v } }
    } catch { }
    return $null
}

# Roles du fichier communautaire Meraki (champions.json, champ positions)
# -> JSON compact { "Aatrox": ["top"], ... }
$Script:CorrespondanceRoles = @{ TOP = 'top'; JUNGLE = 'jungle'; MIDDLE = 'mid'; BOTTOM = 'adc'; SUPPORT = 'support' }
function Extraire-RolesMeraki([string]$Texte) {
    $donnees = (Nouveau-Serialiseur).DeserializeObject($Texte)
    if (-not ($donnees -is [System.Collections.IDictionary])) { throw 'format inattendu' }
    $sortie = New-Object 'System.Collections.Generic.SortedDictionary[string,object]'
    foreach ($cle in $donnees.Keys) {
        $c = $donnees[$cle]
        if (-not ($c -is [System.Collections.IDictionary])) { continue }
        $id = [string]$cle
        if ($c.ContainsKey('id') -and ([string]$c['id']) -cmatch '^[A-Za-z0-9]+$' -and -not (([string]$c['id']) -match '^\d+$')) { $id = [string]$c['id'] }
        if ($id -cnotmatch '^[A-Za-z0-9]{1,40}$') { continue }
        $roles = New-Object System.Collections.Generic.List[string]
        if ($c.ContainsKey('positions') -and $null -ne $c['positions']) {
            foreach ($p in $c['positions']) {
                $r = $Script:CorrespondanceRoles[([string]$p).ToUpperInvariant()]
                if ($r -and -not $roles.Contains($r)) { $roles.Add($r) }
            }
        }
        if ($roles.Count -gt 0) { $sortie[$id] = $roles.ToArray() }
    }
    if ($sortie.Count -lt 50) { throw 'trop peu de champions' }
    return (Nouveau-Serialiseur).Serialize($sortie)
}

# Fichier lockfile du client LoL : "LeagueClient:pid:port:motdepasse:https"
function Lire-Lockfile([string]$Texte) {
    if (-not $Texte) { return $null }
    $parties = $Texte.Trim().Split(':')
    if ($parties.Count -lt 5) { return $null }
    $port = 0
    if (-not [int]::TryParse($parties[2], [ref]$port) -or $port -le 0 -or $port -gt 65535) { return $null }
    if (-not $parties[3]) { return $null }
    return @{ port = $port; motDePasse = $parties[3]; protocole = $parties[4] }
}

# Ligne de commande de LeagueClientUx.exe : --app-port=NNNN --remoting-auth-token=XXXX
function Lire-LigneCommandeClient([string]$Ligne) {
    if (-not $Ligne) { return $null }
    $mPort = [regex]::Match($Ligne, '--app-port=["]?(\d{1,5})')
    $mJeton = [regex]::Match($Ligne, '--remoting-auth-token=["]?([A-Za-z0-9_\-]+)')
    if (-not $mPort.Success -or -not $mJeton.Success) { return $null }
    $port = [int]$mPort.Groups[1].Value
    if ($port -le 0 -or $port -gt 65535) { return $null }
    $dossier = $null
    $mDossier = [regex]::Match($Ligne, '--install-directory=([^"]+?)"?(?=\s+"?--|\s*$)')
    if ($mDossier.Success) { $dossier = $mDossier.Groups[1].Value.Trim() }
    return @{ port = $port; motDePasse = $mJeton.Groups[1].Value; protocole = 'https'; dossier = $dossier }
}

# Ecriture sans risque de fichier a moitie ecrit
function Ecrire-Atomique([string]$Chemin, [byte[]]$Octets, [string]$CheminPrecedent) {
    $dossier = Split-Path -Parent $Chemin
    if (-not (Test-Path -LiteralPath $dossier)) { [void](New-Item -ItemType Directory -Path $dossier -Force) }
    $tmp = "$Chemin.tmp"
    [System.IO.File]::WriteAllBytes($tmp, $Octets)
    if (Test-Path -LiteralPath $Chemin) {
        if ($CheminPrecedent) { Copy-Item -LiteralPath $Chemin -Destination $CheminPrecedent -Force }
        Remove-Item -LiteralPath $Chemin -Force
    }
    Move-Item -LiteralPath $tmp -Destination $Chemin -Force
}
