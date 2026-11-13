import { useRef, useState, type RefObject } from 'react'
import { BotaoVoz } from '../components/BotaoVoz'
import { Simbolo } from '../components/Icone'
import { Modal } from '../components/Modal'
import { LembreteForm } from '../components/LembreteForm'
import { GravarRecado, OuvirRecado } from '../components/Recado'
import { apagarComDesfazer } from '../desfazer'
import { useNavegacao } from '../navegacao'
import { ehAndroid } from '../nativo/plataforma'
import { NOTAS_PARA_FILTRAR, alternarItem, andamentoDaNota, blocos, continuarLista, desmarcarTudo, emTopicos, modeloDeAta, tirarFeitos, comMaiuscula, formatar, filtrarNotas, itensDaNota, ordenarNotas, restoDaNota, tituloDaNota, trechos, type Formato } from '../notas'
import { useStore } from '../store'
import { useAgenda } from '../stores/agenda'
import { useAvisos, useConfig } from '../stores/config'
import { useNotaAberta, useNotas } from '../stores/notas'
import { Botao } from '../tema/megui-react.mjs'
import type { Nota } from '../types'
import { dataISO } from '../util'

/** "13/11 às 09:00": dia e hora do lembrete, curtos o bastante para o rodapé do cartão. */
const quandoCurto = (ms: number) =>
  `${new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`

const relogio = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

function Trechos({ texto }: Readonly<{ texto: string }>) {
  return (
    <>
      {trechos(texto).map((t, i) => (t.forte ? <b key={i}>{t.texto}</b> : <span key={i}>{t.texto}</span>))}
    </>
  )
}

