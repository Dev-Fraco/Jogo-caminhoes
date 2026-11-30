package com.semlimites.anim;

import com.semlimites.anim.AnimationStateMachine.State;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class AnimationStateMachineTest {
    private static final float DT = 1f / 60f;

    @Test
    void parado_andando_correndo() {
        AnimationStateMachine sm = new AnimationStateMachine();
        sm.update(DT, 0f, true, false, false, false, false);
        assertEquals(State.IDLE, sm.state());
        sm.update(DT, 2f, true, false, false, false, false);
        assertEquals(State.WALK, sm.state());
        sm.update(DT, 6f, true, false, false, false, false);
        assertEquals(State.RUN, sm.state());
    }

    @Test
    void agachadoEDeitado() {
        AnimationStateMachine sm = new AnimationStateMachine();
        sm.update(DT, 0f, true, false, true, false, false);
        assertEquals(State.CROUCH, sm.state());
        sm.update(DT, 2f, true, false, true, false, false);
        assertEquals(State.CROUCH_WALK, sm.state());
        sm.update(DT, 0f, true, false, false, true, false);
        assertEquals(State.PRONE, sm.state());
    }

    @Test
    void pulo_queda_e_aterrissagem() {
        AnimationStateMachine sm = new AnimationStateMachine();
        sm.update(DT, 0f, false, true, false, false, false);
        assertEquals(State.JUMP, sm.state());
        sm.update(DT, 0f, false, false, false, false, false);
        assertEquals(State.FALL, sm.state());
        sm.update(DT, 0f, true, false, false, false, false);
        assertEquals(State.LAND, sm.state());
        for (int i = 0; i < 20; i++) sm.update(DT, 0f, true, false, false, false, false);   // 0,33 s
        assertEquals(State.IDLE, sm.state(), "a aterrissagem dura 0,25 s");
    }

    @Test
    void reacaoAoAcertoSobrepoeOMovimentoPorUmTempo() {
        AnimationStateMachine sm = new AnimationStateMachine();
        sm.update(DT, 6f, true, false, false, false, true);
        assertEquals(State.HIT, sm.state());
        sm.update(DT, 6f, true, false, false, false, false);
        assertEquals(State.HIT, sm.state(), "continua na reação enquanto dura");
        for (int i = 0; i < 40; i++) sm.update(DT, 6f, true, false, false, false, false);
        assertEquals(State.RUN, sm.state(), "depois volta ao movimento");
    }
}
