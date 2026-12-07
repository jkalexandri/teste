// Leitura e validação de IPs (proxies) em texto — SEM "server-only", para a tela e o servidor usarem a mesma regra (decisão #356).

const REGEX_HOST = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?)$/;
export const enderecoValido = (e: string) => REGEX_HOST.test(e) && e.length <= 253;
export const portaValida = (p: number) => Number.isInteger(p) && p >= 1 && p <= 65535;

export type DadosIp = { endereco: string; porta: number; usuario: string; senha: string };

/**
 * Uma linha colada: "ip:porta:usuario:senha" ou "usuario:senha@ip:porta" (usuário e senha são opcionais).
 * No formato com dois-pontos, tudo o que vem depois do usuário é a senha (a senha pode ter ":" dentro).
 */
export function lerLinhaIp(linha: string): DadosIp | null {
  const t = linha.trim();
  if (!t) return null;
  if (t.includes("@")) {
    const m = t.match(/^(?:([^:@]*):?([^@]*)@)?([^:@\s]+):(\d{1,5})$/);
    if (!m) return null;
    const r = { endereco: m[3]!, porta: Number(m[4]), usuario: m[1] ?? "", senha: m[2] ?? "" };
    return enderecoValido(r.endereco) && portaValida(r.porta) ? r : null;
  }
  const p = t.split(":");
  if (p.length < 2) return null;
  const r = { endereco: p[0]!.trim(), porta: Number(p[1]), usuario: (p[2] ?? "").trim(), senha: p.slice(3).join(":").trim() };
  return enderecoValido(r.endereco) && portaValida(r.porta) ? r : null;
}
