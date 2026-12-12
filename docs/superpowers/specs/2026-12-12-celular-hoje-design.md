# Hoje de relance e captura sem fila — design

Aprovado em 2026-12-12, na conversa de brainstorming "melhorar o sistema com base no novo MegUI e no mapa de concorrentes".

## Por quê

O app ainda não entrou na rotina de quem o escreve: um dev com rotina acelerada, para quem qualquer segundo a mais é
empecilho. Dois defeitos explicam isso:

1. **Cobra antes de entregar.** Tudo o que se anota cai na Caixa e precisa ser organizado item por item, numa tela
   separada, antes de servir para alguma coisa.
2. **Não serve de consulta.** A tela inicial mostra um passo só. Focar só no agora impede de ver como o resto do dia
   se organiza.

Meta: usar sem pensar, como abrir o WhatsApp. O celular é o mais ágil possível; o computador é a central detalhada.

## Objetivos

- Anotar é um gesto só: o app decide o destino e nunca deixa a anotação numa fila.
- Corrigir um palpite acontece na tela onde se está, sem ir a outra aba.
- A tela inicial do celular mostra o dia de hoje inteiro, de relance, sem abrir cartões nem trocar de aba.
- O app encaixa as tarefas sem hora nos vãos livres do dia e mostra isso pronto.
- O computador abre numa central: Hoje, a semana e o que vale revisar, lado a lado.

## Não objetivos

- Mostrar amanhã ou a semana no celular: o olhar rápido é só hoje.
- Mudar o motor de classificação (regras, rede, memória).
- Mudar os arquivos do MegUI em `src/tema` (só cópia do artifact).

## Anti-objetivos

- Qualquer pergunta antes de guardar uma anotação.
- Tela inicial poluída: cada linha traz só hora, título e um dado (duração, valor).
- Exigir toque para ver detalhes de algo do dia.

## Decisões

### Captura sem fila

- O motor continua decidindo como hoje. Quando ele não cria nada (iria para a Caixa), a anotação vira **tarefa
  solta** com a marca `revisar` (a sugestão do motor fica guardada junto).
- O aviso que aparece depois de anotar traz a ação **Trocar** em vez de Desfazer. Trocar desfaz o item criado e abre,
  numa janela por cima da tela atual, as escolhas de tipo da antiga Caixa (tarefa, compromisso, lembrete, gasto…),
  já com a sugestão marcada. Escolher conclui e fecha; nada muda de tela.
- Vale para todas as entradas: botão +, atalho global do Windows, compartilhar, texto colado com vários itens.
- Notas ("nota: …") continuam indo direto para Notas.

### Celular: quatro abas

`Hoje · Notas · Dinheiro · Tudo`, com o **+ Anotar** flutuando em todas. A barra segue os módulos ligados (sem
Finanças, some Dinheiro). Sem subabas na primeira camada.

- **Hoje** (abre sempre aqui): data e quantas pendências; o que está acontecendo agora em destaque; a linha do tempo
  de hoje com compromissos, lembretes, tarefas com hora reservada e tarefas encaixadas pelo app (marca
  "encaixado"); depois "Vence hoje" (contas fixas) e "Sem hora" (o que não coube). O que já passou se recolhe numa
  linha. Tocar no quadrado conclui; tocar numa tarefa abre o foco nela (a antiga tela Em ação).
- **Notas**: como hoje.
- **Dinheiro**: a tela de Finanças atual.
- **Tudo**: lista de atalhos para Agenda, Projetos, Tarefas, Rotinas, Revisar, Histórico, Planejar e Ajustes.

### Computador: central

A primeira aba da janela é Hoje em três colunas: **Hoje** (a mesma linha do tempo), **Semana** (os próximos 7 dias:
compromissos, lembretes e prazos, por dia) e **Revisar** (tarefas com a marca `revisar` e o que sobrou na Caixa
antiga, cada uma com Trocar e "Está certo"). As outras abas da faixa: Notas, Dinheiro, Tudo, Ajustes.

## Abordagens consideradas

1. **Reaproveitar as peças existentes** (escolhida): `encaixar` de `montarDia.ts` faz o encaixe, `Processar` da
   Caixa faz a troca de tipo, a tela Em ação vira o foco. Menos código novo, comportamento já testado.
2. Reescrever Agora do zero como linha do tempo: mais limpo, mas joga fora o foco, a sessão e o relógio que já
   funcionam.
3. Manter a Caixa e só deixá-la mais rápida: não resolve "sair da tela para organizar".

## Deixado para depois (decisão do construtor)

- Arrastar tarefas entre dias e horas na coluna Semana: nesta etapa a semana é só leitura.
- O encaixe na tela Hoje é uma proposta calculada na hora, não reserva horário na agenda.
