# Hoje de relance e captura sem fila — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tela inicial com o dia inteiro de relance, captura que nunca fica em fila, navegação de 4 abas no celular e central de 3 colunas no computador.

**Architecture:** Um módulo puro `src/hoje.ts` monta o dia e a semana a partir das lojas (testado com node:test). A captura ganha um fallback "tarefa com marca revisar" e uma janela "Trocar" que reaproveita `Processar` da Caixa. A navegação troca as abas em `App.tsx`/`navegacao.ts`; a tela `Hoje` é nova e a antiga `Agora` vira o foco.

**Tech Stack:** React 19 + TS, zustand, node:test (`npm test`), MegUI (`src/tema`, só leitura).

**Spec:** docs/superpowers/specs/2026-12-12-celular-hoje-design.md

## Global Constraints

- Texto em português do Brasil; o app é "programa de organização de tarefas", sem termos médicos.
- `src/tema/*` não se edita à mão; nenhuma cor ou medida escrita à mão em CSS novo: só variáveis do MegUI/acabamento.
- Nunca rodar prettier; formatar à mão no estilo do arquivo.
- Verificação de cada tarefa: `npx tsc -b`, `npm run -s lint`, `npm test`.
- Commits sem linha de coautoria.

## Review Focus

- Dia sem nada (sem eventos, lembretes nem tarefas): Hoje mostra uma frase, não uma tela vazia.
- Compromisso de dia inteiro e evento que atravessa a meia-noite: aparecem em Hoje sem quebrar a ordem.
- Lembrete concluído ou de outro dia não aparece; lembrete repetido diário aparece pelo horário de hoje só se `quando` cair hoje.
- Trocar depois que o item criado já foi apagado: não duplica nem quebra.
- Módulos desligados (agenda, financas): Hoje ignora as fontes desligadas e a barra perde a aba.

---

### Task 1: `src/hoje.ts` — montar o dia e a semana

**Files:** Create `src/hoje.ts`, `testes/hoje.test.ts`.

**Interfaces — Produces:**
```ts
export type ItemHoje =
  | { tipo: 'evento'; id: string; titulo: string; inicio: number; fim: number; diaInteiro?: boolean }
  | { tipo: 'lembrete'; id: string; titulo: string; inicio: number }
  | { tipo: 'passo'; id: string; titulo: string; inicio: number; fim: number; encaixado: boolean; revisar: boolean }
export interface Hoje {
  agora: ItemHoje | null          // evento ou passo em andamento
  passados: ItemHoje[]            // terminados antes de agora
  proximos: ItemHoje[]            // a partir de agora, por início
  diaInteiro: ItemHoje[]          // eventos de dia inteiro
  semHora: Passo[]                // pendentes que não couberam
  vencendo: ContaFixa[]           // contas fixas com vencimento hoje e não pagas
  pendentes: number               // proximos + agora + semHora + vencendo
}
export function montarHoje(d: { passos: Passo[]; eventos: Evento[]; lembretes: Lembrete[]; fixas: ContaFixa[]; transacoes: Transacao[]; sessoes: Sessao[] }, agora: number, ate?: number): Hoje
export interface DiaSemana { dia: string; itens: { hora: number | null; titulo: string; tipo: 'evento' | 'lembrete' | 'prazo' }[] }
export function montarSemana(d: { passos: Passo[]; eventos: Evento[]; lembretes: Lembrete[] }, agora: number, dias?: number): DiaSemana[]
```

Regras: eventos de hoje (não dia inteiro) entram por horário; eventos com `passoId` viram item `passo` não encaixado do passo ligado (título do passo). Lembretes não concluídos com `quando` hoje. Passos pendentes elegíveis (sem `feitoEm`, `aPartirDe` ≤ hoje, sem reserva futura, sem projeto ou do projeto em foco/qualquer) são encaixados com `encaixar(..., agora, ate)` (ate padrão = hoje 22:00) em ordem: prazo hoje/vencido primeiro, depois `ordem`; o que não couber vai para `semHora`. Limite de 6 encaixados; os demais em `semHora`. `montarSemana`: dias de amanhã até `dias` (padrão 7), cada um com eventos, lembretes e passos com `prazo` daquele dia, ordenados (sem hora por último).

- [ ] Step 1: testes `montarHoje`: (a) dia vazio → tudo vazio, `pendentes` 0; (b) evento 14–15 com agora 14:30 → `agora` é o evento; (c) evento 9–10 com agora 11 → em `passados`; (d) passo sem hora com evento 12–13 e agora 11:50 → passo encaixado às 13:10 (`encaixado: true`); (e) lembrete concluído e lembrete de amanhã não aparecem; (f) conta fixa com `dia` = hoje e sem transação `fixaId` no mês → em `vencendo`; paga → não; (g) evento de dia inteiro → `diaInteiro`; (h) 8 passos → 6 encaixados e 2 em `semHora` quando há tempo; (i) passo com `revisar` → item com `revisar: true`.
- [ ] Step 2: testes `montarSemana`: evento depois de amanhã aparece no dia certo; passo com prazo amanhã aparece como `prazo` com `hora: null`; hoje não aparece; 7 dias retornados.
- [ ] Step 3: `npm test` → FAIL (módulo não existe). Implementar. `npm test` → PASS. tsc + lint.
- [ ] Step 4: commit "Hoje: monta o dia e a semana".

### Task 2: captura sem fila e Trocar

