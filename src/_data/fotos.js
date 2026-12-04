// Lê as fotos da pasta src/fotos, gera versões leves (webp e jpg) e organiza por nome.
// Nome do arquivo = identificador do produto (ex.: banho-abre-caminhos.jpg).
// Fotos extras do mesmo produto: banho-abre-caminhos-2.jpg, banho-abre-caminhos-3.jpg...
import { readdirSync, existsSync } from "node:fs";
import Image from "@11ty/eleventy-img";

const PASTA = "src/fotos";

export default async function () {
  if (!existsSync(PASTA)) return {};
  const arquivos = readdirSync(PASTA).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  const fotos = {};
  for (const arquivo of arquivos) {
    const nome = arquivo.replace(/\.[^.]+$/, "").toLowerCase().trim();
    const [, chave, numero] = nome.match(/^(.*?)(?:-(\d+))?$/);
    try {
      const meta = await Image(`${PASTA}/${arquivo}`, {
        widths: [480, 1000],
        formats: ["webp", "jpeg"],
        outputDir: "_site/img/",
        urlPath: "/img/",
      });
      (fotos[chave] ||= []).push({
        ordem: Number(numero || 1),
        pequena: meta.webp[0].url,
        webp: meta.webp.map((m) => m.srcset).join(", "),
        jpeg: meta.jpeg.map((m) => m.srcset).join(", "),
        fallback: meta.jpeg[meta.jpeg.length - 1].url,
      });
    } catch (e) {
      console.warn(`[fotos] Não consegui ler ${arquivo}: ${e.message}`);
    }
  }
  for (const k of Object.keys(fotos)) fotos[k].sort((a, b) => a.ordem - b.ordem);
  return fotos;
}
