import { App as AppNativo } from '@capacitor/app'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { proximoTamanho } from './acessibilidade'
import { useAgendador } from './agendador'
import { useJanelaModal } from './hooks'
import { Icone } from './components/Icone'
import { Introducao } from './components/Introducao'
import { LimiteDeErro } from './components/LimiteDeErro'
import { useGravacao } from './armazenamento'
import { usoDoArmazenamento } from './erros'
import { comecarAgora, organizar } from './motor/executar'
import { EXEMPLOS_DE_CAMPO } from './motor/tutorial'
import { lerEntrada } from './entrada'
import { ABA_DA_TELA, useNavegacao, type Aba } from './navegacao'
import { Captura, processarCapturas } from './nativo/captura'
import { manterNotificacoesAgendadas } from './nativo/lembretesNativos'
import { manterWidget } from './nativo/widget'
import { manterBackupAutomatico } from './nativo/backupAutomatico'
import { ehAndroid, ehDesktop, ehNativo } from './nativo/plataforma'
import { Agora, Planejar } from './screens/Agora'
import { Hoje } from './screens/Hoje'
import { useStore } from './store'
import { useNotas } from './stores/notas'
import { comMaiuscula } from './notas'
import { AVISO_MS, useAvisos, useConfig } from './stores/config'
import { useSincronizacao } from './sync/motor'
import { BotaoVoz } from './components/BotaoVoz'
import { Busca } from './components/Busca'
import { OQueMudou } from './components/OQueMudou'
import { novidadesPendentes } from './novidades'
import { AcaoPrimaria, BarraTitulo, Botao, Dialogo, FaixaAbas, Janela, Rodape } from './tema/megui-react.mjs'
import { useJanela } from './janela'

/*
 * Telas carregadas sob demanda: o app abre em Próximo passo (Agora) e Planejar, que vêm no pacote principal; as
 * outras chegam em pedaços próprios, e o primeiro desenho fica mais rápido em celular simples. Depois que a
 * primeira tela aparece, todas são pré-carregadas no tempo livre (precarregarTelas), então trocar de aba não espera.
 * Sem internet nada muda: o service worker do PWA já guarda todos os pedaços.
 */
const carregarAgenda = () => import('./screens/Agenda')
const carregarAjustes = () => import('./screens/Ajustes')
const carregarCaixa = () => import('./screens/Caixa')
const carregarFinancas = () => import('./screens/Financas')
const carregarHistorico = () => import('./screens/Historico')
const carregarNotas = () => import('./screens/Notas')
const carregarProjetos = () => import('./screens/Projetos')
const carregarTarefas = () => import('./screens/Tarefas')
const Agenda = lazy(() => carregarAgenda().then((m) => ({ default: m.Agenda })))
const Ajustes = lazy(() => carregarAjustes().then((m) => ({ default: m.Ajustes })))
const Caixa = lazy(() => carregarCaixa().then((m) => ({ default: m.Caixa })))
const Tudo = lazy(() => import('./screens/Tudo').then((m) => ({ default: m.Tudo })))
const Trocar = lazy(() => import('./components/Trocar').then((m) => ({ default: m.Trocar })))
const Financas = lazy(() => carregarFinancas().then((m) => ({ default: m.Financas })))
const Historico = lazy(() => carregarHistorico().then((m) => ({ default: m.Historico })))
const Notas = lazy(() => carregarNotas().then((m) => ({ default: m.Notas })))
const Projetos = lazy(() => carregarProjetos().then((m) => ({ default: m.Projetos })))
const Tarefas = lazy(() => carregarTarefas().then((m) => ({ default: m.Tarefas })))
const Rotinas = lazy(() => carregarTarefas().then((m) => ({ default: m.Rotinas })))

function precarregarTelas() {
  const todas = [carregarAgenda, carregarAjustes, carregarCaixa, carregarFinancas, carregarHistorico, carregarNotas, carregarProjetos, carregarTarefas]
  const carregar = () => todas.forEach((c) => void c().catch(() => {}))
  if ('requestIdleCallback' in window) window.requestIdleCallback(carregar, { timeout: 4000 })
  else setTimeout(carregar, 1500)
}
import { useStatusSync, type StatusSync } from './sync/motor'

