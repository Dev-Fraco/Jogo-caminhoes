/**
 * Página aberta dentro do claude.ai: o sensor de movimento só chega aqui se o jogador permitir lá.
 * Fora dele `claude` não existe e não há nada a pedir.
 * @returns {Promise<boolean>} false quando o hospedeiro não oferece o sensor (é o caso do aplicativo de celular)
 */
export async function allowMotion(host = globalThis.claude, patience = 3000) {
  if (typeof host?.use !== 'function') return true;
  const late = new Promise((resolve) => { setTimeout(resolve, patience, null); });
  try {
    const permissions = await Promise.race([host.use('permissions'), late]);
    if (!permissions) return true; // sem resposta: tenta o sensor assim mesmo, e o silêncio dele é detectado
    if ((await permissions.state?.('motion')) === 'unavailable') return false;
    await permissions.request(['motion']);
    return (await permissions.state?.('motion')) !== 'unavailable';
  } catch {
    return true;
  }
}
