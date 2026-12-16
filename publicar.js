import 'dotenv/config';
import axios from 'axios';
import fs from 'node:fs';
import path from 'node:path';

const GRAPH_VERSION = 'v27.0';
const AVISO_LEGAL = 'Sujeito a alterações e disponibilidade.';
const URL_VITRINE_PADRAO = 'https://minerapreco.github.io/vitrine-barber-trends-br/';

function getVitrineUrl() {
  return (process.env.VITRINE_URL || URL_VITRINE_PADRAO).trim();
}

function obterUrlImagemParaPublicacao(produto) {
  return produto.imagemPublicacao || produto.imagem;
}

function montarLegendaInstagram(produto) {
  return [
    `💈 ACHADO BARBER TRENDS BR 🔥`,
    ``,
    `📦 ${produto.titulo}`,
    `💰 Por apenas: ${produto.precoDesconto || produto.preco}`,
    `📂 Categoria na vitrine: ${produto.categoria}`,
    ``,
    `Equipamentos de bancada e cuidados masculinos filtrados com alta avaliação pra você não perder tempo garimpando.`,
    `👉 Acesse o LINK NA BIO e confira na categoria "${produto.categoria}" (ou nos destaques do topo da vitrine).`,
    ``,
    `${AVISO_LEGAL}`,
    ``,
    `#barbertrendsbr #barbearia #barbeiro #cuidadosmasculinos #mercadolivre`,
  ].join('\n');
}

function montarLegendaFacebook(produto) {
  const vitrineUrl = getVitrineUrl();
  return [
    `💈 ACHADO BARBER TRENDS BR 🔥`,
    ``,
    `📦 ${produto.titulo}`,
    `💰 Por apenas: ${produto.precoDesconto || produto.preco}`,
    `📂 Categoria: ${produto.categoria}`,
    ``,
    `👉 Pegar oferta direto no Mercado Livre: ${produto.link}`,
    ``,
    `🛍️ Quer ver mais opções separadas por categoria para sua bancada ou dia a dia? Acesse nossa vitrine:`,
    `🔗 ${vitrineUrl}`,
    ``,
    `${AVISO_LEGAL}`,
    ``,
    `#barbertrendsbr #barbearia #barbeiro #cuidadosmasculinos #mercadolivre`,
  ].join('\n');
}

export function gerarTextoWhatsApp(produto) {
  const vitrineUrl = getVitrineUrl();
  const texto = [
    `*💈 ACHADO BARBER TRENDS BR 🔥*`,
    ``,
    `📦 *${produto.titulo}*`,
    `💰 Por apenas: *${produto.precoDesconto || produto.preco}*`,
    `📂 Categoria: ${produto.categoria}`,
    ``,
    `👉 *Pegar oferta no Mercado Livre:*`,
    `${produto.link}`,
    ``,
    `🛍️ Veja todas as ofertas filtradas por categoria na nossa vitrine:`,
    `${vitrineUrl}`,
    ``,
    `${AVISO_LEGAL}`,
  ].join('\n');

  fs.writeFileSync(path.resolve('ultimo_whats.txt'), texto, 'utf-8');
  return texto;
}

export async function publicarNoFacebook(produto) {
  const { META_PAGE_ID, META_ACCESS_TOKEN } = process.env;
  const legenda = montarLegendaFacebook(produto);
  const urlImagem = obterUrlImagemParaPublicacao(produto);

  const pageTokenRes = await axios.get(
    `https://graph.facebook.com/${GRAPH_VERSION}/${META_PAGE_ID}`,
    {
      params: {
        fields: 'access_token',
        access_token: META_ACCESS_TOKEN,
      },
    }
  );

  const pageAccessToken = pageTokenRes.data?.access_token || META_ACCESS_TOKEN;

  const res = await axios.post(
    `https://graph.facebook.com/${GRAPH_VERSION}/${META_PAGE_ID}/photos`,
    null,
    {
      params: {
        url: urlImagem,
        caption: legenda,
        access_token: pageAccessToken,
      },
    }
  );

  return res.data;
}

export async function publicarNoInstagram(produto) {
  const { IG_USER_ID, META_ACCESS_TOKEN } = process.env;
  const legenda = montarLegendaInstagram(produto);
  const urlImagem = obterUrlImagemParaPublicacao(produto);

  const containerRes = await axios.post(
    `https://graph.facebook.com/${GRAPH_VERSION}/${IG_USER_ID}/media`,
    null,
    {
      params: {
        image_url: urlImagem,
        caption: legenda,
        access_token: META_ACCESS_TOKEN,
      },
    }
  );

  const creationId = containerRes.data.id;

  await new Promise((r) => setTimeout(r, 3000));

  const publishRes = await axios.post(
    `https://graph.facebook.com/${GRAPH_VERSION}/${IG_USER_ID}/media_publish`,
    null,
    {
      params: {
        creation_id: creationId,
        access_token: META_ACCESS_TOKEN,
      },
    }
  );

  return publishRes.data;
}