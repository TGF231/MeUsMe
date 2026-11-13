import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cofrinhos } from '../src/cofrinhos.ts'
import type { Transacao } from '../src/types.ts'

let n = 0
const t = (valor: number, descricao: string, chave: string): Transacao => ({
  id: String(++n),
  contaId: 'c',
  categoriaId: null,
  valor,
  descricao,
  data: '2026-11-10',
  criadoEm: n,
  chaveImport: `notificacao:com.mercadopago.wallet:${chave}:${n}`,
})

test('cofrinhos: guarda, resgata em parte e soma o rendimento', () => {
  const lista = cofrinhos([
    t(-10000, 'Guardado: Cofrinho Viagem', 'reserva'),
    t(-5000, 'Guardado: Cofrinho viagem', 'reserva'),
    t(4000, 'Resgate: Cofrinho Viagem', 'reserva'),
    t(-2000, 'Guardado: Caixinha Carro', 'reserva'),
    t(150, 'Rendimento · Resgate: Cofrinho Viagem', 'rendimento'),
    // Gasto comum não entra.
    t(-3590, 'IFOOD', 'x'),
  ])
  assert.deepEqual(lista, [
    { nome: 'Cofrinho Viagem', guardado: 11000, rendeu: 150 },
    { nome: 'Caixinha Carro', guardado: 2000, rendeu: 0 },
  ])
})

test('cofrinho esvaziado sem rendimento some da lista', () => {
  assert.deepEqual(cofrinhos([t(-1000, 'Guardado: Cofrinho', 'reserva'), t(1000, 'Resgate: Cofrinho', 'reserva')]), [])
})
