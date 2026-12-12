import { useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { Revisar } from '../components/Revisar'
import { ehUrgente, montarHoje, montarSemana, type ItemHoje } from '../hoje'
import { useAgora } from '../hooks'
import { useNavegacao } from '../navegacao'
import { useStore } from '../store'
import { useAgenda } from '../stores/agenda'
import { useAvisos, useConfig } from '../stores/config'
import { useFinancas } from '../stores/financas'
import { dataCurta, dataISO, hora, inicioDoDia, nomeDoDia, reais } from '../util'

/**
 * Hoje de relance (docs/superpowers/specs/2026-12-12-celular-hoje-design.md): o dia inteiro numa tela, sem abrir
 * cartões. Cada item é um cartão com hora e título. Deslizar para a esquerda conclui, para a direita deixa para amanhã
 * (os dois com Desfazer no aviso); tocar no título de uma tarefa abre o foco nela. Com mouse, o botão Feito faz o mesmo
 * que deslizar para a esquerda.
 */
export function Hoje() {
  const agora = useAgora(60_000)
  const desligados = useConfig((c) => c.modulosDesligados)
  const { passos, sessoes, concluirPasso, reabrirPasso, atualizarPasso } = useStore()
  const avisar = useAvisos((a) => a.mostrar)
  const agenda = useAgenda()
  const fin = useFinancas()
  const semAgenda = desligados.includes('agenda')
  const semDinheiro = desligados.includes('financas')
  const dia = useMemo(
    () =>
      montarHoje(
        {
          passos,
          sessoes,
          eventos: semAgenda ? agenda.eventos.filter((e) => e.passoId) : agenda.eventos,
          lembretes: semAgenda ? [] : agenda.lembretes,
          fixas: semDinheiro ? [] : fin.fixas,
          transacoes: fin.transacoes,
        },
        agora,
      ),
    [passos, sessoes, agenda.eventos, agenda.lembretes, fin.fixas, fin.transacoes, semAgenda, semDinheiro, agora],
  )
  const [verPassados, setVerPassados] = useState(false)

  const concluir = (i: ItemHoje) => {
    if (i.tipo === 'passo') concluirTarefa(i.id, i.titulo)
    else if (i.tipo === 'lembrete') {
      const antes = agenda.lembretes.find((l) => l.id === i.id)
      agenda.concluirLembrete(i.id)
      const voltar = () => antes && useAgenda.setState((s) => ({ lembretes: s.lembretes.map((l) => (l.id === antes.id ? antes : l)) }))
      avisar('Feito', i.titulo, { acao: { rotulo: 'Desfazer', fazer: voltar } })
    }
  }
  const concluirTarefa = (id: string, titulo: string) => {
    concluirPasso(id)
    avisar('Feito', titulo, { acao: { rotulo: 'Desfazer', fazer: () => reabrirPasso(id) } })
  }
  // Para depois = amanhã: a tarefa só volta a aparecer amanhã; o lembrete passa para amanhã, na mesma hora.
  const amanha = new Date(agora)
  amanha.setDate(amanha.getDate() + 1)
  const paraDepois = (i: ItemHoje) => {
    if (i.tipo === 'passo') adiarTarefa(i.id, i.titulo)
    else if (i.tipo === 'lembrete') {
      const antes = agenda.lembretes.find((l) => l.id === i.id)
      if (!antes) return
      const trocar = (l: typeof antes) => useAgenda.setState((s) => ({ lembretes: s.lembretes.map((x) => (x.id === l.id ? l : x)) }))
      // O que se repete pula para a próxima vez: mudar a data mudaria o dia de toda a série.
      if (antes.repetir !== 'nunca') {
        agenda.concluirLembrete(i.id)
        avisar('Para a próxima vez', i.titulo, { acao: { rotulo: 'Desfazer', fazer: () => trocar(antes) } })
        return
      }
      const quando = new Date(antes.quando)
      quando.setFullYear(amanha.getFullYear(), amanha.getMonth(), amanha.getDate())
      trocar({ ...antes, quando: quando.getTime() })
      avisar('Para amanhã', i.titulo, { acao: { rotulo: 'Desfazer', fazer: () => trocar(antes) } })
    }
  }
  const adiarTarefa = (id: string, titulo: string) => {
    const antes = passos.find((p) => p.id === id)?.aPartirDe
    atualizarPasso(id, { aPartirDe: dataISO(amanha.getTime()) })
    avisar('Para amanhã', titulo, { acao: { rotulo: 'Desfazer', fazer: () => atualizarPasso(id, { aPartirDe: antes }) } })
  }
  const focar = (passoId: string) => {
    const s = useStore.getState()
    for (const x of s.sessoes.filter((x) => !x.fim)) s.encerrarSessao(x.id)
    s.iniciarSessao(passoId)
    useNavegacao.getState().ir('agora')
  }

  const data = new Date(agora).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '')
  const nada = !dia.agora && !dia.proximos.length && !dia.diaInteiro.length && !dia.semHora.length && !dia.vencendo.length

  return (
    <section className="tela hoje-central">
      <div className="hoje">
        <header className="hoje-topo">
          <h2>{data.charAt(0).toUpperCase() + data.slice(1)}</h2>
          <span className="motivo">{dia.pendentes === 1 ? '1 pendente' : `${dia.pendentes} pendentes`}</span>
        </header>

        {dia.diaInteiro.map((i) => (
          <p key={i.id} className="hoje-dia-inteiro">
            {i.titulo}
          </p>
        ))}

        {dia.agora && (
          <div className="hoje-agora">
            <span className="rotulo">Agora</span>
            <Linha item={dia.agora} onConcluir={concluir} onAdiar={paraDepois} onFocar={focar} />
          </div>
        )}

        {dia.passados.length > 0 && (
          <button type="button" className="discreto hoje-passados" aria-expanded={verPassados} onClick={() => setVerPassados(!verPassados)}>
            {dia.passados.length === 1 ? '1 já passou' : `${dia.passados.length} já passaram`}
          </button>
        )}
        {verPassados && (
          <ul className="hoje-lista passados">
            {dia.passados.map((i) => (
              <Linha key={i.id} item={i} onConcluir={concluir} onAdiar={paraDepois} onFocar={focar} comoItem />
            ))}
          </ul>
        )}

        {dia.proximos.length > 0 && (
          <ul className="hoje-lista">
            {dia.proximos.map((i) => (
              <Linha key={i.id} item={i} onConcluir={concluir} onAdiar={paraDepois} onFocar={focar} comoItem />
            ))}
          </ul>
        )}

        {dia.vencendo.length > 0 && (
          <>
            <h3 className="rotulo">Vence hoje</h3>
            <ul className="hoje-lista">
              {dia.vencendo.map((f) => (
                <li key={f.id} className="hoje-linha hoje-cartao">
                  <span className="hoje-titulo">{f.nome}</span>
                  <span className="hoje-dado">{reais(f.valor)}</span>
                  <button type="button" className="mini-botao hoje-pagar" aria-label={`Paguei ${f.nome}`} onClick={() => fin.pagarFixa(f.id)}>
                    Paguei
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {dia.semHora.length > 0 && (
          <>
            <h3 className="rotulo">Sem hora</h3>
            <ul className="hoje-lista">
              {dia.semHora.map((p) => (
                <Cartao
                  key={p.id}
                  comoItem
                  classe={`hoje-linha hoje-cartao${ehUrgente(p, dataISO(agora)) ? ' importante' : ''}`}
                  aoConcluir={() => concluirTarefa(p.id, p.texto)}
                  aoAdiar={() => adiarTarefa(p.id, p.texto)}
                >
                  <button type="button" className="hoje-titulo" onClick={() => focar(p.id)}>
                    {p.texto}
                  </button>
                  {ehUrgente(p, dataISO(agora)) && <span className="hoje-dado hoje-urgente">Urgente</span>}
                  <Feito titulo={p.texto} onClick={() => concluirTarefa(p.id, p.texto)} />
                </Cartao>
              ))}
            </ul>
          </>
        )}

        {nada && <p className="vazio-texto">Nada marcado para hoje. Toque em + para anotar.</p>}
      </div>

      {/* Computador: a central (docs/superpowers/specs/2026-12-12-celular-hoje-design.md). No celular, só hoje. */}
      <div className="hoje-coluna so-janela">
        <h2 className="rotulo">Semana</h2>
        <Semana agora={agora} semAgenda={semAgenda} />
      </div>
      <div className="hoje-coluna so-janela">
        <h2 className="rotulo">Revisar</h2>
        <Revisar />
      </div>
    </section>
  )
}

const MARCA: Record<ItemHoje['tipo'], string> = { evento: 'Compromisso', lembrete: 'Lembrete', passo: 'Tarefa' }

function Linha({
  item,
  onConcluir,
  onAdiar,
  onFocar,
  comoItem,
}: Readonly<{
  item: ItemHoje
  onConcluir: (i: ItemHoje) => void
  onAdiar: (i: ItemHoje) => void
  onFocar: (id: string) => void
  comoItem?: boolean
}>) {
  // Só o que muda a decisão: urgente, até quando vai o compromisso, desde quando o lembrete espera.
  const dado =
    item.tipo === 'passo'
      ? item.urgente
        ? 'Urgente'
        : ''
      : item.tipo === 'evento'
        ? `até ${hora(item.fim)}`
        : item.inicio < inicioDoDia()
          ? `desde ${dataCurta(dataISO(item.inicio))}`
          : ''
  const conteudo = (
    <>
      <span className="hoje-hora">{hora(item.inicio)}</span>
      {item.tipo === 'evento' && <span className={`hoje-marca tipo-${item.tipo}`} aria-label={MARCA[item.tipo]} />}
      {item.tipo === 'passo' ? (
        <button type="button" className="hoje-titulo" onClick={() => onFocar(item.id)}>
          {item.titulo}
        </button>
      ) : (
        <span className="hoje-titulo">
          {item.tipo === 'lembrete' && <span className="so-leitor">Lembrete: </span>}
          {item.titulo}
        </span>
      )}
      {dado && <span className={`hoje-dado${item.tipo === 'passo' ? ' hoje-urgente' : ''}`}>{dado}</span>}
      {item.tipo !== 'evento' && <Feito titulo={item.titulo} onClick={() => onConcluir(item)} />}
    </>
  )
  // Compromisso marcado e tarefa urgente se destacam; o resto fica mais quieto.
  const importante = item.tipo === 'evento' || (item.tipo === 'passo' && item.urgente)
  const classe = `hoje-linha hoje-cartao tipo-${item.tipo}${importante ? ' importante' : ''}`
  // Compromisso não desliza: não se conclui nem se adia daqui.
  const desliza = item.tipo !== 'evento'
  return (
    <Cartao
      classe={classe}
      comoItem={comoItem}
      aoConcluir={desliza ? () => onConcluir(item) : undefined}
      aoAdiar={desliza ? () => onAdiar(item) : undefined}
    >
      {conteudo}
    </Cartao>
  )
}

/** Quanto o dedo anda até valer: menos que isso volta ao lugar ao soltar. */
const LIMITE_DESLIZE = 96
/** Movimento mínimo para decidir entre deslizar o cartão e rolar a tela. */
const FOLGA_DESLIZE = 8

/**
 * Cartão que desliza no toque: para a esquerda conclui, para a direita deixa para depois. Só dedo e caneta; com
 * mouse não desliza (o botão Feito cobre). Depois de deslizar, o toque não vale como clique no título.
 */
function Cartao({
  classe,
  comoItem,
  aoConcluir,
  aoAdiar,
  children,
}: Readonly<{ classe: string; comoItem?: boolean; aoConcluir?: () => void; aoAdiar?: () => void; children: ReactNode }>) {
  const [dx, setDx] = useState(0)
  const inicio = useRef<{ x: number; y: number } | null>(null)
  const deslizando = useRef(false)
  const atual = useRef(0)
  const mover = (v: number) => {
    atual.current = v
    setDx(v)
  }
  const ativo = Boolean(aoConcluir || aoAdiar)
  // O clique que segue o deslize é engolido; se nenhum vier (o toque não gera clique depois de arrastar), a marca
  // cai no próximo ciclo, para o próximo clique de mouse ou teclado no cartão valer.
  const encerrar = () => {
    inicio.current = null
    mover(0)
    if (deslizando.current) setTimeout(() => (deslizando.current = false))
  }
  const soltar = () => {
    const v = atual.current
    encerrar()
    if (v <= -LIMITE_DESLIZE) aoConcluir?.()
    else if (v >= LIMITE_DESLIZE) aoAdiar?.()
  }
  const eventos = ativo
    ? {
        onPointerDown: (e: PointerEvent) => {
          if (e.pointerType === 'mouse') return
          inicio.current = { x: e.clientX, y: e.clientY }
          deslizando.current = false
        },
        onPointerMove: (e: PointerEvent) => {
          if (!inicio.current) return
          const mx = e.clientX - inicio.current.x
          const my = e.clientY - inicio.current.y
          if (!deslizando.current) {
            if (Math.abs(my) > FOLGA_DESLIZE && Math.abs(my) > Math.abs(mx)) {
              inicio.current = null
              return
            }
            if (Math.abs(mx) < FOLGA_DESLIZE) return
            deslizando.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
          }
          mover((mx < 0 && !aoConcluir) || (mx > 0 && !aoAdiar) ? 0 : mx)
        },
        onPointerUp: soltar,
        onPointerCancel: encerrar,
        onClickCapture: (e: { stopPropagation: () => void; preventDefault: () => void }) => {
          if (!deslizando.current) return
          deslizando.current = false
          e.stopPropagation()
          e.preventDefault()
        },
      }
    : {}
  const estado = dx <= -LIMITE_DESLIZE ? ' vai-concluir' : dx >= LIMITE_DESLIZE ? ' vai-adiar' : ''
  const props = {
    className: `${classe}${ativo ? ' desliza' : ''}${estado}`,
    style: dx ? { transform: `translateX(${dx}px)` } : undefined,
    ...eventos,
  }
  return comoItem ? <li {...props}>{children}</li> : <div {...props}>{children}</div>
}

/** Concluir fica no canto oposto ao título e com nome, para não ser tocado no lugar de abrir a tarefa. */
function Feito({ titulo, onClick }: Readonly<{ titulo: string; onClick: () => void }>) {
  return (
    <button type="button" className="mini-botao hoje-feito" aria-label={`Feito: ${titulo}`} onClick={onClick}>
      Feito
    </button>
  )
}

/** Os próximos sete dias, só leitura: compromissos, lembretes e prazos por dia. */
function Semana({ agora, semAgenda }: Readonly<{ agora: number; semAgenda: boolean }>) {
  const { passos } = useStore()
  const { eventos, lembretes } = useAgenda()
  // Agenda desligada em Ajustes: a semana mostra só os prazos das tarefas.
  const semana = useMemo(
    () => montarSemana({ passos, eventos: semAgenda ? [] : eventos, lembretes: semAgenda ? [] : lembretes }, agora),
    [passos, eventos, lembretes, semAgenda, agora],
  )
  return (
    <div className="semana-lista">
      {semana.map((d) => (
        <div key={d.dia}>
          <h3 className="rotulo">
            {nomeDoDia(d.dia) === 'Amanhã' ? `Amanhã · ${dataCurta(d.dia)}` : nomeDoDia(d.dia)}
          </h3>
          {d.itens.length ? (
            <ul className="hoje-lista">
              {d.itens.map((i, n) => (
                <li key={n} className={`hoje-linha${i.tipo === 'lembrete' ? '' : ' importante'}`}>
                  <span className="hoje-hora">{i.hora === null ? '' : hora(i.hora)}</span>
                  <span className="hoje-titulo">{i.titulo}</span>
                  {i.tipo !== 'evento' && <span className="hoje-dado">{i.tipo === 'prazo' ? 'prazo' : 'lembrete'}</span>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="vazio-texto">Livre</p>
          )}
        </div>
      ))}
    </div>
  )
}
