import { useState } from 'react'
import { buscar } from '../busca'
import { useJanelaModal } from '../hooks'
import { useNavegacao } from '../navegacao'
import { useStore } from '../store'
import { useAgenda } from '../stores/agenda'
import { useConfig } from '../stores/config'
import { useFinancas } from '../stores/financas'
import { useNotaAberta, useNotas } from '../stores/notas'

/**
 * Busca em tudo (Ctrl+K, a lupa do topo ou o campo da barra de título): escolher um resultado leva à seção dele.
 * `inicial` é o que já foi digitado no campo da barra de título, que abre esta janela na primeira letra.
 */
export function Busca({ onFechar, inicial = '' }: { onFechar: () => void; inicial?: string }) {
  const [termo, setTermo] = useState(inicial)
  const janela = useJanelaModal()
  const s = useStore()
  const transacoes = useFinancas((f) => f.transacoes)
  const { eventos, lembretes } = useAgenda()
  const desligados = useConfig((c) => c.modulosDesligados)
  const ir = useNavegacao((n) => n.ir)
  const notas = useNotas((n) => n.notas)
  const resultados = buscar({ ...s, transacoes, eventos, lembretes, notas }, termo, desligados)

  const abrir = (i: number) => {
    const r = resultados[i]
    if (!r) return
    ir(r.aba, r.projetoId)
    if (r.chave.startsWith('nota:')) useNotaAberta.getState().abrir(r.chave.slice(5))
    onFechar()
  }

  return (
    <dialog
      ref={janela}
      className="fundo"
      aria-label="Buscar"
      onCancel={(e) => {
        e.preventDefault()
        onFechar()
      }}
    >
      <div className="modal">
        <form
          className="form"
          role="search"
          onSubmit={(e) => {
            e.preventDefault()
            abrir(0)
          }}
        >
          <label className="rotulo" htmlFor="buscar-tudo">
            Buscar em tudo
          </label>
          {/* O cursor vai para o fim: quem começou a digitar na barra de título continua de onde parou. */}
          <input
            id="buscar-tudo"
            type="search"
            autoFocus
            onFocus={(e) => e.currentTarget.setSelectionRange(termo.length, termo.length)}
            value={termo}
            onChange={(e) => setTermo(e.target.value)}
            placeholder="passo, projeto, gasto, compromisso…"
          />
        </form>
        {termo.trim() && (
          <>
            <p className="motivo" role="status">
              {resultados.length === 0 ? 'Nada encontrado.' : `${resultados.length} resultado${resultados.length === 1 ? '' : 's'}. Enter abre o primeiro.`}
            </p>
            <ul className="resultados-busca">
              {resultados.map((r, i) => (
                <li key={r.chave}>
                  <button type="button" className="discreto" onClick={() => abrir(i)}>
                    <span className="motivo">{r.tipo}</span> {r.texto}
                    {r.detalhe && <span className="motivo"> · {r.detalhe}</span>}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <button type="button" className="fundo-fechar" aria-label="Fechar a busca" onClick={onFechar} />
    </dialog>
  )
}
