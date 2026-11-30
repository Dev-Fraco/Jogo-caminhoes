package com.semlimites.anim;

/**
 * Máquina de estados da animação do personagem. Decide QUAL clipe deve tocar a partir do movimento e do
 * contexto. Os clipes e a mistura entre eles ficam na camada de renderização; aqui é só a decisão.
 */
public final class AnimationStateMachine {
    public enum State { IDLE, WALK, RUN, CROUCH, CROUCH_WALK, PRONE, JUMP, FALL, LAND, HIT }

    static final float WALK_MIN_MS = 0.2f;
    static final float RUN_MIN_MS = 4.5f;
    static final float LAND_TIME_S = 0.25f;
    static final float HIT_TIME_S = 0.35f;

    private State state = State.IDLE;
    private float timerS;

    public State state() { return state; }

    /**
     * Um quadro.
     *
     * @param speedMs velocidade horizontal (m/s)
     * @param grounded personagem apoiado no chão
     * @param rising   subindo (velocidade vertical positiva)
     * @param crouch   agachado
     * @param prone    deitado
     * @param hit      reação a acerto neste quadro
     */
    public void update(float dt, float speedMs, boolean grounded, boolean rising, boolean crouch, boolean prone, boolean hit) {
        timerS = Math.max(0f, timerS - dt);
        if (hit) {
            state = State.HIT;
            timerS = HIT_TIME_S;
            return;
        }
        if (state == State.HIT && timerS > 0f) return;
        if (!grounded) {
            state = rising ? State.JUMP : State.FALL;
            return;
        }
        if (state == State.JUMP || state == State.FALL) {
            state = State.LAND;
            timerS = LAND_TIME_S;
            return;
        }
        if (state == State.LAND && timerS > 0f) return;
        if (prone) {
            state = State.PRONE;
        } else if (crouch) {
            state = speedMs > WALK_MIN_MS ? State.CROUCH_WALK : State.CROUCH;
        } else if (speedMs > RUN_MIN_MS) {
            state = State.RUN;
        } else if (speedMs > WALK_MIN_MS) {
            state = State.WALK;
        } else {
            state = State.IDLE;
        }
    }
}
