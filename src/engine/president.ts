/* =====================================================================
   Presidente IA: cada clube da IA tem um plano estratégico (calculado do estado do jogo, nada é guardado no save).
   O presidente lê o porte, as finanças, a idade e a qualidade do elenco, a ambição e o momento, escolhe uma ESTRATÉGIA e ela
   ajusta como o clube compra, vende e gasta: gigantes renovam o elenco antes de envelhecer para continuarem gigantes;
   pequenos ambiciosos e bem das pernas investem forte em jovens e custo-benefício para subir; clubes em crise cortam e vendem caro.
   Tudo é determinístico e limitado: o plano muda o jeito de decidir, não dá dinheiro nem resultado de graça.
   ===================================================================== */

export type Strategy = 'hegemonia' | 'renovacao' | 'ascensao' | 'investida' | 'austeridade' | 'equilibrio';

export interface PlanInput {
  tier: 'gigante' | 'medio' | 'pequeno'; financial: 'rico' | 'saudavel' | 'apertado' | 'crise';
  moment: 'embalado' | 'estavel' | 'em-crise'; ambition: number; squadQuality: number; avgAge: number;
  /** acessos menos rebaixamentos recentes */ trajectory: number;
  /** folha salarial / receita anual (0 a 2) */ wageLoad: number;
}
export interface PlanTweaks { spendMul: number; minUpgradeAdd: number; maxAgeAdd: number; youthAdd: number; sellAdd: number; loansAdd: number }
export interface Plan { strategy: Strategy; label: string; why: string; tweaks: PlanTweaks }

const T = (o: Partial<PlanTweaks>): PlanTweaks => ({ spendMul: 1, minUpgradeAdd: 0, maxAgeAdd: 0, youthAdd: 0, sellAdd: 0, loansAdd: 0, ...o });

export function presidentPlan(i: PlanInput): Plan {
  if (i.financial === 'crise' || i.wageLoad > 1.15)
    return { strategy: 'austeridade', label: 'Austeridade', why: 'contas no vermelho: corta gastos, vende quem rende dinheiro e traz jogadores baratos', tweaks: T({ spendMul: 0.55, sellAdd: 0.2, loansAdd: 0.15, youthAdd: 0.1, minUpgradeAdd: 1 }) };
  if (i.tier === 'gigante' && (i.squadQuality < 0.45 || i.avgAge >= 28.5))
    return { strategy: 'renovacao', label: 'Renovação de elite', why: 'elenco envelhecendo ou abaixo do nível: reinveste forte em craques jovens para seguir grande', tweaks: T({ spendMul: 1.2, youthAdd: 0.3, maxAgeAdd: -3, minUpgradeAdd: -1 }) };
  if (i.tier === 'gigante')
    return { strategy: 'hegemonia', label: 'Manter a hegemonia', why: 'clube grande: mantém o topo do elenco e só troca por quem melhora de verdade', tweaks: T({ spendMul: 1.1, minUpgradeAdd: 0 }) };
  if (i.tier === 'pequeno' && i.financial !== 'apertado' && (i.ambition >= 0.55 || i.moment === 'embalado' || i.trajectory > 0))
    return { strategy: 'ascensao', label: 'Projeto de ascensão', why: 'clube pequeno com ambição e contas em dia: aposta em jovens e custo-benefício para crescer', tweaks: T({ spendMul: 1.3, youthAdd: 0.15, minUpgradeAdd: -1, maxAgeAdd: -1, sellAdd: -0.05 }) };
  if (i.financial === 'rico' && i.ambition >= 0.5)
    return { strategy: 'investida', label: 'Investida por títulos', why: 'caixa folgado e ambição alta: gasta mais para brigar lá em cima', tweaks: T({ spendMul: 1.2, minUpgradeAdd: -1 }) };
  return { strategy: 'equilibrio', label: 'Gestão equilibrada', why: 'clube estável: renova o elenco aos poucos sem arriscar o caixa', tweaks: T({}) };
}
