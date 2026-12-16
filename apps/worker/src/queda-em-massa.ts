// Alerta de quedas em massa (decisão #216): vários números caindo ao mesmo tempo quase nunca é "internet": é o WhatsApp
// recusando a conexão (ex.: erro 405 por versão vencida). O Super Admin é avisado no celular na hora, uma vez por hora.
import { DisconnectReason } from "@whiskeysockets/baileys";

export const JANELA_MASSA_MS = 10 * 60_000;
export const MINIMO_NUMEROS = 3;
export const SILENCIO_MASSA_MS = 60 * 60_000;

export class QuedaEmMassa {
  private quedas = new Map<string, { codigo: number; em: number }>();
  private ultimoAlerta = -Infinity;

  constructor(private enviar: (texto: string, chave?: string, tipoId?: string) => Promise<void>, private agora: () => number = Date.now) {}

  /** Registra a queda de um número (ignora o reinício normal pós-QR e a conexão aberta em outro lugar). */
  async registrar(id: string, codigo: number) {
    if (codigo === DisconnectReason.restartRequired || codigo === DisconnectReason.connectionReplaced) return;
    const agora = this.agora();
    this.quedas.set(id, { codigo, em: agora });
    for (const [k, q] of this.quedas) if (agora - q.em > JANELA_MASSA_MS) this.quedas.delete(k);
    if (this.quedas.size < MINIMO_NUMEROS || agora - this.ultimoAlerta < SILENCIO_MASSA_MS) return;
    this.ultimoAlerta = agora;
    const recusa = [...this.quedas.values()].filter((q) => q.codigo === 405).length >= MINIMO_NUMEROS;
    const texto = recusa
      ? `⚠️ ${this.quedas.size} números do WhatsApp foram recusados (erro 405) nos últimos 10 minutos. Provável versão do WhatsApp Web vencida: o sistema já tentou atualizar a versão sozinho. Se os números não voltarem, avise o suporte técnico.`
      : `⚠️ ${this.quedas.size} números do WhatsApp caíram nos últimos 10 minutos. Pode ser instabilidade do WhatsApp ou da VPS. Veja a tela Online e os Logs.`;
    // Chave da hora: depois de um reinício do serviço o mesmo alerta não sai de novo na mesma hora (decisão #422)
    // Tipo "quedas-massa" do painel de Avisos (decisão #439): decide quem recebe no celular
    await this.enviar(texto, `queda-em-massa|${Math.floor(agora / SILENCIO_MASSA_MS)}`, "quedas-massa").catch(() => undefined);
  }
}
