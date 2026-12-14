<#
.SYNOPSIS
  Keep an Ubuntu WSL distro running so its systemd services (Incus, the VPS panel) stay up.

.DESCRIPTION
  WSL stops a distro shortly after the last Windows-side process using it exits, even if
  systemd services are running. This registers a per-user Task Scheduler task that, at logon,
  starts `wsl.exe -d <Distro> --exec sleep infinity` with no visible window
  (conhost --headless). That one idle process keeps the distro - and the panel - alive.
  No administrator rights are needed; the task runs as you, only while you are logged on.

.EXAMPLE
  .\wsl-keepalive.ps1 install          # register + start now
  .\wsl-keepalive.ps1 status
  .\wsl-keepalive.ps1 stop             # stop for now (e.g. before wsl --terminate); back at next logon
  .\wsl-keepalive.ps1 start            # start again now
  .\wsl-keepalive.ps1 uninstall        # stop + remove (Ubuntu may then idle out again)
#>
param(
  [ValidateSet('install', 'uninstall', 'status', 'start', 'stop')]
  [string]$Action = 'status',
  [string]$Distro = 'Ubuntu'
)
$ErrorActionPreference = 'Stop'
$TaskName = "WSL $Distro keep-alive"

function Get-KeepAliveProcess {
  Get-CimInstance Win32_Process -Filter "Name = 'wsl.exe'" |
    Where-Object { $_.CommandLine -match "-d $Distro --exec sleep infinity" }
}

switch ($Action) {
  'install' {
    $wsl = (Get-Command wsl.exe).Source
    # conhost --headless runs the console program without creating a window.
    $taskAction = New-ScheduledTaskAction -Execute "$env:WINDIR\System32\conhost.exe" `
      -Argument "--headless `"$wsl`" -d $Distro --exec sleep infinity"
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
    $settings = New-ScheduledTaskSettingsSet `
      -ExecutionTimeLimit ([TimeSpan]::Zero) `
      -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
      -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
      -MultipleInstances IgnoreNew
    $principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $TaskName -Action $taskAction -Trigger $trigger -Settings $settings `
      -Principal $principal -Description "Keeps WSL distro '$Distro' running (Incus + VPS panel). See docs/09." -Force | Out-Null
    if (-not (Get-KeepAliveProcess)) { Start-ScheduledTask -TaskName $TaskName }
    Write-Host "Registered and started '$TaskName'."
  }
  'uninstall' {
    if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
      Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
      Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
    }
    Get-KeepAliveProcess | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Write-Host "Removed '$TaskName'."
  }
  'start' {
    if (-not (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue)) {
      Write-Host "'$TaskName' is not installed (run: npm run keepalive:install)."; exit 3
    }
    if (Get-KeepAliveProcess) { Write-Host "Keep-alive already running." }
    else { Start-ScheduledTask -TaskName $TaskName; Write-Host "Started '$TaskName'." }
  }
  'stop' {
    # Stop the task first: otherwise its restart-on-failure setting brings Ubuntu back.
    Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    Get-KeepAliveProcess | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Write-Host "Stopped the keep-alive (it starts again at next logon)."
  }
  'status' {
    $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
    if ($task) { "Task:    $($task.State)" } else { "Task:    not installed" }
    $p = Get-KeepAliveProcess
    if ($p) { "Process: running (wsl.exe pid $($p.ProcessId -join ', '))" } else { "Process: not running" }
  }
}
