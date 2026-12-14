import { describe, expect, it } from 'vitest';
import { confirmPickup, undoPickup, assignCourier, pauseCourier, updateCourierSelf, createRequest, declineOffer, deliverStop, editValues, getDB, login, resetDemo, resetOffers, saveNeighborhood, saveSettings, setCourierLocation, setCourierOnline, setRestaurantLocation, setStatus, takeRequest, tickDispatch } from '../src/store';
import { comboCheck, formatKm, haversineKm, parseLatLng } from '../src/dispatch';
import type { Stop } from '../src/types';

const stop = (id: string, fee: number, p: Partial<Stop> = {}): Stop => ({
  id, platform: 'ifood', orderCode: '', address: `Rua ${id}`, reference: '', customerName: '', customerPhone: '', fee, collect: 'nada', collectAmount: 0, ...p,
});

describe('fluxo de uma corrida', () => {
  it('restaurante chama, entregador aceita, coleta e entrega cada parada', () => {
    resetDemo();
    saveSettings({ ...getDB().settings, courierPayMode: 'percentual', courierPayValue: 80, dispatchMode: 'todos' });
    expect(typeof login('lanchonete', '1234')).toBe('object');
    expect(login('lanchonete', '0000')).toBe('Usuário ou senha incorretos');

    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500), stop('b', 800, { collect: 'dinheiro', collectAmount: 4500, changeFor: 5000 })], readyInMin: 10, notes: '' });
    expect(r.number).toBe(1);
    expect(r.fee).toBe(1300);
    expect(r.courierPay).toBe(1040); // 80%

    expect(takeRequest(r.id, 'c1')).toBe(true);
    expect(takeRequest(r.id, 'c2')).toBe(false); // já pega
    expect(setStatus(r.id, 'aguardando', 'entregador', 'desistiu')).toBe(true);
    expect(getDB().requests[0].courierId).toBeUndefined();
    expect(takeRequest(r.id, 'c2')).toBe(true);

    expect(deliverStop(r.id, 'a')).toBe(false); // ainda não coletou
    // retirada: o entregador sozinho não libera; precisa do restaurante
    expect(setStatus(r.id, 'coletada', 'entregador')).toBe(false);
    expect(confirmPickup(r.id, 'entregador')).toBe(false);
    expect(getDB().requests[0].status).toBe('aceita');
    expect(getDB().requests[0].arrivedAt).toBeTruthy();
    expect(deliverStop(r.id, 'a')).toBe(false);
    undoPickup(r.id, 'entregador'); // restaurante disse que ainda não entregou
    expect(getDB().requests[0].pickup?.courierAt).toBeUndefined();
    expect(confirmPickup(r.id, 'restaurante')).toBe(false); // restaurante pode liberar antes
    expect(confirmPickup(r.id, 'entregador')).toBe(true); // agora os dois confirmaram
    expect(deliverStop(r.id, 'a')).toBe(true);
    expect(getDB().requests[0].status).toBe('coletada');
    expect(deliverStop(r.id, 'b')).toBe(true);

    const saved = getDB().requests[0];
    expect(saved.status).toBe('entregue');
    expect(saved.history.map((h) => h.status)).toEqual(['aguardando', 'aceita', 'aguardando', 'aceita', 'coletada', 'entregue']);
  });

  it('dono atribui e retira entregador', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r2', stops: [stop('a', 700)], readyInMin: 0, notes: '' });
    assignCourier(r.id, 'c2');
    expect(getDB().requests[0]).toMatchObject({ status: 'aceita', courierId: 'c2' });
    assignCourier(r.id, undefined);
    expect(getDB().requests[0]).toMatchObject({ status: 'aguardando', courierId: undefined });
    expect(setStatus(r.id, 'cancelada', 'restaurante', 'cliente desistiu')).toBe(true);
    expect(getDB().requests[0].cancelReason).toBe('cliente desistiu');
  });

  it('valores: começa em aberto e só dono/ADM alteram', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500), stop('b', 800)], readyInMin: 0, notes: '' });
    expect(r.courierPay).toBe(0); // modo padrão: definido em cada corrida
    expect(editValues(r.id, 'restaurante', { a: 100 }, 999)).toBe(false);
    expect(editValues(r.id, 'entregador', { a: 100 }, 999)).toBe(false);
    expect(editValues(r.id, 'dono', { a: 600 }, 1000)).toBe(true);
    expect(getDB().requests[0]).toMatchObject({ fee: 1400, courierPay: 1000 });
    expect(editValues(r.id, 'adm', {}, 1100)).toBe(true);
    expect(getDB().requests[0]).toMatchObject({ fee: 1400, courierPay: 1100 });
  });

  it('dono/ADM podem definir o pagamento na hora da chamada', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500)], readyInMin: 0, notes: '', courierPay: 450 });
    expect(r.courierPay).toBe(450);
  });
});

