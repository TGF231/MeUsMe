import { useMemo, useState } from 'react'
import { Revisar } from '../components/Revisar'
import { ehUrgente, montarHoje, montarSemana, type ItemHoje } from '../hoje'
import { useAgora } from '../hooks'
import { useNavegacao } from '../navegacao'
import { useStore } from '../store'
import { useAgenda } from '../stores/agenda'
import { useConfig } from '../stores/config'
import { useFinancas } from '../stores/financas'
import { dataCurta, dataISO, hora, inicioDoDia, nomeDoDia, reais } from '../util'

/**
 * Hoje de relance (docs/superpowers/specs/2026-12-12-celular-hoje-design.md): o dia inteiro numa tela, sem abrir
 * cartões. Cada linha traz hora, título e um dado; o quadrado conclui, o título de uma tarefa abre o foco nela.
 */
export function Hoje() {
  const agora = useAgora(60_000)
  const desligados = useConfig((c) => c.modulosDesligados)
  const { passos, sessoes, concluirPasso } = useStore()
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
    if (i.tipo === 'passo') concluirPasso(i.id)
    else if (i.tipo === 'lembrete') agenda.concluirLembrete(i.id)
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
            <Linha item={dia.agora} onConcluir={concluir} onFocar={focar} />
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
              <Linha key={i.id} item={i} onConcluir={concluir} onFocar={focar} comoItem />
            ))}
          </ul>
        )}

        {dia.proximos.length > 0 && (
          <ul className="hoje-lista">
            {dia.proximos.map((i) => (
              <Linha key={i.id} item={i} onConcluir={concluir} onFocar={focar} comoItem />
            ))}
          </ul>
        )}

        {dia.vencendo.length > 0 && (
          <>
            <h3 className="rotulo">Vence hoje</h3>
            <ul className="hoje-lista">
              {dia.vencendo.map((f) => (
                <li key={f.id} className="hoje-linha">
                  <button type="button" className="hoje-check" aria-label={`Paguei ${f.nome}`} onClick={() => fin.pagarFixa(f.id)} />
                  <span className="hoje-titulo">{f.nome}</span>
                  <span className="hoje-dado">{reais(f.valor)}</span>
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
                <li key={p.id} className={`hoje-linha${ehUrgente(p, dataISO(agora)) ? ' importante' : ''}`}>
                  <button type="button" className="hoje-check" aria-label={`Concluir ${p.texto}`} onClick={() => concluirPasso(p.id)} />
                  <button type="button" className="hoje-titulo" onClick={() => focar(p.id)}>
                    {p.texto}
                  </button>
                  {(ehUrgente(p, dataISO(agora)) || p.revisar) && (
                    <span className="hoje-dado">{[ehUrgente(p, dataISO(agora)) && 'urgente', p.revisar && 'palpite'].filter(Boolean).join(' · ')}</span>
                  )}
                </li>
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
  onFocar,
  comoItem,
}: Readonly<{ item: ItemHoje; onConcluir: (i: ItemHoje) => void; onFocar: (id: string) => void; comoItem?: boolean }>) {
  const minutos = 'fim' in item ? Math.round((item.fim - item.inicio) / 60_000) : 0
  const dado =
    item.tipo === 'passo'
      ? [item.urgente && 'urgente', item.encaixado && 'encaixado', item.revisar && 'palpite', `${minutos} min`].filter(Boolean).join(' · ')
      : item.tipo === 'evento'
        ? `até ${hora(item.fim)}`
        : item.inicio < inicioDoDia()
          ? `desde ${dataCurta(dataISO(item.inicio))}`
          : ''
  const conteudo = (
    <>
      <span className="hoje-hora">{hora(item.inicio)}</span>
      {item.tipo === 'evento' ? (
        <span className={`hoje-marca tipo-${item.tipo}`} aria-label={MARCA[item.tipo]} />
      ) : (
        <button
          type="button"
          className="hoje-check"
          aria-label={`Concluir ${item.titulo}`}
          onClick={() => onConcluir(item)}
        />
      )}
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
      {dado && <span className="hoje-dado">{dado}</span>}
    </>
  )
  // Compromisso marcado e tarefa urgente se destacam; o resto fica mais quieto.
  const importante = item.tipo === 'evento' || (item.tipo === 'passo' && item.urgente)
  const classe = `hoje-linha tipo-${item.tipo}${item.tipo === 'passo' && item.encaixado && !item.urgente ? ' encaixado' : ''}${importante ? ' importante' : ''}`
  return comoItem ? <li className={classe}>{conteudo}</li> : <div className={classe}>{conteudo}</div>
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
