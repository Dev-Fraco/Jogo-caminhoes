package com.semlimites.camera;

import com.badlogic.gdx.math.Vector3;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ThirdPersonRigTest {
    @Test
    void inclinacaoFicaNosLimites() {
        ThirdPersonRig rig = new ThirdPersonRig();
        rig.rotate(0f, 500f);
        assertEquals(ThirdPersonRig.MAX_PITCH_DEG, rig.pitchDeg(), 1e-4f);
        rig.rotate(0f, -1000f);
        assertEquals(ThirdPersonRig.MIN_PITCH_DEG, rig.pitchDeg(), 1e-4f);
    }

    @Test
    void guinadaDandoVoltaSemEstourar() {
        ThirdPersonRig rig = new ThirdPersonRig();
        rig.rotate(370f, 0f);
        assertEquals(10f, rig.yawDeg(), 1e-3f);
        rig.rotate(-30f, 0f);
        assertEquals(340f, rig.yawDeg(), 1e-3f);
    }

    @Test
    void cameraFicaAtrasDoPivoNaDistanciaConfigurada() {
        ThirdPersonRig rig = new ThirdPersonRig();
        rig.rotate(123f, 25f);
        Vector3 pivot = new Vector3(4f, 1.5f, -2f);
        Vector3 forward = rig.forward(new Vector3());
        Vector3 cam = rig.cameraPosition(pivot, new Vector3());
        assertEquals(1f, forward.len(), 1e-4f);
        assertEquals(rig.distanceM(), cam.dst(pivot), 1e-4f);
        assertTrue(new Vector3(pivot).sub(cam).dot(forward) > 0f, "a câmera olha para o pivô");
    }

    @Test
    void zoomRespeitaOsLimites() {
        ThirdPersonRig rig = new ThirdPersonRig();
        rig.zoom(-100f);
        assertEquals(ThirdPersonRig.MIN_DISTANCE_M, rig.distanceM(), 1e-4f);
        rig.zoom(100f);
        assertEquals(ThirdPersonRig.MAX_DISTANCE_M, rig.distanceM(), 1e-4f);
    }

    @Test
    void direitaEFrenteHorizontaisSaoPerpendiculares() {
        ThirdPersonRig rig = new ThirdPersonRig();
        rig.rotate(57f, 0f);
        Vector3 f = rig.forwardFlat(new Vector3());
        Vector3 r = rig.rightFlat(new Vector3());
        assertEquals(0f, f.dot(r), 1e-5f);
        assertEquals(1f, r.len(), 1e-5f);
    }
}
