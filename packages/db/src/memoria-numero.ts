// Memória do número (decisão #417): histórico resumido por TELEFONE, qualquer que seja o usuário, SDR ou Business que o usou.
// Guarda totais por mês (por espaço de uso), os últimos acontecimentos e quem usou. Regras puras, sem acesso ao banco.
import { classificarSaude, type Saude } from "./saude";

/** Totais de um espaço (sessão) num mês. `u` = dono (usuário) do espaço. */
export type TotaisMes = { u: string; env: number; fal: number; sem: number; resp: number; sair: number; que: number; blo: number };
export type MesesNumero = Record<string, Record<string, TotaisMes>>; // "AAAA-MM" -> sessaoId -> totais
export type EventoNumero = { em: string; t: "QUEDA" | "BLOQUEIO" | "PRIMEIRA" | "TROCA"; c?: number; u?: string; x?: string };
export type UsoNumero = { u: string; tipo: "Individual" | "Business" | "SDR"; em: string };

export const MAX_EVENTOS = 20;
export const MAX_USOS = 10;
/** Meses com detalhe; os mais antigos entram em "antes" (um único total) para o registro não crescer. */
export const MAX_MESES = 12;
export const ANTES = "antes";
const DIA = 86_400_000;

export const mesDe = (d: Date) => d.toISOString().slice(0, 7);
export const vazioTotais = (u = ""): TotaisMes => ({ u, env: 0, fal: 0, sem: 0, resp: 0, sair: 0, que: 0, blo: 0 });

/** Junta os meses antigos num total único, para o histórico ficar sempre pequeno. */
export function podarMeses(meses: MesesNumero): MesesNumero {
  const chaves = Object.keys(meses).filter((k) => k !== ANTES).sort();
  if (chaves.length <= MAX_MESES) return meses;
  const novo: MesesNumero = { ...meses };
  for (const k of chaves.slice(0, chaves.length - MAX_MESES)) {
    const alvo = (novo[ANTES] ??= {});
    for (const [sessao, t] of Object.entries(novo[k]!)) {
      const a = (alvo[sessao] ??= vazioTotais(t.u));
      for (const c of ["env", "fal", "sem", "resp", "sair", "que", "blo"] as const) a[c] += t[c];
    }
    delete novo[k];
  }
  return novo;
}

/** Soma todos os espaços de um mês (ou só os de um usuário, para a tela dele). */
export function somarMes(mes: Record<string, TotaisMes> | undefined, usuarioId?: string): TotaisMes {
  const t = vazioTotais();
  for (const x of Object.values(mes ?? {})) {
    if (usuarioId && x.u !== usuarioId) continue;
    for (const c of ["env", "fal", "sem", "resp", "sair", "que", "blo"] as const) t[c] += x[c];
  }
  return t;
}

/** Peso de cada mês na nota: mês atual 3, anterior 2, mais antigos 1 (o recente pesa mais, o passado não some). */
export function pesoDoMes(chave: string, agora: Date): number {
  const atual = mesDe(agora);
  const ant = mesDe(new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth() - 1, 1)));
  return chave === atual ? 3 : chave === ant ? 2 : 1;
}

export type EntradaMemoria = { meses: MesesNumero; eventos: EventoNumero[] };

/** Saúde do número pelo histórico inteiro (taxas ponderadas); quedas/bloqueios valem pelos últimos 7 dias, como na decisão #416. */
export function saudeDoHistorico(m: EntradaMemoria, agora = new Date()): Saude {
  let env = 0, fal = 0, sem = 0, resp = 0, sair = 0, totalEnv = 0;
  for (const [chave, mes] of Object.entries(m.meses)) {
    const p = chave === ANTES ? 1 : pesoDoMes(chave, agora);
    const t = somarMes(mes);
    env += t.env * p; fal += t.fal * p; sem += t.sem * p; resp += t.resp * p; sair += t.sair * p; totalEnv += t.env;
  }
  const desde = agora.getTime() - 7 * DIA;
  const rec = m.eventos.filter((e) => new Date(e.em).getTime() >= desde);
  const s = classificarSaude(Math.round(env), Math.round(fal), Math.round(sem), Math.round(resp), Math.round(sair),
    rec.filter((e) => e.t === "QUEDA").length, rec.filter((e) => e.t === "BLOQUEIO").length);
  // O mínimo de 20 envios vale pelo total real (o peso só serve para as taxas)
  const final = totalEnv < 20 && s.nivel !== "ruim" && s.nivel !== "atencao" ? { ...s, nivel: "poucos-dados" as const, rotulo: "Poucos dados" } : s;
  return { ...final, enviados7d: totalEnv, enviadosTotal: totalEnv, historico: true };
}

/** Dias desde a primeira conexão do número (pelo histórico): o aquecimento não recomeça ao trocar de usuário. */
export function diasDoNumero(primeiraConexaoEm: Date | null | undefined, agora = new Date()): number {
  return primeiraConexaoEm ? Math.max(0, Math.floor((agora.getTime() - primeiraConexaoEm.getTime()) / DIA)) : 0;
}

/** Acrescenta um acontecimento, mantendo só os mais recentes. */
export function addEvento(eventos: EventoNumero[], e: EventoNumero): EventoNumero[] {
  return [e, ...eventos].slice(0, MAX_EVENTOS);
}

/** Soma o histórico inteiro (todos os meses e espaços). */
export function somarTudo(meses: MesesNumero): TotaisMes {
  const t = vazioTotais();
  for (const mes of Object.values(meses)) {
    const x = somarMes(mes);
    for (const c of ["env", "fal", "sem", "resp", "sair", "que", "blo"] as const) t[c] += x[c];
  }
  return t;
}
