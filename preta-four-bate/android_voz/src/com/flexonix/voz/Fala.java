package com.flexonix.voz;

import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import java.util.ArrayList;

/**
 * Ponte simples entre o Godot e o reconhecimento de voz do próprio Android.
 * Só métodos estáticos, chamados do GDScript pelo JavaClassWrapper:
 * o jogo pede pra ouvir, e depois vai perguntando o estado até ter o texto.
 */
public class Fala {
    private static SpeechRecognizer rec;
    private static Handler h;
    private static volatile String estado = "ocioso";
    private static volatile String texto = "";
    private static volatile String parcial = "";
    private static volatile int nivel = 0;

    private static Context ctx() {
        try {
            Class<?> at = Class.forName("android.app.ActivityThread");
            return (Context) at.getMethod("currentApplication").invoke(null);
        } catch (Throwable t) {
            return null;
        }
    }

    private static Handler handler() {
        if (h == null) h = new Handler(Looper.getMainLooper());
        return h;
    }

    public static boolean disponivel() {
        Context c = ctx();
        if (c == null) return false;
        try {
            return SpeechRecognizer.isRecognitionAvailable(c);
        } catch (Throwable t) {
            return false;
        }
    }

    private static boolean mudo = false;

    /**
     * Modo conversa: o reconhecimento liga e desliga toda hora, e muitos celulares
     * tocam um "bip" a cada vez. Silencia os sons de sistema/notificação enquanto
     * a conversa estiver ligada (a música e as vozes do jogo continuam).
     */
    public static String silenciar(final boolean sim) {
        final Context c = ctx();
        if (c == null || sim == mudo) return "ok";
        mudo = sim;
        handler().post(new Runnable() {
            public void run() {
                try {
                    AudioManager am = (AudioManager) c.getSystemService(Context.AUDIO_SERVICE);
                    int dir = sim ? -100 : 100; // ADJUST_MUTE / ADJUST_UNMUTE (API 23+)
                    int[] fluxos = {AudioManager.STREAM_NOTIFICATION, AudioManager.STREAM_SYSTEM};
                    for (int f : fluxos) {
                        try {
                            am.adjustStreamVolume(f, dir, 0);
                        } catch (Throwable t) {
                        }
                    }
                } catch (Throwable t) {
                }
            }
        });
        return "ok";
    }

    public static String ouvir(final String lingua) {
        return ouvirModo(lingua, false);
    }

    /** offline: prefere o reconhecimento dentro do celular (mais rápido, se o pacote existir). */
    public static String ouvirModo(final String lingua, final boolean offline) {
        final Context c = ctx();
        if (c == null) return "sem_contexto";
        estado = "iniciando";
        texto = "";
        parcial = "";
        handler().post(new Runnable() {
            public void run() {
                try {
                    if (rec == null) {
                        rec = SpeechRecognizer.createSpeechRecognizer(c);
                        rec.setRecognitionListener(new Ouvinte());
                    }
                    Intent it = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    it.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                    it.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lingua);
                    it.putExtra("android.speech.extra.LANGUAGE_PREFERENCE", lingua);
                    it.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                    it.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
                    it.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, c.getPackageName());
                    // responde logo que a pessoa para de falar
                    it.putExtra("android.speech.extras.SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS", 700L);
                    it.putExtra("android.speech.extras.SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS", 500L);
                    it.putExtra("android.speech.extras.SPEECH_INPUT_MINIMUM_LENGTH_MILLIS", 300L);
                    if (offline) it.putExtra("android.speech.extra.PREFER_OFFLINE", true);
                    rec.startListening(it);
                } catch (Throwable t) {
                    estado = "erro:" + t.getClass().getSimpleName();
                }
            }
        });
        return "ok";
    }

    public static String parar() {
        handler().post(new Runnable() {
            public void run() {
                try {
                    if (rec != null) rec.stopListening();
                } catch (Throwable t) {
                }
            }
        });
        return "ok";
    }

    public static String cancelar() {
        estado = "ocioso";
        handler().post(new Runnable() {
            public void run() {
                try {
                    if (rec != null) {
                        rec.cancel();
                        rec.destroy();
                        rec = null;
                    }
                } catch (Throwable t) {
                }
            }
        });
        return "ok";
    }

    public static String estado() {
        return estado;
    }

    /** O texto final (alternativas separadas por "|"). Ao ler, volta pra "ocioso". */
    public static String resultado() {
        String t = texto;
        texto = "";
        if (estado.equals("pronto")) estado = "ocioso";
        return t;
    }

    public static String parcial() {
        return parcial;
    }

    public static int nivel() {
        return nivel;
    }

    private static class Ouvinte implements RecognitionListener {
        public void onReadyForSpeech(Bundle b) {
            estado = "ouvindo";
        }

        public void onBeginningOfSpeech() {
            estado = "ouvindo";
        }

        public void onRmsChanged(float rms) {
            int n = (int) ((rms + 2f) * 8f);
            nivel = n < 0 ? 0 : (n > 100 ? 100 : n);
        }

        public void onBufferReceived(byte[] buffer) {
        }

        public void onEndOfSpeech() {
            estado = "processando";
            nivel = 0;
        }

        public void onError(int erro) {
            nivel = 0;
            estado = "erro:" + erro;
        }

        public void onResults(Bundle b) {
            nivel = 0;
            ArrayList<String> l = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            StringBuilder s = new StringBuilder();
            if (l != null) {
                for (int i = 0; i < l.size(); i++) {
                    if (i > 0) s.append('|');
                    s.append(l.get(i).replace('|', ' '));
                }
            }
            texto = s.toString();
            estado = texto.length() > 0 ? "pronto" : "erro:7";
        }

        public void onPartialResults(Bundle b) {
            ArrayList<String> l = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (l != null && l.size() > 0) parcial = l.get(0);
        }

        public void onEvent(int tipo, Bundle b) {
        }
    }
}
