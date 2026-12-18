"use client";

// Tela dos IPs dos WhatsApp (modelo 2 aprovado): totais no topo, vagas por tipo, IPs com as vagas visíveis e configurações.
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import PopupPorCima from "@/components/app/PopupPorCima";
import { useToast } from "@/components/app/Toast";
import { enderecoValido, lerLinhaIp, portaValida } from "@/lib/ips-texto";
import ChaveIpPlataforma from "@/components/ips/ChaveIpPlataforma";
import type { DadosIpPlataforma } from "@/lib/ip-plataforma";
import { alternarIp, colarIps, migrarAosPoucos, removerIp, removerIpPlataforma, salvarConfigIps, salvarIp, salvarIpPlataforma, salvarVagasPorTipo, testarDadosIp, testarIp } from "./actions";

export type IpLinha = {
  id: string; endereco: string; porta: number; usuario: string; temSenha: boolean; tipo: "INDIVIDUAL" | "EMPRESA" | "SDR"; pais: string; vagas: number; usadas: number; quem: string[];
  custoMensal: number; ativo: boolean; estado: "NAO_TESTADO" | "OK" | "FALHA"; erro: string; testadoEm: string | null; quedaEm: string | null; quedaConfirmada: boolean;
};
type Config = { ipsAvisarVagas: number; ipsEsperaQuedaMin: number; ipsIntervaloMigracaoMin: number };
/** WhatsApp por IP (pedido do dono, 18/12/2026): números por IP de cada tipo. SDR não entra (vagas de cada IP). */
export type PorTipo = { INDIVIDUAL: number; EMPRESA: number };
const TIPOS = [
  { id: "INDIVIDUAL", titulo: "Individual", frase: "clientes diferentes podem dividir o IP" },
  { id: "EMPRESA", titulo: "Empresa", frase: "IP só da própria empresa" },
  { id: "SDR", titulo: "SDR", frase: "uma empresa por IP" },
] as const;
const reais = (c: number) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const chip = (cl: string) => `inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${cl}`;

