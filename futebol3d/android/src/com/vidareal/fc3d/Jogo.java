package com.vidareal.fc3d;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;

/** Abre o jogo em tela cheia, servindo os arquivos de dentro do APK: funciona sem internet. */
public class Jogo extends Activity {
  private static final String HOST = "jogo.vidareal";
  private WebView web;

  @SuppressLint("SetJavaScriptEnabled")
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if (Build.VERSION.SDK_INT >= 28) getWindow().getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
    abrir();
  }

  private void abrir() {
    web = new WebView(this);
    web.setBackgroundColor(0xFF0C1A12);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setTextZoom(100);
    s.setMediaPlaybackRequiresUserGesture(false);
    s.setUserAgentString(s.getUserAgentString() + " VidaRealApp");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return arquivo(r.getUrl()); }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
      @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { v.destroy(); abrir(); return true; }
    });
    setContentView(web);
    telaCheia();
    web.loadUrl("https://" + HOST + "/index.html");
  }

  private WebResourceResponse arquivo(Uri u) {
    Map<String, String> h = new HashMap<>();
    h.put("Cache-Control", "no-store");
    String p = u.getPath() == null ? "" : u.getPath().substring(1);
    try {
      if (!HOST.equals(u.getHost()) || p.contains("..")) throw new IOException();
      return new WebResourceResponse(tipo(p), p.matches(".*\\.(html|js|json|css)$") ? "utf-8" : null, 200, "OK", h, getAssets().open("jogo/" + p));
    } catch (IOException e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
    }
  }

  private static String tipo(String p) {
    if (p.endsWith(".html")) return "text/html";
    if (p.endsWith(".js")) return "text/javascript";
    if (p.endsWith(".json")) return "application/json";
    if (p.endsWith(".webp")) return "image/webp";
    if (p.endsWith(".woff2")) return "font/woff2";
    return "application/octet-stream";
  }

  @SuppressWarnings("deprecation")
  private void telaCheia() {
    if (Build.VERSION.SDK_INT >= 30) {
      getWindow().setDecorFitsSystemWindows(false);
      WindowInsetsController c = getWindow().getDecorView().getWindowInsetsController();
      if (c != null) { c.hide(WindowInsets.Type.systemBars()); c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); }
    } else {
      getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
  }

  @Override public void onWindowFocusChanged(boolean foco) { super.onWindowFocusChanged(foco); if (foco) telaCheia(); }
  @Override protected void onPause() { super.onPause(); web.onPause(); }
  @Override protected void onResume() { super.onResume(); web.onResume(); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

  /** voltar: abre a pausa; já no menu, sai do jogo */
  @SuppressWarnings("deprecation")
  @Override public void onBackPressed() {
    web.evaluateJavascript("(()=>{const J=window.__jogo,m=document.querySelector('#menu');if(!J||!m.hidden)return 1;J.abrirMenu(true);return 0})()", r -> { if (!"0".equals(r)) finish(); });
  }
}