/** Nome de cada tela, para o título da janela e o anúncio do leitor de tela. */
const NOMES: Record<Aba, string> = {
  hoje: 'Hoje',
  tudo: 'Tudo',
  agora: 'Foco',
  planejar: 'Planejar o dia',
  caixa: 'Revisar',
  financas: 'Finanças',
  agenda: 'Agenda',
  projetos: 'Projetos',
  tarefas: 'Tarefas',
  rotinas: 'Rotinas',
  notas: 'Notas',
  historico: 'Histórico',
  ajustes: 'Ajustes',
}

// Quatro abas (docs/superpowers/specs/2026-12-12-celular-hoje-design.md): o dia de relance, as notas, o dinheiro e o resto.
const ABAS: { id: 'hoje' | 'notas' | 'financas' | 'tudo'; nome: string }[] = [
  { id: 'hoje', nome: 'Hoje' },
  { id: 'notas', nome: 'Notas' },
  { id: 'financas', nome: 'Dinheiro' },
  { id: 'tudo', nome: 'Tudo' },
]

/** Links de entrada já tratados: o mesmo compartilhamento não entra duas vezes na Caixa. */
const recebidas = new Set<string>()

/** Abas do menu sem as seções desligadas em Ajustes (D14). */
const abasVisiveis = (desligados: Aba[]) => ABAS.filter((a) => !desligados.includes(a.id))

/** O corpo do aviso com o trecho que disparou a regra em negrito. */
function ComDestaque({ texto, destaque }: Readonly<{ texto: string; destaque?: string }>) {
  const i = destaque ? texto.indexOf(destaque) : -1
  if (!destaque || i < 0) return <>{texto}</>
  return (
    <>
      {texto.slice(0, i)}
      <b>{destaque}</b>
      {texto.slice(i + destaque.length)}
    </>
  )
}

type Aviso = ReturnType<typeof useAvisos.getState>['avisos'][number]

/**
 * Um aviso sai sozinho depois de AVISO_MS, menos enquanto está em uso (mouse em cima ou foco dentro, para dar tempo
 * de ler e alcançar o Desfazer) ou com "Avisos ficam até eu fechar" ligado em Ajustes → Acessibilidade.
 */
function UmAviso({ aviso: a, fechar }: Readonly<{ aviso: Aviso; fechar: (id: number) => void }>) {
  const ficam = useConfig((c) => c.avisosFicam)
  const [emUso, setEmUso] = useState({ mouse: false, foco: false })
  const contando = !ficam && !emUso.mouse && !emUso.foco
  useEffect(() => {
    if (!contando) return
    const t = setTimeout(() => fechar(a.id), AVISO_MS)
    return () => clearTimeout(t)
  }, [contando, a.id, fechar])

  return (
    <div
      className="aviso"
      onPointerEnter={() => setEmUso((u) => ({ ...u, mouse: true }))}
      onPointerLeave={() => setEmUso((u) => ({ ...u, mouse: false }))}
      onFocus={() => setEmUso((u) => ({ ...u, foco: true }))}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setEmUso((u) => ({ ...u, foco: false }))}
    >
      <span>
        <b>{a.titulo}</b>
        <br />
        <span className="aviso-corpo">
          <ComDestaque texto={a.corpo} destaque={a.destaque} />
        </span>
        {a.acao && (
          <>
            <br />
            <button
              className="mini-botao"
              onClick={() => {
                a.acao!.fazer()
                fechar(a.id)
              }}
            >
              {a.acao.rotulo}
            </button>
          </>
        )}
      </span>
      <button className="discreto" onClick={() => fechar(a.id)} aria-label="Fechar aviso">
        ×
      </button>
    </div>
  )
}

function Avisos() {
  const { avisos, fechar } = useAvisos()
  if (avisos.length === 0) return null
  return (
    <div className="avisos" role="status" aria-live="polite">
      {avisos.map((a) => (
        <UmAviso key={a.id} aviso={a} fechar={fechar} />
      ))}
    </div>
  )
}

