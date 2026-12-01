// Modo manutenção dentro das rotas da API que NÃO passam pelo middleware (decisões #230 e #231).
// O middleware do Next.js 15 copia o corpo das requisições e, com arquivos e várias requisições juntas, a cópia se perde
// ("Response body object should not be disturbed or locked" / "Escolha um arquivo"). As rotas que recebem arquivo ficam fora do
// `matcher` do middleware e chamam esta função no começo, que faz o mesmo que o middleware fazia: durante a atualização, só o
// Super Admin continua usando; os demais recebem 503 com a mesma resposta de antes.
import "server-only";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_SESSAO } from "@/lib/auth/session";
import { MSG_MANUTENCAO, emManutencao, tokenDeSuperAdmin } from "@/lib/manutencao";

/** Devolve a resposta 503 se o sistema está em manutenção e quem chamou não é Super Admin; senão, null (pode seguir). */
export async function recusarEmManutencao(): Promise<NextResponse | null> {
  if (!(await emManutencao())) return null;
  const token = (await cookies()).get(COOKIE_SESSAO)?.value;
  if (await tokenDeSuperAdmin(token)) return null;
  return NextResponse.json(
    { ok: false, manutencao: true, mensagem: MSG_MANUTENCAO, erro: MSG_MANUTENCAO },
    { status: 503, headers: { "x-manutencao": "1", "retry-after": "60" } },
  );
}
