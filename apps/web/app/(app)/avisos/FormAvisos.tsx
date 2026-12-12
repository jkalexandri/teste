"use client";

// Formulário de Avisos (modelo 7 aprovado — decisão #324): faixa de status, horário de silêncio e um cartão por aviso
// com a mensagem de exemplo. Cada interruptor é um input checkbox (name = campo do usuário).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/app/Toast";
import { salvarAvisos, testarAviso } from "./actions";
import AtivarCelular from "./AtivarCelular";

type Campo = "avisoQuente" | "avisoAnuncio" | "avisoRespondeu" | "avisoCampanhaInicio" | "avisoCampanhaFim" | "avisoConexao";
const TIPOS: { campo: Campo; icone: string; rotulo: string; exemplo: string; ignoraSilencio?: boolean; novo?: boolean }[] = [
  { campo: "avisoQuente", icone: "🔥", rotulo: "Lead Quente", exemplo: "🔥 Maria Silva é lead Quente." },
  { campo: "avisoAnuncio", icone: "📣", rotulo: "Lead de anúncio", exemplo: "📣 Novo lead do Google Ads: João Souza." },
  { campo: "avisoRespondeu", icone: "💬", rotulo: "Lead respondeu", exemplo: "💬 Ana respondeu: “Quero o preço”." },
  { campo: "avisoCampanhaInicio", icone: "▶️", rotulo: "Início de campanha", exemplo: "▶️ Campanha “Black Friday” iniciada." },
  { campo: "avisoCampanhaFim", icone: "✅", rotulo: "Fim de campanha", exemplo: "✅ Black Friday: 480 enviados, 12 falhas." },
  { campo: "avisoConexao", icone: "🔄", rotulo: "Conexão segura (IP)", exemplo: "🔄 Trocando seu IP. Reconecta em ~3 min.", ignoraSilencio: true, novo: true },
];
type Inicial = {
  numeroAvisos: string; whatsapp: string; avisoCelular: boolean; ultimoAvisoEm: string | null; aparelhos: number;
  silencioAtivo: boolean; silencioDe: string; silencioAte: string;
} & Record<Campo, boolean>;

const chip = (cl: string) => `inline-block rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${cl}`;

export default function FormAvisos({ inicial }: { inicial: Inicial }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const [ligados, setLigados] = useState<Record<Campo, boolean>>({
    avisoQuente: inicial.avisoQuente, avisoAnuncio: inicial.avisoAnuncio, avisoRespondeu: inicial.avisoRespondeu,
    avisoCampanhaInicio: inicial.avisoCampanhaInicio, avisoCampanhaFim: inicial.avisoCampanhaFim, avisoConexao: inicial.avisoConexao,
  });
  const [celular, setCelular] = useState(inicial.avisoCelular);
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
  const textoCelular = !celular ? "celular (app) desligado" : inicial.aparelhos > 0 ? `celular (app) ativado em ${inicial.aparelhos} aparelho${inicial.aparelhos > 1 ? "s" : ""}` : "celular (app) ligado, nenhum aparelho ativado";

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
      <div className="card p-4">
        <div data-testid="status-avisos">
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

        <hr className="my-4" style={{ borderColor: "var(--border)" }} />

        {/* Horário de silêncio, com a faixa do dia (0h–24h) mostrando quando os avisos esperam */}
        <div data-testid="silencio">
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

      {/* Um cartão por aviso */}
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3" data-testid="cartoes-avisos">
        {TIPOS.map((t) => {
          const on = ligados[t.campo];
          return (
            <div key={t.campo} className="card p-3 flex flex-col gap-2" style={on ? undefined : { background: "var(--surface-2, rgba(0,0,0,.04))", boxShadow: "none" }} data-testid={`aviso-${t.campo}`}>
              <div className="flex items-center gap-2">
                <span className="text-[20px]">{t.icone}</span>
                <b className="flex-1 text-[13.5px]">{t.rotulo}</b>
                {t.novo && <span className={chip("bg-[#fff7e0] text-[#8a5a00]")}>NOVO</span>}
                <input type="checkbox" name={t.campo} className="interruptor" checked={on} onChange={(e) => setLigados({ ...ligados, [t.campo]: e.target.checked })} aria-label={t.rotulo} />
              </div>
              <div className="rounded-[4px_12px_12px_12px] px-2.5 py-2 text-[12px]" style={{ background: "#e7f6dd", border: "1px solid #cfe8c2", color: "#1b2b20", opacity: on ? 1 : 0.45 }}>{t.exemplo}</div>
              <div className="flex flex-wrap gap-1.5">
                {on ? (
                  <>
                    <span className={chip("bg-[#e3f6ec] text-[#087a44]")}>WhatsApp</span>
                    {celular && <span className={chip("bg-[#e8f0ff] text-[#1f4fb4]")}>App</span>}
                    {silencio && <span className={chip("bg-[#eef2f0] text-[#51615a]")}>{t.ignoraSilencio ? "Ignora o silêncio" : "Espera o silêncio"}</span>}
                  </>
                ) : <span className={chip("bg-[#eef2f0] text-[#51615a]")}>Desligado</span>}
              </div>
            </div>
          );
        })}
      </div>

      {/* Notificações no celular (app — decisão #99) */}
      <div className="card p-3">
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" name="avisoCelular" className="interruptor mt-0.5" checked={celular} onChange={(e) => setCelular(e.target.checked)} />
          <span><b className="text-[13px]">Receber também no celular (app)</b><span className="help block">Os mesmos avisos chegam como notificação do FilaPro Leads nos aparelhos ativados abaixo.</span></span>
        </label>
        <AtivarCelular />
      </div>

      <p className="help">Os avisos de leads, quando vêm muitos juntos, viram um resumo: o primeiro chega na hora e os seguintes, em até 10 minutos, chegam juntos. Os avisos de início e de fim de campanha chegam na hora (fora do horário de silêncio).</p>
      <div className="flex justify-end gap-2 pb-24">
        <button type="submit" className="btn-primary" disabled={pendente}>{pendente ? "Salvando…" : "Salvar"}</button>
      </div>
    </form>
  );
}
