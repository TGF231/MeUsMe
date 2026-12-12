import { trocarItem } from '../motor/executar'
import type { Classe } from '../motor/regras'
import { useNavegacao } from '../navegacao'
import { useStore } from '../store'

/**
 * O que o app guardou por palpite (captura sem fila): tarefas com a marca `revisar` e o que sobrou na Caixa antiga.
 * Trocar abre as escolhas de tipo por cima da tela; Está certo tira a marca. Nada aqui é obrigatório.
 */
/** `soPalpites`: só as tarefas, para a tela Revisar, onde a Caixa antiga já tem a própria fila. */
export function Revisar({ soPalpites = false }: Readonly<{ soPalpites?: boolean }>) {
  // Seleciona a lista inteira e filtra fora: um filtro dentro do seletor criaria uma lista nova a cada leitura.
  const passos = useStore((s) => s.passos).filter((p) => p.revisar && !p.feitoEm)
  // Recados de voz ficam na tela Revisar, que toca o áudio: aqui o Trocar converteria o recado e apagaria a gravação.
  const todas = useStore((s) => s.capturas)
  const capturas = soPalpites ? [] : todas.filter((c) => !c.audio)
  const trocar = useNavegacao((n) => n.trocar)
  if (!passos.length && !capturas.length) return <p className="vazio-texto">Nada para revisar.</p>
  return (
    <ul className="hoje-lista revisar">
      {passos.map((p) => (
        <li key={p.id} className="hoje-linha">
          <span className="hoje-titulo">{p.texto}</span>
          <button type="button" className="discreto" onClick={() =>
              trocarItem(p.texto, p.revisar?.sugestao as Classe | undefined, {
                desfazer: () => useStore.getState().removerPasso(p.id),
                existe: () => useStore.getState().passos.some((x) => x.id === p.id),
              })
            }>
            Trocar
          </button>
          <button type="button" className="discreto" onClick={() => useStore.getState().atualizarPasso(p.id, { revisar: undefined })}>
            Está certo
          </button>
        </li>
      ))}
      {capturas.map((c) => (
        <li key={c.id} className="hoje-linha">
          <span className="hoje-titulo">{c.texto}</span>
          <button type="button" className="discreto" onClick={() => trocar(c.id)}>
            Trocar
          </button>
        </li>
      ))}
    </ul>
  )
}
