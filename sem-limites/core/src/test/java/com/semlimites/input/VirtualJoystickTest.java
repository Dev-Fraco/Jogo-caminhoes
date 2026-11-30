package com.semlimites.input;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class VirtualJoystickTest {
    @Test
    void zonaMortaZeraOMovimento() {
        VirtualJoystick j = new VirtualJoystick(100f, 0.2f);
        j.setOffset(10f, 5f);   // dentro da zona morta (20 px)
        assertEquals(0f, j.x(), 0f);
        assertEquals(0f, j.y(), 0f);
    }

    @Test
    void foraDoRaioSaturaEmUm() {
        VirtualJoystick j = new VirtualJoystick(100f, 0.2f);
        j.setOffset(300f, 0f);
        assertEquals(1f, j.x(), 1e-5f);
        assertEquals(0f, j.y(), 1e-5f);
    }

    @Test
    void intensidadeCresceAteOLimiteECimaEPositivo() {
        VirtualJoystick j = new VirtualJoystick(100f, 0.2f);
        j.setOffset(0f, 60f);   // (60-20)/(80) = 0,5
        assertEquals(0.5f, j.y(), 1e-4f);
        assertEquals(0f, j.x(), 1e-6f);
        j.reset();
        assertEquals(0f, j.y(), 0f);
    }
}
