import * as THREE from 'three';
import { CITY } from './config';
import { blockRectAt, fmtBRL, lotAt, type CityLayout, type Lot } from './city/layout';
import type { CityMeshes } from './city/buildCity';
import { Buildings, fitsInLot, isLight, LIGHT_COLORS, pieceObject, pieceSize, PIECES, SKINNABLE, type PieceContext } from './market/builder';
import { planForLot, PLANS, PREMIUM_FROM_PRICE } from './market/plans';
import type { UserAssets } from './market/userAssets';
import { openUploadsModal } from './ui/uploadsModal';
import { MarketError, mockCharge, validateAddress, type MarketApi } from './market/api';
import { fmtCents, type Address, type LotState, type Piece, type Product, type ProductShape } from './market/types';
import { Panel3D, type PanelButton, type PanelContent } from './ui/panel3d';
import { openForm, toast } from './ui/modal';
import { drawMap, mapToWorld } from './ui/mapDraw';
import { drawAd, type Shopping } from './city/shopping';
import { AD_COLORS, AD_PANELS, ADS } from './market/ads';
import type { Ad } from './market/types';
import type { Action, Hand, Player, Ray } from './player';

type Hit =
  | { kind: 'panel'; panel: Panel3D; uv: THREE.Vector2; dist: number }
  | { kind: 'piece'; obj: THREE.Object3D; point: THREE.Vector3; normal: THREE.Vector3; dist: number; lotId: string; pieceId: string }
  | { kind: 'ground'; point: THREE.Vector3; lot: Lot | null; dist: number }
  | { kind: 'screen'; panel: number; dist: number };

/** Rascunho do anúncio sendo montado no painel. */
interface AdDraft { adId?: string; panel: number; slot: number; lotId: string; title: string; slogan: string; logoAssetId?: string; color: number }

const PRODUCT_TEMPLATES: { name: string; shape: ProductShape; color: number; priceCents: number; description: string }[] = [
  { name: 'Caixa de produto', shape: 'caixa', color: 0xff9800, priceCents: 4990, description: 'Produto em caixa.' },
  { name: 'Garrafa', shape: 'garrafa', color: 0x43a047, priceCents: 1290, description: 'Bebida 600 ml.' },
  { name: 'Bola oficial', shape: 'bola', color: 0xfafafa, priceCents: 8990, description: 'Bola tamanho 5.' },
  { name: 'Smart TV 50"', shape: 'tela', color: 0x212121, priceCents: 219900, description: 'TV 4K com Wi-Fi.' },
];

export class Interaction {
  panel = new Panel3D(1.1, 1024, 900);
  palette = new Panel3D(0.42, 1024, 1150);
  private raycaster = new THREE.Raycaster();
  private plane: THREE.Plane;
  private highlight: THREE.Mesh;
  private hoverLabel: THREE.Mesh;
  private hoverCanvas = document.createElement('canvas');
  private hoverTex: THREE.CanvasTexture;
  private hoverKey = '';
  private ghost: THREE.Object3D | null = null;
  private ghostKey = '';
  private panelAnchor = new THREE.Vector3();

  mode: 'explore' | 'build' = 'explore';
  private buildLot: Lot | null = null;
  private pieceIdx = 1;
  private itemIdx = 0;
  private skinIdx = -1;
  private scale = 1;
  private rot = 0;
  private deleting = false;
  private painting = false;
  private busy = false;
  private myLotCycle = 0;

