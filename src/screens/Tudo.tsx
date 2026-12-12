import { Icone } from '../components/Icone'
import { useNavegacao, type Aba } from '../navegacao'
import { useStore } from '../store'
import { useConfig } from '../stores/config'

/** O que se consulta de vez em quando, numa lista só (docs/superpowers/specs/2026-12-12-celular-hoje-design.md). */
const ATALHOS: { id: Aba; nome: string; diz: string; icone: 'agenda' | 'projetos' | 'agora' | 'lembrete' | 'caixa' | 'historico' | 'ajustes' | 'cronometro' }[] = [
  { id: 'agenda', nome: 'Agenda', diz: 'A semana, compromissos e lembretes', icone: 'agenda' },
  { id: 'projetos', nome: 'Projetos', diz: 'Projetos com linha de chegada', icone: 'projetos' },
  { id: 'tarefas', nome: 'Tarefas', diz: 'Todas as tarefas, com e sem data', icone: 'agora' },
  { id: 'rotinas', nome: 'Rotinas', diz: 'O que se repete', icone: 'lembrete' },
  { id: 'caixa', nome: 'Revisar', diz: 'O que o app guardou por palpite', icone: 'caixa' },
  { id: 'planejar', nome: 'Planejar o dia', diz: 'Montar e refazer o resto do dia', icone: 'cronometro' },
  { id: 'historico', nome: 'Histórico', diz: 'O que foi feito e o tempo gasto', icone: 'historico' },
  { id: 'ajustes', nome: 'Ajustes', diz: 'Aparência, módulos, backup e sincronização', icone: 'ajustes' },
]

export function Tudo() {
  const ir = useNavegacao((n) => n.ir)
  const desligados = useConfig((c) => c.modulosDesligados)
  const revisar = useStore((s) => s.capturas.length + s.passos.filter((p) => p.revisar && !p.feitoEm).length)
  return (
    <section className="tela">
      <ul className="tudo-lista">
        {ATALHOS.filter((a) => !desligados.includes(a.id)).map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => ir(a.id)}>
              <Icone nome={a.icone} />
              <span>
                <b>
                  {a.nome}
                  {a.id === 'caixa' && revisar > 0 && ` · ${revisar}`}
                </b>
                <span className="motivo">{a.diz}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
