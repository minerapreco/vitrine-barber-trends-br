import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import sharp from 'sharp';
import { gerarTextoWhatsApp } from './publicar.js';
import { validarEGerarLinkAfiliado, limparUrlBase } from './validadorUrl.js';

const NOME_PROJETO = 'BARBER TRENDS BR (LOTE VITRINE)';
const LOGO_PROJETO = path.resolve('logo-BTBr.png');
const ARTES_DIR = path.resolve('artes');
const URL_VITRINE_PADRAO = 'https://minerapreco.github.io/vitrine-barber-trends-br/';

const PERFIL_DIR = path.resolve('perfil-ml');
const HISTORICO_FILE = path.resolve('postados.json');
const VITRINE_FILE = path.resolve('vitrine.json');
const ESTADO_LOTE_FILE = path.resolve('data/estado-lote.json');
const ULTIMO_LOTE_FILE = path.resolve('data/ultimo-lote.json');
const LEGENDAS_DIR = path.resolve('legendas');
const WHATS_FILE = path.resolve('ultimo_whats.txt');

const META_PRODUTOS_POR_LOTE = 10;
const MAX_POR_CATEGORIA_VITRINE = 5;
const HORAS_BLOQUEIO_REPETICAO = 72;
const NOTA_MINIMA = 4.6;
const VENDAS_MINIMAS = 30;
const EXIGIR_VENDAS_INFORMADAS = false;
const AVISO_LEGAL = 'Sujeito a alterações e disponibilidade.';


const CATEGORIAS = [
  { id: 1, nome: 'Máquinas de Corte Sem Fio', url: 'https://lista.mercadolivre.com.br/maquina-cortar-cabelo-profissional-sem-fio' },
  { id: 2, nome: 'Máquinas de Acabamento', url: 'https://lista.mercadolivre.com.br/maquina-acabamento-barbeiro-profissional' },
  { id: 3, nome: 'Shavers e Barbeadores', url: 'https://lista.mercadolivre.com.br/shaver-barbeiro-profissional' },
  { id: 4, nome: 'Tesouras Profissionais', url: 'https://lista.mercadolivre.com.br/tesoura-barbeiro-profissional-fio-navalha-laser' },
  { id: 5, nome: 'Navalhetes e Lâminas', url: 'https://lista.mercadolivre.com.br/navalhete-barbeiro-profissional' },
  { id: 6, nome: 'Pomadas Modeladoras', url: 'https://lista.mercadolivre.com.br/pomada-modeladora-cabelo-efeito-matte-teia' },
  { id: 7, nome: 'Óleos e Balms para Barba', url: 'https://lista.mercadolivre.com.br/oleo-balm-barba-hidratante' },
  { id: 8, nome: 'Shampoos e Cuidados com a Barba', url: 'https://lista.mercadolivre.com.br/shampoo-barba-masculino' },
  { id: 9, nome: 'Capas de Corte e Aventais', url: 'https://lista.mercadolivre.com.br/capa-corte-barbeiro-avental' },
  { id: 10, nome: 'Espanadores e Talqueiras', url: 'https://lista.mercadolivre.com.br/espanador-talqueira-barbeiro' },
  { id: 11, nome: 'Pentes e Escovas de Barbearia', url: 'https://lista.mercadolivre.com.br/pente-escova-barbeiro-fade' },
  { id: 12, nome: 'Esterilizadores e Higienização', url: 'https://lista.mercadolivre.com.br/esterilizador-uv-barbearia-lubrificante-maquina' },
  { id: 13, nome: 'Espumas, Géis e Pós-Barba', url: 'https://lista.mercadolivre.com.br/gel-shave-espuma-barbear-pos-barba' },
  { id: 14, nome: 'Kits de Barbearia e Presentes', url: 'https://lista.mercadolivre.com.br/kit-barbearia-barba-cabelo' },
  { id: 15, nome: 'Decoração e Bancada de Barbearia', url: 'https://lista.mercadolivre.com.br/bancada-espelho-quadro-barbearia' },
];

function carregarJsonArray(arquivo) {
  if (!fs.existsSync(arquivo)) return [];
  try {
    const dados = JSON.parse(fs.readFileSync(arquivo, 'utf-8'));
    return Array.isArray(dados) ? dados : [];
  } catch {
    return [];
  }
}