/** A nota formatada: título, lista, itens de marcar e parágrafo. Nada do texto vira HTML. */
function NotaLida({ texto, aoAlternar }: Readonly<{ texto: string; aoAlternar: (linha: number) => void }>) {
  return (
    <div className="nota-lida">
      {blocos(texto).map((b, i) => {
        // Marcar e desmarcar direto na leitura, sem abrir a edição: é o uso de lista de compras.
        if (b.tipo === 'marcar')
          return (
            <ul key={i} className="itens-marcar">
              {b.itens.map((item) => (
                <li key={item.linha}>
                  <label className={`check${item.feito ? ' feito' : ''}`}>
                    <input type="checkbox" checked={item.feito} onChange={() => aoAlternar(item.linha)} />
                    <span>
                      <Trechos texto={item.texto} />
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )
        if (b.tipo === 'lista')
          return (
            <ul key={i}>
              {b.itens.map((item, j) => (
                <li key={j}>
                  <Trechos texto={item} />
                </li>
              ))}
            </ul>
          )
        if (b.tipo === 'paragrafo')
          return (
            <p key={i}>
              <Trechos texto={b.texto} />
            </p>
          )
        // A janela já tem o título no topo: dentro da nota os títulos começam um nível abaixo.
        const Titulo = (['h2', 'h3', 'h4'] as const)[b.nivel - 1]
        return (
          <Titulo key={i}>
            <Trechos texto={b.texto} />
          </Titulo>
        )
      })}
    </div>
  )
}

const FORMATOS: [Formato, string][] = [
  ['titulo', 'Título'],
  ['lista', 'Lista'],
  ['marcar', 'Caixinha'],
  ['negrito', 'Negrito'],
]

/**
 * Botões de formatação acima do texto: no celular, # e ** são difíceis de achar no teclado. Aplicam no trecho
 * selecionado (ou na linha do cursor) e devolvem o foco ao campo, com a seleção no lugar certo.
 */
function BarraFormatar({ campo, texto, aoMudar }: Readonly<{ campo: RefObject<HTMLTextAreaElement | null>; texto: string; aoMudar: (t: string) => void }>) {
  const aplicar = (formato: Formato) => {
    const c = campo.current
    const r = formatar(texto, c?.selectionStart ?? texto.length, c?.selectionEnd ?? texto.length, formato)
    aoMudar(r.texto)
    setTimeout(() => {
      c?.focus()
      c?.setSelectionRange(r.inicio, r.fim)
    })
  }
  // Troca o texto todo e deixa o cursor no fim (tópicos e modelo de ata mexem na nota inteira).
  const trocarTudo = (novo: string) => {
    const c = campo.current
    aoMudar(novo)
    setTimeout(() => {
      c?.focus()
      c?.setSelectionRange(novo.length, novo.length)
    })
  }
  return (
    <div className="barra-formatar" role="toolbar" aria-label="Formatar o texto" aria-controls="nota-texto">
      {FORMATOS.map(([f, nome]) => (
        // Sem tirar o foco do campo ao tocar: a seleção continua lá para o botão usar.
        <button key={f} type="button" className="mini-botao" onMouseDown={(e) => e.preventDefault()} onClick={() => aplicar(f)}>
          {f === 'negrito' ? <b>{nome}</b> : nome}
        </button>
      ))}
      {/* Texto corrido (ditado, colado) vira título e tópicos, uma frase por item. */}
      <button type="button" className="mini-botao" onMouseDown={(e) => e.preventDefault()} onClick={() => trocarTudo(emTopicos(texto))} disabled={!texto.trim()}>
        Tópicos
      </button>
      {/* Ata: os encaminhamentos são caixinhas, que viram passos quando a nota vira projeto. */}
      <button
        type="button"
        className="mini-botao"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => trocarTudo([texto.trimEnd(), modeloDeAta(dataISO())].filter(Boolean).join('\n\n'))}
      >
        Ata
      </button>
    </div>
  )
}

/** O que nasceu da nota, se ainda existe: a tarefa (feita ou não), o projeto ou o lembrete. */
function useVirou(nota: Nota) {
  const passos = useStore((s) => s.passos)
  const projetos = useStore((s) => s.projetos)
  const lembretes = useAgenda((s) => s.lembretes)
  const v = nota.virou
  if (v?.tipo === 'lembrete') {
    const l = lembretes.find((x) => x.id === v.id)
    return l ? { tipo: 'lembrete' as const, quando: l.quando, feito: Boolean(l.concluido) } : null
  }
  if (v?.tipo === 'passo') {
    const p = passos.find((x) => x.id === v.id)
    return p ? { tipo: 'passo' as const, feito: Boolean(p.feitoEm) } : null
  }
  if (v?.tipo === 'projeto') {
    const p = projetos.find((x) => x.id === v.id)
    return p ? { tipo: 'projeto' as const, titulo: p.titulo } : null
  }
  return null
}

function NotaAberta({ nota, onFechar }: Readonly<{ nota: Nota; onFechar: () => void }>) {
  const { atualizar, remover } = useNotas()
  const projetos = useStore((s) => s.projetos)
  const abertos = projetos.filter((p) => !p.concluidoEm)
  const ir = useNavegacao((n) => n.ir)
  // Rascunho só existe depois que a pessoa mexe no texto. Até lá a nota aberta segue a loja: uma mudança que chega
  // pela sincronização aparece, e fechar sem editar não grava por cima dela uma cópia velha.
  const [rascunho, setTexto] = useState<string | null>(null)
  const texto = rascunho ?? nota.texto
  const campo = useRef<HTMLTextAreaElement>(null)
  // Nota só com o áudio abre escrevendo: falta o texto.
  const [editando, setEditando] = useState(!nota.texto)
  const [chegada, setChegada] = useState<string | null>(null)
  const [confirmando, setConfirmando] = useState(false)
  const [lembrando, setLembrando] = useState(false)
  const comAgenda = !useConfig((c) => c.modulosDesligados).includes('agenda')
  const titulo = tituloDaNota(texto) || 'Nota de voz'
  const anexada = abertos.some((p) => p.id === nota.projetoId) ? nota.projetoId! : ''
  const virou = useVirou(nota)

  const guardar = () => {
    if (rascunho !== null && rascunho.trim() !== nota.texto) atualizar(nota.id, { texto: rascunho.trim() })
  }
  // Mudança que grava na hora (marcar, tirar os feitos): vai para a loja, e a tela volta a seguir a loja.
  const gravarAgora = (novo: string) => {
    atualizar(nota.id, { texto: novo.trim() })
    setTexto(null)
  }
  const virarTarefa = () => {
    guardar()
    const id = useStore.getState().criarPasso(anexada || null, titulo, 2)
    const antes = nota.virou
    atualizar(nota.id, { virou: { tipo: 'passo', id } })
    // Dentro de um projeto o app chama de passo; solta, de tarefa.
    const projeto = abertos.find((p) => p.id === anexada)
    useAvisos.getState().mostrar(projeto ? 'Passo criado' : 'Tarefa criada', projeto ? `${titulo} · no projeto ${projeto.titulo}` : titulo, {
      acao: {
        rotulo: 'Desfazer',
        fazer: () => {
          useStore.getState().removerPasso(id)
          atualizar(nota.id, { virou: antes })
        },
      },
    })
    onFechar()
  }
  const virarProjeto = () => {
    guardar()
    const loja = useStore.getState()
    const id = loja.criarProjeto(titulo, (chegada ?? '').trim())
    // Cada item de lista da nota vira um passo, na ordem em que foi escrito.
    for (const item of itensDaNota(texto)) loja.criarPasso(id, item, 2)
    atualizar(nota.id, { projetoId: id, virou: { tipo: 'projeto', id } })
    onFechar()
    ir('projetos', id)
  }
  const apagar = () => {
    // Com áudio não há Desfazer (o áudio some junto): pede um segundo toque.
    if (nota.audio) remover(nota.id)
    else apagarComDesfazer(useNotas, 'notas', nota.id, titulo, () => remover(nota.id))
    onFechar()
  }

  return (
    <Modal
      titulo="Nota"
      onFechar={() => {
        guardar()
        onFechar()
      }}
    >
      <div className="form">
        {nota.audio && <OuvirRecado id={nota.id} segundos={nota.audio.segundos} de="nota" />}
        {editando ? (
          <>
            <label className="rotulo" htmlFor="nota-texto">
              Texto da nota
            </label>
            <BarraFormatar campo={campo} texto={texto} aoMudar={setTexto} />
            <div className="linha topo-alinhado">
              <textarea
                ref={campo}
                id="nota-texto"
                rows={8}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={(e) => {
                  // Enter numa lista continua a lista; com Shift, ou fora de lista, é a quebra normal.
                  if (e.key !== 'Enter' || e.shiftKey || e.currentTarget.selectionStart !== e.currentTarget.selectionEnd) return
                  const r = continuarLista(texto, e.currentTarget.selectionStart)
                  if (!r) return
                  e.preventDefault()
                  setTexto(r.texto)
                  const c = e.currentTarget
                  setTimeout(() => c.setSelectionRange(r.cursor, r.cursor))
                }}
              />
              {/* Ditar acrescenta no fim: é como a nota de voz ganha texto onde o aparelho não transcreve enquanto grava. */}
              <BotaoVoz
                onTexto={(falado) =>
                  setTexto((r) => {
                    const t = r ?? nota.texto
                    return [t.trimEnd(), falado].filter(Boolean).join(t.trim() ? '\n' : '')
                  })
                }
              />
            </div>
            <p className="motivo">
              Também dá para escrever: # vira título, - vira lista, - [ ] vira caixinha e **assim** fica em negrito. Tópicos põe um texto corrido em itens; Ata traz as seções de uma reunião.
              {nota.audio && ' Para passar o áudio para texto, ouça e dite pelo microfone.'}
            </p>
          </>
        ) : (
          <NotaLida
            texto={texto}
            aoAlternar={(linha) => {
              // Marcar na leitura grava na hora: ninguém espera ter de "guardar" um item riscado.
              gravarAgora(alternarItem(texto, linha))
            }}
          />
        )}
        {/* Ações da lista de marcar, juntas numa fileira logo abaixo dela. */}
        {!editando && andamentoDaNota(texto) && (
          <div className="linha">
            {(andamentoDaNota(texto)?.feitos ?? 0) > 0 && (
              <button
                type="button"
                className="discreto"
                onClick={() => {
                  const antes = texto
                  gravarAgora(tirarFeitos(texto))
                  useAvisos.getState().mostrar('Feitos tirados da nota', titulo, {
                    // Volta pela loja: a nota aberta (ou o cartão) acompanha.
                    acao: { rotulo: 'Desfazer', fazer: () => atualizar(nota.id, { texto: antes.trim() }) },
                  })
                }}
              >
                Tirar os feitos
              </button>
            )}
            <button
              type="button"
              className="discreto"
              onClick={() => {
                // Cópia nova, desmarcada; a original fica como está (o registro do que já foi feito).
                const id = useNotas.getState().criar(desmarcarTudo(texto), { origem: 'texto', ...(anexada && { projetoId: anexada }) })
                useNotaAberta.getState().abrir(id)
                useAvisos.getState().mostrar('Cópia criada', `${titulo}, com tudo desmarcado`, {
                  acao: { rotulo: 'Desfazer', fazer: () => useNotas.getState().remover(id) },
                })
              }}
            >
              Usar de novo
            </button>
          </div>
        )}
        <div className="linha">
          {editando ? (
            <Botao
              variante="acento"
              type="button"
              onClick={() => {
                guardar()
                // Guardado: a leitura volta a seguir a loja.
                setTexto(null)
                setEditando(false)
              }}
            >
              Guardar
            </Botao>
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditando(true)
                // Quem toca em Editar quer escrever: o cursor já vai para o fim do texto. setTimeout, e não
                // requestAnimationFrame: roda antes da regra do App que manda o foco ao conteúdo quando um botão some.
                setTimeout(() => {
                  const c = campo.current
                  c?.focus()
                  c?.setSelectionRange(c.value.length, c.value.length)
                })
              }}
            >
              Editar
            </button>
          )}
          {/* Texto que muda já diz o estado: sem aria-pressed, o leitor não ouve "Desafixar, pressionado". */}
          <button type="button" onClick={() => atualizar(nota.id, { fixada: !nota.fixada })}>
            {nota.fixada ? 'Desafixar' : 'Fixar no topo'}
          </button>
          {!editando && texto.trim() && (
            <button
              type="button"
              className="discreto"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(texto.trim())
                  .then(
                    () => useAvisos.getState().mostrar('Texto copiado', 'Cole onde quiser: mensagem, e-mail ou outro app.'),
                    () => useAvisos.getState().mostrar('Não deu para copiar', 'Abra a nota em Editar e copie pelo campo.'),
                  )
              }
            >
              Copiar texto
            </button>
          )}
          <button
            type="button"
            className="discreto"
            onClick={() => {
              const arquivar = !nota.arquivada
              // Arquivada não fica fixada: fixar é para o que está à vista.
              atualizar(nota.id, arquivar ? { arquivada: true, fixada: false } : { arquivada: false })
              onFechar()
              useAvisos.getState().mostrar(arquivar ? 'Nota arquivada' : 'Nota de volta às notas', titulo, {
                acao: { rotulo: 'Desfazer', fazer: () => atualizar(nota.id, { arquivada: nota.arquivada, fixada: nota.fixada }) },
              })
            }}
          >
            {nota.arquivada ? 'Desarquivar' : 'Arquivar'}
          </button>
        </div>

        <label className="rotulo" htmlFor="nota-projeto">
          Anexada ao projeto
        </label>
        <select id="nota-projeto" value={anexada} onChange={(e) => atualizar(nota.id, { projetoId: e.target.value || null })}>
          <option value="">Nenhum</option>
          {abertos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.titulo}
            </option>
          ))}
        </select>

        {virou && (
          <p className="motivo">
            <Simbolo c="✓" />
            Já virou{' '}
            {virou.tipo === 'passo'
              ? virou.feito
                ? 'tarefa, feita'
                : 'tarefa'
              : virou.tipo === 'lembrete'
                ? `lembrete para ${quandoCurto(virou.quando)}${virou.feito ? ', feito' : ''}`
                : `o projeto “${virou.titulo}”`}
            .{' '}
            {virou.tipo === 'projeto' && (
              <button
                type="button"
                className="mini-botao"
                onClick={() => {
                  onFechar()
                  ir('projetos', nota.virou!.id)
                }}
              >
                Abrir o projeto
              </button>
            )}
          </p>
        )}

        {lembrando ? (
          <div className="cartao">
            {/* O nome do lembrete é o título da nota; o resto dela vai como nota do lembrete. */}
            <LembreteForm
              inicial={titulo}
              notaInicial={restoDaNota(texto).slice(0, 500)}
              onCriado={(id) => {
                guardar()
                atualizar(nota.id, { virou: { tipo: 'lembrete', id } })
              }}
              onPronto={() => setLembrando(false)}
              onCancelar={() => setLembrando(false)}
            />
          </div>
        ) : chegada === null ? (
          <div className="linha">
            <button type="button" onClick={virarTarefa} disabled={!texto.trim()}>
              Virar tarefa
            </button>
            <button type="button" onClick={() => setChegada('')} disabled={!texto.trim()}>
              Virar projeto
            </button>
            {comAgenda && (
              <button type="button" onClick={() => setLembrando(true)} disabled={!texto.trim()}>
                Virar lembrete
              </button>
            )}
          </div>
        ) : (
          <>
            <label className="rotulo" htmlFor="nota-chegada">
              Como saber que o projeto “{titulo}” terminou?
            </label>
            <input id="nota-chegada" value={chegada} onChange={(e) => setChegada(e.target.value)} placeholder="Ex.: proposta enviada ao cliente" />
            {itensDaNota(texto).length > 0 && (
              <p className="motivo">
                {andamentoDaNota(texto)
                  ? itensDaNota(texto).length === 1
                    ? 'A caixinha que falta vira o primeiro passo.'
                    : `As ${itensDaNota(texto).length} caixinhas que faltam viram passos, na mesma ordem.`
                  : itensDaNota(texto).length === 1
                    ? 'O item da lista vira o primeiro passo.'
                    : `Os ${itensDaNota(texto).length} itens da lista viram passos, na mesma ordem.`}
              </p>
            )}
            <div className="linha">
              <button type="button" onClick={virarProjeto} disabled={!chegada.trim()}>
                Criar projeto
              </button>
              <button type="button" className="discreto" onClick={() => setChegada(null)}>
                Cancelar
              </button>
            </div>
          </>
        )}

        {nota.audio && !confirmando ? (
          <button type="button" className="discreto" onClick={() => setConfirmando(true)}>
            Apagar
          </button>
        ) : (
          <button type="button" className="discreto" onClick={apagar}>
            {nota.audio ? 'Apagar a nota e o áudio (não dá para desfazer)' : 'Apagar'}
          </button>
        )}
      </div>
    </Modal>
  )
}

