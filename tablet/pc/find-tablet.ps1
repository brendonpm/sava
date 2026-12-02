# Devolve o número de série do tablet no adb (o aparelho com o app da Sava ou o modelo GT7220S).
# Necessário quando há mais de um aparelho conectado: aí os comandos do adb precisam de "-s <série>".
param([Parameter(Mandatory)][string]$Adb)
foreach ($line in ((& $Adb devices 2>$null | Out-String) -split "`r?`n")) {
  if ($line -notmatch '^(\S+)\s+device$') { continue }
  $s = $Matches[1]
  $pkg = (& $Adb -s $s shell pm path com.savatablet.app 2>$null | Out-String)
  $model = (& $Adb -s $s shell getprop ro.product.model 2>$null | Out-String)
  if ($pkg -match 'package:' -or $model -match 'GT7220S') { return $s }
}
throw 'Tablet da Sava não encontrado no adb (cabo conectado e depuração USB ligada?).'