/** Ctrl+Z fora de um campo de texto: desfaz o que o aviso mais recente anunciou (a captura, um apagar), sem caçar o botão. */
function desfazerUltimoAviso(e: KeyboardEvent) {
  const alvo = e.target instanceof Element ? e.target : null
  if (!e.ctrlKey || e.key.toLowerCase() !== 'z' || alvo?.closest('input, textarea, select, [contenteditable]')) return
  const { avisos, fechar } = useAvisos.getState()
  const ultimo = avisos.findLast((a) => a.desfazer || a.acao?.rotulo === 'Desfazer')
  if (!ultimo) return
  e.preventDefault()
  ;(ultimo.desfazer ?? ultimo.acao!.fazer)()
  fechar(ultimo.id)
}

/** Guarda o texto como nota, sem passar pelo motor, e avisa com Desfazer (captura aberta pelo atalho "Nota por voz"). */
function guardarNota(texto: string, falado: boolean) {
  const t = comMaiuscula(texto)
  if (!t) return
  const id = useNotas.getState().criar(t, { origem: falado ? 'ditado' : 'texto' })
  useAvisos.getState().mostrar('Nota guardada', t.length > 80 ? `${t.slice(0, 80)}…` : t, {
    acao: { rotulo: 'Desfazer', fazer: () => useNotas.getState().remover(id) },
  })
}

/** Tempo em que o texto falado fica à vista antes de ser guardado sozinho, no celular. */
const ESPERA_DO_FALADO_MS = 1500
/** Celular ou tablet: no app nativo sempre; no navegador, quando o apontador principal é o dedo. */
const ehToque = () => ehNativo() || (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches)

function CapturaRapida({ onFechar, comVoz = false, nota = false }: { onFechar: () => void; comVoz?: boolean; nota?: boolean }) {
  const [texto, setTexto] = useState('')
  const [exemplo] = useState(() => EXEMPLOS_DE_CAMPO[Math.floor(Math.random() * EXEMPLOS_DE_CAMPO.length)])
  const janela = useJanelaModal()
  const campo = useRef<HTMLInputElement>(null)
  // Celular (toque): o que foi falado aparece no campo e é guardado sozinho logo depois; dá para cancelar e corrigir.
  const [guardando, setGuardando] = useState<string | null>(null)
  const espera = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => clearTimeout(espera.current ?? undefined), [])
  const guardarFalado = (junto: string, porVoz: boolean) => {
    if (nota) guardarNota(junto, porVoz)
    else void organizar(junto, porVoz)
    onFechar()
  }
  // O ✕ do Dialogo vem antes no foco; quem abre a captura quer escrever, então o campo leva o foco (depois do showModal).
  useEffect(() => campo.current?.focus(), [])

  return (
    <dialog
      ref={janela}
      className="fundo"
      aria-label="Captura rápida"
      onCancel={(e) => {
        e.preventDefault()
        onFechar()
      }}
    >
      <Dialogo
        titulo={nota ? 'Nova nota' : 'Captura rápida'}
        role="none"
        aria-modal={undefined}
        aria-label={undefined}
        className="modal-megui"
        largura="100%"
        aoFechar={onFechar}
      >
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            if (nota) guardarNota(texto, false)
            else void organizar(texto)
            onFechar()
          }}
        >
          <label className="rotulo" htmlFor="captura-rapida">
            {nota ? 'O que anotar?' : 'O que está na sua cabeça?'}
          </label>
          <div className="linha">
            {/* O aria-label repete o rótulo: sem ele, a WebView do Android entrega ao TalkBack só o exemplo como dica. */}
            <input
              ref={campo}
              id="captura-rapida"
              value={texto}
              onChange={(e) => {
                // Mexer no texto enquanto espera cancela o guardar sozinho: vale o que a pessoa corrigiu.
                if (guardando) {
                  clearTimeout(espera.current ?? undefined)
                  setGuardando(null)
                }
                setTexto(e.target.value)
              }}
              placeholder={nota ? 'Ex.: senha do wi-fi da sala 3' : `Ex.: ${exemplo}`}
              aria-label={nota ? 'O que anotar?' : 'O que está na sua cabeça?'}
            />
            {/*
              O que foi falado entra no campo. No celular é guardado sozinho logo depois (falou, guardou), com o texto à
              vista e um Cancelar para corrigir; no computador fica no campo esperando o Guardar. O atalho "Capturar por
              voz" (sem tela na mão) guarda direto.
            */}
            <BotaoVoz
              iniciar={comVoz}
              onTexto={(falado) => {
                const junto = [texto.trim(), falado].filter(Boolean).join(' ')
                if (comVoz) return guardarFalado(junto, true)
                setTexto(junto)
                if (!ehToque()) return campo.current?.focus()
                setGuardando(junto)
                espera.current = setTimeout(() => guardarFalado(junto, true), ESPERA_DO_FALADO_MS)
              }}
            />
          </div>
          {guardando && (
            <p className="motivo aviso-voz ouvindo" role="status">
              <span>Guardando “{guardando}”…</span>{' '}
              <button
                type="button"
                className="mini-botao"
                onClick={() => {
                  clearTimeout(espera.current ?? undefined)
                  setGuardando(null)
                  campo.current?.focus()
                }}
              >
                Cancelar
              </button>
            </p>
          )}
          <div className="linha captura-acoes">
            <Botao variante="acento" type="submit">
              Guardar
            </Botao>
            {/* Urgente: vira tarefa e o foco abre nela agora; classificar fica para Revisar. */}
            {!nota && (
              <Botao
                type="button"
                disabled={!texto.trim()}
                onClick={() => {
                  void comecarAgora(texto)
                  onFechar()
                }}
              >
                Começar agora
              </Botao>
            )}
          </div>
        </form>
      </Dialogo>
      {/* Tocar fora fecha: um botão de verdade cobrindo o fundo, como no tutorial (ComoEscrever). */}
      <button type="button" className="fundo-fechar" aria-label="Fechar a captura rápida" onClick={onFechar} />
    </dialog>
  )
}

