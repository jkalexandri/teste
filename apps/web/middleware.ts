// Proteção das páginas: sem cookie de sessão, volta para o login.
// Também repassa o caminho atual (x-pathname) para o layout conferir
// se o perfil pode abrir a tela. A validação completa da sessão (banco)
// acontece no layout de cada área.
// Modo manutenção (decisão #103): durante a atualização, recusa qualquer ação (formulários, botões e rotas da API)
// de quem não é Super Admin. As páginas abrem, mas mostram a tela "Sistema em atualização".
import { NextResponse, type NextRequest } from "next/server";
import { MSG_MANUTENCAO, emManutencao, tokenDeSuperAdmin } from "@/lib/manutencao";

const COOKIE_SESSAO = "filapro_sessao";
const PUBLICAS = ["/login", "/definir-senha", "/renovar", "/desligar-cobranca", "/privacidade", "/termos"];
// Rotas da API liberadas na manutenção: estado, presença (mostra a tela), login (o Super Admin pode entrar),
// sair e leads de anúncios (ficam guardados e são atendidos depois)
const API_LIVRES = ["/api/manutencao", "/api/status", "/api/monitor", "/api/presenca", "/api/auth/login", "/api/auth/verificar", "/api/auth/sair", "/api/auth/encerrar", "/api/anuncios/"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const api = pathname.startsWith("/api/");

  if (await emManutencao()) {
    const acao = req.method !== "GET" && req.method !== "HEAD";
    const livre = API_LIVRES.some((p) => pathname === p || pathname.startsWith(p));
    if ((api && !livre) || (!api && acao)) {
      if (!(await tokenDeSuperAdmin(req.cookies.get(COOKIE_SESSAO)?.value))) {
        return NextResponse.json({ ok: false, manutencao: true, mensagem: MSG_MANUTENCAO, erro: MSG_MANUTENCAO }, { status: 503, headers: { "x-manutencao": "1", "retry-after": "60" } });
      }
    }
  }
  if (api) return NextResponse.next();

  const publica = pathname === "/" || PUBLICAS.some((p) => pathname === p || pathname.startsWith(p + "/"));
  if (!publica && !req.cookies.get(COOKIE_SESSAO)) {
    // Atrás do Caddy o "req.url" é o endereço interno (localhost:3000) e o app instalado abria lá:
    // monta o endereço com o domínio que o navegador usou (Host / X-Forwarded-* repassados pelo Caddy)
    const host = req.headers.get("host") || req.headers.get("x-forwarded-host") || req.nextUrl.host;
    const proto = (req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "")).split(",")[0]!.trim();
    return NextResponse.redirect(`${proto}://${host}/login`);
  }
  const headers = new Headers(req.headers);
  headers.set("x-pathname", pathname);
  return NextResponse.next({ request: { headers } });
}

// Não passa por arquivos estáticos e internos do Next.
// Arquivos do app no celular (service worker, manifesto e ícones) também ficam livres (decisão #85).
// Roda no Node.js para consultar o banco (estado da manutenção).
// As rotas que RECEBEM ARQUIVO/FORMULÁRIO NÃO passam por aqui: no Next.js 15 o middleware copia o corpo da requisição e, com arquivos
// ou várias requisições juntas, a cópia se perde (erros "Response body object should not be disturbed or locked" e "Escolha um
// arquivo"). Cada uma confere a manutenção sozinha (`recusarEmManutencao`, decisões #230 e #231). Só estes caminhos EXATOS ficam de
// fora (têm de ser texto literal, o Next.js não aceita variável aqui): anexo da campanha, chat do suporte (cliente e Super Admin)
// e chat dos interessados (visitante e Super Admin). As AÇÕES DE SERVIDOR de /empresa-ia, /atendimento-ia (decisão #452) e /sdr/treinamento (envio de PDF/imagem)
// também ficam fora (decisão #313); a manutenção é conferida em `atorEmpresaIA`. As ações de servidor de /leads (importar planilha
// e salvar milhares de leads) também ficam fora: em produção a cópia do corpo falhava e dava "Escolha um arquivo" / "Application
// error" (JSON cortado); a manutenção é conferida em `ator()` de leads/actions.ts.
export const config = {
  runtime: "nodejs",
  matcher: [
    // Tudo, menos as ações de servidor (cabeçalho next-action): estas passam pela 2ª regra
    { source: "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icones/|api/campanhas/arquivo$|api/suporte$|api/suporte/[^/]+$|api/interessados/mensagens$|api/interessados/[^/]+$).*)", missing: [{ type: "header", key: "next-action" }] },
    // Ações de servidor: passam pelo middleware, EXCETO as das telas que enviam arquivo ou muitos dados (Empresa | IA, SDR > Treinamento, Leads e importações do SDR)
    { source: "/((?!_next/static|_next/image|favicon.ico|sw.js|manifest.webmanifest|icones/|api/campanhas/arquivo$|api/suporte$|api/suporte/[^/]+$|api/interessados/mensagens$|api/interessados/[^/]+$|empresa-ia|atendimento-ia|sdr/treinamento|leads$|sdr/leads$|sdr/acoes/nova$).*)", has: [{ type: "header", key: "next-action" }] },
  ],
};
