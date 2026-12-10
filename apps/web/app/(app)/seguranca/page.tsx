// Segurança (decisões #105 e #166): verificação em duas etapas, opcional, para todos os perfis.
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import Cabecalho from "@/components/app/Cabecalho";
import { obterSessao } from "@/lib/auth/session";
import DoisFatores from "./DoisFatores";
import MeuNome from "./MeuNome";
import { protegerTela } from "@/lib/auth/tela";

export const dynamic = "force-dynamic";

export default async function SegurancaPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const s = await obterSessao();
  if (!s) redirect("/login");
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo="Sistema • Segurança" titulo="Segurança" descricao="Proteja a sua conta com a verificação em duas etapas: além da senha, um código do app autenticador do seu celular." /></CabecalhoFixo><AreaRolagem>
      <div className="card p-4 mt-3 max-w-[720px]">
        <MeuNome nome={s.usuario.nome} />
      </div>
      <div className="card p-4 mt-3 max-w-[720px]">
        <DoisFatores ativo={s.usuario.doisFatoresAtivo} restantes={s.usuario.doisFatoresCodigos.length} />
      </div>
    </AreaRolagem></PaginaFixa>
  );
}
