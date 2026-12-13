import { useStore } from '../store'
import { useAgenda } from '../stores/agenda'
import { useAvisos, useConfig } from '../stores/config'
import { sugerirCategoria, useFinancas } from '../stores/financas'
import { useMotor } from '../stores/motor'
import { useNotas } from '../stores/notas'
import { comMaiuscula, lerNota } from '../notas'
import { useNavegacao } from '../navegacao'
import { dataISO, hora, reais } from '../util'
import { carregarRede } from './carregar'
import { trocarSe } from './trocar'
import { decidir, lerUrgencia, semFila, type Decisao, type MotorRede, type Origem } from './interpretar'
import { comCamadaPessoal, memoriaDe } from './pessoal'
import type { Classe, Interpretacao } from './regras'

const DURACAO_COMPROMISSO = 60 * 60_000
const DIA = 86_400_000
const ENERGIA_MEDIA = 3

/** "hoje às 13:00", "amanhã às 15:00", "sexta, 30/10 às 09:00". */
export function quandoPorExtenso(t: number, agora = Date.now()) {
  const dia = dataISO(t)
  let nome = new Date(t).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }).replace('-feira', '')
  if (dia === dataISO(agora)) nome = 'hoje'
  else if (dia === dataISO(agora + DIA)) nome = 'amanhã'
  return `${nome} às ${hora(t)}`
}

/** Cria o item e devolve a função que o apaga; null se não houver como criar. `revisar` marca a tarefa feita por palpite. */
function criar(r: Interpretacao, revisar?: { sugestao?: Classe }, urgente = false): Criado | null {
  if (r.classe === 'compromisso' && r.quando) {
    const agenda = useAgenda.getState()
    const id = agenda.criarEvento({ titulo: r.titulo, inicio: r.quando, fim: r.fim ?? r.quando + DURACAO_COMPROMISSO, origem: 'local' })
    return { desfazer: () => useAgenda.getState().removerEvento(id), existe: () => useAgenda.getState().eventos.some((e) => e.id === id) }
  }
  if (r.classe === 'lembrete' && r.quando) {
    const id = useAgenda.getState().criarLembrete({ texto: r.titulo, quando: r.quando, repetir: r.repetir ?? 'nunca' })
    return { desfazer: () => useAgenda.getState().removerLembrete(id), existe: () => useAgenda.getState().lembretes.some((l) => l.id === id) }
  }
  if (r.classe === 'passo') {
    const id = useStore.getState().criarPasso(r.projeto?.id ?? null, r.titulo, ENERGIA_MEDIA)
    if (revisar || urgente) useStore.getState().atualizarPasso(id, { ...(revisar && { revisar }), ...(urgente && { urgente }) })
    return { desfazer: () => useStore.getState().removerPasso(id), existe: () => useStore.getState().passos.some((p) => p.id === id) }
  }
  const f = useFinancas.getState()
  if ((r.classe === 'despesa' || r.classe === 'receita') && r.valor && f.contas[0]) {
    const id = f.lancar({
      contaId: f.contas[0].id,
      valor: r.valor,
      descricao: r.titulo,
      data: r.data ?? dataISO(),
      categoriaId: r.valor < 0 ? sugerirCategoria(r.titulo, f.transacoes, f.categorias, f.regras) : null,
    })
    return { desfazer: () => useFinancas.getState().removerTransacao(id), existe: () => useFinancas.getState().transacoes.some((t) => t.id === id) }
  }
  return null
}

/** O que foi criado: como apagar e como saber se ainda existe (para o Trocar não agir duas vezes). */
interface Criado {
  desfazer: () => void
  existe: () => boolean
}

const REPETE = { diario: 'todo dia', semanal: 'toda semana', mensal: 'todo mês' }

const NOMES: Record<string, [regra: string, rede: string]> = {
  compromisso: ['Compromisso', 'Parece um compromisso'],
  lembrete: ['Lembrete', 'Parece um lembrete'],
  despesa: ['Gasto', 'Parece um gasto'],
  receita: ['Entrada', 'Parece uma entrada'],
  passo: ['Tarefa', 'Parece uma tarefa'],
}

