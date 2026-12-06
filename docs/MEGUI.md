# MegUI no MeUsMe

Como o MeUsMe aplica o MegUI, o que ele adapta para o toque e o que ele propõe de volta para a definição do sistema.
A fonte do MegUI é o artifact de design system; aqui ficam só as cópias geradas, em `src/tema/` (nunca editadas à mão).

## MegUI 2.0 (novembro de 2026)

O MegUI passou a ter a linguagem da página inicial megstation.com e do painel do NodeMCU, e o MeUsMe copia a 2.0:

- `src/tema/megui.css` e `public/megui.css`: cinzas do Atlassian, Inter e JetBrains Mono (woff2 variável em
  `src/tema/fonts` e `public/fonts`), raios `--megui-raio-campo` (8), `--megui-raio-cartao` (12) e
  `--megui-raio-pilula`, sombras `--megui-sombra-elevada` e `--megui-sombra-janela`, o brilho da ação primária
  (`--megui-brilho-acao`) e a curva de 220 ms.
- `src/tema/megui-componentes.css`: botão, aba e interruptor em pílula; `Grupo` como cartão com o título dentro;
  a `AcaoPrimaria` com brilho; a subida de 2px no hover.
- `src/index.css` aponta `--raio`, `--raio-controle`, `--raio-pilula`, `--sombra-*` e `--mov` para esses tokens e
  faz o brilho seguir o acento escolhido em Ajustes (`--megui-brilho`).
- `src/tema/acabamento.css` só leva a linguagem às peças próprias do MeUsMe (`.cartao`, botões soltos, o botão +, o
  brilho do Próximo passo). Os neutros, as fontes e as sombras próprias que ela tinha saíram: agora vêm do MegUI.
- O menu de cima e as sub-abas são a `FaixaAbas` da 2.0: abas soltas em pílula, a aberta sobe na superfície.
- `src/tema/cores.ts`: a paleta dos cálculos e o acento suave da assinatura seguem a 2.0; o suave derivado no claro
  passou de 9% para 5% de acento, para a tinta `ink-3` manter 4,5:1.

## 1. O que veio do MegUI (forma dos controles, Figma UI3)

A revisão de 11/11/2026 mudou só a folha de componentes (`megui-componentes.css`). Tokens, fontes e a camada React
ficaram iguais. As mudanças, pedidas a partir do SPED Tables:

| Peça | Antes | Agora |
|---|---|---|
| Aba ativa (topo e planilha) | caixa com linha de acento de 2px | marca de fundo (`megui-border`) com peso forte, sem caixa e sem linha |
| Aba em repouso | caixa rebaixada | rótulo solto em `megui-ink-2` |
| Campo de uma linha e seleção | fundo rebaixado com contorno | preenchimento `megui-surface-2` sem contorno; contorno no hover, anel no foco |
| Campo de várias linhas | igual ao de uma linha | mantém o contorno |
| Desabilitado | fundo da janela | sem preenchimento, contorno fraco |
| Botão secundário | fundo de painel | só contorno, fundo transparente |
| Botão de janela e de barra | hover de altura inteira | hover só de fundo, recuado e no raio de 4px |
| Barra de título + faixa abaixo | duas faixas com divisória | um cabeçalho só; a divisória fica embaixo da segunda |
| Seta da seleção | uma, do tema claro | uma por tema |
| Contexto da barra de título | texto único | segmentos: nome por extenso e marcas de fundo; pendência como marca de contorno em `megui-warn` |

## 2. O que o MeUsMe já tinha decidido (pedidos de layout)

1. Poucas abas (Em ação, Em espera, Notas, Finanças); as outras telas são menu de dentro da aba.
2. Faixas de navegação de ponta a ponta, sem botões soltos.
3. Nada de rolagem horizontal em faixa: o que não cabe quebra em outra linha, para tudo ficar à vista.
4. No celular, a aba aberta da barra de baixo sobe para fora da barra, como marcador de livro, sem engrossar a barra.
5. Botão de captura grande (72px) e afastado da barra de baixo.
6. O passo da vez no meio da altura que sobra, e não colado no topo.
7. Contagem junto do rótulo ("Planejar · 3"), sem quebrar sozinha numa linha.

