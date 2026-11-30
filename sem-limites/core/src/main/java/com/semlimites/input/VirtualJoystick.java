package com.semlimites.input;

/**
 * Analógico virtual: converte o deslocamento do dedo em relação ao centro (pixels) num vetor de -1 a 1.
 * Y positivo = para cima. Zona morta evita deriva; o raio define quando o máximo é atingido.
 */
public final class VirtualJoystick {
    private final float radiusPx;
    private final float deadZone;
    private float x;
    private float y;

    /** @param deadZone fração do raio (0 a 1) ignorada no centro */
    public VirtualJoystick(float radiusPx, float deadZone) {
        if (radiusPx <= 0f || deadZone < 0f || deadZone >= 1f) throw new IllegalArgumentException();
        this.radiusPx = radiusPx;
        this.deadZone = deadZone;
    }

    public void setOffset(float dxPx, float dyPx) {
        float len = (float) Math.sqrt(dxPx * dxPx + dyPx * dyPx);
        if (len < deadZone * radiusPx || len == 0f) {
            x = 0f;
            y = 0f;
            return;
        }
        float strength = Math.min(1f, (len - deadZone * radiusPx) / ((1f - deadZone) * radiusPx));
        x = dxPx / len * strength;
        y = dyPx / len * strength;
    }

    public void reset() {
        x = 0f;
        y = 0f;
    }

    public float x() { return x; }
    public float y() { return y; }
}
