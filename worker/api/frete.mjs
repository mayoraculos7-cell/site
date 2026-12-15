import { conferirItens, opcoesDeFrete, resposta } from "../lib/loja.mjs";

export default async (req) => {
  if (req.method !== "POST") return resposta(405, { erro: "Método não permitido." });
  try {
    const { cep, itens, coord } = await req.json();
    const conferidos = conferirItens(itens);
    const opcoes = await opcoesDeFrete(String(cep || "").replace(/\D/g, ""), conferidos, coord);
    return resposta(200, { opcoes });
  } catch (e) {
    return resposta(400, { erro: e.message });
  }
};