export default function GestaoIps({ saida, ips, porTipo, config, aguardando, legados, naFila, emTroca, plataforma }: { saida?: React.ReactNode; ips: IpLinha[]; porTipo: PorTipo; config: Config; aguardando: number; legados: number; naFila: number; emTroca: number; plataforma: DadosIpPlataforma }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [editando, setEditando] = useState<IpLinha | "novo" | null>(null);
  const [colando, setColando] = useState(false);
  const [tipoColar, setTipoColar] = useState<IpLinha["tipo"]>("INDIVIDUAL");
  const [removendo, setRemovendo] = useState<IpLinha | null>(null);
  const [editandoPlataforma, setEditandoPlataforma] = useState(false);

  const executar = (fn: () => Promise<{ ok: boolean; mensagem: string }>, depois?: (ok: boolean) => void) =>
    iniciar(async () => { const r = await fn(); if (r.mensagem) toast(r.mensagem, r.ok ? "ok" : "erro"); depois?.(r.ok); router.refresh(); });

  const ativos = ips.filter((i) => i.ativo);
  const vagasTotal = ativos.reduce((a, i) => a + i.vagas, 0);
  const vagasUsadas = ativos.reduce((a, i) => a + i.usadas, 0);
  const comProblema = ativos.filter((i) => i.estado === "FALHA").length;
  const custoTotal = ativos.reduce((a, i) => a + i.custoMensal, 0);
  const livresDoTipo = (t: string) => ativos.filter((i) => i.tipo === t && i.estado !== "FALHA").reduce((a, i) => a + Math.max(0, i.vagas - i.usadas), 0);

  return (
    <div className="space-y-3 mt-3" data-testid="gestao-ips">
      {/* IP da Plataforma (decisão #368): um proxy exclusivo, fora das vagas. A chave de 3 fases também fica no Dashboard do Super Admin */}
      <div className="card p-3 space-y-2" data-testid="ip-da-plataforma">
        <div className="flex flex-wrap items-center gap-2">
          <b>IP da Plataforma</b>
          <span className="help flex-1">Proxy de uso exclusivo da Plataforma: não conta vagas nem entra na distribuição dos clientes.</span>
          {plataforma.ip && <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pendente} onClick={() => executar(() => testarIp(plataforma.ip!.id))} data-testid="testar-ip-plataforma">Testar</button>}
          <button className="btn-ghost !py-1 !px-2 !text-[11px]" onClick={() => setEditandoPlataforma(true)} data-testid="editar-ip-plataforma">{plataforma.ip ? "Editar" : "Cadastrar IP da Plataforma"}</button>
          {plataforma.ip && <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pendente} onClick={() => executar(() => removerIpPlataforma())} data-testid="remover-ip-plataforma">Remover</button>}
        </div>
        <ChaveIpPlataforma modo={plataforma.modo} ip={plataforma.ip} intervaloMin={plataforma.intervaloMin} />
        {plataforma.ip && <p className="help">{plataforma.ip.pais} • {reais(plataforma.ip.custoMensal)}/mês{plataforma.ip.usuario ? ` • usuário ${plataforma.ip.usuario}` : ""}{plataforma.ip.temSenha ? " • senha guardada" : ""}</p>}
        {plataforma.ip?.estado === "FALHA" && plataforma.ip.erro && <p className="text-[11px]" style={{ color: "#9e1d2f" }}>{plataforma.ip.erro}</p>}
      </div>
      {saida && <div className="flex">{saida}</div>}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3" data-testid="totais-ips">
        {[
          ["IPs ativos", String(ativos.length), "total-ips"],
          ["Vagas usadas / total", `${vagasUsadas} / ${vagasTotal}`, "total-vagas"],
          ["Aguardando liberação", String(aguardando), "total-aguardando"],
          ["IPs com problema", String(comProblema), "total-problema"],
          ["Custo mensal dos IPs", reais(custoTotal), "total-custo"],
        ].map(([r, v, t]) => (
          <div key={t} className="card p-3"><div className="help">{r}</div><div className="text-[24px] font-extrabold" data-testid={t} style={(t === "total-problema" && comProblema) || (t === "total-aguardando" && aguardando) ? { color: "#b42318" } : undefined}>{v}</div></div>
        ))}
      </div>

      <CartaoPorIp porTipo={porTipo} ips={ips} executar={executar} pendente={pendente} />

      {aguardando > 0 && (
        <div className="card p-3" style={{ background: "#fff7e0", color: "#8a5a00" }} data-testid="aviso-aguardando">
          <b>{aguardando} {aguardando === 1 ? "número está" : "números estão"} aguardando liberação</b> por falta de vaga. Cadastre mais IPs do tipo necessário: eles conectam sozinhos assim que houver vaga.
        </div>
      )}
      {(emTroca > 0 || ips.some((i) => i.quedaEm)) && (
        <div className="card p-3" style={{ background: "#ffeef0", color: "#9e1d2f" }} data-testid="aviso-queda">
          {ips.filter((i) => i.quedaEm).map((i) => <div key={i.id}><b>{i.endereco}:{i.porta}</b> {i.quedaConfirmada ? "caiu (queda confirmada)" : `sem resposta desde ${new Date(i.quedaEm!).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}; confirmando por ${config.ipsEsperaQuedaMin} min antes de trocar`}.</div>)}
          {emTroca > 0 && <div data-testid="em-troca"><b>{emTroca} {emTroca === 1 ? "número aguarda" : "números aguardam"} a troca de IP</b>: 1 a cada {config.ipsIntervaloMigracaoMin} min, para um IP livre do mesmo tipo. Eles nunca voltam ao IP que caiu.</div>}
        </div>
      )}
      {legados > 0 && (
        <div className="card p-3 flex flex-wrap items-center gap-3" data-testid="aviso-legados">
          <span className="flex-1 text-[13px]"><b>{legados} {legados === 1 ? "número ainda usa" : "números ainda usam"} o IP da VPS</b> (já estavam conectados quando os IPs foram ligados). {naFila > 0 ? `${naFila} na fila da migração (1 a cada ${config.ipsIntervaloMigracaoMin} min).` : "Eles passam para os IPs aos poucos, 1 de cada vez, para ninguém cair de uma vez."}</span>
          <button className="btn-primary" disabled={pendente || naFila >= legados || ativos.length === 0} onClick={() => executar(() => migrarAosPoucos())} data-testid="migrar-aos-poucos">Migrar aos poucos</button>
        </div>
      )}

      <div className="flex flex-wrap gap-2 items-center">
        {TIPOS.map((t) => {
          const livres = livresDoTipo(t.id);
          const alerta = ativos.some((i) => i.tipo === t.id) ? livres <= config.ipsAvisarVagas : true;
          return (
            <span key={t.id} className="card !py-2 !px-3" data-testid={`vagas-${t.id}`}>
              <b>{t.titulo}</b> <span className={chip(alerta ? "bg-[#fff7e0] text-[#8a5a00]" : "bg-[#e3f6ec] text-[#087a44]")}>{livres} {livres === 1 ? "vaga livre" : "vagas livres"}</span>
            </span>
          );
        })}
        <span className="flex-1" />
        <button className="btn-ghost" onClick={() => setColando(true)} data-testid="colar-ips">Colar vários</button>
        <button className="btn-primary" onClick={() => setEditando("novo")} data-testid="novo-ip">+ Adicionar IP</button>
      </div>

      {ips.length === 0 && <div className="card p-3 help">Nenhum IP cadastrado. Enquanto não houver IP, os números continuam saindo pelo IP da VPS. Ao cadastrar o primeiro, a distribuição começa: números novos já usam o IP e os que estão conectados migram aos poucos.</div>}

      <div className="grid lg:grid-cols-3 gap-3">
        {TIPOS.map((t) => (
          <div key={t.id} className="card p-3" data-testid={`coluna-${t.id}`}>
            <b>{t.titulo}</b> <span className="help">• {t.frase}</span>
            {ips.filter((i) => i.tipo === t.id).length === 0 && <p className="help mt-2">Nenhum IP deste tipo.</p>}
            {ips.filter((i) => i.tipo === t.id).map((i) => (
              <div key={i.id} className="mt-3 rounded-lg p-2" style={{ background: "var(--surface-2, rgba(0,0,0,.04))" }} data-testid={`ip-${i.endereco}`}>
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <span className="text-[13px]"><b>{i.endereco}</b>:{i.porta}</span>
                  {!i.ativo ? <span className={chip("bg-[#eef2f0] text-[#51615a]")}>Desativado</span>
                    : i.quedaConfirmada ? <span className={chip("bg-[#ffeef0] text-[#9e1d2f]")} title={i.erro}>Caiu</span>
                    : i.estado === "FALHA" ? <span className={chip("bg-[#ffeef0] text-[#9e1d2f]")} title={i.erro}>Sem conexão</span>
                    : i.estado === "OK" ? <span className={chip("bg-[#e3f6ec] text-[#087a44]")}>Conexão ok</span>
                    : <span className={chip("bg-[#eef2f0] text-[#51615a]")}>Não testado</span>}
                </div>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {Array.from({ length: Math.max(i.vagas, i.usadas) }, (_, n) => (
                    <span key={n} className="rounded-md px-2 py-0.5 text-[11px] font-bold" style={n < i.usadas ? { background: "#e3f6ec", color: "#087a44" } : { border: "1px dashed var(--border)", color: "var(--muted)" }}>{n < i.usadas ? "em uso" : "livre"}</span>
                  ))}
                </div>
                {i.usadas > i.vagas && <p className="text-[11px] mt-1 font-bold" style={{ color: "#8a5a00" }} data-testid={`acima-${i.endereco}`}>{i.usadas - i.vagas} acima do limite: {i.usadas - i.vagas === 1 ? "fica" : "ficam"} até desconectar; o IP não recebe números novos.</p>}
                {i.quem.length > 0 && <p className="text-[11px] mt-1" data-testid={`quem-${i.endereco}`}>Em uso por: {i.quem.join(", ")}</p>}
                <p className="help mt-1">{i.pais} • {reais(i.custoMensal)}/mês{i.usuario ? ` • usuário ${i.usuario}` : ""}{i.temSenha ? " • senha guardada" : ""}</p>
                {i.estado === "FALHA" && i.erro && <p className="text-[11px] mt-0.5" style={{ color: "#9e1d2f" }}>{i.erro}</p>}
                <div className="flex flex-wrap gap-1 mt-1.5">
                  <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pendente} onClick={() => executar(() => testarIp(i.id))} data-testid={`testar-${i.endereco}`}>Testar</button>
                  <button className="btn-ghost !py-1 !px-2 !text-[11px]" onClick={() => setEditando(i)} data-testid={`editar-${i.endereco}`}>Editar</button>
                  <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={pendente} onClick={() => executar(() => alternarIp(i.id))}>{i.ativo ? "Desativar" : "Ativar"}</button>
                  <button className="btn-ghost !py-1 !px-2 !text-[11px]" disabled={i.usadas > 0} title={i.usadas > 0 ? "Há números usando este IP" : undefined} onClick={() => setRemovendo(i)} data-testid={`remover-${i.endereco}`}>Remover</button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      <form className="card p-3" data-testid="config-ips" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); executar(() => salvarConfigIps(f)); }}>
        <b>Configurações</b>
        <div className="flex flex-wrap gap-3 items-end mt-2">
          <label className="label">Avisar quando restarem (vagas)<input name="ipsAvisarVagas" type="number" min={0} className="input !w-[110px]" defaultValue={config.ipsAvisarVagas} /></label>
          <label className="label">Esperar a queda por (min)<input name="ipsEsperaQuedaMin" type="number" min={1} className="input !w-[110px]" defaultValue={config.ipsEsperaQuedaMin} /></label>
          <label className="label">Intervalo entre migrações (min)<input name="ipsIntervaloMigracaoMin" type="number" min={1} className="input !w-[110px]" defaultValue={config.ipsIntervaloMigracaoMin} /></label>
          <button className="btn-primary" disabled={pendente}>Salvar</button>
        </div>
        <p className="help mt-1">A espera da queda confirma que o IP caiu antes de trocar os números; o intervalo é o tempo entre um número e outro na troca e na migração.</p>
      </form>

      {editando && (
        <PopupPorCima rotulo="Cadastro do IP" testid="popup-ip" onFechar={() => setEditando(null)}>
          <FormIp editando={editando} porTipo={porTipo} pendenteGeral={pendente} onFechar={() => setEditando(null)} onSalvo={() => router.refresh()} executar={executar} />
        </PopupPorCima>
      )}

      {colando && (
        <PopupPorCima rotulo="Colar vários IPs" testid="popup-colar" onFechar={() => setColando(false)}>
          <form className="card w-full max-w-[560px] !p-5" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); executar(() => colarIps(f), (ok) => ok && setColando(false)); }}>
            <h2 className="font-display font-extrabold text-[18px]">Colar vários IPs</h2>
            <p className="help">Uma linha por IP, no formato <b>ip:porta:usuario:senha</b> ou <b>usuario:senha@ip:porta</b>.</p>
            <textarea name="linhas" className="input mt-2" rows={6} placeholder={"177.10.20.31:8080:usuario:senha\n177.10.20.32:8080:usuario:senha"} data-testid="linhas-ips" />
            <div className="grid grid-cols-3 gap-2 mt-2">
              <label className="label">Tipo<select name="tipo" className="input" value={tipoColar} onChange={(e) => setTipoColar(e.target.value as IpLinha["tipo"])}>{TIPOS.map((t) => <option key={t.id} value={t.id}>{t.titulo}</option>)}</select></label>
              <CampoVagas tipo={tipoColar} porTipo={porTipo} rotulo="Vagas por IP" padrao={2} />
              <label className="label">Custo mensal de cada (R$)<input name="custoMensal" className="input" inputMode="decimal" placeholder="12,00" /></label>
            </div>
            <div className="flex justify-end gap-2 mt-4">
              <button type="button" className="btn-ghost" onClick={() => setColando(false)}>Cancelar</button>
              <button className="btn-primary" disabled={pendente} data-testid="salvar-colados">Cadastrar IPs</button>
            </div>
          </form>
        </PopupPorCima>
      )}

      {editandoPlataforma && (
        <PopupPorCima rotulo="IP da Plataforma" testid="popup-ip-plataforma" onFechar={() => setEditandoPlataforma(false)}>
          <FormIpPlataforma atual={plataforma.ip} onFechar={() => setEditandoPlataforma(false)} executar={executar} pendente={pendente} />
        </PopupPorCima>
      )}

      {removendo && (
        <PopupPorCima rotulo="Remover IP" testid="popup-remover" onFechar={() => setRemovendo(null)}>
          <div className="card w-full max-w-[440px] !p-5">
            <h2 className="font-display font-extrabold text-[18px]">Remover o IP {removendo.endereco}:{removendo.porta}?</h2>
            <p className="help mt-1">Ele deixa de existir e não gera mais despesa. Para só parar de usar por um tempo, use “Desativar”.</p>
            <div className="flex justify-end gap-2 mt-4">
              <button className="btn-ghost" onClick={() => setRemovendo(null)}>Cancelar</button>
              <button className="btn-primary" disabled={pendente} data-testid="confirmar-remover" onClick={() => executar(() => removerIp(removendo.id), () => setRemovendo(null))}>Remover</button>
            </div>
          </div>
        </PopupPorCima>
      )}
    </div>
  );
}

