package app.lehrertasche;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContract;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.HashMap;

/**
 * Die Lehrertasche als Android-App: eine WebView zeigt die Web-App aus den mitgelieferten Dateien.
 * Es gibt keinen Server. Anfragen ins Internet werden blockiert, damit keine Daten das Gerät verlassen.
 */
public class MainActivity extends ComponentActivity {
    static final String ACTION_OPEN_HOME = "app.lehrertasche.OPEN_HOME";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String APP_URL = "https://" + HOST + "/assets/www/index.html";

    private WebView webView;
    private WebViewAssetLoader assetLoader;

    private ActivityResultLauncher<String[]> openDoc;
    private ActivityResultLauncher<String[]> createDoc;
    private ValueCallback<Uri[]> filePathCallback;

    private String pendingId;
    private byte[] pendingBytes;

    /** Dialog "Speichern unter": Eingabe { Dateiname, MIME-Typ }, Ergebnis die Adresse der neuen Datei oder null. */
    private static final class CreateDocContract extends ActivityResultContract<String[], Uri> {
        @Override
        public Intent createIntent(Context context, String[] input) {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(input[1]);
            intent.putExtra(Intent.EXTRA_TITLE, input[0]);
            return intent;
        }

        @Override
        public Uri parseResult(int resultCode, Intent intent) {
            return resultCode == RESULT_OK && intent != null ? intent.getData() : null;
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySecure(WidgetStore.isSecure(this)); // schon vor dem ersten Bild, wenn der Code-Schutz an ist

        openDoc = registerForActivityResult(new ActivityResultContracts.OpenDocument(), uri -> {
            ValueCallback<Uri[]> cb = filePathCallback;
            filePathCallback = null;
            if (cb != null) cb.onReceiveValue(uri == null ? null : new Uri[]{uri});
        });
        createDoc = registerForActivityResult(new CreateDocContract(), this::onDocCreated);

        assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setGeolocationEnabled(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setSupportMultipleWindows(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if ("https".equals(u.getScheme()) && HOST.equals(u.getHost())) {
                    WebResourceResponse r = assetLoader.shouldInterceptRequest(u);
                    return r != null ? r : empty(404, "Not Found");
                }
                String scheme = u.getScheme();
                if ("blob".equals(scheme) || "data".equals(scheme) || "about".equals(scheme)) return null;
                return empty(403, "Blocked"); // nichts verlässt das Gerät
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                if (HOST.equals(u.getHost())) return false;
                String scheme = u.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, u)); // Links öffnen im Browser, nicht in der App
                    } catch (ActivityNotFoundException ignored) {
                        // kein Browser installiert
                    }
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    openDoc.launch(new String[]{"*/*"});
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
                return true;
            }
        });

        webView.addJavascriptInterface(new AndroidBridge(this), "KopfnotenAndroid");

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                }
            }
        });

        boolean restored = savedInstanceState != null && webView.restoreState(savedInstanceState) != null;
        if (!restored) webView.loadUrl(APP_URL);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    /** Ein Tipp aufs Widget führt zum Startmenü (die Code-Sperre der App bleibt davon unberührt). */
    private void handleIntent(Intent intent) {
        if (intent != null && ACTION_OPEN_HOME.equals(intent.getAction()) && webView != null) {
            webView.evaluateJavascript("if (location.hash !== '#/' && location.hash !== '') { location.hash = '#/'; }", null);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    // ---------------------------------------------------------------- Brücke: Speichern, Bildschirmschutz

    /** Merkt sich die Daten und öffnet den Dialog "Speichern unter". */
    void requestSave(String id, String name, String mime, byte[] bytes) {
        runOnUiThread(() -> {
            if (pendingBytes != null) {
                notifySave(id, "error"); // es läuft schon ein Speichern
                return;
            }
            pendingId = id;
            pendingBytes = bytes;
            try {
                createDoc.launch(new String[]{name, mime == null || mime.isEmpty() ? "application/octet-stream" : mime});
            } catch (RuntimeException e) {
                pendingId = null;
                pendingBytes = null;
                notifySave(id, "error");
            }
        });
    }

    private void onDocCreated(Uri uri) {
        final String id = pendingId;
        final byte[] bytes = pendingBytes;
        pendingId = null;
        pendingBytes = null;
        if (id == null || bytes == null) return;
        if (uri == null) {
            notifySave(id, "cancelled");
            return;
        }
        new Thread(() -> {
            boolean ok = true;
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                if (out == null) throw new IOException("Kein Ausgabestrom");
                out.write(bytes);
                out.flush();
            } catch (IOException | RuntimeException e) {
                ok = false;
            }
            final String status = ok ? "saved" : "error";
            runOnUiThread(() -> notifySave(id, status));
        }).start();
    }

    /** Meldet der Web-App das Ergebnis: "saved", "cancelled" oder "error". */
    void notifySave(String id, String status) {
        if (webView == null) return;
        webView.evaluateJavascript("window.__kopfSaveDone && window.__kopfSaveDone("
                + JSONObject.quote(id) + "," + JSONObject.quote(status) + ")", null);
    }

    void applySecure(boolean on) {
        if (on) getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }

    private static WebResourceResponse empty(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason, new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }
}
