import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Courier, DB, DeclineReason, DeliveryRequest, ProblemReason, Stop, User } from '../../types';
import {
  COLLECT_LABEL, DAY, PLATFORM_LABEL, PROBLEM_LABEL, VEHICLE_LABEL, balances, buildReport, cashToCollect, collectedDest,
  courierRating, dateTime, fullAddress, gmapsNavLink, money, noticesFor, periodRange, routeLink, startOfDay, stopDone, time, toCollect, waLink,
  waitingRequests, wazeLink,
} from '../../logic';
import { declineOffer, deliverStop, markArrived, reportProblem, returnStop, setCourierLocation, setCourierNeighborhood, setCourierOnline, setStatus, takeRequest } from '../../store';
import { comboCheck, haversineKm } from '../../dispatch';
import { beep, useAlertOnNew, useTick } from '../common';
import { Icon } from './icons';
import { Swipe } from './Swipe';
import { LiveMap, type Pin } from './LiveMap';
import { QUIXADA, addrQueries, cityQuery, useGeocode, useGeocodeMany, type LatLng } from '../../geocode';
import { GPS_FRESH_MS } from '../../dispatch';
import './courier.css';

type Tab = 'inicio' | 'corridas' | 'ganhos' | 'perfil';
type GpsState = 'ok' | 'sem' | 'buscando';

/**
 * Manda a posição do GPS enquanto o entregador está online (o sistema usa para achar o mais perto).
 * Só grava quando andou ~40 m ou passou 1 min, para não pesar.
 */
function useCourierLocation(courierId: string | undefined, online: boolean): GpsState {
  const [state, setState] = useState<GpsState>('buscando');
  const last = useRef<{ lat: number; lng: number; at: number } | null>(null);
  useEffect(() => {
    if (!courierId || !online) return;
    if (!('geolocation' in navigator)) { setState('sem'); return; }
    setState('buscando');
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setState('ok');
        const cur = { lat: p.coords.latitude, lng: p.coords.longitude, at: Date.now() };
        const prev = last.current;
        if (!prev || haversineKm(prev, cur) > 0.04 || cur.at - prev.at > 60000) {
          last.current = cur;
          setCourierLocation(courierId, cur.lat, cur.lng);
        }
      },
      () => setState('sem'),
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [courierId, online]);
  return state;
}

/** Centro da cidade (buscado uma vez) — usado quando não sabemos onde o entregador está. */
function useCityCenter(db: DB): LatLng {
  return useGeocode([cityQuery(db.settings.city)]) ?? QUIXADA;
}

/** Onde mostrar o entregador: GPS recente; senão, o centro do bairro onde ele está; senão, nada. */
function useMyPos(db: DB, c: Courier | undefined): LatLng | null {
  const nb = db.neighborhoods.find((n) => n.id === c?.lastNeighborhoodId)?.name;
  const approx = useGeocode([nb && `${nb}, ${cityQuery(db.settings.city)}`]);
  if (c && typeof c.lat === 'number' && typeof c.lng === 'number' && c.locAt && Date.now() - c.locAt < GPS_FRESH_MS) return { lat: c.lat, lng: c.lng };
  return approx;
}

/** Posição de cada entrega: a guardada na corrida ou, se ainda não tiver, buscada pelo endereço. */
function useStopsPos(db: DB, stops: Stop[]): (LatLng | null)[] {
  const found = useGeocodeMany(stops.map((s) => (typeof s.lat === 'number' ? [] : addrQueries(db, s.address, s.neighborhoodId))));
  return stops.map((s, i) => (typeof s.lat === 'number' && typeof s.lng === 'number' ? { lat: s.lat, lng: s.lng } : found[i] ?? null));
}

/** Posição da loja: a salva no cadastro ou, se não tiver, buscada pelo endereço. */
function useStorePos(db: DB, restaurantId: string | undefined): LatLng | null {
  const rest = db.restaurants.find((x) => x.id === restaurantId);
  const found = useGeocode(rest && typeof rest.lat !== 'number' ? addrQueries(db, rest.address, rest.neighborhoodId) : []);
  return rest && typeof rest.lat === 'number' && typeof rest.lng === 'number' ? { lat: rest.lat, lng: rest.lng } : found;
}