/**
 * Título e corpo do aviso: o que foi guardado e quando. O motor não aparece (regra, "parece", palpite) para quem não o
 * treinou; quem já ensinou o app nas escolhas de Revisar vê de onde veio a decisão.
 */
function aviso(r: Interpretacao, origem: Origem, treinado: boolean): [string, string] {
  // Dentro de um projeto, o app chama de passo; solta, de tarefa.
  const nome = r.projeto ? 'Passo' : NOMES[r.classe][treinado && origem === 'rede' ? 1 : 0]
  const titulo = r.titulo ? `${nome}: ${r.titulo}` : nome
  const detalhe = [
    r.quando ? quandoPorExtenso(r.quando) + (r.fim ? ` até ${hora(r.fim)}` : '') : r.valor ? reais(Math.abs(r.valor)) : r.projeto ? `no projeto ${r.projeto.titulo}` : 'solta, energia média',
    r.repetir && REPETE[r.repetir],
    r.data && r.data !== dataISO() && (r.data === dataISO(Date.now() - DIA) ? 'ontem' : 'anteontem'),
  ]
    .filter(Boolean)
    .join(' · ')
  if (treinado && origem === 'memoria') return [titulo, `${detalhe} · como você organizou da última vez`]
  return [titulo, detalhe]
}

/** A decisão com tudo o que o app sabe agora: ajustes, memória, camada pessoal e projetos abertos. */
export function decidirAgora(texto: string, base: MotorRede | null): Decisao {
  const { exemplos, pessoal } = useMotor.getState()
  const rede = base && { ...base, rede: comCamadaPessoal(base.rede, base.hashDados ?? '', pessoal) }
  const projetos = useStore.getState().projetos.filter((p) => !p.concluidoEm)
  return decidir(texto.trim(), new Date(), { automatico: useConfig.getState().organizarSozinho, rede, memoria: memoriaDe(exemplos), projetos })
}

const SUGESTOES: Record<string, string> = {
  compromisso: 'um compromisso',
  lembrete: 'um lembrete',
  despesa: 'um gasto',
  receita: 'uma entrada',
  passo: 'uma tarefa',
  ideia: 'uma ideia',
  compra: 'vontade de comprar',
}

/** O que o app faria com o texto, numa linha, sem criar nada (o "Experimente" do tutorial). */
export function descrever(d: Decisao): string {
  if ('criar' in d) return aviso(d.criar, d.origem, useMotor.getState().exemplos.length > 0).join(' · ')
  if (useMotor.getState().exemplos.length === 0) return 'Vira tarefa, com Trocar no aviso'
  return d.sugestao ? `Vira tarefa por palpite (parece ${SUGESTOES[d.sugestao]}), com Trocar no aviso` : 'Vira tarefa por palpite, com Trocar no aviso'
}

/**
 * Trocar (captura sem fila): apaga o que o app criou, devolve o texto à Caixa com a sugestão e abre as escolhas de
 * tipo por cima da tela atual (src/components/Trocar.tsx).
 */
export function trocarItem(texto: string, sugestao: Classe | undefined, criado: Criado) {
  trocarSe({
    ...criado,
    capturar: () => {
      useStore.getState().capturar(texto, sugestao)
      return useStore.getState().capturas[0]?.id
    },
    abrir: (id) => useNavegacao.getState().trocar(id),
  })
}

/** Cria o que o motor decidiu ou, sem decisão, uma tarefa por palpite. Nunca deixa o texto numa fila. */
function criarSemFila(t: string, d: Decisao, urgente = false) {
  const { criar: r, origem, sugestao } = semFila(d, t)
  if (origem !== 'palpite') {
    const criado = criar(r, undefined, urgente)
    if (criado) return { r, origem, criado, sugestao: r.classe as Classe | undefined }
  }
  // Palpite, ou um tipo que não deu para criar (gasto sem conta): tarefa marcada para revisar.
  const tarefa: Interpretacao = { classe: 'passo', titulo: comMaiuscula(t), motivo: '' }
  const marca = origem === 'palpite' ? sugestao : r.classe
  return { r: tarefa, origem: 'palpite' as const, criado: criar(tarefa, { sugestao: marca }, urgente)!, sugestao: marca }
}

/**
 * Passa o texto pelo motor (docs/MOTOR.md) e cria o item na hora: o que o motor decide, ou uma tarefa por palpite.
 * O aviso traz Trocar, que corrige o tipo ali mesmo, sem ir a outra tela.
 */
