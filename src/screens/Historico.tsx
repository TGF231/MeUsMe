import { calibracao, explicarFator } from '../calculos'
import { CheckInForm } from '../components/CheckInForm'
import { Pontos } from '../components/SeletorEnergia'
import { DeNovo } from '../components/DeNovo'
import { TempoGasto } from '../components/TempoGasto'
import { UsoDoComputador } from '../components/UsoDoComputador'
import { useAgora } from '../hooks'
import { HUMORES } from '../rotulos'
import { minutosDoPasso, useStore } from '../store'
import { useAgenda } from '../stores/agenda'
import { dataISO, duracao, hora, hoje, nomeDoDia } from '../util'
import { IconeNoTexto, Simbolo } from '../components/Icone'
import { contagemDasRotinas } from '../rotinas'
import { DIAS_PARADO, passosPorSemana, situacaoDosProjetos } from '../indicadores'

const DIA = 86_400_000

export function Historico() {
  const s = useStore()
  const eventos = useAgenda((a) => a.eventos)
  const agora = useAgora(60_000)
  const projetoDe = (id: string | null) => s.projetos.find((p) => p.id === id)
  const cal = calibracao(s.passos, s.sessoes)
  const rotinas = contagemDasRotinas(s.passos, agora)
  const semanas = passosPorSemana(s.passos, agora)
  const maiorSemana = Math.max(1, ...semanas)
  const situacao = situacaoDosProjetos(s.projetos, s.passos, agora)

  // Resumo: últimos 7 dias
  const desde7 = new Date(agora).setHours(0, 0, 0, 0) - 6 * DIA
  const feitos7 = s.passos.filter((p) => p.feitoEm && p.feitoEm >= desde7)
  const foco7 = s.sessoes.filter((x) => x.inicio >= desde7).reduce((t, x) => t + ((x.fim ?? agora) - x.inicio) / 60_000, 0)
  const manuais7 = feitos7.reduce((t, p) => t + (p.minutosManuais ?? 0), 0)
  const comTempo = feitos7.map((p) => minutosDoPasso(p, s.sessoes, agora)).filter((m) => m >= 1)
  const mediaPorPasso = comTempo.length ? comTempo.reduce((a, b) => a + b, 0) / comTempo.length : 0

  // Tempo por projeto (sessões + minutosManuais), últimos 7 dias
  const porProjeto = new Map<string, number>()
  for (const x of s.sessoes.filter((x) => x.inicio >= desde7)) {
    // Tempo de passo apagado continua contando, mas não como tarefa solta.
    const passo = s.passos.find((p) => p.id === x.passoId)
    const pid = passo ? (passo.projetoId ?? 'soltas') : 'apagados'
    porProjeto.set(pid, (porProjeto.get(pid) ?? 0) + ((x.fim ?? agora) - x.inicio) / 60_000)
  }
  for (const p of feitos7) if (p.minutosManuais) porProjeto.set(p.projetoId ?? 'soltas', (porProjeto.get(p.projetoId ?? 'soltas') ?? 0) + p.minutosManuais)
  const ranking = [...porProjeto.entries()].filter(([, m]) => m >= 1).sort((a, b) => b[1] - a[1])
  const maior = Math.max(1, ...ranking.map(([, m]) => m))

  // Dias com atividade, mais recentes primeiro (máx. 30)
  const dias = new Set<string>()
  for (const p of s.passos) if (p.feitoEm) dias.add(dataISO(p.feitoEm))
  for (const x of s.sessoes) dias.add(dataISO(x.inicio))
  for (const c of s.checkins) dias.add(c.dia)
  const listaDias = [...dias].sort().reverse().slice(0, 30)

  return (
    <section className="tela historico">
      <div className="colunas">
        <div className="col">
          <div className="cartao">
            <h2 className="titulo">Check-in de hoje</h2>
            <CheckInForm />
          </div>

          <UsoDoComputador />

          <div className="cartao">
            <h2 className="rotulo">Palpite × tempo real</h2>
            {cal ? (
              <>
                <p>{explicarFator(cal.fator)}</p>
                <p className="motivo">
                  Com base em {cal.passos} passo{cal.passos === 1 ? '' : 's'} com palpite. Errar a estimativa de tempo é comum, e ver o seu número
                  ajuda a reservar o tempo certo.
                </p>
              </>
            ) : (
              <p className="motivo">
                Ao começar um passo, dê um palpite de quanto ele vai levar. Com alguns palpites, aparece aqui o quanto eles batem com o real.
              </p>
            )}
          </div>

          {rotinas.length > 0 && (
            <div className="cartao">
              <h2 className="rotulo">Rotinas nas últimas 4 semanas</h2>
              {rotinas.map((r) => (
                <div key={r.id} className="linha entre">
                  <span>{r.texto}</span>
                  <span className="motivo">
                    {r.vezes} de {r.esperado} {{ diario: 'dias', semanal: 'semanas', mensal: 'mês' }[r.repetir]}
                  </span>
                </div>
              ))}
              <p className="motivo">Sem sequência para quebrar: uma semana sem fazer só deixa de somar.</p>
            </div>
          )}

          <div className="cartao">
            <h2 className="rotulo">Últimos 7 dias</h2>
            <div className="numeros">
              <span>
                <b>{feitos7.length}</b> passo{feitos7.length === 1 ? '' : 's'} feito{feitos7.length === 1 ? '' : 's'}
              </span>
              <span>
                <b>{duracao(foco7 + manuais7)}</b> de trabalho registrado
              </span>
              {mediaPorPasso > 0 && (
                <span>
                  <b>{duracao(mediaPorPasso)}</b> em média por passo
                </span>
              )}
            </div>
            {ranking.length > 0 && (
              <>
                <h3 className="rotulo">Onde o tempo foi</h3>
                {ranking.map(([pid, m]) => (
                  <div key={pid} className="barra-linha">
                    <div className="linha entre">
                      <span>{pid === 'soltas' ? 'Tarefas soltas' : pid === 'apagados' ? 'Itens apagados' : (projetoDe(pid)?.titulo ?? 'Projeto apagado')}</span>
                      <span className="motivo">{duracao(m)}</span>
                    </div>
                    <div className="barra">
                      <div className="cheia" style={{ width: `${(m / maior) * 100}%` }} />
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>

          {(semanas.some((n) => n > 0) || s.projetos.length > 0) && (
            <div className="cartao">
              <h2 className="rotulo">Como está indo</h2>
              <p className="motivo">Para ver se o jeito de trabalhar está ajudando: compare as semanas entre si, sem meta a bater.</p>
              <div className="semanas" role="img" aria-label={'Passos feitos por semana, da mais antiga para esta: ' + semanas.join(', ')}>
                {semanas.map((n, i) => (
                  <div key={i} className="semana">
                    <span className="valor">{n}</span>
                    <div className="semana-barra">
                      <div className="cheia" style={{ height: `${(n / maiorSemana) * 100}%` }} />
                    </div>
                    <span className="motivo">{i === semanas.length - 1 ? 'Esta' : `${semanas.length - 1 - i} sem.`}</span>
                  </div>
                ))}
              </div>
              {s.projetos.length > 0 && (
                <p className="motivo">
                  Projetos: <b>{situacao.concluidos}</b> concluído{situacao.concluidos === 1 ? '' : 's'}, <b>{situacao.encerrados}</b> encerrado
                  {situacao.encerrados === 1 ? '' : 's'} com o que deram, <b>{situacao.andando}</b> andando e <b>{situacao.parados}</b> parado
                  {situacao.parados === 1 ? '' : 's'} há {DIAS_PARADO} dias ou mais.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="col">
          {listaDias.length === 0 && <p className="vazio-texto">Seu histórico aparece aqui conforme você conclui passos.</p>}
          {listaDias.map((dia) => {
            const inicio = new Date(`${dia}T00:00:00`).getTime()
            const fim = inicio + DIA
            const checkin = s.checkins.find((c) => c.dia === dia)
            const feitos = s.passos.filter((p) => p.feitoEm && p.feitoEm >= inicio && p.feitoEm < fim).sort((a, b) => a.feitoEm! - b.feitoEm!)
            const sessoesDoDia = s.sessoes.filter((x) => x.inicio >= inicio && x.inicio < fim)
            const foco = sessoesDoDia.reduce((t, x) => t + ((x.fim ?? agora) - x.inicio) / 60_000, 0)
            const registrado = foco + feitos.reduce((t, p) => t + (p.minutosManuais ?? 0), 0)
            // Passos com sessões neste dia, mas não concluídos nele
            const trabalhados = [...new Set(sessoesDoDia.map((x) => x.passoId))]
              .filter((id) => !feitos.some((p) => p.id === id))
              .map((id) => ({
                passo: s.passos.find((p) => p.id === id),
                minutos: sessoesDoDia.filter((x) => x.passoId === id).reduce((t, x) => t + ((x.fim ?? agora) - x.inicio) / 60_000, 0),
              }))
              .filter((t) => t.passo && t.minutos >= 1)
            const compromissos = eventos.filter((e) => !e.diaInteiro && e.inicio >= inicio && e.inicio < fim && e.fim <= agora).sort((a, b) => a.inicio - b.inicio)

            return (
              <div key={dia} className={`cartao dia-historico ${dia === hoje() ? 'hoje' : ''}`}>
                <div className="linha entre">
                  <b>{nomeDoDia(dia)}</b>
                  <span className="motivo">
                    {checkin && (
                      <>
                        {HUMORES[checkin.humor]} · <Pontos energia={checkin.energia} /> ·{' '}
                      </>
                    )}
                    {registrado >= 1 ? `${duracao(registrado)} registrados` : 'sem tempo registrado'}
                  </span>
                </div>
                {checkin?.frase && <p className="frase">“{checkin.frase}”</p>}

                {feitos.map((p) => (
                  <div key={p.id} className="registro">
                    <span className="flex">
                      <Simbolo c="✓" diz="Feito" />
                      {p.texto}
                      <span className="motivo"> · {projetoDe(p.projetoId)?.titulo ?? 'tarefa solta'} · {hora(p.feitoEm!)}</span>
                    </span>
                    <TempoGasto passo={p} />
                    <DeNovo passo={p} />
                  </div>
                ))}
                {trabalhados.map(({ passo, minutos }) => (
                  <div key={passo!.id} className="registro andamento">
                    <span className="flex">
                      <IconeNoTexto nome="cronometro" diz="Em andamento" />
                      {passo!.texto}
                      <span className="motivo"> · {passo!.feitoEm ? 'concluído em outro dia' : 'ainda em andamento'}</span>
                    </span>
                    <span className="tempo">{duracao(minutos)}</span>
                  </div>
                ))}
                {compromissos.map((e) => (
                  <div key={e.id} className="registro compromisso">
                    <span className="flex">
                      <IconeNoTexto nome="agenda" diz="Compromisso" />
                      {e.titulo}
                      <span className="motivo"> · {hora(e.inicio)}</span>
                    </span>
                    <span className="tempo">{duracao((e.fim - e.inicio) / 60_000)}</span>
                  </div>
                ))}
                {feitos.length === 0 && trabalhados.length === 0 && compromissos.length === 0 && (
                  <p className="motivo">Nenhum passo registrado neste dia. Tudo bem: descansar também conta.</p>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
