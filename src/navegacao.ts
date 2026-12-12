import { create } from 'zustand'

export type Aba = 'hoje' | 'tudo' | 'agora' | 'planejar' | 'agenda' | 'caixa' | 'tarefas' | 'rotinas' | 'notas' | 'financas' | 'projetos' | 'historico' | 'ajustes'

/** Aba aberta (não persiste: o app sempre abre em Hoje). Telas usam `ir` para levar a outra aba. */
export const useNavegacao = create<{
  aba: Aba
  projetoAberto: string | null
  ir: (aba: Aba, projetoId?: string) => void
  /** Captura sendo trocada de tipo na janela por cima da tela (src/components/Trocar.tsx). */
  trocando: string | null
  trocar: (capturaId: string | null) => void
}>()((set) => ({
  aba: 'hoje',
  projetoAberto: null,
  ir: (aba, projetoId) => set({ aba, projetoAberto: projetoId ?? null }),
  trocando: null,
  trocar: (trocando) => set({ trocando }),
}))

/**
 * As abas de verdade são quatro: Hoje, Notas, Dinheiro e Tudo (docs/superpowers/specs/2026-12-12-celular-hoje-design.md).
 * O foco num passo abre de dentro de Hoje; Agenda, Projetos, Tarefas, Rotinas, Revisar, Planejar e Histórico, de dentro
 * de Tudo. O mapa diz de que aba cada tela faz parte, para a faixa acender a certa e o Voltar saber para onde ir.
 */
export const ABA_DA_TELA: Record<Aba, Aba> = {
  hoje: 'hoje',
  tudo: 'tudo',
  agora: 'hoje',
  planejar: 'tudo',
  agenda: 'tudo',
  historico: 'tudo',
  caixa: 'tudo',
  tarefas: 'tudo',
  rotinas: 'tudo',
  projetos: 'tudo',
  notas: 'notas',
  financas: 'financas',
  ajustes: 'ajustes',
}

/** Seções que dá para desligar em Ajustes (D14). Hoje, Tudo e Ajustes ficam sempre. Desligar só esconde: os dados continuam. */
export const OPCIONAIS: { id: Aba; nome: string; descricao: string }[] = [
  { id: 'agenda', nome: 'Agenda', descricao: 'compromissos, lembretes e Google Agenda' },
  { id: 'notas', nome: 'Notas', descricao: 'anotações por texto ou voz, que podem virar tarefa ou projeto' },
  { id: 'financas', nome: 'Finanças', descricao: 'gastos, contas fixas e bancos' },
  { id: 'projetos', nome: 'Projetos', descricao: 'projetos com linha de chegada' },
  { id: 'historico', nome: 'Histórico', descricao: 'o que foi feito, o tempo gasto e o check-in' },
]

/** Perfis prontos (D13): escolher um em vez de montar o sistema. Trocáveis depois em Ajustes. */
export const PERFIS: { id: string; nome: string; descricao: string; desligados: Aba[] }[] = [
  { id: 'tarefas', nome: 'Só tarefas', descricao: 'Hoje, Notas, Projetos e Histórico.', desligados: ['agenda', 'financas'] },
  { id: 'agenda', nome: 'Tarefas e agenda', descricao: 'Também compromissos e lembretes.', desligados: ['financas'] },
  { id: 'tudo', nome: 'Tudo, com dinheiro', descricao: 'Também gastos, contas e bancos.', desligados: [] },
]
