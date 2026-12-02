' Abre a bandeja da Sava sem nenhuma janela. Chamado pela tarefa agendada "sava-tablet".
' Com powershell.exe direto na tarefa, o console pisca na tela antes do -WindowStyle Hidden
' agir, e a tarefa repete a cada 5 min. O wscript não tem console e o Run com 0 abre escondido.
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
ps = CreateObject("WScript.Shell").ExpandEnvironmentStrings("%SystemRoot%") & "\System32\WindowsPowerShell\v1.0\powershell.exe"
CreateObject("WScript.Shell").Run """" & ps & """ -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & dir & "\sava-tray.ps1""", 0, False
