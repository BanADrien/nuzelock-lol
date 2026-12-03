@echo off
rem Double-cliquer : ouvre Nuzlocke LoL dans le navigateur.
rem Bypass ne vaut que pour ce lancement : aucun reglage du PC n'est modifie.
setlocal DisableDelayedExpansion
set "PS_EXE=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not exist "%PS_EXE%" goto sans_powershell
"%PS_EXE%" -NoProfile -ExecutionPolicy Bypass -File "%~dp0serveur.ps1"
if errorlevel 1 goto erreur
exit /b 0
:sans_powershell
echo ERREUR : PowerShell est introuvable sur ce PC.
:erreur
echo.
pause
