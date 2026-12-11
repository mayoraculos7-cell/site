// Funções compartilhadas: catálogo, cálculo de frete e respostas HTTP.
import produtos from "../../src/_data/produtos.json";

const cache = Object.fromEntries(produtos.map((p) => [p.slug, p]));
export function catalogo() {
  return cache;
}

export const resposta = (status, corpo) => new Response(JSON.stringify(corpo), {
  status,
  headers: { "Content-Type": "application/json; charset=utf-8" },
});

// Confere os itens do carrinho contra o catálogo (o preço nunca vem do navegador).
export function conferirItens(itens) {
  const cat = catalogo();
  if (!Array.isArray(itens) || itens.length === 0 || itens.length > 50) throw new Error("Carrinho vazio.");
  return itens.map((i) => {
    const p = cat[i.slug];
    const v = p && p.ativo && p.variantes[Number(i.variante)];
    const qtd = Math.floor(Number(i.qtd));
    if (!v || v.preco == null || !(qtd >= 1 && qtd <= 20)) throw new Error("Um produto do carrinho não está disponível.");
    if (p.estoque === 0) throw new Error(`${p.nome} está esgotado.`);
    return {
      slug: p.slug,
      nome: p.variantes.length > 1 ? `${p.nome} (${v.nome})` : p.nome,
      preco: v.preco,
      peso_g: v.peso_g || 100,
      qtd,
    };
  });
}

const cepSPCapital = (cep) => {
  const n = Number(cep.slice(0, 5));
  return (n >= 1000 && n <= 5999) || (n >= 8000 && n <= 8499);
};

// Calcula as opções de frete para os itens conferidos.
export async function opcoesDeFrete(cep, itens) {
  if (!/^\d{8}$/.test(cep)) throw new Error("CEP inválido.");
  const subtotal = itens.reduce((s, i) => s + i.preco * i.qtd, 0);
  const pesoKg = (itens.reduce((s, i) => s + i.peso_g * i.qtd, 0) + Number(process.env.EMBALAGEM_PESO_G || 150)) / 1000;
  const [alt, larg, comp] = (process.env.CAIXA_CM || "10,15,20").split(",").map(Number);

  const opcoes = [];
  const token = process.env.MELHOR_ENVIO_TOKEN;
  if (!token) throw new Error("Frete ainda não configurado.");
  const base = process.env.MELHOR_ENVIO_SANDBOX === "sim" ? "https://sandbox.melhorenvio.com.br" : "https://melhorenvio.com.br";
  const r = await fetch(`${base}/api/v2/me/shipment/calculate`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "User-Agent": `Mayoraculos7 (${process.env.CONTATO_EMAIL || "mayoraculos7@gmail.com"})`,
    },
    body: JSON.stringify({
      from: { postal_code: process.env.CEP_ORIGEM },
      to: { postal_code: cep },
      package: { height: alt, width: larg, length: comp, weight: Math.max(0.1, pesoKg) },
      options: { insurance_value: subtotal, receipt: false, own_hand: false },
    }),
  });
  if (!r.ok) throw new Error("Não foi possível calcular o frete agora. Tente de novo em instantes.");
  const servicos = await r.json();
  // Só as transportadoras que a loja usa: SEDEX, Jadlog e Loggi (a mais barata de cada).
  // "Centralizado" e "Coleta" ficam de fora porque exigem um ponto ou agendamento específico.
  const empresaDe = (s) => {
    const empresa = String(s.company?.name || "").toLowerCase();
    const servico = String(s.name || "").toLowerCase();
    if (/centralizado|coleta/.test(servico)) return null;
    if (empresa.includes("correios") && servico.includes("sedex")) return "sedex";
    if (empresa.includes("jadlog")) return "jadlog";
    if (empresa.includes("loggi")) return "loggi";
    return null;
  };
  const maisBarato = {};
  for (const s of servicos) {
    if (s.error || !s.price) continue;
    const empresa = empresaDe(s);
    if (!empresa) continue;
    const preco = Number(s.custom_price || s.price);
    if (maisBarato[empresa] && Number(maisBarato[empresa].custom_price || maisBarato[empresa].price) <= preco) continue;
    maisBarato[empresa] = s;
  }
  for (const s of Object.values(maisBarato)) {
    const dias = Number(s.custom_delivery_time || s.delivery_time) + 2;
    opcoes.push({
      id: String(s.id),
      nome: `${s.company?.name || ""} ${s.name}`.trim(),
      prazo: `até ${dias} dias úteis`,
      preco: Number(s.custom_price || s.price),
    });
  }
  const motoboy = Number(process.env.MOTOBOY_PRECO);
  if (motoboy > 0 && cepSPCapital(cep)) {
    opcoes.unshift({ id: "motoboy", nome: "Motoboy (São Paulo capital)", prazo: "sai em até 2 dias úteis", preco: motoboy });
  }
  if (!opcoes.length) throw new Error("Não encontramos frete para esse CEP. Fale com a gente pelo WhatsApp.");
  return opcoes.sort((a, b) => a.preco - b.preco);
}
