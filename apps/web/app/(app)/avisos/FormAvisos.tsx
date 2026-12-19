"use client";

// Formulário de Avisos (modelo 7 aprovado — decisão #324): faixa de status e horário de silêncio.
// Painel de Avisos (decisão #439): todos os avisos por grupo, cada um com WhatsApp e Celular (inputs "w:<tipo>" e "c:<tipo>").
// Avisos fixos aparecem travados ("Sempre ligado"); o Super Admin liga/desliga os fixos para todos ("fw:"/"fc:").
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { salvarAvisos, testarAviso } from "./actions";
import AtivarCelular from "./AtivarCelular";

export type LinhaAviso = { id: string; grupo: string; icone: string; rotulo: string; exemplo: string; travado: boolean; w: boolean; c: boolean;
  /** Valor padrão do sistema (definido no desenvolvimento), usado pelo botão Restaurar configurações */
  padrao: boolean };
type Inicial = {
  numeroAvisos: string; whatsapp: string; ultimoAvisoEm: string | null; aparelhos: number;
  silencioAtivo: boolean; silencioDe: string; silencioAte: string;
  /** Avisos que a pessoa vê, na ordem dos grupos */
  avisos: LinhaAviso[];
  /** Só no Super Admin: os avisos fixos dos usuários, que ele liga/desliga para todos */
  fixos?: LinhaAviso[];
};

const chip = (cl: string) => `inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${cl}`;

