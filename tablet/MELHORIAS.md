# Sava Tablet: lista de melhorias

Ideias anotadas para fazer depois. Só implementar quando for pedido.

| # | Melhoria | Viabilidade | Observações |
|---|---|---|---|
| 3 | Momentos de corpo inteiro no tablet (dança, café, videogame, livro, espreguiçar, acenar), como na extensão 0.9.0 | Média | As folhas já estão em `assets/sprites/default` (`dance.png`, `coffee.png`... quadros 256x384, 9 por folha, fps e voltas no `pack.json` → `moments`). O exportador converteria as folhas para PNG do tablet. No app: o cartão da Sava fica mais alto (proporção 2:3) durante o momento, com a mesma transição de encolher e aparecer. Gatilhos possíveis: sorteio quando ela fica parada (como na extensão), espreguiçar ao acordar do sono e acenar quando o PC volta a mandar dados. Atenção à memória do tablet: carregar só a folha do momento que vai tocar. |
| 4 | Piscar os olhos de vez em quando, como na extensão | Fácil | O `pack.json` já tem os recortes (`blink`). Mesmo esquema da boca falando. |

## Feitas

| # | Melhoria | Como ficou |
|---|---|---|
| 1 | Mostrar os aplicativos que estiverem usando mais de 1,5 GB de RAM | O agente soma a memória privada por programa a cada 15 s (a mesma conta do Gerenciador de Tarefas) e manda até 3. No painel, a linha da rede alterna a cada 5 s com "Apps  Opera 3,2 GB · Chrome 1,9 GB"; se não couber, tira o último programa. |
| 2 | Brilho colorido nas bordas da tela durante as reações | Só nas reações temporárias (alertas, notificações, música, toque), com a cor da expressão, entrada suave, pulso leve e saída junto com o fim da reação. Claude Code, neutra e sonolenta não acendem. |