/** O miolo do cartão: ☐ e ☑ ficam à vista, mas o leitor de tela ouve "a fazer" e "feito", não "caixa de votação". */
function CorpoDoCartao({ texto }: Readonly<{ texto: string }>) {
  return (
    <>
      {texto.split('\n').map((linha, i) => {
        const marca = /^([☐☑]) (.*)$/.exec(linha)
        return (
          <span key={i}>
            {i > 0 && '\n'}
            {marca ? (
              <>
                <span aria-hidden="true">{marca[1]} </span>
                <span className="so-leitor">{marca[1] === '☑' ? 'feito: ' : 'a fazer: '}</span>
                {marca[2]}
              </>
            ) : (
              linha
            )}
          </span>
        )
      })}
    </>
  )
}

/** Cartão quadrado com o canto dobrado: o nome em cima, o miolo no meio e, embaixo, o que a nota tem de especial. */
function Cartao({ nota, projeto, onAbrir }: Readonly<{ nota: Nota; projeto?: string; onAbrir: () => void }>) {
  const virou = useVirou(nota)
  const andamento = andamentoDaNota(nota.texto)
  const rodape = [
    nota.fixada && 'fixada',
    andamento && (andamento.feitos === andamento.total ? 'tudo feito' : `${andamento.feitos} de ${andamento.total} feitos`),
    nota.audio && `áudio de ${relogio(nota.audio.segundos)}`,
    virou && { passo: 'virou tarefa', projeto: 'virou projeto', lembrete: `lembrete ${quandoCurto(virou.tipo === 'lembrete' ? virou.quando : 0)}` }[virou.tipo],
    projeto,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <li>
      <button type="button" className={`nota${nota.fixada ? ' fixada' : ''}`} onClick={onAbrir}>
        <span className="nota-titulo">{tituloDaNota(nota.texto) || 'Nota de voz'}</span>
        <span className="nota-corpo">
          <CorpoDoCartao texto={restoDaNota(nota.texto)} />
        </span>
        {rodape && <span className="nota-rodape">{rodape}</span>}
      </button>
    </li>
  )
}

