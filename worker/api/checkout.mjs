import { conferirItens, opcoesDeFrete, resposta } from "../lib/loja.mjs";
import { salvarPedido } from "../lib/pedidos.mjs";

const obrigatorios = ["nome", "email", "telefone", "cpf", "cep", "rua", "numero", "bairro", "cidade", "uf"];

export default async (req) => {
  if (req.method !== "POST") return resposta(405, { erro: "Método não permitido." });
  try {
    const { itens, frete, cliente = {}, coord } = await req.json();
    for (const c of obrigatorios) {
      if (!String(cliente[c] || "").trim()) return resposta(400, { erro: "Preencha todos os dados de entrega." });
    }
    if (!/^\S+@\S+\.\S+$/.test(cliente.email)) return resposta(400, { erro: "Confira o e-mail." });
    const cpf = String(cliente.cpf).replace(/\D/g, "");
    if (cpf.length !== 11) return resposta(400, { erro: "Confira o CPF." });
    const cep = String(cliente.cep).replace(/\D/g, "");

    // Preços e frete recalculados aqui, nunca aceitos do navegador.
    const conferidos = conferirItens(itens);
    const opcoes = await opcoesDeFrete(cep, conferidos, coord);
    const escolhido = opcoes.find((o) => o.id === String(frete));
    if (!escolhido) return resposta(400, { erro: "O frete mudou. Escolha a opção de entrega de novo." });

    const site = process.env.SITE_URL || "https://mayoraculos7.com.br";
    const pedido = `M7-${Date.now().toString(36).toUpperCase()}`;
    const subtotal = conferidos.reduce((s, i) => s + i.preco * i.qtd, 0);
    const limpo = (v) => String(v || "").trim().slice(0, 120);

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
    if (!r.ok || !d.init_point) {
      console.error("Mercado Pago recusou a preferência:", r.status, d.message || d.error, JSON.stringify(d.cause || ""));
      return resposta(502, { erro: "Não foi possível abrir o pagamento. Tente de novo.", codigo: `MP ${r.status}`, motivo: String(d.message || d.error || "").slice(0, 160) });
    }
    await salvarPedido({
      id: pedido,
      criado: new Date().toISOString(),
      status: "aguardando_pagamento",
      historico: [{ status: "aguardando_pagamento", em: new Date().toISOString() }],
      cliente: {
        nome: limpo(cliente.nome), email: limpo(cliente.email), telefone: limpo(cliente.telefone), cpf,
        cep, rua: limpo(cliente.rua), numero: limpo(cliente.numero), complemento: limpo(cliente.complemento),
        bairro: limpo(cliente.bairro), cidade: limpo(cliente.cidade), uf: limpo(cliente.uf).toUpperCase(),
      },
      itens: conferidos.map(({ slug, nome, preco, qtd }) => ({ slug, nome, preco, qtd })),
      frete: escolhido,
      subtotal,
      total: Math.round((subtotal + escolhido.preco) * 100) / 100,
    });

    return resposta(200, { url: d.init_point, pedido });
  } catch (e) {
    return resposta(400, { erro: e.message });
  }
};