## 3. Como os dois se juntam no MeUsMe

- **Faixas (menu da aba, sub-abas de Finanças, dias da Agenda):** continuam de ponta a ponta e quebrando em linhas
  (pedidos 2 e 3). A pintura passa a ser a do MegUI: a faixa é uma banda só em `megui-surface-2`, cada item é rótulo
  solto. O aberto **não** usa a marca cinza (`megui-border`) da aba ativa do MegUI: no uso ela leu como item apagado.
  Usa os dois sinais de seleção (fundo `megui-accent-soft` e contorno `megui-accent-linha`) com peso forte, a forma
  do interruptor ligado. As abas de seção da janela de computador (`.mg-aba`) recebem a mesma pintura.
- **Barra de baixo no celular:** o marcador continua subindo para fora (pedido 4), com fundo `megui-accent-soft`,
  linha `megui-accent-linha` em cima e dos lados e o ícone na cor da linha. O preenchimento de acento fica só no
  botão de captura, como manda a lei 3.
- **Campos:** preenchimento sem contorno em repouso, contorno no hover, anel no foco; `textarea` mantém o contorno.
  As medidas de toque (44px, texto de 16px, anel de 2px) continuam as do MeUsMe.
- **Botões secundários:** só contorno. O preenchimento fica para Guardar, Começar e Capturar.
- **Botão de ícone (busca, ajustes):** hover só de fundo.
- **Janela de computador:** usa a folha nova; só a aba de seção ativa é repintada em `src/index.css`, como acima.

## 4. Propostas para a definição do MegUI

Os valores novos estão prontos para colar, no formato do `megui.tokens.json`, em [megui-propostas.tokens.json](megui-propostas.tokens.json).

O MegUI descreve o retrato em uma frase ("abas colapsam em botão de menu, coluna única, ação primária estica"). O
MeUsMe é o primeiro app da família feito para o toque, e as regras abaixo saíram do uso. Nenhuma pede token novo de
cor; as medidas novas estão marcadas.

1. **Retrato com poucas seções usa barra de baixo, não botão de menu.** Até cinco contextos cabem ao alcance do
   polegar; menu só acima disso. A aba ativa é a mesma marca de fundo, e pode subir `megui-esp-4` + `megui-esp-meio`
   para fora da barra, com raio só em cima.
2. **Faixa nunca rola de lado.** Em retrato, faixa de abas, de ações e de nível quebram em linhas (`flex-wrap`) com
   itens de largura igual. Rolagem horizontal esconde função e parece erro de layout. Hoje a `BarraAcoes` diz "em
   retrato vira linha rolável": a proposta é trocar por quebra.
3. **Faixa ocupa a largura toda.** Itens de navegação não flutuam como botões avulsos: ficam numa banda
   `megui-surface-2` com contorno de 1px.
4. **Tela de dentro é menu da aba, não aba nova.** Complementa a lei 7: além de "etapa é estado da aba", "vista do
   mesmo contexto é item do menu da aba".
5. **Contagem no rótulo com espaço que não quebra** (`Rótulo · N`), em qualquer faixa.
6. **Ação primária em retrato:** além de esticar, pode ser quadrada no canto. Medida nova: `acaoToque` 72px, com
   `megui-esp-6` de distância da barra de baixo, e reserva no fim do rolável igual a tamanho + distância + barra.
7. **Conteúdo único se centra na altura.** Quando a tela tem um bloco só (o passo da vez, um estado vazio com a
   função visível), ele fica no meio da altura que sobra.
8. **Corpo de toque.** Em retrato, o corpo sobe de 13px para 16px e o anel de foco, de 1px para 2px. Medidas novas:
   `tipo.corpoToque` 16 e `foco.anelToque` 2.
9. **Lei 3 com exceção nomeada.** Formulário aberto dentro da tela (Guardar, Adicionar) tem a sua ação em acento
   enquanto está aberto, mesmo com a ação primária flutuante na tela. Vale dizer isso na lei, ou trocar por
   variante sem acento.