export function Notas() {
  const { notas, criar } = useNotas()
  const projetos = useStore((s) => s.projetos)
  const { id: aberta, abrir } = useNotaAberta()
  const [texto, setTexto] = useState('')
  const [filtro, setFiltro] = useState('')
  const [pedidoArquivadas, setVerArquivadas] = useState(false)
  const arquivadas = notas.filter((n) => n.arquivada)
  // Sem nenhuma arquivada, a vista delas não tem o que mostrar: volta para as notas.
  const verArquivadas = pedidoArquivadas && arquivadas.length > 0
  const lista = verArquivadas ? arquivadas : notas.filter((n) => !n.arquivada)
  const nomeDoProjeto = new Map(projetos.filter((p) => !p.concluidoEm).map((p) => [p.id, p.titulo]))
  const notaAberta = notas.find((n) => n.id === aberta)
  // Com poucas notas o filtro some; o que estava escrito nele deixa de valer.
  const termo = lista.length >= NOTAS_PARA_FILTRAR ? filtro : ''
  const visiveis = filtrarNotas(ordenarNotas(lista), termo, (n) => (n.projetoId ? nomeDoProjeto.get(n.projetoId) : undefined))

  return (
    <section className="tela">
      <form
        className="cartao form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!texto.trim()) return
          criar(comMaiuscula(texto))
          setTexto('')
        }}
      >
        <label className="rotulo" htmlFor="nova-nota">
          Nova nota
        </label>
        <div className="linha">
          <input id="nova-nota" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: senha do wi-fi da sala 3" />
          {/* Falou, guardou: o ditado vira nota na hora, junto do que já estava escrito. */}
          <BotaoVoz
            onTexto={(falado) => {
              criar(comMaiuscula([texto.trim(), falado].filter(Boolean).join(' ')), { origem: 'ditado' })
              setTexto('')
            }}
          />
        </div>
        <div className="linha">
          <Botao variante="acento" type="submit">
            Guardar nota
          </Botao>
          <GravarRecado
            rotulo="Gravar nota de voz"
            transcrever
            aoGravar={(id, segundos, falado) => {
              criar(comMaiuscula(falado ?? ''), { id, origem: 'audio', audio: { segundos } })
              // Sem transcrição neste aparelho: abre a nota para ouvir e escrever o texto.
              if (!falado) abrir(id)
            }}
          />
        </div>
      </form>

      {verArquivadas && <h2>Notas arquivadas</h2>}
      {lista.length === 0 ? (
        <p className="motivo">
          {arquivadas.length > 0 ? 'Nenhuma nota à vista: as outras estão arquivadas.' : 'Nenhuma nota ainda.'} Escreva acima, ou comece uma captura com “nota” ou “anotação”: ela vem direto para cá.
          {!ehAndroid() && ' No teclado, Ctrl+Espaço aqui (ou Ctrl+Shift+Espaço em qualquer aba) abre a captura já como nota.'}
        </p>
      ) : (
        <>
          {lista.length >= NOTAS_PARA_FILTRAR && (
            <div className="filtro-notas">
              <label className="so-leitor" htmlFor="filtro-notas">
                Filtrar notas
              </label>
              <input id="filtro-notas" type="search" value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Filtrar notas" />
            </div>
          )}
          {visiveis.length === 0 ? (
            <p className="motivo" role="status">
              Nenhuma nota com “{filtro.trim()}”.{' '}
              <button type="button" className="mini-botao" onClick={() => setFiltro('')}>
                Limpar o filtro
              </button>
            </p>
          ) : (
            <ul className="notas" aria-label={(verArquivadas ? 'Notas arquivadas' : 'Notas') + (termo.trim() ? ` com “${termo.trim()}”` : '')}>
              {visiveis.map((n) => (
                <Cartao key={n.id} nota={n} projeto={n.projetoId ? nomeDoProjeto.get(n.projetoId) : undefined} onAbrir={() => abrir(n.id)} />
              ))}
            </ul>
          )}
        </>
      )}

      {arquivadas.length > 0 && (
        <button type="button" className="discreto" onClick={() => setVerArquivadas(!verArquivadas)}>
          {verArquivadas ? 'Voltar às notas' : `Ver arquivadas (${arquivadas.length})`}
        </button>
      )}

      {notaAberta && <NotaAberta key={notaAberta.id} nota={notaAberta} onFechar={() => abrir(null)} />}
    </section>
  )
}
