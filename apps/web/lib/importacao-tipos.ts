// Tipos da importação de leads usados no site (o serviço 24/7 tem o seu próprio, com os mesmos campos)
export type ResultadoImportacao = {
  salvos: number; semWhatsapp: number; jaEram: number; repetidosNaLista: number; deOutroUsuario: number; acimaDoLimite: number; limite: string | null; idsNovos: string[];
};
