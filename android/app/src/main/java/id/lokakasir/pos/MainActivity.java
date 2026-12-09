package id.lokakasir.pos;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.speech.tts.TextToSpeech;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static final int REQUEST_CAMERA_PERMISSION = 1001;
    private static final int REQUEST_BLUETOOTH_PERMISSION = 1002;
    private static final int REQUEST_ENABLE_BLUETOOTH = 1003;
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");

    private WebView printWebViewRef;
    private TextToSpeech textToSpeech;
    private boolean ttsReady = false;
    private final ExecutorService btExecutor = Executors.newSingleThreadExecutor();
    private boolean btReceiverRegistered = false;

    private final BroadcastReceiver btDiscoveryReceiver = new BroadcastReceiver() {
        @SuppressLint("MissingPermission")
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || intent.getAction() == null) return;
            String action = intent.getAction();
            if (BluetoothDevice.ACTION_FOUND.equals(action)) {
                BluetoothDevice device = getDeviceFromIntent(intent);
                if (device == null || !hasBluetoothConnectPermission()) return;
                try {
                    JSONObject obj = serializeBluetoothDevice(device, device.getBondState() == BluetoothDevice.BOND_BONDED);
                    emitJsEvent("androidBluetoothDeviceFound", obj);
                } catch (Exception ignored) {
                }
            } else if (BluetoothAdapter.ACTION_DISCOVERY_FINISHED.equals(action)) {
                emitJsEvent("androidBluetoothDiscoveryDone", new JSONObject());
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                this,
                new String[]{Manifest.permission.CAMERA},
                REQUEST_CAMERA_PERMISSION
            );
        }

        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(
                new AndroidReceiptBridge(),
                "AndroidReceiptBridge"
            );
        }

        try {
            textToSpeech = new TextToSpeech(this, status -> {
                if (status == TextToSpeech.SUCCESS && textToSpeech != null) {
                    int res = textToSpeech.setLanguage(new Locale("id", "ID"));
                    if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                        textToSpeech.setLanguage(Locale.getDefault());
                    }
                    ttsReady = true;
                }
            });
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onDestroy() {
        unregisterBluetoothReceiverSafe();
        btExecutor.shutdownNow();
        if (textToSpeech != null) {
            try {
                textToSpeech.stop();
                textToSpeech.shutdown();
            } catch (Exception ignored) {
            }
            textToSpeech = null;
        }
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        @NonNull String[] permissions,
        @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_BLUETOOTH_PERMISSION) {
            boolean granted = hasBluetoothPermissionsInternal();
            try {
                JSONObject detail = new JSONObject();
                detail.put("granted", granted);
                emitJsEvent("androidBluetoothPermissionResult", detail);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_ENABLE_BLUETOOTH) {
            try {
                BluetoothAdapter adapter = getBluetoothAdapter();
                JSONObject detail = new JSONObject();
                detail.put("enabled", adapter != null && adapter.isEnabled());
                emitJsEvent("androidBluetoothStateChanged", detail);
            } catch (Exception ignored) {
            }
        }
    }

    private BluetoothAdapter getBluetoothAdapter() {
        BluetoothManager bm = (BluetoothManager) getSystemService(Context.BLUETOOTH_SERVICE);
        if (bm != null && bm.getAdapter() != null) {
            return bm.getAdapter();
        }
        return null;
    }

    private BluetoothDevice getDeviceFromIntent(Intent intent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice.class);
        }
        @SuppressWarnings("deprecation")
        BluetoothDevice legacyDevice = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
        return legacyDevice;
    }

    private boolean hasBluetoothConnectPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT)
                == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private boolean hasBluetoothPermissionsInternal() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT)
                    == PackageManager.PERMISSION_GRANTED
                && ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_SCAN)
                    == PackageManager.PERMISSION_GRANTED;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
                == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    private boolean isLikelyThermalPrinter(String name, BluetoothClass btClass) {
        if (btClass != null && btClass.getMajorDeviceClass() == BluetoothClass.Device.Major.IMAGING) {
            return true;
        }
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.ROOT);
        String[] keywords = new String[]{
            "print", "pos", "rpp", "mpt", "thermal", "xp-", "xprinter",
            "eppos", "zj", "kassen", "bella", "bixolon", "epson", "star",
            "sunmi", "vsc", "gprinter", "panda", "blueprint", "imin",
            "pt-", "58", "80"
        };
        for (String kw : keywords) {
            if (lower.contains(kw)) return true;
        }
        return false;
    }

    @SuppressLint("MissingPermission")
    private JSONObject serializeBluetoothDevice(BluetoothDevice device, boolean bonded) throws Exception {
        String name = null;
        try {
            name = device.getName();
        } catch (Exception ignored) {
        }
        if (name == null || name.trim().isEmpty()) {
            name = "Perangkat Bluetooth";
        }
        BluetoothClass btClass = null;
        try {
            btClass = device.getBluetoothClass();
        } catch (Exception ignored) {
        }

        JSONObject obj = new JSONObject();
        obj.put("name", name);
        obj.put("address", device.getAddress());
        obj.put("bonded", bonded);
        obj.put("isLikelyPrinter", isLikelyThermalPrinter(name, btClass));
        return obj;
    }

    private void registerBluetoothReceiverSafe() {
        if (btReceiverRegistered) return;
        IntentFilter filter = new IntentFilter();
        filter.addAction(BluetoothDevice.ACTION_FOUND);
        filter.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
        ContextCompat.registerReceiver(
            this,
            btDiscoveryReceiver,
            filter,
            ContextCompat.RECEIVER_EXPORTED
        );
        btReceiverRegistered = true;
    }

    private void unregisterBluetoothReceiverSafe() {
        if (!btReceiverRegistered) return;
        try {
            unregisterReceiver(btDiscoveryReceiver);
        } catch (Exception ignored) {
        }
        btReceiverRegistered = false;
    }

    private void emitJsEvent(String eventName, JSONObject detail) {
        final String script = "window.dispatchEvent(new CustomEvent("
            + JSONObject.quote(eventName)
            + ", { detail: "
            + detail.toString()
            + " }));";
        runOnUiThread(() -> {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().evaluateJavascript(script, null);
            }
        });
    }

    private void emitPrintResult(String callbackId, boolean ok, String message) {
        try {
            JSONObject detail = new JSONObject();
            detail.put("callbackId", callbackId);
            detail.put("ok", ok);
            detail.put("message", message);
            emitJsEvent("androidBluetoothPrintResult", detail);
        } catch (Exception ignored) {
        }
    }

    private void emitBiometricResult(String callbackId, boolean ok, String message) {
        try {
            JSONObject detail = new JSONObject();
            detail.put("callbackId", callbackId);
            detail.put("ok", ok);
            detail.put("message", message);
            emitJsEvent("androidBiometricResult", detail);
        } catch (Exception ignored) {
        }
    }

    public class AndroidReceiptBridge {
        @JavascriptInterface
        public void printHtml(final String html, final String jobName) {
            runOnUiThread(() -> {
                try {
                    WebView webView = new WebView(MainActivity.this);
                    webView.setWebViewClient(new WebViewClient() {
                        @Override
                        public void onPageFinished(WebView view, String url) {
                            PrintManager printManager = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                            if (printManager != null) {
                                String safeJob = (jobName != null && !jobName.isEmpty()) ? jobName : "Struk-LokaKasir";
                                printManager.print(
                                    safeJob,
                                    view.createPrintDocumentAdapter(safeJob),
                                    new PrintAttributes.Builder().build()
                                );
                            }
                            printWebViewRef = null;
                        }
                    });
                    printWebViewRef = webView;
                    webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Gagal membuka cetak: " + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public boolean savePngBase64(String fileName, String base64Data) {
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, fileName);
                    values.put(MediaStore.Downloads.MIME_TYPE, "image/png");
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/LokaKasir");
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) return false;
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        if (out == null) return false;
                        out.write(bytes);
                    }
                } else {
                    File dir = new File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                        "LokaKasir"
                    );
                    if (!dir.exists()) dir.mkdirs();
                    File outFile = new File(dir, fileName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                    }
                }
                runOnUiThread(() ->
                    Toast.makeText(MainActivity.this, "Struk disimpan di Download/LokaKasir", Toast.LENGTH_SHORT).show()
                );
                return true;
            } catch (Exception e) {
                runOnUiThread(() ->
                    Toast.makeText(MainActivity.this, "Gagal menyimpan struk: " + e.getMessage(), Toast.LENGTH_SHORT).show()
                );
                return false;
            }
        }

        @JavascriptInterface
        public boolean sharePngBase64(String fileName, String base64Data, String title, String text) {
            try {
                byte[] bytes = Base64.decode(base64Data, Base64.DEFAULT);
                File outFile = new File(getCacheDir(), fileName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                }
                Uri contentUri = FileProvider.getUriForFile(
                    MainActivity.this,
                    getPackageName() + ".fileprovider",
                    outFile
                );

                Intent intent = new Intent(Intent.ACTION_SEND);
                intent.setType("image/png");
                intent.putExtra(Intent.EXTRA_STREAM, contentUri);
                if (text != null && !text.isEmpty()) {
                    intent.putExtra(Intent.EXTRA_TEXT, text);
                }
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(Intent.createChooser(intent, title != null ? title : "Bagikan Struk"));
                return true;
            } catch (Exception e) {
                runOnUiThread(() ->
                    Toast.makeText(MainActivity.this, "Gagal membagikan struk: " + e.getMessage(), Toast.LENGTH_SHORT).show()
                );
                return false;
            }
        }

        @JavascriptInterface
        public void shareText(String title, String text) {
            try {
                Intent intent = new Intent(Intent.ACTION_SEND);
                intent.setType("text/plain");
                intent.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(intent, title != null ? title : "Bagikan Struk"));
            } catch (Exception e) {
                runOnUiThread(() ->
                    Toast.makeText(MainActivity.this, "Gagal membagikan teks struk.", Toast.LENGTH_SHORT).show()
                );
            }
        }

        @JavascriptInterface
        public boolean isBluetoothSupported() {
            return getBluetoothAdapter() != null;
        }

        @JavascriptInterface
        public boolean isBluetoothEnabled() {
            BluetoothAdapter adapter = getBluetoothAdapter();
            return adapter != null && adapter.isEnabled();
        }

        @JavascriptInterface
        public boolean hasBluetoothPermissions() {
            return hasBluetoothPermissionsInternal();
        }

        @JavascriptInterface
        public void requestBluetoothPermissions() {
            runOnUiThread(() -> {
                if (hasBluetoothPermissionsInternal()) {
                    try {
                        JSONObject detail = new JSONObject();
                        detail.put("granted", true);
                        emitJsEvent("androidBluetoothPermissionResult", detail);
                    } catch (Exception ignored) {
                    }
                    return;
                }
                List<String> needed = new ArrayList<>();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.BLUETOOTH_CONNECT)
                            != PackageManager.PERMISSION_GRANTED) {
                        needed.add(Manifest.permission.BLUETOOTH_CONNECT);
                    }
                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.BLUETOOTH_SCAN)
                            != PackageManager.PERMISSION_GRANTED) {
                        needed.add(Manifest.permission.BLUETOOTH_SCAN);
                    }
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION)
                            != PackageManager.PERMISSION_GRANTED) {
                        needed.add(Manifest.permission.ACCESS_FINE_LOCATION);
                    }
                }
                if (!needed.isEmpty()) {
                    ActivityCompat.requestPermissions(
                        MainActivity.this,
                        needed.toArray(new String[0]),
                        REQUEST_BLUETOOTH_PERMISSION
                    );
                }
            });
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void enableBluetooth() {
            runOnUiThread(() -> {
                if (!hasBluetoothConnectPermission()) {
                    requestBluetoothPermissions();
                    return;
                }
                try {
                    Intent enableIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
                    startActivityForResult(enableIntent, REQUEST_ENABLE_BLUETOOTH);
                } catch (Exception e) {
                    openBluetoothSettings();
                }
            });
        }

        @JavascriptInterface
        public void openBluetoothSettings() {
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
                    startActivity(intent);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Gagal membuka pengaturan Bluetooth.", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public String getBondedBluetoothPrinters() {
            JSONArray array = new JSONArray();
            try {
                BluetoothAdapter adapter = getBluetoothAdapter();
                if (adapter == null || !hasBluetoothConnectPermission()) {
                    return array.toString();
                }
                Set<BluetoothDevice> bonded = adapter.getBondedDevices();
                if (bonded != null) {
                    for (BluetoothDevice device : bonded) {
                        array.put(serializeBluetoothDevice(device, true));
                    }
                }
            } catch (Exception ignored) {
            }
            return array.toString();
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public boolean startBluetoothDiscovery() {
            BluetoothAdapter adapter = getBluetoothAdapter();
            if (adapter == null || !adapter.isEnabled() || !hasBluetoothPermissionsInternal()) {
                return false;
            }
            try {
                registerBluetoothReceiverSafe();
                if (adapter.isDiscovering()) {
                    adapter.cancelDiscovery();
                }
                return adapter.startDiscovery();
            } catch (Exception e) {
                return false;
            }
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void stopBluetoothDiscovery() {
            try {
                BluetoothAdapter adapter = getBluetoothAdapter();
                if (adapter != null && hasBluetoothPermissionsInternal() && adapter.isDiscovering()) {
                    adapter.cancelDiscovery();
                }
            } catch (Exception ignored) {
            }
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void printEscPosToAddress(
            final String address,
            final String base64Bytes,
            final String callbackId
        ) {
            btExecutor.execute(() -> {
                BluetoothSocket socket = null;
                try {
                    BluetoothAdapter adapter = getBluetoothAdapter();
                    if (adapter == null) {
                        emitPrintResult(callbackId, false, "Perangkat tidak mendukung Bluetooth.");
                        return;
                    }
                    if (!adapter.isEnabled()) {
                        emitPrintResult(callbackId, false, "Bluetooth belum aktif. Nyalakan Bluetooth terlebih dahulu.");
                        return;
                    }
                    if (!hasBluetoothConnectPermission()) {
                        emitPrintResult(callbackId, false, "Izin Bluetooth belum diberikan.");
                        return;
                    }
                    if (address == null || address.trim().isEmpty()) {
                        emitPrintResult(callbackId, false, "Alamat printer Bluetooth tidak valid.");
                        return;
                    }

                    if (adapter.isDiscovering()) {
                        adapter.cancelDiscovery();
                    }

                    BluetoothDevice device = adapter.getRemoteDevice(address.trim());
                    byte[] payload = Base64.decode(base64Bytes, Base64.DEFAULT);

                    try {
                        socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
                        socket.connect();
                    } catch (Exception primaryErr) {
                        try {
                            if (socket != null) socket.close();
                        } catch (Exception ignored) {
                        }
                        Method m = device.getClass().getMethod("createRfcommSocket", int.class);
                        socket = (BluetoothSocket) m.invoke(device, 1);
                        if (socket == null) {
                            throw primaryErr;
                        }
                        socket.connect();
                    }

                    OutputStream os = socket.getOutputStream();
                    int chunkSize = 512;
                    for (int offset = 0; offset < payload.length; offset += chunkSize) {
                        int len = Math.min(chunkSize, payload.length - offset);
                        os.write(payload, offset, len);
                        os.flush();
                        Thread.sleep(18);
                    }
                    Thread.sleep(200);
                    emitPrintResult(callbackId, true, "Struk berhasil dicetak ke printer Bluetooth!");
                } catch (Exception e) {
                    emitPrintResult(
                        callbackId,
                        false,
                        "Gagal cetak ke printer: " + (e.getMessage() != null ? e.getMessage() : "Pastikan printer menyala dan sudah dipasangkan.")
                    );
                } finally {
                    if (socket != null) {
                        try {
                            socket.close();
                        } catch (Exception ignored) {
                        }
                    }
                }
            });
        }

        @JavascriptInterface
        public String getBiometricStatus() {
            JSONObject res = new JSONObject();
            try {
                BiometricManager bm = BiometricManager.from(MainActivity.this);
                int authFlags = BiometricManager.Authenticators.BIOMETRIC_STRONG
                    | BiometricManager.Authenticators.BIOMETRIC_WEAK;
                int status = bm.canAuthenticate(authFlags);
                if (status == BiometricManager.BIOMETRIC_SUCCESS) {
                    res.put("available", true);
                    res.put("status", "ready");
                    res.put("message", "Sensor sidik jari siap digunakan.");
                } else if (status == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) {
                    res.put("available", false);
                    res.put("status", "none_enrolled");
                    res.put("message", "Belum ada sidik jari yang didaftarkan di pengaturan ponsel.");
                } else if (status == BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE) {
                    res.put("available", false);
                    res.put("status", "no_hardware");
                    res.put("message", "Perangkat tidak memiliki sensor sidik jari.");
                } else {
                    res.put("available", false);
                    res.put("status", "unavailable");
                    res.put("message", "Sensor biometrik sedang tidak tersedia.");
                }
            } catch (Exception e) {
                try {
                    res.put("available", false);
                    res.put("status", "error");
                    res.put("message", "Gagal memeriksa sensor biometrik.");
                } catch (Exception ignored) {
                }
            }
            return res.toString();
        }

        @JavascriptInterface
        public void authenticateBiometric(
            final String title,
            final String subtitle,
            final String callbackId
        ) {
            runOnUiThread(() -> {
                try {
                    BiometricManager bm = BiometricManager.from(MainActivity.this);
                    int authFlags = BiometricManager.Authenticators.BIOMETRIC_STRONG
                        | BiometricManager.Authenticators.BIOMETRIC_WEAK;
                    int canAuth = bm.canAuthenticate(authFlags);
                    if (canAuth != BiometricManager.BIOMETRIC_SUCCESS) {
                        String reason = canAuth == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED
                            ? "Belum ada sidik jari terdaftar di ponsel. Gunakan verifikasi Kamera Ponsel."
                            : "Sensor sidik jari tidak tersedia. Gunakan verifikasi Kamera Ponsel.";
                        emitBiometricResult(callbackId, false, reason);
                        return;
                    }

                    BiometricPrompt biometricPrompt = new BiometricPrompt(
                        MainActivity.this,
                        ContextCompat.getMainExecutor(MainActivity.this),
                        new BiometricPrompt.AuthenticationCallback() {
                            @Override
                            public void onAuthenticationSucceeded(
                                @NonNull BiometricPrompt.AuthenticationResult result
                            ) {
                                super.onAuthenticationSucceeded(result);
                                emitBiometricResult(callbackId, true, "Verifikasi sidik jari berhasil.");
                            }

                            @Override
                            public void onAuthenticationError(
                                int errorCode,
                                @NonNull CharSequence errString
                            ) {
                                super.onAuthenticationError(errorCode, errString);
                                emitBiometricResult(callbackId, false, errString.toString());
                            }

                            @Override
                            public void onAuthenticationFailed() {
                                super.onAuthenticationFailed();
                                // Keep prompt open so user can retry another finger placement
                            }
                        }
                    );

                    BiometricPrompt.PromptInfo promptInfo = new BiometricPrompt.PromptInfo.Builder()
                        .setTitle((title != null && !title.isEmpty()) ? title : "Verifikasi Keamanan Kasir")
                        .setSubtitle((subtitle != null && !subtitle.isEmpty()) ? subtitle : "Sentuh sensor sidik jari ponsel untuk melanjutkan")
                        .setAllowedAuthenticators(authFlags)
                        .setNegativeButtonText("Gunakan Metode Lain")
                        .build();

                    biometricPrompt.authenticate(promptInfo);
                } catch (Exception e) {
                    emitBiometricResult(
                        callbackId,
                        false,
                        "Gagal membuka dialog sidik jari: " + (e.getMessage() != null ? e.getMessage() : "")
                    );
                }
            });
        }

        @JavascriptInterface
        public boolean speakText(final String text, final boolean queue) {
            if (text == null || text.trim().isEmpty() || textToSpeech == null || !ttsReady) {
                return false;
            }
            runOnUiThread(() -> {
                try {
                    if (textToSpeech != null && ttsReady) {
                        int mode = queue ? TextToSpeech.QUEUE_ADD : TextToSpeech.QUEUE_FLUSH;
                        textToSpeech.speak(text.trim(), mode, null, "lokakasir_" + System.currentTimeMillis());
                    }
                } catch (Exception ignored) {
                }
            });
            return true;
        }
    }
}
