import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lerNotificacao } from '../src/nativo/bancos.ts'
import { comLeitura, LIMITE_LEITURAS, leiturasParaTexto, resultadoDaLeitura, type Leitura } from '../src/nativo/leituras.ts'

const espaco = (s: string) => s.replace(/\s/g, ' ')

test('resultado por extenso de cada tipo de leitura', () => {
  assert.equal(espaco(resultadoDaLeitura(lerNotificacao('Compra', 'Compra de R$ 35,90 aprovada em IFOOD.'))), 'Gasto de R$ 35,90 · IFOOD')
  assert.equal(resultadoDaLeitura(lerNotificacao('Oferta', 'Ganhe até R$ 50 de cashback.')), 'Descartada: propaganda')
  assert.equal(espaco(resultadoDaLeitura(lerNotificacao('Cofrinhos', 'Você guardou R$ 100,00 no Cofrinho Viagem.'))), 'Guardado de R$ 100,00 · Guardado: Cofrinho Viagem')
  assert.match(resultadoDaLeitura(null), /^Foi para Em espera/)
})

test('lista nova na frente e cortada no limite', () => {
  const l = (n: number): Leitura => ({ quando: n, banco: 'Nubank', titulo: 't', texto: 'x', resultado: 'r' })
  let lista: Leitura[] = []
  for (let i = 0; i < LIMITE_LEITURAS + 5; i++) lista = comLeitura(lista, l(i))
  assert.equal(lista.length, LIMITE_LEITURAS)
  assert.equal(lista[0].quando, LIMITE_LEITURAS + 4)
})

test('texto para colar', () => {
  assert.equal(leiturasParaTexto([{ quando: 1, banco: 'Inter', titulo: 'Pix', texto: 'Pix de R$ 5', resultado: 'Gasto' }]), 'Inter · Pix\nPix de R$ 5\n→ Gasto')
})
