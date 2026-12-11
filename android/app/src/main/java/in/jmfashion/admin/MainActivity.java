package in.jmfashion.admin;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.speech.RecognizerIntent;
import android.text.InputType;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

public class MainActivity extends Activity {

    private static final String DEFAULT_BASE_URL = "https://jm-fashion-gamma.vercel.app";
    private static final String PREFS_NAME = "jm_admin_prefs";
    private static final String KEY_BASE_URL = "portal_base_url";

    private static final int REQUEST_FILE_PICKER = 1001;
    private static final int REQUEST_CAMERA_PERMISSION = 1002;
    private static final int REQUEST_AUDIO_PERMISSION = 1003;
    private static final int REQUEST_SPEECH_INPUT = 1004;

    private WebView webView;
    private ProgressBar pageProgress;
    private LinearLayout offlineOverlay;
    private TextView offlineDetailText;

    private ValueCallback<Uri[]> pendingFileCallback;
    private PermissionRequest pendingPermissionRequest;
    private boolean pendingCaptureOnly;
    private Uri pendingCameraPhotoUri;
    private String activeBaseUrl = DEFAULT_BASE_URL;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        activeBaseUrl = normalizeBaseUrl(prefs.getString(KEY_BASE_URL, DEFAULT_BASE_URL));

        webView = findViewById(R.id.adminWebView);
        pageProgress = findViewById(R.id.pageProgress);
        offlineOverlay = findViewById(R.id.offlineOverlay);
        offlineDetailText = findViewById(R.id.offlineDetailText);

        Button btnStock = findViewById(R.id.btnNavStock);
        Button btnAdd = findViewById(R.id.btnNavAdd);
        Button btnReload = findViewById(R.id.btnNavReload);
        Button btnUrl = findViewById(R.id.btnNavUrl);
        Button btnRetry = findViewById(R.id.btnRetryConnection);
        Button btnOfflineUrl = findViewById(R.id.btnOfflineServerUrl);

        btnStock.setOnClickListener(v -> loadPath("/admin"));
        btnAdd.setOnClickListener(v -> loadPath("/admin/add"));
        btnReload.setOnClickListener(v -> {
            offlineOverlay.setVisibility(View.GONE);
            webView.reload();
        });
        btnUrl.setOnClickListener(v -> showServerUrlDialog());
        btnOfflineUrl.setOnClickListener(v -> showServerUrlDialog());
        btnRetry.setOnClickListener(v -> {
            offlineOverlay.setVisibility(View.GONE);
            if (webView.getUrl() == null) {
                loadPath("/admin");
            } else {
                webView.reload();
            }
        });

