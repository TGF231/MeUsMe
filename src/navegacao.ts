import { create } from 'zustand'

export type Aba = 'agora' | 'planejar' | 'agenda' | 'caixa' | 'tarefas' | 'rotinas' | 'notas' | 'financas' | 'projetos' | 'historico' | 'ajustes'

/** Aba aberta (não persiste: o app sempre abre em Agora). Telas usam `ir` para levar a outra aba. */
export const useNavegacao = create<{
  aba: Aba
  projetoAberto: string | null
  ir: (aba: Aba, projetoId?: string) => void
  /** Captura sendo trocada de tipo na janela por cima da tela (src/components/Trocar.tsx). */
  trocando: string | null
  trocar: (capturaId: string | null) => void
}>()((set) => ({
  aba: 'agora',
  projetoAberto: null,
  ir: (aba, projetoId) => set({ aba, projetoAberto: projetoId ?? null }),
  trocando: null,
  trocar: (trocando) => set({ trocando }),
}))

/**
 * As abas de verdade são quatro: Em ação, Em espera, Notas e Finanças (mais Ajustes). Agenda e Histórico abrem dentro de Em
 * ação, e Tarefas, Rotinas e Projetos dentro de Em espera: o mapa diz de que aba cada tela faz parte, para a faixa acender a certa.
 */
export const ABA_DA_TELA: Record<Aba, Aba> = {
  agora: 'agora',
  planejar: 'agora',
  agenda: 'agora',
  historico: 'agora',
  caixa: 'caixa',
  tarefas: 'caixa',
  rotinas: 'caixa',
  projetos: 'caixa',
  notas: 'notas',
  financas: 'financas',
  ajustes: 'ajustes',
}

/** Seções que dá para desligar em Ajustes (D14). Em ação, Em espera e Ajustes ficam sempre. Desligar só esconde: os dados continuam. */
export const OPCIONAIS: { id: Aba; nome: string; descricao: string }[] = [
  { id: 'agenda', nome: 'Agenda', descricao: 'compromissos, lembretes e Google Agenda' },
  { id: 'notas', nome: 'Notas', descricao: 'anotações por texto ou voz, que podem virar tarefa ou projeto' },
  { id: 'financas', nome: 'Finanças', descricao: 'gastos, contas fixas e bancos' },
  { id: 'projetos', nome: 'Projetos', descricao: 'projetos com linha de chegada' },
  { id: 'historico', nome: 'Histórico', descricao: 'o que foi feito, o tempo gasto e o check-in' },
]

/** Perfis prontos (D13): escolher um em vez de montar o sistema. Trocáveis depois em Ajustes. */
export const PERFIS: { id: string; nome: string; descricao: string; desligados: Aba[] }[] = [
  { id: 'tarefas', nome: 'Só tarefas', descricao: 'Em ação, Em espera, Notas, Projetos e Histórico.', desligados: ['agenda', 'financas'] },
  { id: 'agenda', nome: 'Tarefas e agenda', descricao: 'Também compromissos e lembretes.', desligados: ['financas'] },
  { id: 'tudo', nome: 'Tudo, com dinheiro', descricao: 'Também gastos, contas e bancos.', desligados: [] },
]
