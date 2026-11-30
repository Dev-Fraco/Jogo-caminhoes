package com.semlimites.weapons;

/** Dados de uma arma (imutáveis). Novas armas entram como novos objetos WeaponSpec, sem mudar a lógica. */
public final class WeaponSpec {
    public final String name;
    public final float damage;
    /** Intervalo mínimo entre tiros (s). */
    public final float fireIntervalS;
    public final int magazine;
    public final int reserve;
    public final float reloadS;

    public WeaponSpec(String name, float damage, float fireIntervalS, int magazine, int reserve, float reloadS) {
        if (magazine <= 0 || reserve < 0 || fireIntervalS <= 0f || reloadS <= 0f || damage <= 0f) {
            throw new IllegalArgumentException("parâmetros inválidos para " + name);
        }
        this.name = name;
        this.damage = damage;
        this.fireIntervalS = fireIntervalS;
        this.magazine = magazine;
        this.reserve = reserve;
        this.reloadS = reloadS;
    }

    /** Arma de teste da sala de treinamento (rifle de assalto genérico). */
    public static WeaponSpec trainingRifle() {
        return new WeaponSpec("RIFLE DE TREINO", 25f, 0.1f, 30, 120, 2.0f);
    }
}
