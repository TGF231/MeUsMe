import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { armazenar } from '../armazenamento.ts'
import type { Aba } from '../navegacao'
import type { Soneca } from '../sonecas'

interface Estado {
  /** "HH:MM" ou vazio para desligar. */
  horaCheckIn: string
  horaContas: string
  minutosAntesEvento: number
  /** Minutos de sessão até o aviso de pausa (0 desliga). */
  avisoFocoMin: number
  /** Avisos já disparados (chave: timestamp), para não repetir. */
  disparados: Record<string, number>
  /** 'auto' segue o sistema. Não sincroniza (preferência por aparelho). */
  tema: 'auto' | 'claro' | 'escuro'
  /** Id de acento predefinido (tema/cores.ts) ou cor livre "#RRGGBB". Sincroniza. */
  acento: string
  /** Introdução vista neste aparelho. Não sincroniza. */
  introducaoVista: boolean
  /** Dia da revisão semanal (0 = domingo … 6 = sábado; -1 desliga). Sincroniza. */
  diaRevisao: number
  /** Quando a última revisão semanal foi feita ou pulada. Sincroniza. */
  revisaoFeitaEm: number
  /** Horas de espera antes de decidir uma compra da lista de espera. Sincroniza. */
  horasDeEspera: number
  /** O motor cria compromissos, lembretes e lançamentos sozinho (docs/MOTOR.md). Sincroniza. */
  organizarSozinho: boolean
  /** Tutorial "Como escrever rápido" visto neste aparelho. Não sincroniza. */
  tutorialCapturaVisto: boolean
  /** Tamanho do texto, em relação ao normal (1). Não sincroniza: depende da tela. */
  tamanhoTexto: number
  /** Controles com 48 px e mais espaço entre eles. Sincroniza. */
  alvosGrandes: boolean
  /** Avisos só saem quando a pessoa fecha (sem os 12 s). Sincroniza. */
  avisosFicam: boolean
  /** Texto secundário no tom principal e bordas fortes (também liga com prefers-contrast). Sincroniza. */
  contrasteAlto: boolean
  /** Seções escondidas do menu (Ajustes → Seções do app). Os dados continuam guardados. Sincroniza. */
  modulosDesligados: Aba[]
  /** "Daqui a 10 min" tocado na notificação de um lembrete (src/sonecas.ts). Não sincroniza: é deste aparelho. */
  sonecas: Soneca[]
  /** Última versão cujo "O que mudou" foi visto neste aparelho (src/novidades.ts). Não sincroniza. */
  versaoVista: string
  /** Quando o último backup foi exportado neste aparelho (0 = nunca). Não sincroniza. */
  ultimoBackup: number
  /** Última cópia automática em Documentos/MeUsMe (Android, src/nativo/backupAutomatico.ts). Não sincroniza. */
  ultimoBackupAuto: number
  /** Assinaturas que você disse que ainda usa (V29): não perguntam de novo. Não sincroniza. */
  assinaturasOk: string[]
  /** Marcos raros na comemoração do passo (D12). Sincroniza. */
  marcos: boolean
  /**
   * Compacta: menos espaço entre e dentro dos cartões (D17). Larga: controles e texto maiores, só na janela de
   * computador. Não sincroniza: depende da tela.
   */
  densidade: 'confortavel' | 'compacta' | 'larga'
  /** Menu de seções só com texto, sem os ícones (D17). Não sincroniza: depende da tela. */
  soTexto: boolean

  ajustar: (m: Partial<Omit<Estado, 'ajustar' | 'marcarDisparado'>>) => void
  marcarDisparado: (chave: string) => void
}

const SETE_DIAS = 7 * 86_400_000

export const useConfig = create<Estado>()(
  persist(
    (set) => ({
      horaCheckIn: '21:00',
      horaContas: '09:00',
      minutosAntesEvento: 10,
      avisoFocoMin: 25,
      disparados: {},
      tema: 'auto',
      acento: 'assinatura',
      introducaoVista: false,
      diaRevisao: 0,
      revisaoFeitaEm: 0,
      horasDeEspera: 48,
      organizarSozinho: true,
      tutorialCapturaVisto: false,
      tamanhoTexto: 1,
      alvosGrandes: false,
      avisosFicam: false,
      contrasteAlto: false,
      modulosDesligados: [],
      sonecas: [],
      versaoVista: '',
      ultimoBackup: 0,
      ultimoBackupAuto: 0,
      assinaturasOk: [],
      marcos: true,
      densidade: 'confortavel',
      soTexto: false,

      ajustar: (m) => set(m),
      marcarDisparado: (chave) =>
        set((s) => {
          const agora = Date.now()
          const disparados = Object.fromEntries(Object.entries(s.disparados).filter(([, t]) => agora - t < SETE_DIAS))
          disparados[chave] = agora
          return { disparados }
        }),
    }),
    { name: 'meusme-config', storage: armazenar(), version: 1 },
  ),
)

/** Avisos exibidos dentro do app. Não persistidos. Quem tira da tela depois de AVISO_MS é o próprio aviso (App.tsx), que para de contar enquanto está em uso. */
interface Aviso extends OpcoesAviso {
  id: number
  titulo: string
  corpo: string
}

export interface OpcoesAviso {
  /** Trecho do corpo mostrado em negrito (o motivo de uma regra do motor). */
  destaque?: string
  /** Um botão no aviso, como Desfazer. Tocar fecha o aviso. */
  acao?: { rotulo: string; fazer: () => void }
  /** O que Ctrl+Z faz neste aviso, quando a ação não é Desfazer (o Trocar da captura). */
  desfazer?: () => void
}

export const AVISO_MS = 12_000

export const useAvisos = create<{ avisos: Aviso[]; mostrar: (t: string, c: string, o?: OpcoesAviso) => void; fechar: (id: number) => void }>()(
  (set) => ({
    avisos: [],
    mostrar: (titulo, corpo, opcoes) => {
      const id = Date.now() + Math.random()
      set((s) => ({ avisos: [...s.avisos, { id, titulo, corpo, ...opcoes }] }))
    },
    fechar: (id) => set((s) => ({ avisos: s.avisos.filter((a) => a.id !== id) })),
  }),
)
