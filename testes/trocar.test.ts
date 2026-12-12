import assert from 'node:assert/strict'
import { test } from 'node:test'
import { trocarSe } from '../src/motor/trocar.ts'

test('Trocar desfaz, devolve o texto e abre as escolhas', () => {
  const feito: string[] = []
  const ok = trocarSe({ existe: () => true, desfazer: () => feito.push('desfeito'), capturar: () => 'c1', abrir: (id) => feito.push(`abriu ${id}`) })
  assert.equal(ok, true)
  assert.deepEqual(feito, ['desfeito', 'abriu c1'])
})

test('Trocar num item que já não existe não faz nada (segundo toque, ou trocado em outro lugar)', () => {
  const feito: string[] = []
  const ok = trocarSe({ existe: () => false, desfazer: () => feito.push('desfeito'), capturar: () => 'c1', abrir: () => feito.push('abriu') })
  assert.equal(ok, false)
  assert.deepEqual(feito, [])
})
