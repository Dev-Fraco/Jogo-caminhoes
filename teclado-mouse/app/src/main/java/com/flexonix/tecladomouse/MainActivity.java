package com.flexonix.tecladomouse;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Toast;
import java.text.Collator;
import java.util.ArrayList;
import java.util.List;
import rikka.shizuku.Shizuku;

public class MainActivity extends Activity implements Link.Listener {
    static final String SHIZUKU = "moe.shizuku.privileged.api";
    private LinearLayout steps, games;
    private boolean showAll;
    private String drawn = "";
    private final Shizuku.OnRequestPermissionResultListener onPermission = (code, result) -> refresh();
    private final Shizuku.OnBinderReceivedListener onBinder = this::refresh;
    private final Shizuku.OnBinderDeadListener onDead = this::refresh;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        steps = Ui.box(this, true);
        games = Ui.box(this, true);
        LinearLayout page = Ui.box(this, true, Ui.text(this, "Teclado e Mouse", 32, Ui.INK, true),
            Ui.text(this, "Jogue jogos de toque com teclado e mouse ligados no celular", 15, Ui.SOFT, false), steps, games);
        int p = Ui.dp(this, 20);
        page.setPadding(p, p, p, p);
        ScrollView scroll = new ScrollView(this);
        scroll.setFitsSystemWindows(true);
        scroll.addView(page);
        setContentView(scroll);
        Shizuku.addRequestPermissionResultListener(onPermission);
        Shizuku.addBinderReceivedListenerSticky(onBinder);
        Shizuku.addBinderDeadListener(onDead);
        Link.LISTENERS.add(this);
        if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
    }
    @Override protected void onDestroy() {
        Shizuku.removeRequestPermissionResultListener(onPermission);
        Shizuku.removeBinderReceivedListener(onBinder);
        Shizuku.removeBinderDeadListener(onDead);
        Link.LISTENERS.remove(this);
        super.onDestroy();
    }
    @Override protected void onResume() { super.onResume(); drawn = ""; refresh(); }
    @Override public void onChange() { refresh(); }
    @Override public void onProblem(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    private void refresh() {
        runOnUiThread(() -> {
            Link.connect(this);
            boolean overlay = Settings.canDrawOverlays(this), ready = overlay && Link.allowed();
            String state = overlay + " " + Link.shizukuRunning() + Link.allowed() + Link.devices + showAll;
            if (state.equals(drawn)) return;
            drawn = state;
            drawSteps(overlay);
            drawGames(ready);
        });
    }

    private void drawSteps(boolean overlay) {
        steps.removeAllViews();
        if (!overlay) step("Aparecer sobre os jogos", "Mostra as teclas em cima do jogo e o botão de ajustes. Ache \"Teclado e Mouse\" na lista e permita.", "Permitir",
            () -> open(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))));
        if (!Link.shizukuRunning()) {
            boolean installed = getPackageManager().getLaunchIntentForPackage(SHIZUKU) != null;
            if (!installed) step("Instalar o Shizuku", "É um app gratuito que deixa outros apps enviarem toques, sem root. Sem ele, o Android não permite usar o teclado nos jogos.", "Abrir na Play Store",
                () -> open(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + SHIZUKU))));
            else step("Iniciar o Shizuku", "Abra o Shizuku, toque em \"Pareamento\" na parte de depuração sem fio, siga os passos e depois toque em \"Iniciar\". Precisa de Android 11 ou mais novo e de Wi-Fi. O pareamento é só uma vez, mas é preciso iniciar de novo sempre que o celular for reiniciado.", "Abrir o Shizuku",
                () -> open(getPackageManager().getLaunchIntentForPackage(SHIZUKU)));
        } else if (!Link.allowed()) step("Permitir o acesso", "Toque em Permitir na janela do Shizuku.", "Permitir", () -> {
            try { Shizuku.requestPermission(2); } catch (RuntimeException e) { onProblem("Abra o Shizuku e autorize o Teclado e Mouse em \"Apps autorizados\"."); }
        });
        if (overlay && Link.allowed()) step(Link.devices, "Ligue por cabo com adaptador OTG ou por Bluetooth. No jogo, F1 liga e desliga os controles.", "Testar teclado e mouse", () -> {
            if (Ui.load(this, getPackageName()) == null) Ui.save(this, getPackageName(), Profile.shooter());
            startForegroundService(new Intent(this, OverlayService.class).putExtra("pkg", getPackageName()));
            open(new Intent(this, TestActivity.class));
        });
    }
    private void step(String title, String info, String action, Runnable run) {
        LinearLayout card = Ui.box(this, true, Ui.text(this, title, 18, Ui.INK, true), Ui.text(this, info, 14, Ui.SOFT, false));
        int p = Ui.dp(this, 16);
        card.setPadding(p, p, p, p);
        card.setBackground(Ui.shape(this, Ui.CARD, 16));
        if (action != null) card.addView(Ui.button(this, action, true, run), Ui.lp(this, -1, -2, 0, 0, 12));
        steps.addView(card, Ui.lp(this, -1, -2, 0, 0, 14));
    }

    private void drawGames(boolean ready) {
        games.removeAllViews();
        PackageManager pm = getPackageManager();
        List<ResolveInfo> apps = new ArrayList<>(), found = new ArrayList<>();
        for (ResolveInfo r : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)) {
            ApplicationInfo a = r.activityInfo.applicationInfo;
            if (a.packageName.equals(getPackageName()) || a.packageName.equals(SHIZUKU)) continue;
            boolean game = a.category == ApplicationInfo.CATEGORY_GAME || (a.flags & ApplicationInfo.FLAG_IS_GAME) != 0;
            (game || Ui.load(this, a.packageName) != null ? found : apps).add(r);
        }
        Collator order = Collator.getInstance();
        java.util.Comparator<ResolveInfo> byName = (x, y) -> order.compare(x.loadLabel(pm).toString(), y.loadLabel(pm).toString());
        found.sort(byName); apps.sort(byName);
        games.addView(Ui.text(this, "Seus jogos", 22, Ui.INK, true), Ui.lp(this, -1, -2, 0, 0, 26));
        if (found.isEmpty()) games.addView(Ui.text(this, "Nenhum jogo encontrado. Instale pela Play Store ou procure em todos os apps.", 14, Ui.SOFT, false), Ui.lp(this, -1, -2, 0, 0, 6));
        for (ResolveInfo r : found) row(pm, r, ready);
        if (showAll) for (ResolveInfo r : apps) row(pm, r, ready);
        else games.addView(Ui.button(this, "Mostrar todos os apps", false, () -> { showAll = true; refresh(); }), Ui.lp(this, -1, -2, 0, 0, 14));
    }
    private void row(PackageManager pm, ResolveInfo r, boolean ready) {
        String pkg = r.activityInfo.packageName, name = r.loadLabel(pm).toString();
        ImageView icon = new ImageView(this);
        icon.setImageDrawable(r.loadIcon(pm));
        LinearLayout row = Ui.box(this, false);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.addView(icon, Ui.lp(this, 48, 48, 0, 0, 0));
        row.addView(Ui.text(this, name, 16, Ui.INK, true), Ui.lp(this, 0, -2, 1, 14, 0));
        View play = Ui.button(this, "Jogar", true, () -> {
            if (!ready) { onProblem("Termine primeiro os passos do começo da página."); return; }
            if (Ui.load(this, pkg) == null) choose(pkg, name); else play(pkg);
        });
        row.addView(play, Ui.lp(this, -2, -2, 0, 10, 0));
        games.addView(row, Ui.lp(this, -1, -2, 0, 0, 14));
    }
    private void choose(String pkg, String name) {
        String[] kinds = {"Tiro (andar com WASD, mirar com o mouse)", "Ação ou MOBA (WASD e botões)", "Corrida infinita (setas deslizam)", "Começar do zero"};
        new AlertDialog.Builder(this).setTitle("Controles para " + name).setItems(kinds, (d, i) -> {
            Ui.save(this, pkg, i == 0 ? Profile.shooter() : i == 1 ? Profile.action() : i == 2 ? Profile.runner() : new Profile());
            play(pkg);
        }).show();
    }
    private void play(String pkg) {
        startForegroundService(new Intent(this, OverlayService.class).putExtra("pkg", pkg));
        open(getPackageManager().getLaunchIntentForPackage(pkg));
    }
    private void open(Intent i) { try { startActivity(i); } catch (ActivityNotFoundException | NullPointerException e) { onProblem("Não consegui abrir essa tela neste celular."); } }
}
