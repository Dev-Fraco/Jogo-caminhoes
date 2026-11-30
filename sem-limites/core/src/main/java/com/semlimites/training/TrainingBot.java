package com.semlimites.training;

/**
 * Único bot da sala de treinamento. Nunca morre: a vida fica configurada como infinita, então o bot não
 * tem animação de morte e nunca sai da cena. Os acertos continuam sendo contados e o dano é registrado.
 */
public final class TrainingBot {
    /** Altura do corpo do bot (m), da sola ao topo da cabeça. */
    public static final float HEIGHT_M = 1.8f;
    /** Limite inferior da cabeça (m, medido dos pés). */
    static final float HEAD_MIN_M = 1.42f;
    /** Limite inferior do tronco (m). Abaixo dele, pernas. */
    static final float TORSO_MIN_M = 0.9f;

    public enum Region {
        HEAD(2.0f, "CABECA"), TORSO(1.0f, "TORSO"), LEGS(0.75f, "PERNAS");

        public final float multiplier;
        public final String label;

        Region(float multiplier, String label) {
            this.multiplier = multiplier;
            this.label = label;
        }
    }

    private int hits;
    private int headshots;
    private float totalDamage;
    private float lastDamage;
    private Region lastRegion;

    /** Região do corpo atingida, dada a altura do impacto medida dos pés. */
    public static Region regionAt(float heightAboveFeetM) {
        if (heightAboveFeetM >= HEAD_MIN_M) return Region.HEAD;
        if (heightAboveFeetM >= TORSO_MIN_M) return Region.TORSO;
        return Region.LEGS;
    }

    /**
     * Registra um acerto. Devolve o dano aplicado. A vida do bot não muda: o dano é contado e mostrado,
     * mas o bot continua em pé.
     */
    public float hit(float baseDamage, float heightAboveFeetM) {
        Region region = regionAt(heightAboveFeetM);
        float damage = baseDamage * region.multiplier;
        hits++;
        if (region == Region.HEAD) headshots++;
        totalDamage += damage;
        lastDamage = damage;
        lastRegion = region;
        return damage;
    }

    /** Fração da barra de vida mostrada. Sempre cheia: vida infinita. */
    public float healthFraction() {
        return 1f;
    }

    public boolean isAlive() {
        return true;
    }

    public int hits() { return hits; }
    public int headshots() { return headshots; }
    public float totalDamage() { return totalDamage; }
    public float lastDamage() { return lastDamage; }
    public Region lastRegion() { return lastRegion; }

    public void resetCounters() {
        hits = 0;
        headshots = 0;
        totalDamage = 0f;
        lastDamage = 0f;
        lastRegion = null;
    }
}
