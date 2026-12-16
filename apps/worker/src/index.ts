// Serviço 24/7 do FilaPro Leads (VPS — api.filaproleads.com.br).
// Mantém as sessões do WhatsApp ligadas mesmo com ninguém logado no site.
import pino from "pino";
import { prisma, Cargo } from "@filapro/db";
import { config } from "./config.js";
import { GerenciadorSessoes, SESSAO_PLATAFORMA } from "./sessoes.js";
import { criarApi } from "./api.js";
import { MotorDisparos } from "./disparos.js";
import { Aprendizado } from "./aprender.js";
import { Atendente } from "./conversas.js";
import { Avisador } from "./avisos.js";
import { Roleta } from "./roleta.js";
import { MotorSdr } from "./sdr-motor.js";
import { FilaFotos } from "./fila-fotos.js";
import { VerificadorWhatsapp } from "./verificador-whatsapp.js";
import { ImportadorLeads } from "./importacoes.js";
import { AvisoQueda } from "./aviso-queda.js";
import { QuedaEmMassa } from "./queda-em-massa.js";
import { ProxiesWhatsapp } from "./proxy.js";
import { GestorIps, MSG_IP_LIBERADO } from "./ips.js";
import { MonitorIp, lerIpReal } from "./monitor-ip.js";
import { FilaPlataforma } from "./fila-plataforma.js";
import { AtendenteSuporte } from "./suporte-ia.js";
import { VigiaIA } from "./vigia-ia.js";
import { registrarNumerosRepetidos } from "./numero-unico.js";
import { VigiaChaves } from "./chaves-whatsapp.js";
import { EncerradorSuporte } from "./encerrar-suporte.js";
import { criarAlertaSuperAdmin } from "./alerta-super.js";
import { reservarAviso } from "./aviso-unico.js";
import { donoDaSessao } from "./numeros.js";
import { AtendenteInteressados } from "./interessados.js";
import { enviarPush } from "./push.js";
import { canaisDoSuperAdmin } from "@filapro/db/src/avisos-tipos.ts";
import { Disponibilidade } from "./disponibilidade.js";
import { Instancia } from "./instancia.js";

