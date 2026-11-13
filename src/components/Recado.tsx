import { useEffect, useRef, useState } from 'react'
import { guardarAudio, lerAudio } from '../audios'
import { provedorAtual } from '../ia/provedor'
import { useStore } from '../store'
import { novoId } from '../util'
import { Icone } from './Icone'
import { Botao } from '../tema/megui-react.mjs'

// Recado é para tirar da cabeça, não para ditar um texto longo.
const LIMITE_S = 120

const podeGravar = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia

const relogio = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

interface PropsGravar {
  /** Recebe o id com que o áudio foi guardado. Sem isto, o recado vai para a Caixa. */
  aoGravar?: (id: string, segundos: number, falado: string | null) => void
  rotulo?: string
  /** Tenta transcrever enquanto grava (pelo provedor em uso, src/ia/provedor.ts; hoje, só onde o aparelho deixa). */
  transcrever?: boolean
}

/** Grava um recado de voz direto na Caixa (ou uma nota de voz, com `aoGravar`): um toque começa, outro termina. */
export function GravarRecado({ aoGravar, rotulo = 'Gravar um recado', transcrever = false }: Readonly<PropsGravar>) {
  const capturarAudio = useStore((s) => s.capturarAudio)
  const [gravando, setGravando] = useState<{ parar: () => void; inicio: number } | null>(null)
  const [passados, setPassados] = useState(0)
  const [aviso, setAviso] = useState<string | null>(null)

  useEffect(() => {
    if (!gravando) return
    const t = setInterval(() => {
      const s = (Date.now() - gravando.inicio) / 1000
      setPassados(s)
      if (s >= LIMITE_S) gravando.parar()
    }, 250)
    return () => clearInterval(t)
  }, [gravando])

  if (!podeGravar()) return null

  const comecar = async () => {
    setAviso(null)
    let fluxo: MediaStream
    try {
      fluxo = await navigator.mediaDevices.getUserMedia({ audio: true })
    } catch (e) {
      setAviso(
        e instanceof DOMException && e.name === 'NotAllowedError'
          ? 'Sem permissão para o microfone. No Android, libere em Configurações → Apps → MeUsMe → Permissões.'
          : 'Não deu para usar o microfone.',
      )
      return
    }
    const gravador = new MediaRecorder(fluxo)
    const pedacos: Blob[] = []
    const inicio = Date.now()
    const transcricao = transcrever ? provedorAtual().transcreverAoVivo() : null
    gravador.ondataavailable = (e) => e.data.size && pedacos.push(e.data)
    gravador.onstop = async () => {
      fluxo.getTracks().forEach((t) => t.stop())
      setGravando(null)
      setPassados(0)
      const segundos = Math.round((Date.now() - inicio) / 1000)
      const falado = (await transcricao?.parar()) || null
      if (segundos < 1 || pedacos.length === 0) return
      const id = novoId()
      try {
        await guardarAudio(id, new Blob(pedacos, { type: gravador.mimeType }))
        if (aoGravar) aoGravar(id, segundos, falado)
        else capturarAudio(id, segundos)
      } catch {
        setAviso('Não deu para guardar o áudio neste navegador (janela anônima?).')
      }
    }
    gravador.start()
    setGravando({ parar: () => gravador.state !== 'inactive' && gravador.stop(), inicio })
  }

  return (
    <div className="linha">
      {gravando ? (
        <Botao variante="acento" type="button" className="com-icone" onClick={gravando.parar}>
          <Icone nome="parar" tamanho={16} />
          Parar e guardar · {relogio(passados)}
        </Botao>
      ) : (
        <button type="button" className="com-icone" onClick={comecar}>
          <Icone nome="microfone" tamanho={16} />
          {rotulo}
        </button>
      )}
      {aviso && (
        <p className="motivo aviso-voz" role="status">
          {aviso}
        </p>
      )}
    </div>
  )
}

/** Toca o recado (ou a nota de voz) guardado neste aparelho. */
export function OuvirRecado({ id, segundos, de = 'recado' }: { id: string; segundos: number; de?: 'recado' | 'nota' }) {
  const [url, setUrl] = useState<string | null>(null)
  const [faltando, setFaltando] = useState(false)
  const atual = useRef<string | null>(null)

  useEffect(() => {
    let vivo = true
    lerAudio(id)
      .then((audio) => {
        if (!vivo) return
        if (!audio) return setFaltando(true)
        atual.current = URL.createObjectURL(audio)
        setUrl(atual.current)
      })
      .catch(() => vivo && setFaltando(true))
    return () => {
      vivo = false
      if (atual.current) URL.revokeObjectURL(atual.current)
    }
  }, [id])

  if (faltando)
    return <p className="motivo">O áudio {de === 'nota' ? 'desta nota ficou no aparelho que gravou' : 'deste recado não está neste aparelho'}.</p>
  return url ? <audio className="recado" controls src={url} aria-label={`${de === 'nota' ? 'Nota' : 'Recado'} de voz de ${relogio(segundos)}`} /> : null
}