10. **Densidade larga.** O MegUI tem normal (×1) e compacta (×0,75). O MeUsMe ganhou "Larga" na janela de
    computador, com controles e texto maiores, não só mais respiro. Sem token, os valores saem de somas da escala
    (controle = `megui-normal-controle` + `megui-esp-2`, corpo = `megui-tipo-corpo` + `megui-esp-meio`). Proposta:
    declarar `densidade.larga` (×1,25) nos tokens, com controle e linha de grade próprios.
11. **Cartão de nota.** Quadrado, com o canto de cima recortado e um triângulo `megui-border-2` como dobra (sem
    sombra e sem gradiente). O lado mínimo segue a densidade: 3, 4 ou 5 vezes `megui-esp-12`.

12. **Tokens que hoje só o SPED Tables tem.** O SPED Tables declara em `tema._EXTENSAO` o que o MegUI ainda não
    gera: `field_border` (limite de campo com 3:1, usado no hover do campo, no campo de várias linhas e na caixa de
    marcar), `bad_soft` (fundo do campo com erro), `accent_text` e `on_bad`. O MeUsMe não pode escrever esses
    valores à mão, então usa `megui-border-2` no hover do campo, que fica abaixo de 3:1. Proposta: levar os quatro
    para `megui.tokens.json`, para os dois apps usarem o mesmo valor.
13. **Lista de marcar e barra de formatação.** A nota do MeUsMe tem itens de marcar (caixa `megui-accent` quando
    marcada, texto riscado em `megui-ink-2`) e uma barra de botões pequenos acima do campo de várias linhas. Se
    outro app da família precisar, vale virar componente.

## 5. O que ainda diverge

- **Aba ativa.** O MegUI (e o SPED Tables, §5 das diretrizes) usa pílula cinza em `megui-border`. O MeUsMe usa
  `megui-accent-soft` com linha `megui-accent-linha`. Proposta para o sistema: uma variante "aba de navegação
  principal" com os dois sinais de seleção, para apps com poucas abas em que a aberta precisa de destaque.
- **Cartão.** O MegUI não tem cartão; agrupa com `Grupo` ou com a faixa. No toque o MeUsMe mantém `.cartao` (fundo
  `megui-surface`, contorno de 1px, sem sombra). Na janela de computador o cartão já vira `Grupo`.
- **Título no conteúdo.** No celular o topo mostra a marca e não há barra de título; a lei 1 só vale na janela.
- **Texto com "você".** O MegUI não usa pessoa; o MeUsMe fala com quem usa. É decisão do produto, não do sistema.

## 6. Comparação com o SPED Tables (diretrizes da 1.1.0-dev.27)

| Ponto | SPED Tables | MeUsMe | Situação |
|---|---|---|---|
| Campo de uma linha | preenchimento `surface_2`, sem contorno; hover `field_border`; foco 2px `accent_linha` | igual, mas hover em `border_2` | falta o token `field_border` (proposta 12) |
| Campo de várias linhas | fundo `sunken`, contorno `field_border` | fundo `sunken`, contorno `border_2` | idem |
| Botão secundário | só contorno `border_2`; hover `surface_2` | igual | alinhado |
| Aba ativa | pílula cinza (`border`) | fundo `accent_soft` + linha `accent_linha`, maior | divergência pedida (ver seção 5) |
| Seleção | `accent_soft` + linha de acento | igual (interruptor ligado, aba aberta) | alinhado |
| Raio, pesos, sombra | 4px, 400/700, sem sombra | igual | alinhado |
| Cartão | só no assistente, "a pedido" | cartões no toque, `Grupo` na janela | divergência registrada nos dois |
| Ícones | ainda há emoji em rótulos | sem emoji colorido: microfone, parar, lembrete, cronômetro e conta desenhados (traço 1,5, `currentColor`) | falta o SPED Tables |
| Estado com cor | sempre com sinal e texto | sempre com texto | alinhado |

O que o MeUsMe pode copiar do SPED Tables sem token novo: o painel de etapas com estado por extenso (concluída,
parcial, pulada) é o mesmo princípio da linha de chegada dos projetos; e "um único botão primário à vista" já é a
lei 3, com a exceção do formulário aberto (proposta 9).
