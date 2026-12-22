import axios from 'axios';

const AFFILIATE_WORD = 'souzaelci38';
const AFFILIATE_TOOL = '39471243';

const TRACKING_PARAMS = [
  'tracking_id',
  'wid',
  'sid',
  'c_id',
  'c_uid',
  'pdp_filters',
  'position',
  'search_layout',
  'type',
  'mstrl',
  'matt_word',
  'matt_tool',
  'forceInApp',
  'ref',
  'tid',
  'go_url',
];

function desembrulharUrl(rawUrl) {
  let atual = rawUrl.trim();

  for (let i = 0; i < 4; i++) {
    try {
      const u = new URL(atual);
      if (u.pathname.includes('/account-verification') && u.searchParams.has('go')) {
        atual = decodeURIComponent(u.searchParams.get('go'));
      } else if (u.pathname.includes('web-risk-verification') && u.searchParams.has('go_url')) {
        atual = decodeURIComponent(u.searchParams.get('go_url'));
      } else {
        break;
      }
    } catch {
      break;
    }
  }

  return atual;
}

export function limparUrlBase(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;

  const desembrulhada = desembrulharUrl(rawUrl);

  let parsed;
  try {
    parsed = new URL(desembrulhada);
  } catch {
    return null;
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) return null;
  parsed.protocol = 'https:';

  const host = parsed.hostname.toLowerCase();
  const isMercadoLivre =
    host === 'mercadolivre.com.br' ||
    host.endsWith('.mercadolivre.com.br') ||
    host === 'meli.la';

  if (!isMercadoLivre) return null;

  for (const param of TRACKING_PARAMS) {
    parsed.searchParams.delete(param);
  }

  parsed.hash = '';
  return parsed.toString();
}

export function adicionarAfiliado(urlLimpa) {
  const parsed = new URL(urlLimpa);
  parsed.searchParams.set('matt_word', AFFILIATE_WORD);
  parsed.searchParams.set('matt_tool', AFFILIATE_TOOL);
  return parsed.toString();
}

export async function validarEGerarLinkAfiliado(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { valida: false, motivo: 'URL vazia' };
  }

  try {
    const response = await axios.get(rawUrl.trim(), {
      timeout: 10000,
      maxRedirects: 8,
      validateStatus: (status) => status >= 200 && status < 400,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });

    const urlResolvida = response.request?.res?.responseUrl || rawUrl;
    const urlBase = limparUrlBase(urlResolvida);

    if (!urlBase) {
      return { valida: false, motivo: 'Dominio invalido apos redirecionamento' };
    }

    const alvoChecagem = (urlResolvida + ' ' + urlBase).toLowerCase();
    if (
      alvoChecagem.includes('web-risk-verification') ||
      alvoChecagem.includes('/captcha/wall') ||
      alvoChecagem.includes('/gz/web-error') ||
      alvoChecagem.includes('/account-verification') ||
      alvoChecagem.includes('/login') ||
      alvoChecagem.includes('404') ||
      alvoChecagem.includes('click1.mercadolivre')
    ) {
      return { valida: false, motivo: 'Bloqueado por captcha/verificacao ou login' };
    }

    const linkAfiliado = adicionarAfiliado(urlBase);

    return {
      valida: true,
      urlBase,
      linkAfiliado,
      motivo: 'OK',
    };
  } catch (err) {
    return {
      valida: false,
      motivo: 'Falha ao abrir link (' + (err.response?.status || err.code || err.message) + ')',
    };
  }
}