/**
 * Popup "Adicionar IP" / "Editar IP".
 * Só no cadastro (decisão #356): campo para colar os dados do fornecedor (ip:porta:usuario:senha) que preenche IP, porta, usuário e senha;
 * teste automático quando IP e porta estão preenchidos (1 s depois de parar de digitar; 0,3 s depois de colar); o resultado fica no
 * espaço à esquerda de Cancelar e continua ali depois de salvar (o popup fica aberto e o botão vira "Fechar").
 */
type Status = { tipo: "" | "testando" | "ativo" | "falha"; texto: string };
function FormIp({ editando, porTipo, pendenteGeral, onFechar, onSalvo, executar }: {
  editando: IpLinha | "novo"; porTipo: PorTipo; pendenteGeral: boolean; onFechar: () => void; onSalvo: () => void;
  executar: (fn: () => Promise<{ ok: boolean; mensagem: string }>, depois?: (ok: boolean) => void) => void;
}) {
  const novo = editando === "novo";
  const ip = novo ? null : editando;
  const [endereco, setEndereco] = useState(ip?.endereco ?? "");
  const [porta, setPorta] = useState(ip ? String(ip.porta) : "");
  const [usuario, setUsuario] = useState(ip?.usuario ?? "");
  const [senha, setSenha] = useState("");
  const [cola, setCola] = useState("");
  const [avisoCola, setAvisoCola] = useState<{ ok: boolean; texto: string } | null>(null);
  const [tipo, setTipo] = useState<IpLinha["tipo"]>(ip?.tipo ?? "INDIVIDUAL");
  const [status, setStatus] = useState<Status>({ tipo: "", texto: "" });
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const senhaGuardada = salvo && senha === "";
  const atraso = useRef(1000); // 0,3 s depois de colar; 1 s depois de digitar
  const pedido = useRef(0); // ignora resposta de teste antiga

  // Teste automático (só no cadastro, e só até salvar)
  useEffect(() => {
    if (!novo || salvo) return;
    if (!enderecoValido(endereco.trim()) || !portaValida(Math.floor(Number(porta)))) { pedido.current++; setStatus({ tipo: "", texto: "" }); return; }
    const meu = ++pedido.current;
    setStatus({ tipo: "testando", texto: "Testando o IP…" });
    const t = setTimeout(async () => {
      const f = new FormData();
      f.set("endereco", endereco); f.set("porta", porta); f.set("usuario", usuario); f.set("senha", senha);
      const r = await testarDadosIp(f).catch(() => ({ ok: false, mensagem: "Não foi possível testar agora." }));
      if (meu === pedido.current) setStatus(r.ok ? { tipo: "ativo", texto: r.mensagem } : { tipo: "falha", texto: r.mensagem });
    }, atraso.current);
    atraso.current = 1000;
    return () => clearTimeout(t);
  }, [novo, salvo, endereco, porta, usuario, senha]);

  /** Lê o texto do fornecedor e preenche os quatro campos (os outros não mudam). */
  function aoColar(texto: string) {
    setCola(texto);
    if (!texto.trim()) { setAvisoCola(null); return; }
    const r = lerLinhaIp(texto);
    if (!r) { setAvisoCola({ ok: false, texto: "Não entendi. Use ip:porta:usuario:senha (ex.: 177.10.20.31:8080:usuario:senha)." }); return; }
    atraso.current = 300;
    setEndereco(r.endereco); setPorta(String(r.porta)); setUsuario(r.usuario); setSenha(r.senha);
    setAvisoCola({ ok: true, texto: "Preenchido: IP, porta, usuário e senha. Confira abaixo." });
  }

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    if (!novo) { executar(() => salvarIp(f), (ok) => ok && onFechar()); return; }
    setSalvando(true);
    setStatus({ tipo: "testando", texto: "Salvando e testando o IP…" });
    const r = await salvarIp(f).catch(() => ({ ok: false, mensagem: "Não foi possível salvar agora. Tente de novo.", teste: undefined as "OK" | "FALHA" | undefined }));
    setSalvando(false);
    if (!r.ok) { setStatus({ tipo: "falha", texto: r.mensagem }); return; }
    pedido.current++; // cancela qualquer teste automático pendente
    // A senha não fica na tela depois de salva (nem no campo, nem no texto colado)
    setSenha(""); setCola(""); setAvisoCola(null);
    setSalvo(true);
    setStatus({ tipo: r.teste === "OK" ? "ativo" : "falha", texto: r.mensagem });
    onSalvo();
  }

  // Cores que seguem o tema claro/escuro (variáveis do sistema)
  const corStatus = status.tipo === "ativo" ? { background: "var(--primary-soft)", color: "var(--primary-dark)", borderColor: "var(--primary)" }
    : status.tipo === "falha" ? { background: "rgba(229,72,77,.14)", color: "var(--danger)", borderColor: "var(--danger)" }
    : { background: "transparent", color: "var(--muted)", borderColor: "var(--border)" };
  const icone = status.tipo === "ativo" ? "✔" : status.tipo === "falha" ? "✖" : "⏳";
  const preenchido = novo && avisoCola?.ok ? { borderColor: "var(--primary)", background: "var(--primary-soft)" } : undefined;

  return (
    <form className="card w-full max-w-[520px] !p-5" onSubmit={enviar}>
      <h2 className="font-display font-extrabold text-[18px]">{novo ? "Adicionar IP" : "Editar IP"}</h2>
      <p className="help">Cole os dados que o fornecedor entregou. A senha fica criptografada e não aparece depois de salva.</p>
      {ip && <input type="hidden" name="id" value={ip.id} />}
      {novo && (
        <div className="mt-2 rounded-xl p-2.5" style={{ border: "1.5px dashed var(--primary)", background: "transparent" }}>
          <label className="label" htmlFor="cola-ip">Colar dados do fornecedor</label>
          <input id="cola-ip" className="input font-mono" autoComplete="off" placeholder="177.10.20.31:8080:usuario:senha" value={cola} disabled={salvo}
            onChange={(e) => aoColar(e.target.value)} data-testid="colar-dados-ip" />
          {avisoCola && <p className="text-[12px] font-bold mt-1" style={{ color: avisoCola.ok ? "var(--primary-dark)" : "var(--danger)" }} data-testid="aviso-colar-ip">{avisoCola.ok ? "✔ " : ""}{avisoCola.texto}</p>}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 mt-2">
        <label className="label col-span-2">IP / endereço<input name="endereco" className="input" required value={endereco} style={preenchido} disabled={salvo} onChange={(e) => setEndereco(e.target.value)} /></label>
        <label className="label">Porta<input name="porta" type="number" className="input" required value={porta} style={preenchido} disabled={salvo} onChange={(e) => setPorta(e.target.value)} /></label>
        <label className="label">Usuário<input name="usuario" className="input" autoComplete="off" value={usuario} style={preenchido} disabled={salvo} onChange={(e) => setUsuario(e.target.value)} /></label>
        <label className="label">Senha<input name="senha" type="password" className="input" autoComplete="new-password" value={senha} style={preenchido} disabled={salvo} placeholder={ip?.temSenha ? "(mantida)" : salvo && senhaGuardada ? "(guardada)" : ""} onChange={(e) => setSenha(e.target.value)} /></label>
        <label className="label">País<input name="pais" className="input" maxLength={2} defaultValue={novo ? "BR" : ip!.pais} disabled={salvo} /></label>
        <label className="label">Tipo<select name="tipo" className="input" value={tipo} onChange={(e) => setTipo(e.target.value as IpLinha["tipo"])} disabled={salvo}>{TIPOS.map((t) => <option key={t.id} value={t.id}>{t.titulo}</option>)}</select></label>
        <CampoVagas tipo={tipo} porTipo={porTipo} rotulo="Vagas (números)" padrao={novo ? 2 : ip!.vagas} disabled={salvo} />
        <label className="label">Custo mensal (R$)<input name="custoMensal" className="input" inputMode="decimal" placeholder="12,00" disabled={salvo} defaultValue={novo || !ip!.custoMensal ? "" : (ip!.custoMensal / 100).toFixed(2).replace(".", ",")} /></label>
      </div>
      <div className="flex items-center justify-between gap-2 mt-4">
        {/* Espaço do resultado do teste (só no cadastro): fica aqui, também depois de salvar */}
        <div className="flex-1 min-h-[38px] rounded-[10px] px-3 py-2 text-[12.5px] font-extrabold flex items-center gap-1.5" data-testid="status-ip" data-estado={status.tipo || "vazio"}
          style={status.tipo ? { border: "1px solid", ...corStatus } : undefined}>
          {status.tipo ? <><span>{icone}</span><span>{status.texto}</span></> : null}
        </div>
        <div className="flex gap-2">
          {salvo ? <button type="button" className="btn-primary" onClick={onFechar} data-testid="fechar-ip">Fechar</button> : (
            <>
              <button type="button" className="btn-ghost" onClick={onFechar}>Cancelar</button>
              <button className="btn-primary" disabled={pendenteGeral || salvando} data-testid="salvar-ip">Salvar IP</button>
            </>
          )}
        </div>
      </div>
    </form>
  );
}

/** Popup do IP da Plataforma: cola os dados do fornecedor (ip:porta:usuario:senha) ou preenche os campos; o servidor testa ao salvar. */
function FormIpPlataforma({ atual, onFechar, executar, pendente }: {
  atual: DadosIpPlataforma["ip"]; onFechar: () => void; pendente: boolean;
  executar: (fn: () => Promise<{ ok: boolean; mensagem: string }>, depois?: (ok: boolean) => void) => void;
}) {
  const [endereco, setEndereco] = useState(atual?.endereco ?? "");
  const [porta, setPorta] = useState(atual ? String(atual.porta) : "");
  const [usuario, setUsuario] = useState(atual?.usuario ?? "");
  const [senha, setSenha] = useState("");
  const [cola, setCola] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  function aoColar(texto: string) {
    setCola(texto);
    if (!texto.trim()) { setAviso(null); return; }
    const r = lerLinhaIp(texto);
    if (!r) { setAviso({ ok: false, texto: "Não entendi. Use ip:porta:usuario:senha (ex.: 177.10.20.31:8080:usuario:senha)." }); return; }
    setEndereco(r.endereco); setPorta(String(r.porta)); setUsuario(r.usuario); setSenha(r.senha);
    setAviso({ ok: true, texto: "Preenchido: IP, porta, usuário e senha. Confira abaixo." });
  }

  return (
    <form className="card w-full max-w-[520px] !p-5" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); executar(() => salvarIpPlataforma(f), (ok) => ok && onFechar()); }}>
      <h2 className="font-display font-extrabold text-[18px]">{atual ? "Editar IP da Plataforma" : "Cadastrar IP da Plataforma"}</h2>
      <p className="help">Cole os dados do fornecedor. O servidor testa a conexão ao salvar. A senha fica criptografada e não aparece depois de salva.</p>
      <div className="mt-2 rounded-xl p-2.5" style={{ border: "1.5px dashed var(--primary)" }}>
        <label className="label" htmlFor="cola-ip-plataforma">Colar dados do fornecedor</label>
        <input id="cola-ip-plataforma" className="input font-mono" autoComplete="off" placeholder="177.10.20.31:8080:usuario:senha" value={cola} onChange={(e) => aoColar(e.target.value)} data-testid="colar-dados-ip-plataforma" />
        {aviso && <p className="text-[12px] font-bold mt-1" style={{ color: aviso.ok ? "var(--primary-dark)" : "var(--danger)" }}>{aviso.ok ? "✔ " : ""}{aviso.texto}</p>}
      </div>
      <div className="grid grid-cols-3 gap-2 mt-2">
        <label className="label col-span-2">IP / endereço<input name="endereco" className="input" required value={endereco} onChange={(e) => setEndereco(e.target.value)} data-testid="endereco-ip-plataforma" /></label>
        <label className="label">Porta<input name="porta" type="number" className="input" required value={porta} onChange={(e) => setPorta(e.target.value)} data-testid="porta-ip-plataforma" /></label>
        <label className="label">Usuário<input name="usuario" className="input" autoComplete="off" value={usuario} onChange={(e) => setUsuario(e.target.value)} /></label>
        <label className="label">Senha<input name="senha" type="password" className="input" autoComplete="new-password" value={senha} placeholder={atual?.temSenha ? "(mantida)" : ""} onChange={(e) => setSenha(e.target.value)} /></label>
        <label className="label">País<input name="pais" className="input" maxLength={2} defaultValue={atual?.pais ?? "BR"} /></label>
        <label className="label col-span-3">Custo mensal (R$)<input name="custoMensal" className="input" inputMode="decimal" placeholder="12,00" defaultValue={atual && atual.custoMensal ? (atual.custoMensal / 100).toFixed(2).replace(".", ",") : ""} /></label>
      </div>
      <div className="flex justify-end gap-2 mt-4">
        <button type="button" className="btn-ghost" onClick={onFechar}>Cancelar</button>
        <button className="btn-primary" disabled={pendente} data-testid="salvar-ip-plataforma">Salvar IP</button>
      </div>
    </form>
  );
}

