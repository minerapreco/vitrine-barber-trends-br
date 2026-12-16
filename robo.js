import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { publicarNoInstagram, publicarNoFacebook, gerarTextoWhatsApp } from './publicar.js';
import { validarEGerarLinkAfiliado, limparUrlBase } from './validadorUrl.js';
import { gerarImagemComPreco } from './gerarArte.js';

const NOME_PROJETO = 'BARBER TRENDS BR';
const LOGO_PROJETO = path.resolve('logo-BTBr.png');
const URL_VITRINE_PADRAO = 'https://minerapreco.github.io/vitrine-barber-trends-br/';

const PERFIL_DIR = path.resolve('perfil-ml');
const HISTORICO_FILE = path.resolve('postados.json');
const VITRINE_FILE = path.resolve('vitrine.json');
const ESTADO_FILE = path.resolve('estado.json');
const WHATS_FILE = path.resolve('ultimo_whats.txt');

const MAX_POR_CATEGORIA = 5;
const HORAS_BLOQUEIO_REPETICAO = 72;
const NOTA_MINIMA = 4.8;
const VENDAS_MINIMAS = 100;
const AVISO_LEGAL = 'Sujeito a alterações e disponibilidade.';
const EXIGIR_ARTE_COM_PRECO = true; // true = não publica nas redes sem a imagem com preço

// 15 categorias focadas em barbeiros (equipamentos/bancada) e clientes (cuidados masculinos)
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

function obterProximaCategoria() {
  let ultimoIndice = -1;

  if (fs.existsSync(ESTADO_FILE)) {
    try {
      const estado = JSON.parse(fs.readFileSync(ESTADO_FILE, 'utf-8'));

      if (typeof estado.ultimoIdExecutado === 'number' && !Number.isNaN(estado.ultimoIdExecutado)) {
        const idxPorId = CATEGORIAS.findIndex((c) => c.id === estado.ultimoIdExecutado);
        if (idxPorId !== -1) {
          ultimoIndice = idxPorId;
        }
      } else if (typeof estado.indiceAtual === 'number' && !Number.isNaN(estado.indiceAtual)) {
        ultimoIndice = estado.indiceAtual;
      } else if (typeof estado.proximoIndice === 'number' && !Number.isNaN(estado.proximoIndice)) {
        ultimoIndice = (estado.proximoIndice - 1 + CATEGORIAS.length) % CATEGORIAS.length;
      }
    } catch {
      ultimoIndice = -1;
    }
  }

  const indiceAtual = (ultimoIndice + 1) % CATEGORIAS.length;
  const categoriaAtual = CATEGORIAS[indiceAtual];
  const proximoIndice = (indiceAtual + 1) % CATEGORIAS.length;
  const proximaCategoria = CATEGORIAS[proximoIndice];

  fs.writeFileSync(
    ESTADO_FILE,
    JSON.stringify(
      {
        projeto: NOME_PROJETO,
        ultimoIdExecutado: categoriaAtual.id,
        proximoId: proximaCategoria.id,
        indiceAtual,
        proximoIndice,
        ultimaCategoria: categoriaAtual.nome,
        proximaCategoria: proximaCategoria.nome,
        atualizadoEm: new Date().toISOString(),
      },
      null,
      2
    ),
    'utf-8'
  );

  return categoriaAtual;
}

