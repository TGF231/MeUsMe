import { useState } from 'react'
import { useAgenda } from '../stores/agenda'
import type { Lembrete } from '../types'
import { hoje, horaInput, juntarDataHora } from '../util'
import { Botao, BotaoInterruptor } from '../tema/megui-react.mjs'

const REPETIR: Record<Lembrete['repetir'], string> = {
  nunca: 'Uma vez',
  diario: 'Todo dia',
  semanal: 'Toda semana',
  mensal: 'Todo mês',
}

interface Props {
  inicial?: string
  /** Nota do lembrete já preenchida (lembrete que nasce de uma nota). */
  notaInicial?: string
  /** Recebe o id do lembrete criado. */
  onCriado?: (id: string) => void
  onPronto?: () => void
  onCancelar?: () => void
}

export function LembreteForm({ inicial = '', notaInicial = '', onCriado, onPronto, onCancelar }: Props) {
  const criar = useAgenda((s) => s.criarLembrete)
  const [texto, setTexto] = useState(inicial)
  const [data, setData] = useState(hoje())
  const [horaTexto, setHoraTexto] = useState(() => horaInput(Math.ceil((Date.now() + 3_600_000) / 1_800_000) * 1_800_000))
  const [repetir, setRepetir] = useState<Lembrete['repetir']>('nunca')
  const [nota, setNota] = useState(notaInicial)

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!texto.trim()) return
        const id = criar({ texto: texto.trim(), quando: juntarDataHora(data, horaTexto), repetir, nota: nota.trim() || undefined })
        onCriado?.(id)
        setTexto('')
        setNota('')
        onPronto?.()
      }}
    >
      <input required autoFocus={!inicial} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Me lembre de…" aria-label="Lembrete" />
      <div className="linha">
        <input required type="date" value={data} onChange={(e) => setData(e.target.value)} aria-label="Dia" className="flex" />
        <input required type="time" value={horaTexto} onChange={(e) => setHoraTexto(e.target.value)} aria-label="Hora" className="flex" />
      </div>
      <textarea className="nota-passo" rows={2} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Nota (opcional): link, endereço, o que não esquecer" aria-label="Nota do lembrete" />
      <div className="chips" role="group" aria-label="Repetir">
        {(Object.keys(REPETIR) as Lembrete['repetir'][]).map((r) => (
          <BotaoInterruptor key={r} ligado={repetir === r} onClick={() => setRepetir(r)}>
            {REPETIR[r]}
          </BotaoInterruptor>
        ))}
      </div>
      <div className="linha">
        <Botao variante="acento" type="submit">
          Criar lembrete
        </Botao>
        {onCancelar && (
          <button type="button" onClick={onCancelar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  )
}
