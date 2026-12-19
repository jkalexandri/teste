// Avisos (etapa 10b — decisões #81 e #94): o usuário escolhe o número e quais avisos quer receber.
import { redirect } from "next/navigation";
import CabecalhoFixo, { PaginaFixa, AreaRolagem } from "@/components/app/CabecalhoFixo";
import { Cargo, prisma } from "@filapro/db";
import Cabecalho from "@/components/app/Cabecalho";
import { obterSessao } from "@/lib/auth/session";
import { formatarTelefone } from "@/lib/telefone";
import FormAvisos, { type LinhaAviso } from "./FormAvisos";
import { TIPOS_AVISO, canaisPara, lerMapaCanais } from "@filapro/db/src/avisos-tipos";
import { protegerTela } from "@/lib/auth/tela";

export const dynamic = "force-dynamic";

export default async function AvisosPage() {
  await protegerTela(); // trava da tela antes de qualquer dado (decisão #130)
  const s = await obterSessao();
  if (!s) redirect("/login");
  const u = s.usuario;
  const admin = u.cargo === Cargo.ADMIN_EMPRESA;
  const aparelhos = await prisma.pushInscricao.count({ where: { usuarioId: u.id } }); // aparelhos com o app ativado
  // Painel de Avisos (decisão #439): todos os avisos que a pessoa pode receber, com o estado de cada canal
  const ehSuper = u.cargo === Cargo.SUPERADMIN;
  const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { avisosFixos: true } });
  const linha = (t: (typeof TIPOS_AVISO)[number], travado: boolean, c: { whatsapp: boolean; celular: boolean }): LinhaAviso =>
    ({ id: t.id, grupo: t.grupo, icone: t.icone, rotulo: t.rotulo, exemplo: t.exemplo, travado, w: c.whatsapp, c: c.celular, padrao: t.padrao });
  const avisos = TIPOS_AVISO
    .filter((t) => ehSuper || t.controle !== "plataforma")
    .map((t) => linha(t, !ehSuper && t.controle === "fixo", canaisPara(u, t.id, cfg?.avisosFixos)))
    // Fixo que o Super Admin desligou nos dois canais para todos: some da tela do usuário
    .filter((a) => !a.travado || a.w || a.c);
  const mapaFixos = lerMapaCanais(cfg?.avisosFixos);
  const fixos = ehSuper
    ? TIPOS_AVISO.filter((t) => t.controle === "fixo").map((t) => linha(t, false, { whatsapp: mapaFixos[t.id]?.w ?? true, celular: mapaFixos[t.id]?.c ?? true }))
    : undefined;
  return (
    <PaginaFixa>
      <CabecalhoFixo><Cabecalho
        rotulo="Configurações • Avisos"
        titulo="Avisos"
        descricao={admin
          ? "Escolha, aviso por aviso, se recebe no WhatsApp e no celular. Você recebe os avisos de todos os usuários da empresa."
          : "Escolha, aviso por aviso, se recebe no WhatsApp e no celular. Os avisos saem pelo número da plataforma."}
      /></CabecalhoFixo><AreaRolagem>
      <FormAvisos
        inicial={{
          numeroAvisos: u.numeroAvisos ? formatarTelefone(u.numeroAvisos) : "",
          whatsapp: u.whatsapp ? formatarTelefone(u.whatsapp) : "", aparelhos,
          avisos, fixos, silencioAtivo: u.silencioAtivo, silencioDe: u.silencioDe, silencioAte: u.silencioAte, ultimoAvisoEm: u.ultimoAvisoEm?.toISOString() ?? null,
        }}
      />
    </AreaRolagem></PaginaFixa>
  );
}
