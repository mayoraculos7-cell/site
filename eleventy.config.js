export default function (config) {
  config.addPassthroughCopy({ "src/assets": "assets" });
  config.addFilter("brl", (v) =>
    v == null ? "" : "R$ " + Number(v).toFixed(2).replace(".", ",")
  );
  config.addFilter("ativos", (lista) => lista.filter((p) => p.ativo));
  config.addFilter("daIntencao", (lista, slug) =>
    lista.filter((p) => p.ativo && p.intencoes.includes(slug))
  );
  config.addFilter("porSlug", (lista, slug) => lista.find((p) => p.slug === slug));
  config.addFilter("json", (v) => JSON.stringify(v));
  config.addFilter("miniaturas", (fotos) =>
    Object.fromEntries(Object.entries(fotos || {}).map(([k, v]) => [k, v[0].pequena]))
  );
  return {
    dir: { input: "src", output: "_site" },
    markdownTemplateEngine: "njk",
    htmlTemplateEngine: "njk",
  };
}