/** Estado da sincronização em uma frase, para o rodapé da janela de computador. */
function estadoDaSincronizacao(s: StatusSync): { estado: string; situacao: 'ok' | 'aviso' | 'erro' | 'info' | 'neutro' } {
  if (s.situacao === 'sincronizando') return { estado: 'Sincronizando', situacao: 'info' }
  if (s.situacao === 'erro') return { estado: 'Sincronização com erro', situacao: 'erro' }
  if (s.situacao === 'sem-login') return { estado: 'Sincronização sem login', situacao: 'aviso' }
  if (s.situacao === 'ociosa' && s.ultima)
    return { estado: `Sincronizado às ${new Date(s.ultima).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`, situacao: 'ok' }
  return { estado: 'Salvo neste aparelho', situacao: 'ok' }
}

export default function App() {
  const aba = useNavegacao((n) => n.aba)
  const setAba = useNavegacao((n) => n.ir)
  const trocando = useNavegacao((n) => n.trocando)
  const emFoco = useStore((s) => s.sessoes.some((x) => !x.fim))
  const introducaoVista = useConfig((c) => c.introducaoVista)
  const desligados = useConfig((c) => c.modulosDesligados)
  const abas = abasVisiveis(desligados)
  const [capturando, setCapturando] = useState(false)
  const [comVoz, setComVoz] = useState(false)
  // A captura aberta pelo atalho "Nota por voz" guarda nota.
  const [paraNota, setParaNota] = useState(false)
  // Texto com que a busca abre (o que já foi digitado na barra de título); false: fechada.
  const [buscando, setBuscando] = useState<string | false>(false)
  // Remonta o campo da barra de título quando a busca fecha, para ele voltar vazio.
  const [buscas, setBuscas] = useState(0)
  const janela = useJanela()
  const sync = useStatusSync()
  // "O que mudou" uma vez por versão (D16); sem novidades, só anota a versão vista.
  const [novidades, setNovidades] = useState(() => {
    const c = useConfig.getState()
    return introducaoVista && novidadesPendentes(c.versaoVista, c.introducaoVista, __VERSAO__).length > 0
  })
  useEffect(() => {
    if (introducaoVista && !novidades && useConfig.getState().versaoVista !== __VERSAO__) useConfig.getState().ajustar({ versaoVista: __VERSAO__ })
  }, [introducaoVista, novidades])
  // O que o app guardou por palpite e ainda não foi trocado nem confirmado (Revisar).
  const naCaixa = useStore((s) => s.capturas.length + s.passos.filter((p) => p.revisar && !p.feitoEm).length)
  useAgendador()
  useSincronizacao()
  // Primeira tela desenhada: as outras vêm no tempo livre, para a troca de aba não esperar.
  useEffect(precarregarTelas, [])
  // Telas pedem a captura rápida (o estado vazio de Próximo passo) com o evento meusme:capturar.
  useEffect(() => {
    const abrir = () => setCapturando(true)
    window.addEventListener('meusme:capturar', abrir)
    return () => window.removeEventListener('meusme:capturar', abrir)
  }, [])

  // Ctrl+Espaço abre a captura rápida (com Shift, ou na aba Notas, já como nota); Ctrl+Z desfaz o que o motor acabou de criar.
  useEffect(() => {
    const atalho = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.code === 'Space') {
        e.preventDefault()
        setParaNota((e.shiftKey || useNavegacao.getState().aba === 'notas') && !useConfig.getState().modulosDesligados.includes('notas'))
        setCapturando(true)
      } else if (e.ctrlKey && e.code === 'KeyK') {
        // Ctrl+K: buscar em tudo (V07).
        e.preventDefault()
        setBuscando('')
      } else if (ehDesktop() && e.ctrlKey && ['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract', 'Digit0', 'Numpad0'].includes(e.code)) {
        // App Windows: o zoom do WebView vem desligado, então Ctrl + / Ctrl − / Ctrl 0 mudam o tamanho do texto do app.
        e.preventDefault()
        const { tamanhoTexto, ajustar } = useConfig.getState()
        const mais = e.code === 'Equal' || e.code === 'NumpadAdd'
        ajustar({ tamanhoTexto: e.code.endsWith('0') ? 1 : proximoTamanho(tamanhoTexto, mais ? 1 : -1) })
      } else if (e.altKey && !e.ctrlKey && /^Digit[1-7]$/.test(e.code)) {
        // Alt+1 a Alt+7: as seções visíveis, na ordem da navegação, sem passar por todas com Tab.
        e.preventDefault()
        const n = Number(e.code.slice(-1))
        const visiveis = abasVisiveis(useConfig.getState().modulosDesligados)
        if (n <= visiveis.length + 1) useNavegacao.getState().ir(n <= visiveis.length ? visiveis[n - 1].id : 'ajustes')
      } else desfazerUltimoAviso(e)
    }
    window.addEventListener('keydown', atalho)
    return () => window.removeEventListener('keydown', atalho)
  }, [])

  // Botão que some ao ser usado ("Já fiz", "Apagar", uma captura processada): o navegador joga o foco para o começo
  // da página e o leitor de tela recomeça do topo. Aqui o foco vai para o conteúdo, onde a pessoa estava.
  useEffect(() => {
    const aoClicar = (e: MouseEvent) => {
      const alvo = e.target instanceof Element ? e.target.closest('button, a') : null
      if (!alvo) return
      setTimeout(() => {
        if (!alvo.isConnected && (document.activeElement === document.body || !document.activeElement))
          document.getElementById('conteudo')?.focus({ preventScroll: true })
      })
    }
    document.addEventListener('click', aoClicar)
    return () => document.removeEventListener('click', aoClicar)
  }, [])

  // Armazenamento quase cheio: gravações começariam a falhar sem aviso.
  useEffect(() => {
    if (usoDoArmazenamento() > 0.8)
      useAvisos.getState().mostrar('Espaço quase cheio', 'Exporte um backup em Ajustes. Veja o uso em Ajustes → Sobre o MeUsMe.')
  }, [])
  // Gravação que falhou (espaço cheio ou armazenamento bloqueado): o que mudou ainda não está salvo neste aparelho.
  useEffect(
    () =>
      useGravacao.subscribe((g, antes) => {
        if (g.falhou && !antes.falhou)
          useAvisos
            .getState()
            .mostrar('Não foi possível salvar', 'O espaço deste aparelho acabou ou está bloqueado. Exporte um backup em Ajustes antes de fechar o app.', {
              acao: { rotulo: 'Abrir Ajustes', fazer: () => useNavegacao.getState().ir('ajustes') },
            })
      }),
    [],
  )

  // Android: agenda notificações, processa capturas e trata o botão voltar.
  useEffect(() => manterNotificacoesAgendadas(), [])
  useEffect(() => manterWidget(), [])
  useEffect(() => manterBackupAutomatico(), [])
  useEffect(() => {
    if (!ehAndroid()) return
    void processarCapturas()
    const ouvintes = [
      Captura.addListener('captura', () => void processarCapturas()),
      AppNativo.addListener('resume', () => void processarCapturas()),
    ]
    return () => ouvintes.forEach((o) => void o.then((h) => h.remove()))
  }, [])
  // Compartilhar e o atalho "Capturar por voz" (Android) e o compartilhar do app instalado na web chegam como link.
  useEffect(() => {
    const receber = (url?: string | null) => {
      const e = url && !recebidas.has(url) ? lerEntrada(url) : null
      if (!e || !url) return
      recebidas.add(url)
      if (e.texto) {
        void organizar(e.texto)
      }
      if (e.voz || e.abrir) {
        setComVoz(Boolean(e.voz))
        setParaNota(Boolean(e.nota) && !useConfig.getState().modulosDesligados.includes('notas'))
        setCapturando(true)
      }
    }
    if (!ehNativo()) {
      const url = location.href
      if (lerEntrada(url)) history.replaceState(null, '', location.pathname)
      receber(url)
      return
    }
    void AppNativo.getLaunchUrl().then((r) => receber(r?.url))
    const ouvinte = AppNativo.addListener('appUrlOpen', (r) => receber(r.url))
    return () => void ouvinte.then((h) => h.remove())
  }, [])

  const estado = useRef({ aba, capturando })
  useEffect(() => {
    estado.current = { aba, capturando }
  })
  useEffect(() => {
    if (!ehNativo()) return
    const ouvinte = AppNativo.addListener('backButton', () => {
      const { aba, capturando } = estado.current
      if (capturando) setCapturando(false)
      // Voltar sai da tela de dentro (Agenda, Projetos, o foco) para a da aba, e dali para Hoje.
      else if (ABA_DA_TELA[aba] !== aba) useNavegacao.getState().ir(ABA_DA_TELA[aba])
      else if (aba !== 'hoje') useNavegacao.getState().ir('hoje')
      else void AppNativo.minimizeApp()
    })
    return () => void ouvinte.then((h) => h.remove())
  }, [])

  // Seção desligada enquanto estava aberta (aqui ou em outro aparelho, pela sincronização): volta para Hoje.
  useEffect(() => {
    if (desligados.includes(aba)) setAba('hoje')
  }, [aba, desligados, setAba])

  // O foco existe enquanto uma tarefa está em andamento: concluída ou pausada, volta para Hoje, no celular e no
  // computador, para a tela inicial ser sempre a mesma.
  useEffect(() => {
    if (aba === 'agora' && !emFoco) setAba('hoje')
  }, [aba, emFoco, setAba])

  // Botão + e "Capturar": na aba Notas, quem toca quer anotar, então a captura já abre como nota.
  const abrirCaptura = () => {
    setParaNota(aba === 'notas')
    setCapturando(true)
  }
  const capturaRotulo = aba === 'notas' ? 'Nova nota' : 'Captura rápida'

  const nomeDaAba = NOMES[aba]
  // A aba que acende na faixa: o foco acende Hoje; Agenda e Projetos acendem Tudo.
  const abaAcesa = ABA_DA_TELA[aba]
  // Atalhos de teclado só fazem sentido (e só são anunciados) fora do celular.
  const teclado = !ehAndroid()

  // Ao trocar de seção, o título da janela diz onde se está e o foco vai para o título da seção: o leitor de tela
  // lê o lugar novo (sem isso o foco fica no botão da aba e nada é anunciado) e o Tab segue a partir dali.
  const titulo = useRef<HTMLHeadingElement>(null)
  const primeiraVez = useRef(true)
  const manterFoco = useRef(false)
  useEffect(() => {
    document.title = aba === 'hoje' ? 'MeUsMe' : `${nomeDaAba} · MeUsMe`
    if (primeiraVez.current) primeiraVez.current = false
    else if (manterFoco.current) document.querySelector<HTMLElement>('.secoes [aria-selected="true"]')?.focus()
    else titulo.current?.focus({ preventScroll: true })
    manterFoco.current = false
  }, [aba, nomeDaAba])

  const telas = (
    <>
      {!introducaoVista ? (
        <Introducao />
      ) : (
        <>
          {/*
            Um limite de erro por tela: um defeito numa tela troca só ela pelo aviso, e o resto do app (abas, captura,
            menu) continua funcionando. A chave é a aba, então trocar de aba limpa o erro.
          */}
          <LimiteDeErro key={aba}>
            {aba === 'hoje' && <Hoje />}
            {aba === 'agora' && <Agora />}
            {aba === 'planejar' && <Planejar />}
            {/* Enquanto o pedaço chega (só na primeira vez, e raro com a pré-carga), a área fica vazia, sem piscar texto. */}
            <Suspense fallback={<section className="tela" aria-busy="true" />}>
              {aba === 'agenda' && <Agenda />}
              {aba === 'caixa' && <Caixa />}
              {aba === 'notas' && <Notas />}
              {aba === 'financas' && <Financas />}
              {aba === 'tarefas' && <Tarefas />}
              {aba === 'rotinas' && <Rotinas />}
              {aba === 'projetos' && <Projetos />}
              {aba === 'historico' && <Historico />}
              {aba === 'tudo' && <Tudo />}
              {aba === 'ajustes' && <Ajustes />}
            </Suspense>
          </LimiteDeErro>
        </>
      )}
    </>
  )
  const modais = (
    <>
      {buscando !== false && <Busca inicial={buscando} onFechar={() => (setBuscando(false), setBuscas((n) => n + 1))} />}
      {novidades && <OQueMudou onFechar={() => setNovidades(false)} />}
      {trocando && (
        <Suspense fallback={null}>
          <Trocar />
        </Suspense>
      )}
      {capturando && <CapturaRapida comVoz={comVoz} nota={paraNota} onFechar={() => (setCapturando(false), setComVoz(false), setParaNota(false))} />}
    </>
  )

  // Computador: a Janela do MegUI. As seções viram abas, a captura é a ação primária e o rodapé diz o estado.
  if (janela) {
    const secoes = [...abas, { id: 'ajustes' as const, nome: 'Ajustes' }]
    const ativa = secoes.findIndex((s) => s.id === abaAcesa)
    const ir = (i: number) => setAba(secoes[(i + secoes.length) % secoes.length].id)
    const rodape = estadoDaSincronizacao(sync)
    return (
      <>
        <Janela
          altura="tela"
          barra={
            <BarraTitulo
              key={buscas}
              role="banner"
              app="MeUsMe"
              contexto={nomeDaAba}
              busca="Buscar em tudo"
              aoBuscar={(texto) => texto && setBuscando(texto)}
              // No navegador quem desenha os controles é o próprio navegador; no app Windows, esta barra (sem moldura).
              controles={ehDesktop()}
              aoMinimizar={() => void getCurrentWindow().minimize()}
              aoMaximizar={() => void getCurrentWindow().toggleMaximize()}
              aoFechar={() => void getCurrentWindow().close()}
              data-tauri-drag-region
            />
          }
          abas={
            // Cada faixa num marco (banner, nav, aside, contentinfo): o leitor de tela pula de uma para outra.
            <nav aria-label="Seções">
              <FaixaAbas
                className="secoes"
                aria-label="Seções"
                abas={secoes.map((s) => s.nome)}
                ativa={ativa}
                aoTrocar={ir}
                onKeyDown={(e) => {
                  // Setas e Home/End andam entre as abas (padrão de tablist); o foco fica na faixa.
                  const destino = { ArrowLeft: ativa - 1, ArrowRight: ativa + 1, Home: 0, End: secoes.length - 1 }[e.key]
                  if (destino === undefined) return
                  e.preventDefault()
                  manterFoco.current = true
                  ir(destino)
                }}
              />
            </nav>
          }
          acao={
            <aside aria-label="Captura rápida">
              <AcaoPrimaria
                icone={<Icone nome="capturar" tamanho={20} />}
                onClick={abrirCaptura}
                title="Captura rápida (Ctrl+Espaço)"
                aria-keyshortcuts="Control+Space"
              >
                Capturar
              </AcaoPrimaria>
            </aside>
          }
          rodape={
            <Rodape
              role="contentinfo"
              estado={rodape.estado}
              situacao={rodape.situacao}
              contagem={naCaixa === 1 ? '1 item para revisar' : `${naCaixa} itens para revisar`}
              versao={__VERSAO__}
            />
          }
        >
          <main id="conteudo" tabIndex={-1} className="janela-pagina">
            <h1 ref={titulo} tabIndex={-1} className="titulo-oculto">
              {nomeDaAba}
            </h1>
            {telas}
          </main>
        </Janela>
        <Avisos />
        {modais}
      </>
    )
  }

  // Toque: layout da navegação (abas, trilho ou barra lateral) definido em index.css.
  return (
    <div className="app">
      <nav className="abas" aria-label="Seções">
        <a className="so-leitor pular" href="#conteudo">
          Pular para o conteúdo
        </a>
        <p className="marca">MeUsMe</p>
        <Botao variante="acento" className="nav-capturar" onClick={abrirCaptura} title={`${capturaRotulo} (Ctrl+Espaço)`}>
          <span aria-hidden="true">+</span> Capturar <kbd>Ctrl+Espaço</kbd>
        </Botao>
        {abas.map((a, i) => (
          <button
            key={a.id}
            className={abaAcesa === a.id ? 'ativo' : ''}
            onClick={() => setAba(a.id)}
            aria-current={abaAcesa === a.id ? 'page' : undefined}
            title={teclado ? `${a.nome} (Alt+${i + 1})` : undefined}
            aria-keyshortcuts={teclado ? `Alt+${i + 1}` : undefined}
          >
            <Icone nome={a.id} />
            <span>{a.nome}</span>
          </button>
        ))}
        <button
          className={`nav-ajustes ${aba === 'ajustes' ? 'ativo' : ''}`}
          onClick={() => setAba('ajustes')}
          aria-current={aba === 'ajustes' ? 'page' : undefined}
          title={teclado ? `Ajustes (Alt+${abas.length + 1})` : undefined}
          aria-keyshortcuts={teclado ? `Alt+${abas.length + 1}` : undefined}
        >
          <Icone nome="ajustes" />
          <span>Ajustes</span>
        </button>
      </nav>

      <div className="conteudo">
        <header className="topo">
          <h1 ref={titulo} tabIndex={-1}>
            <span className="so-estreito">
              {aba === 'ajustes' ? 'Ajustes' : 'MeUsMe'}
              {/* No celular o título mostra a marca; quem não vê a aba acesa ouve qual é. */}
              {aba !== 'ajustes' && <span className="so-leitor"> · {nomeDaAba}</span>}
            </span>
            <span className="so-lateral">{nomeDaAba}</span>
          </h1>
          <span className="linha">
            <button
              className="discreto icone-botao"
              onClick={() => setBuscando('')}
              aria-label="Buscar"
              title={teclado ? 'Buscar (Ctrl+K)' : 'Buscar'}
              aria-keyshortcuts={teclado ? 'Control+K' : undefined}
            >
              <Icone nome="buscar" />
            </button>
            <button
              className={`discreto icone-botao com-rotulo so-estreito ${aba === 'ajustes' ? 'ativo' : ''}`}
              onClick={() => setAba(aba === 'ajustes' ? 'hoje' : 'ajustes')}
              aria-current={aba === 'ajustes' ? 'page' : undefined}
              title="Ajustes"
            >
              <Icone nome="ajustes" />
              <span>Ajustes</span>
            </button>
          </span>
        </header>

        <main id="conteudo" tabIndex={-1}>
          {telas}
        </main>
      </div>

      <Avisos />

      {/* No celular não há Ctrl+Espaço: o leitor de tela não precisa anunciar um atalho que não existe ali. */}
      <button className="fab" aria-label={ehAndroid() ? capturaRotulo : `${capturaRotulo} (Ctrl+Espaço)`} title={`${capturaRotulo} (Ctrl+Espaço)`} onClick={abrirCaptura}>
        +
      </button>

      {modais}
    </div>
  )
}