import { addSettlement, changeOwnPin, markArrived, markReady, purgeOld, rateRequest, reportProblem, returnStop } from '../src/store';
import { balances, courierRating, hasProblem, knownAddresses, noticesFor } from '../src/logic';

describe('novas opções', () => {
  it('pronto, chegou, ocorrência, devolução e avaliação', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500), stop('b', 700)], readyInMin: 15, notes: '', courierPay: 900 });
    markReady(r.id);
    expect(getDB().requests[0].readyAt).toBeTruthy();
    takeRequest(r.id, 'c1');
    markArrived(r.id);
    expect(getDB().requests[0].arrivedAt).toBeTruthy();
    confirmPickup(r.id, 'entregador');
    confirmPickup(r.id, 'restaurante');
    deliverStop(r.id, 'a');
    reportProblem(r.id, 'b', 'cliente_ausente', 'ninguém atende');
    expect(hasProblem(getDB().requests[0])).toBe(true);
    expect(setStatus(r.id, 'entregue', 'entregador')).toBe(false); // falta a parada b
    returnStop(r.id, 'b');
    expect(getDB().requests[0].status).toBe('entregue');
    expect(hasProblem(getDB().requests[0])).toBe(false);
    rateRequest(r.id, 4, 'rápido');
    expect(courierRating(getDB(), 'c1')).toEqual({ avg: 4, count: 1 });
    expect(knownAddresses(getDB(), 'r1').map((s) => s.address)).toEqual(['Rua a', 'Rua b']);
  });

  it('limite de corridas e distribuição só pelo dono', () => {
    resetDemo();
    saveSettings({ ...getDB().settings, maxActivePerCourier: 1, dispatchMode: 'todos' });
    const a = createRequest({ restaurantId: 'r1', stops: [stop('a', 500)], readyInMin: 0, notes: '' });
    const b = createRequest({ restaurantId: 'r1', stops: [stop('b', 500)], readyInMin: 0, notes: '' });
    expect(takeRequest(a.id, 'c1')).toBe(true);
    expect(takeRequest(b.id, 'c1')).toBe(false); // limite 1
    saveSettings({ ...getDB().settings, maxActivePerCourier: 0, dispatchMode: 'dono' });
    expect(takeRequest(b.id, 'c1')).toBe(false); // só o dono distribui
    assignCourier(b.id, 'c1');
    expect(getDB().requests.find((x) => x.id === b.id)!.courierId).toBe('c1');
  });

  it('financeiro: saldos descontam os acertos', () => {
    resetDemo();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 1000)], readyInMin: 0, notes: '', courierPay: 800 });
    assignCourier(r.id, 'c1');
    setStatus(r.id, 'coletada', 'dono');
    setStatus(r.id, 'entregue', 'dono');
    addSettlement({ kind: 'recebimento_restaurante', partyId: 'r1', amount: 400, note: '' });
    addSettlement({ kind: 'pagamento_entregador', partyId: 'c1', amount: 800, note: 'pix' });
    const b = balances(getDB());
    expect(b.restaurants.find((x) => x.id === 'r1')).toMatchObject({ owed: 1000, received: 400, balance: 600 });
    expect(b.couriers.find((x) => x.id === 'c1')).toMatchObject({ earned: 800, paid: 800, balance: 0 });
  });

  it('avisos por público, manutenção, senha própria e limpeza', () => {
    resetDemo();
    const db = getDB();
    const notices = [
      { id: '1', text: 'todos', audience: 'todos' as const, active: true, at: 0 },
      { id: '2', text: 'rest', audience: 'restaurantes' as const, active: true, at: 0 },
      { id: '3', text: 'off', audience: 'entregadores' as const, active: false, at: 0 },
    ];
    expect(noticesFor(notices, 'restaurante').map((n) => n.id)).toEqual(['1', '2']);
    expect(noticesFor(notices, 'entregador').map((n) => n.id)).toEqual(['1']);

    saveSettings({ ...db.settings, maintenance: true, maintenanceMessage: 'Volta já' });
    expect(login('dono', '1234')).toBe('Volta já');
    expect(typeof login('adm', '1234')).toBe('object');
    saveSettings({ ...getDB().settings, maintenance: false });

    expect(changeOwnPin('u2', '0000', '5678')).toBe('Senha atual incorreta');
    expect(changeOwnPin('u2', '1234', '5678')).toBeNull();
    expect(typeof login('dono', '5678')).toBe('object');

    const old = createRequest({ restaurantId: 'r1', stops: [stop('a', 500)], readyInMin: 0, notes: '' });
    setStatus(old.id, 'cancelada', 'dono');
    expect(purgeOld(30)).toBe(0); // é de hoje
  });
});