**Files:** Modify `src/types.ts` (Passo.revisar), `src/motor/executar.ts`, `src/navegacao.ts`, `src/screens/Caixa.tsx` (exportar `Processar`), `src/App.tsx`, `src/components/JanelaCaptura.tsx`. Create `src/components/Trocar.tsx`. Test `testes/captura.test.ts`.

**Interfaces — Produces:**
- `Passo.revisar?: { sugestao?: Classe }` — tarefa criada por palpite fraco.
- `export function semFila(d: Decisao, texto: string): { criar: Interpretacao; origem: Origem | 'palpite' }` em `src/motor/interpretar.ts`: devolve a criação da decisão, ou, para `{caixa}`, `{ criar: { classe: 'passo', titulo: comMaiuscula(texto), motivo: '' }, origem: 'palpite' }`.
- `useNavegacao` ganha `trocando: string | null` (id de captura) e `trocar(id | null)`.
- `trocarItem(texto: string, sugestao: Classe | undefined, desfazer: () => void)` em executar.ts: desfaz, chama `capturar(texto, sugestao)`, abre `trocar(id da captura nova)`.

- [ ] Step 1: testes de `semFila`: decisão `{criar}` passa igual; `{caixa:true, sugestao:'lembrete'}` com "ver isso" → passo "Ver isso", origem 'palpite'.
- [ ] Step 2: FAIL → implementar → PASS.
- [ ] Step 3: `organizar` usa `semFila`; quando origem 'palpite', o passo recebe `revisar: { sugestao }`; se `criar` falhar (ex.: gasto sem conta) cria passo com revisar. Aviso: título como hoje (palpite → "Tarefa: X", corpo "palpite do app"), ação **Trocar** chamando `trocarItem`. `guardarVarios` cria cada item por `semFila` (passos com revisar quando palpite) e um Desfazer remove todos. `JanelaCaptura` e a entrada compartilhada em `App.tsx` chamam `organizar`.
- [ ] Step 4: `Trocar.tsx`: `Modal` com o texto e `<Processar captura=…/>`; fecha quando a captura some da loja ou ao cancelar (cancelar recria o item como tarefa com revisar e descarta a captura). Renderizado em `App.tsx` junto dos modais.
- [ ] Step 5: tsc, lint, test; commit "Captura nunca fica em fila: palpite vira tarefa e Trocar corrige no lugar".

### Task 3: tela Hoje e as 4 abas do celular

**Files:** Create `src/screens/Hoje.tsx`, `src/screens/Tudo.tsx`. Modify `src/navegacao.ts`, `src/App.tsx`, `src/components/Icone.tsx`, `src/index.css`.

**Interfaces — Consumes:** `montarHoje` (Task 1), `Passo.revisar` (Task 2).
**Produces:** `Aba` ganha `'hoje' | 'tudo' | 'foco'`; `'agora'` passa a ser o foco (nome "Foco"). App abre em `'hoje'`.

- [ ] Step 1: navegação: abas `hoje` (Hoje), `notas` (Notas), `financas` (Dinheiro), `tudo` (Tudo); `ABA_DA_TELA`: agora/planejar/agenda/historico/caixa/tarefas/rotinas/projetos/ajustes → `tudo` (exceto `agora` → `hoje`); `MenuDaAba` removido do celular. Voltar: tela de dentro → `tudo` → `hoje`. Títulos: `caixa` = "Revisar".
- [ ] Step 2: `Hoje.tsx`: cabeçalho (dia da semana + data, "N pendentes"); bloco Agora; linha recolhida "N já passaram" (toque expande); lista `proximos` com hora, marcador por tipo (texto/ícone, sem emoji), título, duração/"encaixado"; quadrado conclui passo (`concluirPasso`) ou lembrete (`concluirLembrete` ou equivalente existente); tocar no título do passo → `definir` passo do foco e `ir('agora')`. Seções "Vence hoje" (nome + valor) e "Sem hora". Dia vazio: frase "Nada marcado para hoje." Atualiza a cada minuto (`useAgora(60_000)`).
- [ ] Step 3: `Tudo.tsx`: lista de botões grandes (Agenda, Projetos, Tarefas, Rotinas, Revisar · N, Planejar, Histórico, Ajustes), respeitando módulos desligados.
- [ ] Step 4: verificação no navegador (375×812): Hoje sem rolagem horizontal, sem erro no console, 4 abas, + flutuando; tsc, lint, test; commit "Celular: Hoje de relance e quatro abas".

### Task 4: central do computador

**Files:** Modify `src/screens/Hoje.tsx`, `src/App.tsx`, `src/index.css`. Create `src/components/Revisar.tsx`.

**Interfaces — Consumes:** `montarSemana`, `Hoje`, `trocarItem`/`useNavegacao.trocar`.

- [ ] Step 1: `Revisar.tsx`: lista passos pendentes com `revisar` e capturas da Caixa; cada linha com **Trocar** (passo: remove o passo e chama o fluxo de troca; captura: `trocar(id)`) e **Está certo** (passo: `atualizarPasso(id, { revisar: undefined })`). Vazio: "Nada para revisar."
- [ ] Step 2: na janela (`useJanela()`), `Hoje` renderiza três colunas: Hoje | Semana (`montarSemana`) | Revisar. A faixa de abas: Hoje, Notas, Dinheiro, Tudo, Ajustes.
- [ ] Step 3: verificação no navegador 1280×800 com `?janela` (modo janela): 3 colunas visíveis, sem erro; tsc, lint, test; commit "Computador: central com Hoje, Semana e Revisar".
