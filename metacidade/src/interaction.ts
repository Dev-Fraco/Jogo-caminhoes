import * as THREE from 'three';
import { CITY } from './config';
import { blockRectAt, fmtBRL, lotAt, type CityLayout, type Lot } from './city/layout';
import type { CityMeshes } from './city/buildCity';
import { Buildings, fitsInLot, pieceObject, PIECES, specOf } from './market/builder';
import { MarketError, mockCharge, validateAddress, type MarketApi } from './market/api';
import { fmtCents, type Address, type LotState, type Piece, type Product, type ProductShape } from './market/types';
import { Panel3D, type PanelButton, type PanelContent } from './ui/panel3d';
import { openForm, toast } from './ui/modal';
import { drawMap, mapToWorld } from './ui/mapDraw';
import type { Action, Hand, Player, Ray } from './player';

type Hit =
  | { kind: 'panel'; panel: Panel3D; uv: THREE.Vector2; dist: number }
  | { kind: 'piece'; obj: THREE.Object3D; point: THREE.Vector3; normal: THREE.Vector3; dist: number; lotId: string; pieceId: string }
  | { kind: 'ground'; point: THREE.Vector3; lot: Lot | null; dist: number };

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
  private productIdx = 0;
  private rot = 0;
  private deleting = false;
  private busy = false;
  private myLotCycle = 0;

  constructor(private scene: THREE.Scene, private layout: CityLayout, private city: CityMeshes, private player: Player,
    private api: MarketApi, private buildings: Buildings) {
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
      if (l.mega) { (this.city.megaSurface.material as THREE.MeshLambertMaterial).color = color; continue; }
      const i = this.city.lotIndex.get(l.id)!;
      this.city.lotMesh.setColorAt(i, color);
      const si = this.city.signIndex.get(l.id)!;
      for (const s of this.city.signs) s.setMatrixAt(si, st ? zero : this.city.signMatrices[si]);
    }
    this.city.lotMesh.instanceColor!.needsUpdate = true;
    for (const s of this.city.signs) s.instanceMatrix.needsUpdate = true;
    for (const st of states.values()) this.buildings.render(st);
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
    if (!lot || this.panel.visible) { this.highlight.visible = false; this.hoverLabel.visible = false; return; }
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
      if (a === 'select') this.select(hand);
      else if (a === 'menu') this.panel.visible ? this.panel.hide() : this.openMap();
      else if (a === 'back') this.panel.hide();
      else if (a === 'rotate') { if (this.mode === 'build') { this.rot = (this.rot + 1) % 4; this.drawPalette(); } else this.panel.hide(); }
      else if (a === 'delete') { if (this.mode === 'build') { this.deleting = !this.deleting; this.drawPalette(); } }
      else if (a === 'exitBuild') this.exitBuild();
      else if (a.startsWith('slot') && this.mode === 'build') {
        const n = Number(a.slice(4));
        if (n < PIECES.length) { this.pieceIdx = n; this.deleting = false; }
        else this.productIdx = (this.productIdx + 1) % PRODUCT_TEMPLATES.length;
        this.drawPalette();
      }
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
    if (h?.kind === 'piece') {
      const st = this.api.lots().get(h.lotId);
      const piece = st?.pieces.find((p) => p.id === h.pieceId);
      if (st && piece?.product) return this.openProduct(st.lotId, piece.id);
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
    const st = this.api.lots().get(lot.id);
    const me = this.api.me();
    const size = `${lot.w.toFixed(1)} m x ${lot.d.toFixed(1)} m (${Math.round(lot.w * lot.d).toLocaleString('pt-BR')} m²)`;
    if (!st) {
      return this.show({
        title: lot.mega ? 'LOTE CENTRAL' : `Terreno ${lot.label}`, subtitle: 'À venda',
        lines: [size, `Preço: ${fmtBRL(lot.price)}`, 'Quem compra recebe o painel de construção:', 'casa, loja, galpão, vitrine… do jeito que quiser.'],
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
      title: st.storeName, subtitle: `${lot.label} · seu terreno`,
      lines: [size, `${st.pieces.length} peça(s) construída(s) · ${products} produto(s)`, `${orders.length} pedido(s), ${pending} a despachar`,
        st.webhookUrl ? `Integração: ${st.webhookUrl}` : 'Integração com seu sistema: não configurada'],
      buttons: [
        { label: 'Construir', color: '#2e7d32', onClick: () => this.enterBuild(lot) },
        { label: `Pedidos (${orders.length})`, onClick: () => this.openOrders(lot) },
        { label: this.player.xr ? 'Dados da loja (no PC)' : 'Dados da loja', disabled: this.player.xr, onClick: () => this.editStore(lot) },
        this.close,
      ],
    });
  }

  private confirmBuyLot(lot: Lot) {
    this.show({
      title: 'Confirmar compra', subtitle: lot.mega ? 'LOTE CENTRAL' : `Terreno ${lot.label}`,
      lines: [`Valor: ${fmtBRL(lot.price)}`, 'Pagamento: Pix ou cartão.', 'PROTÓTIPO: o pagamento é simulado,', 'nenhum dinheiro real é cobrado.'],
      buttons: [{ label: `Pagar ${fmtBRL(lot.price)}`, color: '#2e7d32', onClick: () => this.doBuyLot(lot) }, { label: 'Cancelar', color: '#546e7a', onClick: () => this.openLot(lot) }],
    });
  }

  private async doBuyLot(lot: Lot) {
    this.busy = true;
    this.show({ title: 'Processando pagamento…', lines: ['Aguarde a confirmação.'] });
    try {
      const token = await mockCharge(Math.round(lot.price * 100), `Terreno ${lot.label}`);
      this.api.buyLot(lot.id, Math.round(lot.price * 100), token);
      this.refreshLots();
      this.show({
        title: 'O terreno é seu!', subtitle: lot.mega ? 'LOTE CENTRAL' : lot.label,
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
        { label: 'Lote Central', onClick: () => { const m = this.layout.mega; this.goTo(m.cx, m.z1 + 8, 0); this.panel.hide(); } },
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

  enterBuild(lot: Lot) {
    this.mode = 'build';
    this.buildLot = lot;
    this.deleting = false;
    this.panel.hide();
    // Paleta: na mão esquerda no VR; no canto da tela no PC (atalhos de teclado).
    const left = this.player.controllers.find((c) => c.hand === 'left');
    if (this.player.xr && left) {
      left.obj.add(this.palette.mesh);
      this.palette.mesh.position.set(0, 0.06, -0.2);
      this.palette.mesh.rotation.set(-Math.PI / 3, 0, 0);
    } else {
      this.player.camera.add(this.palette.mesh);
      this.palette.mesh.position.set(-0.36, -0.12, -0.6);
      this.palette.mesh.rotation.set(0, 0.35, 0);
    }
    this.drawPalette();
    toast(this.player.xr ? 'Construção: gatilho coloca, B gira, grip direito apaga, Y sai.' : 'Construção: 1-8 escolhe peça, 9 troca produto, R gira, X apagar, B sai.');
  }

  exitBuild() {
    if (this.mode !== 'build') return;
    this.mode = 'explore';
    this.palette.hide();
    this.palette.mesh.removeFromParent();
    this.setGhost(null);
    toast('Saiu do modo construção.');
  }

  private drawPalette() {
    const lot = this.buildLot!;
    const tpl = PRODUCT_TEMPLATES[this.productIdx];
    this.palette.show({
      title: `Construir ${lot.mega ? 'Lote Central' : lot.label}`,
      subtitle: this.deleting ? 'APAGAR: aponte uma peça e clique' : `Peça: ${PIECES[this.pieceIdx].label} · giro ${this.rot * 90}°`,
      lines: [`Produto novo: ${tpl.name} (${fmtCents(tpl.priceCents)})`],
      columns: 3,
      buttons: [
        ...PIECES.map((p, i) => ({ label: `${i + 1} ${p.label}`, color: i === this.pieceIdx && !this.deleting ? '#2e7d32' : '#1e88e5', onClick: () => { this.pieceIdx = i; this.deleting = false; this.drawPalette(); } })),
        { label: '9 Tipo produto', onClick: () => { this.productIdx = (this.productIdx + 1) % PRODUCT_TEMPLATES.length; this.drawPalette(); } },
        { label: 'R Girar', onClick: () => { this.rot = (this.rot + 1) % 4; this.drawPalette(); } },
        { label: this.deleting ? 'X Apagar: SIM' : 'X Apagar', color: this.deleting ? '#c62828' : '#6d4c41', onClick: () => { this.deleting = !this.deleting; this.drawPalette(); } },
        { label: 'B Sair', color: '#546e7a', onClick: () => this.exitBuild() },
      ],
    });
  }

  /** Onde a peça escolhida ficaria, a partir do que o raio acertou. */
  private placement(h: Hit | null): Piece | null {
    if (!h || h.kind === 'panel' || !this.buildLot) return null;
    const type = PIECES[this.pieceIdx].type;
    const [, , d] = specOf(type).size;
    const fine = type === 'produto' || type === 'luminaria';
    const snap = (v: number) => (fine ? Math.round(v / 0.05) * 0.05 : Math.round(v / 0.5) * 0.5);
    let x: number, y: number, z: number;
    if (h.kind === 'ground') { x = h.point.x; z = h.point.z; y = CITY.CURB; }
    else if (h.normal.y > 0.5) { x = h.point.x; z = h.point.z; y = h.point.y; }
    else if (h.normal.y < -0.5 && type === 'luminaria') { x = h.point.x; z = h.point.z; y = h.point.y - 0.1; }
    else { x = h.point.x + h.normal.x * (d / 2 + 0.01); z = h.point.z + h.normal.z * (d / 2 + 0.01); y = h.obj.position.y; }
    return { id: '', type, x: snap(x), y: Math.round(y * 100) / 100, z: snap(z), rot: this.rot };
  }

  private updateGhost(h: Hit | null) {
    if (this.mode !== 'build' || this.deleting) { this.setGhost(null); return; }
    const p = this.placement(h);
    if (!p) { this.setGhost(null); return; }
    const ok = fitsInLot(p, this.buildLot!);
    const key = `${p.type}:${this.productIdx}:${ok}`;
    if (key !== this.ghostKey) {
      this.setGhost(null);
      const tpl = PRODUCT_TEMPLATES[this.productIdx];
      const sample: Piece = { ...p, product: p.type === 'produto' ? { sku: '', name: '', priceCents: 0, stock: 0, description: '', shape: tpl.shape, color: tpl.color } : undefined };
      const g = pieceObject(sample);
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

  private buildAt(h: Hit | null) {
    const lot = this.buildLot!;
    const st = this.api.lots().get(lot.id);
    if (!st) return;
    if (this.deleting) {
      if (h?.kind === 'piece' && h.lotId === lot.id) {
        this.api.savePieces(lot.id, st.pieces.filter((p) => p.id !== h.pieceId));
        this.buildings.render(this.api.lots().get(lot.id)!);
      }
      return;
    }
    const p = this.placement(h);
    if (!p) return;
    if (!fitsInLot(p, lot)) return toast('Fora do seu terreno.');
    if (st.pieces.length >= 2000) return toast('Limite de 2000 peças por terreno no protótipo.');
    p.id = `pc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    if (p.type === 'produto') {
      const tpl = PRODUCT_TEMPLATES[this.productIdx];
      p.product = { sku: `SKU-${p.id.slice(3, 11).toUpperCase()}`, name: tpl.name, priceCents: tpl.priceCents, stock: 10, description: tpl.description, shape: tpl.shape, color: tpl.color };
    }
    const next: LotState = this.api.savePieces(lot.id, [...st.pieces, p]);
    this.buildings.render(next);
  }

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