/** App do entregador: tela cheia, tema escuro, feito para usar na rua com uma mão. */
export function CourierApp({ db, user, onExit, exitLabel }: { db: DB; user: User; onExit: () => void; exitLabel: string }) {
  useTick(15000);
  const c = db.couriers.find((x) => x.id === user.courierId);
  const [tab, setTab] = useState<Tab>('inicio');
  const declinedKey = `rap10.declined.${user.courierId}`;
  const [declined, setDeclined] = useState<string[]>(() => JSON.parse(sessionStorage.getItem(declinedKey) ?? '[]'));
  const [problem, setProblem] = useState<{ r: DeliveryRequest; s: Stop } | null>(null);
  const [openOffer, setOpenOffer] = useState<string | null>(null);
  const gps = useCourierLocation(c?.id, !!c?.online);

  const mode = db.settings.dispatchMode;
  const mine = db.requests.filter((r) => r.courierId === c?.id && (r.status === 'aceita' || r.status === 'coletada'));
  // proximidade: só vê a corrida que o sistema ofereceu a ele; todos: vê todas as livres
  const offers = !c?.online || mode === 'dono' ? [] : mode === 'proximidade'
    ? waitingRequests(db.requests).filter((r) => r.offer?.courierId === c.id)
    : waitingRequests(db.requests);
  const incoming = mode === 'proximidade' ? offers[0] : offers.find((r) => r.id === openOffer) ?? offers.find((r) => !declined.includes(r.id));
  useAlertOnNew(mine.map((r) => `m-${r.id}`));

  if (!c) return <div className="cx"><div className="cx-empty">Cadastro de entregador não encontrado. Fale com o Rap10.</div></div>;

  const decline = (r: DeliveryRequest, reason: DeclineReason) => {
    if (mode === 'proximidade') return declineOffer(r.id, c.id, reason);
    const next = [...declined, r.id].slice(-100);
    setDeclined(next);
    sessionStorage.setItem(declinedKey, JSON.stringify(next));
    setOpenOffer(null);
  };
  const accept = (r: DeliveryRequest) => {
    if (takeRequest(r.id, c.id)) { setOpenOffer(null); setTab('inicio'); }
    else alert(comboCheck(db, c.id, r).ok ? 'Outro entregador já pegou esta corrida.' : `Não dá para pegar: ${comboCheck(db, c.id, r).reason}.`);
  };
  const deadline = incoming?.offer ? incoming.offer.at + db.settings.offerSeconds * 1000 : undefined;

  return (
    <div className="cx">
      {exitLabel !== 'Sair' && <div className="cx-imp">Modo ADM: vendo como {c.name} · <button onClick={onExit}>{exitLabel}</button></div>}
      <div className="cx-screen">
        {tab === 'inicio' && (mine.length ? (
          <Trip db={db} courier={c} courierName={c.name} trips={mine} onProblem={(r, s) => setProblem({ r, s })} />
        ) : (
          <Home db={db} courierId={c.id} gps={gps} offers={offers} declined={mode === 'todos' ? declined : []} mode={mode} onOpenOffer={setOpenOffer} onNav={setTab} />
        ))}
        {tab === 'corridas' && <History db={db} courierId={c.id} />}
        {tab === 'ganhos' && <Earnings db={db} courierId={c.id} />}
        {tab === 'perfil' && <Profile db={db} courierId={c.id} onExit={onExit} exitLabel={exitLabel} />}
      </div>

      <nav className="cx-nav">
        {([
          ['inicio', 'Início', <Icon.home />, mine.length],
          ['corridas', 'Corridas', <Icon.list />, 0],
          ['ganhos', 'Ganhos', <Icon.wallet />, 0],
          ['perfil', 'Perfil', <Icon.user />, 0],
        ] as [Tab, string, ReactNode, number][]).map(([k, l, ic, n]) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            <i>{ic}{n ? <em>{n}</em> : null}</i>
            <span>{l}</span>
          </button>
        ))}
      </nav>

      {incoming && (
        <Offer key={incoming.id + (incoming.offer?.at ?? '')} db={db} r={incoming} courierId={c.id} deadline={deadline} seconds={mode === 'proximidade' ? db.settings.offerSeconds : 45}
          onAccept={() => accept(incoming)} onDecline={(why) => decline(incoming, why)} />
      )}
      {problem && <ProblemSheet db={db} r={problem.r} s={problem.s} courierName={c.name} onClose={() => setProblem(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- Início (sem corrida)

function Home({ db, courierId, gps, offers, declined, mode, onOpenOffer, onNav }: { db: DB; courierId: string; gps: GpsState; offers: DeliveryRequest[]; declined: string[]; mode: DB['settings']['dispatchMode']; onOpenOffer: (id: string) => void; onNav: (t: Tab) => void }) {
  const c = db.couriers.find((x) => x.id === courierId)!;
  const today = buildReport(db, ...periodRange('hoje'), (r) => r.courierId === courierId);
  const rating = courierRating(db, courierId);
  const notices = noticesFor(db.notices, 'entregador');
  const skipped = offers.filter((r) => declined.includes(r.id));
  const me = useMyPos(db, c);
  const city = useCityCenter(db);
  const pins: Pin[] = [
    ...db.restaurants.filter((r) => r.active && typeof r.lat === 'number').map((r) => ({ id: `r-${r.id}`, kind: 'store-sm' as const, lat: r.lat!, lng: r.lng! })),
    ...(me ? [{ id: 'me', kind: (c.online ? 'me' : 'me-off') as Pin['kind'], ...me }] : []),
  ];
  const title = !c.online ? 'Você está offline' : mode === 'dono' ? 'Aguardando o Rap10' : 'Procurando corridas';
  const sub = !c.online
    ? 'Fique online para começar a receber corridas.'
    : mode === 'dono' ? 'O Rap10 vai te enviar a próxima corrida.'
    : mode === 'todos' && offers.length ? `${offers.length} corrida(s) disponível(is) agora.`
    : 'As corridas dos restaurantes mais perto chegam primeiro para você.';
  return (
    <div className="cx-home">
      <LiveMap pins={pins} center={me ?? city} zoom={me ? 15 : 13.5} fit={false} padding={{ top: 90, bottom: 360, left: 30, right: 30 }} />
      <div className="cx-home-shade" />
      <header className="cx-top">
        <button className="cx-glass round" onClick={() => onNav('perfil')} aria-label="Perfil"><span className="cx-avatar sm">{c.name.slice(0, 1)}</span></button>
        <button className="cx-glass cx-earn-pill" onClick={() => onNav('ganhos')}>
          <small>Hoje</small>
          <b>{money(today.courierPay)}</b>
        </button>
        <span className="cx-glass round cx-rate" aria-label="Avaliação"><Icon.star /><b>{rating.count ? rating.avg.toFixed(1) : 'novo'}</b></span>
      </header>
      {notices.slice(0, 2).map((n) => <div className="cx-toast" key={n.id}><Icon.alert /> {n.text}</div>)}

      <section className="cx-panel">
        <div className="cx-handle" />
        {c.online && <div className="cx-scan"><i /></div>}
        <div className="cx-panel-head">
          <div>
            <h2>{title}</h2>
            <p>{sub}</p>
          </div>
          {c.online && <span className="cx-live"><i />Online</span>}
        </div>

        {!c.online && (
          <button className="cx-go" onClick={() => setCourierOnline(c.id, true)}>
            <Icon.power /> Ficar online
          </button>
        )}

        {c.online && mode === 'proximidade' && (
          gps === 'ok' ? (
            <div className="cx-locline ok"><i /><span><b>GPS ligado</b> · sua localização é usada para achar corridas perto</span></div>
          ) : (
            <label className="cx-locline">
              <i />
              <span><b>{gps === 'buscando' ? 'Procurando GPS…' : 'Sem GPS'}</b> · estou no bairro</span>
              <select value={c.lastNeighborhoodId ?? ''} onChange={(e) => setCourierNeighborhood(c.id, e.target.value || undefined)}>
                <option value="">escolher</option>
                {db.neighborhoods.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
              </select>
            </label>
          )
        )}

        <div className="cx-mini">
          <button onClick={() => onNav('ganhos')}><b>{today.done}</b><small>corridas hoje</small></button>
          <button onClick={() => onNav('ganhos')}><b>{today.stops}</b><small>entregas</small></button>
          <button onClick={() => onNav('ganhos')}><b>{today.cash ? money(today.cash) : 'R$ 0'}</b><small>em mãos</small></button>
        </div>

        {skipped.length > 0 && (
          <div className="cx-section">
            <h3>Ainda disponíveis</h3>
            {skipped.map((r) => {
              const rest = db.restaurants.find((x) => x.id === r.restaurantId);
              return (
                <button key={r.id} className="cx-row" onClick={() => onOpenOffer(r.id)}>
                  <div className="cx-row-ic"><Icon.store /></div>
                  <div className="cx-row-main"><b>{rest?.name}</b><small>{r.stops.length} entrega(s) · há {Math.floor((Date.now() - r.createdAt) / 60000)} min</small></div>
                  <b className="cx-money">{r.courierPay ? money(r.courierPay) : '—'}</b>
                </button>
              );
            })}
          </div>
        )}

        {c.online && <button className="cx-off" onClick={() => setCourierOnline(c.id, false)}><Icon.power /> Ficar offline</button>}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Chamada nova (tela cheia)

function Offer({ db, r, courierId, deadline, seconds, onAccept, onDecline }: { db: DB; r: DeliveryRequest; courierId: string; deadline?: number; seconds: number; onAccept: () => void; onDecline: (why: DeclineReason) => void }) {
  const [end] = useState(() => deadline ?? Date.now() + seconds * 1000);
  const [now, setNow] = useState(Date.now());
  const left = Math.max(0, Math.ceil((end - now) / 1000));
  const rest = db.restaurants.find((x) => x.id === r.restaurantId);
  const collect = toCollect(r.stops);
  const combo = comboCheck(db, courierId, r);
  const declineRef = useRef(onDecline);
  declineRef.current = onDecline;

  useEffect(() => {
    beep();
    const t = setInterval(() => setNow(Date.now()), 250);
    const alarm = setInterval(beep, 6000); // alarme insistente até responder
    return () => { clearInterval(t); clearInterval(alarm); };
  }, []);
  useEffect(() => { if (left <= 0) declineRef.current('tempo'); }, [left]);

  const me = useMyPos(db, db.couriers.find((x) => x.id === courierId));
  const city = useCityCenter(db);
  const storePos = useStorePos(db, r.restaurantId);
  const stopPos = useStopsPos(db, r.stops);
  const pins: Pin[] = [
    ...(me ? [{ id: 'me', kind: 'me' as const, ...me }] : []),
    ...(storePos ? [{ id: 'store', kind: 'store' as const, ...storePos }] : []),
    ...r.stops.flatMap((s, i) => (stopPos[i] ? [{ id: s.id, kind: 'drop' as const, label: r.stops.length > 1 ? String(i + 1) : undefined, ...stopPos[i]! }] : [])),
  ];
  const pct = Math.max(0, Math.min(1, (end - now) / (seconds * 1000)));
  const d = r.offer?.distance;
  const restNb = db.neighborhoods.find((x) => x.id === rest?.neighborhoodId)?.name;
  const [distance, distLabel] = !d ? [restNb ?? '—', 'loja no bairro'] : /\d/.test(d) ? [d, 'até a loja'] : d === 'mesmo bairro' ? ['Seu bairro', 'loja no'] : ['Vizinho', 'bairro da loja'];
  const readyMin = r.readyAt || !r.readyInMin ? 0 : Math.max(0, r.readyInMin - Math.floor((Date.now() - r.createdAt) / 60000));
  return (
    <div className="cx-offer-bg">
      <div className="cx-offer" role="dialog" aria-label="Nova corrida">
        <div className="cx-drain"><i className={left <= 10 ? 'low' : ''} style={{ transform: `scaleX(${pct})` }} /></div>
        <LiveMap pins={pins} center={city} padding={{ top: 64, bottom: 24, left: 40, right: 40 }} className="offer" />
        <div className="cx-offer-top">
          <span className="cx-pill">{combo.withNumber ? 'Mais uma corrida' : 'Nova corrida'}</span>
          <span className={`cx-secs ${left <= 10 ? 'low' : ''}`}>{left}s</span>
        </div>

        <div className="cx-offer-pay">
          <small>Você ganha</small>
          <strong>{r.courierPay ? money(r.courierPay) : 'A definir'}</strong>
          {combo.withNumber && <div className="cx-combo"><Icon.route /> Junta com a sua corrida #{combo.withNumber} · {combo.reason}</div>}
        </div>

        <div className="cx-facts">
          <div><Icon.pin /><b>{distance}</b><small>{distLabel}</small></div>
          <div><Icon.bike /><b>{r.stops.length}</b><small>{r.stops.length > 1 ? 'entregas' : 'entrega'}</small></div>
          <div><Icon.clock /><b>{readyMin ? `${readyMin} min` : 'Agora'}</b><small>pronto</small></div>
        </div>
        {collect > 0 && <div className="cx-collect-line"><Icon.cash /> Cobrar do cliente <b>{money(collect)}</b></div>}

        <ol className="cx-timeline card">
          <li className="pick">
            <i><Icon.store /></i>
            <div><small>Retirar</small><b>{rest?.name}</b><small>{rest?.address}</small></div>
          </li>
          {r.stops.map((s, i) => {
            const n = db.neighborhoods.find((x) => x.id === s.neighborhoodId);
            return (
              <li key={s.id}>
                <i><Icon.pin /></i>
                <div>
                  <small>Entrega {r.stops.length > 1 ? i + 1 : ''}</small>
                  <b>{n?.name ?? s.address}</b>
                  <small>{s.address}</small>
                  {s.collect !== 'nada' && <em>{COLLECT_LABEL[s.collect]} {money(s.collectAmount)}</em>}
                </div>
              </li>
            );
          })}
        </ol>
        {r.notes && <p className="cx-obs">“{r.notes}”</p>}

        {!combo.ok && <p className="cx-warn">Não dá para pegar agora: {combo.reason}.</p>}
        <div className="cx-offer-actions">
          <button className="cx-btn ghost" onClick={() => onDecline('recusou')} aria-label="Recusar"><Icon.x /></button>
          <button className="cx-btn green" disabled={!combo.ok} onClick={onAccept}>Aceitar corrida</button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Corrida em andamento

function Trip({ db, courier, courierName, trips, onProblem }: { db: DB; courier: Courier; courierName: string; trips: DeliveryRequest[]; onProblem: (r: DeliveryRequest, s: Stop) => void }) {
  const [sel, setSel] = useState(trips[0].id);
  const r = trips.find((x) => x.id === sel) ?? trips[0];
  const rest = db.restaurants.find((x) => x.id === r.restaurantId);
  const pickup = r.status === 'aceita';
  const next = r.stops.find((s) => !stopDone(s));
  const doneCount = r.stops.filter(stopDone).length;
  const city = (addr: string, nb?: string) => fullAddress(db, addr, nb);
  const target = pickup ? city(rest?.address ?? '', rest?.neighborhoodId) : next ? city(next.address, next.neighborhoodId) : '';
  const phone = pickup ? rest?.phone : next?.customerPhone;
  const nb = next && db.neighborhoods.find((x) => x.id === next.neighborhoodId);
  const current = pickup ? 0 : 1 + doneCount;
  const pending = r.stops.filter((s) => !stopDone(s));
  // mapa: eu, a loja e as entregas
  const me = useMyPos(db, courier);
  const cityCenter = useCityCenter(db);
  const storePos = useStorePos(db, r.restaurantId);
  const stopPos = useStopsPos(db, r.stops);
  const tripPins: Pin[] = [];
  if (me) tripPins.push({ id: 'me', kind: 'me', ...me });
  if (pickup && storePos) tripPins.push({ id: 'store', kind: 'store', ...storePos });
  r.stops.forEach((s, i) => {
    const pos = stopPos[i];
    if (!pos || s.returnedAt) return;
    if (s.deliveredAt) tripPins.push({ id: s.id, kind: 'drop-done', ...pos });
    else tripPins.push({ id: s.id, kind: 'drop', label: r.stops.length > 1 ? String(i + 1) : undefined, ...pos });
  });
  const msg = pickup
    ? `Olá! Sou ${courierName}, entregador do ${db.settings.appName}. Estou indo buscar a corrida #${r.number}.`
    : `Olá${next?.customerName ? ` ${next.customerName}` : ''}! Sou ${courierName}, entregador do ${db.settings.appName}. Estou a caminho com seu pedido.`;

  return (
    <div className="cx-trip">
      <div className="cx-trip-map">
        <LiveMap key={r.id} pins={tripPins} center={cityCenter} padding={{ top: 95, bottom: 125, left: 50, right: 60 }} />
        <div className="cx-trip-top">
          {trips.length > 1 ? (
            <div className="cx-switch">
              {trips.map((t) => <button key={t.id} className={`cx-glass ${t.id === r.id ? 'on' : ''}`} onClick={() => setSel(t.id)}>#{t.number} · {db.restaurants.find((x) => x.id === t.restaurantId)?.name}</button>)}
            </div>
          ) : (
            <span className="cx-glass cx-tag">Corrida #{r.number}</span>
          )}
          <span className="cx-glass cx-tag money">{r.courierPay ? money(r.courierPay) : 'a definir'}</span>
        </div>
        <div className="cx-fabs">
          <a className="cx-fab waze" href={wazeLink(target)} target="_blank" rel="noreferrer" aria-label="Abrir no Waze"><Icon.waze /></a>
          <a className="cx-fab main" href={gmapsNavLink(target)} target="_blank" rel="noreferrer"><Icon.nav /> Navegar</a>
        </div>
      </div>

      <div className="cx-trip-sheet">
        <div className="cx-steps">
          {[rest?.name ?? 'Retirada', ...r.stops.map((_, i) => `Entrega ${i + 1}`)].map((l, i) => (
            <i key={i} className={i < current ? 'done' : i === current ? 'now' : ''} title={l} />
          ))}
        </div>
        <small className="cx-kicker">{pickup ? (r.arrivedAt ? 'Você chegou · retire os pedidos' : 'Retirar em') : `Entrega ${doneCount + 1} de ${r.stops.length}`}</small>
        <h2>{pickup ? rest?.name : next?.address}</h2>
        <p className="cx-sub">{pickup ? rest?.address : [nb?.name, next?.reference].filter(Boolean).join(' · ')}</p>
        {!pickup && next && (next.customerName || next.orderCode) && (
          <p className="cx-meta"><Icon.user /> {next.customerName || 'Cliente'}{next.orderCode && <span> · {PLATFORM_LABEL[next.platform]} #{next.orderCode}</span>}</p>
        )}
        {pickup && <div className={`cx-ready ${r.readyAt ? 'fin' : ''}`}><Icon.clock /> {r.readyAt ? `Pedido pronto desde ${time(r.readyAt)}` : r.readyInMin ? `Fica pronto por volta de ${time(r.createdAt + r.readyInMin * 60000)}` : 'Pedido pronto para retirar'}</div>}

        <div className="cx-quick">
          {phone && <a href={waLink(phone, msg)} target="_blank" rel="noreferrer"><i className="green"><Icon.chat /></i><span>Mensagem</span></a>}
          {phone && <a href={`tel:${phone}`}><i><Icon.phone /></i><span>Ligar</span></a>}
          {!pickup && next && <button onClick={() => onProblem(r, next)}><i className="warn"><Icon.alert /></i><span>Problema</span></button>}
          {!pickup && pending.length > 1 && (
            <a href={routeLink(city(rest?.address ?? '', rest?.neighborhoodId), pending.map((s) => city(s.address, s.neighborhoodId)))} target="_blank" rel="noreferrer"><i><Icon.route /></i><span>Rota toda</span></a>
          )}
        </div>

        {!pickup && next && next.collect !== 'nada' && (
          <section className="cx-collect">
            <i><Icon.cash /></i>
            <div>
              <small>{COLLECT_LABEL[next.collect]}</small>
              <strong>{money(next.collectAmount)}</strong>
              {next.collect === 'dinheiro' && next.changeFor ? <span>Troco para {money(next.changeFor)} · leve <b>{money(next.changeFor - next.collectAmount)}</b></span> : null}
            </div>
          </section>
        )}
        {!pickup && next?.problem && (
          <section className="cx-problem">
            <Icon.alert /> <div><b>{PROBLEM_LABEL[next.problem.reason]}</b>{next.problem.note && <small>{next.problem.note}</small>}</div>
          </section>
        )}
        {r.notes && <p className="cx-obs">“{r.notes}”</p>}

        <div className="cx-section">
          <h3>Rota · {1 + r.stops.length} paradas</h3>
          <ol className="cx-timeline card compact">
            <li className={`pick ${pickup ? 'now' : 'fin'}`}><i>{pickup ? <Icon.store /> : <Icon.check />}</i><div><b>{rest?.name}</b><small>{rest?.address}</small></div></li>
            {r.stops.map((s) => {
              const n = db.neighborhoods.find((x) => x.id === s.neighborhoodId);
              const state = s.deliveredAt ? 'fin' : s.returnedAt ? 'ret' : !pickup && s.id === next?.id ? 'now' : '';
              return (
                <li key={s.id} className={state}>
                  <i>{s.deliveredAt ? <Icon.check /> : s.returnedAt ? <Icon.back /> : <Icon.pin />}</i>
                  <div>
                    <b>{s.address}</b>
                    <small>{n?.name}{s.deliveredAt && ` · entregue ${time(s.deliveredAt)}`}{s.returnedAt && ' · devolvido'}{s.collect !== 'nada' && !stopDone(s) && ` · cobrar ${money(s.collectAmount)}`}</small>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="cx-secondary">
          {pickup && <button onClick={() => { if (confirm('Desistir desta corrida? Ela volta para os outros entregadores.')) setStatus(r.id, 'aguardando', 'entregador', `${courierName} desistiu`); }}>Desistir da corrida</button>}
          {!pickup && next?.problem && <button className="red" onClick={() => { if (confirm('Confirmar que devolveu este pedido ao restaurante?')) returnStop(r.id, next.id); }}><Icon.back /> Devolvi ao restaurante</button>}
        </div>
      </div>

      <div className="cx-dock">
        {pickup && !r.arrivedAt && <Swipe key="arr" label="Cheguei no restaurante" onConfirm={() => markArrived(r.id)} />}
        {pickup && r.arrivedAt && <Swipe key="pick" label="Peguei os pedidos" onConfirm={() => setStatus(r.id, 'coletada', 'entregador')} />}
        {!pickup && next && (
          <Swipe key={next.id} tone="green" label={next.collect !== 'nada' ? `Entregue · recebi ${money(next.collectAmount)}` : 'Pedido entregue'} onConfirm={() => deliverStop(r.id, next.id)} />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Ocorrência

function ProblemSheet({ db, r, s, courierName, onClose }: { db: DB; r: DeliveryRequest; s: Stop; courierName: string; onClose: () => void }) {
  const [reason, setReason] = useState<ProblemReason>(s.problem?.reason ?? 'cliente_ausente');
  const [note, setNote] = useState(s.problem?.note ?? '');
  const rest = db.restaurants.find((x) => x.id === r.restaurantId);
  const msg = `Corrida #${r.number} — ${s.address}: ${PROBLEM_LABEL[reason]}${note ? ` (${note})` : ''}. ${courierName}, ${db.settings.appName}.`;
  return (
    <div className="cx-offer-bg" onClick={onClose}>
      <div className="cx-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="cx-sheet-head"><h3>O que aconteceu?</h3><button className="cx-x" onClick={onClose} aria-label="Fechar"><Icon.x /></button></div>
        <p className="cx-muted">{s.address}</p>
        <div className="cx-reasons">
          {(Object.keys(PROBLEM_LABEL) as ProblemReason[]).map((k) => (
            <button key={k} className={k === reason ? 'on' : ''} onClick={() => setReason(k)}>{PROBLEM_LABEL[k]}{k === reason && <Icon.check />}</button>
          ))}
        </div>
        <textarea className="cx-input" rows={2} placeholder="Detalhes (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="cx-btn hot" onClick={() => { reportProblem(r.id, s.id, reason, note.trim()); onClose(); }}>Avisar o Rap10 e o restaurante</button>
        <div className="cx-row-btns">
          {rest?.phone && <a className="cx-btn outline" href={waLink(rest.phone, msg)} target="_blank" rel="noreferrer"><Icon.chat /> Restaurante</a>}
          {db.settings.ownerWhatsapp && <a className="cx-btn outline" href={waLink(db.settings.ownerWhatsapp, msg)} target="_blank" rel="noreferrer"><Icon.chat /> Rap10</a>}
        </div>
        {s.problem && <button className="cx-link" onClick={() => { reportProblem(r.id, s.id, undefined); onClose(); }}>O problema foi resolvido</button>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Corridas (histórico)

function History({ db, courierId }: { db: DB; courierId: string }) {
  const list = db.requests.filter((r) => r.courierId === courierId && (r.status === 'entregue' || r.status === 'cancelada')).slice(0, 100);
  return (
    <div className="cx-page">
      <h1>Corridas</h1>
      {!list.length && <div className="cx-empty">Suas corridas concluídas aparecem aqui.</div>}
      {list.map((r) => {
        const rest = db.restaurants.find((x) => x.id === r.restaurantId);
        return (
          <div key={r.id} className="cx-row static">
            <div className={`cx-row-ic ${r.status === 'cancelada' ? 'off' : ''}`}>{r.status === 'cancelada' ? <Icon.x /> : <Icon.check />}</div>
            <div className="cx-row-main">
              <b>{rest?.name}</b>
              <small>{dateTime(r.createdAt)} · {r.stops.length} entrega(s){r.rating && <> · <Icon.star /> {r.rating.stars}</>}</small>
            </div>
            <b className="cx-money">{r.status === 'cancelada' ? 'Cancelada' : r.courierPay ? money(r.courierPay) : 'a definir'}</b>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- Ganhos

function Earnings({ db, courierId }: { db: DB; courierId: string }) {
  const [period, setPeriod] = useState<'hoje' | '7d' | 'mes'>('7d');
  const rep = buildReport(db, ...periodRange(period), (r) => r.courierId === courierId);
  const bal = balances(db).couriers.find((x) => x.id === courierId);
  const paid = db.settlements.filter((x) => x.kind === 'pagamento_entregador' && x.partyId === courierId).slice(0, 10);
  const today0 = startOfDay();
  const days = Array.from({ length: 7 }, (_, i) => {
    const from = today0 - (6 - i) * DAY;
    const v = db.requests.filter((r) => r.courierId === courierId && r.status === 'entregue' && r.createdAt >= from && r.createdAt < from + DAY).reduce((s, r) => s + r.courierPay, 0);
    return { label: new Date(from).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', ''), v, today: i === 6 };
  });
  const top = Math.max(1, ...days.map((d) => d.v));
  return (
    <div className="cx-page">
      <h1>Ganhos</h1>
      <div className="cx-seg">
        {([['hoje', 'Hoje'], ['7d', '7 dias'], ['mes', 'Mês']] as const).map(([k, l]) => <button key={k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</button>)}
      </div>
      <section className="cx-earn lg">
        <small>Total no período</small>
        <strong>{money(rep.courierPay)}</strong>
        <div className="cx-earn-row"><span><b>{rep.stops}</b> entregas</span><span><b>{rep.done}</b> corridas</span></div>
      </section>
      <section className="cx-chart">
        {days.map((d) => (
          <div key={d.label} className={d.today ? 'today' : ''}>
            <span className="v">{d.v ? money(d.v).replace('R$', '').trim() : ''}</span>
            <i style={{ height: `${Math.max(4, (d.v / top) * 100)}%` }} />
            <small>{d.label}</small>
          </div>
        ))}
      </section>
      <div className="cx-grid">
        <div className="cx-tile"><small>A receber do Rap10</small><b>{money(Math.max(0, bal?.balance ?? 0))}</b></div>
        <div className="cx-tile"><small>Dinheiro em mãos</small><b>{money(rep.cash)}</b><em>repassar {collectedDest(db.settings)}</em></div>
      </div>
      {paid.length > 0 && (
        <section className="cx-section">
          <h3>Pagamentos recebidos</h3>
          {paid.map((x) => (
            <div className="cx-row static" key={x.id}>
              <div className="cx-row-ic green"><Icon.wallet /></div>
              <div className="cx-row-main"><b>{money(x.amount)}</b><small>{new Date(x.at).toLocaleDateString('pt-BR')}{x.note && ` · ${x.note}`}</small></div>
            </div>
          ))}
        </section>
      )}
      <section className="cx-section">
        <h3>Corridas do período</h3>
        {db.requests.filter((r) => r.courierId === courierId && r.status === 'entregue' && r.createdAt >= periodRange(period)[0]).slice(0, 30).map((r) => (
          <div className="cx-row static" key={r.id}>
            <div className="cx-row-ic"><Icon.bike /></div>
            <div className="cx-row-main"><b>{db.restaurants.find((x) => x.id === r.restaurantId)?.name}</b><small>{dateTime(r.createdAt)} · {r.stops.length} entrega(s){cashToCollect(r.stops) ? ` · 💵 ${money(cashToCollect(r.stops))}` : ''}</small></div>
            <b className="cx-money">{r.courierPay ? money(r.courierPay) : '—'}</b>
          </div>
        ))}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Perfil

function Profile({ db, courierId, onExit, exitLabel }: { db: DB; courierId: string; onExit: () => void; exitLabel: string }) {
  const c = db.couriers.find((x) => x.id === courierId)!;
  const rating = courierRating(db, courierId);
  const total = db.requests.filter((r) => r.courierId === courierId && r.status === 'entregue').reduce((s, r) => s + r.stops.length, 0);
  const comments = db.requests.filter((r) => r.courierId === courierId && r.rating?.comment).slice(0, 5);
  return (
    <div className="cx-page">
      <section className="cx-profile">
        <div className="cx-avatar xl">{c.name.slice(0, 1)}</div>
        <h1>{c.name}</h1>
        <p>{VEHICLE_LABEL[c.vehicle]}{c.plate && ` · ${c.plate}`}</p>
        <div className="cx-grid three">
          <div className="cx-tile"><small>Avaliação</small><b>{rating.count ? <><Icon.star /> {rating.avg.toFixed(1)}</> : '—'}</b></div>
          <div className="cx-tile"><small>Entregas</small><b>{total}</b></div>
          <div className="cx-tile"><small>Avaliações</small><b>{rating.count}</b></div>
        </div>
      </section>
      {comments.length > 0 && (
        <section className="cx-section">
          <h3>O que os restaurantes disseram</h3>
          {comments.map((r) => <p className="cx-obs" key={r.id}>“{r.rating!.comment}” — {db.restaurants.find((x) => x.id === r.restaurantId)?.name}</p>)}
        </section>
      )}
      <section className="cx-section">
        {db.settings.ownerWhatsapp && (
          <a className="cx-row" href={waLink(db.settings.ownerWhatsapp)} target="_blank" rel="noreferrer">
            <div className="cx-row-ic green"><Icon.chat /></div><div className="cx-row-main"><b>Falar com o Rap10</b><small>Suporte pelo WhatsApp</small></div><Icon.chevron />
          </a>
        )}
        <button className="cx-row" onClick={onExit}>
          <div className="cx-row-ic"><Icon.logout /></div><div className="cx-row-main"><b>{exitLabel}</b><small>Seus dados continuam salvos</small></div><Icon.chevron />
        </button>
      </section>
      <p className="cx-muted center">{db.settings.appName} · Entregador</p>
    </div>
  );
}
