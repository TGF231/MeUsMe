import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect, useRef, useState } from 'react'
import { lerNota } from '../notas'
import { useStore } from '../store'
import { useConfig } from '../stores/config'
import { useNotas } from '../stores/notas'

/** Janela de captura rápida do app Windows, aberta pelo atalho global. */
export function JanelaCaptura() {
  const capturar = useStore((s) => s.capturar)
  const [texto, setTexto] = useState('')
  // O que confirmar: a captura ficou em espera ou virou nota.
  const [guardado, setGuardado] = useState<string | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  const janela = getCurrentWindow()

  useEffect(() => {
    const abrir = listen('abrir-captura', () => {
      setTexto('')
      setGuardado(null)
      setTimeout(() => campo.current?.focus(), 30)
    })
    campo.current?.focus()
    return () => void abrir.then((parar) => parar())
  }, [])

  const fechar = () => void janela.hide()

  return (
    <form
      className="janela-captura"
      onSubmit={(e) => {
        e.preventDefault()
        if (!texto.trim()) return fechar()
        // "nota: …" vai direto para Notas, como na captura da janela principal.
        const nota = lerNota(texto)
        if (nota && !useConfig.getState().modulosDesligados.includes('notas')) {
          useNotas.getState().criar(nota)
          setGuardado('Virou nota.')
        } else {
          capturar(texto.trim())
          setGuardado('Ficou em espera.')
        }
        setTexto('')
        setTimeout(fechar, 450)
      }}
    >
      <input
        ref={campo}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && fechar()}
        placeholder={guardado ?? 'O que está na sua cabeça? (Enter guarda, Esc fecha)'}
        aria-label="Captura rápida"
        aria-describedby="captura-como"
      />
      {/* Placeholder não é lido com confiança: as instruções e a confirmação vão também para o leitor de tela. */}
      <span id="captura-como" className="so-leitor">
        Enter guarda, Esc fecha.
      </span>
      <span className="so-leitor" role="status">
        {guardado ?? ''}
      </span>
    </form>
  )
}
