import { SpeechRecognition } from '@capacitor-community/speech-recognition'
import { invoke } from '@tauri-apps/api/core'
import { ehDesktop, ehNativo } from './plataforma.ts'

/**
 * Ditado. No Android usa o reconhecimento de voz do sistema (diálogo do Google; em alguns aparelhos
 * o áudio é processado no servidor dele). No navegador usa a Web Speech API, quando existe.
 * O WebView2 do Windows não tem reconhecimento de voz: lá o app pede ao reconhecimento de voz do próprio Windows
 * (src-tauri/src/voz.rs).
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

/** Erro com texto pronto para mostrar. */
export class ErroDeVoz extends Error {}

/** Código de erro do ditado do Windows (voz.rs) em frase. */
const ERRO_DO_WINDOWS: Record<string, string> = {
  privacidade: 'O Windows não liberou o ditado. Ligue “Reconhecimento de fala online” em Configurações → Privacidade → Fala.',
  idioma: 'Falta o pacote de fala em português. Instale em Configurações → Hora e idioma → Fala.',
  microfone: 'O Windows não achou um microfone.',
  rede: 'O ditado do Windows precisa de internet.',
  indisponivel: 'Este Windows não tem reconhecimento de voz.',
}

/** Ouve uma frase e devolve o texto, ou null se nada foi entendido. */
export async function ditar(): Promise<string | null> {
  if (ehDesktop()) {
    try {
      return (await invoke<string>('ditar_windows')).trim() || null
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
    const { matches } = await SpeechRecognition.start({ language: 'pt-BR', maxResults: 1, popup: true, partialResults: false, prompt: 'Pode falar' })
    return matches?.[0]?.trim() || null
  }

  const Construtor = reconhecedorDoNavegador()
  if (!Construtor) throw new ErroDeVoz('Este navegador não tem reconhecimento de voz.')
  return new Promise((resolve, reject) => {
    const r = new Construtor()
    let texto: string | null = null
    r.lang = 'pt-BR'
    // O Safari do iPhone às vezes nunca marca a frase como final: com parciais ligados, fica a última que chegou.
    r.interimResults = true
    r.maxAlternatives = 1
    r.onresult = (e) => (texto = Array.from(e.results, (x) => x[0]?.transcript.trim() ?? '').join(' ').trim() || null)
    r.onerror = (e) =>
      e.error === 'no-speech' || e.error === 'aborted' ? resolve(texto) : reject(new ErroDeVoz(mensagemDeErro(e.error)))
    r.onend = () => resolve(texto)
    try {
      r.start()
    } catch {
      reject(new ErroDeVoz(mensagemDeErro('')))
    }
  })
}
