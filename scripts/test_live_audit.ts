import path from 'path';
process.env.TEST_RUN = 'true';
process.env.NODE_ENV = 'test';
process.env.DB_CLIENT = 'sqlite';
process.env.SQLITE_PATH = path.join(process.cwd(), `test_live_audit_${Date.now()}.db`);

import { createServerApp } from '../server';
import http from 'http';

async function runLiveAudit() {
  const app = await createServerApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAILED: ${msg}`);
  };

  try {
    // 1. Registrar Anfitrión y Espectador independientes (usando Bearer token nativo)
    const regHost = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Kabaly-Client': 'native' },
      body: JSON.stringify({ name: 'Host Tarot', email: 'host_live@kabaly.app', password: 'Password123!', isAgeVerified: true }),
    });
    const hostData = await regHost.json();
    const hostCookie = regHost.headers.get('set-cookie') || '';
    const hostToken = hostData.token || '';
    assert(regHost.status === 201 && (hostToken || hostCookie), `Registro de anfitrión (status=${regHost.status})`);

    const regViewer = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Kabaly-Client': 'native' },
      body: JSON.stringify({ name: 'Espectador Uno', email: 'viewer_live@kabaly.app', password: 'Password123!', isAgeVerified: true }),
    });
    const viewerData = await regViewer.json();
    const viewerCookie = regViewer.headers.get('set-cookie') || '';
    const viewerToken = viewerData.token || '';
    assert(regViewer.status === 201 && (viewerToken || viewerCookie), `Registro de espectador (status=${regViewer.status})`);

    const hostHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(hostToken ? { Authorization: `Bearer ${hostToken}` } : { Cookie: hostCookie }),
    };
    const viewerHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(viewerToken ? { Authorization: `Bearer ${viewerToken}` } : { Cookie: viewerCookie }),
    };

    // 2. Anfitrión inicia directo
    const startRes = await fetch(`${baseUrl}/api/streams/start`, {
      method: 'POST',
      headers: hostHeaders,
      body: JSON.stringify({ title: 'Directo de Prueba E2E', category: 'Tarot' }),
    });
    const startJson = await startRes.json();
    assert(startRes.status === 201 && startJson.stream?.id, 'Anfitrión inicia directo');
    const streamId = startJson.stream.id;

    // 3. Verificar que aparece en GET /api/streams
    const listRes1 = await fetch(`${baseUrl}/api/streams`);
    const listJson1 = await listRes1.json();
    assert(listJson1.streams.some((s: any) => s.id === streamId), 'Directo visible en /api/streams');

    // 3b. Verificar tokens LiveKit (Anfitrión isHost=true, Espectador isHost=false) si LiveKit está configurado en .env
    const lkHost = await fetch(`${baseUrl}/api/streams/${streamId}/livekit-token`, {
      method: 'POST',
      headers: hostHeaders,
    });
    if (lkHost.status === 200) {
      const lkHostJson = await lkHost.json();
      assert(lkHostJson.isHost === true && Boolean(lkHostJson.token), 'Token LiveKit de anfitrión válido (isHost=true)');
      const lkViewer = await fetch(`${baseUrl}/api/streams/${streamId}/livekit-token`, {
        method: 'POST',
        headers: viewerHeaders,
      });
      const lkViewerJson = await lkViewer.json();
      assert(lkViewer.status === 200 && lkViewerJson.isHost === false && Boolean(lkViewerJson.token), 'Token LiveKit de espectador válido (isHost=false)');
    }

    // 4. Espectador envía comentario en vivo
    const chatRes = await fetch(`${baseUrl}/api/streams/${streamId}/chat`, {
      method: 'POST',
      headers: viewerHeaders,
      body: JSON.stringify({ text: '¡Se escucha perfecto!' }),
    });
    assert(chatRes.status === 201, 'Espectador envía comentario en el directo');

    // 4b. Sistema Aura (Tap Tap): envío por lotes, deduplicación por batchId y anti-bot
    const batchId = `batch_test_${Date.now()}`;
    const auraRes1 = await fetch(`${baseUrl}/api/streams/${streamId}/aura`, {
      method: 'POST',
      headers: viewerHeaders,
      body: JSON.stringify({ count: 12, batchId }),
    });
    const auraJson1 = await auraRes1.json();
    assert(auraRes1.status === 200 && auraJson1.auraCount === 12, 'Lote de 12 Auras registrado');

    // Reenvío duplicado (simulando reconexión) -> no debe sumar de nuevo
    const auraDup = await fetch(`${baseUrl}/api/streams/${streamId}/aura`, {
      method: 'POST',
      headers: viewerHeaders,
      body: JSON.stringify({ count: 12, batchId }),
    });
    const auraDupJson = await auraDup.json();
    assert(auraDup.status === 200 && auraDupJson.deduplicated === true && auraDupJson.auraCount === 12, 'Deduplicación de Aura en reconexión');

    // Protección anti-bot: superar 45 auras/s debe devolver 429
    await fetch(`${baseUrl}/api/streams/${streamId}/aura`, {
      method: 'POST',
      headers: viewerHeaders,
      body: JSON.stringify({ count: 25, batchId: `b2_${Date.now()}` }),
    });
    const auraBot = await fetch(`${baseUrl}/api/streams/${streamId}/aura`, {
      method: 'POST',
      headers: viewerHeaders,
      body: JSON.stringify({ count: 25, batchId: `b3_${Date.now()}` }),
    });
    assert(auraBot.status === 429, `Protección anti-bot Aura (429, recibido ${auraBot.status})`);

    // 4c. Like tradicional independiente (dar y retirar sin afectar Aura)
    const likeOn = await fetch(`${baseUrl}/api/streams/${streamId}/like`, {
      method: 'POST',
      headers: viewerHeaders,
    });
    const likeOnJson = await likeOn.json();
    assert(likeOn.status === 200 && likeOnJson.liked === true && likeOnJson.likesCount === 1, 'Like tradicional activado (likes=1)');

    const reactCheck = await fetch(`${baseUrl}/api/streams/${streamId}/reactions`, {
      headers: viewerHeaders,
    });
    const reactJson = await reactCheck.json();
    assert(reactJson.auraCount === 37 && reactJson.likesCount === 1 && reactJson.viewerHasLiked === true, 'Estadísticas Aura y Likes independientes persistidas en BD');

    const likeOff = await fetch(`${baseUrl}/api/streams/${streamId}/like`, {
      method: 'POST',
      headers: viewerHeaders,
    });
    const likeOffJson = await likeOff.json();
    assert(likeOff.status === 200 && likeOffJson.liked === false && likeOffJson.likesCount === 0, 'Like tradicional retirado (likes=0)');

    // 4d. Sistema de seguimiento multiusuario real en BD (sin duplicados y contadores exactos)
    const hostUserId = hostData.user.id;
    const relInitial = await (await fetch(`${baseUrl}/api/users/${hostUserId}/relationship`, { headers: viewerHeaders })).json();
    assert(relInitial.isFollowing === false && relInitial.followersCount === 0, 'Relación inicial en BD: no siguiendo');

    const follow1 = await (await fetch(`${baseUrl}/api/users/${hostUserId}/follow`, { method: 'POST', headers: viewerHeaders })).json();
    assert(follow1.isFollowing === true && follow1.followersCount === 1 && follow1.actorFollowingCount === 1, 'Seguimiento guardado en BD con contadores exactos');

    // Intento duplicado de seguimiento -> followersCount debe seguir en 1
    const followDup = await (await fetch(`${baseUrl}/api/users/${hostUserId}/follow`, { method: 'POST', headers: viewerHeaders })).json();
    assert(followDup.isFollowing === true && followDup.followersCount === 1, 'Prevención de registros duplicados de seguimiento');

    // Verificar relación persistida al reentrar
    const relAfter = await (await fetch(`${baseUrl}/api/users/${hostUserId}/relationship`, { headers: viewerHeaders })).json();
    assert(relAfter.isFollowing === true && relAfter.followersCount === 1, 'Estado persistido en BD al consultar de nuevo');

    // Intento de seguirse a sí mismo -> 400
    const selfFollow = await fetch(`${baseUrl}/api/users/${hostUserId}/follow`, { method: 'POST', headers: hostHeaders });
    assert(selfFollow.status === 400, 'Bloqueo de auto-seguimiento (400)');

    // Dejar de seguir -> contadores vuelven a 0
    const unfollowRes = await (await fetch(`${baseUrl}/api/users/${hostUserId}/follow`, { method: 'DELETE', headers: viewerHeaders })).json();
    assert(unfollowRes.isFollowing === false && unfollowRes.followersCount === 0 && unfollowRes.actorFollowingCount === 0, 'Dejar de seguir actualiza contadores a 0');

    // 4e. Avatares predeterminados 3D por género y respeto de fotos personalizadas
    assert(
      hostData.user.avatar === '/avatars/kabaly-spirit.jpg',
      `Avatar neutro por defecto al registrarse (recibido: ${hostData.user.avatar})`
    );
    const profFemale = await (
      await fetch(`${baseUrl}/api/users/profile`, {
        method: 'POST',
        headers: hostHeaders,
        body: JSON.stringify({ gender: 'female' }),
      })
    ).json();
    assert(
      profFemale.user?.avatar === '/avatars/kabaly-witch.jpg',
      `Asignación automática de Brujita al elegir femenino (recibido: ${profFemale.user?.avatar})`
    );
    const profMale = await (
      await fetch(`${baseUrl}/api/users/profile`, {
        method: 'POST',
        headers: hostHeaders,
        body: JSON.stringify({ gender: 'male' }),
      })
    ).json();
    assert(
      profMale.user?.avatar === '/avatars/kabaly-wizard.jpg',
      `Asignación automática de Brujito al elegir masculino (recibido: ${profMale.user?.avatar})`
    );
    // Foto personalizada real NO debe ser reemplazada al cambiar género
    await fetch(`${baseUrl}/api/users/profile`, {
      method: 'POST',
      headers: hostHeaders,
      body: JSON.stringify({ avatar: '/uploads/custom-real-photo.jpg' }),
    });
    const profCustom = await (
      await fetch(`${baseUrl}/api/users/profile`, {
        method: 'POST',
        headers: hostHeaders,
        body: JSON.stringify({ gender: 'female' }),
      })
    ).json();
    assert(
      profCustom.user?.avatar === '/uploads/custom-real-photo.jpg',
      `Foto real personalizada respetada al cambiar género (recibido: ${profCustom.user?.avatar})`
    );

    // 5. Espectador intenta finalizar directo ajeno -> debe devolver 403 Forbidden
    const hijackedEnd = await fetch(`${baseUrl}/api/streams/${streamId}/end`, {
      method: 'POST',
      headers: viewerHeaders,
    });
    assert(hijackedEnd.status === 403, `Espectador bloqueado al intentar cerrar directo (403, recibido ${hijackedEnd.status})`);

    // 6. Confirmar que el directo sigue activo tras intento del espectador
    const listRes2 = await fetch(`${baseUrl}/api/streams`);
    const listJson2 = await listRes2.json();
    assert(listJson2.streams.some((s: any) => s.id === streamId), 'Directo sigue activo tras intento de espectador');

    // 7. Anfitrión finaliza su directo -> debe devolver 200 y desaparecer de /api/streams
    const hostEnd = await fetch(`${baseUrl}/api/streams/${streamId}/end`, {
      method: 'POST',
      headers: hostHeaders,
    });
    assert(hostEnd.status === 200, 'Anfitrión finaliza su directo correctamente');

    const listRes3 = await fetch(`${baseUrl}/api/streams`);
    const listJson3 = await listRes3.json();
    assert(!listJson3.streams.some((s: any) => s.id === streamId), 'Directo eliminado de activos tras finalizar');

    // 8. Anfitrión inicia un segundo directo después de cerrar el anterior
    const startRes2 = await fetch(`${baseUrl}/api/streams/start`, {
      method: 'POST',
      headers: hostHeaders,
      body: JSON.stringify({ title: 'Segundo Directo', category: 'Astrología' }),
    });
    const startJson2 = await startRes2.json();
    assert(startRes2.status === 201 && startJson2.stream?.id !== streamId, 'Nuevo directo iniciado tras finalizar el anterior');

    console.log('✅ LIVE_E2E_AUDIT_PASSED');
  } finally {
    server.close();
  }
}

runLiveAudit().catch((e) => {
  console.error('❌ LIVE_E2E_AUDIT_FAILED:', e);
  process.exit(1);
});
