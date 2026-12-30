import type { Express, Request, Response, NextFunction } from 'express';

function resolveOrigin(req: Request): string {
  const envUrl = process.env.APP_URL;
  if (envUrl && !envUrl.includes('localhost')) {
    return envUrl.replace(/\/$/, '');
  }
  const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
  const host = (req.headers['x-forwarded-host'] as string) || req.get('host') || 'kabaly.com';
  if (host.includes('localhost') || host.includes('127.0.0.1')) {
    return `${proto}://${host}`;
  }
  return `${proto}://${host}`;
}

export function buildLlmsTxt(origin: string): string {
  return `# KABALY

> Plataforma social y comunidad espiritual en tiempo real para conectar con oráculos, tarotistas y guías verificados mediante directos interactivos, publicaciones, historias y consultas privadas 1:1.

## Páginas principales
- [Inicio](${origin}/): Feed principal de publicaciones, directos en vivo e historias.
- [Sobre KABALY](${origin}/about): Información sobre la plataforma, misión y funcionamiento.
- [Contacto](${origin}/contact): Canales oficiales de soporte y contacto directo (contacto@kabaly.com).
- [Términos y Condiciones](${origin}/terms): Condiciones de uso, normas de comunidad y pagos.
- [Política de Privacidad](${origin}/privacy): Protección de datos, RGPD y derechos del usuario.

## Recursos para Agentes y Descubrimiento
- [Sitemap XML](${origin}/sitemap.xml): Índice completo de URLs públicas de KABALY.
- [MCP Server Card](${origin}/.well-known/mcp/server-card.json): Descriptor oficial SEP-1649 del servidor MCP de KABALY.
- [Robots.txt](${origin}/robots.txt): Reglas de rastreo, sitemap y señales de contenido.
`;
}

export function buildHomepageMarkdown(origin: string): string {
  return `# KABALY — Tu Destino, Tu Magia

> Conéctate con oráculos, tarotistas y guías espirituales verificados en tiempo real. Directos interactivos, publicaciones, historias y consultas privadas 1:1 en Web, iOS y Android.

## Qué ofrece KABALY y Tarifas Públicas
- **Acceso, Directos y Reacciones «Aura»:** Gratuitos.
- **Directos en Vivo (WebRTC):** Retransmisiones interactivas con audio y vídeo en tiempo real, chat comunitario, reacciones «Aura» y regalos virtuales.
- **Publicaciones e Historias:** Reels, carruseles de cartas y contenido espiritual compartido por creadores verificados.
- **Consultas Privadas 1:1:** Sesiones reservadas con tarotistas verificados desde **1,50 €/min**.
- **Packs de Monedas Astrales:** Pack Intro (50 monedas · 4,99 €), Pack Maestro (200 monedas · 19,99 €), Pack Astral (500 monedas · 45,99 €) y Pack Galáctico (1.000 monedas · 84,99 €).
- **Comunidad Segura:** Cuentas verificadas, control de privacidad, bloqueos y protección de datos conforme al RGPD.

## Enlaces oficiales
- [Sobre KABALY](${origin}/about)
- [Contacto](${origin}/contact) — Email: contacto@kabaly.com
- [Términos y Condiciones](${origin}/terms)
- [Política de Privacidad](${origin}/privacy)
- [Mapa del sitio (sitemap.xml)](${origin}/sitemap.xml)
- [Índice para LLMs (llms.txt)](${origin}/llms.txt)
`;
}

