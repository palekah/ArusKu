package com.dimas.arusku;

import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class MainActivity extends ComponentActivity {

    private WebView webView;
    private Uri cameraImageUri;
    private TextRecognizer recognizer;

    private final ActivityResultLauncher<Uri> takePictureLauncher =
            registerForActivityResult(new ActivityResultContracts.TakePicture(), success -> {
                if (Boolean.TRUE.equals(success) && cameraImageUri != null) {
                    runOcr(cameraImageUri);
                } else {
                    sendScanError("Pemindaian dibatalkan.");
                }
            });

    private final ActivityResultLauncher<String> galleryLauncher =
            registerForActivityResult(new ActivityResultContracts.GetContent(), uri -> {
                if (uri != null) {
                    runOcr(uri);
                } else {
                    sendScanError("Pemindaian dibatalkan.");
                }
            });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#05080D"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);

        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient());
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.addJavascriptInterface(new NativeBridge(), "ArusKuNative");

        setContentView(webView);
        webView.loadUrl("file:///android_asset/index.html");
    }

    public class NativeBridge {
        @JavascriptInterface
        public void scanReceipt() {
            runOnUiThread(() -> showScanSourceDialog());
        }
    }

    private void showScanSourceDialog() {
        new AlertDialog.Builder(this)
                .setTitle("Scan Struk")
                .setItems(new CharSequence[]{"Kamera", "Galeri"}, (dialog, which) -> {
                    if (which == 0) {
                        launchCamera();
                    } else {
                        galleryLauncher.launch("image/*");
                    }
                })
                .setNegativeButton("Batal", (dialog, which) -> sendScanError("Pemindaian dibatalkan."))
                .show();
    }

    private void launchCamera() {
        try {
            File dir = new File(getCacheDir(), "receipts");
            if (!dir.exists() && !dir.mkdirs()) {
                sendScanError("Tidak dapat menyiapkan kamera. Coba lagi.");
                return;
            }
            File photo = File.createTempFile("struk-", ".jpg", dir);
            cameraImageUri = FileProvider.getUriForFile(
                    this, getPackageName() + ".fileprovider", photo);
            takePictureLauncher.launch(cameraImageUri);
        } catch (IOException | RuntimeException e) {
            sendScanError("Kamera tidak tersedia. Gunakan foto dari galeri.");
        }
    }

    private void runOcr(Uri uri) {
        sendScanStatus("Membaca struk...");
        try {
            InputImage image = InputImage.fromFilePath(this, uri);
            recognizer.process(image)
                    .addOnSuccessListener(this::handleOcrText)
                    .addOnFailureListener(e ->
                            sendScanError("Struk tidak terbaca. Foto lebih dekat, terang, dan tidak miring, lalu coba lagi."));
        } catch (IOException | RuntimeException e) {
            sendScanError("Foto tidak dapat dibuka. Coba foto lain.");
        }
    }

    private void handleOcrText(Text result) {
        String raw = result.getText() == null ? "" : result.getText().trim();
        if (raw.isEmpty()) {
            sendScanError("Tidak ada teks yang terbaca. Foto lebih dekat, terang, dan tidak miring, lalu coba lagi.");
            return;
        }
        try {
            JSONObject payload = new JSONObject();
            payload.put("amount", parseTotal(raw));
            payload.put("date", parseDate(raw));
            payload.put("store", parseStore(raw));
            payload.put("rawText", raw);
            sendToWebView("window.onReceiptScanResult && window.onReceiptScanResult("
                    + JSONObject.quote(payload.toString()) + ");");
        } catch (Exception e) {
            sendScanError("Hasil struk tidak dapat diproses. Isi transaksi secara manual.");
        }
    }

    private void sendScanStatus(String message) {
        sendToWebView("window.onReceiptScanStatus && window.onReceiptScanStatus("
                + JSONObject.quote(message) + ");");
    }

    private void sendScanError(String message) {
        sendToWebView("window.onReceiptScanError && window.onReceiptScanError("
                + JSONObject.quote(message) + ");");
    }

    private void sendToWebView(String script) {
        runOnUiThread(() -> {
            if (webView != null) {
                webView.evaluateJavascript(script, null);
            }
        });
    }

    // ---------- Parsing hasil OCR ----------

    static long parseTotal(String raw) {
        String[] lines = raw.split("\\R");
        String[] priorityKeys = {
                "grand total", "total bayar", "total belanja", "total harga",
                "total pembayaran", "amount due", "total"
        };
        for (String key : priorityKeys) {
            long best = 0;
            for (String line : lines) {
                String lower = line.toLowerCase(Locale.ROOT);
                if (!lower.contains(key)) continue;
                if (lower.contains("subtotal") || lower.contains("sub total")) continue;
                if (lower.contains("kembalian") || lower.contains("change")) continue;
                if (lower.contains("diskon") || lower.contains("discount")) continue;
                for (long value : extractAmounts(line)) {
                    if (value > best) best = value;
                }
            }
            if (best > 0) return best;
        }
        long largest = 0;
        for (String line : lines) {
            String lower = line.toLowerCase(Locale.ROOT);
            if (lower.contains("kembalian") || lower.contains("tunai")
                    || lower.contains("cash") || lower.contains("telp")
                    || lower.contains("telepon") || lower.contains("phone")) {
                continue;
            }
            for (long value : extractAmounts(line)) {
                if (value > largest) largest = value;
            }
        }
        return largest;
    }

    static List<Long> extractAmounts(String line) {
        List<Long> values = new ArrayList<>();
        Pattern pattern = Pattern.compile(
                "(?i)(?:rp\\.?\\s*)?(\\d{1,3}(?:[.,]\\d{3})+(?:[.,]\\d{2})?|\\d{4,9})(?!\\d)");
        Matcher matcher = pattern.matcher(line);
        while (matcher.find()) {
            String token = matcher.group(1);
            if (token == null) continue;
            token = token.replaceAll("[.,]00$", "");
            String digits = token.replace(".", "").replace(",", "");
            try {
                long value = Long.parseLong(digits);
                if (value >= 100 && value <= 1000000000L) {
                    values.add(value);
                }
            } catch (NumberFormatException ignored) {
            }
        }
        return values;
    }

    static String parseDate(String raw) {
        Matcher iso = Pattern.compile("(20\\d{2})[-/.](\\d{1,2})[-/.](\\d{1,2})").matcher(raw);
        if (iso.find()) {
            return formatDate(iso.group(1), iso.group(2), iso.group(3));
        }
        Matcher dmy = Pattern.compile(
                "(?<!\\d)(\\d{1,2})[-/.](\\d{1,2})[-/.](20\\d{2}|\\d{2})(?!\\d)").matcher(raw);
        while (dmy.find()) {
            int day = Integer.parseInt(dmy.group(1));
            int month = Integer.parseInt(dmy.group(2));
            String year = dmy.group(3);
            if (year.length() == 2) year = "20" + year;
            if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
                return formatDate(year, dmy.group(2), dmy.group(1));
            }
        }
        String[] months = {"januari", "februari", "maret", "april", "mei", "juni",
                "juli", "agustus", "september", "oktober", "november", "desember"};
        String lower = raw.toLowerCase(Locale.ROOT);
        for (int i = 0; i < months.length; i++) {
            Matcher named = Pattern.compile(
                    "(?<!\\d)(\\d{1,2})\\s+" + months[i] + "\\s+(20\\d{2})").matcher(lower);
            if (named.find()) {
                return formatDate(named.group(2), String.valueOf(i + 1), named.group(1));
            }
        }
        return "";
    }

    private static String formatDate(String year, String month, String day) {
        return String.format(Locale.ROOT, "%04d-%02d-%02d",
                Integer.parseInt(year), Integer.parseInt(month), Integer.parseInt(day));
    }

    static String parseStore(String raw) {
        for (String line : raw.split("\\R")) {
            String clean = line.trim().replaceAll("\\s+", " ");
            String lower = clean.toLowerCase(Locale.ROOT);
            if (clean.length() < 3) continue;
            if (!clean.matches(".*[A-Za-z].*")) continue;
            if (lower.contains("struk") || lower.contains("receipt")
                    || lower.contains("terima kasih") || lower.contains("thank")
                    || lower.contains("kasir") || lower.contains("total")) {
                continue;
            }
            if (clean.length() > 40) clean = clean.substring(0, 40).trim();
            return clean;
        }
        return "";
    }

    @Override
    protected void onDestroy() {
        if (recognizer != null) {
            recognizer.close();
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
