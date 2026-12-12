import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { useEffect, useState } from 'react'
import { ehDesktop } from '../nativo/plataforma'

type Estado = { pronto: boolean; baixando: boolean; bytes: number }

const MB = (b: number) => `${Math.round(b / 1_048_576)} MB`

/** Mensagem do erro do download (códigos de src-tauri/src/voz.rs). */
const ERRO: Record<string, string> = {
  rede: 'O download parou: sem internet ou o servidor não respondeu. Tente de novo.',
  disco: 'Não deu para gravar no disco. Confira o espaço livre.',
  conferencia: 'O arquivo baixado não conferiu e foi descartado. Tente de novo.',
}

/**
 * Ajustes → Voz, só no app Windows: o ditado no computador usa o Whisper local, e o modelo (~465 MB) é um download
 * opcional que a pessoa decide fazer aqui (docs/superpowers/specs/2026-12-12-whisper-windows-design.md).
 */
export function AjusteVoz() {
  const [estado, setEstado] = useState<Estado | null>(null)
  const [progresso, setProgresso] = useState<{ feito: number; total: number } | null>(null)
  const [mensagem, setMensagem] = useState('')

  const atualizar = () => void invoke<Estado>('voz_estado').then(setEstado)
  useEffect(() => {
    if (!ehDesktop()) return
    atualizar()
    const parar = listen<{ feito: number; total: number }>('voz-progresso', (e) => setProgresso(e.payload))
    // O fim vem por evento (e não só pela resposta do baixar): vale também para quem voltou a Ajustes no meio.
    const fim = listen('voz-fim', () => {
      setProgresso(null)
      atualizar()
    })
    return () => {
      void parar.then((p) => p())
      void fim.then((p) => p())
    }
  }, [])

  if (!ehDesktop() || !estado) return null
  const baixando = estado.baixando

  const baixar = async () => {
    setMensagem('')
    setProgresso({ feito: 0, total: 1 })
    setEstado({ ...estado, baixando: true })
    try {
      await invoke('voz_baixar')
      setMensagem('Pronto: o microfone da captura já transcreve neste computador, sem internet.')
    } catch (e) {
      if (String(e) !== 'cancelado') setMensagem(ERRO[String(e)] ?? 'O download falhou. Tente de novo.')
    } finally {
      atualizar()
    }
  }

  return (
    <div className="cartao">
      <h2 className="titulo">Voz</h2>
      <p className="motivo">
        O microfone da captura transcreve neste computador com um modelo de voz que fica aqui, sem mandar o áudio para lugar nenhum. O modelo é
        opcional e ocupa cerca de 465 MB.
      </p>
      {estado.pronto && !baixando && <p className="motivo">Modelo de voz instalado ({MB(estado.bytes)}).</p>}
      {/* Remover aparece sempre que há algo no disco, até um download que parou pela metade. */}
      {estado.bytes > 0 && !baixando && (
        <button
          onClick={async () => {
            try {
              await invoke('voz_remover')
              setMensagem('Modelo removido. O espaço foi liberado.')
            } catch {
              setMensagem('Não deu para remover agora. Feche e abra o MeUsMe e tente de novo.')
            }
            atualizar()
          }}
        >
          Remover o modelo de voz
        </button>
      )}
      {!estado.pronto && !baixando && <button onClick={baixar}>Baixar o modelo de voz (465 MB)</button>}
      {baixando && (
        <>
          <progress value={progresso?.feito ?? 0} max={progresso?.total ?? 1} aria-label="Download do modelo de voz" />
          <p className="motivo" role="status">
            Baixando: {MB(progresso?.feito ?? 0)} de {MB(progresso?.total ?? 0)}.
          </p>
          <button onClick={() => void invoke('voz_cancelar')}>Cancelar</button>
        </>
      )}
      {mensagem && (
        <p className="motivo" role="status">
          {mensagem}
        </p>
      )}
    </div>
  )
}