export function buildSitemapXml(origin: string): string {
  const now = new Date().toISOString().split('T')[0];
  const urls = [
    { loc: `${origin}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${origin}/about`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${origin}/contact`, changefreq: 'monthly', priority: '0.8' },
    { loc: `${origin}/terms`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${origin}/privacy`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${origin}/llms.txt`, changefreq: 'weekly', priority: '0.7' },
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${now}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;
}

export function buildRobotsTxt(origin: string): string {
  return `User-agent: *
Allow: /
Disallow: /api/

Content-Signal: search=yes, ai-input=yes, ai-train=no
Sitemap: ${origin}/sitemap.xml
`;
}

export function buildMcpServerCard(origin: string) {
  return {
    $schema: 'https://modelcontextprotocol.io/schemas/server-card/v1.json',
    name: 'kabaly',
    title: 'KABALY Platform MCP & Agent Interface',
    version: '1.0.0',
    description:
      'Servidor oficial de KABALY para descubrir directos activos, publicaciones espirituales verificadas, información de contacto y recursos públicos.',
    homepage: origin,
    endpoint: `${origin}/api/streams`,
    transport: {
      type: 'http',
      url: `${origin}/api`,
    },
    documentation: `${origin}/llms.txt`,
    contact: {
      email: 'contacto@kabaly.com',
      url: `${origin}/contact`,
    },
    capabilities: {
      tools: true,
      resources: true,
      prompts: false,
    },
    tools: [
      {
        name: 'list_live_streams',
        description: 'Lista las retransmisiones en directo activas en KABALY.',
        endpoint: `${origin}/api/streams`,
        method: 'GET',
      },
      {
        name: 'list_public_posts',
        description: 'Lista las publicaciones públicas del feed de KABALY.',
        endpoint: `${origin}/api/posts`,
        method: 'GET',
      },
    ],
  };
}

function renderStaticPageHtml(params: {
  origin: string;
  path: string;
  title: string;
  description: string;
  h1: string;
  bodyHtml: string;
}) {
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${params.title}</title>
    <meta name="description" content="${params.description}" />
    <link rel="canonical" href="${params.origin}${params.path}" />
    <link rel="alternate" type="text/markdown" href="${params.origin}/llms.txt" />
    <script type="application/ld+json">
      ${JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: params.title,
        description: params.description,
        url: `${params.origin}${params.path}`,
        isPartOf: { '@type': 'WebSite', name: 'KABALY', url: params.origin },
      })}
    </script>
    <style>
      body { background: #FAF7F2; color: #30233E; font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 32px 20px; line-height: 1.65; }
      main { max-width: 760px; margin: 0 auto; background: #FFFFFF; border: 1px solid rgba(120,84,163,0.22); border-radius: 20px; padding: 32px; box-shadow: 0 8px 30px rgba(48,35,62,0.06); }
      h1 { color: #30233E; margin-top: 0; font-size: 1.9rem; }
      h2 { color: #7854A3; font-size: 1.2rem; margin-top: 1.6rem; }
      a { color: #7854A3; font-weight: 600; }
      nav, footer { margin-top: 24px; padding-top: 16px; border-top: 1px solid #EDE4F7; font-size: 0.92rem; display: flex; flex-wrap: wrap; gap: 16px; }
    </style>
  </head>
  <body>
    <main>
      <h1>${params.h1}</h1>
      ${params.bodyHtml}
      <footer>
        <a href="/">Inicio</a>
        <a href="/about">Sobre KABALY</a>
        <a href="/contact">Contacto</a>
        <a href="/terms">Términos y Condiciones</a>
        <a href="/privacy">Política de Privacidad</a>
        <a href="mailto:contacto@kabaly.com">contacto@kabaly.com</a>
      </footer>
    </main>
  </body>
</html>`;
}

export function setAgentLinkHeaders(res: Response, origin: string) {
  res.setHeader(
    'Link',
    `<${origin}/llms.txt>; rel="alternate"; type="text/markdown", <${origin}/sitemap.xml>; rel="sitemap"; type="application/xml", <${origin}/.well-known/mcp/server-card.json>; rel="mcp-server-card"; type="application/json"`
  );
  res.vary('Accept');
}

export function isKnownSpaPath(pathname: string): boolean {
  const exact = new Set([
    '/',
    '/index.html',
    '/about',
    '/contact',
    '/terms',
    '/privacy',
    '/feed',
    '/explore',
    '/live',
    '/messages',
    '/profile',
    '/wallet',
    '/admin',
    '/auth/callback',
  ]);
  return exact.has(pathname);
}

export function registerAgentReadyRoutes(app: Express) {
  app.get('/robots.txt', (req, res) => {
    const origin = resolveOrigin(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(buildRobotsTxt(origin));
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolveOrigin(req);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.send(buildSitemapXml(origin));
  });

  app.get('/llms.txt', (req, res) => {
    const origin = resolveOrigin(req);
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(buildLlmsTxt(origin));
  });

  app.get('/.well-known/mcp/server-card.json', (req, res) => {
    const origin = resolveOrigin(req);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.json(buildMcpServerCard(origin));
  });

  app.get('/about', (req, res) => {
    const origin = resolveOrigin(req);
    setAgentLinkHeaders(res, origin);
    if ((req.headers.accept || '').includes('text/markdown')) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(`# Sobre KABALY\n\nKABALY es una plataforma social y comunidad espiritual para conectar con tarotistas, astrólogos y guías verificados mediante directos en vivo, publicaciones y consultas 1:1.\n\n- Sitio web: ${origin}/\n- Contacto: [contacto@kabaly.com](mailto:contacto@kabaly.com)\n`);
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      renderStaticPageHtml({
        origin,
        path: '/about',
        title: 'Sobre KABALY — Comunidad Espiritual y Tarot en Directo',
        description: 'Conoce la misión, tecnología y comunidad de oráculos y tarotistas verificados de KABALY.',
        h1: 'Sobre KABALY',
        bodyHtml: `
          <p><strong>KABALY</strong> es una comunidad espiritual moderna diseñada para conectar a usuarios con tarotistas, astrólogos y guías verificados en tiempo real.</p>
          <h2>Funcionalidades principales</h2>
          <ul>
            <li>Retransmisiones en directo con vídeo y audio WebRTC en tiempo real y reacciones «Aura».</li>
            <li>Publicaciones multimedia, historias de 24 horas y mensajería privada cifrada.</li>
            <li>Consultas privadas 1:1 y pagos seguros con protección del usuario.</li>
          </ul>
          <h2>Contacto oficial</h2>
          <p>Puedes escribirnos directamente a <a href="mailto:contacto@kabaly.com">contacto@kabaly.com</a> o visitar nuestra <a href="/contact">página de contacto</a>.</p>
        `,
      })
    );
  });

  app.get('/contact', (req, res) => {
    const origin = resolveOrigin(req);
    setAgentLinkHeaders(res, origin);
    if ((req.headers.accept || '').includes('text/markdown')) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(`# Contacto — KABALY\n\n- Correo oficial: [contacto@kabaly.com](mailto:contacto@kabaly.com)\n- Soporte y verificaciones: ${origin}/contact\n- Web oficial: ${origin}/\n`);
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      renderStaticPageHtml({
        origin,
        path: '/contact',
        title: 'Contacto — KABALY',
        description: 'Información oficial de contacto y soporte al usuario de KABALY.',
        h1: 'Contacto oficial de KABALY',
        bodyHtml: `
          <p>Para soporte técnico, verificación de creadores, consultas legales o privacidad (RGPD), ponte en contacto con nuestro equipo:</p>
          <h2>Canales directos</h2>
          <ul>
            <li><strong>Correo electrónico:</strong> <a href="mailto:contacto@kabaly.com">contacto@kabaly.com</a></li>
            <li><strong>Instagram oficial:</strong> <a href="https://www.instagram.com/academias.pendulo/" rel="noopener noreferrer">@academias.pendulo</a></li>
            <li><strong>Web:</strong> <a href="${origin}/">${origin}</a></li>
          </ul>
        `,
      })
    );
  });

  app.get('/terms', (req, res) => {
    const origin = resolveOrigin(req);
    setAgentLinkHeaders(res, origin);
    if ((req.headers.accept || '').includes('text/markdown')) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(`# Términos y Condiciones — KABALY\n\nEl uso de KABALY está reservado a mayores de 18 años. Las lecturas y contenidos espirituales tienen carácter orientativo y de entretenimiento.\n\nContacto legal: [contacto@kabaly.com](mailto:contacto@kabaly.com)\n`);
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      renderStaticPageHtml({
        origin,
        path: '/terms',
        title: 'Términos y Condiciones — KABALY',
        description: 'Condiciones de uso, normas de comunidad y política de servicios de KABALY.',
        h1: 'Términos y Condiciones de KABALY',
        bodyHtml: `
          <p>El acceso a KABALY implica la aceptación de nuestras normas de convivencia, verificación de mayoría de edad (+18) y uso responsable de la plataforma.</p>
          <h2>Normas esenciales</h2>
          <p>No se permite suplantación, contenido ilícito ni automatización abusiva. Las compras de monedas y consultas se gestionan con pasarelas seguras y transparencia en tarifas.</p>
          <p>Dudas legales: <a href="mailto:contacto@kabaly.com">contacto@kabaly.com</a>.</p>
        `,
      })
    );
  });

  app.get('/privacy', (req, res) => {
    const origin = resolveOrigin(req);
    setAgentLinkHeaders(res, origin);
    if ((req.headers.accept || '').includes('text/markdown')) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(`# Política de Privacidad — KABALY\n\nCumplimos con el RGPD europeo. Puedes exportar o eliminar tu cuenta y tus datos en cualquier momento desde tu perfil o escribiendo a [contacto@kabaly.com](mailto:contacto@kabaly.com).\n`);
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(
      renderStaticPageHtml({
        origin,
        path: '/privacy',
        title: 'Política de Privacidad — KABALY',
        description: 'Cómo protege KABALY tus datos personales y tus derechos RGPD.',
        h1: 'Política de Privacidad de KABALY',
        bodyHtml: `
          <p>KABALY protege tus credenciales mediante cifrado seguro, sesiones verificadas y políticas estrictas de aislamiento de cuentas conforme al RGPD.</p>
          <h2>Tus derechos</h2>
          <p>Puedes modificar tus preferencias o eliminar permanentemente tu cuenta desde Ajustes de Seguridad en tu perfil, o solicitándolo en <a href="mailto:contacto@kabaly.com">contacto@kabaly.com</a>.</p>
        `,
      })
    );
  });

  // Negociación Markdown + cabeceras RFC 8288 Link en la página de inicio
  app.get('/', (req, res, next: NextFunction) => {
    const origin = resolveOrigin(req);
    setAgentLinkHeaders(res, origin);
    if ((req.headers.accept || '').includes('text/markdown')) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      return res.send(buildHomepageMarkdown(origin));
    }
    next();
  });
}

export function sendReal404(req: Request, res: Response) {
  const origin = resolveOrigin(req);
  if ((req.headers.accept || '').includes('application/json')) {
    return res.status(404).json({ error: 'Página no encontrada', path: req.path });
  }
  if ((req.headers.accept || '').includes('text/markdown')) {
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    return res.status(404).send(`# 404 — Página no encontrada\n\nLa ruta \`${req.path}\` no existe en KABALY. Vuelve al [Inicio](${origin}/).\n`);
  }
  res.status(404).send(
    renderStaticPageHtml({
      origin,
      path: req.path,
      title: '404 — Página no encontrada | KABALY',
      description: 'La página solicitada no existe en KABALY.',
      h1: '404 — Página no encontrada',
      bodyHtml: `<p>La dirección <code>${req.path.replace(/</g, '&lt;')}</code> no existe en KABALY.</p><p><a href="/">Volver al inicio de KABALY</a></p>`,
    })
  );
}
