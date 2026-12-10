// Telas do SDR que ainda não foram entregues: mostram em que etapa chegam (decisão #256).
import { notFound } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { headers } from "next/headers";
import { protegerTela } from "@/lib/auth/tela";
import { menuSdr } from "@/lib/menu";
import Cabecalho from "@/components/app/Cabecalho";

export const dynamic = "force-dynamic";

export default async function SecaoSdr() {
  const sessao = await protegerTela();
  const caminho = (await headers()).get("x-pathname") || "";
  const item = menuSdr(sessao.usuario.cargo).find((i) => i.href === caminho);
  if (!item) notFound();
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho rotulo={item.grupo} titulo={item.label} /></CabecalhoFixo><AreaRolagem>
      <div className="card p-4 mt-3">
        <p className="text-[13px] font-bold">Esta tela será entregue na etapa {item.etapa} do SDR.</p>
        <p className="help mt-1">O menu do SDR e o acesso já funcionam; o conteúdo desta tela ainda não foi construído.</p>
      </div>
    </AreaRolagem></PaginaFixa>
  );
}
