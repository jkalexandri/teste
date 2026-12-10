// Leads de anúncios (etapa 10b — decisões #82, #84, #90 e #94): endereço secreto, instruções e últimos recebidos.
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { prisma, Cargo } from "@filapro/db";
import Cabecalho from "@/components/app/Cabecalho";
import { obterSessao } from "@/lib/auth/session";
import { formatarTelefone } from "@/lib/telefone";
import TelaAnuncios from "./TelaAnuncios";
import { protegerTela } from "@/lib/auth/tela";

export const dynamic = "force-dynamic";
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://filaproleads.com.br";

export default async function LeadsAnunciosPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const s = await obterSessao();
  if (!s || s.usuario.cargo === Cargo.ADMIN_EMPRESA) redirect("/dashboard");
  const u = s.usuario;
  const incluido = u.cargo === Cargo.SUPERADMIN || !!u.empresa?.leadsAnuncios;
  const recebidos = await prisma.leadAnuncio.findMany({ where: { usuarioId: u.id }, orderBy: { recebidoEm: "desc" }, take: 50 });
  const produtos = await prisma.produto.findMany({ where: { id: { in: recebidos.map((r) => r.produtoId).filter((x): x is string => !!x) } }, select: { id: true, nome: true } });
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Configurações • Leads de anúncios"
        titulo="Leads de anúncios"
        descricao="Leads do Google Ads e do Facebook/Instagram entram sozinhos na sua lista e a IA já começa o atendimento pelo seu WhatsApp."
      /></CabecalhoFixo><AreaRolagem>
      <TelaAnuncios
        incluido={incluido}
        endereco={u.tokenAnuncios ? `${SITE}/api/anuncios/${u.tokenAnuncios}` : null}
        recebidos={recebidos.map((r) => ({
          id: r.id, origem: r.origem, nome: r.nome, telefone: /^\d{10,15}$/.test(r.telefone) ? formatarTelefone(r.telefone) : r.telefone,
          assunto: r.assunto.split("\n")[0] ?? "", status: r.status, erro: r.erro, recebidoEm: r.recebidoEm.toISOString(), leadId: r.leadId, produto: r.produto, produtoNome: produtos.find((p) => p.id === r.produtoId)?.nome ?? null,
        }))}
      />
    </AreaRolagem></PaginaFixa>
  );
}