function normalizarParaBusca(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function detectarCategoriaCorreta(titulo, categoriaPadrao) {
  const t = normalizarParaBusca(titulo);

  if (t.includes('shaver')) return 'Shavers e Barbeadores';
  if (t.includes('navalhete') || t.includes('lamina')) return 'Navalhetes e Lâminas';
  if (t.includes('tesoura')) return 'Tesouras Profissionais';
  if (t.includes('pomada')) return 'Pomadas Modeladoras';
  if (t.includes('oleo') || t.includes('balm')) return 'Óleos e Balms para Barba';
  if (t.includes('espanador') || t.includes('talqueira')) return 'Espanadores e Talqueiras';
  if (t.includes('capa de corte') || t.includes('avental')) return 'Capas de Corte e Aventais';

  return categoriaPadrao;
}

function carregarJsonArray(arquivo) {
  if (!fs.existsSync(arquivo)) return [];
  try {
    const dados = JSON.parse(fs.readFileSync(arquivo, 'utf-8'));
    return Array.isArray(dados) ? dados : [];
  } catch {
    return [];
  }
}

function extrairIdMlb(url) {
  const match = String(url || '').toUpperCase().match(/MLB-?\d+/);
  return match ? match[0].replace('-', '') : '';
}

function normalizarTitulo(titulo) {
  return String(titulo || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 45);
}

function parseNota(valorNota) {
  if (typeof valorNota === 'number') {
    return Number.isFinite(valorNota) ? valorNota : null;
  }
  if (!valorNota) return null;
  const match = String(valorNota).replace(',', '.').match(/([0-5](?:\.\d{1,2})?)/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  return Number.isFinite(num) && num >= 0 && num <= 5 ? num : null;
}

function parseVendas(textoVendas) {
  if (typeof textoVendas === 'number') {
    return Number.isFinite(textoVendas) ? textoVendas : null;
  }
  if (!textoVendas) return null;

  const texto = String(textoVendas).toLowerCase().trim();
  if (!texto) return null;

  const matchMilhao = texto.match(/(\d+(?:[.,]\d+)?)\s*(?:milh[aã]o|milh[oõ]es)/);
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

  if (nota === null) {
    return { ok: false, motivo: 'sem nota', nota: null, vendas };
  }
  if (vendas === null) {
    return { ok: false, motivo: 'sem quantidade de vendas', nota, vendas: null };
  }
  if (vendas <= VENDAS_MINIMAS) {
    return { ok: false, motivo: `vendas <= ${VENDAS_MINIMAS} (${vendas})`, nota, vendas };
  }
  if (nota < NOTA_MINIMA) {
    return { ok: false, motivo: `nota < ${NOTA_MINIMA} (${nota})`, nota, vendas };
  }

  return { ok: true, motivo: '', nota, vendas };
}

function produtoEstaBloqueado(item, historico, vitrine) {
  const agora = Date.now();
  const limiteMs = HORAS_BLOQUEIO_REPETICAO * 60 * 60 * 1000;

  const idItem = extrairIdMlb(item.linkBase || item.link);
  const tituloItem = normalizarTitulo(item.titulo);
  const urlItem = item.linkBase || limparUrlBase(item.link);

  const noHistorico = historico.some((reg) => {
    const dataReg = reg.data ? new Date(reg.data).getTime() : 0;
    const dentroDoPrazo = !dataReg || (agora - dataReg) < limiteMs;
    if (!dentroDoPrazo) return false;

    const idReg = reg.idMlb || extrairIdMlb(reg.linkBase || reg.linkAfiliado);
    const tituloReg = normalizarTitulo(reg.titulo);

    if (idItem && idReg && idItem === idReg) return true;
    if (urlItem && reg.linkBase && urlItem === reg.linkBase) return true;
    if (tituloItem && tituloReg && tituloItem === tituloReg) return true;
    return false;
  });

  if (noHistorico) return true;

  const naVitrine = vitrine.some((reg) => {
    const idReg = extrairIdMlb(reg.linkBase || reg.link);
    const tituloReg = normalizarTitulo(reg.titulo);

    if (idItem && idReg && idItem === idReg) return true;
    if (urlItem && reg.linkBase && urlItem === reg.linkBase) return true;
    if (tituloItem && tituloReg && tituloItem === tituloReg) return true;
    return false;
  });

  return naVitrine;
}

function anexarAvisoLegal(texto) {
  const base = String(texto || '').trim();
  if (!base) return AVISO_LEGAL;
  if (base.toLowerCase().includes(AVISO_LEGAL.toLowerCase())) {
    return base;
  }
  return `${base}\n\n${AVISO_LEGAL}`;
}

function salvarNoHistorico(produto) {
  const historico = carregarJsonArray(HISTORICO_FILE);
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
    data: new Date().toISOString(),
  });
  fs.writeFileSync(HISTORICO_FILE, JSON.stringify(historico, null, 2), 'utf-8');
}

