"use client";

// TELA DE LOGIN "FILA" (verde e escura) — reprodução das prévias aprovadas:
// docs/previas/login-fila-verde-preview.html e docs/previas/login-fila-escura-preview.html.
// Mesma lógica de entrada do login de circuitos (módulo, "lembrar de mim", motivos de saída, recuperar senha, status real).
// O visual fica em login-fila.css, dentro de .lf, e só vale quando o Super Admin escolhe esta opção em Aparência.
import { useEffect, useMemo, useState, type CSSProperties, type FormEvent } from "react";
import { ChevronRight, CircleCheck, Eye, EyeOff, Mail } from "@/components/icons";
import PopupPlanos from "@/components/planos/PopupPlanos";
import ChatInteressado from "@/components/planos/ChatInteressado";
import SobreLogin from "./SobreLogin";
import { checkPassword } from "@/lib/password-policy";
import { VERSAO_CURTA } from "@/lib/versao";
import { IS_PRODUCTION } from "@/lib/env";
import { guardarVariacaoLogin } from "@/lib/abertura-tema";
import "./login-fila.css";

type Modulo = "individual" | "empresarial";
const EMAIL_KEY = "filapro-email-lembrado";
// Contas de teste: iguais às do login atual e só fora de produção (docs/decisoes.md #3)
const DEMO_ACCOUNTS = IS_PRODUCTION
  ? null
  : {
      superadmin: { email: "superadmin@disparopro.com.br", password: "Super@12345678" },
      admin: { email: "admin-empresa@empresaexemplo.com.br", password: "Admin@12345678" },
      userIndividual: { email: "usuario@disparopro.com.br", password: "User@12345678" },
      userEmpresarial: { email: "ana@empresaexemplo.com.br", password: "User@12345678" },
    };
const COR_STATUS = { verde: "#25D366", amarelo: "#facc15", vermelho: "#ef4444" } as const;
type StatusLogin = { cor: keyof typeof COR_STATUS; sistema: string; fila: string; corFila: keyof typeof COR_STATUS; uptime: string | null };

// Leads de exemplo da ilustração (só mostram o que o sistema faz; não são dados reais)
const LEADS: { ini: string; nome: string; frase: string; nivel: 1 | 2 | 3 | 0; rotulo: string; classe?: string }[] = [
  { ini: "MS", nome: "Mariana Souza", frase: "Quer agendar o clareamento na quinta", nivel: 3, rotulo: "Quente", classe: "quente" },
  { ini: "RA", nome: "Rafael Almeida", frase: "Pediu o valor do pacote completo", nivel: 2, rotulo: "Morno", classe: "meio" },
  { ini: "JC", nome: "Juliana Costa", frase: "Mandou mensagem agora", nivel: 0, rotulo: "Lendo…", classe: "analisando" },
  { ini: "PL", nome: "Paulo Lima", frase: "Disse que vai pensar", nivel: 1, rotulo: "Frio", classe: "extra" },
  { ini: "BN", nome: "Beatriz Nunes", frase: "Perguntou se aceita cartão", nivel: 2, rotulo: "Morno", classe: "extra" },
];

const Logo = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
    <path d="M4 6h16M4 12h11M4 18h6" /><circle cx="19" cy="17" r="2.6" fill="currentColor" stroke="none" />
  </svg>
);

