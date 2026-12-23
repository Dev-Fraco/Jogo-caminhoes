/** Sustentação negativa e arrasto por parte do carro. Devolve forças no referencial do carro. */
export class Aero {
  constructor(car, setup, efficiency = 1) {
    this.spec = car.aero;
    this.car = car;
    // Cada clique de asa muda 1,1% da sustentação; o arrasto da asa cresce com o quadrado dela.
    const wing = (spec, clicks) => {
      const f = 1 + 0.011 * (clicks - 25);
      return { lift: spec.lift * f * efficiency, drag: spec.drag * f * f, z: spec.z };
    };
    this.front = wing(this.spec.frontWing, setup.frontWing);
    this.rear = wing(this.spec.rearWing, setup.rearWing);
    this.floorLift = this.spec.floor.lift * efficiency;
    this.height = 0.06;
    this.downforce = 0;
    this.drag = 0;
    this.frontShare = 0;
    this.out = { fx: 0, fy: 0, fz: 0, mx: 0, my: 0 };
  }

  floorFactor(height) {
    const g = this.spec.groundEffect;
    const f = Math.min(g.max, Math.max(g.min, 1 + g.gain * (g.height - height)));
    return height < g.stallHeight ? f * Math.max(0.35, height / g.stallHeight) : f;
  }

  /**
   * @param {number} vx velocidade para a esquerda
   * @param {number} vz velocidade para a frente (relativa ao ar)
   * @param {number} density massa específica do ar
   * @param {number} height altura média do assoalho (m)
   * @param {number} drs abertura do flap traseiro, 0 a 1
   */
  compute(dt, vx, vz, density, height, drs = 0) {
    const { spec, out } = this;
    // O fluxo sob o carro não responde na hora: ~50 ms.
    this.height += (height - this.height) * Math.min(1, dt / 0.05);
    const speed2 = vx * vx + vz * vz;
    const q = 0.5 * density * speed2;
    // De lado ou de ré, as asas quase não trabalham.
    const facing = speed2 > 1 ? Math.max(0.05, vz / Math.sqrt(speed2)) : 1;
    const work = q * facing * facing;
    const fw = this.front.lift * work;
    const rw = this.rear.lift * (1 - spec.drs.lift * drs) * work;
    const floor = this.floorLift * this.floorFactor(this.height) * work;
    const wingDrag = this.front.drag + this.rear.drag * (1 - spec.drs.drag * drs);
    // Parte do arrasto é o preço da sustentação do assoalho; de lado, a área exposta é maior.
    this.drag = q * (spec.bodyDrag + wingDrag + (1 - facing) * 1.4);
    this.downforce = fw + rw + floor;
    const moment = fw * this.front.z + rw * this.rear.z + floor * spec.floor.z;
    const rearArm = this.car.wheelbase * this.car.frontWeight;
    this.frontShare = this.downforce > 1 ? (moment / this.downforce + rearArm) / this.car.wheelbase : 0;
    out.fz = -Math.sign(vz) * this.drag * Math.min(1, Math.abs(vz) / Math.sqrt(speed2 + 1e-6));
    out.fx = -0.5 * density * spec.sideArea * vx * Math.abs(vx);
    out.fy = -this.downforce;
    // Momento de arfagem em torno do centro de gravidade: força para baixo na frente abaixa o bico (+X gira o bico para baixo).
    out.mx = moment + out.fz * (spec.dragHeight - this.car.cgHeight);
    // A lateral atrás do centro de gravidade (tampa do motor) ajuda a alinhar o carro com o vento.
    out.my = -out.fx * 0.35;
    return out;
  }
}