function aplicarLimitePorCategoria(lista, limite = MAX_POR_CATEGORIA) {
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

function salvarNaVitrine(produto) {
  const vitrineAtual = carregarJsonArray(VITRINE_FILE);
  const semDuplicados = vitrineAtual.filter((item) => item.linkBase !== produto.linkBase);

  const novoItem = {
    id: Date.now(),
    titulo: produto.titulo,
    preco: produto.preco,
    precoDesconto: produto.precoDesconto || produto.preco,
    nota: produto.nota,
    vendas: produto.vendas,
    categoria: produto.categoria,
    imagem: produto.imagem,
    link: produto.link,
    linkBase: produto.linkBase,
    data: new Date().toISOString(),
  };

  const combinada = [novoItem, ...semDuplicados];
  const vitrineLimitada = aplicarLimitePorCategoria(combinada, MAX_POR_CATEGORIA);

  fs.writeFileSync(VITRINE_FILE, JSON.stringify(vitrineLimitada, null, 2), 'utf-8');
}

function sincronizarVitrineGit(arquivosExtras = []) {
  if (!fs.existsSync(path.resolve('.git'))) {
    console.log('   Aviso: Repositório Git ainda não configurado nesta pasta. Vitrine salva localmente em vitrine.json.');
    return false;
  }
  try {
    const extras = arquivosExtras.filter(Boolean).join(' ');
    execSync(`git add -A vitrine.json index.html artes ${extras}`.trim(), { stdio: 'pipe' });
    try {
      execSync('git commit -m "Atualiza vitrine e arte Barber Trends BR"', { stdio: 'pipe' });
    } catch (erroCommit) {
      const msg = String(erroCommit.stdout || erroCommit.stderr || erroCommit.message);
      if (!msg.includes('nothing to commit')) {
        throw erroCommit;
      }
    }
    execSync('git push', { stdio: 'pipe' });
    console.log('   Vitrine e arte enviadas para o GitHub Pages com sucesso!');
    return true;
  } catch (erroGit) {
    const detalhe = String(erroGit.stderr || erroGit.message || '').trim();
    console.log(`   Aviso: Falha ao enviar ao GitHub (${detalhe || 'verifique conexão/Git'}).`);
    return false;
  }
}

async function aguardarImagemPublicaDisponivel(url, maxTentativas = 24, intervaloMs = 5000) {
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    try {
      const urlTeste = `${url}?t=${Date.now()}`;
      const resp = await fetch(urlTeste, { method: 'GET' });
      const contentType = String(resp.headers.get('content-type') || '').toLowerCase();

      if (resp.ok && contentType.startsWith('image/')) {
        const buffer = await resp.arrayBuffer();
        if (buffer.byteLength > 1000) {
          return true;
        }
      }
    } catch {
      // tenta novamente
    }

    console.log(`   Aguardando GitHub Pages liberar a imagem (${tentativa}/${maxTentativas})...`);
    await new Promise((r) => setTimeout(r, intervaloMs));
  }

  return false;
}