/**
 * Campo de vagas dos formulários de IP. Individual e Empresa não têm campo: mostram o valor do cartão "WhatsApp por IP"
 * (o servidor também usa esse valor). SDR continua com o número digitado em cada IP.
 */
function CampoVagas({ tipo, porTipo, rotulo, padrao, disabled }: { tipo: IpLinha["tipo"]; porTipo: PorTipo; rotulo: string; padrao: number; disabled?: boolean }) {
  if (tipo === "SDR") return <label className="label">{rotulo}<input name="vagas" type="number" min={1} max={10} className="input" defaultValue={padrao} disabled={disabled} /></label>;
  return (
    <div className="label" data-testid="vagas-do-tipo">{rotulo}
      <span className="input !h-auto flex items-center font-bold" style={{ background: "transparent" }} title="Definido no cartão WhatsApp por IP">{porTipo[tipo]}</span>
      <span className="help block">pelo cartão WhatsApp por IP</span>
    </div>
  );
}

/**
 * Cartão "WhatsApp por IP" (prévia aprovada pelo dono, 18/12/2026): números por IP do Individual e da Empresa.
 * Protegido como o número dos Avisos: mostra o valor e só abre o campo ao clicar em "Alterar".
 */
function CartaoPorIp({ porTipo, ips, executar, pendente }: {
  porTipo: PorTipo; ips: IpLinha[]; pendente: boolean;
  executar: (fn: () => Promise<{ ok: boolean; mensagem: string }>, depois?: (ok: boolean) => void) => void;
}) {
  const [alterando, setAlterando] = useState<keyof PorTipo | null>(null);
  const linhas = [
    { tipo: "INDIVIDUAL" as const, nome: "Individual", nenhum: "nenhum IP Individual", um: "o IP Individual", varios: "IPs Individuais" },
    { tipo: "EMPRESA" as const, nome: "Empresa", nenhum: "nenhum IP de Empresa", um: "o IP de Empresa", varios: "IPs de Empresa" },
  ];
  return (
    <div className="card p-4 space-y-3" data-testid="whatsapp-por-ip">
      <div>
        <b className="text-[16px]">WhatsApp por IP</b>
        <p className="help mt-1">Quantos números de WhatsApp usam o mesmo IP. Individual usa só IPs Individuais e Empresa só IPs de Empresa.</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {linhas.map((l) => {
          const qtd = ips.filter((i) => i.tipo === l.tipo).length;
          const editando = alterando === l.tipo;
          const valor = porTipo[l.tipo];
          return (
            <form key={l.tipo} className="rounded-xl px-4 py-3.5 flex flex-wrap items-center gap-3.5" style={{ background: "var(--primary-soft, #e3f6ec)" }} data-testid={`por-ip-${l.tipo}`}
              onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); executar(() => salvarVagasPorTipo(f), (ok) => ok && setAlterando(null)); }}>
              <input type="hidden" name="tipo" value={l.tipo} />
              <span className="w-[42px] h-[42px] rounded-full grid place-items-center text-white shrink-0" style={{ background: "var(--primary)" }} aria-hidden="true">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="4" width="18" height="6" rx="2" /><rect x="3" y="14" width="18" height="6" rx="2" /><path d="M7 7h.01M7 17h.01" /></svg>
              </span>
              <div className="min-w-0 flex-1">
                <small className="block text-[12.5px] [overflow-wrap:anywhere]" style={{ color: "var(--muted)" }}>
                  {l.nome} · {qtd === 0 ? `${l.nenhum} ainda` : `vale para ${qtd === 1 ? l.um : `os ${qtd} ${l.varios}`}`}
                </small>
                {editando ? (
                  <label className="flex flex-wrap items-center gap-2 mt-1.5">
                    <input name="vagas" type="number" min={1} max={10} required autoFocus className="input !w-[90px] !text-[18px] font-extrabold" defaultValue={valor} data-testid={`campo-por-ip-${l.tipo}`} />
                    <span className="text-[14px]">números por IP (1 a 10)</span>
                  </label>
                ) : (
                  <strong className="block text-[22px] leading-tight tabular-nums" data-testid={`valor-por-ip-${l.tipo}`}>{valor} {valor === 1 ? "número" : "números"} por IP</strong>
                )}
              </div>
              <div className="flex flex-wrap gap-2 max-md:w-full [&>button]:max-md:flex-1 [&>button]:max-md:min-h-[48px] [&>button]:justify-center">
                {editando ? (
                  <>
                    <button type="button" className="btn-ghost" onClick={() => setAlterando(null)} data-testid={`cancelar-por-ip-${l.tipo}`}>Cancelar</button>
                    <button className="btn-primary" disabled={pendente} data-testid={`salvar-por-ip-${l.tipo}`}>Salvar</button>
                  </>
                ) : (
                  <button type="button" className="btn-ghost" disabled={alterando !== null} onClick={() => setAlterando(l.tipo)} data-testid={`alterar-por-ip-${l.tipo}`}>Alterar</button>
                )}
              </div>
              {editando && <p className="w-full text-[12.5px]" style={{ color: "var(--muted)" }}>Vale na hora para todos os {l.varios}. Se diminuir, os números já conectados continuam no IP até desconectar; o IP só para de receber números novos.</p>}
            </form>
          );
        })}
      </div>
    </div>
  );
}
