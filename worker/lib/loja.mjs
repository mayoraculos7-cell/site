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

// ---------- motoboy: preço por distância ----------
// Coordenadas aproximadas do CEP. Se não achar, o motoboy sai pelo preço cheio.
const cacheCoord = new Map();
let ultimoErroGeo = "";
async function coordenadasDoCep(cep) {
  if (cacheCoord.has(cep)) return cacheCoord.get(cep);
  const tentar = async (url, ler) => {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(4000), headers: { Accept: "application/json", "User-Agent": "Mayoraculos7/1.0 (+https://mayoraculos7.com.br)" } });
      if (!r.ok) { ultimoErroGeo = `HTTP ${r.status} ${(await r.text()).slice(0, 120)}`; return null; }
      const c = ler(await r.json());
      const lat = Number(c?.lat), lng = Number(c?.lng);
      return Number.isFinite(lat) && Number.isFinite(lng) && lat && lng ? { lat, lng } : null;
    } catch (e) { ultimoErroGeo = String(e).slice(0, 120); return null; }
  };
  // Só a AwesomeAPI: a BrasilAPI devolve o centro da cidade para vários CEPs, o que daria distância errada.
  const c = await tentar(`https://cep.awesomeapi.com.br/json/${cep}`, (j) => ({ lat: j.lat, lng: j.lng }));
  if (c) cacheCoord.set(cep, c);
  return c;
}
// Distância em km pelas ruas (estimada: linha reta x 1,3).
function distanciaKm(a, b) {
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h)) * 1.3;
}
// MOTOBOY_FAIXAS = "3:10,6:15,10:22,15:30" (até X km: R$ Y). Acima da última faixa: MOTOBOY_PRECO.
export async function precoMotoboy(cep) {
  const maximo = Number(process.env.MOTOBOY_PRECO);
  if (!(maximo > 0) || !cepSPCapital(cep)) return null;
  const faixas = String(process.env.MOTOBOY_FAIXAS || "")
    .split(",").map((f) => f.split(":").map(Number))
    .filter(([km, v]) => km > 0 && v > 0).sort((a, b) => a[0] - b[0]);
  if (!faixas.length) return { preco: maximo };
  const [origem, destino] = await Promise.all([coordenadasDoCep(process.env.CEP_ORIGEM), coordenadasDoCep(cep)]);
  if (!origem || !destino) return { preco: maximo };
  const km = distanciaKm(origem, destino);
  const faixa = faixas.find(([ate]) => km <= ate);
  return { preco: faixa ? faixa[1] : maximo, km };
}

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
  const moto = await precoMotoboy(cep);
  if (moto) {
    opcoes.unshift({ id: "motoboy", nome: "Motoboy (São Paulo capital)", prazo: "sai em até 2 dias úteis", preco: moto.preco, ...(moto.km != null ? { km: Math.round(moto.km * 10) / 10 } : { geo: ultimoErroGeo }) });
  }
  if (!opcoes.length) throw new Error("Não encontramos frete para esse CEP. Fale com a gente pelo WhatsApp.");
  return opcoes.sort((a, b) => a.preco - b.preco);
}