async function coletarOfertasDaCategoria(categoria) {
  console.log(`1. Abrindo Mercado Livre [Categoria ${categoria.id}/${CATEGORIAS.length}]: ${categoria.nome}...`);

  const context = await chromium.launchPersistentContext(PERFIL_DIR, {
    headless: false,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-default-browser-check',
    ],
    locale: 'pt-BR',
    viewport: { width: 1366, height: 768 },
  });

  const page = context.pages()[0] || (await context.newPage());

  try {
    await page.goto(categoria.url, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await page.waitForTimeout(3500);

    for (let i = 0; i < 5; i++) {
      await page.mouse.wheel(0, 750);
      await page.waitForTimeout(1200);
    }

    const produtos = await page.evaluate(() => {
      const cards = Array.from(
        document.querySelectorAll(
          '.poly-card, .promotion-item, .ui-search-layout__item, li.ui-search-layout__item'
        )
      );
      const lista = [];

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
          '.poly-component__review-comp .poly-reviews__rating, .poly-reviews__rating, .ui-search-reviews__rating-number, [class*="rating"]'
        );
        const vendasEl = card.querySelector(
          '.poly-component__shipped-from + span, .poly-component__sold-quantity, .poly-reviews__total, .ui-search-reviews__amount, .ui-search-item__group__element--sold, [class*="sold"]'
        );

        let notaTexto = notaEl?.innerText?.trim() || '';
        let vendasTexto = vendasEl?.innerText?.trim() || '';

        if (!vendasTexto || !notaTexto) {
          const textos = Array.from(card.querySelectorAll('span, p, div'))
            .map((el) => (el.children.length === 0 ? el.innerText?.trim() : ''))
            .filter(Boolean);

          for (const t of textos) {
            if (!vendasTexto && /vendid/i.test(t)) {
              vendasTexto = t;
            }
            if (!notaTexto && /^[0-5]([.,]\d{1,2})?$/.test(t)) {
              notaTexto = t;
            }
          }
        }

        const titulo = tituloEl?.innerText?.trim() || imgEl?.alt?.trim();
        const link =
          tituloEl?.href ||
          card.querySelector('a[href*="mercadolivre.com.br"]')?.href;

        const precoAtual = formatarMoeda(blocoAtual);
        const precoAnterior = formatarMoeda(blocoAnterior);

        const precoCheio = precoAnterior || precoAtual;
        const precoComDesconto = precoAtual || precoCheio;

        const imagem =
          imgEl?.getAttribute('data-src') ||
          imgEl?.getAttribute('srcset')?.split(' ')[0] ||
          imgEl?.src;

        if (titulo && precoComDesconto && link && imagem && imagem.startsWith('http')) {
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

        if (lista.length >= 30) break;
      }

      return lista;
    });

    return produtos;
  } finally {
    await context.close();
  }
}

