# Richtet ein, dass das Depot-Cockpit bei jeder Windows-Anmeldung unsichtbar startet.
# Ausführen: Rechtsklick -> "Mit PowerShell ausführen". Rückgängig: autostart-entfernen.ps1
$ordner = Split-Path -Parent $MyInvocation.MyCommand.Path
$node = (Get-Command node).Source
$aktion = New-ScheduledTaskAction -Execute $node -Argument "server\main.js" -WorkingDirectory $ordner
$ausloeser = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$einst = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -Hidden
Register-ScheduledTask -TaskName "Depot-Cockpit" -Action $aktion -Trigger $ausloeser -Settings $einst -Description "Depot-Cockpit Webserver (Port 8120)" -Force | Out-Null
Start-ScheduledTask -TaskName "Depot-Cockpit"
Write-Host "Fertig. Das Depot-Cockpit startet ab jetzt bei jeder Anmeldung: http://localhost:8120"
