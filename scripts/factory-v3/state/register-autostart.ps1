# register-autostart.ps1 — Enregistre la tâche planifiée Windows pour Factory V3 24/7
# Exécuter en tant qu'administrateur une seule fois.
#
#   powershell -ExecutionPolicy Bypass -File scripts/factory-v3/state/register-autostart.ps1

$TaskName = "\Factory V3\Autostart"
$XmlPath = "$PSScriptRoot\factory-v3-autostart.xml"
$FactoryRoot = "C:\Users\user\Documents\GitHub\sargagame"

Write-Host "=== Enregistrement de la tâche planifiée Factory V3 ===" -ForegroundColor Cyan

# Vérifier si la tâche existe déjà
$Existing = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($Existing) {
    Write-Host "La tâche existe déjà. Suppression avant recréation..." -ForegroundColor Yellow
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction Stop
}

# Créer le dossier de tâche si nécessaire
try { New-ScheduledTaskFolder -Name "Factory V3" -ErrorAction Stop } catch { /* existe déjà */ }

# Registrer la tâche
$Task = New-ScheduledTask -Xml (Get-Content $XmlPath -Raw)
Register-ScheduledTask -TaskName $TaskName -InputObject $Task -User "$env:USERNAME" -RunLevel Highest -Force

Write-Host "Tâche enregistrée: $TaskName" -ForegroundColor Green

# Déclencher un test immédiat
Write-Host "Déclenchement d'un test immédiat..." -ForegroundColor Cyan
Start-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue

# Vérifier l'état
$TaskState = Get-ScheduledTask -TaskName $TaskName | Get-ScheduledTaskInfo
Write-Host "État de la tâche:" -ForegroundColor Cyan
$TaskState | Format-List State, LastRunTime, LastTaskResult, NextRunTime

Write-Host "=== Terminé ===" -ForegroundColor Cyan
