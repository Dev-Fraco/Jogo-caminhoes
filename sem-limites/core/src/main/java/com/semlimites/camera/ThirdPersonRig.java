package com.semlimites.camera;

import com.badlogic.gdx.math.MathUtils;
import com.badlogic.gdx.math.Vector3;

/**
 * Câmera de terceira pessoa em órbita: gira em torno de um pivô (o jogador) com yaw e pitch, a uma distância.
 * Pitch positivo = olhando para baixo. O giro é separado do corpo: o jogador pode girar a câmera sem girar o
 * personagem.
 */
public final class ThirdPersonRig {
    public static final float MIN_PITCH_DEG = -40f;
    public static final float MAX_PITCH_DEG = 60f;
    public static final float MIN_DISTANCE_M = 1.5f;
    public static final float MAX_DISTANCE_M = 6f;

    private float yawDeg;
    private float pitchDeg;
    private float distanceM = 3.2f;

    public void rotate(float dYawDeg, float dPitchDeg) {
        yawDeg = wrap(yawDeg + dYawDeg);
        pitchDeg = MathUtils.clamp(pitchDeg + dPitchDeg, MIN_PITCH_DEG, MAX_PITCH_DEG);
    }

    public void zoom(float dDistanceM) {
        distanceM = MathUtils.clamp(distanceM + dDistanceM, MIN_DISTANCE_M, MAX_DISTANCE_M);
    }

    public float yawDeg() { return yawDeg; }
    public float pitchDeg() { return pitchDeg; }
    public float distanceM() { return distanceM; }

    /** Direção para onde a câmera olha (vetor unitário). */
    public Vector3 forward(Vector3 out) {
        float y = MathUtils.degreesToRadians * yawDeg;
        float p = MathUtils.degreesToRadians * pitchDeg;
        return out.set(MathUtils.sin(y) * MathUtils.cos(p), -MathUtils.sin(p), MathUtils.cos(y) * MathUtils.cos(p));
    }

    /** Horizontal à direita da câmera (para o joystick andar em relação à câmera). */
    public Vector3 rightFlat(Vector3 out) {
        float y = MathUtils.degreesToRadians * yawDeg;
        return out.set(MathUtils.cos(y), 0f, -MathUtils.sin(y));
    }

    /** Horizontal para a frente da câmera (sem inclinação). */
    public Vector3 forwardFlat(Vector3 out) {
        float y = MathUtils.degreesToRadians * yawDeg;
        return out.set(MathUtils.sin(y), 0f, MathUtils.cos(y));
    }

    /** Posição da câmera: atrás do pivô, na direção oposta à mira, a {@link #distanceM()}. */
    public Vector3 cameraPosition(Vector3 pivot, Vector3 out) {
        forward(out);
        return out.scl(-distanceM).add(pivot);
    }

    private static float wrap(float deg) {
        float d = deg % 360f;
        return d < 0f ? d + 360f : d;
    }
}
