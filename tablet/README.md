# Sava no tablet (USB)

Um app Android 4.0+ que mostra a Sava em tela cheia num tablet ligado ao PC pelo cabo USB.
Ela reage ao que o PC manda: hoje, aos eventos do Claude Code (pensando, lendo arquivos,
escrevendo código, rodando comandos, esperando você, terminou).

Testado num Genesis GT-7220S (Android 4.0.4, 800x480).

## Como funciona

```
Claude Code ──hook──> sava-hook.sh ──curl──> 127.0.0.1:47800 (PC)
                                              │ adb forward (cabo USB)
                                              ▼
                                   app no tablet, porta 47800
```

- O app abre um servidor HTTP mínimo **só em 127.0.0.1 do tablet**. Nada fica exposto no Wi-Fi.
- O `adb forward tcp:47800 tcp:47800` liga essa porta à mesma porta do PC, pelo cabo.
- Qualquer programa do PC pode mandar uma expressão:

```
GET http://127.0.0.1:47800/state?emo=feliz&text=Pronto!&detail=...&src=...&hold=5000&a=2
GET http://127.0.0.1:47800/ping
```

| Parâmetro | Significado |
|---|---|
| `emo` | expressão: `neutro`, `feliz`, `pensativa`, `empolgada`, `surpresa`... (as mesmas do `pack.json`) |
| `text` / `detail` | frase principal e linha menor do painel |
| `src` | origem, mostrada em cima (ex.: `Claude Code · projeto`) |
| `hold` | ms até voltar ao estado anterior (0 = fica) |
| `a` | intensidade do movimento, 1 a 3 |

No tablet: tocar na Sava faz ela reagir; sem eventos por 1 min ela volta a neutra, e após
5 min dorme. Uma reação com `hold` (alerta, notificação, música, toque) acende um brilho nas
bordas da tela com a cor da expressão, que some junto com a reação. Estados vindos do Claude
Code (`src` começando com `Claude Code`) e as expressões neutra e sonolenta não acendem.

**Momentos de corpo inteiro** (as mesmas tiras da extensão, `moments` do `pack.json`): parada por
45 s ela dança, toma café, joga ou lê (um por período parado); ao acordar se espreguiça; quando o PC
volta depois de 3 min fora, acena; e depois de uma resposta bem feliz da extensão, dança. Alertas,
notificações, música, toque ou uma resposta chegando trazem o rosto de volta na hora.
`GET /moment?name=dance` (ou `coffee`, `game`, `read`, `stretch`, `wave`) toca um na hora.

## Montar e instalar

Precisa de (em `%USERPROFILE%\SavaTablet\toolchain`): `jdk` (Temurin 17), `build-tools`
(Android build-tools 34) e `platform-15` (android-15 r05). No tablet: depuração USB ligada.

```powershell
.\tablet\build.ps1 -Install
```

Gera `tablet\build\sava-tablet.apk`, instala, abre e liga o túnel USB.

## Parte do PC (agente + hooks)

```powershell
.\tablet\pc\install-pc.ps1            # instala e inicia; -Uninstall remove o agente
```

Copia `sava-hook.sh`, `sava-agent.ps1` e `sava-tray.ps1` para `%USERPROFILE%\SavaTablet` e cria
a tarefa agendada **sava-tablet**, que abre o ícone da bandeja no login.

> Não use `%LOCALAPPDATA%`: o app desktop do Claude roda empacotado (MSIX) e o que ele grava em
> AppData vai para uma pasta interna do pacote, invisível para a tarefa agendada e o resto do Windows.

**Ícone na bandeja** (a Sava colorida = tablet conectado; cinza = parado ou sem tablet), com
Parar/Iniciar servidor, Reiniciar servidor, Abrir a Sava no tablet, Ver registro (log) e Sair.
Ele inicia o agente e o reinicia se cair (até 5 vezes em 5 min; depois para e avisa).

**Quadrinho com GIF:** coloque um arquivo em `%USERPROFILE%\SavaTablet\GifTablet.gif` e clique em
**Atualizar GIF** no ícone da bandeja. O `sava-gif.ps1` reduz cada quadro para até 120 px, monta uma
folha PNG em grade e manda para o tablet (`POST /gif?w=&h=&n=&cols=&d=`), que toca os quadros num
quadrinho acima do relógio, à direita, e guarda o último. Sem o arquivo, o mesmo botão tira o
quadrinho. O GIF não vai direto porque o decodificador do Android 4.0 falha com muitos arquivos.
A bandeja também mantém o chat do Milestone (`%USERPROFILE%\SavaTablet\milestone\iniciar-chat.ps1`,
de outro projeto) no ar; sem essa pasta, essa parte fica parada. A tarefa reabre a bandeja a cada
5 min caso ela feche (ex.: ao voltar da hibernação).
Erros do agente vão para `%USERPROFILE%\SavaTablet\agent.log`.

O agente roda escondido e:

- quando o tablet é conectado, liga o túnel USB e abre o app (e refaz o túnel se ele cair);
- a cada 5 s manda CPU, RAM, GPU, disco e rede para o painel; com CPU ou RAM acima de 90%
  (ou GPU acima de 85 °C) em 2 das últimas 3 medições, a Sava reage;
- a cada 15 s lista os programas usando mais de 1,5 GB de RAM (memória privada, somando os
  processos do mesmo programa); no painel, a linha da rede alterna com "Apps" a cada 5 s;
- notificações novas dos navegadores (Zoho Cliq, Google Agenda...) aparecem no tablet;
- quando muda a música ou o vídeo tocando no Windows (Spotify, navegador...), mostra a faixa.

No tablet, o app também abre sozinho quando ele liga ou quando o cabo é conectado.

## Extensão do navegador

Nas opções da extensão, marque "Mostrar a Sava também no tablet USB". O Chrome pede permissão
para acessar `127.0.0.1` (só o próprio PC). A extensão manda apenas a expressão e uma frase de
estado (pensando, respondendo, respondi), nunca o texto da conversa.

## Hooks do Claude Code

1. Copie `tablet\pc\sava-hook.sh` para `%USERPROFILE%\SavaTablet\sava-hook.sh`
   (caminho sem acentos, que o bash do Windows lê sem problema).
2. Em `~/.claude/settings.json`, registre o script nos eventos `SessionStart`, `UserPromptSubmit`,
   `PreToolUse` (matcher `*`), `Notification` e `Stop`, com
   `bash "C:/Users/<você>/SavaTablet/sava-hook.sh"`.

O hook nunca trava o Claude Code: se o tablet estiver desligado, ele desiste em até 1 s. Se o
túnel caiu (cabo reconectado), ele refaz o `adb forward` sozinho.
