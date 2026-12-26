package com.flexonix.fotos3d;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.InputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Liga a página ao recorte nativo: recebe a foto em JPEG 1024 x 1024 e devolve o recorte, os dois em base64. */
@CapacitorPlugin(name = "Recorte")
public class RecortePlugin extends Plugin {
    private final ExecutorService line = Executors.newSingleThreadExecutor();
    private Isnet ai;

    private Isnet ready() throws Exception {
        if (ai != null) return ai;
        int[] size = new int[2];
        byte[][] part = new byte[2][];
        for (int i = 0; i < 2; i++) {
            try (InputStream in = getContext().getAssets().open("public/ia/isnet." + i + ".bin")) {
                byte[] b = new byte[in.available()];
                int at = 0, got;
                while (at < b.length && (got = in.read(b, at, b.length - at)) > 0) at += got;
                part[i] = b; size[i] = at;
            }
        }
        byte[] model = new byte[size[0] + size[1]];
        System.arraycopy(part[0], 0, model, 0, size[0]);
        System.arraycopy(part[1], 0, model, size[0], size[1]);
        // Os núcleos lentos do celular atrasam os rápidos: usa metade, entre 2 e 4
        return ai = new Isnet(model, Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors() / 2)));
    }

    /** Carrega a IA antes de a pessoa escolher a foto. */
    @PluginMethod
    public void warm(PluginCall call) {
        line.execute(() -> { try { ready(); call.resolve(); } catch (Throwable e) { call.reject(String.valueOf(e.getMessage())); } });
    }

    @PluginMethod
    public void cut(PluginCall call) {
        line.execute(() -> {
            try {
                byte[] jpeg = Base64.decode(call.getString("image", ""), Base64.DEFAULT);
                Bitmap b = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length);
                if (b == null || b.getWidth() != Isnet.N || b.getHeight() != Isnet.N) throw new IllegalArgumentException("Foto em formato inesperado.");
                int[] px = new int[Isnet.N * Isnet.N];
                b.getPixels(px, 0, Isnet.N, 0, 0, Isnet.N, Isnet.N);
                b.recycle();
                call.resolve(new JSObject().put("alpha", Base64.encodeToString(ready().run(px, Boolean.TRUE.equals(call.getBoolean("raw", false))), Base64.NO_WRAP)));
            } catch (Throwable e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    @Override
    protected void handleOnDestroy() {
        line.execute(() -> { try { if (ai != null) ai.close(); } catch (Exception ignored) { } ai = null; });
        line.shutdown();
    }
}
