# install-tasks.ps1 - enregistre les 5 taches planifiees SargaLocal-* (run utilisateur interactif).
# Usage :  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\local-automation\install-tasks.ps1
# Preuve :  Get-ScheduledTask -TaskPath '\SargaLocal\' | Select TaskName,State
$ErrorActionPreference = 'Stop'

$repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$node = (Get-Command node).Source
$la   = Join-Path $repo 'scripts\local-automation'

$tasks = @(
  @{ Name = 'SargaLocal-Cycle30';        Script = 'cycle-30min.cjs';   Kind = 'interval'; Minutes = 30; Limit = 20 },
  @{ Name = 'SargaLocal-HealthHourly';   Script = 'health-hourly.cjs'; Kind = 'interval'; Minutes = 60; Limit = 15 },
  @{ Name = 'SargaLocal-PublishHourly';  Script = 'publish-hourly.cjs';Kind = 'interval'; Minutes = 60; Limit = 15 },
  @{ Name = 'SargaLocal-Guard10';        Script = 'guard-10min.cjs';   Kind = 'interval'; Minutes = 10; Limit = 8  },
  @{ Name = 'SargaLocal-KPI08';          Script = 'kpi-08h.cjs';       Kind = 'daily';    At = '08:00';  Limit = 30 }
)

$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

foreach ($t in $tasks) {
  $action = New-ScheduledTaskAction -Execute $node -Argument ('"' + (Join-Path $la $t.Script) + '"') -WorkingDirectory $repo
  if ($t.Kind -eq 'interval') {
    $trigger = New-ScheduledTaskTrigger -Once -At ((Get-Date).AddMinutes(2)) -RepetitionInterval (New-TimeSpan -Minutes $t.Minutes)
  } else {
    $trigger = New-ScheduledTaskTrigger -Daily -At $t.At
  }
  $settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable `
    -ExecutionTimeLimit (New-TimeSpan -Minutes $t.Limit) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Register-ScheduledTask -TaskName $t.Name -TaskPath '\SargaLocal\' -Action $action -Trigger $trigger `
    -Principal $principal -Settings $settings -Description "SargaAutomation local: $($t.Script)" -Force | Out-Null
  Write-Host "enregistre: $($t.Name) -> $($t.Script)"
}

Write-Host ''
Get-ScheduledTask -TaskPath '\SargaLocal\' | Select-Object TaskName, State | Format-Table -AutoSize
