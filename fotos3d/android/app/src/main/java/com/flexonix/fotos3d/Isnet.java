package com.flexonix.fotos3d;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.Collections;

/** IA de recorte (ISNet) em código nativo, com vários núcleos. */
final class Isnet implements AutoCloseable {
    static final int N = 1024;
    private final OrtEnvironment env = OrtEnvironment.getEnvironment();
    private final OrtSession session;
    private final FloatBuffer input = ByteBuffer.allocateDirect(N * N * 3 * 4).order(ByteOrder.nativeOrder()).asFloatBuffer();

    Isnet(byte[] model, int threads) throws Exception {
        try (OrtSession.SessionOptions o = new OrtSession.SessionOptions()) {
            o.setIntraOpNumThreads(threads);
            o.setCPUArenaAllocator(false); // devolve a memória entre as fotos
            session = env.createSession(model, o);
        }
    }

    /** pixels: N x N em ARGB. Devolve quanto cada ponto pertence ao objeto, de 0 a 255. raw: a nota da IA como veio, sem esticar pela mais baixa e a mais alta. */
    synchronized byte[] run(int[] pixels, boolean raw) throws Exception {
        int n = N * N;
        for (int i = 0; i < n; i++) {
            int p = pixels[i];
            input.put(i, ((p >> 16) & 255) / 255f - 0.5f);
            input.put(n + i, ((p >> 8) & 255) / 255f - 0.5f);
            input.put(2 * n + i, (p & 255) / 255f - 0.5f);
        }
        input.rewind();
        String in = session.getInputNames().iterator().next(), out = session.getOutputNames().iterator().next();
        try (OnnxTensor x = OnnxTensor.createTensor(env, input, new long[] { 1, 3, N, N });
             OrtSession.Result r = session.run(Collections.singletonMap(in, x), Collections.singleton(out))) {
            FloatBuffer y = ((OnnxTensor) r.get(0)).getFloatBuffer();
            float lo = Float.MAX_VALUE, hi = -Float.MAX_VALUE;
            if (raw) { lo = 0; hi = 1; }
            else for (int i = 0; i < n; i++) { float v = y.get(i); lo = Math.min(lo, v); hi = Math.max(hi, v); }
            float k = hi > lo ? 255f / (hi - lo) : 0;
            byte[] a = new byte[n];
            for (int i = 0; i < n; i++) a[i] = (byte) (int) Math.max(0, Math.min(255, (y.get(i) - lo) * k));
            return a;
        }
    }

    @Override public void close() throws Exception { session.close(); }
}