export default function LoginFila({ tema }: { tema: "verde" | "escura" }) {
  const [status, setStatus] = useState<StatusLogin>({ cor: "verde", sistema: "Sistema online", fila: "Fila ativa", corFila: "verde", uptime: null });
  useEffect(() => {
    let vivo = true;
    const ver = () => fetch("/api/status", { cache: "no-store" }).then((r) => r.json()).then((j: StatusLogin) => { if (vivo && j?.cor) setStatus(j); }).catch(() => undefined);
    void ver();
    const t = setInterval(ver, 60_000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  // O login não usa a cor escolhida pelo usuário na plataforma: tira o atributo que pode ter ficado da sessão anterior
  useEffect(() => { document.documentElement.removeAttribute("data-paleta"); }, []);
  // A tela de abertura do app usa as mesmas cores deste modelo
  useEffect(() => { guardarVariacaoLogin(tema === "escura" ? "fila-escura" : "fila-verde"); }, [tema]);

  const [modulo, setModulo] = useState<Modulo>("individual");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [showSenha, setShowSenha] = useState(false);
  const [lembrar, setLembrar] = useState(true);
  const [erro, setErro] = useState("");
  const regras = useMemo(() => checkPassword(senha), [senha]);
  const formOk = regras.every((r) => r.ok) && email.includes("@");

  const [recuperando, setRecuperando] = useState(false);
  const [recEmail, setRecEmail] = useState("");
  const [recEnviado, setRecEnviado] = useState(false);
  const [planos, setPlanos] = useState(false);
  const [chat, setChat] = useState(false);
  const [sobre, setSobre] = useState(false);

  // "Lembrar de mim" guarda só o e-mail (decisão #10) e mostra o motivo de saída forçada, se houver
  useEffect(() => {
    try { const salvo = localStorage.getItem(EMAIL_KEY); if (salvo) setEmail(salvo); } catch { /* sem acesso ao armazenamento */ }
    const motivo = new URLSearchParams(window.location.search).get("motivo");
    const MOTIVOS: Record<string, string> = {
      expirado: "Acesso expirado. Fale com o administrador.",
      inativa: "Empresa inativa. Fale com o administrador.",
      bloqueado: "Acesso bloqueado. Fale com o administrador.",
    };
    if (motivo && MOTIVOS[motivo]) setErro(MOTIVOS[motivo]);
  }, []);

  async function entrar(e: string, s: string, m: Modulo) {
    setErro("");
    const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: e, senha: s, modulo: m }) });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) { setErro(dados.erro || "Não foi possível entrar. Tente novamente."); return; }
    try { if (lembrar) localStorage.setItem(EMAIL_KEY, e.trim()); else localStorage.removeItem(EMAIL_KEY); } catch { /* ignora */ }
    window.location.href = dados.destino || "/dashboard";
  }

  function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (!formOk) { setErro("Confira o e-mail e todos os requisitos da senha antes de entrar."); return; }
    void entrar(email, senha, modulo);
  }

  // Botões de teste: preenchem e entram direto, como no login atual (só fora de produção)
  function fillDemo(acc: { email: string; password: string }, mod?: Modulo) {
    const m = mod ?? modulo;
    if (mod) setModulo(mod);
    setEmail(acc.email);
    setSenha(acc.password);
    void entrar(acc.email, acc.password, m);
  }

  const fecharRecuperacao = () => { setRecuperando(false); setRecEnviado(false); };
  const pontoStatus = (cor: keyof typeof COR_STATUS): CSSProperties => ({ background: COR_STATUS[cor], boxShadow: `0 0 0 4px ${COR_STATUS[cor]}26` });

  return (
    <div data-safe-area-inset-root style={{ boxSizing: "border-box", paddingTop: "var(--safe-area-inset-top)" }} className={`lf ${tema === "escura" ? "lf-escura" : "lf-verde"}`} data-variacao={`fila-${tema}`}>
      {/* Fonte das prévias aprovadas (Schibsted Grotesk) */}
      <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700;800;900&display=swap" precedence="default" />
      <div className="tela">
        <main className="login">
          <div className="topo">
            <div className="marca"><Logo />FilaPro Leads</div>
            <nav className="menu" aria-label="Menu" data-testid="barra-menu-login">
              <button type="button" onClick={() => setPlanos(true)} data-testid="menu-planos">Planos e Preços</button>
              <button type="button" onClick={() => setChat(true)} data-testid="menu-fale-conosco">Fale conosco</button>
              <button type="button" onClick={() => setSobre(true)} data-testid="menu-sobre">Sobre</button>
            </nav>
          </div>

          <div className="form">
            <span className="seguro">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>
              Acesso seguro
            </span>
            <h2>Acesse sua conta</h2>
            <div className="abas" role="tablist" aria-label="Escolha o módulo">
              <button type="button" role="tab" aria-selected={modulo === "individual"} onClick={() => setModulo("individual")}>Módulo Individual</button>
              <button type="button" role="tab" aria-selected={modulo === "empresarial"} onClick={() => setModulo("empresarial")}>Módulo Business</button>
            </div>
            <form onSubmit={onSubmit}>
              <label className="rot" htmlFor="email">E-mail</label>
              <div className="campo">
                <input id="email" type="email" autoComplete="email" placeholder="voce@empresa.com.br" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <label className="rot" htmlFor="senha">Senha</label>
              <div className="campo">
                <input id="senha" type={showSenha ? "text" : "password"} autoComplete="current-password" placeholder="Sua senha de acesso" value={senha} onChange={(e) => setSenha(e.target.value)} />
                <button className="olho" type="button" onClick={() => setShowSenha(!showSenha)} aria-label={showSenha ? "Ocultar senha" : "Mostrar senha"}>
                  {showSenha ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
              {/* Requisitos da senha, sempre visíveis, como no login atual */}
              <div className="regras" aria-live="polite">
                {regras.map((r) => <span key={r.label} className={r.ok ? "ok" : ""}>{r.ok ? "✓" : "○"} {r.label}</span>)}
              </div>
              <div className="linha">
                <label><input type="checkbox" checked={lembrar} onChange={(e) => setLembrar(e.target.checked)} /> Lembrar de mim</label>
                <button type="button" onClick={() => setRecuperando(true)}>Esqueci minha senha</button>
              </div>
              {erro && <div className="msg erro" role="alert">{erro}</div>}
              <div className="barra-base"><button className="entrar" type="submit">Entrar</button></div>
            </form>
            {DEMO_ACCOUNTS && (
              <div className="demo">
                <div className="demo-div"><span />ou entre como<span /></div>
                <div className="demo-grade">
                  <button type="button" onClick={() => fillDemo(DEMO_ACCOUNTS.superadmin)}>Entrar como Super Admin</button>
                  <button type="button" onClick={() => fillDemo(DEMO_ACCOUNTS.admin, "empresarial")}>Entrar como Admin da Empresa</button>
                  <button type="button" className="inteiro" onClick={() => fillDemo(modulo === "individual" ? DEMO_ACCOUNTS.userIndividual : DEMO_ACCOUNTS.userEmpresarial)}>
                    Entrar como Usuário ({modulo === "individual" ? "Individual" : "Empresarial"})
                  </button>
                </div>
              </div>
            )}
            <p className="nota">Sem cadastro público: o acesso é criado pelo administrador.</p>
            <div className="rodape" data-testid="versao-login"><i data-testid="assinatura-login">by Jackson Alexandrino</i><span className="versao">{VERSAO_CURTA}</span></div>
          </div>
        </main>

        <section className="fila-lado">
          <div className="marca marca-celular"><Logo />FilaPro Leads</div>
          <span className="selo">IA • AUTOMAÇÃO • WHATSAPP</span>
          {/* Título sempre em 2 linhas (pedido do dono) */}
          <h1><span>O futuro do</span> <span>disparo inteligente.</span></h1>
          <p className="sub">Envios com ritmo, contexto e proteção: sua operação de WhatsApp pronta para escalar sem perder o controle.</p>

          {/* Ilustração: a fila de leads sendo lida pela IA (mostra o que o sistema já faz; não é função nova) */}
          <div className="painel" aria-hidden="true">
            <div className="painel-topo"><span>Fila de hoje</span><span><i className="lendo" />IA lendo as conversas</span></div>
            {LEADS.map((l) => (
              <div key={l.ini} className={`lead ${l.classe ?? ""}`}>
                <span className="ini">{l.ini}</span>
                <span className="quem"><b>{l.nome}</b><span>{l.frase}</span></span>
                <span className="temp"><span className={`barras ${l.nivel ? `t${l.nivel}` : ""}`}><i /><i /><i /></span><span className="rotulo">{l.rotulo}</span></span>
              </div>
            ))}
          </div>

          <ul className="beneficios">
            <li><b>Antibloqueio Inteligente</b><span>Cadência, blocos e pausas que protegem sua conta.</span></li>
            <li><b>IA que Atende, Contorna Objeções e Qualifica</b><span>Conversas com contexto do seu negócio.</span></li>
            <li><b>Online na Nuvem 24/7</b><span>Seus envios seguem a cadência definida, sem parar.</span></li>
          </ul>
          {/* Estado real do sistema (decisão #109), igual ao login de circuitos */}
          <div className="status">
            <span className="ponto" style={pontoStatus(status.cor)} aria-hidden="true" data-testid="status-cor" data-cor={status.cor} />
            <span data-testid="status-sistema">{status.sistema}</span>
            {status.fila && <><span aria-hidden="true">·</span><span className="ponto" style={pontoStatus(status.corFila ?? status.cor)} aria-hidden="true" data-testid="status-cor-fila" /><span data-testid="status-fila">{status.fila}</span></>}
            {status.uptime && <><span aria-hidden="true">·</span><span data-testid="status-uptime">{status.uptime} Uptime</span></>}
          </div>
        </section>
      </div>

      {recuperando && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Recuperar senha">
          <div className="modal-caixa">
            <button type="button" className="voltar" onClick={fecharRecuperacao}><ChevronRight className="rotate-180" size={15} /> Voltar para o login</button>
            <h2>Recuperar senha</h2>
            <p className="nota">Informe o e-mail cadastrado pelo administrador.</p>
            {!recEnviado ? (
              <form onSubmit={(e) => {
                e.preventDefault();
                if (!recEmail.includes("@")) return;
                // Resposta é sempre a mesma, exista o e-mail ou não.
                void fetch("/api/auth/recuperar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: recEmail }) }).finally(() => setRecEnviado(true));
              }}>
                <label className="rot" htmlFor="rec-email">E-mail cadastrado</label>
                <div className="campo"><input id="rec-email" type="email" placeholder="voce@empresa.com.br" value={recEmail} onChange={(e) => setRecEmail(e.target.value)} /></div>
                <button className="entrar" type="submit" style={{ marginTop: 16 }}><Mail size={16} style={{ display: "inline", verticalAlign: "-3px", marginRight: 8 }} />Enviar link para nova senha</button>
                <p className="nota">Se o e-mail existir na base do administrador, enviaremos um link para criar uma nova senha (vale 30 minutos).</p>
              </form>
            ) : (
              <div className="ok-caixa">
                <div style={{ display: "flex", gap: 8, fontWeight: 800, color: "var(--azul)" }}><CircleCheck size={18} /> Solicitação registrada</div>
                <p style={{ marginTop: 6 }}>Se <b>{recEmail}</b> estiver cadastrado pelo administrador, um link para criar uma nova senha será enviado para esse e-mail. O link vale 30 minutos e só pode ser usado uma vez.</p>
                <button type="button" className="voltar" style={{ marginTop: 8 }} onClick={fecharRecuperacao}>Voltar para o login</button>
              </div>
            )}
          </div>
        </div>
      )}
      {planos && <PopupPlanos onFechar={() => setPlanos(false)} />}
      {chat && <ChatInteressado onFechar={() => setChat(false)} />}
      {sobre && <SobreLogin onFechar={() => setSobre(false)} />}
    </div>
  );
}
