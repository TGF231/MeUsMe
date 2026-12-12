import { useId, useRef, useState } from 'react'
import { sugestoesDePasso } from '../calculos'
import { useStore } from '../store'
import type { Datas, Energia } from '../types'
import { SeletorEnergia } from './SeletorEnergia'
import { BotaoVoz } from './BotaoVoz'
import { Simbolo } from './Icone'
import { Botao } from '../tema/megui-react.mjs'

// Verbos que indicam intenção vaga em vez de ação concreta.
const VAGOS = /\b(pensar|ver|resolver|organizar|decidir|melhorar|estudar|planejar|cuidar|arrumar|tentar|trabalhar|focar|entender)\b/i

// Começos concretos para não precisar escrever o verbo (e para não cair num vago).
const VERBOS = ['Abrir', 'Ligar para', 'Mandar mensagem para', 'Separar', 'Escrever', 'Pagar', 'Comprar']

interface Props {
  inicial?: string
  pergunta?: string
  rotuloBotao?: string
  energiaInicial?: Energia
  /** Projeto do passo, para sugerir primeiro o que já foi feito nele. */
  projetoId?: string | null
  /** Mostrar verbos e passos anteriores para tocar em vez de digitar. */
  sugerir?: boolean
  /** Oferecer prazo e "só a partir de" (recolhidos; nunca obrigatórios). */
  comDatas?: boolean
  /** Datas já preenchidas ao abrir e depois de salvar (ex.: Rotinas começa em "todo dia"). */
  datasIniciais?: Datas
  /** Rotinas: o passo sempre se repete, então "Não repetir" não é oferecido. */
  sempreRepete?: boolean
  onSalvar: (texto: string, energia: Energia, datas: Datas) => void
  onCancelar?: () => void
  rotuloCancelar?: string
}

export function PassoForm({
  inicial = '',
  pergunta = 'Qual é a próxima ação física e concreta?',
  rotuloBotao = 'Adicionar passo',
  energiaInicial = 3,
  projetoId = null,
  sugerir = true,
  comDatas = true,
  datasIniciais = {},
  sempreRepete = false,
  onSalvar,
  onCancelar,
  rotuloCancelar = 'Cancelar',
}: Props) {
  const [texto, setTexto] = useState(inicial)
  const [energia, setEnergia] = useState<Energia>(energiaInicial)
  const [datas, setDatas] = useState<Datas>(datasIniciais)
  const passos = useStore((s) => s.passos)
  const campo = useRef<HTMLInputElement>(null)
  const idCampo = useId()
  const vago = VAGOS.test(texto)
  const sugestoes = sugerir ? sugestoesDePasso(passos, texto, projetoId) : []

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!texto.trim()) return
        onSalvar(texto.trim(), energia, datas)
        setTexto('')
        setDatas(datasIniciais)
      }}
    >
      <label className="rotulo" htmlFor={idCampo}>
        {pergunta}
      </label>
      <div className="linha">
        <input
          id={idCampo}
          ref={campo}
          autoFocus
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Comece com um verbo: abrir, escrever, enviar, ligar…"
        />
        <BotaoVoz onTexto={setTexto} />
      </div>
      {sugerir && !texto.trim() && (
        <div className="chips" aria-label="Começar com um verbo">
          {VERBOS.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setTexto(`${v} `)
                campo.current?.focus()
              }}
            >
              {v}…
            </button>
          ))}
        </div>
      )}
      {sugestoes.length > 0 && (
        <div className="chips" aria-label={texto.trim() ? 'Passos parecidos que você já escreveu' : 'Passos que você já fez'}>
          {sugestoes.map((s) => (
            <button
              key={s.texto}
              type="button"
              className="sugestao"
              onClick={() => {
                setTexto(s.texto)
                setEnergia(s.energia)
              }}
            >
              <Simbolo c="↺" diz="Repetir" />
              {s.texto}
            </button>
          ))}
        </div>
      )}
      {vago && (
        <p className="dica">
          Isso ainda soa como ideia. O que exatamente suas mãos fariam nos primeiros 2 minutos?
        </p>
      )}
      <label className="rotulo">Quanta energia isso pede?</label>
      <SeletorEnergia valor={energia} onChange={setEnergia} />
      {comDatas && <CamposDeData datas={datas} onChange={setDatas} sempreRepete={sempreRepete} />}
      <div className="linha">
        <Botao variante="acento" type="submit">
          {rotuloBotao}
        </Botao>
        {onCancelar && (
          <button type="button" onClick={onCancelar}>
            {rotuloCancelar}
          </button>
        )}
      </div>
    </form>
  )
}

/** Prazo, "só a partir de" e repetição, recolhidos: a maioria dos passos não precisa disso. */
export function CamposDeData({
  datas,
  onChange,
  aberto = false,
  sempreRepete = false,
}: {
  datas: Datas
  onChange: (d: Datas) => void
  aberto?: boolean
  sempreRepete?: boolean
}) {
  const idPrazo = useId()
  const idInicio = useId()
  const idRepetir = useId()
  const idLugar = useId()
  return (
    <details className="datas-do-passo" open={aberto || Boolean(datas.prazo || datas.aPartirDe || datas.repetir || datas.contexto)}>
      <summary>Datas, repetição e lugar (opcional)</summary>
      <div className="linha">
        <span>
          <label className="rotulo" htmlFor={idPrazo}>
            Prazo
          </label>
          <input id={idPrazo} type="date" value={datas.prazo ?? ''} onChange={(e) => onChange({ ...datas, prazo: e.target.value || undefined })} />
        </span>
        <span>
          <label className="rotulo" htmlFor={idInicio}>
            Só a partir de
          </label>
          <input
            id={idInicio}
            type="date"
            value={datas.aPartirDe ?? ''}
            onChange={(e) => onChange({ ...datas, aPartirDe: e.target.value || undefined })}
          />
        </span>
      </div>
      <label className="rotulo" htmlFor={idRepetir}>
        Repetir
      </label>
      <select
        id={idRepetir}
        value={datas.repetir ?? ''}
        onChange={(e) => onChange({ ...datas, repetir: (e.target.value || undefined) as Datas['repetir'] })}
      >
        {!sempreRepete && <option value="">Não repetir</option>}
        <option value="diario">Todo dia</option>
        <option value="semanal">Toda semana</option>
        <option value="mensal">Todo mês</option>
      </select>
      <label className="rotulo" htmlFor={idLugar}>
        Onde se resolve
      </label>
      <select
        id={idLugar}
        value={datas.contexto ?? ''}
        onChange={(e) => onChange({ ...datas, contexto: (e.target.value || undefined) as Datas['contexto'] })}
      >
        <option value="">Em qualquer lugar</option>
        <option value="trabalho">No trabalho</option>
        <option value="casa">Em casa</option>
      </select>
      <p className="motivo">
        O prazo ajuda o app a encaixar a tarefa no dia; se passar, o app sugere uma nova data, sem cobrança. Um passo que se repete volta sozinho depois de feito,
        e só aparece em Hoje na data seguinte. Com lugar, o passo espera você dizer no foco que está lá.
      </p>
    </details>
  )
}
