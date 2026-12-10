// Gera deploy/pagina-manutencao/index.html a partir da MESMA tela "Sistema em atualização" do sistema (MaintenanceScreen).
// O Caddy serve esse HTML pronto nos segundos em que o site reinicia (o site está fora do ar e não consegue montar a tela).
// Rode depois de mudar MaintenanceScreen, FundoCircuitos, CircuitBackground ou as regras .manut* / .login-* do globals.css:
//   cd apps/web && npx tsx --tsconfig scripts/tsconfig-gerar.json scripts/gerar-pagina-manutencao.tsx
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const raiz = resolve(__dirname, "..");
const css = readFileSync(resolve(raiz, "app/globals.css"), "utf8");

// Separa o CSS em regras de nível raiz (respeitando chaves) e guarda só as da tela de manutenção e do fundo animado do login
function regrasRaiz(texto: string): string[] {
  const semComentarios = texto.replace(/\/\*[\s\S]*?\*\//g, "");
  const regras: string[] = [];
  let nivel = 0, ini = 0;
  for (let i = 0; i < semComentarios.length; i++) {
    const c = semComentarios[i];
    if (c === "{") nivel++;
    else if (c === "}") { nivel--; if (nivel === 0) { regras.push(semComentarios.slice(ini, i + 1).trim()); ini = i + 1; } }
  }
  return regras;
}
const quer = /manut|login-future|login-orb|login-particle|login-circuit|login-azul|fundo-circuitos|circuit|loginFloat/;
const cssTela = regrasRaiz(css).filter((r) => !r.startsWith("@tailwind") && quer.test(r)).join("\n");

async function main() {
// Os componentes usam o JSX automático do Next; aqui o React é entregue como global antes de carregar a tela
(globalThis as unknown as { React: typeof React }).React = React;
const { default: MaintenanceScreen } = await import("../components/app/MaintenanceScreen");
const corpo = renderToStaticMarkup(createElement(MaintenanceScreen, { progresso: null }));

const html = `<!doctype html>
<!-- GERADO por apps/web/scripts/gerar-pagina-manutencao.tsx a partir da tela "Sistema em atualização" do sistema (MaintenanceScreen). NÃO editar à mão.
     Página mostrada pelo Caddy nos segundos em que o site reinicia (decisão #103). Recarrega sozinha a cada 15 s.
     Tema claro = verde; tema escuro = azul (segue o tema do aparelho). Sem o andamento em % (o site está fora do ar): barra em movimento. -->
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="15">
<title>FilaPro Leads — em atualização</title>
<style>
*{box-sizing:border-box;margin:0}
html,body{height:100%;overflow:hidden;background:#04150F;font-family:"Plus Jakarta Sans",system-ui,sans-serif}
.manut{position:fixed;inset:0;z-index:95;overflow:hidden}
.fundo-circuitos{position:fixed}
${cssTela}
</style>
<script>try{if(matchMedia("(prefers-color-scheme: dark)").matches)document.documentElement.setAttribute("data-theme","dark")}catch(e){}</script>
</head>
<body>
${corpo}
</body>
</html>
`;
writeFileSync(resolve(raiz, "../../deploy/pagina-manutencao/index.html"), html);
console.log("Página de manutenção gerada:", html.length, "bytes");
}
main().catch((e) => { console.error(e); process.exit(1); });