async function executarRobo() {
  console.log(`\n=== INICIANDO ${NOME_PROJETO} (${new Date().toLocaleString('pt-BR')}) ===`);
  if (!fs.existsSync(LOGO_PROJETO)) {
    console.log('   Aviso: logo-BTBr.png não encontrado na pasta do projeto.');
  }

  const categoria = obterProximaCategoria();

  try {
    const ofertas = await coletarOfertasDaCategoria(categoria);
    console.log(`Total de ofertas coletadas em "${categoria.id} - ${categoria.nome}": ${ofertas.length}`);

    if (ofertas.length === 0) {
      console.log('Nenhuma oferta encontrada nesta execução.');
      return;
    }

    const historico = carregarJsonArray(HISTORICO_FILE);
    const vitrineAtual = carregarJsonArray(VITRINE_FILE);

    const candidatasQualificadas = [];

    for (const item of ofertas) {
      const basePreliminar = limparUrlBase(item.link);
      if (produtoEstaBloqueado({ ...item, linkBase: basePreliminar }, historico, vitrineAtual)) {
        continue;
      }

      const qualidade = passaNaQualidade(item);
      if (!qualidade.ok) {
        console.log(`   -> Pulada (${qualidade.motivo}): ${item.titulo.slice(0, 45)}...`);
        continue;
      }

      candidatasQualificadas.push({
        ...item,
        notaNum: qualidade.nota,
        vendasNum: qualidade.vendas,
      });
    }

    candidatasQualificadas.sort((a, b) => {
      if (b.notaNum !== a.notaNum) return b.notaNum - a.notaNum;
      return b.vendasNum - a.vendasNum;
    });

    let ofertaPronta = null;

    for (const candidata of candidatasQualificadas) {
      console.log(
        `   Validando URL de [Nota ${candidata.notaNum} | ${candidata.vendasNum} vendas]: ${candidata.titulo.slice(0, 45)}...`
      );
      const validacao = await validarEGerarLinkAfiliado(candidata.link);

      if (!validacao.valida) {
        console.log(`   -> Descartada (${validacao.motivo})`);
        continue;
      }

      if (produtoEstaBloqueado({ ...candidata, linkBase: validacao.urlBase }, historico, vitrineAtual)) {
        console.log(`   -> Descartada (já postada recentemente ou ativa na vitrine)`);
        continue;
      }

      const categoriaFinal = detectarCategoriaCorreta(candidata.titulo, categoria.nome);

      ofertaPronta = {
        ...candidata,
        nota: candidata.notaNum,
        vendas: candidata.vendasNum,
        categoria: categoriaFinal,
        linkBase: validacao.urlBase,
        link: validacao.linkAfiliado,
      };
      break;
    }

    if (!ofertaPronta) {
      console.log(
        `Nenhuma oferta inédita com nota >= ${NOTA_MINIMA} e mais de ${VENDAS_MINIMAS} vendas disponível em "${categoria.nome}" agora.`
      );
      return;
    }

    const ofertaParaPublicar = {
      ...ofertaPronta,
      preco: ofertaPronta.preco || ofertaPronta.precoDesconto,
      precoDesconto: ofertaPronta.precoDesconto || ofertaPronta.preco,
    };

    console.log(`\n2. Oferta validada selecionada:`);
    console.log(`   Categoria:       [${ofertaParaPublicar.categoria}] (busca #${categoria.id})`);
    console.log(`   Produto:         ${ofertaParaPublicar.titulo}`);
    console.log(`   Nota / Vendas:   ${ofertaParaPublicar.nota} / ${ofertaParaPublicar.vendas} vendas`);
    console.log(`   Preço Cheio:     ${ofertaParaPublicar.preco}`);
    console.log(`   Preço Desconto:  ${ofertaParaPublicar.precoDesconto}`);
    console.log(`   Link Afiliado:   ${ofertaParaPublicar.link}`);

    salvarNoHistorico(ofertaParaPublicar);

    console.log('\n3. Atualizando vitrine.json...');
    salvarNaVitrine(ofertaParaPublicar);

    console.log('\n3.1. Gerando imagem com preço...');
    let imagemParaRedes = ofertaParaPublicar.imagem;
    let artePublicaPronta = false;

    try {
      const arte = await gerarImagemComPreco(ofertaParaPublicar);
      console.log(`   Arte gerada em: ${arte.caminhoLocal}`);

      const enviouGit = sincronizarVitrineGit([arte.arquivoRelativo]);
      if (enviouGit) {
        const baseVitrineUrl = (
          process.env.VITRINE_URL || URL_VITRINE_PADRAO
        ).replace(/\/?$/, '/');
        const urlArtePublica = `${baseVitrineUrl}${arte.arquivoRelativo}`;
        const disponivel = await aguardarImagemPublicaDisponivel(urlArtePublica, 24, 5000);

        if (disponivel) {
          console.log(`   Imagem pública pronta: ${urlArtePublica}`);
          imagemParaRedes = urlArtePublica;
          artePublicaPronta = true;
        } else {
          console.log('   Aviso: Imagem com preço não ficou disponível no GitHub Pages dentro do tempo limite.');
        }
      }
    } catch (erroArte) {
      console.log(`   Aviso: Falha ao gerar arte com preço (${erroArte.message}).`);
      sincronizarVitrineGit();
    }

    if (EXIGIR_ARTE_COM_PRECO && !artePublicaPronta) {
      console.log('   Publicação nas redes cancelada nesta rodada para não postar imagem sem preço.');
      return;
    }

    const ofertaParaRedes = {
      ...ofertaParaPublicar,
      imagemPublicacao: imagemParaRedes,
    };

    console.log('\n4. Publicando no Instagram...');
    const resInsta = await publicarNoInstagram(ofertaParaRedes);
    console.log(`   Instagram OK! (ID: ${resInsta.id})`);

    console.log('\n5. Publicando na Página do Facebook...');
    try {
      const resFace = await publicarNoFacebook(ofertaParaRedes);
      console.log(`   Facebook OK! (ID: ${resFace.id || resFace.post_id})`);
    } catch (erroFace) {
      console.error(
        '   Aviso: Falha ao publicar no Facebook:',
        erroFace.response?.data || erroFace.message
      );
    }

    const msgWhats = anexarAvisoLegal(gerarTextoWhatsApp(ofertaParaRedes));
    fs.writeFileSync(WHATS_FILE, msgWhats, 'utf-8');
    console.log('\n--- MENSAGEM PRONTA PARA CANAL DO WHATSAPP (salva em ultimo_whats.txt) ---');
    console.log(msgWhats);
    console.log('--------------------------------------------------------------------------');
    console.log('\nConcluído! Oferta salva em postados.json e vitrine.json.');
  } catch (erro) {
    console.error('Erro durante a execução do robô:', erro.response?.data || erro.message);
  }
}

executarRobo();