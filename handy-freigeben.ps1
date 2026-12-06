# Macht das Depot-Cockpit im Heimnetz erreichbar (z. B. am Handy). Braucht Administratorrechte.
# Achtung: Es gibt kein Passwort – jeder im selben WLAN kann die Seite öffnen. Nur im eigenen Heimnetz nutzen.
New-NetFirewallRule -DisplayName "Depot-Cockpit 8120" -Direction Inbound -Protocol TCP -LocalPort 8120 -Action Allow -Profile Private,Domain | Out-Null
$ordner = Split-Path -Parent $MyInvocation.MyCommand.Path
if (Get-ScheduledTask -TaskName "Depot-Cockpit" -ErrorAction SilentlyContinue) {
  $node = (Get-Command node).Source
  Set-ScheduledTask -TaskName "Depot-Cockpit" -Action (New-ScheduledTaskAction -Execute $node -Argument "server\main.js --netz" -WorkingDirectory $ordner) | Out-Null
  Stop-ScheduledTask -TaskName "Depot-Cockpit"; Start-ScheduledTask -TaskName "Depot-Cockpit"
}
$ip = (Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like '192.168.*' } | Select-Object -First 1).IPAddress
Write-Host "Freigegeben. Adresse am Handy: http://${ip}:8120"