function obterOrdemCategoriasParaLote(quantidade = META_PRODUTOS_POR_LOTE) {
  let ultimoIndice = -1;
  if (fs.existsSync(ESTADO_LOTE_FILE)) {
    try {
      const estado = JSON.parse(fs.readFileSync(ESTADO_LOTE_FILE, 'utf-8'));
      if (typeof estado.ultimoIndice === 'number' && !Number.isNaN(estado.ultimoIndice)) {
        ultimoIndice = estado.ultimoIndice;
      }
    } catch {
      ultimoIndice = -1;
    }
  }

  const selecionadas = [];
  for (let i = 0; i < CATEGORIAS.length; i++) {
    const idx = (ultimoIndice + 1 + i) % CATEGORIAS.length;
    selecionadas.push({ ...CATEGORIAS[idx], indiceLista: idx });
  }

  return {
    ordem: selecionadas,
    registrarAvanco: (ultimoIndiceUsado) => {
      fs.mkdirSync(path.dirname(ESTADO_LOTE_FILE), { recursive: true });
      fs.writeFileSync(
        ESTADO_LOTE_FILE,
        JSON.stringify(
          {
            ultimoIndice: ultimoIndiceUsado,
            metaLote: quantidade,
            atualizadoEm: new Date().toISOString(),
          },
          null,
          2
        ),
        'utf-8'
      );
    },
  };
}