  constructor(private scene: THREE.Scene, private layout: CityLayout, private city: CityMeshes, private player: Player,
    private api: MarketApi, private buildings: Buildings, private user: UserAssets | null = null, private shopping: Shopping | null = null) {
    this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -city.lotY);
    this.highlight = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x4fc3f7, transparent: true, opacity: 0.28, depthWrite: false }));
    this.highlight.visible = false;
    this.hoverCanvas.width = 768; this.hoverCanvas.height = 160;
    this.hoverTex = new THREE.CanvasTexture(this.hoverCanvas);
    this.hoverTex.colorSpace = THREE.SRGBColorSpace;
    this.hoverLabel = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1), new THREE.MeshBasicMaterial({ map: this.hoverTex, transparent: true, depthTest: false }));
    this.hoverLabel.renderOrder = 9;
    this.hoverLabel.visible = false;
    scene.add(this.highlight, this.hoverLabel, this.panel.mesh);
  }

  /* ------------------------------ visual dos terrenos ------------------------------ */

  refreshLots() {
    const states = this.api.lots(), me = this.api.me().id;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const l of this.layout.lots) {
      const st = states.get(l.id);
      const color = new THREE.Color(!st ? 0xffffff : st.ownerId === me ? 0xa8d8ff : 0xffd9b0);
      if (l.mega) continue; // Lote Central = Shopping (não é vendido)
      const i = this.city.lotIndex.get(l.id)!;
      this.city.lotMesh.setColorAt(i, color);
      const si = this.city.signIndex.get(l.id)!;
      for (const s of this.city.signs) s.setMatrixAt(si, st ? zero : this.city.signMatrices[si]);
    }
    this.city.lotMesh.instanceColor!.needsUpdate = true;
    for (const s of this.city.signs) s.instanceMatrix.needsUpdate = true;
    for (const st of states.values()) this.buildings.render(st);
    this.shopping?.setAds(this.api.ads());
  }

  /* ------------------------------ apontar ------------------------------ */

  private pick(ray: Ray): Hit | null {
    this.raycaster.set(ray.origin, ray.dir);
    this.raycaster.far = 300;
    for (const p of [this.palette, this.panel]) {
      const h = p.intersect(this.raycaster);
      if (h) return { kind: 'panel', panel: p, uv: h.uv, dist: h.dist };
    }
    let best: Hit | null = null;
    const near = this.raycaster.intersectObjects(this.buildings.pickables(this.player.feet), true)[0];
    if (near && near.face) {
      let root: THREE.Object3D | null = near.object;
      while (root && !root.userData.pieceId) root = root.parent;
      if (root) {
        const normal = near.face.normal.clone().transformDirection(near.object.matrixWorld);
        best = { kind: 'piece', obj: root, point: near.point, normal, dist: near.distance, lotId: root.userData.lotId, pieceId: root.userData.pieceId };
      }
    }
    if (this.shopping) {
      const sh = this.raycaster.intersectObjects(this.shopping.screenMeshes, false)[0];
      if (sh && (!best || sh.distance < best.dist)) best = { kind: 'screen', panel: sh.object.userData.panel, dist: sh.distance };
    }
    const gp = this.raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
    if (gp) {
      const dist = gp.distanceTo(ray.origin);
      if (dist < 300 && (!best || dist < best.dist)) best = { kind: 'ground', point: gp, lot: lotAt(this.layout, gp.x, gp.z), dist };
    }
    return best;
  }

  /** Chamado a cada quadro: destaque do terreno apontado, botão sob o raio, prévia da peça. */
  update() {
    const rays = this.player.rays();
    let primary: Hit | null = null;
    this.panel.setHover(null); this.palette.setHover(null);
    for (const r of rays) {
      const h = this.pick(r);
      if (r.hand !== 'mouse') this.player.setRayLength(r.hand as Hand, h ? Math.min(h.dist, 30) : 8);
      if (h?.kind === 'panel') h.panel.setHover(h.uv);
      if (r.hand === 'right' || r.hand === 'mouse' || !primary) primary = h ?? primary;
    }
    this.updateHighlight(primary);
    this.updateGhost(primary);
    // Painel some se a pessoa se afastar.
    if (this.panel.visible && this.player.feet.distanceTo(this.panelAnchor) > 6) this.panel.hide();
    if (this.hoverLabel.visible) {
      const cam = new THREE.Vector3(); this.player.camera.getWorldPosition(cam);
      this.hoverLabel.lookAt(cam);
    }
  }

  private updateHighlight(h: Hit | null) {
    const lot = h?.kind === 'ground' ? h.lot : h?.kind === 'piece' ? this.layout.lotById.get(h.lotId) ?? null : null;
    if (!lot || lot.mega || this.panel.visible) { this.highlight.visible = false; this.hoverLabel.visible = false; return; }
    this.highlight.visible = true;
    this.highlight.position.set(lot.cx, this.city.lotY + 0.02, lot.cz);
    this.highlight.scale.set(lot.w, 1, lot.d);
    const st = this.api.lots().get(lot.id);
    const mine = st?.ownerId === this.api.me().id;
    (this.highlight.material as THREE.MeshBasicMaterial).color.set(!st ? 0x76ff03 : mine ? 0x4fc3f7 : 0xff9800);
    const text = !st ? `${lot.label} · À VENDA · ${fmtBRL(lot.price)}` : `${st.storeName}${mine ? ' (seu)' : ''}`;
    if (text !== this.hoverKey) {
      this.hoverKey = text;
      const g = this.hoverCanvas.getContext('2d')!;
      g.clearRect(0, 0, 768, 160);
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.beginPath(); g.roundRect(0, 0, 768, 160, 30); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 50px sans-serif'; g.textAlign = 'center';
      let t = text; while (g.measureText(t).width > 720 && t.length > 4) t = t.slice(0, -2);
      g.fillText(t, 384, 98);
      this.hoverTex.needsUpdate = true;
    }
    this.hoverLabel.visible = true;
    const tall = lot.mega ? 22 : 4.5;
    this.hoverLabel.position.set(lot.cx, this.city.lotY + tall, lot.cz);
    this.hoverLabel.scale.setScalar(lot.mega ? 3 : 1);
  }

  /* ------------------------------ ações ------------------------------ */

  handle(actions: { a: Action; hand?: Hand }[]) {
    for (const { a, hand } of actions) {
      if (a === 'select') { this.select(hand); continue; }
      if (a === 'menu') { this.panel.visible ? this.panel.hide() : this.openMap(); continue; }
      if (a === 'back') { this.panel.hide(); continue; }
      if (a === 'exitBuild') { this.exitBuild(); continue; }
      if (this.mode !== 'build') { if (a === 'rotate') this.panel.hide(); continue; }
      if (a === 'rotate') this.rot = (this.rot + 1) % 4;
      else if (a === 'delete') { this.deleting = !this.deleting; this.painting = false; }
      else if (a === 'paint') { this.painting = !this.painting; this.deleting = false; if (this.painting && !this.skin()) toast('Escolha uma textura enviada com "Textura ▶" (ou pinte de volta com a padrão).'); }
      else if (a === 'nextItem') this.itemIdx = (this.itemIdx + 1) % Math.max(1, this.items().length);
      else if (a === 'nextSkin') { const n = this.skins().length; this.skinIdx = n ? (this.skinIdx + 2) % (n + 1) - 1 : -1; if (!n) toast('Nenhuma textura enviada ainda: use "Meus arquivos" (no PC).'); }
      else if (a === 'scaleUp') this.scale = Math.min(8, Math.round(this.scale * 1.25 * 100) / 100);
      else if (a === 'scaleDown') this.scale = Math.max(0.2, Math.round((this.scale / 1.25) * 100) / 100);
      else if (a === 'nextPiece') this.choosePiece(this.pieceIdx + 1);
      else if (a === 'prevPiece') this.choosePiece(this.pieceIdx - 1);
      else if (a.startsWith('slot')) this.choosePiece(Number(a.slice(4)));
      this.drawPalette();
    }
  }

  private select(hand?: Hand) {
    if (this.busy) return;
    const rays = this.player.rays();
    const ray = rays.find((r) => r.hand === (hand ?? 'mouse')) ?? rays[0];
    if (!ray) return;
    const h = this.pick(ray);
    if (h?.kind === 'panel') { h.panel.click(h.uv); return; }
    if (this.mode === 'build') { this.buildAt(h); return; }
    if (h?.kind === 'screen' && this.shopping) return this.openScreen(h.panel, this.shopping.showing(h.panel));
    if (h?.kind === 'piece') {
      const st = this.api.lots().get(h.lotId);
      const piece = st?.pieces.find((p) => p.id === h.pieceId);
      if (st && piece?.product) return this.openProduct(st.lotId, piece.id);
      if (st && piece?.type === 'modelo' && st.ownerId === this.api.me().id) {
        const up = st.uploads.find((u) => u.id === piece.assetId);
        return this.show({
          title: up?.name ?? 'Modelo 3D', subtitle: 'Decoração (não está à venda)', lines: ['Coloque este item à venda com preço e estoque.'],
          buttons: [{ label: 'Vender este item', color: '#2e7d32', onClick: () => {
            const pcs = st.pieces.map((p) => (p.id === piece.id ? { ...p, product: { sku: `SKU-${p.id.slice(3, 11).toUpperCase()}`, name: (up?.name ?? 'Item').replace(/\.[^.]+$/, ''), priceCents: 9990, stock: 10, description: '', shape: 'caixa' as const, color: 0 } } : p));
            this.api.savePieces(st.lotId, pcs); this.openProduct(st.lotId, piece.id);
          } }, this.close],
        });
      }
      const lot = this.layout.lotById.get(h.lotId);
      if (lot) return this.openLot(lot);
    }
    if (h?.kind === 'ground' && h.lot) return this.openLot(h.lot);
    this.panel.hide();
  }

  private show(c: PanelContent) {
    this.panel.show(c);
    this.panel.placeInFront(this.player.camera);
    this.panelAnchor.copy(this.player.feet);
  }
  private close: PanelButton = { label: 'Fechar', onClick: () => this.panel.hide(), color: '#546e7a' };

  /* ------------------------------ terrenos ------------------------------ */

  openLot(lot: Lot) {
    if (lot.mega) return this.openShopping();
    const st = this.api.lots().get(lot.id);
    const me = this.api.me();
    const size = `${lot.w.toFixed(1)} m x ${lot.d.toFixed(1)} m (${Math.round(lot.w * lot.d).toLocaleString('pt-BR')} m²)`;
    if (!st) {
      return this.show({
        title: `Terreno ${lot.label}`, subtitle: 'À venda',
        lines: [size, `Preço: ${fmtBRL(lot.price)}`, `Plano ${planForLot(lot).name}: ${planForLot(lot).features.join(', ')}.`,
          planForLot(lot).id === 'basico' ? `Lâmpadas, LED e neon: terrenos a partir de ${fmtBRL(PREMIUM_FROM_PRICE)} (Premium).` : 'Inclui iluminação completa: lâmpadas, LED e neon.'],
        buttons: [{ label: `Comprar por ${fmtBRL(lot.price)}`, color: '#2e7d32', onClick: () => this.confirmBuyLot(lot) }, this.close],
      });
    }
    const products = st.pieces.filter((p) => p.product).length;
    if (st.ownerId !== me.id) {
      return this.show({
        title: st.storeName, subtitle: `${lot.label} · dono: ${st.ownerName}`,
        lines: [size, `${products} produto(s) à venda aqui`, 'Aponte para um produto e clique para ver e comprar.'],
        buttons: [this.close],
      });
    }
    const orders = this.safe(() => this.api.ordersForLot(lot.id)) ?? [];
    const pending = orders.filter((o) => o.status !== 'entregue' && o.status !== 'cancelado').length;
    this.show({
      title: st.storeName, subtitle: `${lot.label} · seu terreno · plano ${PLANS[st.plan].name}`,
      lines: [size, `${st.pieces.length} peça(s) construída(s) · ${products} produto(s) · ${st.uploads.length} arquivo(s)`, `${orders.length} pedido(s), ${pending} a despachar`,
        st.webhookUrl ? `Integração: ${st.webhookUrl}` : 'Integração com seu sistema: não configurada'],
      buttons: [
        { label: 'Construir', color: '#2e7d32', onClick: () => this.enterBuild(lot) },
        { label: `Pedidos (${orders.length})`, onClick: () => this.openOrders(lot) },
        { label: this.player.xr ? 'Dados da loja (no PC)' : 'Dados da loja', disabled: this.player.xr, onClick: () => this.editStore(lot) },
        { label: this.player.xr ? 'Meus arquivos (no PC)' : `Meus arquivos (${st.uploads.length})`, disabled: this.player.xr || !this.user, onClick: () => { this.panel.hide(); void this.openUploads(lot); } },
        this.close,
      ],
    });
  }

  private confirmBuyLot(lot: Lot) {
    this.show({
      title: 'Confirmar compra', subtitle: `Terreno ${lot.label}`,
      lines: [`Valor: ${fmtBRL(lot.price)}`, 'Pagamento: Pix ou cartão.', 'PROTÓTIPO: o pagamento é simulado,', 'nenhum dinheiro real é cobrado.'],
      buttons: [{ label: `Pagar ${fmtBRL(lot.price)}`, color: '#2e7d32', onClick: () => this.doBuyLot(lot) }, { label: 'Cancelar', color: '#546e7a', onClick: () => this.openLot(lot) }],
    });
  }

  private async doBuyLot(lot: Lot) {
    this.busy = true;
    this.show({ title: 'Processando pagamento…', lines: ['Aguarde a confirmação.'] });
    try {
      const token = await mockCharge(Math.round(lot.price * 100), `Terreno ${lot.label}`);
      this.api.buyLot(lot.id, Math.round(lot.price * 100), token, planForLot(lot).id);
      this.refreshLots();
      this.show({
        title: 'O terreno é seu!', subtitle: lot.label,
        lines: ['Agora você pode construir sua casa, loja ou galpão', 'e colocar produtos à venda.'],
        buttons: [{ label: 'Construir agora', color: '#2e7d32', onClick: () => this.enterBuild(lot) }, this.close],
      });
    } catch (e) { this.error(e); } finally { this.busy = false; }
  }

  private async editStore(lot: Lot) {
    const st = this.api.lots().get(lot.id)!;
    const v = await openForm('Dados da loja', [
      { key: 'storeName', label: 'Nome da loja / empresa', value: st.storeName },
      { key: 'webhookUrl', label: 'Endereço de integração (onde seu sistema recebe os pedidos)', value: st.webhookUrl, placeholder: 'https://api.suaempresa.com/pedidos' },
    ]);
    if (!v) return;
    try { this.api.updateStore(lot.id, { storeName: v.storeName.trim() || st.storeName, webhookUrl: v.webhookUrl.trim() }); toast('Loja atualizada.'); }
    catch (e) { this.error(e); }
  }

  private openOrders(lot: Lot) {
    const orders = (this.safe(() => this.api.ordersForLot(lot.id)) ?? []).slice().reverse();
    const next = orders.slice().reverse().find((o) => o.status !== 'entregue' && o.status !== 'cancelado');
    const label: Record<string, string> = { pago: 'pago', enviado_ao_lojista: 'recebido', despachado: 'despachado', entregue: 'entregue', cancelado: 'cancelado' };
    this.show({
      title: 'Pedidos da loja', subtitle: orders.length ? `${orders.length} no total` : 'Nenhum pedido ainda',
      lines: orders.slice(0, 7).map((o) => `${o.productName} · ${fmtCents(o.priceCents)} · ${label[o.status]} · ${o.shipTo.city}/${o.shipTo.state}`),
      buttons: [
        { label: next ? 'Avançar próximo pedido' : 'Nada a despachar', disabled: !next, onClick: () => { if (next) { this.api.advanceOrder(next.id); this.openOrders(lot); } } },
        { label: 'Voltar', color: '#546e7a', onClick: () => this.openLot(lot) },
      ],
    });
  }

  /* ------------------------------ produtos e compra ------------------------------ */

  openProduct(lotId: string, pieceId: string) {
    const st = this.api.lots().get(lotId);
    const piece = st?.pieces.find((p) => p.id === pieceId);
    const prod = piece?.product;
    if (!st || !piece || !prod) return;
    const mine = st.ownerId === this.api.me().id;
    const lines = [`Loja: ${st.storeName}`, `Preço: ${fmtCents(prod.priceCents)}`, `Estoque: ${prod.stock}`, prod.description];
    if (!mine) {
      return this.show({
        title: prod.name, subtitle: 'Entrega no seu endereço real', lines,
        buttons: [{ label: prod.stock > 0 ? `Comprar ${fmtCents(prod.priceCents)}` : 'Esgotado', disabled: prod.stock < 1, color: '#2e7d32', onClick: () => this.startCheckout(lotId, pieceId) }, this.close],
      });
    }
    const change = (fn: (p: Product) => void) => {
      const s = this.api.lots().get(lotId)!;
      const pc = s.pieces.find((p) => p.id === pieceId)!;
      fn(pc.product!);
      this.api.savePieces(lotId, s.pieces);
      this.openProduct(lotId, pieceId);
    };
    this.show({
      title: prod.name, subtitle: 'Seu produto (só você vê estes botões)', lines, columns: 3,
      buttons: [
        { label: '− R$ 10', onClick: () => change((p) => { p.priceCents = Math.max(100, p.priceCents - 1000); }) },
        { label: '+ R$ 10', onClick: () => change((p) => { p.priceCents += 1000; }) },
        { label: '+5 estoque', onClick: () => change((p) => { p.stock += 5; }) },
        { label: this.player.xr ? 'Editar (no PC)' : 'Editar tudo', disabled: this.player.xr, onClick: () => this.editProduct(lotId, pieceId) },
        ...(piece.type === 'modelo' ? [{ label: 'Tirar da venda', color: '#6d4c41', onClick: () => {
          const s2 = this.api.lots().get(lotId)!;
          this.api.savePieces(lotId, s2.pieces.map((p) => (p.id === pieceId ? { ...p, product: undefined } : p)));
          this.panel.hide(); toast('Item virou decoração.');
        } }] : []),
        this.close,
      ],
    });
  }

  private async editProduct(lotId: string, pieceId: string) {
    const st = this.api.lots().get(lotId)!;
    const prod = st.pieces.find((p) => p.id === pieceId)!.product!;
    const v = await openForm('Editar produto', [
      { key: 'name', label: 'Nome', value: prod.name },
      { key: 'price', label: 'Preço (R$)', value: (prod.priceCents / 100).toFixed(2), type: 'number' },
      { key: 'stock', label: 'Estoque', value: String(prod.stock), type: 'number' },
      { key: 'sku', label: 'Código no seu sistema (SKU)', value: prod.sku },
      { key: 'description', label: 'Descrição', value: prod.description, type: 'textarea' },
    ]);
    if (!v) return;
    const price = Math.round(Number(v.price.replace(',', '.')) * 100), stock = Math.floor(Number(v.stock));
    if (!(price > 0) || !(stock >= 0)) return toast('Preço ou estoque inválido.');
    Object.assign(prod, { name: v.name.trim() || prod.name, priceCents: price, stock, sku: v.sku.trim() || prod.sku, description: v.description.trim() });
    this.api.savePieces(lotId, st.pieces);
    toast('Produto salvo.');
  }

  private async startCheckout(lotId: string, pieceId: string) {
    let addr = this.api.me().address;
    if (validateAddress(addr)) {
      if (this.player.xr) {
        return this.show({
          title: 'Falta o endereço de entrega', lines: ['Tire o óculos do modo VR (botão Meta), abra', '"Meu perfil e endereço" na tela inicial e volte.', 'O endereço fica salvo para as próximas compras.'],
          buttons: [this.close],
        });
      }
      addr = await askAddress(this.api);
      if (!addr) return;
    }
    const st = this.api.lots().get(lotId)!;
    const prod = st.pieces.find((p) => p.id === pieceId)!.product!;
    const a = addr!;
    this.show({
      title: 'Confirmar pedido', subtitle: `${prod.name} · ${fmtCents(prod.priceCents)}`,
      lines: [`Loja: ${st.storeName}`, `Entregar para: ${a.fullName}`, `${a.street}, ${a.number}${a.complement ? ' - ' + a.complement : ''}`, `${a.district} · ${a.city}/${a.state.toUpperCase()} · CEP ${a.cep}`, 'PROTÓTIPO: pagamento simulado.'],
      buttons: [{ label: `Pagar ${fmtCents(prod.priceCents)}`, color: '#2e7d32', onClick: () => this.doCheckout(lotId, prod.sku) }, { label: 'Cancelar', color: '#546e7a', onClick: () => this.openProduct(lotId, pieceId) }],
    });
  }

  private async doCheckout(lotId: string, sku: string) {
    this.busy = true;
    this.show({ title: 'Processando pagamento…', lines: ['Aguarde a confirmação.'] });
    try {
      const st = this.api.lots().get(lotId)!;
      const prod = st.pieces.find((p) => p.product?.sku === sku)!.product!;
      const token = await mockCharge(prod.priceCents, prod.name);
      const order = this.api.placeOrder(lotId, sku, 1, token);
      this.show({
        title: 'Pedido confirmado!', subtitle: `Nº ${order.id}`,
        lines: [`${order.productName} · ${fmtCents(order.priceCents)}`, `A loja "${order.storeName}" recebeu o pedido`, 'e vai enviar para o seu endereço.', `Entrega: ${order.shipTo.city}/${order.shipTo.state.toUpperCase()}`],
        buttons: [this.close],
      });
    } catch (e) { this.error(e); } finally { this.busy = false; }
  }

  /* ------------------------------ mapa ------------------------------ */

  openMap() {
    const me = this.api.me().id;
    const mine = [...this.api.lots().values()].filter((s) => s.ownerId === me);
    const content: PanelContent = {
      title: 'Mapa da cidade', subtitle: 'Clique no mapa para ir até lá',
      custom: {
        height: 560,
        draw: (g, x, y, w, h) => {
          const f = this.player.feet;
          drawMap(g, x, y, w, h, this.layout, this.api.lots(), me, { x: f.x, z: f.z, yaw: this.player.headYaw() });
        },
        onClick: (u, v, w, h) => {
          const p = mapToWorld(u, v, w, h);
          if (p) { this.goTo(p.x, p.z); this.panel.hide(); }
        },
      },
      columns: 3,
      buttons: [
        { label: 'Shopping', onClick: () => { const m = this.layout.mega; this.goTo(m.cx, m.z1 - 3, 0); this.panel.hide(); } },
        { label: mine.length ? `Meu terreno (${mine.length})` : 'Sem terrenos', disabled: !mine.length, onClick: () => {
          const st = mine[this.myLotCycle++ % mine.length];
          const lot = this.layout.lotById.get(st.lotId)!;
          this.goTo(lot.cx, lot.z1 + 2, 0); this.panel.hide();
        } },
        this.close,
      ],
    };
    this.show(content);
  }

  /** Teletransporte para um ponto do chão (na altura certa: rua ou calçada). */
  goTo(x: number, z: number, yaw?: number) {
    const y = blockRectAt(x, z) && this.inside(blockRectAt(x, z)!, x, z) ? CITY.CURB : 0;
    this.player.teleport(x, y + 0.2, z, yaw);
  }
  private inside(r: { x0: number; z0: number; x1: number; z1: number }, x: number, z: number) { return x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1; }

  /* ------------------------------ construção ------------------------------ */

  private lotState() { return this.buildLot ? this.api.lots().get(this.buildLot.id) ?? null : null; }
  private plan() { const s = this.lotState(); return PLANS[s?.plan ?? 'basico']; }
  private ctx(): PieceContext { const s = this.lotState(); return { uploads: s?.uploads ?? [], user: this.user, storeName: s?.storeName }; }
  /** Itens que o botão "Item ▶" percorre para a peça escolhida. */
  private items(): { label: string; value: string | number }[] {
    const t = PIECES[this.pieceIdx].type, ups = this.lotState()?.uploads ?? [];
    if (t === 'produto') return PRODUCT_TEMPLATES.map((p, i) => ({ label: `${p.name} (${fmtCents(p.priceCents)})`, value: i }));
    if (t === 'modelo') return ups.filter((u) => u.kind === 'model').map((u) => ({ label: u.name, value: u.id }));
    if (t === 'logo') return ups.filter((u) => u.kind === 'logo').map((u) => ({ label: u.name, value: u.id }));
    if (isLight(t)) return LIGHT_COLORS.map((c) => ({ label: c.name, value: c.hex }));
    return [];
  }
  private item() { const it = this.items(); return it.length ? it[this.itemIdx % it.length] : null; }
  private skins() { return (this.lotState()?.uploads ?? []).filter((u) => u.kind === 'texture'); }
  private skin() { const s = this.skins(); return this.skinIdx >= 0 && this.skinIdx < s.length ? s[this.skinIdx] : null; }

  enterBuild(lot: Lot) {
    this.mode = 'build';
    this.buildLot = lot;
    this.deleting = this.painting = false;
    this.panel.hide();
    // Paleta: na mão esquerda no VR; no canto da tela no PC (atalhos de teclado).
    const left = this.player.controllers.find((c) => c.hand === 'left');
    if (this.player.xr && left) {
      left.obj.add(this.palette.mesh);
      this.palette.mesh.position.set(0, 0.07, -0.22);
      this.palette.mesh.rotation.set(-Math.PI / 3, 0, 0);
    } else {
      this.player.camera.add(this.palette.mesh);
      this.palette.mesh.position.set(-0.36, -0.1, -0.6);
      this.palette.mesh.rotation.set(0, 0.35, 0);
    }
    this.drawPalette();
    toast(this.player.xr
      ? 'Construção: gatilho coloca/aperta botões da paleta, B gira, grip direito apaga, Y sai.'
      : 'Construção: 1-9/0 ou Q/E peça · T item/cor · F textura · P pintar · [ ] tamanho · R gira · X apagar · B sai.');
  }

  exitBuild() {
    if (this.mode !== 'build') return;
    this.mode = 'explore';
    this.palette.hide();
    this.palette.mesh.removeFromParent();
    this.setGhost(null);
    toast('Saiu do modo construção.');
  }

  private choosePiece(i: number) {
    const n = PIECES.length;
    i = ((i % n) + n) % n;
    const spec = PIECES[i];
    if (!this.plan().pieces.includes(spec.type)) { toast(`${spec.label}: só no plano Premium (terrenos a partir de ${fmtBRL(PREMIUM_FROM_PRICE)}).`); return; }
    this.pieceIdx = i; this.itemIdx = 0; this.deleting = this.painting = false;
    if (spec.type === 'modelo' && !this.items().length) toast(this.player.xr ? 'Nenhum modelo enviado. Envie pelo PC em "Meus arquivos".' : 'Nenhum modelo enviado ainda: abra o terreno e use "Meus arquivos".');
    if (spec.type === 'logo' && !this.items().length) toast('Nenhuma logo enviada ainda: use "Meus arquivos" (no PC).');
    this.drawPalette();
  }

  private drawPalette() {
    const lot = this.buildLot!, plan = this.plan();
    const spec = PIECES[this.pieceIdx], it = this.item(), sk = this.skin();
    const scalable = spec.type === 'modelo' || spec.type === 'logo' || spec.type === 'neon';
    const mode = this.deleting ? 'APAGAR: aponte uma peça e clique' : this.painting ? `PINTAR: clique numa parede/piso para aplicar "${sk?.name ?? 'padrão'}"` : `${spec.label} · giro ${this.rot * 90}°${scalable ? ` · tamanho ${Math.round(this.scale * 100)}%` : ''}`;
    this.palette.show({
      title: `${lot.label} · plano ${plan.name}`,
      subtitle: mode,
      lines: [
        `Item: ${it ? it.label : spec.type === 'modelo' || spec.type === 'logo' ? '(nenhum enviado)' : '—'}`,
        `Textura de parede/piso: ${sk ? sk.name : 'padrão'}`,
      ],
      columns: 4,
      buttons: [
        ...PIECES.map((p, i) => {
          const locked = !plan.pieces.includes(p.type);
          return { label: `${p.label}${locked ? ' ★' : ''}`, color: locked ? '#455a64' : i === this.pieceIdx && !this.deleting && !this.painting ? '#2e7d32' : '#1e88e5', onClick: () => this.choosePiece(i) };
        }),
        { label: 'Item/cor ▶', onClick: () => this.handle([{ a: 'nextItem' }]) },
        { label: 'Textura ▶', onClick: () => this.handle([{ a: 'nextSkin' }]) },
        { label: this.painting ? 'Pintar: SIM' : 'Pintar', color: this.painting ? '#ef6c00' : '#6d4c41', onClick: () => this.handle([{ a: 'paint' }]) },
        { label: 'Girar', onClick: () => this.handle([{ a: 'rotate' }]) },
        { label: 'Menor', onClick: () => this.handle([{ a: 'scaleDown' }]) },
        { label: 'Maior', onClick: () => this.handle([{ a: 'scaleUp' }]) },
        { label: this.deleting ? 'Apagar: SIM' : 'Apagar', color: this.deleting ? '#c62828' : '#6d4c41', onClick: () => this.handle([{ a: 'delete' }]) },
        { label: 'Sair', color: '#546e7a', onClick: () => this.exitBuild() },
      ],
    });
  }

  /** Onde a peça escolhida ficaria, a partir do que o raio acertou. */
  private placement(h: Hit | null): Piece | null {
    if (!h || h.kind === 'panel' || h.kind === 'screen' || !this.buildLot) return null;
    const type = PIECES[this.pieceIdx].type;
    const it = this.item();
    if ((type === 'modelo' || type === 'logo') && !it) return null;
    const base: Piece = { id: '', type, x: 0, y: 0, z: 0, rot: this.rot };
    if (type === 'modelo') { base.assetId = String(it!.value); base.scale = this.scale; }
    if (type === 'logo') { base.assetId = String(it!.value); base.scale = this.scale; }
    if (isLight(type)) base.color = Number(it?.value ?? LIGHT_COLORS[0].hex);
    if (type === 'neon') base.scale = this.scale;
    if (SKINNABLE.includes(type) && this.skin()) base.skin = this.skin()!.id;
    const [w, h0, d] = pieceSize(base, this.ctx().uploads, this.ctx().storeName);
    const fine = type === 'produto' || type === 'modelo' || type === 'logo' || isLight(type);
    const snap = (v: number) => (fine ? Math.round(v / 0.05) * 0.05 : Math.round(v / 0.5) * 0.5);
    const onWall = h.kind === 'piece' && Math.abs(h.normal.y) < 0.5;
    const wallMount = type === 'logo' || type === 'neon' || type === 'led';
    let x: number, y: number, z: number;
    if (wallMount && onWall) {
      // Presa na parede, virada para fora; o centro fica onde o raio acertou.
      const n = h.normal;
      base.rot = Math.abs(n.x) > Math.abs(n.z) ? (n.x > 0 ? 1 : 3) : (n.z > 0 ? 0 : 2);
      x = h.point.x + n.x * 0.01; z = h.point.z + n.z * 0.01; y = h.point.y - (type === 'led' ? 0 : h0 / 2);
      return { ...base, x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100, z: Math.round(z * 100) / 100 };
    }
    if (h.kind === 'ground') { x = h.point.x; z = h.point.z; y = CITY.CURB; }
    else if (h.normal.y > 0.5) { x = h.point.x; z = h.point.z; y = h.point.y; }
    else if (h.normal.y < -0.5) { x = h.point.x; z = h.point.z; y = h.point.y - h0; }
    else { x = h.point.x + h.normal.x * (d / 2 + 0.01); z = h.point.z + h.normal.z * (d / 2 + 0.01); y = h.obj.position.y; }
    // Lâmpada clicada no chão fica pendurada na altura do teto (3 m).
    if (type === 'lampada' && !(h.kind === 'piece' && h.normal.y < -0.5)) y += 3 - 0.75;
    void w;
    return { ...base, x: snap(x), y: Math.round(y * 100) / 100, z: snap(z) };
  }

  private updateGhost(h: Hit | null) {
    if (this.mode !== 'build' || this.deleting || this.painting) { this.setGhost(null); return; }
    const p = this.placement(h);
    if (!p) { this.setGhost(null); return; }
    const ok = fitsInLot(p, this.buildLot!, this.ctx().uploads, this.ctx().storeName);
    const key = `${p.type}:${p.assetId}:${p.color}:${p.scale}:${this.itemIdx}:${ok}`;
    if (key !== this.ghostKey) {
      this.setGhost(null);
      const sample: Piece = { ...p, x: 0, y: 0, z: 0, rot: 0 };
      if (p.type === 'produto') { const t = PRODUCT_TEMPLATES[Number(this.item()?.value ?? 0)]; sample.product = { sku: '', name: '', priceCents: 0, stock: 0, description: '', shape: t.shape, color: t.color }; }
      // Prévia: caixa do tamanho certo (modelos enviados) ou a própria peça, translúcida.
      const g = p.type === 'modelo'
        ? (() => { const [w, hh, d] = pieceSize(p, this.ctx().uploads); const o = new THREE.Group(); o.add(new THREE.Mesh(new THREE.BoxGeometry(w, hh, d).translate(0, hh / 2, 0))); return o; })()
        : pieceObject(sample, { ...this.ctx(), user: null });
      const gm = new THREE.MeshBasicMaterial({ color: ok ? 0x76ff03 : 0xff1744, transparent: true, opacity: 0.45, depthWrite: false });
      g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).material = gm; o.castShadow = false; } });
      this.ghost = g; this.ghostKey = key;
      this.scene.add(g);
    }
    this.ghost!.position.set(p.x, p.y, p.z);
    this.ghost!.rotation.y = p.rot * (Math.PI / 2);
  }
  private setGhost(m: THREE.Object3D | null) {
    if (this.ghost && !m) { this.scene.remove(this.ghost); this.ghost = null; this.ghostKey = ''; }
  }

  private save(lotId: string, pieces: Piece[]) {
    try { this.buildings.render(this.api.savePieces(lotId, pieces)); }
    catch (e) { toast(e instanceof MarketError ? e.message : 'Não foi possível salvar.'); }
  }

  private buildAt(h: Hit | null) {
    const lot = this.buildLot!;
    const st = this.api.lots().get(lot.id);
    if (!st) return;
    if (this.deleting) {
      if (h?.kind === 'piece' && h.lotId === lot.id) this.save(lot.id, st.pieces.filter((p) => p.id !== h.pieceId));
      return;
    }
    if (this.painting) {
      if (h?.kind !== 'piece' || h.lotId !== lot.id) return;
      const target = st.pieces.find((p) => p.id === h.pieceId);
      if (!target || !SKINNABLE.includes(target.type)) return toast('Só paredes, pisos, lajes e balcões recebem textura.');
      this.save(lot.id, st.pieces.map((p) => (p.id === target.id ? { ...p, skin: this.skin()?.id } : p)));
      return;
    }
    const p = this.placement(h);
    if (!p) return;
    if (!fitsInLot(p, lot, st.uploads, st.storeName)) return toast('Fora do seu terreno.');
    p.id = `pc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    if (p.type === 'produto') {
      const tpl = PRODUCT_TEMPLATES[Number(this.item()?.value ?? 0)];
      p.product = { sku: `SKU-${p.id.slice(3, 11).toUpperCase()}`, name: tpl.name, priceCents: tpl.priceCents, stock: 10, description: tpl.description, shape: tpl.shape, color: tpl.color };
    }
    if (p.type === 'modelo') {
      // Modelo enviado já entra como produto à venda (o dono pode tirar da venda depois).
      const up = st.uploads.find((u) => u.id === p.assetId)!;
      p.product = { sku: `SKU-${p.id.slice(3, 11).toUpperCase()}`, name: up.name.replace(/\.[^.]+$/, ''), priceCents: 9990, stock: 10, description: '', shape: 'caixa', color: 0 };
    }
    this.save(lot.id, [...st.pieces, p]);
  }

  /* ------------------------------ arquivos do dono (PC) ------------------------------ */

  async openUploads(lot: Lot) {
    await openUploadsModal(lot, this.api, this.user!, () => {
      const st = this.api.lots().get(lot.id);
      if (st) this.buildings.render(st);
    });
  }

  /* ------------------------------ shopping e anúncios ------------------------------ */

  private myLots() { const me = this.api.me().id; return [...this.api.lots().values()].filter((s) => s.ownerId === me); }

  openShopping() {
    const ads = this.api.ads(), mine = ads.filter((a) => a.ownerId === this.api.me().id);
    const total = AD_PANELS.length * ADS.SLOTS;
    const owner = this.myLots().length > 0;
    const price = ADS.PRICE_CENTS > 0 ? `${fmtCents(ADS.PRICE_CENTS)} por ${ADS.DAYS} dias` : 'grátis';
    this.show({
      title: 'Shopping MetaCidade', subtitle: 'Painéis de LED com anúncios das lojas da cidade',
      lines: [`${AD_PANELS.length} painéis × ${ADS.SLOTS} anúncios = ${total} espaços · ${total - ads.length} livres`,
        `Cada espaço: ${price}.`, 'Só quem tem terreno pode anunciar, e só a própria loja.', 'Aponte para um painel e clique para ver o anúncio.'],
      buttons: [
        { label: `Meus anúncios (${mine.length})`, disabled: !mine.length, onClick: () => this.openMyAds() },
        { label: owner ? 'Anunciar minha loja' : 'Anunciar (só donos de terreno)', disabled: !owner, color: '#7b1fa2', onClick: () => this.openPanelSlots(this.nearestPanel()) },
        this.close,
      ],
    });
  }

  /** Painel mais perto do jogador (para "Anunciar"). */
  private nearestPanel() {
    let best = 0, bd = Infinity;
    for (const m of this.shopping?.screenMeshes ?? []) {
      const d = m.getWorldPosition(new THREE.Vector3()).distanceToSquared(this.player.feet);
      if (d < bd) { bd = d; best = m.userData.panel; }
    }
    return best;
  }

  private adAt(panel: number, slot: number) {
    return this.api.ads().find((a) => a.panelId === AD_PANELS[panel].id && a.slot === slot) ?? null;
  }

  openScreen(panel: number, slot: number) {
    const ad = this.adAt(panel, slot), me = this.api.me().id;
    const where = `${AD_PANELS[panel].name} · anúncio ${slot + 1} de ${ADS.SLOTS}`;
    if (!ad) {
      const owner = this.myLots().length > 0;
      const already = this.api.ads().some((a) => a.panelId === AD_PANELS[panel].id && a.ownerId === me);
      return this.show({
        title: 'Espaço livre para anúncio', subtitle: where,
        lines: [ADS.PRICE_CENTS > 0 ? `Valor: ${fmtCents(ADS.PRICE_CENTS)} por ${ADS.DAYS} dias.` : 'Grátis.', 'Divulgue sua loja e sua marca para toda a cidade.',
          owner ? 'O anúncio leva quem clicar até o seu terreno.' : 'Só quem tem um terreno comprado pode anunciar.'],
        buttons: [
          { label: !owner ? 'Compre um terreno para anunciar' : already ? 'Você já anuncia neste painel' : 'Anunciar aqui', disabled: !owner || already, color: '#7b1fa2', onClick: () => this.newAd(panel, slot) },
          { label: `Ver os ${ADS.SLOTS} espaços`, onClick: () => this.openPanelSlots(panel) },
          this.close,
        ],
      });
    }
    const lot = this.layout.lotById.get(ad.lotId);
    const st = this.api.lots().get(ad.lotId);
    const mine = ad.ownerId === me;
    this.show({
      title: ad.title, subtitle: where,
      lines: [ad.slogan || ' ', `Loja: ${st?.storeName ?? ad.title} · terreno ${lot?.label ?? ad.lotId}`, `Anunciante: ${ad.ownerName}`,
        ...(mine ? [`Seu anúncio vale até ${new Date(ad.expiresAt).toLocaleDateString('pt-BR')}.`] : [])],
      buttons: [
        { label: 'Ir até a loja', color: '#2e7d32', disabled: !lot, onClick: () => { if (lot) { this.goToLot(lot); this.panel.hide(); } } },
        { label: `Ver os ${ADS.SLOTS} espaços`, onClick: () => this.openPanelSlots(panel) },
        ...(mine ? [
          { label: 'Editar anúncio', onClick: () => this.editAd({ adId: ad.id, panel, slot, lotId: ad.lotId, title: ad.title, slogan: ad.slogan, logoAssetId: ad.logoAssetId, color: ad.color }) },
          { label: 'Tirar anúncio', color: '#c62828', onClick: () => this.show({
            title: 'Tirar o anúncio?', lines: ['O espaço fica livre para outra loja.', 'O valor pago não é devolvido.'],
            buttons: [{ label: 'Tirar', color: '#c62828', onClick: () => { this.api.removeAd(ad.id); this.shopping?.setAds(this.api.ads()); this.openPanelSlots(panel); } }, { label: 'Voltar', color: '#546e7a', onClick: () => this.openScreen(panel, slot) }],
          }) },
        ] : []),
        this.close,
      ],
    });
  }

  /** Os 10 espaços de um painel. */
  openPanelSlots(panel: number) {
    const me = this.api.me().id, ads = this.api.ads();
    const p = AD_PANELS[panel];
    const buttons: PanelButton[] = [];
    for (let i = 0; i < ADS.SLOTS; i++) {
      const ad = ads.find((a) => a.panelId === p.id && a.slot === i);
      buttons.push({ label: `${i + 1}. ${ad ? ad.title : 'Livre'}`, color: !ad ? '#2e7d32' : ad.ownerId === me ? '#1e88e5' : '#455a64', onClick: () => this.openScreen(panel, i) });
    }
    buttons.push({ label: 'Outro painel ▶', color: '#7b1fa2', onClick: () => this.openPanelSlots((panel + 1) % AD_PANELS.length) }, this.close);
    this.show({ title: p.name, subtitle: 'Verde = livre · azul = seu · cinza = outra loja', buttons, columns: 2 });
  }

  openMyAds() {
    const me = this.api.me().id;
    const mine = this.api.ads().filter((a) => a.ownerId === me).slice(0, 10);
    this.show({
      title: 'Meus anúncios', subtitle: `${mine.length} anúncio(s) no Shopping`,
      buttons: [...mine.map((a) => ({ label: `${a.title} · ${AD_PANELS.findIndex((p) => p.id === a.panelId) + 1}/${a.slot + 1}`, onClick: () => this.openScreen(AD_PANELS.findIndex((p) => p.id === a.panelId), a.slot) })), this.close],
      columns: 2,
    });
  }

  private newAd(panel: number, slot: number) {
    const lots = this.myLots();
    if (!lots.length) return this.error(new MarketError('Só quem tem um terreno comprado pode anunciar no Shopping.'));
    const st = lots[0];
    this.editAd({ panel, slot, lotId: st.lotId, title: st.storeName.slice(0, ADS.TITLE_MAX), slogan: '', logoAssetId: st.uploads.find((u) => u.kind === 'logo')?.id, color: AD_COLORS[0] });
  }

  /** Montagem do anúncio (funciona no óculos: o texto vem do nome da loja; no PC dá para escrever). */
  private editAd(d: AdDraft) {
    const st = this.api.lots().get(d.lotId);
    const lot = this.layout.lotById.get(d.lotId);
    const logos = st?.uploads.filter((u) => u.kind === 'logo') ?? [];
    const logoName = logos.find((u) => u.id === d.logoAssetId)?.name ?? 'sem logo';
    const lots = this.myLots();
    const ad: Ad = { id: d.adId ?? 'rascunho', panelId: AD_PANELS[d.panel].id, slot: d.slot, ownerId: '', ownerName: '', lotId: d.lotId, title: d.title, slogan: d.slogan, logoAssetId: d.logoAssetId, color: d.color, paidCents: 0, paymentId: '', createdAt: '', expiresAt: '' };
    const view = this.shopping?.view(ad, d.panel, d.slot);
    const redraw = () => setTimeout(() => this.panel.redraw(), 400);
    if (d.logoAssetId && view && !view.logo) redraw();
    const price = ADS.PRICE_CENTS > 0 ? `Publicar ${fmtCents(ADS.PRICE_CENTS)}` : 'Publicar';
    this.show({
      title: d.adId ? 'Editar anúncio' : 'Novo anúncio', subtitle: `${AD_PANELS[d.panel].name} · espaço ${d.slot + 1}`,
      lines: [`Terreno: ${lot?.label ?? d.lotId} · Logo: ${logoName}`],
      custom: {
        height: 300,
        draw: (g, x, y, w, h) => {
          const hh = Math.min(h, (w * 9) / 16), ww = (hh * 16) / 9;
          if (view) drawAd(g, { ...view, ...(this.shopping?.view(ad, d.panel, d.slot) ?? {}) }, x + (w - ww) / 2, y, ww, hh);
        },
      },
      columns: 3,
      buttons: [
        { label: 'Terreno ▶', disabled: lots.length < 2, onClick: () => {
          const i = lots.findIndex((s) => s.lotId === d.lotId), n = lots[(i + 1) % lots.length];
          this.editAd({ ...d, lotId: n.lotId, title: n.storeName.slice(0, ADS.TITLE_MAX), logoAssetId: n.uploads.find((u) => u.kind === 'logo')?.id });
        } },
        { label: 'Logo ▶', disabled: !logos.length, onClick: () => {
          const ids = [undefined, ...logos.map((u) => u.id)], i = ids.indexOf(d.logoAssetId);
          this.editAd({ ...d, logoAssetId: ids[(i + 1) % ids.length] });
        } },
        { label: 'Cor ▶', onClick: () => this.editAd({ ...d, color: AD_COLORS[(AD_COLORS.indexOf(d.color) + 1) % AD_COLORS.length] }) },
        { label: this.player.xr ? 'Textos (no PC)' : 'Escrever textos', disabled: this.player.xr, onClick: () => void this.adTexts(d) },
        { label: d.adId ? 'Salvar' : price, color: '#2e7d32', onClick: () => void this.saveAd(d) },
        { label: 'Cancelar', color: '#546e7a', onClick: () => (d.adId ? this.openScreen(d.panel, d.slot) : this.openPanelSlots(d.panel)) },
      ],
    });
  }

  private async adTexts(d: AdDraft) {
    const v = await openForm('Textos do anúncio', [
      { key: 'title', label: `Nome da loja / marca (até ${ADS.TITLE_MAX} letras)`, value: d.title },
      { key: 'slogan', label: `Frase (até ${ADS.SLOGAN_MAX} letras, opcional)`, value: d.slogan, placeholder: 'Ex.: Tênis originais com entrega em todo o Brasil' },
    ]);
    if (v) this.editAd({ ...d, title: v.title.trim().slice(0, ADS.TITLE_MAX), slogan: v.slogan.trim().slice(0, ADS.SLOGAN_MAX) });
  }

  private async saveAd(d: AdDraft) {
    const input = { panelId: AD_PANELS[d.panel].id, slot: d.slot, lotId: d.lotId, title: d.title, slogan: d.slogan, logoAssetId: d.logoAssetId, color: d.color };
    if (d.adId) {
      try { this.api.updateAd(d.adId, input); this.shopping?.setAds(this.api.ads()); toast('Anúncio atualizado.'); this.openScreen(d.panel, d.slot); }
      catch (e) { this.error(e); }
      return;
    }
    this.busy = true;
    this.show({ title: 'Processando pagamento…', lines: ['Aguarde a confirmação.'] });
    try {
      const token = ADS.PRICE_CENTS > 0 ? await mockCharge(ADS.PRICE_CENTS, `Anúncio ${input.panelId}-${d.slot + 1}`) : 'gratis';
      this.api.placeAd(input, token);
      this.shopping?.setAds(this.api.ads());
      this.show({
        title: 'Anúncio publicado!', subtitle: `${AD_PANELS[d.panel].name} · espaço ${d.slot + 1}`,
        lines: [`Ele aparece a cada ${ADS.SLOTS * ADS.SECONDS} segundos, por ${ADS.SECONDS} segundos.`, `Vale por ${ADS.DAYS} dias.`, 'Quem clicar no anúncio vai até a sua loja.'],
        buttons: [{ label: 'Ver no painel', onClick: () => this.openPanelSlots(d.panel) }, this.close],
      });
    } catch (e) { this.error(e); } finally { this.busy = false; }
  }

  /** Teletransporte para a frente de um terreno, olhando para ele. */
  goToLot(lot: Lot) { this.goTo(lot.cx, lot.z1 + 2, 0); }

  /* ------------------------------ util ------------------------------ */

  private safe<T>(fn: () => T): T | null { try { return fn(); } catch { return null; } }
  private error(e: unknown) {
    const msg = e instanceof MarketError ? e.message : 'Algo deu errado. Tente de novo.';
    if (!(e instanceof MarketError)) console.error(e);
    this.show({ title: 'Não deu certo', lines: [msg], buttons: [this.close] });
  }
}

/** Formulário de endereço (fora do VR). Repete até ficar válido ou a pessoa cancelar. */
export async function askAddress(api: MarketApi): Promise<Address | null> {
  const cur = api.me().address;
  let note = 'Usado só para a loja entregar suas compras.';
  const vals: Record<string, string> = {
    name: api.me().name === 'Visitante' ? '' : api.me().name,
    fullName: cur?.fullName ?? '', cpf: cur?.cpf ?? '', cep: cur?.cep ?? '', street: cur?.street ?? '', number: cur?.number ?? '',
    complement: cur?.complement ?? '', district: cur?.district ?? '', city: cur?.city ?? '', state: cur?.state ?? '', phone: cur?.phone ?? '',
  };
  for (;;) {
    const v = await openForm('Meu perfil e endereço de entrega', [
      { key: 'name', label: 'Apelido no jogo', value: vals.name },
      { key: 'fullName', label: 'Nome completo', value: vals.fullName },
      { key: 'cpf', label: 'CPF', value: vals.cpf },
      { key: 'cep', label: 'CEP', value: vals.cep, placeholder: '00000-000' },
      { key: 'street', label: 'Rua', value: vals.street },
      { key: 'number', label: 'Número', value: vals.number },
      { key: 'complement', label: 'Complemento', value: vals.complement },
      { key: 'district', label: 'Bairro', value: vals.district },
      { key: 'city', label: 'Cidade', value: vals.city },
      { key: 'state', label: 'Estado (UF)', value: vals.state, placeholder: 'SP' },
      { key: 'phone', label: 'Telefone', value: vals.phone },
    ], 'Salvar', note);
    if (!v) return null;
    Object.assign(vals, v);
    const { name, ...rest } = v;
    const addr = { ...rest, state: rest.state.trim().toUpperCase() } as unknown as Address;
    try {
      api.saveProfile({ name: name.trim() || api.me().name, address: addr });
      toast('Endereço salvo.');
      return addr;
    } catch (e) {
      note = e instanceof Error ? `⚠ ${e.message}` : 'Dados inválidos.';
    }
  }
}
