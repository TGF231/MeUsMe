import { useEffect, useRef, useState } from 'react'
import { pararGravacao } from '../nativo/gravador'
import { ErroDeVoz, comoDitar, ditar, pararDitado } from '../nativo/voz'
import { Icone } from './Icone'

/**
 * Botão de microfone ao lado de um campo: o que for falado vai para `onTexto`. Com `iniciar`, começa a ouvir ao
 * aparecer (atalho "Capturar por voz" do Android, A1); no navegador o ditado pede um toque, então só o botão aparece.
 */
export function BotaoVoz({ onTexto, iniciar = false }: { onTexto: (texto: string, duracaoMs: number) => void; iniciar?: boolean }) {
  const [ouvindo, setOuvindo] = useState(false)
  // No Windows o Whisper leva um instante depois da fala: mostra que está escrevendo.
  const [escrevendo, setEscrevendo] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const como = comoDitar()
  const jaIniciou = useRef(false)

  const ouvir = async () => {
    setAviso(null)
    setOuvindo(true)
    const comeco = Date.now()
    try {
      const texto = await ditar(() => setEscrevendo(true))
      // A duração vai junto: fala longa vira várias capturas (dividirFala).
      if (texto) onTexto(texto, Date.now() - comeco)
      else setAviso('Não deu para entender. Tente de novo, mais perto do microfone.')
    } catch (e) {
      setAviso(e instanceof ErroDeVoz ? e.message : 'O ditado falhou. Tente de novo.')
    } finally {
      setOuvindo(false)
      setEscrevendo(false)
    }
  }

  useEffect(() => {
    if (!iniciar || jaIniciou.current || como !== 'nativo') return
    jaIniciou.current = true
    void ouvir()
  })

  if (!como) return null

  return (
    <>
      {/* No navegador e no Windows um segundo toque encerra; no Android, o diálogo do sistema decide quando acabou. */}
      <button
        type="button"
        className={`icone-botao${ouvindo ? ' ativo' : ''}`}
        onClick={ouvindo ? (como === 'windows' ? pararGravacao : pararDitado) : ouvir}
        disabled={ouvindo && (como === 'nativo' || escrevendo)}
        aria-label={ouvindo ? (como === 'nativo' ? 'Ouvindo…' : 'Terminar de falar') : 'Ditar'}
      >
        <Icone nome="microfone" tamanho={20} />
      </button>
      {/* Enquanto ouve, diz isso em texto: só o botão aceso não mostra que a gravação começou. */}
      {(ouvindo || aviso) && (
        <p className={`motivo aviso-voz${ouvindo ? ' ouvindo' : ''}`} role="status">
          {escrevendo ? 'Escrevendo o que você falou…' : ouvindo ? 'Ouvindo… fale agora.' : aviso}
        </p>
      )}
    </>
  )
}
