import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { apagarAudio } from '../audios'
import type { Nota } from '../types'
import { novoId } from '../util'

interface Estado {
  notas: Nota[]
  /** Cria a nota e devolve o id. Com `id`, usa o do áudio já guardado em src/audios.ts. */
  criar: (texto: string, extra?: Partial<Pick<Nota, 'id' | 'origem' | 'audio' | 'projetoId'>>) => string
  /** Mudar o texto marca a nota como editada agora; fixar ou anexar não mexe na ordem. */
  atualizar: (id: string, mudancas: Partial<Omit<Nota, 'id' | 'criadoEm'>>) => void
  /** Apaga a nota e o áudio dela neste aparelho. */
  remover: (id: string) => void
}

export const useNotas = create<Estado>()(
  persist(
    (set) => ({
      notas: [],
      criar: (texto, extra) => {
        const id = extra?.id ?? novoId()
        const nota: Nota = { texto: texto.trim(), origem: 'texto', ...extra, id, criadoEm: Date.now() }
        set((s) => ({ notas: [nota, ...s.notas] }))
        return id
      },
      atualizar: (id, m) =>
        set((s) => ({ notas: s.notas.map((n) => (n.id === id ? { ...n, ...m, ...('texto' in m && m.texto !== n.texto && { editadoEm: Date.now() }) } : n)) })),
      remover: (id) =>
        set((s) => {
          if (s.notas.some((n) => n.id === id && n.audio)) void apagarAudio(id).catch(() => {})
          return { notas: s.notas.filter((n) => n.id !== id) }
        }),
    }),
    { name: 'meusme-notas', version: 1 },
  ),
)

/** Nota aberta na tela de Notas (não persiste). A busca e a tela do projeto abrem uma nota por aqui. */
export const useNotaAberta = create<{ id: string | null; abrir: (id: string | null) => void }>()((set) => ({
  id: null,
  abrir: (id) => set({ id }),
}))
