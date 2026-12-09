import { descontoPara, type Regra } from "./campanha-comum";

// Preço de venda das peças (código puro: roda no site e no admin).
// valor_compra = custo em R$ · preco_brl = venda em R$ · $U = venda em R$ × cotação do dia
// (ou preço fixo em $U quando preco_modo = "FIXO").

// Com false, nenhum preço aparece (cartões, página do produto, dados do Google, feeds): site só de
// cotação. Vale por cima da chave «Mostrar preços no site» do admin.
export const PRECOS_NO_SITE = false;

// Só o botão do WhatsApp: sem lista de cotação (o "+" dos cartões, "Agregar a mi cotización" e o
// carrinho do topo somem). O cliente pede tudo pelo WhatsApp, direto da página do produto.
export const SO_WHATSAPP = true;

// Regra de preço da gráfica: venda = custo × (1 + margem) + frete (margem 200% = custo × 3).
// O frete da Printi (R$ 35 por pedido) entra em CADA preço (cada quantidade de cada variação),
// assim nem o pedido mais barato dá prejuízo. Mudou a regra? Só aqui: kits prontos, variações e o
// "Desde" dos cartões usam esta conta (o "Desde" é gravado em preco_brl por
// scripts/catalogo/aplicar_precos_printi.cjs; rode de novo depois de mudar).
export const MARGEM_GRAFICA = 200; // % (catálogo Printi)
export const MARGEM_360 = 200; // % (catálogo 360imprimir: preço público da quantidade inicial)
export const FRETE_PEDIDO_BRL = 35;
// margem: a do produto (pecas_detalhes.dados.margem, gravada pelo importador); sem ela, a da Printi
export const vendaGrafica = (custo: number, margem: number = MARGEM_GRAFICA) =>
  Math.round((custo * (1 + margem / 100) + FRETE_PEDIDO_BRL) * 100) / 100;

export type ConfigPrecos = {
  cotacao: number | null; // 1 R$ = X $U
  cotacaoEm: string | null;
  fonte: string | null;
  manual: boolean; // cotação digitada no admin (não a automática)
  arredondar: number; // arredonda o $U para cima em múltiplos deste valor
  ajuste: number; // % somado à cotação (câmbio/taxas)
  margemPadrao: number;
  mostrar: boolean; // mostrar preços no site
  // Campanha no ar (Black Friday…): descontos da fase atual, aplicados em todo o site
  campanha?: { id: number; selo: string; fase: "PRE" | "BLACK"; regras: Regra[] } | null;
};

// valor_promocional = preço promocional de venda em R$ (vale quando é menor que preco_brl)
export type CamposPreco = {
  // Para as regras da campanha (categoria, marca ou a própria peça)
  sku?: string | null;
  categoria?: string | null;
  marca?: string | null;
  preco_brl?: number | null;
  preco_modo?: string | null;
  preco_uyu?: number | null;
  valor_promocional?: number | null;
};

export const arredondar = (v: number, passo: number) =>
  passo > 0 ? Math.ceil(v / passo - 1e-9) * passo : Math.round(v);

export function uyuDeBrl(brl: number, c: Pick<ConfigPrecos, "cotacao" | "ajuste" | "arredondar">) {
  if (!c.cotacao) return null;
  return arredondar(brl * c.cotacao * (1 + (c.ajuste || 0) / 100), c.arredondar);
}

export type PrecoFinal = {
  uyu: number | null;
  brl: number | null;
  // Em promoção: preço "de" (riscado) e o desconto em %
  deUyu?: number | null;
  deBrl?: number | null;
  desconto?: number;
  selo?: string | null; // desconto da campanha ("BLACK"): o selo aparece junto do %
};

function precoCheio(p: CamposPreco, c: ConfigPrecos | null | undefined) {
  const brl = p.preco_brl && p.preco_brl > 0 ? p.preco_brl : null;
  let uyu: number | null = null;
  if (p.preco_modo === "FIXO" && p.preco_uyu && p.preco_uyu > 0) uyu = p.preco_uyu;
  else if (brl && c) uyu = uyuDeBrl(brl, c);
  return { uyu, brl };
}

export function precoVenda(p: CamposPreco, c: ConfigPrecos | null | undefined): PrecoFinal | null {
  const normal = precoNormal(p, c);
  if (!normal) return null;
  // Campanha: vale o menor preço entre a promoção da peça e o desconto da campanha
  const pct = c?.campanha ? descontoPara(p, c.campanha.regras) : 0;
  if (!pct) return normal;
  const cheio = precoCheio(p, c);
  const fator = 1 - pct / 100;
  const brl = cheio.brl ? Math.round(cheio.brl * fator * 100) / 100 : null;
  const uyu = cheio.uyu ? arredondar(cheio.uyu * fator, c?.arredondar ?? 0) : null;
  const melhorQueNormal =
    (brl ?? Infinity) < (normal.brl ?? Infinity) || (uyu ?? Infinity) < (normal.uyu ?? Infinity);
  if (!melhorQueNormal) return normal;
  return {
    uyu,
    brl,
    deUyu: cheio.uyu,
    deBrl: cheio.brl,
    desconto: Math.round(pct),
    // Na pré-Black o selo deixa claro que a Black ainda não começou ("PRE BLACK -20%")
    selo: c!.campanha!.fase === "PRE" ? `PRE ${c!.campanha!.selo}` : c!.campanha!.selo,
  };
}

function precoNormal(p: CamposPreco, c: ConfigPrecos | null | undefined): PrecoFinal | null {
  const cheio = precoCheio(p, c);
  if (!cheio.uyu && !cheio.brl) return null;
  const promo = p.valor_promocional && p.valor_promocional > 0 ? p.valor_promocional : null;
  if (!promo || !cheio.brl || promo >= cheio.brl) return cheio;
  // Promoção: mesmo desconto em R$ e em $U (no modo fixo, aplica a proporção sobre o $U fixo)
  const fator = promo / cheio.brl;
  const uyuPromo =
    p.preco_modo === "FIXO" && cheio.uyu
      ? arredondar(cheio.uyu * fator, c?.arredondar ?? 0)
      : c
        ? uyuDeBrl(promo, c)
        : null;
  return {
    uyu: uyuPromo,
    brl: promo,
    deUyu: cheio.uyu,
    deBrl: cheio.brl,
    desconto: Math.round((1 - fator) * 100),
  };
}

// Venda em R$ a partir do custo e da margem (%)
export const vendaDeCusto = (custo: number, margem: number) =>
  Math.round(custo * (1 + margem / 100) * 100) / 100;
export const margemDe = (custo: number, venda: number) =>
  custo > 0 ? Math.round((venda / custo - 1) * 100 * 10) / 10 : null;

export const fmtUYU = (n: number) => `$U ${Math.round(n).toLocaleString("es-UY")}`;
export const fmtBRL = (n: number) =>
  `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Cada versão do site mostra uma moeda só: espanhol (Uruguai) em $U, português (Brasil) em R$.
// Tira a outra moeda; sem preço na moeda do país, a peça fica sem preço ("Consultar preço"),
// nunca na moeda do outro país.
export function precoDoPais(pr: PrecoFinal | null, idioma: "es" | "pt"): PrecoFinal | null {
  if (!pr) return null;
  if (idioma === "pt") return pr.brl ? { ...pr, uyu: null, deUyu: null } : null;
  return pr.uyu ? { ...pr, brl: null, deBrl: null } : null;
}
export const moedaDoPais = (idioma: "es" | "pt") => (idioma === "pt" ? "BRL" : "UYU");
