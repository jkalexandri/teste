// Alerta ao Super Admin quando o número da plataforma cai (decisão #143 — A7).
// Não usa o WhatsApp (é justamente o que caiu): vai por notificação no celular (app) e por e-mail (Resend).
// O e-mail precisa de RESEND_API_KEY (e EMAIL_FROM) no .env do serviço; sem a chave, só a notificação sai.
import type { Logger } from "pino";
import { prisma } from "@filapro/db";
import { enviarPush } from "./push.js";
import { reservarAviso } from "./aviso-unico.js";
import { canaisDoSuperAdmin } from "@filapro/db/src/avisos-tipos.ts";

export function criarAlertaSuperAdmin(log: Logger) {
  /** `chave` identifica o acontecimento: o mesmo alerta nunca sai duas vezes para o mesmo Super Admin (decisão #422).
   *  `tipoId` = tipo do painel de Avisos (decisão #439): plataforma-numero, quedas-massa ou ip-problema.
   *  Sem tipo, vale "plataforma-numero" (o uso original deste alerta). */
  return async (texto: string, chaveAviso?: string, tipoId = "plataforma-numero") => {
    const admins = await prisma.usuario.findMany({ where: { cargo: "SUPERADMIN", status: "ATIVO" }, select: { id: true, email: true } });
    // Celular só para os Super Admins com o celular desse aviso ligado no painel de Avisos; o e-mail continua saindo sempre
    const { celularIds } = await canaisDoSuperAdmin(tipoId);
    const chave = process.env.RESEND_API_KEY;
    const de = process.env.EMAIL_FROM || "FilaPro Leads <nao-responda@filaproleads.com.br>";
    if (!chave) log.warn("alerta da plataforma: RESEND_API_KEY não definida no serviço — e-mail não enviado (só a notificação no celular)");
    for (const a of admins) {
      if (!(await reservarAviso(a.id, chaveAviso))) continue; // mesmo acontecimento já avisado: nem push nem e-mail
      if (celularIds.includes(a.id)) await enviarPush(a.id, texto, "/numero-plataforma", { canalDecidido: true }).catch(() => undefined);
      if (!chave) continue;
      const html = `<p>${texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>")}</p>`;
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: de, to: [a.email], subject: "FilaPro Leads — número da plataforma", html, text: texto }),
        signal: AbortSignal.timeout(15_000),
      }).then((r) => { if (!r.ok) log.warn({ status: r.status }, "alerta da plataforma: Resend recusou o e-mail"); })
        .catch((e) => log.warn({ e }, "alerta da plataforma: e-mail não enviado"));
    }
  };
}