describe('distribuição por proximidade', () => {
  const req = (id: string) => getDB().requests.find((x) => x.id === id)!;
  const setup = () => {
    resetDemo();
    setCourierOnline('c2', true);
    // Lanchonete do Zé (r1) no Centro; Carlos perto, João a uns 3 km
    setRestaurantLocation('r1', { lat: -4.9708, lng: -39.0153 });
    setCourierLocation('c1', -4.972, -39.016);
    setCourierLocation('c2', -4.995, -39.03);
  };

  it('oferece ao mais perto; se recusar vai para o próximo; ninguém → dono oferece de novo', () => {
    setup();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500, { neighborhoodId: 'centro' })], readyInMin: 0, notes: '' });
    expect(req(r.id).offer?.courierId).toBe('c1');
    expect(req(r.id).offer?.distance).toMatch(/m$/);
    expect(takeRequest(r.id, 'c2')).toBe(false); // não está oferecida a ele
    declineOffer(r.id, 'c1');
    expect(req(r.id).offer?.courierId).toBe('c2');
    declineOffer(r.id, 'c2');
    expect(req(r.id).offer).toBeUndefined(); // todos recusaram
    expect(req(r.id).declines!.map((d) => d.courierId)).toEqual(['c1', 'c2']);
    resetOffers(r.id);
    expect(req(r.id).offer?.courierId).toBe('c1');
    expect(takeRequest(r.id, 'c1')).toBe(true);
    expect(req(r.id).offer).toBeUndefined();
  });

  it('tempo esgotado passa para o próximo; quem desiste não recebe de novo', () => {
    setup();
    const r = createRequest({ restaurantId: 'r1', stops: [stop('a', 500, { neighborhoodId: 'centro' })], readyInMin: 0, notes: '' });
    tickDispatch(Date.now() + 10_000);
    expect(req(r.id).offer?.courierId).toBe('c1'); // ainda no prazo
    tickDispatch(Date.now() + 46_000);
    expect(req(r.id).offer?.courierId).toBe('c2');
    expect(req(r.id).declines![0].reason).toBe('tempo');
    expect(takeRequest(r.id, 'c2')).toBe(true);
    setStatus(r.id, 'aguardando', 'entregador', 'desistiu');
    expect(req(r.id).offer).toBeUndefined(); // c1 deixou vencer, c2 desistiu
  });

  it('sem GPS usa o bairro: mesmo bairro do restaurante vem primeiro', () => {
    resetDemo();
    setCourierOnline('c2', true); // João: último bairro Campo Novo; Carlos: Centro
    const r = createRequest({ restaurantId: 'r2', stops: [stop('a', 500, { neighborhoodId: 'centro' })], readyInMin: 0, notes: '' }); // Pizzaria no Campo Novo
    expect(req(r.id).offer).toMatchObject({ courierId: 'c2', distance: 'mesmo bairro' });
  });

  it('segunda corrida só se combinar (até 2)', () => {
    setup();
    setCourierOnline('c2', false);
    const a = createRequest({ restaurantId: 'r1', stops: [stop('a', 500, { neighborhoodId: 'cedro' })], readyInMin: 0, notes: '' });
    expect(takeRequest(a.id, 'c1')).toBe(true);
    // mesmo restaurante, mesmo bairro de entrega → combina e é oferecida
    const b = createRequest({ restaurantId: 'r1', stops: [stop('b', 500, { neighborhoodId: 'cedro' })], readyInMin: 0, notes: '' });
    expect(comboCheck(getDB(), 'c1', req(b.id))).toMatchObject({ ok: true, withNumber: a.number });
    expect(req(b.id).offer?.courierId).toBe('c1');
    // outro bairro (não vizinho) → não combina
    const c = createRequest({ restaurantId: 'r1', stops: [stop('c', 500, { neighborhoodId: 'combate' })], readyInMin: 0, notes: '' });
    expect(comboCheck(getDB(), 'c1', req(c.id))).toMatchObject({ ok: false, reason: 'entregas em outra direção' });
    // o dono marca Cedro e Combate como vizinhos → passa a combinar
    const cedro = getDB().neighborhoods.find((n) => n.id === 'cedro')!;
    saveNeighborhood({ ...cedro, neighbors: ['combate'] });
    expect(comboCheck(getDB(), 'c1', req(c.id)).ok).toBe(true);
    // pegou a 2ª → limite de 2 atingido
    expect(takeRequest(b.id, 'c1')).toBe(true);
    expect(comboCheck(getDB(), 'c1', req(c.id))).toMatchObject({ ok: false });
    // restaurante longe (Pizzaria no Campo Novo, sem localização e não vizinho) não combina
    setStatus(b.id, 'aguardando', 'entregador');
    const d = createRequest({ restaurantId: 'r2', stops: [stop('d', 500, { neighborhoodId: 'cedro' })], readyInMin: 0, notes: '' });
    expect(comboCheck(getDB(), 'c1', req(d.id))).toMatchObject({ ok: false, reason: 'restaurante fora do caminho' });
    // depois que saiu para entregar não pega mais nada
    confirmPickup(a.id, 'restaurante');
    confirmPickup(a.id, 'entregador');
    expect(comboCheck(getDB(), 'c1', req(c.id))).toMatchObject({ ok: false, reason: 'já saiu para entregar' });
  });

  it('pausa, uma corrida por vez e distância máxima escolhidas pelo entregador', () => {
    setup();
    // em pausa: pula para o próximo
    pauseCourier('c1', 15);
    const a = createRequest({ restaurantId: 'r1', stops: [stop('a', 500, { neighborhoodId: 'centro' })], readyInMin: 0, notes: '' });
    expect(req(a.id).offer?.courierId).toBe('c2');
    expect(getDB().couriers.find((c) => c.id === 'c1')!.online).toBe(true);
    // pausa acabou (tempo passou): volta a receber
    tickDispatch(Date.now() + 16 * 60000);
    declineOffer(a.id, 'c2');
    pauseCourier('c1', null);
    expect(req(a.id).offer?.courierId).toBe('c1');
    expect(takeRequest(a.id, 'c1')).toBe(true);
    // prefere uma corrida por vez: a segunda do mesmo restaurante não vem para ele
    updateCourierSelf('c1', { noCombo: true });
    const b = createRequest({ restaurantId: 'r1', stops: [stop('b', 500, { neighborhoodId: 'centro' })], readyInMin: 0, notes: '' });
    expect(comboCheck(getDB(), 'c1', req(b.id)).ok).toBe(false);
    expect(req(b.id).offer?.courierId).toBe('c2');
    // limite de distância: João a ~3 km não quer corridas a mais de 2 km
    declineOffer(b.id, 'c2');
    resetOffers(b.id);
    updateCourierSelf('c2', { maxKm: 2 });
    expect(req(b.id).offer).toBeUndefined();
    updateCourierSelf('c2', { maxKm: 5 });
    expect(req(b.id).offer?.courierId).toBe('c2');
  });

  it('distância e leitura de coordenadas', () => {
    expect(haversineKm({ lat: -4.97, lng: -39.01 }, { lat: -4.97, lng: -39.01 })).toBe(0);
    expect(Math.round(haversineKm({ lat: -4.97, lng: -39.01 }, { lat: -4.88, lng: -39.01 }))).toBe(10);
    expect(formatKm(0.31)).toBe('300 m');
    expect(formatKm(2.46)).toBe('2,5 km');
    expect(parseLatLng('https://www.google.com/maps/@-4.9708,-39.0153,17z')).toEqual({ lat: -4.9708, lng: -39.0153 });
    expect(parseLatLng('-4.97, -39.01')).toEqual({ lat: -4.97, lng: -39.01 });
    expect(parseLatLng('Rua tal')).toBeNull();
  });
});