const log = pino({ level: config.nivelLog });
// Proxy de saída (decisão #217): endereço inválido derruba o serviço ao ligar, com mensagem clara e sem mostrar credenciais
const proxies = new ProxiesWhatsapp(config.proxyWhatsapp, config.proxyWhatsappSessoes);
if (proxies.ativo) log.info(proxies.resumo(), "proxy do WhatsApp ligado");
const gestorIps = new GestorIps(log.child({ modulo: "ips" }), undefined, (donoId: string, texto: string): Promise<unknown> => avisador.avisarConexao(donoId, texto));
const sessoes = new GerenciadorSessoes(config.chaveCripto, log, { proxy: (id) => proxies.para(id), resolverIp: (id) => gestorIps.resolver(id), liberarIp: (id) => gestorIps.liberar(id) });
// Empresa | IA (etapa 9b): lê sites, PDFs e imagens e monta a ficha da empresa
const aprendizado = new Aprendizado(log.child({ modulo: "aprender" }), config.pastaArquivos);
// Tudo pelo número da plataforma passa pela fila (decisão #143): cadência, limite por dia e validade
const filaPlataforma = new FilaPlataforma(log.child({ modulo: "fila-plataforma" }), {
  enviarTexto: (para, texto) => sessoes.enviarTexto(SESSAO_PLATAFORMA, para, texto),
  conectado: () => sessoes.conectado(SESSAO_PLATAFORMA),
});
const notificar = (para: string, texto: string) => filaPlataforma.enfileirar(para, texto, "NORMAL");
const notificarSuperAdmin = (para: string, texto: string) => filaPlataforma.enfileirar(para, texto, "ALTA");
// Conversas IA (etapa 10): a IA atende quem responde
// Avisos do usuário (etapa 10b): Quente, anúncio e respondeu, com resumo a cada 10 minutos
const avisador = new Avisador(log.child({ modulo: "avisos" }), { notificar });
// Teste de WhatsApp na importação de leads e nos leads de anúncios (decisão #213)
const verificadorWhatsapp = new VerificadorWhatsapp(sessoes, log.child({ modulo: "verificacao" }));
const importador = new ImportadorLeads(log.child({ modulo: "importacoes" }), verificadorWhatsapp);
const atendente = new Atendente(sessoes, log.child({ modulo: "conversas" }), { pastaArquivos: config.pastaArquivos, notificar, avisos: avisador, verificador: verificadorWhatsapp });
// Roleta de leads das redes sociais (decisão #198)
// Fila lenta de fotos de perfil (decisão #284): leads com WhatsApp confirmado e sem foto buscada
const filaFotos = new FilaFotos(sessoes, log.child({ modulo: "fila-fotos" }), { pastaArquivos: config.pastaArquivos });
const roleta = new Roleta(log.child({ modulo: "roleta" }), { conectado: (id) => sessoes.conectado(id), atender: (id) => atendente.atenderAnuncio(id), avisarAdmins: (empresaId, texto, chave) => avisador.avisarAdminsDaEmpresa(empresaId, texto, chave) });
// Chat para interessados (decisão #104): a IA responde quem ainda não é cliente; se não souber, avisa o Super Admin
// Avisa o Super Admin (WhatsApp de avisos, prioridade alta, e notificação no celular)
const avisarSuperAdmin = async (texto: string, url: string, chave?: string, tipoId = "interessado") => {
  // Trava geral (decisão #422): o mesmo acontecimento não avisa duas vezes o Super Admin (WhatsApp nem app)
  if (!(await reservarAviso("super-admin", chave))) return;
  // Painel de Avisos (decisão #439): cada canal só sai se o Super Admin deixou ligado para este tipo
  const canais = await canaisDoSuperAdmin(tipoId);
  const cfg = await prisma.configVenda.findUnique({ where: { id: "config" } });
  if (canais.whatsapp && cfg?.numeroAvisos) await notificarSuperAdmin(cfg.numeroAvisos, texto).catch(() => undefined);
  for (const id of canais.celularIds) await enviarPush(id, texto, url, { canalDecidido: true }).catch(() => undefined);
};
const interessados = new AtendenteInteressados(log.child({ modulo: "interessados" }), {
  avisarSuporte: (texto, chave, tipoId) => avisarSuperAdmin(texto, "/atendimento?aba=interessados", chave, tipoId ?? "interessado"),
});
// IA no suporte dos clientes (decisão #146): responde pelo botão Suporte; passa para o atendente quando preciso
const suporteIA = new AtendenteSuporte(log.child({ modulo: "suporte-ia" }), { avisarSuporte: avisarSuperAdmin });
// Tamanho das chaves do WhatsApp (decisão #155 — B3): resumo semanal e aviso nos Logs do Super Admin; não apaga nada
const vigiaChaves = new VigiaChaves(log.child({ modulo: "chaves-whatsapp" }));
// Atendimento do suporte encerrado por inatividade do cliente (10 min — decisão #156)
const encerradorSuporte = new EncerradorSuporte(log.child({ modulo: "encerrar-suporte" }));
// Uptime medido para a pílula de status do login (decisão #109)
const disponibilidade = new Disponibilidade(log.child({ modulo: "disponibilidade" }));
// Vigia do atendimento por IA (decisão #149): avisa o Super Admin quando um dos 4 pontos muda de cor
// e, ao religar um ponto, a IA atende quem ficou esperando
const vigiaIA = new VigiaIA(log.child({ modulo: "vigia-ia" }), {
  avisar: (texto, tipoId) => avisarSuperAdmin(texto, "/inteligencia-artificial", undefined, tipoId ?? "vigia-ia"),
  aoReligar: async (ponto) => {
    if (ponto === "LEADS") await atendente.religouLeads();
    else if (ponto === "VISITANTE") await interessados.religou();
    else if (ponto === "SUPORTE") await suporteIA.religou();
  },
});
const api = criarApi(sessoes, config.token, log, config.pastaArquivos, aprendizado, atendente, interessados, filaPlataforma, suporteIA, vigiaIA, encerradorSuporte, roleta, importador);
// Motor de disparos (etapa 8b): envia as campanhas seguindo o Antibloqueio, 24/7.
const motor = new MotorDisparos(sessoes, log.child({ modulo: "disparos" }), {
  pastaArquivos: config.pastaArquivos,
  // Avisos automáticos ao usuário saem pelo número da plataforma (decisões #51 e #70)
  notificar,
  // Início e fim de campanha: aviso na hora no WhatsApp que recebe os avisos (decisão #197)
  avisoCampanha: (tipo, donoId, texto, chave) => avisador.avisarCampanha(tipo, donoId, texto, chave),
  aoEnviar: (leadId, conteudo, arquivoId, sessaoId, waId) => atendente.registrarCampanha(leadId, conteudo, arquivoId, sessaoId, waId),
});
// Motor do SDR (decisão #264): contatos, respostas da IA e retorno de 48 h pelo número dedicado do SDR
const motorSdr = new MotorSdr(sessoes, log.child({ modulo: "sdr" }), { pastaArquivos: config.pastaArquivos, atender: (id) => atendente.atenderAnuncio(id), avisarUsuario: (donoId, texto, chave, tipoId) => avisador.avisarSempre(donoId, texto, chave, tipoId) });
sessoes.aoReceberSdr = (id, mensagens, baixar) => motorSdr.receber(id, mensagens, baixar);
// Vários números por usuário (etapa 10c): cada mensagem é do usuário dono do número que recebeu
sessoes.aoReceber = async (sessaoId, telefone, texto, extra) => {
  const dono = await donoDaSessao(sessaoId);
  if (!dono) return; // número da plataforma
  await motor.registrarResposta(dono, telefone, texto);
  await atendente.receber(sessaoId, dono, telefone, extra);
};
// Aviso de número caído (decisão #142): 3 min fora, na volta, 2 h fora e desconexão de vez
const avisoQueda = new AvisoQueda(log.child({ modulo: "aviso-queda" }), (donoId, texto, chave) => avisador.avisarSempre(donoId, texto, chave), { enviarSuper: criarAlertaSuperAdmin(log) });
sessoes.aoVoltar = (s) => avisoQueda.voltou(s);
// Vários números caindo juntos (ex.: erro 405 do WhatsApp): avisa o Super Admin no celular, uma vez por hora (decisão #216)
const quedaEmMassa = new QuedaEmMassa(criarAlertaSuperAdmin(log));
sessoes.aoCair = (id, codigo) => void quedaEmMassa.registrar(id, codigo);
// Monitor de bloqueio de IP (decisão #218): testa o IP da VPS e cada proxy configurado
const monitorIp = new MonitorIp(log.child({ modulo: "monitor-ip" }), {
  alvos: async () => [
    { alvo: "vps", rotulo: "IP da VPS" },
    ...proxies.todos().map((p) => ({ alvo: `proxy:${p.rotulo}`, rotulo: `proxy ${p.rotulo}`, agente: p.agente })),
    ...(await gestorIps.alvosDoMonitor().catch(() => [])), // IPs cadastrados na tela IPs (decisão #413)
  ],
  lerIp: (a) => lerIpReal(a.agente),
  enviar: criarAlertaSuperAdmin(log),
});
sessoes.aoDesconectarDeVez = (s, motivo) => avisoQueda.desconectou(s, motivo);
sessoes.aoConectar = async (sessaoId) => {
  const dono = await donoDaSessao(sessaoId);
  if (dono) await atendente.aoConectar(dono);
};

