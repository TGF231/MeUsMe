import { SpeechRecognition } from '@capacitor-community/speech-recognition'
import { invoke } from '@tauri-apps/api/core'
import { limparTranscricao, TAXA_WHISPER, temFala, wavDePcm } from '../fala.ts'
import { gravarFala } from './gravador.ts'
import { ehDesktop, ehNativo } from './plataforma.ts'

/**
 * Ditado. No Android usa o reconhecimento de voz do sistema (diálogo do Google; em alguns aparelhos
 * o áudio é processado no servidor dele). No navegador usa a Web Speech API, quando existe.
 * O WebView2 do Windows não tem reconhecimento de voz: lá o app grava e transcreve com o Whisper local
 * (src-tauri/src/voz.rs), depois que o modelo de voz é baixado em Ajustes → Voz.
 */
export type ComoDitar = 'nativo' | 'navegador' | 'windows' | null

// A Web Speech API não está nos tipos do TypeScript; só o que é usado aqui.
interface Reconhecedor {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}
type ConstrutorReconhecedor = new () => Reconhecedor

const reconhecedorDoNavegador = () => {
  const w = window as unknown as Record<string, ConstrutorReconhecedor | undefined>
  return w.SpeechRecognition ?? w.webkitSpeechRecognition
}

export function comoDitar(): ComoDitar {
  if (ehNativo()) return 'nativo'
  if (ehDesktop()) return 'windows'
  return reconhecedorDoNavegador() ? 'navegador' : null
}

/**
 * Transcrição enquanto um áudio é gravado (nota de voz): devolve o que foi entendido até `parar`. Só no navegador
 * com Web Speech API. No Android o reconhecimento do sistema e o gravador disputam o microfone, e no Windows o
 * WebView2 não reconhece voz: nesses dois devolve null, e a nota fica com o áudio para a pessoa escrever o texto.
 * É também aqui que entra, no futuro, a transcrição por um serviço com a chave da própria pessoa.
 */
export function transcreverAoVivo(): { parar: () => Promise<string> } | null {
  const Construtor = ehNativo() || ehDesktop() ? undefined : reconhecedorDoNavegador()
  if (!Construtor) return null
  let vivo = true
  let anteriores = ''
  let atual = ''
  // Quem espera o fim da escuta, depois de parar: a última frase só chega depois do stop().
  let aoTerminar: (() => void) | null = null
  const r = new Construtor()
  r.lang = 'pt-BR'
  r.continuous = true
  // Parciais ligados pelo mesmo motivo do ditar: o Safari do iPhone às vezes nunca entrega a frase final.
  r.interimResults = true
  r.maxAlternatives = 1
  r.onresult = (e) => {
    atual = Array.from(e.results, (x) => x[0]?.transcript.trim() ?? '')
      .filter(Boolean)
      .join(' ')
  }
  r.onerror = (e) => {
    if (e.error !== 'no-speech') vivo = false
  }
  // O navegador encerra a escuta depois de um silêncio: recomeça enquanto a gravação segue.
  r.onend = () => {
    anteriores = [anteriores, atual].filter(Boolean).join(' ')
    atual = ''
    if (!vivo) return aoTerminar?.()
    try {
      r.start()
    } catch {
      vivo = false
    }
  }
  try {
    r.start()
  } catch {
    return null
  }
  const juntar = () => [anteriores, atual].filter(Boolean).join(' ')
  return {
    // Espera o fim da escuta, com limite: se o navegador não avisar, fica o que já chegou.
    parar: () =>
      new Promise<string>((resolve) => {
        const pronto = () => {
          clearTimeout(limite)
          resolve(juntar())
        }
        const limite = setTimeout(pronto, 2000)
        aoTerminar = pronto
        const jaParado = !vivo
        vivo = false
        if (jaParado) return pronto()
        try {
          r.stop()
        } catch {
          pronto()
        }
      }),
  }
}

/**
 * Texto do erro da Web Speech API. No iPhone o ditado do navegador usa o da Siri: sem a Siri ou o Ditado ligados vem
 * service-not-allowed, e com o app instalado na tela de início o Safari também recusa.
 */
const mensagemDeErro = (erro: string) => {
  if (erro === 'not-allowed') return 'Sem permissão para o microfone neste navegador.'
  if (erro === 'service-not-allowed')
    return 'O navegador não liberou o ditado. No iPhone, ligue a Siri e o Ditado em Ajustes, ou use o microfone do teclado.'
  if (erro === 'network') return 'O ditado precisa de internet neste navegador.'
  return 'O ditado falhou. Tente de novo.'
}

/** Silêncio, no ditado do navegador, que encerra a fala (pausas menores fazem parte dela). */
const SILENCIO_FIM_MS = 2500
/** Espera pelas primeiras palavras (a permissão do microfone ou um respiro antes de começar). */
const ESPERA_FALA_MS = 8000
let pararNavegador: (() => void) | null = null
/** Segundo toque no microfone: termina o ditado do navegador agora. */
export const pararDitado = () => pararNavegador?.()

/** Erro com texto pronto para mostrar. */
export class ErroDeVoz extends Error {}

