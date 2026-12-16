import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const PASTA_ARTES = path.resolve('artes');
const LOGO_PROJETO = path.resolve('logo-BTBr.png');

function escaparXml(texto) {
  return String(texto || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function obterPrecoAtual(oferta) {
  return String(oferta.precoDesconto || oferta.preco || '').trim();
}

function obterPrecoAntigo(oferta) {
  const atual = obterPrecoAtual(oferta);
  const cheio = String(oferta.preco || '').trim();
  if (cheio && atual && cheio !== atual) {
    return cheio;
  }
  return '';
}

function limparArtesAntigas(manterUltimas = 2) {
  if (!fs.existsSync(PASTA_ARTES)) return;
  const arquivos = fs
    .readdirSync(PASTA_ARTES)
    .filter((nome) => /^oferta-.*\.(jpg|jpeg|png)$/i.test(nome))
    .map((nome) => {
      const full = path.join(PASTA_ARTES, nome);
      return { nome, full, mtime: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);

  for (const arq of arquivos.slice(manterUltimas)) {
    try {
      fs.unlinkSync(arq.full);
    } catch {
      // ignora se estiver em uso
    }
  }
}

/**
 * Gera uma arte exclusiva (1080x1080) para a oferta atual no estilo Barber Trends BR.
 */
export async function gerarImagemComPreco(oferta) {
  fs.mkdirSync(PASTA_ARTES, { recursive: true });
  limparArtesAntigas(2);

  const urlImagem = oferta.imagem;
  if (!urlImagem || !urlImagem.startsWith('http')) {
    throw new Error('URL da imagem do produto inválida para gerar a arte.');
  }

  const resposta = await fetch(urlImagem);
  if (!resposta.ok) {
    throw new Error(`Falha ao baixar imagem do produto (HTTP ${resposta.status}).`);
  }

  const arrayBuffer = await resposta.arrayBuffer();
  const bufferOriginal = Buffer.from(arrayBuffer);

  // Área central do produto em fundo branco para preservar fotos de e-commerce
  const produtoRedimensionado = await sharp(bufferOriginal)
    .resize(840, 560, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .png()
    .toBuffer();

  const layers = [
    {
      input: produtoRedimensionado,
      top: 145,
      left: 120,
    },
  ];

  // Insere o logo Barber Trends BR no canto inferior esquerdo do bloco de preço, se existir
  if (fs.existsSync(LOGO_PROJETO)) {
    const logoRedimensionado = await sharp(LOGO_PROJETO)
      .resize(136, 136, {
        fit: 'contain',
        background: { r: 20, g: 20, b: 22, alpha: 0 },
      })
      .png()
      .toBuffer();

    layers.push({
      input: logoRedimensionado,
      top: 825,
      left: 76,
    });
  }

  const categoriaTexto = escaparXml((oferta.categoria || 'BARBER TRENDS BR').toUpperCase());
  const precoAntigoTexto = escaparXml(obterPrecoAntigo(oferta));
  const precoAtualTexto = escaparXml(obterPrecoAtual(oferta));

  const svgOverlay = `
    <svg width="1080" height="1080" viewBox="0 0 1080 1080" xmlns="http://www.w3.org/2000/svg">
      <!-- Moldura externa da arte -->
      <rect x="24" y="24" width="1032" height="1032" rx="28"
            fill="none" stroke="#2e2e32" stroke-width="3"/>

      <!-- Faixa superior de categoria -->
      <rect x="44" y="38" width="992" height="64" rx="16"
            fill="#18181b" stroke="#e50914" stroke-width="2.5"/>
      <text x="540" y="79" text-anchor="middle"
            font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="800"
            fill="#f3f4f6" letter-spacing="1.4">${categoriaTexto}</text>

      <!-- Cartão inferior de preço -->
      <rect x="44" y="766" width="992" height="266" rx="24"
            fill="#141416" stroke="#3f3f46" stroke-width="2.5"/>
      <rect x="44" y="766" width="992" height="8" rx="4"
            fill="#e50914"/>

      ${
        precoAntigoTexto
          ? `
        <text x="585" y="824" text-anchor="middle"
              font-family="Arial, Helvetica, sans-serif" font-size="32" font-weight="600"
              fill="#9ca3af" text-decoration="line-through">${precoAntigoTexto}</text>
      `
          : ''
      }

      <text x="585" y="${precoAntigoTexto ? '908' : '885'}" text-anchor="middle"
            font-family="Arial, Helvetica, sans-serif" font-size="76" font-weight="900"
            fill="#ff1e27">${precoAtualTexto}</text>

      <text x="585" y="964" text-anchor="middle"
            font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="800"
            fill="#f3f4f6" letter-spacing="0.8">BARBER TRENDS BR • OFERTA NO MERCADO LIVRE</text>

      <text x="585" y="1002" text-anchor="middle"
            font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="400"
            fill="#a1a1aa">Sujeito a alterações e disponibilidade.</text>
    </svg>
  `;

  layers.push({
    input: Buffer.from(svgOverlay),
    top: 0,
    left: 0,
  });

  const nomeArquivo = `oferta-${Date.now()}.jpg`;
  const caminhoSaida = path.join(PASTA_ARTES, nomeArquivo);

  await sharp({
    create: {
      width: 1080,
      height: 1080,
      channels: 4,
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    },
  })
    .composite(layers)
    .jpeg({ quality: 90 })
    .toFile(caminhoSaida);

  return {
    caminhoLocal: caminhoSaida,
    arquivoRelativo: `artes/${nomeArquivo}`,
  };
}