// Só um serviço 24/7 por vez (decisão #133): espera a vez antes de abrir a API e os números
const instancia = new Instancia(log);

async function iniciar() {
  await instancia.aguardarVez();
  // Se outro serviço assumir (este travou mais de 60 s), este para sem mexer nos números
  instancia.iniciarBatimento(() => { sessoes.encerrarTudo(); process.exit(1); });
  await api.listen({ port: config.porta, host: config.host });
  log.info(`Serviço no ar em http://${config.host}:${config.porta}`);
  // Os números reconectam aos poucos em segundo plano (decisão #154): o serviço NÃO espera todos para subir o resto
  void sessoes.iniciarTodas().catch((e) => log.error({ e }, "falha ao reconectar as sessões"));
  // IPs dos WhatsApp (decisão #320): libera quem esperava vaga e migra os números legados aos poucos
  const alertaIps = criarAlertaSuperAdmin(log);
  gestorIps.iniciar({
    aoLiberar: async (id, temLogin) => {
      if (temLogin) await sessoes.conectar(id, undefined, true);
      else await prisma.whatsappSessao.updateMany({ where: { id }, data: { erro: MSG_IP_LIBERADO } });
    },
    aoMigrar: (id) => sessoes.reconectarAgora(id),
    aoCair: (id) => sessoes.reconectarAgora(id), // fecha a conexão pelo IP que caiu; o número espera a vez da troca
    alerta: alertaIps,
    aoFaltarVaga: (qtd) => alertaIps(`IPs dos WhatsApp: ${qtd} número(s) aguardando liberação por falta de vaga. Cadastre mais IPs na tela IPs.`, undefined, "ip-problema"),
  });
  // Números que já estavam repetidos (decisão #152): só registra nos Logs do Super Admin, sem desconectar ninguém
  void registrarNumerosRepetidos().catch((e) => log.error({ e }, "falha ao conferir números repetidos"));
  atendente.iniciar();
  avisador.iniciar();
  roleta.iniciar();
  importador.iniciar();
  monitorIp.iniciar();
  avisoQueda.iniciar();
  sessoes.memoria.iniciar();
  filaPlataforma.iniciar();
  if (config.filaFotos && config.disparos) filaFotos.iniciar();
  vigiaIA.iniciar();
  vigiaChaves.iniciar();
  encerradorSuporte.iniciar();
  disponibilidade.iniciar();
  if (config.disparos) { motor.iniciar(); motorSdr.iniciar(); }
  else log.warn("Disparos desligados (DISPAROS=desligado) — use só em testes locais.");
}

// Desligamento limpo (pm2 restart / reinício da VPS): fecha sem deslogar o WhatsApp.
async function desligar(sinal: string) {
  log.info({ sinal }, "desligando");
  motor.parar();
  motorSdr.parar();
  atendente.parar();
  avisador.parar();
  roleta.parar();
  importador.parar();
  monitorIp.parar();
  avisoQueda.parar();
  sessoes.memoria.parar();
  filaPlataforma.parar();
  filaFotos.parar();
  vigiaIA.parar();
  vigiaChaves.parar();
  encerradorSuporte.parar();
  disponibilidade.parar();
  sessoes.encerrarTudo();
  await api.close().catch(() => undefined);
  await instancia.liberar(); // o próximo serviço assume na hora
  await prisma.$disconnect().catch(() => undefined);
  process.exit(0);
}
process.on("SIGINT", () => void desligar("SIGINT"));
process.on("SIGTERM", () => void desligar("SIGTERM"));
// Um erro inesperado numa sessão não pode derrubar as outras.
process.on("unhandledRejection", (e) => log.error({ e }, "erro não tratado"));

iniciar().catch((e) => {
  log.fatal({ e }, "falha ao iniciar");
  process.exit(1);
});