/** Código de erro do ditado com Whisper (src-tauri/src/voz.rs) em frase. */
const ERRO_DO_WINDOWS: Record<string, string> = {
  'sem-modelo': 'O ditado no computador precisa do modelo de voz. Baixe em Ajustes → Voz.',
  servidor: 'O modelo de voz não abriu. Tente de novo; se continuar, remova e baixe de novo em Ajustes → Voz.',
}

/** Ouve uma frase e devolve o texto, ou null se nada foi entendido. */
/** O que foi falado e quanto durou a fala em si (sem a espera, o silêncio do fim nem a transcrição): decide a fala longa. */
export interface Fala {
  texto: string
  falaMs: number
}

export async function ditar(aoTranscrever?: () => void): Promise<Fala | null> {
  if (ehDesktop()) {
    // App Windows: grava aqui e transcreve com o Whisper local (modelo baixado em Ajustes → Voz).
    const { pronto } = await invoke<{ pronto: boolean }>('voz_estado')
    if (!pronto) throw new ErroDeVoz(ERRO_DO_WINDOWS['sem-modelo'])
    // O modelo começa a carregar enquanto a pessoa fala: o primeiro ditado não espera o servidor depois.
    void invoke('voz_preparar')
    let amostras: Float32Array
    try {
      amostras = await gravarFala()
    } catch (e) {
      const semPermissao = e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'NotFoundError')
      throw new ErroDeVoz(
        semPermissao
          ? 'Sem acesso ao microfone. Confira em Configurações → Privacidade → Microfone.'
          : 'O microfone não entregou som. Confira se ele está ligado e tente de novo.',
      )
    }
    if (!temFala(amostras, TAXA_WHISPER)) return null
    aoTranscrever?.()
    try {
      // Bytes crus, sem virar uma lista de números no JSON (60 s de áudio seriam ~7 MB de texto).
      const texto = limparTranscricao(await invoke<string>('ditar_wav', wavDePcm(amostras, TAXA_WHISPER)))
      // A gravação já vem sem o silêncio do fim: o tamanho do áudio é a duração da fala.
      return texto ? { texto, falaMs: (amostras.length / TAXA_WHISPER) * 1000 } : null
    } catch (e) {
      throw new ErroDeVoz(ERRO_DO_WINDOWS[String(e)] ?? 'O ditado falhou. Tente de novo.')
    }
  }
  if (ehNativo()) {
    if (!(await SpeechRecognition.available()).available)
      throw new ErroDeVoz('Este aparelho não tem reconhecimento de voz. O microfone do teclado também funciona.')
    let { speechRecognition } = await SpeechRecognition.checkPermissions()
    if (speechRecognition !== 'granted') ({ speechRecognition } = await SpeechRecognition.requestPermissions())
    if (speechRecognition !== 'granted')
      throw new ErroDeVoz('Sem permissão para o microfone. Dá para liberar em Configurações → Apps → MeUsMe → Permissões.')
    // O diálogo do Android não diz quando a fala começou: conta do toque até o fim do diálogo.
    const comeco = Date.now()
    const { matches } = await SpeechRecognition.start({ language: 'pt-BR', maxResults: 1, popup: true, partialResults: false, prompt: 'Pode falar' })
    const texto = matches?.[0]?.trim()
    return texto ? { texto, falaMs: Date.now() - comeco } : null
  }

  const Construtor = reconhecedorDoNavegador()
  if (!Construtor) throw new ErroDeVoz('Este navegador não tem reconhecimento de voz.')
  return new Promise<Fala | null>((resolve, reject) => {
    const r = new Construtor()
    let texto: string | null = null
    let silencio: ReturnType<typeof setTimeout> | undefined
    let primeira = 0
    let ultima = 0
    const fala = (): Fala | null => (texto ? { texto, falaMs: ultima - primeira } : null)
    r.lang = 'pt-BR'
    // Contínuo: uma pausa para respirar não corta a fala; termina depois de um silêncio maior ou no segundo toque.
    r.continuous = true
    // O Safari do iPhone às vezes nunca marca a frase como final: com parciais ligados, fica a última que chegou.
    r.interimResults = true
    r.maxAlternatives = 1
    const esperarSilencio = () => {
      clearTimeout(silencio)
      silencio = setTimeout(() => r.stop(), SILENCIO_FIM_MS)
    }
    const parar = () => r.stop()
    const soltar = () => {
      clearTimeout(silencio)
      // Só limpa se ainda for desta sessão: o fim de uma sessão velha não tira o botão de parar da nova.
      if (pararNavegador === parar) pararNavegador = null
    }
    pararNavegador = parar
    r.onresult = (e) => {
      ultima = Date.now()
      if (!primeira) primeira = ultima
      texto = Array.from(e.results, (x) => x[0]?.transcript.trim() ?? '').join(' ').trim() || null
      // O silêncio do fim só conta depois das primeiras palavras.
      esperarSilencio()
    }
    // Com fala já ouvida, um erro no meio (rede, por exemplo) não joga fora o que foi dito.
    r.onerror = (e) =>
      e.error === 'no-speech' || e.error === 'aborted' || texto ? resolve(fala()) : reject(new ErroDeVoz(mensagemDeErro(e.error)))
    r.onend = () => {
      soltar()
      resolve(fala())
    }
    try {
      r.start()
      silencio = setTimeout(() => r.stop(), ESPERA_FALA_MS)
    } catch {
      soltar()
      reject(new ErroDeVoz(mensagemDeErro('')))
    }
  })
}
