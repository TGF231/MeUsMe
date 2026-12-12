/**
 * O miolo do Trocar, sem lojas, para testar: só troca o que ainda existe. Um segundo toque no mesmo aviso, ou um item
 * já trocado em Revisar, não devolve o texto de novo (o que duplicaria a anotação).
 */
export function trocarSe(p: { existe: () => boolean; desfazer: () => void; capturar: () => string | undefined; abrir: (capturaId: string) => void }) {
  if (!p.existe()) return false
  p.desfazer()
  const id = p.capturar()
  if (id) p.abrir(id)
  return true
}
