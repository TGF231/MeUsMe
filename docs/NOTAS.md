# Notas, voz e o caminho para IA

O que o módulo de notas faz hoje, o que ficou de fora de propósito e como ele cresce até a nota de reunião e o uso
em equipe sem reescrever as telas.

## 1. Hoje (sem servidor, sem IA)

| Peça | Onde | O que faz |
|---|---|---|
| Nota | `src/types.ts` (`Nota`), `src/stores/notas.ts` | Texto em Markdown simples, origem, autor (vazio), áudio, projeto anexado, fixada, arquivada, o que virou (tarefa, projeto ou lembrete). Sincroniza como `notas.notas`; entra no backup (`meusme-notas`). |
| Regras | `src/notas.ts` | "nota"/"anotação" na captura (`lerNota`), título e resto do cartão, Markdown em blocos (sem HTML), itens de lista e de marcar (`- [ ]`, `alternarItem`, `tirarFeitos`, `andamentoDaNota`), barra de formatação (`formatar`), Enter que continua a lista (`continuarLista`), tópicos (`emTopicos`), modelo de ata (`modeloDeAta`), filtro. |
| Tela | `src/screens/Notas.tsx` | Cartões de canto dobrado, nota aberta, virar tarefa, projeto (os itens que faltam viram passos) ou lembrete, anexar a projeto, fixar, arquivar, copiar o texto. |
| Captura | `src/motor/executar.ts`, `src/components/JanelaCaptura.tsx`, `src/screens/Caixa.tsx` | "nota: …" não passa pelo motor: vira nota com Desfazer. Ctrl+Shift+Espaço (computador), "Nova nota" na bandeja do Windows e o atalho "Nota por voz" (Android) abrem a captura já como nota. Item de Para organizar tem "Guardar como nota". |
| Voz | `src/nativo/voz.ts`, `src/ia/provedor.ts` | `ditar` (frase curta, todas as plataformas menos o Windows) e `transcreverAoVivo` (só navegador), pedida pelo provedor em uso. |
| Áudio | `src/audios.ts` | IndexedDB do aparelho, chave = id da nota. Não sincroniza. |

Limite conhecido: no Android o reconhecimento do sistema e o gravador disputam o microfone, então a nota de voz
chega sem texto e abre para a pessoa ouvir e ditar. No Windows (WebView2) não há reconhecimento no app.

Caminho da reunião sem IA, já hoje: ditar ou colar o texto, Tópicos, Ata (encaminhamentos como caixinhas) e Virar projeto,
que cria um passo por caixinha que falta. A IA, quando entrar, substitui só o primeiro trecho (transcrever e resumir).

## 2. Decisões tomadas (novembro de 2026)

- **Sem IA por enquanto.** Nada sai do aparelho além da sincronização que já existe.
- **IA com a chave do próprio cliente primeiro**, com escolha de provedor (Claude e outros). Gerir cota e cobrança
  de terceiros custa mais em desenvolvimento e operação do que manter atualizações; isso fica para quando houver
  estrutura.
- **Depois, servidor**, com a mesma interface no app: trocar a origem não muda tela.
- **Reunião → nota → ata → projeto** é função da versão para equipes, não do uso pessoal.

## 3. Como a IA entra (quando entrar)

Uma interface só, em `src/ia/provedor.ts`, que as telas chamam sem saber quem responde. Hoje ela tem só a transcrição e o provedor "aparelho"; a forma final pensada é esta:

```ts
interface Provedor {
  /** Áudio → texto. Reunião longa precisa de serviço; lembrete curto pode ficar no aparelho. */
  transcrever?(audio: Blob, idioma: 'pt-BR'): Promise<string>
  /** Texto → nota em Markdown com títulos e tópicos. Sempre como proposta: a pessoa aceita ou descarta. */
  organizar?(texto: string, modelo: 'nota' | 'ata'): Promise<string>
}
```

Três implementações, na ordem em que fazem sentido:

1. **Aparelho:** o que `src/nativo/voz.ts` já faz. Sem custo, qualidade variável.
2. **Chave do cliente:** a chave fica só no aparelho (como a sessão da sincronização, fora da sincronização e do
   backup). O app chama a API do provedor escolhido direto. Serve para a própria pessoa e para testes; o usuário
   comum não tem chave.
3. **Servidor:** guarda as chaves, conta o uso por conta e aplica o limite. O app manda o áudio ou o texto e recebe o
   resultado. É o que permite cota gratuita e plano pago.

Regras que valem para as três:

- Nunca altera a nota sem a pessoa ver: o resultado chega como proposta ao lado do original.
- Nunca grava o áudio de terceiros sem aviso na tela (reunião).
- O texto da proposta passa pelo mesmo `blocos()` de `src/notas.ts`: nada vira HTML.

## 4. Escala (versão para equipes)

O app é local-first: cada aparelho tem tudo e a sincronização (`src/sync/`) só troca mudanças. Isso escala na
horizontal sem esforço, porque o servidor não calcula nada. O que muda com equipes:

| Hoje | Equipe |
|---|---|
| Uma pessoa por conta; RLS pela coluna `usuario` (`supabase/esquema.sql`). | Espaço compartilhado: registro com `espaco_id`, e a política lê a tabela de membros. |
| `autor` vazio. | `autor` preenchido; a nota mostra quem escreveu. |
| Áudio só no aparelho. | Áudio de reunião num armazenamento de arquivos (Supabase Storage ou S3), com prazo de retenção. |
| Transcrição no aparelho. | Fila de trabalhos no servidor (a transcrição de 1 hora não cabe numa chamada síncrona): o app envia, recebe um id e a nota se completa quando o trabalho termina. |

Vertical (máquina maior) só resolve a fila de transcrição; o resto é horizontal: banco gerenciado, funções sem
estado e a fila com tantos trabalhadores quanto a demanda pedir.

## 5. Próximos passos possíveis

1. Calibrar `lerNota` com o que a pessoa realmente diz (os testes em `testes/notas.test.ts` são de exemplo).
2. Testar a nota de voz num Android real.
3. ~~Criar `src/ia/` com a implementação "aparelho" atrás da interface.~~ Feito: a nota de voz já transcreve por `provedorAtual()`.
4. Campo de chave do cliente em Ajustes, com o provedor escolhido.

## 6. Para revisar o código

Uma ordem de leitura, do que não depende de nada ao que liga tudo:

1. `src/notas.ts` com `testes/notas.test.ts` ao lado: funções puras (texto entra, texto sai). Cada teste mostra um
   caso de uso; vale ler o teste antes da função.
2. `src/stores/notas.ts`: a loja (zustand com `persist`), três ações e a nota aberta.
3. `src/screens/Notas.tsx`: a tela. Comece por `Notas()` no fim do arquivo, depois `Cartao`, `NotaAberta` (o
   rascunho que só existe depois de editar é a parte mais delicada) e `BarraFormatar`.
4. Onde a nota encosta no resto: `src/motor/executar.ts` (desvio do "nota:"), `src/screens/Caixa.tsx` ("Guardar
   como nota"), `src/busca.ts`, `src/exportar.ts`, `src/sync/colecoes.ts` e `src/App.tsx` (aba e captura).
5. Voz: `src/ia/provedor.ts` e `transcreverAoVivo` em `src/nativo/voz.ts`, com `testes/voz.test.ts` (o
   reconhecedor falso mostra como o navegador entrega o texto).

Para experimentar sem aparelho: `npm run dev`, aba Notas, e o painel do navegador em tamanho de celular.
