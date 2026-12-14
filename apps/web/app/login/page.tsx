import LoginScreen from "@/components/login/LoginScreen";
import LoginFila from "@/components/login/LoginFila";
import AvisoManutencao from "@/components/login/AvisoManutencao";
import { prisma } from "@filapro/db";
import { variacaoLoginValida } from "@/lib/paletas";

// A variação (verde, azul, fila verde ou fila escura) é escolhida pelo Super Admin e vale para todos (decisão #395); lida a cada abertura
export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const cfg = await prisma.configVenda.findUnique({ where: { id: "config" }, select: { loginVariacao: true } }).catch(() => null);
  const variacao = variacaoLoginValida(cfg?.loginVariacao) ? cfg!.loginVariacao : "verde";
  return (
    <>
      {variacao === "fila-verde" || variacao === "fila-escura"
        ? <LoginFila tema={variacao === "fila-escura" ? "escura" : "verde"} />
        : <LoginScreen variacao={variacao} />}
      {/* Decisão #103: aviso de atualização por cima (não altera o login) */}
      <AvisoManutencao />
    </>
  );
}