/** `aoDesfazer` roda depois do Desfazer da tarefa criada (Virar tarefa devolve a nota de onde ela veio). */
export async function organizar(texto: string, falado = false, aoDesfazer?: () => void) {
  const t = texto.trim()
  if (!t) return
  // "nota: …" ou "anotação …" não passa pelo motor: é nota, e vai direto para a tela de Notas.
  const nota = lerNota(t)
  if (nota && !useConfig.getState().modulosDesligados.includes('notas')) {
    const id = useNotas.getState().criar(nota, { origem: falado ? 'ditado' : 'texto' })
    return useAvisos.getState().mostrar('Nota guardada', nota.length > 80 ? `${nota.slice(0, 80)}…` : nota, {
      acao: {
        rotulo: 'Trocar',
        fazer: () => trocarItem(t, undefined, { desfazer: () => useNotas.getState().remover(id), existe: () => useNotas.getState().notas.some((n) => n.id === id) }),
      },
      desfazer: () => useNotas.getState().remover(id),
    })
  }
  // "urgente" sai do texto antes do motor e marca a tarefa que for criada.
  const { urgente, texto: limpo } = lerUrgencia(t)
  const { r, origem, criado, sugestao } = criarSemFila(limpo, decidirAgora(limpo, await carregarRede()), urgente)
  const treinado = useMotor.getState().exemplos.length > 0
  const [titulo, corpo] =
    origem === 'palpite'
      ? [`Tarefa: ${r.titulo}`, treinado ? 'Palpite do app · Trocar, se for outra coisa' : 'Trocar, se for outra coisa']
      : aviso(r, origem, treinado)
  useAvisos.getState().mostrar(titulo, corpo, {
    acao: { rotulo: 'Trocar', fazer: () => trocarItem(limpo, sugestao, criado) },
    // Ctrl+Z desfaz de vez, sem abrir as escolhas.
    desfazer: aoDesfazer
      ? () => {
          criado.desfazer()
          aoDesfazer()
        }
      : criado.desfazer,
  })
}
/**
 * Começar agora (captura): a anotação vira tarefa urgente e o foco abre nela na hora. Classificar fica para depois:
 * a tarefa leva a marca de revisar, com o palpite do motor guardado para o Trocar.
 */
export async function comecarAgora(texto: string) {
  const { texto: limpo } = lerUrgencia(texto)
  if (!limpo) return
  const d = decidirAgora(limpo, await carregarRede())
  const sugestao = 'criar' in d ? d.criar.classe : d.sugestao
  const s = useStore.getState()
  const id = s.criarPasso(null, comMaiuscula(limpo), ENERGIA_MEDIA)
  s.atualizarPasso(id, { urgente: true, revisar: { sugestao } })
  for (const x of s.sessoes.filter((x) => !x.fim)) s.encerrarSessao(x.id)
  useStore.getState().iniciarSessao(id)
  useNavegacao.getState().ir('agora')
}

/**
 * Várias capturas de uma vez (V04, texto colado): cada uma é criada como o motor decidir, ou como tarefa por palpite,
 * sem fila. Um Desfazer tira todas.
 */
export async function guardarVarios(itens: string[]) {
  const base = await carregarRede()
  const feitos = itens.map((item) => {
    // "urgente" sai do título e marca a tarefa, como no organizar.
    const { urgente, texto: t } = lerUrgencia(item)
    return criarSemFila(t, decidirAgora(t, base), urgente)
  })
  // A contagem de palpites só aparece para quem treinou o app (o motor não fica exposto para os outros).
  const palpites = useMotor.getState().exemplos.length > 0 ? feitos.filter((f) => f.origem === 'palpite').length : 0
  // O corpo mostra o que foi guardado (na fala quebrada é o único lugar onde se vê o que o app entendeu).
  const lista = itens.join(' · ')
  useAvisos.getState().mostrar(`${feitos.length} itens guardados`, palpites ? `${lista}. ${palpites} por palpite: aparecem em Revisar.` : lista, {
    acao: { rotulo: 'Desfazer', fazer: () => feitos.forEach((f) => f.criado.desfazer()) },
  })
}
