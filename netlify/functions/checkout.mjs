import { conferirItens, opcoesDeFrete, resposta } from "../lib/loja.mjs";

const obrigatorios = ["nome", "email", "telefone", "cpf", "cep", "rua", "numero", "bairro", "cidade", "uf"];

export default async (req) => {
  if (req.method !== "POST") return resposta(405, { erro: "Método não permitido." });
  try {
    const { itens, frete, cliente = {} } = await req.json();
    for (const c of obrigatorios) {
      if (!String(cliente[c] || "").trim()) return resposta(400, { erro: "Preencha todos os dados de entrega." });
    }
    if (!/^\S+@\S+\.\S+$/.test(cliente.email)) return resposta(400, { erro: "Confira o e-mail." });
    const cpf = String(cliente.cpf).replace(/\D/g, "");
    if (cpf.length !== 11) return resposta(400, { erro: "Confira o CPF." });
    const cep = String(cliente.cep).replace(/\D/g, "");

    // Preços e frete recalculados aqui, nunca aceitos do navegador.
    const conferidos = conferirItens(itens);
    const opcoes = await opcoesDeFrete(cep, conferidos);
    const escolhido = opcoes.find((o) => o.id === String(frete));
    if (!escolhido) return resposta(400, { erro: "O frete mudou. Escolha a opção de entrega de novo." });

    const site = process.env.SITE_URL || "https://mayoraculos7.com.br";
    const pedido = `M7-${Date.now().toString(36).toUpperCase()}`;
    const preferencia = {
      items: conferidos.map((i) => ({ id: i.slug, title: i.nome, quantity: i.qtd, unit_price: i.preco, currency_id: "BRL" })),
      shipments: { mode: "not_specified", cost: escolhido.preco },
      payer: {
        name: cliente.nome,
        email: cliente.email,
        phone: { number: String(cliente.telefone).replace(/\D/g, "") },
        identification: { type: "CPF", number: cpf },
        address: { zip_code: cep, street_name: cliente.rua, street_number: String(cliente.numero) },
      },
      external_reference: pedido,
      metadata: {
        pedido,
        frete: `${escolhido.nome} (${escolhido.prazo})`,
        entrega: `${cliente.rua}, ${cliente.numero} ${cliente.complemento || ""} - ${cliente.bairro}, ${cliente.cidade}/${cliente.uf} - CEP ${cep}`,
        telefone: cliente.telefone,
      },
      back_urls: { success: `${site}/obrigado/`, pending: `${site}/obrigado/`, failure: `${site}/carrinho/` },
      auto_return: "approved",
      statement_descriptor: "MAYORACULOS7",
      notification_url: `${site}/api/aviso-pagamento`,
    };

    const r = await fetch("https://api.mercadopago.com/checkout/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.MP_ACCESS_TOKEN}` },
      body: JSON.stringify(preferencia),
    });
    const d = await r.json();
    if (!r.ok || !d.init_point) return resposta(502, { erro: "Não foi possível abrir o pagamento. Tente de novo." });
    return resposta(200, { url: d.init_point, pedido });
  } catch (e) {
    return resposta(400, { erro: e.message });
  }
};
