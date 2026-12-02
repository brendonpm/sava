# Sava Tablet: lista de melhorias

Ideias anotadas para fazer depois. Só implementar quando for pedido.

| # | Melhoria | Viabilidade | Observações |
|---|---|---|---|
| 4 | Piscar os olhos de vez em quando, como na extensão | Fácil | O `pack.json` já tem os recortes (`blink`). Mesmo esquema da boca falando. |

## Feitas

| # | Melhoria | Como ficou |
|---|---|---|
| 1 | Mostrar os aplicativos que estiverem usando mais de 1,5 GB de RAM | O agente soma a memória privada por programa a cada 15 s (a mesma conta do Gerenciador de Tarefas) e manda até 3. No painel, a linha da rede alterna a cada 5 s com "Apps  Opera 3,2 GB · Chrome 1,9 GB"; se não couber, tira o último programa. |
| 2 | Brilho colorido nas bordas da tela durante as reações | Só nas reações temporárias (alertas, notificações, música, toque), com a cor da expressão, entrada suave, pulso leve e saída junto com o fim da reação. Claude Code, neutra e sonolenta não acendem. |
| 3 | Momentos de corpo inteiro (dança, café, videogame, livro, espreguiçar, acenar) | As tiras do pack vão para o app (`moments.txt`). O rosto encolhe e some, o cartão fica em 2:3 e a animação toca; depois volta o rosto. Parada 45 s: sorteia dança, café, videogame ou livro (um por período parado, sem repetir). Acordando: espreguiça. PC volta depois de 3 min fora (ou o app abre): acena. Resposta bem feliz da extensão (intensidade 3): dança. Alerta, notificação, música, toque ou resposta chegando interrompem. Só a tira do momento atual fica na memória. `GET /moment?name=` toca um na hora. |