export default function FormAvisos({ inicial }: { inicial: Inicial }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  // Estado de cada chave: "w:quente", "c:quente", "fw:numero-queda"...
  const [chaves, setChaves] = useState<Record<string, boolean>>(() => {
    const r: Record<string, boolean> = {};
    for (const a of inicial.avisos) { r[`w:${a.id}`] = a.w; r[`c:${a.id}`] = a.c; }
    for (const a of inicial.fixos ?? []) { r[`fw:${a.id}`] = a.w; r[`fc:${a.id}`] = a.c; }
    return r;
  });
  // Restaurar configurações: volta os interruptores dos avisos da pessoa para o padrão do sistema,
  // sem olhar o que estava salvo. Não mexe no horário de silêncio, no número nem nos avisos fixos de todos (Super Admin).
  // Grava quando a pessoa clicar em Salvar.
  function restaurar() {
    const r = { ...chaves };
    for (const a of inicial.avisos) if (!a.travado) { r[`w:${a.id}`] = a.padrao; r[`c:${a.id}`] = a.padrao; }
    setChaves(r);
    toast("Interruptores de volta ao padrão. Clique em Salvar para gravar.", "ok");
  }
  const [silencio, setSilencio] = useState(inicial.silencioAtivo);
  const [de, setDe] = useState(inicial.silencioDe);
  const [ate, setAte] = useState(inicial.silencioAte);
  // Trechos silenciosos na faixa de 24 h (em %). Passando da meia-noite (ex.: 22:00 → 07:00) vira dois trechos
  const trechos = (() => {
    const min = (h: string) => { const [a, b] = h.split(":").map(Number); return Number.isFinite(a) ? a * 60 + (b || 0) : 0; };
    const d = min(de), f = min(ate), pc = (m: number) => (m / 1440) * 100;
    if (d === f) return [] as { ini: number; fim: number }[];
    return d < f ? [{ ini: pc(d), fim: pc(f) }] : [{ ini: 0, fim: pc(f) }, { ini: pc(d), fim: 100 }];
  })();
  // "hoje às 14:35", "ontem às 14:35" ou "05/12 às 14:35" (horário de Brasília)
  const ultimo = (() => {
    if (!inicial.ultimoAvisoEm) return null;
    const d = new Date(inicial.ultimoAvisoEm), agora = new Date();
    const dia = (x: Date) => x.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
    const hm = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
    if (dia(d) === dia(agora)) return `hoje às ${hm}`;
    if (dia(d) === dia(new Date(agora.getTime() - 86400_000))) return `ontem às ${hm}`;
    return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" })} às ${hm}`;
  })();
  const temNumero = !!(inicial.numeroAvisos || inicial.whatsapp);
  // Número que recebe: o dos avisos ou, em branco, o do cadastro
  const [numero, setNumero] = useState(inicial.numeroAvisos);
  const [editandoNumero, setEditandoNumero] = useState(false);
  const numeroMostrado = numero || inicial.whatsapp;
  const textoCelular = inicial.aparelhos > 0 ? `celular (app) ativado em ${inicial.aparelhos} aparelho${inicial.aparelhos > 1 ? "s" : ""}` : "celular (app): nenhum aparelho ativado";
  // Agrupa na ordem em que vieram
  const grupos = (lista: LinhaAviso[]) => lista.reduce<{ grupo: string; itens: LinhaAviso[] }[]>((acc, a) => {
    const g = acc.find((x) => x.grupo === a.grupo);
    if (g) g.itens.push(a); else acc.push({ grupo: a.grupo, itens: [a] });
    return acc;
  }, []);
  // Cartões na ordem: avisos fixos de todos (só Super Admin) e depois os grupos; divididos em duas metades de tamanho parecido
  const cartoes = [
    ...(inicial.fixos ? [{ titulo: "Avisos fixos dos usuários (vale para todos)", itens: inicial.fixos, prefixo: "f" as const, testid: "avisos-fixos", ajuda: "Os usuários recebem estes avisos sem poder desligar. O que você desligar aqui deixa de sair para todos." }] : []),
    ...grupos(inicial.avisos).map((g) => ({ titulo: g.grupo === "Plataforma" ? "Plataforma (só Super Admin)" : g.grupo, itens: g.itens, prefixo: "" as const, testid: `grupo-${g.grupo}`, ajuda: undefined as string | undefined })),
  ];
  // Peso de cada cartão = linhas + cabeçalho; corta onde a primeira metade chega mais perto da metade do total
  const corte = (() => {
    const pesos = cartoes.map((c) => c.itens.length + 1), total = pesos.reduce((a, b) => a + b, 0);
    let soma = 0, melhor = 0, dif = Infinity;
    for (let i = 0; i <= pesos.length; i++) { const d = Math.abs(total / 2 - soma); if (d < dif) { dif = d; melhor = i; } soma += pesos[i] ?? 0; }
    return melhor;
  })();
  // Uma chave (interruptor); o rótulo do canal fica no cabeçalho do cartão (WhatsApp | Celular)
  const chave = (nome: string, rotulo: string, aviso: string, travado: boolean) => (
    <label className={`flex items-center justify-center min-h-[48px] w-[54px] shrink-0 ${travado ? "" : "cursor-pointer"}`}>
      <input type="checkbox" name={travado ? undefined : nome} className="interruptor" checked={!!chaves[nome]} disabled={travado}
        onChange={(e) => setChaves({ ...chaves, [nome]: e.target.checked })} aria-label={`${aviso}: ${rotulo}`} />
    </label>
  );
  const bloco = (titulo: string, itens: LinhaAviso[], prefixo: "" | "f", testid: string, ajuda?: string) => (
    <div key={titulo} className="card !p-0 overflow-hidden mb-3 [break-inside:avoid]" data-testid={testid}>
      <div className="flex items-center gap-1.5 px-3.5 py-3" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="flex-1 min-w-0"><b className="text-[15px] break-words">{titulo}</b>{ajuda && <span className="help block">{ajuda}</span>}</div>
        <span className="w-[54px] shrink-0 text-center text-[10.5px] font-extrabold" style={{ color: "var(--muted)" }}>WhatsApp</span>
        <span className="w-[54px] shrink-0 text-center text-[10.5px] font-extrabold" style={{ color: "var(--muted)" }}>Celular</span>
      </div>
      {itens.map((a, i) => (
        <div key={a.id} className="flex items-center gap-2 px-3.5 py-1.5" style={i ? { borderTop: "1px solid var(--border)" } : undefined} data-testid={`aviso-${prefixo}${a.id}`} title={a.exemplo}>
          <span className="text-[18px] w-[24px] text-center shrink-0" aria-hidden="true">{a.icone}</span>
          <div className="flex-1 min-w-0">
            <b className="block text-[13px] leading-snug [overflow-wrap:anywhere]">{a.rotulo}</b>
            {a.travado && <span className="block text-[10.5px] font-bold mt-0.5" style={{ color: "#51615a" }} data-testid="sempre-ligado">🔒 Sempre ligado</span>}
          </div>
          {chave(`${prefixo}w:${a.id}`, "WhatsApp", a.rotulo, a.travado)}
          {chave(`${prefixo}c:${a.id}`, "Celular", a.rotulo, a.travado)}
        </div>
      ))}
    </div>
  );

  const metades = [cartoes.slice(0, corte), cartoes.slice(corte)].map((lista) => lista.map((c) => bloco(c.titulo, c.itens, c.prefixo, c.testid, c.ajuda)));

  return (
    <form
      className="mt-3 space-y-3"
      data-testid="form-avisos"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        iniciar(async () => { const r = await salvarAvisos(fd); toast(r.mensagem, r.ok ? "ok" : "erro"); router.refresh(); });
      }}
    >
      {/* Cartão único (decisão #389): em cima o status e o número que recebe; embaixo o horário de silêncio com a faixa do dia */}
      <div className="card p-4 md:p-0 md:grid md:grid-cols-[1.1fr_1fr]">
        <div data-testid="status-avisos" className="md:p-5">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ background: temNumero ? "#0e9f5a" : "#d99a00", boxShadow: `0 0 0 4px ${temNumero ? "#e3f6ec" : "#fff7e0"}` }} />
            <b className="text-[16px]">{temNumero ? "Avisos funcionando" : "Cadastre o número que recebe os avisos"}</b>
          </div>
          <div className="flex flex-wrap items-center gap-3.5 mt-3.5 rounded-xl px-4 py-3.5" style={{ background: "var(--primary-soft, #e3f6ec)" }}>
            <span className="w-[42px] h-[42px] rounded-full grid place-items-center text-white shrink-0" style={{ background: "var(--primary)" }} aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.5 15.2L2 22l4.9-1.5A10 10 0 1 0 12 2Zm5.2 14c-.2.6-1.2 1.1-1.7 1.2-.4.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.3-1-2.5s.6-1.8.9-2c.2-.2.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.2-.3.3-.1.6.2.3.7 1.2 1.6 1.9 1.1.9 2 1.2 2.3 1.4.3.1.4.1.6-.1l.8-1c.2-.2.4-.2.6-.1l1.8.9c.3.1.4.2.5.3.1.2.1.8-.1 1.4Z" /></svg>
            </span>
            <div className="min-w-0">
              <small className="block text-[12.5px]" style={{ color: "var(--muted)" }}>Os avisos chegam neste WhatsApp</small>
              <strong className="text-[22px] leading-tight" data-testid="numero-mostrado">{temNumero ? numeroMostrado.replace(/^\+55\s*/, "") : "Nenhum número cadastrado"}</strong>
            </div>
            <div className="flex flex-wrap gap-2 md:ml-auto max-md:w-full [&>button]:max-md:flex-1">
              <button type="button" className="btn-ghost" data-testid="alterar-numero" onClick={() => setEditandoNumero(!editandoNumero)}>{editandoNumero ? "Fechar" : temNumero ? "Alterar número" : "Cadastrar número"}</button>
              <button type="button" className="btn-primary" disabled={pendente} onClick={() => iniciar(async () => { const r = await testarAviso(); toast(r.mensagem, r.ok ? "ok" : "erro"); })}>Enviar aviso de teste</button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 mt-3" data-testid="info-avisos">
            <span className="rounded-full px-3 py-1.5 text-[13px]" style={{ background: "var(--surface-3, #f3f6f4)", color: "var(--muted)" }}>🕓 {ultimo ? `Último aviso: ${ultimo}` : "Nenhum aviso enviado ainda"}</span>
            <span className="rounded-full px-3 py-1.5 text-[13px]" style={{ background: "var(--surface-3, #f3f6f4)", color: "var(--muted)" }}>📱 {textoCelular}</span>
          </div>
          <input type="hidden" name="numeroAvisos" value={numero} />
          {editandoNumero && (
            <div className="mt-3 max-w-[320px]">
              <label className="label" htmlFor="numeroAvisos">WhatsApp que recebe os avisos</label>
              <input id="numeroAvisos" className="input" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder={inicial.whatsapp || "(11) 98765-4321"} />
              <p className="help mt-0.5">{inicial.whatsapp ? `Em branco: usa o do cadastro (${inicial.whatsapp}).` : "Informe DDD + número."}</p>
              <button type="submit" className="btn-primary mt-2" disabled={pendente} data-testid="salvar-numero">{pendente ? "Salvando…" : "Salvar número"}</button>
            </div>
          )}
        </div>

        <hr className="my-4 md:hidden" style={{ borderColor: "var(--border)" }} />

        {/* Horário de silêncio, com a faixa do dia (0h–24h) mostrando quando os avisos esperam */}
        <div data-testid="silencio" className="md:p-5 md:border-l" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center gap-2.5">
            <span className="text-[22px]">🌙</span>
            <b className="text-[16px]">Horário de silêncio</b> <span className={chip("bg-[#fff7e0] text-[#8a5a00]")}>NOVO</span>
            <input type="checkbox" name="silencioAtivo" className="interruptor ml-auto" checked={silencio} onChange={(e) => setSilencio(e.target.checked)} aria-label="Ligar horário de silêncio" />
          </div>
          <div style={silencio ? undefined : { opacity: 0.45 }} data-testid="faixa-dia">
            <div className="relative h-[34px] mt-4 rounded-[10px] overflow-hidden" style={{ background: "var(--surface-3, #f3f6f4)" }} aria-hidden="true">
              {trechos.map((t, i) => (
                <div key={i} className="absolute top-0 bottom-0 grid place-items-center text-[12px] font-bold" style={{ left: `${t.ini}%`, width: `${t.fim - t.ini}%`, color: silencio ? "#2a4f9a" : "#8a958f",
                  background: silencio ? "repeating-linear-gradient(135deg,#d9e6ff,#d9e6ff 6px,#c8dbff 6px,#c8dbff 12px)" : "#dfe5e2" }}>
                  {t.fim - t.ini > 14 && i === (trechos.length > 1 ? 0 : 0) ? "Silêncio" : ""}
                </div>
              ))}
            </div>
            <div className="flex justify-between text-[11.5px] mt-1" style={{ color: "var(--muted)" }} aria-hidden="true"><span>0h</span><span>6h</span><span>12h</span><span>18h</span><span>24h</span></div>
            <div className="flex flex-wrap items-center gap-2.5 mt-3.5">
              <span className="help">Das</span>
              <input type="time" name="silencioDe" className="input !w-[150px] !text-[16px] !font-bold" value={de} onChange={(e) => setDe(e.target.value)} />
              <span className="help">até</span>
              <input type="time" name="silencioAte" className="input !w-[150px] !text-[16px] !font-bold" value={ate} onChange={(e) => setAte(e.target.value)} />
            </div>
          </div>
          <p className="help mt-2 max-w-[80ch]">Nesse período os avisos esperam e chegam juntos quando terminar. Avisos de conexão (IP) e de queda do número não esperam. Horário de Brasília.</p>
        </div>
      </div>

      {/* Grade de cartões no PC largo: duas metades; cada metade com 2 colunas. O cartão do Celular (app) fica
          embaixo da metade da direita, no espaço que sobrava. Abaixo de 1280 px a ordem é a mesma de antes. */}
      <div className="xl:grid xl:grid-cols-2 xl:gap-3 xl:items-start" data-testid="grade-avisos">
        <div className="lg:columns-2 gap-3" data-testid="cartoes-avisos">{metades[0]}</div>
        <div>
          <div className="lg:columns-2 gap-3">{metades[1]}</div>
          {/* Notificações no celular (app — decisão #99): ativar este aparelho */}
          <div className="card p-3" data-testid="cartao-celular">
            <b className="text-[13px]">Celular (app)</b>
            <span className="help block">Ative este aparelho para receber os avisos marcados na coluna Celular.</span>
            <AtivarCelular />
          </div>
          <p className="help mt-3">Cada aviso sai uma vez só por acontecimento, no WhatsApp e no celular. Os avisos de leads, quando vêm muitos juntos, viram um resumo: o primeiro chega na hora e os seguintes, em até 10 minutos, chegam juntos. Os avisos de início e de fim de campanha chegam na hora (fora do horário de silêncio).</p>
        </div>
      </div>

      <div className="flex justify-end gap-2 pb-24 max-md:flex-col-reverse">
        <button type="button" className="btn-ghost justify-center max-md:w-full max-md:min-h-[48px]" onClick={restaurar} disabled={pendente} data-testid="restaurar-avisos">Restaurar configurações</button>
        <button type="submit" className="btn-primary max-md:w-full max-md:min-h-[48px]" disabled={pendente}>{pendente ? "Salvando…" : "Salvar"}</button>
      </div>
    </form>
  );
}
