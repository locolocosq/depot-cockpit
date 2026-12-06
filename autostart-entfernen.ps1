# Entfernt den Autostart wieder (die Daten bleiben erhalten).
Stop-ScheduledTask -TaskName "Depot-Cockpit" -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName "Depot-Cockpit" -Confirm:$false
Write-Host "Autostart entfernt."