function normalizarParaBusca(texto) {
  return String(texto || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ');
}

function detectarCategoriaCorreta(titulo, categoriaPadrao) {
  const t = normalizarParaBusca(titulo);

  if (/\b(shampoo|xampu)\b/.test(t)) return 'Shampoos e Cuidados com a Barba';
  if (/\bshaver\b/.test(t)) return 'Shavers e Barbeadores';
  if (/\b(navalhete|lamina|laminas)\b/.test(t)) return 'Navalhetes e Lâminas';
  if (/\btesoura\b/.test(t)) return 'Tesouras Profissionais';
  if (/\bpomada\b/.test(t)) return 'Pomadas Modeladoras';
  if (/\b(oleo|balm)\b/.test(t)) return 'Óleos e Balms para Barba';
  if (/\b(espanador|talqueira)\b/.test(t)) return 'Espanadores e Talqueiras';
  if (/\b(capa de corte|avental)\b/.test(t)) return 'Capas de Corte e Aventais';

  return categoriaPadrao;
}

function extrairIdMlb(url) {
  const match = String(url || '').toUpperCase().match(/MLB-?\d+/);
  return match ? match[0].replace('-', '') : '';
}

function normalizarTitulo(titulo) {
  return String(titulo || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 45);
}

function parseNota(valorNota) {
  if (typeof valorNota === 'number') return Number.isFinite(valorNota) ? valorNota : null;
  if (!valorNota) return null;
  const match = String(valorNota).replace(',', '.').match(/([0-5](?:\.\d{1,2})?)/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  return Number.isFinite(num) && num >= 0 && num <= 5 ? num : null;
}

function parseVendas(textoVendas) {
  if (typeof textoVendas === 'number') return Number.isFinite(textoVendas) ? textoVendas : null;
  if (!textoVendas) return null;
  const texto = String(textoVendas).toLowerCase().trim();
  if (!texto) return null;

  const matchMilhao = texto.match(/(\d+(?:[.,]\d+)?)\s*(?:milhao|milhoes)/);
  if (matchMilhao) {
    const base = Number.parseFloat(matchMilhao[1].replace(',', '.'));
    return Number.isFinite(base) ? Math.round(base * 1_000_000) : null;
  }

  const matchMil = texto.match(/(\d+(?:[.,]\d+)?)\s*mil/);
  if (matchMil) {
    const base = Number.parseFloat(matchMil[1].replace(',', '.'));
    return Number.isFinite(base) ? Math.round(base * 1_000) : null;
  }

  const matchNumero = texto.match(/(\d+(?:[.,]\d+)?)/);
  if (matchNumero) {
    const limpo = matchNumero[1].replace(/\./g, '').replace(',', '.');
    const num = Number.parseFloat(limpo);
    return Number.isFinite(num) ? Math.round(num) : null;
  }

  return null;
}

function passaNaQualidade(item) {
  const nota = parseNota(item.nota);
  const vendas = parseVendas(item.vendas);

  if (nota === null) return { ok: false, motivo: 'sem nota', nota: null, vendas };
  if (nota < NOTA_MINIMA) return { ok: false, motivo: `nota < ${NOTA_MINIMA} (${nota})`, nota, vendas };

  if (vendas === null) {
    if (EXIGIR_VENDAS_INFORMADAS) return { ok: false, motivo: 'sem vendas', nota, vendas: null };
    return { ok: true, motivo: '', nota, vendas: 0 };
  }

  if (vendas < VENDAS_MINIMAS) return { ok: false, motivo: `vendas < ${VENDAS_MINIMAS} (${vendas})`, nota, vendas };
  return { ok: true, motivo: '', nota, vendas };
}

function estaBloqueado(item, historico, vitrine, jaSelecionadosLote) {
  const agora = Date.now();
  const limiteMs = HORAS_BLOQUEIO_REPETICAO * 60 * 60 * 1000;

  const idItem = extrairIdMlb(item.linkBase || item.link);
  const tituloItem = normalizarTitulo(item.titulo);
  const urlItem = item.linkBase || limparUrlBase(item.link);

  const matchLista = (reg) => {
    const idReg = reg.idMlb || extrairIdMlb(reg.linkBase || reg.link || reg.linkAfiliado);
    const tituloReg = normalizarTitulo(reg.titulo);
    if (idItem && idReg && idItem === idReg) return true;
    if (urlItem && reg.linkBase && urlItem === reg.linkBase) return true;
    if (tituloItem && tituloReg && tituloItem === tituloReg) return true;
    return false;
  };

  const noHistorico = historico.some((reg) => {
    const dataReg = reg.data ? new Date(reg.data).getTime() : 0;
    const dentroDoPrazo = !dataReg || agora - dataReg < limiteMs;
    return dentroDoPrazo && matchLista(reg);
  });

  if (noHistorico) return true;
  if (vitrine.some(matchLista)) return true;
  if (jaSelecionadosLote.some(matchLista)) return true;

  return false;
}

async function lerMetricasNaPaginaDoProduto(context, urlProduto) {
  const pageProd = await context.newPage();
  try {
    await pageProd.goto(urlProduto, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await pageProd.waitForTimeout(1400);

    return await pageProd.evaluate(() => {
      const subtitulo =
        document.querySelector('.ui-pdp-subtitle')?.innerText?.trim() ||
        document.querySelector('[class*="subtitle"]')?.innerText?.trim() ||
        '';
      const notaEl =
        document.querySelector('.ui-pdp-review__rating')?.innerText?.trim() ||
        document.querySelector('[class*="review__rating"]')?.innerText?.trim() ||
        '';
      const avaliacoesEl =
        document.querySelector('.ui-pdp-review__amount')?.innerText?.trim() ||
        document.querySelector('[class*="review__amount"]')?.innerText?.trim() ||
        '';
      return { vendas: subtitulo || avaliacoesEl, nota: notaEl };
    });
  } catch {
    return { vendas: '', nota: '' };
  } finally {
    await pageProd.close();
  }
}

async function coletarDaPaginaCategoria(page, context, categoria) {
  await page.goto(categoria.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(2800);

  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, 750);
    await page.waitForTimeout(900);
  }

  const produtos = await page.evaluate(() => {
    const todosCards = Array.from(
      document.querySelectorAll('.poly-card, .promotion-item, .ui-search-layout__item, li.ui-search-layout__item')
    );
    const cards = todosCards.filter(
      (card) => !todosCards.some((outro) => outro !== card && outro.contains(card))
    );

    const lista = [];
    const linksVistos = new Set();

    function formatarMoeda(blocoPreco) {
      if (!blocoPreco) return '';
      const frac = blocoPreco.querySelector('.andes-money-amount__fraction')?.innerText?.trim();
      if (!frac) return '';
      const cents = blocoPreco.querySelector('.andes-money-amount__cents')?.innerText?.trim();
      return cents ? `R$ ${frac},${cents}` : `R$ ${frac}`;
    }

    for (const card of cards) {
      const tituloEl = card.querySelector(
        'a.poly-component__title, .poly-component__title a, a.promotion-item__link-container, h2 a, h3 a, a.ui-search-link'
      );
      const blocoAtual = card.querySelector(
        '.poly-price__current .andes-money-amount, .ui-search-price__part .andes-money-amount'
      );
      const blocoAnterior = card.querySelector(
        's .andes-money-amount, .poly-price__previous .andes-money-amount, .andes-money-amount--previous'
      );
      const imgEl = card.querySelector('img');
      const notaEl = card.querySelector(
        '.poly-component__review-comp .poly-reviews__rating, .poly-reviews__rating, .ui-search-reviews__rating-number'
      );
      const vendasEl = card.querySelector(
        '.poly-component__sold-quantity, .poly-reviews__total, .ui-search-reviews__amount, .ui-search-item__group__element--sold'
      );

      let notaTexto = notaEl?.innerText?.trim() || '';
      let vendasTexto = vendasEl?.innerText?.trim() || '';

      const textosFolha = Array.from(card.querySelectorAll('span, p, div'))
        .map((el) => (el.children.length === 0 ? el.innerText?.trim() : ''))
        .filter(Boolean);

      for (const t of textosFolha) {
        if (!vendasTexto && (/vendid/i.test(t) || /^\(?\+?\d+(?:[.,]\d+)?\s*(?:mil)?\)?$/i.test(t))) {
          if (!/^[0-5]([.,]\d{1,2})?$/.test(t)) vendasTexto = t;
        }
        if (!notaTexto && /^[0-5]([.,]\d{1,2})?$/.test(t)) {
          notaTexto = t;
        }
      }

      const titulo = tituloEl?.innerText?.trim() || imgEl?.alt?.trim();
      const link = tituloEl?.href || card.querySelector('a[href*="mercadolivre.com.br"]')?.href;
      const precoAtual = formatarMoeda(blocoAtual);
      const precoAnterior = formatarMoeda(blocoAnterior);
      const precoCheio = precoAnterior || precoAtual;
      const precoComDesconto = precoAtual || precoCheio;
      const imagem =
        imgEl?.getAttribute('data-src') ||
        imgEl?.getAttribute('srcset')?.split(' ')[0] ||
        imgEl?.src;

      if (titulo && precoComDesconto && link && imagem && imagem.startsWith('http')) {
        const chaveLink = link.split('#')[0].split('?')[0];
        if (linksVistos.has(chaveLink)) continue;
        linksVistos.add(chaveLink);

        lista.push({
          titulo,
          preco: precoCheio,
          precoDesconto: precoComDesconto,
          nota: notaTexto,
          vendas: vendasTexto,
          link,
          imagem,
        });
      }

      if (lista.length >= 16) break;
    }

    return lista;
  });

  let consultasExtras = 0;
  for (const item of produtos) {
    if (consultasExtras >= 4) break;
    if (!item.vendas || !item.nota) {
      const detalhe = await lerMetricasNaPaginaDoProduto(context, item.link);
      if (!item.vendas && detalhe.vendas) item.vendas = detalhe.vendas;
      if (!item.nota && detalhe.nota) item.nota = detalhe.nota;
      consultasExtras += 1;
    }
  }

  return produtos;
}

function aplicarLimitePorCategoria(lista, limite = MAX_POR_CATEGORIA_VITRINE) {
  const contagem = {};
  const filtrada = [];
  for (const item of lista) {
    const cat = (item.categoria || 'Outros').trim();
    contagem[cat] = contagem[cat] || 0;
    if (contagem[cat] < limite) {
      contagem[cat] += 1;
      filtrada.push(item);
    }
  }
  return filtrada;
}

function salvarLoteNaVitrine(loteProdutos) {
  const vitrineAtual = carregarJsonArray(VITRINE_FILE);
  const linksNovos = new Set(loteProdutos.map((p) => p.linkBase));
  const semRepetidos = vitrineAtual.filter((item) => !linksNovos.has(item.linkBase));

  const novosItens = loteProdutos.map((produto, idx) => ({
    id: Date.now() + idx,
    titulo: produto.titulo,
    preco: produto.preco,
    precoDesconto: produto.precoDesconto || produto.preco,
    nota: produto.nota,
    vendas: produto.vendas,
    categoria: produto.categoria,
    imagem: produto.imagem,
    arte: produto.arteRelativa || '',
    link: produto.link,
    linkBase: produto.linkBase,
    data: new Date().toISOString(),
  }));

  const combinada = [...novosItens, ...semRepetidos];
  const limitada = aplicarLimitePorCategoria(combinada, MAX_POR_CATEGORIA_VITRINE);
  fs.writeFileSync(VITRINE_FILE, JSON.stringify(limitada, null, 2), 'utf-8');
}

function salvarNoHistoricoEmLote(loteProdutos) {
  const historico = carregarJsonArray(HISTORICO_FILE);
  const agoraIso = new Date().toISOString();
  for (const produto of loteProdutos) {
    historico.push({
      idMlb: extrairIdMlb(produto.linkBase || produto.link),
      titulo: produto.titulo,
      preco: produto.preco,
      precoDesconto: produto.precoDesconto || produto.preco,
      nota: produto.nota,
      vendas: produto.vendas,
      categoria: produto.categoria,
      linkBase: produto.linkBase,
      linkAfiliado: produto.link,
      data: agoraIso,
    });
  }
  fs.writeFileSync(HISTORICO_FILE, JSON.stringify(historico, null, 2), 'utf-8');
}

function salvarUltimoLote(loteProdutos) {
  fs.mkdirSync(path.dirname(ULTIMO_LOTE_FILE), { recursive: true });
  fs.writeFileSync(
    ULTIMO_LOTE_FILE,
    JSON.stringify({ produtos: loteProdutos }, null, 2),
    'utf-8'
  );
}

function gerarResumoELegendasLote(loteProdutos) {
  fs.mkdirSync(LEGENDAS_DIR, { recursive: true });
  const vitrineUrl = (process.env.VITRINE_URL || URL_VITRINE_PADRAO).trim();
  const tituloChamada =
    loteProdutos.length === META_PRODUTOS_POR_LOTE
      ? `TOP ${loteProdutos.length} ACHADOS BARBER TRENDS BR`
      : `SELEÇÃO DE ${loteProdutos.length} ACHADOS BARBER TRENDS BR`;


  const blocosWhats = loteProdutos.map((p) => gerarTextoWhatsApp(p));
  fs.writeFileSync(path.join(LEGENDAS_DIR, 'lote-atual-whatsapp.txt'), blocosWhats.join('\n\n====================\n\n'), 'utf-8');
  fs.writeFileSync(WHATS_FILE, blocosWhats[0] || '', 'utf-8');
}

function sincronizarVitrineGit() {
  if (!fs.existsSync(path.resolve('.git'))) {
    console.log('   Aviso: Repositório Git não encontrado nesta pasta. Vitrine salva localmente.');
    return false;
  }
  try {
    const branch = execSync('git rev-parse --abbrev-ref HEAD', { stdio: 'pipe' }).toString().trim();
    const remoteUrl = execSync('git remote get-url origin', { stdio: 'pipe' }).toString().trim();
    console.log(`   Git: branch=${branch} | origin=${remoteUrl}`);
    execSync('git add -A vitrine.json index.html artes legendas data', { stdio: 'pipe' });
    try {
      execSync('git commit -m "Atualiza vitrine e legendas Barber Trends BR"', { stdio: 'pipe' });
    } catch (erroCommit) {
      const msg = String(erroCommit.stdout || erroCommit.stderr || erroCommit.message);
      if (!msg.includes('nothing to commit')) throw erroCommit;
    }
    execSync('git push', { stdio: 'pipe' });
    console.log('   GitHub Pages atualizado em um único push!');
    return true;
  } catch (erroGit) {
    const detalhe = String(erroGit.stderr || erroGit.message || '').trim();
    console.log(`   Aviso: Falha no git push (${detalhe || 'verifique conexão/Git'}).`);
    return false;
  }
}

async function executarLoteVitrine() {
  console.log(`\n=== INICIANDO ${NOME_PROJETO} (${new Date().toLocaleString('pt-BR')}) ===`);

  if (!fs.existsSync(LOGO_PROJETO)) {
    console.log('   Aviso: logo-BTBr.png não encontrado na pasta do projeto.');
  }

  const historico = carregarJsonArray(HISTORICO_FILE);
  const vitrineAtual = carregarJsonArray(VITRINE_FILE);
  const { ordem, registrarAvanco } = obterOrdemCategoriasParaLote(META_PRODUTOS_POR_LOTE);

  const selecionados = [];
  let ultimoIndiceProcessado = -1;

  const context = await chromium.launchPersistentContext(PERFIL_DIR, {
    headless: false,
    args: ['--disable-blink-features=AutomationControlled', '--no-default-browser-check'],
    locale: 'pt-BR',
    viewport: { width: 1366, height: 768 },
  });

  const page = context.pages()[0] || (await context.newPage());

  try {
    for (const cat of ordem) {
      if (selecionados.length >= META_PRODUTOS_POR_LOTE) break;
      ultimoIndiceProcessado = cat.indiceLista;

      console.log(`\n[${selecionados.length + 1}/${META_PRODUTOS_POR_LOTE}] Buscando em: ${cat.id} - ${cat.nome}`);
      let ofertas = [];
      try {
        ofertas = await coletarDaPaginaCategoria(page, context, cat);
      } catch (errCat) {
        console.log(`   Aviso na categoria "${cat.nome}": ${errCat.message}`);
        continue;
      }

      const candidatas = [];
      let dbgBloq = 0, dbgQual = 0;
      for (const item of ofertas) {
        const basePreliminar = limparUrlBase(item.link);
        if (estaBloqueado({ ...item, linkBase: basePreliminar }, historico, vitrineAtual, selecionados)) {
          continue;
        }
        const qualidade = passaNaQualidade(item);
        if (!qualidade.ok) { dbgQual++; continue; }

        candidatas.push({
          ...item,
          notaNum: qualidade.nota,
          vendasNum: qualidade.vendas,
        });
      }

      candidatas.sort((a, b) => {
        if (b.notaNum !== a.notaNum) return b.notaNum - a.notaNum;
        return b.vendasNum - a.vendasNum;
      });

      console.log(`   Coletados=${ofertas.length} | Bloqueados=${dbgBloq} | ReprovQual=${dbgQual} | Candidatas=${candidatas.length}`);
      let dbgUrl = 0, dbgPosBloq = 0, dbgMotivo = '';
      for (const cand of candidatas) {
        let validacao = await validarEGerarLinkAfiliado(cand.link);
        if (!validacao || !validacao.valida) { const rawUrl = String(cand.link || String()); const ehML = rawUrl.indexOf('mercadolivre.com.br') !== -1; const bloq = /web-risk-verification|captcha|account-verification|login/i.test(rawUrl); if (ehML && !bloq) { validacao = { valida: true, urlBase: rawUrl.split('?')[0], linkAfiliado: rawUrl, motivo: 'fallback_direto' }; } else { dbgUrl++; if (!dbgMotivo) dbgMotivo = (validacao && validacao.motivo) || 'url_invalida'; continue; } }
        if (estaBloqueado({ ...cand, linkBase: validacao.urlBase }, historico, vitrineAtual, selecionados)) { dbgPosBloq++; continue; }
        const categoriaFinal = detectarCategoriaCorreta(cand.titulo, cat.nome);
        const produtoPronto = { ...cand, nota: cand.notaNum, vendas: cand.vendasNum, categoria: categoriaFinal, linkBase: validacao.urlBase, link: validacao.linkAfiliado, preco: cand.preco || cand.precoDesconto, precoDesconto: cand.precoDesconto || cand.preco };
        selecionados.push(produtoPronto);
        console.log(`   ✔ Selecionado [${categoriaFinal}]: ${produtoPronto.titulo.slice(0, 48)}... (${produtoPronto.precoDesconto} | ★${produtoPronto.nota})`);
        break;
      }
      if (dbgUrl > 0 || dbgPosBloq > 0) await new Promise(r => setTimeout(r, 5000));
      console.log(`   PosVal: UrlInvalidas=${dbgUrl} (${dbgMotivo || '-'}) | BloqueadosPosUrl=${dbgPosBloq}`);
    }
  } finally {
    await context.close();
  }

  if (selecionados.length === 0) {
    console.log('\nNenhum produto qualificado encontrado neste lote.');
    return;
  }


  salvarLoteNaVitrine(selecionados);
  salvarUltimoLote(selecionados);
  gerarResumoELegendasLote(selecionados);
  salvarNoHistoricoEmLote(selecionados);
  console.log(`\nConcluído! Vitrine atualizada com ${selecionados.length} novos produtos (mantendo os anteriores até 5 por categoria).`);
}

executarLoteVitrine();