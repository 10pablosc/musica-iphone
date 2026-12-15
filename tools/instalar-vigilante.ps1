# Crea una tarea que arranca el vigilante (oculto) al iniciar sesión en Windows, y lo arranca ya.
$py = & py -3.13 -c "import sys;print(sys.executable.replace('python.exe','pythonw.exe'))"
$script = Join-Path $PSScriptRoot 'watch.py'
$a = New-ScheduledTaskAction -Execute $py -Argument "`"$script`"" -WorkingDirectory $PSScriptRoot
$t = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$s = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
Register-ScheduledTask -TaskName 'MiMusica-Vigilante' -Action $a -Trigger $t -Settings $s -Force | Out-Null
Start-ScheduledTask -TaskName 'MiMusica-Vigilante'
Write-Host 'Vigilante instalado y en marcha.'
