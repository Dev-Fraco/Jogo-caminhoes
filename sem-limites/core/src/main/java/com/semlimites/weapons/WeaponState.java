package com.semlimites.weapons;

/** Estado de uma arma em uso: pente, reserva, cadência e recarga. Não sabe nada de tela nem de física. */
public final class WeaponState {
    private final WeaponSpec spec;
    private int magazine;
    private int reserve;
    private float cooldownS;
    private boolean reloading;
    private float reloadLeftS;

    public WeaponState(WeaponSpec spec) {
        this.spec = spec;
        this.magazine = spec.magazine;
        this.reserve = spec.reserve;
    }

    public WeaponSpec spec() { return spec; }
    public int magazine() { return magazine; }
    public int reserve() { return reserve; }
    public boolean isReloading() { return reloading; }

    /** Tenta atirar. Devolve true se o tiro saiu. */
    public boolean tryFire() {
        if (reloading || cooldownS > 0f || magazine == 0) return false;
        magazine--;
        cooldownS = spec.fireIntervalS;
        return true;
    }

    /** Começa a recarga. Devolve false se não há o que recarregar ou não há reserva. */
    public boolean startReload() {
        if (reloading || magazine == spec.magazine || reserve == 0) return false;
        reloading = true;
        reloadLeftS = spec.reloadS;
        return true;
    }

    public void update(float dt) {
        cooldownS = Math.max(0f, cooldownS - dt);
        if (reloading) {
            reloadLeftS -= dt;
            if (reloadLeftS <= 0f) finishReload();
        }
    }

    private void finishReload() {
        int need = spec.magazine - magazine;
        int take = Math.min(need, reserve);
        magazine += take;
        reserve -= take;
        reloading = false;
        reloadLeftS = 0f;
    }
}
