import { comMaiuscula } from '../notas'
import { useNavegacao } from '../navegacao'
import { Processar } from '../screens/Caixa'
import { useStore } from '../store'
import { Modal } from './Modal'

/**
 * Trocar o tipo de uma anotação sem sair da tela (captura sem fila): as escolhas da antiga Caixa numa janela por
 * cima. Escolher resolve a captura e fecha; fechar sem escolher volta a ser tarefa por palpite, nunca fila.
 */
export function Trocar() {
  const id = useNavegacao((n) => n.trocando)
  const captura = useStore((s) => s.capturas.find((c) => c.id === id))
  if (!id) return null
  if (!captura) {
    // Resolvida (ou apagada em outro aparelho): nada mais a trocar.
    queueMicrotask(() => useNavegacao.getState().trocar(null))
    return null
  }
  const fechar = () => {
    // Recado de voz: fechar não converte nem apaga a gravação; ele continua em Revisar.
    if (captura.audio) return useNavegacao.getState().trocar(null)
    const s = useStore.getState()
    const passo = s.criarPasso(null, comMaiuscula(captura.texto), 3)
    s.atualizarPasso(passo, { revisar: { sugestao: captura.sugestao } })
    s.descartarCaptura(captura.id)
    useNavegacao.getState().trocar(null)
  }
  return (
    <Modal titulo="O que é isto?" onFechar={fechar}>
      <p className="passo">{captura.texto}</p>
      <Processar captura={captura} />
    </Modal>
  )
}