        configureWebView();
        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            loadPath("/admin");
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);
        settings.setMediaPlaybackRequiresUserGesture(false);

        webView.addJavascriptInterface(new VoiceJsBridge(), "JMAdminVoice");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.US) : "";
                String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.US) : "";

                if ("tel".equals(scheme) || "mailto".equals(scheme) || "whatsapp".equals(scheme) || "geo".equals(scheme)) {
                    openExternalUri(uri);
                    return true;
                }

                if (host.equals("wa.me") || host.equals("api.whatsapp.com") || host.startsWith("maps.")) {
                    openExternalUri(uri);
                    return true;
                }

                String baseHost = Uri.parse(activeBaseUrl).getHost();
                if (baseHost != null && (host.equalsIgnoreCase(baseHost) || host.endsWith(".supabase.co"))) {
                    return false;
                }

                if ("https".equals(scheme) || "http".equals(scheme)) {
                    openExternalUri(uri);
                    return true;
                }

                return false;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                offlineOverlay.setVisibility(View.GONE);
                pageProgress.setVisibility(View.VISIBLE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageProgress.setVisibility(View.GONE);
                CookieManager.getInstance().flush();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    pageProgress.setVisibility(View.GONE);
                    offlineOverlay.setVisibility(View.VISIBLE);
                    String desc = error != null && error.getDescription() != null
                            ? error.getDescription().toString()
                            : getString(R.string.offline_subtitle);
                    offlineDetailText.setText(desc + "\n(" + activeBaseUrl + ")");
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                pageProgress.setProgress(newProgress);
                if (newProgress >= 100) {
                    pageProgress.setVisibility(View.GONE);
                }
            }

            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(R.string.app_name)
                        .setMessage(message)
                        .setPositiveButton("OK", (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(R.string.app_name)
                        .setMessage(message)
                        .setPositiveButton("Yes", (d, w) -> result.confirm())
                        .setNegativeButton("Cancel", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (pendingFileCallback != null) {
                    pendingFileCallback.onReceiveValue(null);
                }
                pendingFileCallback = filePathCallback;
                pendingCaptureOnly = fileChooserParams != null && fileChooserParams.isCaptureEnabled();

                boolean hasCameraPerm = ContextCompat.checkSelfPermission(
                        MainActivity.this,
                        Manifest.permission.CAMERA
                ) == PackageManager.PERMISSION_GRANTED;

                if (pendingCaptureOnly && !hasCameraPerm) {
                    ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[]{Manifest.permission.CAMERA},
                            REQUEST_CAMERA_PERMISSION
                    );
                    return true;
                }

                launchFileChooserIntent(pendingCaptureOnly, hasCameraPerm);
                return true;
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    Uri origin = request.getOrigin();
                    String baseHost = Uri.parse(activeBaseUrl).getHost();
                    String originHost = origin != null ? origin.getHost() : null;
                    if (baseHost == null || originHost == null || !originHost.equalsIgnoreCase(baseHost)) {
                        request.deny();
                        return;
                    }

                    boolean wantsAudio = false;
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                            wantsAudio = true;
                            break;
                        }
                    }

                    if (!wantsAudio) {
                        request.deny();
                        return;
                    }

                    boolean hasAudioPerm = ContextCompat.checkSelfPermission(
                            MainActivity.this,
                            Manifest.permission.RECORD_AUDIO
                    ) == PackageManager.PERMISSION_GRANTED;

                    if (hasAudioPerm) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else {
                        if (pendingPermissionRequest != null) {
                            pendingPermissionRequest.deny();
                        }
                        pendingPermissionRequest = request;
                        ActivityCompat.requestPermissions(
                                MainActivity.this,
                                new String[]{Manifest.permission.RECORD_AUDIO},
                                REQUEST_AUDIO_PERMISSION
                        );
                    }
                });
            }
        });
    }

    private void launchFileChooserIntent(boolean captureOnly, boolean allowCamera) {
        Intent cameraIntent = allowCamera ? createCameraCaptureIntent() : null;

        if (captureOnly && cameraIntent != null) {
            try {
                startActivityForResult(cameraIntent, REQUEST_FILE_PICKER);
                return;
            } catch (Exception ignored) {
                // Fall back cleanly to gallery picker if no camera activity exists
            }
        }

        Intent galleryIntent = new Intent(Intent.ACTION_GET_CONTENT);
        galleryIntent.addCategory(Intent.CATEGORY_OPENABLE);
        galleryIntent.setType("image/*");
        galleryIntent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"image/jpeg", "image/png", "image/webp"});
        galleryIntent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);

        Intent chooser = Intent.createChooser(galleryIntent, "Select garment photo");
        if (cameraIntent != null) {
            chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cameraIntent});
        }

        try {
            startActivityForResult(chooser, REQUEST_FILE_PICKER);
        } catch (Exception e) {
            if (pendingFileCallback != null) {
                pendingFileCallback.onReceiveValue(null);
                pendingFileCallback = null;
            }
            Toast.makeText(this, "No camera or photo picker found.", Toast.LENGTH_SHORT).show();
        }
    }

    private Intent createCameraCaptureIntent() {
        Intent takePictureIntent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        if (takePictureIntent.resolveActivity(getPackageManager()) == null) {
            return null;
        }

        try {
            File photoDir = new File(getCacheDir(), "camera_photos");
            if (!photoDir.exists() && !photoDir.mkdirs()) {
                return null;
            }
            String stamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
            File imageFile = File.createTempFile("JM_" + stamp + "_", ".jpg", photoDir);
            pendingCameraPhotoUri = FileProvider.getUriForFile(
                    this,
                    getPackageName() + ".fileprovider",
                    imageFile
            );
            takePictureIntent.putExtra(MediaStore.EXTRA_OUTPUT, pendingCameraPhotoUri);
            takePictureIntent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            return takePictureIntent;
        } catch (IOException e) {
            return null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_CAMERA_PERMISSION) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (!granted) {
                Toast.makeText(this, "Camera permission declined — opening photo gallery instead.", Toast.LENGTH_SHORT).show();
            }
            if (pendingFileCallback != null) {
                launchFileChooserIntent(pendingCaptureOnly && granted, granted);
            }
        } else if (requestCode == REQUEST_AUDIO_PERMISSION) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingPermissionRequest != null) {
                if (granted) {
                    pendingPermissionRequest.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                } else {
                    pendingPermissionRequest.deny();
                }
                pendingPermissionRequest = null;
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_SPEECH_INPUT) {
            String spoken = "";
            if (resultCode == RESULT_OK && data != null) {
                ArrayList<String> matches = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                if (matches != null && !matches.isEmpty() && matches.get(0) != null) {
                    spoken = matches.get(0).trim();
                }
            }
            if (!spoken.isEmpty()) {
                String quoted = JSONObject.quote(spoken);
                webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('jm-native-voice-result', { detail: " + quoted + " }));",
                        null
                );
            } else {
                webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('jm-native-voice-error'));",
                        null
                );
            }
            return;
        }

        if (requestCode != REQUEST_FILE_PICKER) return;

        if (pendingFileCallback == null) {
            pendingCameraPhotoUri = null;
            return;
        }

        Uri[] results = null;
        if (resultCode == RESULT_OK) {
            if (data != null && (data.getData() != null || data.getClipData() != null)) {
                List<Uri> uris = new ArrayList<>();
                ClipData clipData = data.getClipData();
                if (clipData != null) {
                    for (int i = 0; i < clipData.getItemCount(); i++) {
                        Uri u = clipData.getItemAt(i).getUri();
                        if (u != null) uris.add(u);
                    }
                } else if (data.getData() != null) {
                    uris.add(data.getData());
                }
                if (!uris.isEmpty()) {
                    results = uris.toArray(new Uri[0]);
                }
            } else if (pendingCameraPhotoUri != null) {
                results = new Uri[]{pendingCameraPhotoUri};
            }
        }

        pendingFileCallback.onReceiveValue(results);
        pendingFileCallback = null;
        pendingCameraPhotoUri = null;
    }

    private void loadPath(String path) {
        offlineOverlay.setVisibility(View.GONE);
        webView.loadUrl(activeBaseUrl + path);
    }

    private void showServerUrlDialog() {
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setText(activeBaseUrl);
        input.setSingleLine(true);

        int pad = Math.round(16 * getResources().getDisplayMetrics().density);
        LinearLayout container = new LinearLayout(this);
        container.setOrientation(LinearLayout.VERTICAL);
        container.setPadding(pad, pad / 2, pad, 0);
        container.addView(input);

        new AlertDialog.Builder(this)
                .setTitle("Admin Portal URL")
                .setMessage("Default is live Vercel production. For local USB/emulator testing you can point to http://10.0.2.2:3010")
                .setView(container)
                .setPositiveButton("Load URL", (d, w) -> {
                    String entered = normalizeBaseUrl(input.getText().toString());
                    if (!entered.startsWith("https://") && !entered.startsWith("http://localhost") && !entered.startsWith("http://127.0.0.1") && !entered.startsWith("http://10.0.2.2")) {
                        Toast.makeText(this, "Enter an https:// URL (or http://10.0.2.2 / localhost for local testing).", Toast.LENGTH_LONG).show();
                        return;
                    }
                    activeBaseUrl = entered;
                    getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                            .edit()
                            .putString(KEY_BASE_URL, activeBaseUrl)
                            .apply();
                    loadPath("/admin");
                })
                .setNeutralButton("Reset live", (d, w) -> {
                    activeBaseUrl = DEFAULT_BASE_URL;
                    getSharedPreferences(PREFS_NAME, MODE_PRIVATE)
                            .edit()
                            .putString(KEY_BASE_URL, activeBaseUrl)
                            .apply();
                    loadPath("/admin");
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private String normalizeBaseUrl(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            return DEFAULT_BASE_URL;
        }
        String clean = raw.trim();
        while (clean.endsWith("/")) {
            clean = clean.substring(0, clean.length() - 1);
        }
        if (clean.endsWith("/admin")) {
            clean = clean.substring(0, clean.length() - 6);
        }
        return clean.isEmpty() ? DEFAULT_BASE_URL : clean;
    }

    private void openExternalUri(Uri uri) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            startActivity(intent);
        } catch (Exception e) {
            Toast.makeText(this, "No app installed to open this link.", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    private class VoiceJsBridge {
        @JavascriptInterface
        public boolean startVoiceRecognition() {
            runOnUiThread(() -> {
                String currentUrl = webView.getUrl();
                String baseHost = Uri.parse(activeBaseUrl).getHost();
                String currentHost = currentUrl != null ? Uri.parse(currentUrl).getHost() : null;
                if (baseHost == null || currentHost == null || !currentHost.equalsIgnoreCase(baseHost)) {
                    webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('jm-native-voice-error'));", null);
                    return;
                }

                Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-IN");
                intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Speak garment or counter command");
                try {
                    startActivityForResult(intent, REQUEST_SPEECH_INPUT);
                } catch (Exception e) {
                    webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('jm-native-voice-error'));", null);
                }
            });
            return true;
        }
    }
}
