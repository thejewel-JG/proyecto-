import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { getSecureToken } from './utils/nativeBridge';

// Interceptor global de fetch para enviar siempre el token de sesión persistido (Web + iOS/Android Capacitor)
if (typeof window !== 'undefined' && window.fetch) {
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (urlStr.startsWith('/api')) {
      const token = (await getSecureToken()) || localStorage.getItem('kabaly_session_token');
      const headers = new Headers(init?.headers || {});
      if (token) {
        if (!headers.has('x-kabaly-session')) {
          headers.set('x-kabaly-session', token);
        }
        if (!headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${token}`);
        }
      }
      init = {
        ...init,
        headers,
        credentials: init?.credentials || 'include',
      };
    }
    return originalFetch(input, init);
  };
}

// Registrar herramientas WebMCP para agentes en navegador cuando la API navigator.modelContext esté disponible
if (typeof navigator !== 'undefined' && (navigator as any).modelContext?.registerTool) {
  try {
    const mc = (navigator as any).modelContext;
    mc.registerTool({
      name: 'list_kabaly_live_streams',
      description: 'Lista las retransmisiones en directo activas actualmente en KABALY.',
      inputSchema: { type: 'object', properties: {} },
      execute: async () => {
        const res = await fetch('/api/streams');
        return await res.json();
      },
    });
    mc.registerTool({
      name: 'search_kabaly_posts',
      description: 'Consulta las publicaciones espirituales públicas del feed de KABALY.',
      inputSchema: {
        type: 'object',
        properties: {
          category: { type: 'string', description: 'Categoría opcional (Tarot, Astrología, Runas, etc.)' },
        },
      },
      execute: async (args: { category?: string }) => {
        const qs = args?.category ? `?category=${encodeURIComponent(args.category)}` : '';
        const res = await fetch(`/api/posts${qs}`);
        return await res.json();
      },
    });
    mc.registerTool({
      name: 'get_kabaly_info',
      description: 'Devuelve los enlaces institucionales, contacto oficial y recursos públicos de KABALY.',
      inputSchema: { type: 'object', properties: {} },
      execute: async () => ({
        name: 'KABALY',
        email: 'contacto@kabaly.com',
        about: '/about',
        contact: '/contact',
        terms: '/terms',
        privacy: '/privacy',
        llms: '/llms.txt',
        sitemap: '/sitemap.xml',
      }),
    });
  } catch {
    // Ignorar si el navegador aún no habilita modelContext completo
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
