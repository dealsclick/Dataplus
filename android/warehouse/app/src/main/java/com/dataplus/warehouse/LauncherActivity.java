package com.dataplus.warehouse;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.media.AudioManager;
import android.media.ExifInterface;
import android.media.ToneGenerator;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.Space;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.text.SimpleDateFormat;
import java.util.TimeZone;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class LauncherActivity extends Activity {
    private static final String SCREEN_RECEIVING = "receiving";
    private static final String SCREEN_AUDITS = "audits";
    private static final String SCREEN_OUTBOUND = "outbound";
    private static final String SCREEN_RETURNS = "returns";
    private static final String SCREEN_RETURN_RECEIPT = "return_receipt";
    private static final String SCREEN_SCANNER = "scanner";
    private static final String SCREEN_OUTBOUND_SCANNER = "outbound_scanner";
    private static final String SCREEN_MORE = "more";
    private static final int OUTBOUND_PHOTO_REQUEST = 7401;
    private static final int RETURN_PHOTO_REQUEST = 7402;
    private static final int OUTBOUND_CAMERA_PERMISSION_REQUEST = 7403;
    private static final int RETURN_CAMERA_PERMISSION_REQUEST = 7404;
    private static final int QUICK_SKU_PHOTO_REQUEST = 7405;
    private static final int QUICK_SKU_CAMERA_PERMISSION_REQUEST = 7406;
    private static final int QUICK_SKU_MAX_PHOTOS = 8;
    private static final Pattern VEHO_TRACKING = Pattern.compile("(?:VH[A-Z0-9]{12}|(?=[A-F0-9]*[0-9])(?=[A-F0-9]*[A-F])[A-F0-9]{17})", Pattern.CASE_INSENSITIVE);
    private static final Pattern VEHO_TRACKING_LINK = Pattern.compile("https://track\\.shipveho\\.com/#/(?:barcode|trackingid)/([A-Z0-9]+)/?", Pattern.CASE_INSENSITIVE);
    private static final int OUTBOUND_PHOTO_MAX_BYTES = 1_500_000;
    private static final int RETURN_PHOTO_MAX_BYTES = 900_000;
    private static final String PENDING_OUTBOUND_PHOTOS = "pending_outbound_photos";
    private static final String LAST_USER_ACTIVITY_AT = "last_user_activity_at";
    private static final long INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000L;

    private interface QuickSkuPhotoCallback {
        void complete(String dataUrl, String error);
    }

    private final ApiClient api = new ApiClient();
    private AlertDialog quickSkuDialog;
    private QuickSkuPhotoCallback quickSkuPhotoCallback;
    private final ApiClient photoApi = new ApiClient();
    private final Set<String> activePhotoUploads = new HashSet<>();
    private final ToneGenerator tones = new ToneGenerator(AudioManager.STREAM_NOTIFICATION, 75);
    private FrameLayout contentHost;
    private LinearLayout bottomNav;
    private TextView toolbarTitle;
    private TextView accountButton;
    private TextView backButton;
    private TextView offlineBanner;
    private LinearLayout pinSetupBanner;
    private TextView scannerStatus;
    private EditText scannerCapture;
    private String screen = "loading";
    private String dashboardMode = SCREEN_RECEIVING;
    private String receivingPostPromptVersion = "";
    private JSONObject user;
    private JSONArray companies = new JSONArray();
    private JSONObject activeCompany;
    private JSONObject currentAudit;
    private String scannerWorkspaceTab = "scan";
    private JSONArray audits = new JSONArray();
    private JSONArray warehouses = new JSONArray();
    private JSONArray receivingVendors = new JSONArray();
    private JSONArray outboundAudits = new JSONArray();
    private JSONObject currentOutboundSession;
    private JSONArray outboundScans = new JSONArray();
    private JSONObject activeOutboundPackage;
    private JSONArray recentReturnReceipts = new JSONArray();
    private JSONObject activeReturnRecord;
    private JSONObject activeReturnOrder;
    private JSONArray activeReturnItems = new JSONArray();
    private final List<JSONObject> activeReturnPhotos = new ArrayList<>();
    private boolean activeReturnIsNew;
    private String activeReturnTracking = "";
    private String activeReturnWarehouseId = "";
    private String activeReturnCondition = "Unknown";
    private String activeReturnDisposition = "quarantine";
    private String activeReturnNotes = "";
    private String activeReturnBin = "";
    private EditText returnNotesInput;
    private EditText returnBinInput;
    private String activeReturnError = "";
    private String pendingOutboundBarcode = "";
    private String pendingPhotoAuditId = "";
    private String pendingPhotoScanId = "";
    private String pendingPhotoTracking = "";
    private String outboundPackageFilter = "all";
    private boolean busy;
    private boolean modalOpen;
    private final StringBuilder scanBuffer = new StringBuilder();
    private final Handler scannerSubmitHandler = new Handler(Looper.getMainLooper());
    private final Handler inactivityHandler = new Handler(Looper.getMainLooper());
    private final Runnable inactivityLogout = this::lockForInactivity;
    private Runnable pendingScannerSubmit;
    private boolean updatingScannerCapture;
    private long lastScanKeyAt;
    private long lastCompletedScanAt;
    private long lastUserActivityAt;
    private String selectedBin = "";
    private List<JSONObject> activeBins = new ArrayList<>();
    private SharedPreferences preferences;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        preferences = getSharedPreferences("warehouse_native", MODE_PRIVATE);
        lastUserActivityAt = preferences.getLong(LAST_USER_ACTIVITY_AT, 0L);
        configureSystemBars();
        buildShell();
        watchNetworkState();
        checkSession();
    }

    @Override
    protected void onDestroy() {
        if (connectivityManager != null && networkCallback != null) {
            try { connectivityManager.unregisterNetworkCallback(networkCallback); }
            catch (Exception ignored) {}
        }
        inactivityHandler.removeCallbacks(inactivityLogout);
        tones.release();
        super.onDestroy();
    }

    @Override
    protected void onPause() {
        if (lastUserActivityAt > 0L) preferences.edit().putLong(LAST_USER_ACTIVITY_AT, lastUserActivityAt).apply();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumeInactivityTimer();
        updateNetworkState();
        retryPendingOutboundPhotos();
        if (isHardwareScannerScreen()) focusScanner();
    }

    @Override
    public void onUserInteraction() {
        super.onUserInteraction();
        recordUserActivity();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (!isHardwareScannerScreen() || modalOpen) {
            return super.dispatchKeyEvent(event);
        }
        if (event.getAction() == KeyEvent.ACTION_MULTIPLE && event.getCharacters() != null) {
            appendScannerCharacters(event.getCharacters());
            return true;
        }
        if (event.getAction() != KeyEvent.ACTION_DOWN) return super.dispatchKeyEvent(event);
        if (event.isCtrlPressed() || event.isAltPressed() || event.isMetaPressed()) return super.dispatchKeyEvent(event);
        int keyCode = event.getKeyCode();
        boolean terminator = keyCode == KeyEvent.KEYCODE_ENTER || keyCode == KeyEvent.KEYCODE_NUMPAD_ENTER || keyCode == KeyEvent.KEYCODE_TAB;
        if (terminator) {
            completeScannerCapture();
            return true;
        }
        int unicode = event.getUnicodeChar();
        if (unicode > 0 && !Character.isISOControl(unicode)) {
            long now = System.currentTimeMillis();
            if (now - lastScanKeyAt > 220) scanBuffer.setLength(0);
            char value = (char) unicode;
            if (Character.isLetterOrDigit(value) || "-]|:/#.".indexOf(value) >= 0) {
                scanBuffer.append(value);
                lastScanKeyAt = now;
                setScannerCaptureText(scanBuffer.toString());
                scheduleScannerSubmit();
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        if (SCREEN_RETURN_RECEIPT.equals(screen)) {
            clearReturnDraft(true);
            showReturnsDashboard(false);
            return;
        }
        if (SCREEN_SCANNER.equals(screen)) {
            leaveReceivingScanner();
            return;
        }
        if (SCREEN_OUTBOUND_SCANNER.equals(screen)) {
            showOutboundDashboard(false);
            return;
        }
        if (SCREEN_RETURNS.equals(screen)) {
            showDashboard(SCREEN_RECEIVING, false);
            return;
        }
        if (!SCREEN_RECEIVING.equals(screen)) {
            showDashboard(SCREEN_RECEIVING, false);
            return;
        }
        super.onBackPressed();
    }

    private void configureSystemBars() {
        Window window = getWindow();
        window.setStatusBarColor(Ui.SURFACE);
        window.setNavigationBarColor(Ui.SURFACE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        } else {
            window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }
    }

    private void buildShell() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Ui.BACKGROUND);

        offlineBanner = Ui.text(this, "Offline — scans cannot be saved until the connection returns.", 13, Color.WHITE, true);
        offlineBanner.setGravity(Gravity.CENTER);
        offlineBanner.setBackgroundColor(Ui.ERROR);
        offlineBanner.setPadding(Ui.dp(this, 12), Ui.dp(this, 8), Ui.dp(this, 12), Ui.dp(this, 8));
        offlineBanner.setVisibility(View.GONE);
        root.addView(offlineBanner, Ui.matchWrap());

        LinearLayout toolbar = Ui.row(this);
        toolbar.setPadding(Ui.dp(this, 10), Ui.dp(this, 6), Ui.dp(this, 10), Ui.dp(this, 6));
        toolbar.setBackgroundColor(Ui.SURFACE);
        toolbar.setElevation(Ui.dp(this, 2));
        toolbar.setMinimumHeight(Ui.dp(this, 56));

        backButton = Ui.text(this, "‹", 38, Ui.TEXT, false);
        backButton.setGravity(Gravity.CENTER);
        backButton.setBackground(Ui.rounded(0x0D000000, 99, this));
        backButton.setVisibility(View.GONE);
        backButton.setOnClickListener(view -> {
            if (SCREEN_RETURN_RECEIPT.equals(screen)) {
                clearReturnDraft(true);
                showReturnsDashboard(false);
            } else if (SCREEN_OUTBOUND_SCANNER.equals(screen)) {
                showOutboundDashboard(false);
            } else {
                leaveReceivingScanner();
            }
        });
        toolbar.addView(backButton, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));

        TextView logo = Ui.text(this, "DP", 11, Color.WHITE, true);
        logo.setGravity(Gravity.CENTER);
        logo.setBackground(Ui.rounded(Ui.TEXT, 11, this));
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(Ui.dp(this, 36), Ui.dp(this, 36));
        logoParams.setMargins(Ui.dp(this, 4), 0, Ui.dp(this, 9), 0);
        toolbar.addView(logo, logoParams);

        toolbarTitle = Ui.text(this, "Warehouse", 18, Ui.TEXT, true);
        toolbar.addView(toolbarTitle, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));

        accountButton = Ui.text(this, "Sign in", 12, Ui.TEXT, true);
        accountButton.setGravity(Gravity.CENTER);
        accountButton.setPadding(Ui.dp(this, 10), Ui.dp(this, 7), Ui.dp(this, 10), Ui.dp(this, 7));
        accountButton.setBackground(Ui.bordered(Ui.SURFACE, Ui.BORDER, 12, this));
        accountButton.setOnClickListener(this::showAccountMenu);
        toolbar.addView(accountButton);
        root.addView(toolbar, Ui.matchWrap());

        pinSetupBanner = Ui.row(this);
        pinSetupBanner.setGravity(Gravity.CENTER_VERTICAL);
        pinSetupBanner.setPadding(Ui.dp(this, 12), Ui.dp(this, 9), Ui.dp(this, 10), Ui.dp(this, 9));
        pinSetupBanner.setBackgroundColor(0xFFFFF7D6);
        TextView pinSetupMessage = Ui.text(this, "Create your sign-in PIN to use fast login.", 13, 0xFF854D0E, true);
        pinSetupBanner.addView(pinSetupMessage, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button pinSetupAction = Ui.button(this, "Create PIN", false);
        pinSetupAction.setOnClickListener(view -> showPinSetupDialog());
        pinSetupBanner.addView(pinSetupAction, new LinearLayout.LayoutParams(Ui.dp(this, 112), Ui.dp(this, 42)));
        pinSetupBanner.setVisibility(View.GONE);
        root.addView(pinSetupBanner, Ui.matchWrap());

        contentHost = new FrameLayout(this);
        root.addView(contentHost, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        bottomNav = Ui.row(this);
        bottomNav.setGravity(Gravity.CENTER);
        bottomNav.setPadding(Ui.dp(this, 8), Ui.dp(this, 6), Ui.dp(this, 8), Ui.dp(this, 8));
        bottomNav.setBackgroundColor(Ui.SURFACE);
        bottomNav.setElevation(Ui.dp(this, 10));
        bottomNav.addView(navItem("▣\nReceive", SCREEN_RECEIVING), new LinearLayout.LayoutParams(0, Ui.dp(this, 64), 1));
        bottomNav.addView(navItem("✓\nAudits", SCREEN_AUDITS), new LinearLayout.LayoutParams(0, Ui.dp(this, 64), 1));
        bottomNav.addView(navItem("⇥\nOutbound", SCREEN_OUTBOUND), new LinearLayout.LayoutParams(0, Ui.dp(this, 64), 1));
        bottomNav.addView(navItem("↩\nReturns", SCREEN_RETURNS), new LinearLayout.LayoutParams(0, Ui.dp(this, 64), 1));
        bottomNav.addView(navItem("☰\nMore", SCREEN_MORE), new LinearLayout.LayoutParams(0, Ui.dp(this, 64), 1));
        bottomNav.setVisibility(View.GONE);
        root.addView(bottomNav, Ui.matchWrap());
        setContentView(root);
    }

    private TextView navItem(String label, String target) {
        TextView item = Ui.text(this, label, 12, Ui.MUTED, true);
        item.setGravity(Gravity.CENTER);
        item.setTag(target);
        item.setOnClickListener(view -> {
            if (isBuySupplyCompany() && (SCREEN_OUTBOUND.equals(target) || SCREEN_RETURNS.equals(target))) {
                Toast.makeText(this, "This workflow is still limited to LINQ. BuySupply inventory, receiving, and audits are available.", Toast.LENGTH_LONG).show();
                return;
            }
            if (SCREEN_MORE.equals(target)) showMore();
            else if (SCREEN_OUTBOUND.equals(target)) showOutboundDashboard(false);
            else if (SCREEN_RETURNS.equals(target)) showReturnsDashboard(false);
            else showDashboard(target, false);
        });
        return item;
    }

    private void setScreen(View view) {
        contentHost.removeAllViews();
        contentHost.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        updateNetworkState();
    }

    private void showLoading(String message) {
        LinearLayout loading = Ui.column(this, 0);
        loading.setGravity(Gravity.CENTER);
        ProgressBar progress = new ProgressBar(this);
        loading.addView(progress, new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 44)));
        TextView text = Ui.text(this, message, 15, Ui.MUTED, false);
        LinearLayout.LayoutParams textParams = Ui.matchWrap();
        textParams.setMargins(Ui.dp(this, 24), Ui.dp(this, 16), Ui.dp(this, 24), 0);
        text.setGravity(Gravity.CENTER);
        loading.addView(text, textParams);
        setScreen(loading);
    }

    private void checkSession() {
        screen = "loading";
        bottomNav.setVisibility(View.GONE);
        backButton.setVisibility(View.GONE);
        accountButton.setVisibility(View.GONE);
        showLoading("Opening DataPlus Warehouse…");
        api.get("/api/auth/session", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                user = response.optJSONObject("user");
                if (!resumeInactivityTimer()) return;
                loadCompanyContext(LauncherActivity.this::openSignedInWorkspace);
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("DataPlus could not be reached.", error.getMessage(), LauncherActivity.this::checkSession);
            }
        });
    }

    private void showLogin() {
        if (quickSkuDialog != null) quickSkuDialog.dismiss();
        screen = "login";
        user = null;
        inactivityHandler.removeCallbacks(inactivityLogout);
        refreshPinSetupBanner();
        bottomNav.setVisibility(View.GONE);
        backButton.setVisibility(View.GONE);
        toolbarTitle.setText("Warehouse");
        accountButton.setVisibility(View.GONE);

        ScrollView scroll = new ScrollView(this);
        LinearLayout page = Ui.column(this, 0);
        page.setPadding(Ui.dp(this, 20), Ui.dp(this, 36), Ui.dp(this, 20), Ui.dp(this, 36));

        LinearLayout card = Ui.card(this);
        card.addView(Ui.text(this, "DataPlus Warehouse", 25, Ui.TEXT, true));
        TextView subtitle = Ui.text(this, "Native receiving, audit, and outbound scanner for the G47.", 14, Ui.MUTED, false);
        Ui.margin(subtitle, 0, 7, 0, 22);
        card.addView(subtitle);

        TextView usernameLabel = Ui.text(this, "Username", 13, Ui.TEXT, true);
        card.addView(usernameLabel);
        EditText username = input("Username", false);
        Ui.margin(username, 0, 7, 0, 16);
        card.addView(username);

        final boolean[] useWarehousePin = { true };
        TextView credentialLabel = Ui.text(this, "Warehouse PIN", 13, Ui.TEXT, true);
        card.addView(credentialLabel);
        EditText credential = input("4 to 8 digit PIN", true);
        credential.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        Ui.margin(credential, 0, 7, 0, 10);
        card.addView(credential);

        Button credentialMode = Ui.button(this, "Use normal password instead", false);
        credentialMode.setOnClickListener(view -> {
            useWarehousePin[0] = !useWarehousePin[0];
            credential.setText("");
            if (useWarehousePin[0]) {
                credentialLabel.setText("Warehouse PIN");
                credential.setHint("4 to 8 digit PIN");
                credential.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
                credentialMode.setText("Use normal password instead");
            } else {
                credentialLabel.setText("Password");
                credential.setHint("Password");
                credential.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
                credentialMode.setText("Use warehouse PIN instead");
            }
            credential.requestFocus();
        });
        Ui.margin(credentialMode, 0, 0, 0, 18);
        card.addView(credentialMode, Ui.matchWrap());

        TextView errorText = Ui.text(this, "", 13, Ui.ERROR, true);
        errorText.setVisibility(View.GONE);
        Ui.margin(errorText, 0, 0, 0, 12);
        card.addView(errorText);

        Button signIn = Ui.button(this, "Sign in", true);
        signIn.setOnClickListener(view -> {
            if (busy) return;
            String login = username.getText().toString().trim();
            String secret = credential.getText().toString();
            if (login.isEmpty() || secret.isEmpty()) {
                errorText.setText(useWarehousePin[0] ? "Enter your username and warehouse PIN." : "Enter your username and password.");
                errorText.setVisibility(View.VISIBLE);
                return;
            }
            if (useWarehousePin[0] && !secret.matches("\\d{4,8}")) {
                errorText.setText("Warehouse PIN must contain 4 to 8 digits.");
                errorText.setVisibility(View.VISIBLE);
                return;
            }
            hideKeyboard(credential);
            busy = true;
            signIn.setEnabled(false);
            signIn.setText("Signing in…");
            JSONObject body = new JSONObject();
            try {
                body.put("username", login).put("credentialType", useWarehousePin[0] ? "pin" : "password").put("warehouseLogin", true);
                if (useWarehousePin[0]) body.put("pin", secret);
                else body.put("password", secret);
            } catch (Exception ignored) {}
            api.post("/api/auth/login", body, new ApiClient.Callback() {
                @Override public void onSuccess(JSONObject response) {
                    busy = false;
                    user = response.optJSONObject("user");
                    startInactivityTimer();
                    loadCompanyContext(LauncherActivity.this::openSignedInWorkspace);
                }
                @Override public void onError(ApiClient.ApiException error) {
                    busy = false;
                    signIn.setEnabled(true);
                    signIn.setText("Sign in");
                    errorText.setText(error.getMessage());
                    errorText.setVisibility(View.VISIBLE);
                    feedback(false);
                }
            });
        });
        card.addView(signIn, Ui.matchWrap());

        TextView privacy = Ui.text(this, "Your DataPlus session stays private to this app. Warehouse writes require a network connection.", 12, Ui.MUTED, false);
        Ui.margin(privacy, 0, 18, 0, 0);
        card.addView(privacy);
        page.addView(card, Ui.matchWrap());
        scroll.addView(page);
        setScreen(scroll);
    }

    private void openSignedInWorkspace() {
        updateAccountLabel();
        showDashboard(SCREEN_RECEIVING, true);
        showPinSetupDialog();
    }

    private void loadCompanyContext(Runnable continuation) {
        api.get("/api/organization", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                companies = response.optJSONArray("companies");
                if (companies == null) companies = new JSONArray();
                JSONObject selection = response.optJSONObject("selection");
                String tenantId = selection == null ? "organization-default" : selection.optString("tenantId", "organization-default");
                String companyId = selection == null ? "linq-usa" : selection.optString("companyId", "linq-usa");
                activeCompany = null;
                for (int index = 0; index < companies.length(); index++) {
                    JSONObject company = companies.optJSONObject(index);
                    if (company != null && tenantId.equals(company.optString("tenant_id")) && companyId.equals(company.optString("id"))) {
                        activeCompany = company;
                        break;
                    }
                }
                if (activeCompany == null && companies.length() > 0) activeCompany = companies.optJSONObject(0);
                continuation.run();
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else {
                    activeCompany = null;
                    companies = new JSONArray();
                    continuation.run();
                }
            }
        });
    }

    private String activeCompanyName() {
        if (activeCompany == null) return "LINQ USA dba Dealsclick";
        return activeCompany.optString("name", activeCompany.optString("id", "Company"));
    }

    private boolean warehouseCompanySupported(JSONObject company) {
        if (company == null) return false;
        String id = company.optString("id");
        return "linq-usa".equals(id) || "buysupply".equals(id);
    }

    private boolean isBuySupplyCompany() {
        return activeCompany != null && "buysupply".equals(activeCompany.optString("id"));
    }

    private EditText input(String hint, boolean password) {
        EditText input = new EditText(this);
        input.setHint(hint);
        input.setTextSize(TypedValue.COMPLEX_UNIT_DIP, 15);
        input.setTextColor(Ui.TEXT);
        input.setHintTextColor(Ui.MUTED);
        input.setSingleLine(true);
        input.setPadding(Ui.dp(this, 13), 0, Ui.dp(this, 13), 0);
        input.setMinHeight(Ui.dp(this, 52));
        input.setBackground(Ui.bordered(Ui.SURFACE, Ui.BORDER, 12, this));
        if (password) input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        return input;
    }

    private void showDashboard(String mode, boolean refresh) {
        screen = mode;
        dashboardMode = mode;
        currentAudit = null;
        scannerWorkspaceTab = "scan";
        modalOpen = false;
        resetScanBuffer();
        bottomNav.setVisibility(View.VISIBLE);
        backButton.setVisibility(View.GONE);
        accountButton.setVisibility(View.VISIBLE);
        toolbarTitle.setText(SCREEN_RECEIVING.equals(mode) ? "Receiving" : "Warehouse audits");
        updateNavSelection(mode);
        if (refresh || audits.length() == 0) loadDashboard();
        else renderDashboard();
    }

    private void loadDashboard() {
        if (!isOnline()) {
            renderDashboard();
            return;
        }
        showLoading("Loading active warehouse work…");
        api.get("/api/warehouse-audits?summary=1&status=in_progress&pageSize=100&sort=newest", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                audits = response.optJSONArray("audits");
                if (audits == null) audits = new JSONArray();
                api.get("/api/app/references?include=warehouses", new ApiClient.Callback() {
                    @Override public void onSuccess(JSONObject referenceResponse) {
                        warehouses = referenceResponse.optJSONArray("warehouses");
                        if (warehouses == null) warehouses = new JSONArray();
                        renderDashboard();
                    }
                    @Override public void onError(ApiClient.ApiException error) {
                        if (error.isUnauthorized()) showLogin();
                        else renderDashboard();
                    }
                });
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to load warehouse work", error.getMessage(), LauncherActivity.this::loadDashboard);
            }
        });
    }

    private void renderDashboard() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout page = Ui.column(this, 0);
        page.setPadding(Ui.dp(this, 14), Ui.dp(this, 12), Ui.dp(this, 14), Ui.dp(this, 24));

        TextView title = Ui.text(this, SCREEN_RECEIVING.equals(dashboardMode) ? "Active receiving" : "Active audits", 20, Ui.TEXT, true);
        page.addView(title);
        TextView subtitle = Ui.text(this, SCREEN_RECEIVING.equals(dashboardMode)
            ? "Open a receipt, then scan with either trigger."
            : "Choose a count in progress and continue scanning.", 14, Ui.MUTED, false);
        Ui.margin(subtitle, 0, 4, 0, 14);
        page.addView(subtitle);

        LinearLayout actions = Ui.row(this);
        Button start = Ui.button(this, SCREEN_RECEIVING.equals(dashboardMode) ? "Start receiving" : "Start audit", true);
        start.setOnClickListener(view -> {
            if (SCREEN_RECEIVING.equals(dashboardMode)) showStartReceivingOptions();
            else openWeb("/warehouse/mobile/audits");
        });
        actions.addView(start, new LinearLayout.LayoutParams(0, Ui.dp(this, 48), 1));
        Button refresh = Ui.button(this, "Refresh", false);
        refresh.setOnClickListener(view -> loadDashboard());
        LinearLayout.LayoutParams refreshParams = new LinearLayout.LayoutParams(Ui.dp(this, 96), Ui.dp(this, 48));
        refreshParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        actions.addView(refresh, refreshParams);
        page.addView(actions, Ui.matchWrap());
        if (SCREEN_RECEIVING.equals(dashboardMode)) {
            Button queue = Ui.button(this, "Unposted receiving", false);
            queue.setOnClickListener(view -> showUnpostedReceiving(0));
            Ui.margin(queue, 0, 8, 0, 0);
            page.addView(queue, Ui.matchWrap());
        }

        int shown = 0;
        for (int index = 0; index < audits.length(); index++) {
            JSONObject audit = audits.optJSONObject(index);
            if (audit == null || !"in_progress".equalsIgnoreCase(audit.optString("status"))) continue;
            boolean receiving = isReceivingReason(audit.optString("reason"));
            if (SCREEN_RECEIVING.equals(dashboardMode) != receiving) continue;
            LinearLayout auditCard = auditCard(audit);
            LinearLayout.LayoutParams params = Ui.matchWrap();
            params.setMargins(0, Ui.dp(this, shown == 0 ? 18 : 10), 0, 0);
            page.addView(auditCard, params);
            shown++;
        }
        if (shown == 0) {
            LinearLayout empty = Ui.card(this);
            TextView icon = Ui.text(this, SCREEN_RECEIVING.equals(dashboardMode) ? "▣" : "✓", 30, Ui.MUTED, false);
            icon.setGravity(Gravity.CENTER);
            empty.addView(icon, Ui.matchWrap());
            TextView emptyTitle = Ui.text(this, SCREEN_RECEIVING.equals(dashboardMode) ? "No active receipts" : "No active audits", 17, Ui.TEXT, true);
            emptyTitle.setGravity(Gravity.CENTER);
            Ui.margin(emptyTitle, 0, 8, 0, 4);
            empty.addView(emptyTitle);
            TextView emptyText = Ui.text(this, SCREEN_RECEIVING.equals(dashboardMode)
                ? "Tap Start receiving to choose a DataPlus PO or external shipment on this device."
                : "Start one in DataPlus, then it will appear here for native scanning.", 13, Ui.MUTED, false);
            emptyText.setGravity(Gravity.CENTER);
            empty.addView(emptyText);
            LinearLayout.LayoutParams emptyParams = Ui.matchWrap();
            emptyParams.setMargins(0, Ui.dp(this, 18), 0, 0);
            page.addView(empty, emptyParams);
        }
        scroll.addView(page);
        setScreen(scroll);
    }

    private void showStartReceivingOptions() {
        if (!isOnline()) {
            Toast.makeText(this, "Reconnect before starting a receiving session.", Toast.LENGTH_LONG).show();
            return;
        }
        showLoading("Loading receiving options…");
        api.get("/api/app/references?include=warehouses,vendors", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                warehouses = response.optJSONArray("warehouses");
                if (warehouses == null) warehouses = new JSONArray();
                receivingVendors = response.optJSONArray("vendors");
                if (receivingVendors == null) receivingVendors = new JSONArray();
                renderDashboard();
                scannerSubmitHandler.post(LauncherActivity.this::showReceivingModeDialog);
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to load receiving options", error.getMessage(), LauncherActivity.this::showStartReceivingOptions);
            }
        });
    }

    private void showReceivingModeDialog() {
        Dialog dialog = new Dialog(this);
        LinearLayout body = Ui.column(this, 0);
        LinearLayout purchaseOrder = receivingChoice(
            "PO",
            "Existing purchase order",
            "Search open DataPlus purchase orders",
            Ui.PRIMARY,
            0xFFEFF6FF,
            () -> {
                dialog.dismiss();
                scannerSubmitHandler.post(this::showReceivingPurchaseOrderSearch);
            }
        );
        body.addView(purchaseOrder, Ui.matchWrap());
        LinearLayout external = receivingChoice(
            "EXT",
            "External shipment",
            "Choose a supplier and optional reference",
            Ui.SUCCESS,
            Ui.SUCCESS_SOFT,
            () -> {
                dialog.dismiss();
                scannerSubmitHandler.post(this::showReceivingSupplierSearch);
            }
        );
        Ui.margin(external, 0, 10, 0, 0);
        body.addView(external);
        configureReceivingSheet(dialog, "Start receiving", "What are you receiving?", body);
        dialog.show();
    }

    private void configureReceivingSheet(Dialog dialog, String title, String subtitle, LinearLayout body) {
        LinearLayout panel = Ui.column(this, 0);
        panel.setPadding(Ui.dp(this, 18), Ui.dp(this, 16), Ui.dp(this, 18), Ui.dp(this, 18));
        panel.setBackground(Ui.rounded(Ui.SURFACE, 22, this));

        LinearLayout heading = Ui.row(this);
        TextView titleView = Ui.text(this, title, 20, Ui.TEXT, true);
        heading.addView(titleView, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        TextView close = Ui.text(this, "×", 25, Ui.MUTED, false);
        close.setGravity(Gravity.CENTER);
        close.setContentDescription("Close");
        close.setBackground(Ui.rounded(0xFFF1F5F9, 99, this));
        close.setOnClickListener(view -> dialog.dismiss());
        heading.addView(close, new LinearLayout.LayoutParams(Ui.dp(this, 38), Ui.dp(this, 38)));
        panel.addView(heading, Ui.matchWrap());

        if (subtitle != null && !subtitle.trim().isEmpty()) {
            TextView subtitleView = Ui.text(this, subtitle, 13, Ui.MUTED, false);
            Ui.margin(subtitleView, 0, 2, 42, 14);
            panel.addView(subtitleView);
        }
        panel.addView(body, Ui.matchWrap());

        dialog.setContentView(panel);
        dialog.setCanceledOnTouchOutside(true);
        modalOpen = true;
        dialog.setOnDismissListener(value -> modalOpen = false);
        dialog.setOnShowListener(value -> {
            Window window = dialog.getWindow();
            if (window == null) return;
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.dimAmount = 0.48f;
            window.setAttributes(attributes);
            window.setGravity(Gravity.BOTTOM);
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            window.getDecorView().setPadding(Ui.dp(this, 10), 0, Ui.dp(this, 10), Ui.dp(this, 10));
        });
    }

    private LinearLayout receivingChoice(String badge, String title, String detail, int accent, int soft, Runnable action) {
        LinearLayout row = Ui.row(this);
        row.setPadding(Ui.dp(this, 12), Ui.dp(this, 11), Ui.dp(this, 11), Ui.dp(this, 11));
        row.setMinimumHeight(Ui.dp(this, 68));
        row.setBackground(Ui.bordered(Ui.SURFACE, Ui.BORDER, 15, this));
        row.setClickable(true);
        row.setFocusable(true);
        row.setOnClickListener(view -> action.run());

        TextView badgeView = Ui.text(this, badge, badge.length() > 2 ? 9 : 11, accent, true);
        badgeView.setGravity(Gravity.CENTER);
        badgeView.setBackground(Ui.rounded(soft, 12, this));
        row.addView(badgeView, new LinearLayout.LayoutParams(Ui.dp(this, 42), Ui.dp(this, 42)));

        LinearLayout copy = Ui.column(this, 0);
        LinearLayout.LayoutParams copyParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        copyParams.setMargins(Ui.dp(this, 11), 0, Ui.dp(this, 8), 0);
        row.addView(copy, copyParams);
        copy.addView(Ui.text(this, title, 15, Ui.TEXT, true));
        TextView detailView = Ui.text(this, detail, 12, Ui.MUTED, false);
        detailView.setMaxLines(2);
        Ui.margin(detailView, 0, 2, 0, 0);
        copy.addView(detailView);

        TextView arrow = Ui.text(this, "›", 25, Ui.MUTED, false);
        arrow.setGravity(Gravity.CENTER);
        row.addView(arrow, new LinearLayout.LayoutParams(Ui.dp(this, 24), Ui.dp(this, 42)));
        return row;
    }

    private LinearLayout receivingSheetActions(Dialog dialog, String secondaryLabel, Runnable secondaryAction, String primaryLabel, Runnable primaryAction) {
        LinearLayout actions = Ui.row(this);
        Button secondary = Ui.button(this, secondaryLabel, false);
        secondary.setOnClickListener(view -> {
            dialog.dismiss();
            if (secondaryAction != null) scannerSubmitHandler.post(secondaryAction);
        });
        actions.addView(secondary, new LinearLayout.LayoutParams(0, Ui.dp(this, 48), 1));
        Button primary = Ui.button(this, primaryLabel, true);
        primary.setOnClickListener(view -> primaryAction.run());
        LinearLayout.LayoutParams primaryParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 48), 1.35f);
        primaryParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        actions.addView(primary, primaryParams);
        return actions;
    }

    private void showReceivingPurchaseOrderSearch() {
        EditText queryInput = input("PO, CTech ID, supplier, or reference", false);
        Dialog dialog = new Dialog(this);
        LinearLayout body = Ui.column(this, 0);
        TextView label = Ui.text(this, "Purchase order search", 12, Ui.MUTED, true);
        body.addView(label);
        Ui.margin(queryInput, 0, 6, 0, 12);
        body.addView(queryInput);
        body.addView(receivingSheetActions(dialog, "Back", this::showReceivingModeDialog, "Search", () -> {
                String query = queryInput.getText().toString().trim();
                if (query.isEmpty()) {
                    queryInput.setError("Enter a PO, supplier, CTech ID, or reference.");
                    return;
                }
                dialog.dismiss();
                searchReceivingPurchaseOrders(query);
            }));
        configureReceivingSheet(dialog, "Find purchase order", "Search open DataPlus POs", body);
        dialog.show();
        queryInput.requestFocus();
        if (dialog.getWindow() != null) dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
    }

    private void searchReceivingPurchaseOrders(String query) {
        showLoading("Searching open purchase orders…");
        api.get("/api/purchasing/receiving-search?q=" + Uri.encode(query), new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                JSONArray results = response.optJSONArray("purchaseOrders");
                renderDashboard();
                if (results == null || results.length() == 0) {
                    Dialog dialog = new Dialog(LauncherActivity.this);
                    LinearLayout body = Ui.column(LauncherActivity.this, 0);
                    TextView message = Ui.text(LauncherActivity.this, "No receivable purchase order matched “" + query + "”.", 14, Ui.MUTED, false);
                    body.addView(message);
                    Button again = Ui.button(LauncherActivity.this, "Search again", true);
                    again.setOnClickListener(view -> {
                        dialog.dismiss();
                        scannerSubmitHandler.post(LauncherActivity.this::showReceivingPurchaseOrderSearch);
                    });
                    LinearLayout.LayoutParams againParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(LauncherActivity.this, 48));
                    againParams.setMargins(0, Ui.dp(LauncherActivity.this, 14), 0, 0);
                    body.addView(again, againParams);
                    configureReceivingSheet(dialog, "No open PO found", "Try a different number or supplier", body);
                    dialog.show();
                    return;
                }
                showReceivingPurchaseOrderResults(results);
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to search purchase orders", error.getMessage(), () -> searchReceivingPurchaseOrders(query));
            }
        });
    }

    private void showReceivingPurchaseOrderResults(JSONArray results) {
        List<JSONObject> purchaseOrders = new ArrayList<>();
        for (int index = 0; index < results.length(); index++) {
            JSONObject po = results.optJSONObject(index);
            if (po != null && !po.optString("id").trim().isEmpty()) purchaseOrders.add(po);
        }
        if (purchaseOrders.isEmpty()) {
            showReceivingPurchaseOrderSearch();
            return;
        }
        Dialog dialog = new Dialog(this);
        LinearLayout body = Ui.column(this, 0);
        LinearLayout list = Ui.column(this, 0);
        for (int index = 0; index < purchaseOrders.size(); index++) {
            JSONObject po = purchaseOrders.get(index);
            String number = po.optString("poNumber", po.optString("id", "Purchase order"));
            String supplier = po.optString("supplier", "Supplier not recorded");
            String warehouse = po.optString("warehouseName", "Warehouse not assigned");
            String references = "";
            if (!po.optString("ctechId").isEmpty()) references = "CTech " + po.optString("ctechId");
            if (!po.optString("supplierOrderNumber").isEmpty()) references += (references.isEmpty() ? "" : " · ") + "Ref " + po.optString("supplierOrderNumber");
            String detail = supplier + " · " + warehouse + (references.isEmpty() ? "" : " · " + references);
            JSONObject selected = po;
            LinearLayout option = receivingChoice("PO", number, detail, Ui.PRIMARY, 0xFFEFF6FF, () -> {
                dialog.dismiss();
                scannerSubmitHandler.post(() -> chooseNativeReceivingWarehouse(selected, null, ""));
            });
            if (index > 0) Ui.margin(option, 0, 8, 0, 0);
            list.addView(option);
        }
        ScrollView scroll = new ScrollView(this);
        scroll.addView(list);
        int listHeight = Math.min(Ui.dp(this, 320), Ui.dp(this, purchaseOrders.size() * 78));
        body.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, listHeight));
        Button again = Ui.button(this, "Search again", false);
        again.setOnClickListener(view -> {
            dialog.dismiss();
            scannerSubmitHandler.post(this::showReceivingPurchaseOrderSearch);
        });
        LinearLayout.LayoutParams againParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 46));
        againParams.setMargins(0, Ui.dp(this, 10), 0, 0);
        body.addView(again, againParams);
        configureReceivingSheet(dialog, "Choose purchase order", purchaseOrders.size() + " open match" + (purchaseOrders.size() == 1 ? "" : "es"), body);
        dialog.show();
    }

    private List<JSONObject> receivingSuppliers(String query) {
        List<JSONObject> matches = new ArrayList<>();
        String needle = query == null ? "" : query.trim().toLowerCase(Locale.US);
        for (int index = 0; index < receivingVendors.length(); index++) {
            JSONObject vendor = receivingVendors.optJSONObject(index);
            if (vendor == null || vendor.optString("id").trim().isEmpty()) continue;
            String status = vendor.optString("status", "active").trim().toLowerCase(Locale.US);
            JSONObject retirement = vendor.optJSONObject("retirement");
            if ("retired".equals(status) || "deleted".equals(status) || (retirement != null && !retirement.optString("retiredAt").isEmpty())) continue;
            String searchable = (vendor.optString("name") + " " + vendor.optString("code")).toLowerCase(Locale.US);
            if (needle.isEmpty() || searchable.contains(needle)) matches.add(vendor);
        }
        matches.sort((left, right) -> left.optString("name").compareToIgnoreCase(right.optString("name")));
        return matches;
    }

    private void showReceivingSupplierSearch() {
        EditText queryInput = input("Supplier name or code", false);
        Dialog dialog = new Dialog(this);
        LinearLayout body = Ui.column(this, 0);
        TextView label = Ui.text(this, "Supplier search", 12, Ui.MUTED, true);
        body.addView(label);
        Ui.margin(queryInput, 0, 6, 0, 12);
        body.addView(queryInput);
        body.addView(receivingSheetActions(dialog, "Back", this::showReceivingModeDialog, "Search", () -> {
                String query = queryInput.getText().toString().trim();
                if (query.isEmpty()) {
                    queryInput.setError("Enter a supplier name or code.");
                    return;
                }
                List<JSONObject> matches = receivingSuppliers(query);
                if (matches.isEmpty()) {
                    queryInput.setError("No active supplier matched this search.");
                    return;
                }
                dialog.dismiss();
                showReceivingSupplierResults(matches);
            }));
        configureReceivingSheet(dialog, "Find supplier", "For an external or manual shipment", body);
        dialog.show();
        queryInput.requestFocus();
        if (dialog.getWindow() != null) dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
    }

    private void showReceivingSupplierResults(List<JSONObject> matches) {
        int limit = Math.min(50, matches.size());
        Dialog dialog = new Dialog(this);
        LinearLayout body = Ui.column(this, 0);
        LinearLayout list = Ui.column(this, 0);
        for (int index = 0; index < limit; index++) {
            JSONObject supplier = matches.get(index);
            String name = supplier.optString("name", "Supplier");
            String code = supplier.optString("code");
            JSONObject selected = supplier;
            LinearLayout option = receivingChoice("SUP", name, code.isEmpty() ? "Active supplier" : "Supplier code " + code, Ui.SUCCESS, Ui.SUCCESS_SOFT, () -> {
                dialog.dismiss();
                scannerSubmitHandler.post(() -> showExternalReceivingReference(selected));
            });
            if (index > 0) Ui.margin(option, 0, 8, 0, 0);
            list.addView(option);
        }
        ScrollView scroll = new ScrollView(this);
        scroll.addView(list);
        int listHeight = Math.min(Ui.dp(this, 320), Ui.dp(this, limit * 70));
        body.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, listHeight));
        Button again = Ui.button(this, "Search again", false);
        again.setOnClickListener(view -> {
            dialog.dismiss();
            scannerSubmitHandler.post(this::showReceivingSupplierSearch);
        });
        LinearLayout.LayoutParams againParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 46));
        againParams.setMargins(0, Ui.dp(this, 10), 0, 0);
        body.addView(again, againParams);
        configureReceivingSheet(dialog, "Choose supplier", matches.size() > limit ? "Showing the first " + limit + " matches" : limit + " active match" + (limit == 1 ? "" : "es"), body);
        dialog.show();
    }

    private void showExternalReceivingReference(JSONObject supplier) {
        EditText referenceInput = input("Optional PO, invoice, or shipment reference", false);
        Dialog dialog = new Dialog(this);
        LinearLayout body = Ui.column(this, 0);
        TextView supplierLabel = Ui.text(this, supplier.optString("name", "Supplier"), 14, Ui.TEXT, true);
        body.addView(supplierLabel);
        TextView optional = Ui.text(this, "Reference (optional)", 12, Ui.MUTED, true);
        Ui.margin(optional, 0, 12, 0, 6);
        body.addView(optional);
        body.addView(referenceInput, Ui.matchWrap());
        LinearLayout actions = receivingSheetActions(dialog, "Back", this::showReceivingSupplierSearch, "Continue", () -> {
            String reference = referenceInput.getText().toString().trim();
            dialog.dismiss();
            chooseNativeReceivingWarehouse(null, supplier, reference);
        });
        Ui.margin(actions, 0, 12, 0, 0);
        body.addView(actions);
        configureReceivingSheet(dialog, "External shipment", "Add a PO, invoice, or shipment reference if available", body);
        dialog.show();
    }

    private List<JSONObject> receivingWarehouses() {
        List<JSONObject> values = new ArrayList<>();
        for (int index = 0; index < warehouses.length(); index++) {
            JSONObject warehouse = warehouses.optJSONObject(index);
            if (warehouse == null || !warehouse.optBoolean("isPhysical", true) || !isPhysicalWarehouse(warehouse) || !warehouse.optBoolean("allowReceiving", true)) continue;
            String inventoryType = warehouse.optString("inventorySourceType").toLowerCase(Locale.US);
            if (inventoryType.contains("supplier_feed") || inventoryType.contains("supplier feed") || inventoryType.contains("dropship") || inventoryType.contains("virtual") || inventoryType.contains("transfer")) continue;
            values.add(warehouse);
        }
        return values;
    }

    private void chooseNativeReceivingWarehouse(JSONObject purchaseOrder, JSONObject supplier, String externalReference) {
        List<JSONObject> values = receivingWarehouses();
        if (values.isEmpty()) {
            showRetry("No receiving warehouse", "No active physical warehouse is configured to receive inventory.", LauncherActivity.this::showStartReceivingOptions);
            return;
        }
        String preferredName = purchaseOrder == null ? "" : purchaseOrder.optString("warehouseName");
        int preferredIndex = 0;
        for (int index = 0; index < values.size(); index++) {
            JSONObject warehouse = values.get(index);
            if ((!preferredName.isEmpty() && preferredName.equalsIgnoreCase(warehouseName(warehouse))) || (preferredName.isEmpty() && warehouse.optBoolean("isDefaultReceiving"))) {
                preferredIndex = index;
                if (!preferredName.isEmpty()) break;
            }
        }
        Dialog dialog = new Dialog(this);
        LinearLayout body = Ui.column(this, 0);
        LinearLayout list = Ui.column(this, 0);
        for (int index = 0; index < values.size(); index++) {
            JSONObject warehouse = values.get(index);
            boolean preferred = index == preferredIndex;
            JSONObject selected = warehouse;
            LinearLayout option = receivingChoice(preferred ? "✓" : "WH", warehouseName(warehouse), preferred ? "Recommended receiving location" : "Physical receiving location", preferred ? Ui.SUCCESS : Ui.PRIMARY, preferred ? Ui.SUCCESS_SOFT : 0xFFEFF6FF, () -> {
                dialog.dismiss();
                startNativeReceiving(selected, purchaseOrder, supplier, externalReference);
            });
            if (index > 0) Ui.margin(option, 0, 8, 0, 0);
            list.addView(option);
        }
        ScrollView scroll = new ScrollView(this);
        scroll.addView(list);
        int listHeight = Math.min(Ui.dp(this, 300), Ui.dp(this, values.size() * 70));
        body.addView(scroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, listHeight));
        configureReceivingSheet(dialog, "Receiving location", purchaseOrder == null ? "Where is this shipment being received?" : "Where is this purchase order being received?", body);
        dialog.show();
    }

    private void startNativeReceiving(JSONObject warehouse, JSONObject purchaseOrder, JSONObject supplier, String externalReference) {
        if (busy || !isOnline()) return;
        busy = true;
        showLoading(purchaseOrder == null ? "Starting external receiving…" : "Opening PO receiving…");
        JSONObject body = new JSONObject();
        try {
            body.put("warehouseId", warehouse.optString("id"));
            body.put("warehouseName", warehouseName(warehouse));
            body.put("reason", purchaseOrder == null ? "external_po_receipt" : "purchase_order_receipt");
            body.put("purchaseOrderId", purchaseOrder == null ? "" : purchaseOrder.optString("id"));
            body.put("supplierId", supplier == null ? "" : supplier.optString("id"));
            body.put("supplierName", supplier == null ? "" : supplier.optString("name"));
            body.put("externalPurchaseOrderNumber", purchaseOrder == null ? externalReference : "");
            body.put("user", user == null ? "Warehouse" : user.optString("name", user.optString("username", "Warehouse")));
        } catch (Exception ignored) {}
        api.post("/api/warehouse-audits", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                JSONObject audit = response.optJSONObject("audit");
                if (audit == null || audit.optString("id").isEmpty()) {
                    showRetry("Receiving session unavailable", "DataPlus did not return the new receiving record.", () -> startNativeReceiving(warehouse, purchaseOrder, supplier, externalReference));
                    return;
                }
                feedback(true);
                Toast.makeText(LauncherActivity.this, response.optString("message", "Receiving started."), Toast.LENGTH_SHORT).show();
                currentAudit = audit;
                dashboardMode = SCREEN_RECEIVING;
                openAudit(audit.optString("id"));
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to start receiving", error.getMessage(), () -> startNativeReceiving(warehouse, purchaseOrder, supplier, externalReference));
            }
        });
    }

    private LinearLayout auditCard(JSONObject audit) {
        LinearLayout card = Ui.card(this);
        card.setClickable(true);
        card.setFocusable(true);
        card.setOnClickListener(view -> openAudit(audit.optString("id")));
        LinearLayout heading = Ui.row(this);
        String reference = auditReference(audit);
        heading.addView(Ui.text(this, reference, 18, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        heading.addView(Ui.chip(this, reasonLabel(audit.optString("reason")), isReceivingReason(audit.optString("reason")) ? Ui.SUCCESS : Ui.PRIMARY, isReceivingReason(audit.optString("reason")) ? Ui.SUCCESS_SOFT : 0xFFEFF6FF));
        card.addView(heading);
        TextView warehouse = Ui.text(this, audit.optString("warehouseName", "Warehouse"), 14, Ui.TEXT, true);
        Ui.margin(warehouse, 0, 10, 0, 3);
        card.addView(warehouse);
        String detail = audit.optString("supplierName");
        if (!audit.optString("externalPurchaseOrderNumber").isEmpty()) detail += (detail.isEmpty() ? "" : " · ") + audit.optString("externalPurchaseOrderNumber");
        if (detail.isEmpty()) detail = "Tap to open scanner";
        card.addView(Ui.text(this, detail, 13, Ui.MUTED, false));

        JSONArray lines = audit.optJSONArray("lines");
        JSONArray unknowns = audit.optJSONArray("unknownBarcodes");
        int lineCount = audit.optInt("lineCount", lines == null ? 0 : lines.length());
        int unknownCount = audit.optInt("unknownCount", unknowns == null ? 0 : unknowns.length());
        TextView progress = Ui.text(this, lineCount + " SKU" + (lineCount == 1 ? "" : "s") + " counted" + (unknownCount > 0 ? " · " + unknownCount + " unknown" : ""), 12, Ui.MUTED, false);
        Ui.margin(progress, 0, 12, 0, 0);
        card.addView(progress);
        return card;
    }

    private void openAudit(String id) {
        if (id == null || id.trim().isEmpty()) return;
        showLoading("Opening native scanner…");
        api.get("/api/warehouse-audits/" + Uri.encode(id), new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                currentAudit = response.optJSONObject("audit");
                if (currentAudit == null) {
                    showRetry("Audit not found", "DataPlus did not return this audit.", () -> showDashboard(dashboardMode, false));
                    return;
                }
                scannerWorkspaceTab = "scan";
                receivingPostPromptVersion = "";
                dashboardMode = isReceivingReason(currentAudit.optString("reason")) ? SCREEN_RECEIVING : SCREEN_AUDITS;
                showScanner();
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to open scanner", error.getMessage(), () -> openAudit(id));
            }
        });
    }

    private void showScanner() {
        if (currentAudit == null) return;
        screen = SCREEN_SCANNER;
        modalOpen = false;
        busy = false;
        scannerCapture = null;
        scannerStatus = null;
        bottomNav.setVisibility(View.GONE);
        backButton.setVisibility(View.VISIBLE);
        accountButton.setVisibility(View.VISIBLE);
        toolbarTitle.setText("Scan items");
        configureBins();

        ScrollView scroll = new ScrollView(this);
        LinearLayout page = Ui.column(this, 0);
        page.setFocusableInTouchMode(true);
        page.setPadding(Ui.dp(this, 13), Ui.dp(this, 14), Ui.dp(this, 13), Ui.dp(this, 30));

        LinearLayout auditCard = Ui.card(this);
        LinearLayout heading = Ui.row(this);
        heading.addView(Ui.text(this, auditReference(currentAudit), 18, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        boolean receivingReview = "pending_review".equalsIgnoreCase(currentAudit.optString("status"));
        heading.addView(Ui.chip(this, receivingReview ? "Needs review" : "In progress",
            receivingReview ? Ui.WARNING : Ui.SUCCESS, receivingReview ? Ui.WARNING_SOFT : Ui.SUCCESS_SOFT));
        auditCard.addView(heading);
        TextView warehouse = Ui.text(this, currentAudit.optString("warehouseName", "Warehouse"), 14, Ui.TEXT, true);
        Ui.margin(warehouse, 0, 8, 0, 3);
        auditCard.addView(warehouse);
        auditCard.addView(Ui.text(this, reasonLabel(currentAudit.optString("reason")), 13, Ui.MUTED, false));
        TextView counted = Ui.text(this, auditProgressLabel(currentAudit), 13, Ui.MUTED, true);
        Ui.margin(counted, 0, 12, 0, 0);
        auditCard.addView(counted);
        if (isReceivingReason(currentAudit.optString("reason"))) {
            Button post = Ui.button(this, receivingReview ? "Review receipt" : "Post received stock", true);
            post.setOnClickListener(view -> reviewReceivedStock(false));
            Ui.margin(post, 0, 10, 0, 0);
            auditCard.addView(post, Ui.matchWrap());
        }
        page.addView(auditCard, Ui.matchWrap());

        boolean purchaseOrderReceiving = "purchase_order_receipt".equalsIgnoreCase(currentAudit.optString("reason"));
        if (purchaseOrderReceiving) addReceivingWorkspaceTabs(page);

        if (purchaseOrderReceiving && "items".equals(scannerWorkspaceTab)) {
            addPurchaseOrderItems(page);
        } else {

        LinearLayout scannerCard = Ui.card(this);
        scannerCard.setBackground(Ui.bordered(Ui.SURFACE, 0xFFBFDBFE, 18, this));
        LinearLayout scannerHeading = Ui.row(this);
        TextView scannerIcon = Ui.text(this, "▣", 24, Color.WHITE, true);
        scannerIcon.setGravity(Gravity.CENTER);
        scannerIcon.setBackground(Ui.rounded(Ui.PRIMARY, 15, this));
        scannerHeading.addView(scannerIcon, new LinearLayout.LayoutParams(Ui.dp(this, 52), Ui.dp(this, 52)));
        LinearLayout scannerTitle = Ui.column(this, 0);
        LinearLayout.LayoutParams scannerTitleParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        scannerTitleParams.setMargins(Ui.dp(this, 12), 0, 0, 0);
        scannerHeading.addView(scannerTitle, scannerTitleParams);
        scannerTitle.addView(Ui.text(this, "Hardware scanner ready", 17, Ui.TEXT, true));
        TextView instruction = Ui.text(this, "Press either G47 scan trigger. The item is confirmed before anything is saved.", 13, Ui.MUTED, false);
        Ui.margin(instruction, 0, 3, 0, 0);
        scannerTitle.addView(instruction);
        scannerCard.addView(scannerHeading);

        scannerCapture = scannerCaptureField("Waiting for barcode");
        LinearLayout.LayoutParams previewParams = Ui.matchWrap();
        previewParams.height = Ui.dp(this, 54);
        previewParams.setMargins(0, Ui.dp(this, 16), 0, 0);
        scannerCard.addView(scannerCapture, previewParams);

        scannerStatus = Ui.text(this, "Scanner input active · press either G47 trigger", 12, Ui.SUCCESS, true);
        Ui.margin(scannerStatus, 0, 8, 0, 0);
        scannerCard.addView(scannerStatus);

        TextView binLabel = Ui.text(this, "Current bin / location", 13, Ui.TEXT, true);
        Ui.margin(binLabel, 0, 16, 0, 6);
        scannerCard.addView(binLabel);
        Button binButton = Ui.button(this, selectedBin.isEmpty() ? "Choose bin" : "Bin " + selectedBin, false);
        binButton.setOnClickListener(view -> chooseBin());
        scannerCard.addView(binButton, Ui.matchWrap());

        LinearLayout fallbackRow = Ui.row(this);
        Button typeButton = Ui.button(this, "Type barcode", false);
        typeButton.setOnClickListener(view -> showManualBarcodeDialog());
        fallbackRow.addView(typeButton, new LinearLayout.LayoutParams(0, Ui.dp(this, 50), 1));
        Button webButton = Ui.button(this, "Camera & tools", false);
        webButton.setOnClickListener(view -> openWeb("/warehouse/mobile/audits/" + Uri.encode(currentAudit.optString("id"))));
        LinearLayout.LayoutParams webParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 50), 1);
        webParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        fallbackRow.addView(webButton, webParams);
        LinearLayout.LayoutParams fallbackParams = Ui.matchWrap();
        fallbackParams.setMargins(0, Ui.dp(this, 12), 0, 0);
        scannerCard.addView(fallbackRow, fallbackParams);

        List<JSONObject> missingUpcs = missingPurchaseOrderUpcLines();
        if (!missingUpcs.isEmpty()) {
            Button addUpc = Ui.button(this, "Add missing UPC (" + missingUpcs.size() + ")", false);
            addUpc.setOnClickListener(view -> showMissingPurchaseOrderUpcPicker());
            Ui.margin(addUpc, 0, 9, 0, 0);
            scannerCard.addView(addUpc, Ui.matchWrap());
        }

        LinearLayout.LayoutParams scannerParams = Ui.matchWrap();
        scannerParams.setMargins(0, Ui.dp(this, 12), 0, 0);
        page.addView(scannerCard, scannerParams);

        TextView recentTitle = Ui.text(this, "Recently counted", 17, Ui.TEXT, true);
        Ui.margin(recentTitle, 2, 20, 0, 8);
        page.addView(recentTitle);
        addRecentItems(page);
        }

        scroll.addView(page);
        setScreen(scroll);
        page.requestFocus();
        if (!purchaseOrderReceiving || "scan".equals(scannerWorkspaceTab)) focusScanner();
    }

    private void addReceivingWorkspaceTabs(LinearLayout page) {
        JSONArray expected = currentAudit.optJSONArray("purchaseOrderExpectedLines");
        int itemCount = expected == null ? 0 : expected.length();
        LinearLayout tabs = Ui.row(this);
        tabs.setPadding(Ui.dp(this, 4), Ui.dp(this, 4), Ui.dp(this, 4), Ui.dp(this, 4));
        tabs.setBackground(Ui.rounded(0xFFEFF3F8, 15, this));
        Button scanTab = Ui.button(this, "Scan", "scan".equals(scannerWorkspaceTab));
        scanTab.setOnClickListener(view -> {
            if (!"scan".equals(scannerWorkspaceTab)) {
                scannerWorkspaceTab = "scan";
                showScanner();
            }
        });
        tabs.addView(scanTab, new LinearLayout.LayoutParams(0, Ui.dp(this, 46), 1));
        Button itemsTab = Ui.button(this, "PO items (" + itemCount + ")", "items".equals(scannerWorkspaceTab));
        itemsTab.setOnClickListener(view -> {
            if (!"items".equals(scannerWorkspaceTab)) {
                scannerWorkspaceTab = "items";
                showScanner();
            }
        });
        LinearLayout.LayoutParams itemParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 46), 1.25f);
        itemParams.setMargins(Ui.dp(this, 6), 0, 0, 0);
        tabs.addView(itemsTab, itemParams);
        LinearLayout.LayoutParams tabsParams = Ui.matchWrap();
        tabsParams.setMargins(0, Ui.dp(this, 12), 0, 0);
        page.addView(tabs, tabsParams);
    }

    private void addPurchaseOrderItems(LinearLayout page) {
        JSONArray expected = currentAudit.optJSONArray("purchaseOrderExpectedLines");
        String poNumber = currentAudit.optString("linkedPurchaseOrderNumber", "Purchase order");
        int expectedUnits = 0;
        int receivedThisSession = 0;
        if (expected != null) {
            for (int index = 0; index < expected.length(); index++) {
                JSONObject line = expected.optJSONObject(index);
                if (line == null) continue;
                expectedUnits += Math.max(0, line.optInt("expectedQty", 0));
                receivedThisSession += purchaseOrderLineSessionQuantity(line);
            }
        }

        LinearLayout summary = Ui.card(this);
        LinearLayout summaryHeading = Ui.row(this);
        LinearLayout summaryCopy = Ui.column(this, 0);
        summaryCopy.addView(Ui.text(this, "Items on " + poNumber, 17, Ui.TEXT, true));
        TextView supplier = Ui.text(this, currentAudit.optString("supplierName", "PO supplier"), 13, Ui.MUTED, false);
        Ui.margin(supplier, 0, 3, 0, 0);
        summaryCopy.addView(supplier);
        summaryHeading.addView(summaryCopy, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        summaryHeading.addView(Ui.chip(this, receivedThisSession + " / " + expectedUnits, receivedThisSession >= expectedUnits ? Ui.SUCCESS : Ui.PRIMARY, receivedThisSession >= expectedUnits ? Ui.SUCCESS_SOFT : 0xFFEFF6FF));
        summary.addView(summaryHeading);
        TextView guidance = Ui.text(this, "Mixed delivery? Check the PO number on each item below. If a scan belongs to another open PO, DataPlus will stop and offer to switch POs.", 12, Ui.MUTED, false);
        Ui.margin(guidance, 0, 12, 0, 0);
        summary.addView(guidance);
        LinearLayout.LayoutParams summaryParams = Ui.matchWrap();
        summaryParams.setMargins(0, Ui.dp(this, 12), 0, 0);
        page.addView(summary, summaryParams);

        if (expected == null || expected.length() == 0) {
            LinearLayout empty = Ui.card(this);
            TextView message = Ui.text(this, "No open PO items were returned for this receiving session.", 14, Ui.MUTED, false);
            message.setGravity(Gravity.CENTER);
            empty.addView(message);
            LinearLayout.LayoutParams emptyParams = Ui.matchWrap();
            emptyParams.setMargins(0, Ui.dp(this, 10), 0, 0);
            page.addView(empty, emptyParams);
            return;
        }

        for (int index = 0; index < expected.length(); index++) {
            JSONObject line = expected.optJSONObject(index);
            if (line == null) continue;
            int openQuantity = Math.max(0, line.optInt("expectedQty", 0));
            int sessionQuantity = purchaseOrderLineSessionQuantity(line);
            int remainingQuantity = Math.max(0, openQuantity - sessionQuantity);
            int orderedQuantity = Math.max(0, line.optInt("orderedQty", openQuantity));
            int previouslyReceived = Math.max(0, line.optInt("receivedQty", 0));
            String sku = line.optString("sku", line.optString("vendorItemNumber", "PO item"));
            String title = line.optString("title", line.optString("description", sku));

            LinearLayout card = Ui.card(this);
            LinearLayout first = Ui.row(this);
            first.addView(Ui.text(this, sku.isEmpty() ? "PO item" : sku, 15, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            String status = sessionQuantity <= 0 ? "Awaiting" : remainingQuantity > 0 ? "Partial" : "Complete";
            int statusColor = sessionQuantity <= 0 ? Ui.MUTED : remainingQuantity > 0 ? Ui.WARNING : Ui.SUCCESS;
            int statusBackground = sessionQuantity <= 0 ? 0xFFF1F5F9 : remainingQuantity > 0 ? Ui.WARNING_SOFT : Ui.SUCCESS_SOFT;
            first.addView(Ui.chip(this, status, statusColor, statusBackground));
            card.addView(first);
            TextView itemTitle = Ui.text(this, title, 13, Ui.MUTED, false);
            Ui.margin(itemTitle, 0, 6, 0, 0);
            card.addView(itemTitle);
            TextView po = Ui.text(this, "PO " + poNumber, 12, Ui.PRIMARY, true);
            Ui.margin(po, 0, 8, 0, 0);
            card.addView(po);

            LinearLayout quantities = Ui.row(this);
            quantities.addView(factCard("Ordered", String.valueOf(orderedQuantity)), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            quantities.addView(new Space(this), new LinearLayout.LayoutParams(Ui.dp(this, 6), 1));
            quantities.addView(factCard("This delivery", String.valueOf(sessionQuantity)), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            quantities.addView(new Space(this), new LinearLayout.LayoutParams(Ui.dp(this, 6), 1));
            quantities.addView(factCard("Remaining", String.valueOf(remainingQuantity)), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            Ui.margin(quantities, 0, 10, 0, 0);
            card.addView(quantities);

            String identifiers = "Received before: " + previouslyReceived;
            if (!line.optString("upc").isEmpty()) identifiers += " · UPC " + line.optString("upc");
            if (!line.optString("vendorItemNumber").isEmpty()) identifiers += " · Vendor " + line.optString("vendorItemNumber");
            if (!line.optString("manufacturerSku").isEmpty()) identifiers += " · Mfr " + line.optString("manufacturerSku");
            TextView metadata = Ui.text(this, identifiers, 11, Ui.MUTED, false);
            Ui.margin(metadata, 0, 9, 0, 0);
            card.addView(metadata);

            LinearLayout.LayoutParams cardParams = Ui.matchWrap();
            cardParams.setMargins(0, Ui.dp(this, 9), 0, 0);
            page.addView(card, cardParams);
        }
    }

    private int purchaseOrderLineSessionQuantity(JSONObject expectedLine) {
        if (expectedLine == null || currentAudit == null) return 0;
        JSONArray countedLines = currentAudit.optJSONArray("lines");
        if (countedLines == null) return 0;
        String expectedId = expectedLine.optString("id");
        int expectedIndex = expectedLine.optInt("lineIndex", -1);
        String expectedSku = expectedLine.optString("sku").trim();
        int quantity = 0;
        for (int index = 0; index < countedLines.length(); index++) {
            JSONObject counted = countedLines.optJSONObject(index);
            if (counted == null) continue;
            String countedId = counted.optString("receivingPurchaseOrderLineId");
            int countedIndex = counted.optInt("receivingPurchaseOrderLineIndex", -2);
            boolean exact = !expectedId.isEmpty() && expectedId.equals(countedId);
            boolean indexed = expectedIndex >= 0 && expectedIndex == countedIndex;
            boolean skuFallback = expectedId.isEmpty() && expectedIndex < 0 && !expectedSku.isEmpty() && expectedSku.equalsIgnoreCase(counted.optString("sku"));
            if (exact || indexed || skuFallback) quantity += Math.max(0, counted.optInt("countedQty", counted.optInt("count", 0)));
        }
        return quantity;
    }

    private void addRecentItems(LinearLayout page) {
        JSONArray lines = currentAudit.optJSONArray("lines");
        if (lines == null || lines.length() == 0) {
            LinearLayout empty = Ui.card(this);
            TextView text = Ui.text(this, "Scan the first UPC to begin.", 14, Ui.MUTED, false);
            text.setGravity(Gravity.CENTER);
            empty.addView(text, Ui.matchWrap());
            page.addView(empty, Ui.matchWrap());
            return;
        }
        int shown = 0;
        for (int index = lines.length() - 1; index >= 0 && shown < 6; index--, shown++) {
            JSONObject line = lines.optJSONObject(index);
            if (line == null) continue;
            LinearLayout card = Ui.card(this);
            LinearLayout first = Ui.row(this);
            first.addView(Ui.text(this, line.optString("sku", line.optString("barcode", "Item")), 15, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            int quantity = Math.max(0, line.optInt("countedQty", line.optInt("count", 0)));
            first.addView(Ui.chip(this, "Qty " + quantity, Ui.PRIMARY, 0xFFEFF6FF));
            card.addView(first);
            TextView title = Ui.text(this, line.optString("title", "Counted item"), 13, Ui.MUTED, false);
            Ui.margin(title, 0, 6, 0, 0);
            card.addView(title);
            JSONObject lastScan = line.optJSONObject("lastPackageScan");
            String detail = lastScan == null ? "UOM " + line.optString("uomName", line.optString("uom", "Each"))
                : "Last scan · " + lastScan.optInt("count") + " " + lastScan.optString("uom")
                    + ("EA".equals(lastScan.optString("uom")) ? "" : " × " + lastScan.optInt("unitsPerPack") + " = " + lastScan.optInt("pieces") + " pieces");
            if (!line.optString("locationBin").isEmpty()) detail += " · Bin " + line.optString("locationBin");
            TextView metadata = Ui.text(this, detail, 12, Ui.MUTED, false);
            Ui.margin(metadata, 0, 7, 0, 0);
            card.addView(metadata);
            if ("purchase_order_receipt".equalsIgnoreCase(currentAudit.optString("reason"))
                && line.optString("catalogBarcode").trim().isEmpty()) {
                Button addUpc = Ui.button(this, "Add missing UPC", false);
                addUpc.setOnClickListener(view -> showAddPurchaseOrderUpcDialog(line));
                Ui.margin(addUpc, 0, 9, 0, 0);
                card.addView(addUpc, Ui.matchWrap());
            }
            LinearLayout.LayoutParams params = Ui.matchWrap();
            params.setMargins(0, shown == 0 ? 0 : Ui.dp(this, 8), 0, 0);
            page.addView(card, params);
        }
    }

    private List<JSONObject> missingPurchaseOrderUpcLines() {
        List<JSONObject> missing = new ArrayList<>();
        if (currentAudit == null || !"purchase_order_receipt".equalsIgnoreCase(currentAudit.optString("reason"))) return missing;
        JSONArray expected = currentAudit.optJSONArray("purchaseOrderExpectedLines");
        if (expected == null) return missing;
        for (int index = 0; index < expected.length(); index++) {
            JSONObject line = expected.optJSONObject(index);
            if (line == null || line.optString("id").trim().isEmpty() || line.optString("sku").trim().isEmpty()) continue;
            if (line.optString("catalogBarcode").trim().isEmpty()) missing.add(line);
        }
        return missing;
    }

    private void showMissingPurchaseOrderUpcPicker() {
        List<JSONObject> missing = missingPurchaseOrderUpcLines();
        if (missing.isEmpty()) {
            Toast.makeText(this, "Every PO item already has a catalog UPC.", Toast.LENGTH_SHORT).show();
            focusScanner();
            return;
        }
        if (missing.size() == 1) {
            showAddPurchaseOrderUpcDialog(missing.get(0));
            return;
        }
        String[] labels = new String[missing.size()];
        for (int index = 0; index < missing.size(); index++) {
            JSONObject line = missing.get(index);
            String title = line.optString("title", line.optString("description"));
            labels[index] = line.optString("sku") + (title.isEmpty() ? "" : " — " + title);
        }
        boolean[] selected = new boolean[]{false};
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Choose the PO item")
            .setMessage("Select the item, then scan the UPC printed on the product.")
            .setItems(labels, (value, which) -> {
                selected[0] = true;
                modalOpen = false;
                value.dismiss();
                scannerSubmitHandler.post(() -> showAddPurchaseOrderUpcDialog(missing.get(which)));
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> {
            if (!selected[0]) {
                modalOpen = false;
                focusScanner();
            }
        });
        dialog.show();
    }

    private void showAddPurchaseOrderUpcDialog(JSONObject line) {
        if (line == null || currentAudit == null) return;
        modalOpen = true;
        EditText upcInput = input("Scan or type UPC", false);
        upcInput.setInputType(InputType.TYPE_CLASS_NUMBER);
        upcInput.setSingleLine(true);
        TextView error = Ui.text(this, "", 13, Ui.ERROR, true);
        error.setVisibility(View.GONE);
        LinearLayout wrapper = Ui.column(this, 0);
        wrapper.setPadding(Ui.dp(this, 20), Ui.dp(this, 4), Ui.dp(this, 20), 0);
        wrapper.addView(Ui.text(this, line.optString("sku", "PO item"), 16, Ui.TEXT, true), Ui.matchWrap());
        String title = line.optString("title", line.optString("description"));
        if (!title.isEmpty()) {
            TextView titleView = Ui.text(this, title, 13, Ui.MUTED, false);
            Ui.margin(titleView, 0, 4, 0, 10);
            wrapper.addView(titleView, Ui.matchWrap());
        }
        wrapper.addView(upcInput, Ui.matchWrap());
        Ui.margin(error, 0, 8, 0, 0);
        wrapper.addView(error, Ui.matchWrap());
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Add missing UPC")
            .setMessage("Scan the 8, 12, 13, or 14 digit UPC. DataPlus will reject a UPC already assigned to another SKU.")
            .setView(wrapper)
            .setPositiveButton("Save UPC", null)
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            busy = false;
            focusScanner();
        });
        dialog.setOnShowListener(value -> {
            Button save = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
            save.setOnClickListener(view -> {
                String upc = upcInput.getText().toString().replaceAll("\\D", "");
                if (!(upc.length() == 8 || upc.length() == 12 || upc.length() == 13 || upc.length() == 14)) {
                    error.setText("Scan or enter a valid 8, 12, 13, or 14 digit UPC.");
                    error.setVisibility(View.VISIBLE);
                    return;
                }
                String lineKey = line.optString("id").trim();
                if (lineKey.isEmpty()) {
                    error.setText("This PO line is missing its DataPlus identifier. Refresh the receiving session.");
                    error.setVisibility(View.VISIBLE);
                    return;
                }
                busy = true;
                save.setEnabled(false);
                save.setText("Saving…");
                JSONObject body = new JSONObject();
                try {
                    body.put("upc", upc);
                    body.put("user", user == null ? "Warehouse" : user.optString("name", user.optString("username", "Warehouse")));
                } catch (Exception ignored) {}
                api.post("/api/warehouse-audits/" + Uri.encode(currentAudit.optString("id")) + "/lines/" + Uri.encode(lineKey) + "/upc", body, new ApiClient.Callback() {
                    @Override public void onSuccess(JSONObject response) {
                        busy = false;
                        JSONObject audit = response.optJSONObject("audit");
                        if (audit != null) currentAudit = audit;
                        feedback(true);
                        Toast.makeText(LauncherActivity.this, response.optString("message", "UPC saved."), Toast.LENGTH_SHORT).show();
                        dialog.dismiss();
                        showScanner();
                    }
                    @Override public void onError(ApiClient.ApiException apiError) {
                        busy = false;
                        if (apiError.isUnauthorized()) {
                            dialog.dismiss();
                            showLogin();
                            return;
                        }
                        feedback(false);
                        error.setText(apiError.getMessage());
                        error.setVisibility(View.VISIBLE);
                        save.setEnabled(true);
                        save.setText("Save UPC");
                    }
                });
            });
            upcInput.requestFocus();
            dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        });
        dialog.show();
    }

    private void configureBins() {
        activeBins = new ArrayList<>();
        JSONObject warehouse = selectedWarehouse();
        JSONArray bins = warehouse == null ? null : warehouse.optJSONArray("bins");
        if (bins != null) {
            for (int index = 0; index < bins.length(); index++) {
                JSONObject bin = bins.optJSONObject(index);
                if (bin != null && bin.optBoolean("active", true) && !bin.optString("code").trim().isEmpty()) activeBins.add(bin);
            }
        }
        String auditId = currentAudit.optString("id");
        String saved = preferences.getString("bin_" + auditId, "");
        selectedBin = saved == null ? "" : saved;
        if (!selectedBin.isEmpty() && activeBins.stream().noneMatch(bin -> selectedBin.equals(bin.optString("code")))) selectedBin = "";
        if (selectedBin.isEmpty() && !activeBins.isEmpty()) {
            JSONObject preferred = activeBins.stream().filter(bin -> bin.optBoolean("isDefault", false)).findFirst().orElse(activeBins.get(0));
            selectedBin = preferred.optString("code");
        }
    }

    private JSONObject selectedWarehouse() {
        if (currentAudit == null) return null;
        String id = currentAudit.optString("warehouseId");
        String name = currentAudit.optString("warehouseName");
        for (int index = 0; index < warehouses.length(); index++) {
            JSONObject warehouse = warehouses.optJSONObject(index);
            if (warehouse == null) continue;
            if (!id.isEmpty() && id.equals(warehouse.optString("id"))) return warehouse;
            if (!name.isEmpty() && name.equalsIgnoreCase(warehouse.optString("name"))) return warehouse;
        }
        return null;
    }

    private boolean binRequired() {
        JSONObject warehouse = selectedWarehouse();
        return warehouse != null && warehouse.optBoolean("requireBinValidation", false);
    }

    private void chooseBin() {
        modalOpen = true;
        if (!activeBins.isEmpty()) {
            String[] labels = new String[activeBins.size()];
            int selectedIndex = -1;
            for (int index = 0; index < activeBins.size(); index++) {
                JSONObject bin = activeBins.get(index);
                labels[index] = bin.optString("code") + (bin.optString("name").isEmpty() ? "" : " — " + bin.optString("name"));
                if (selectedBin.equals(bin.optString("code"))) selectedIndex = index;
            }
            AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("Choose warehouse bin")
                .setSingleChoiceItems(labels, selectedIndex, (value, which) -> {
                    selectedBin = activeBins.get(which).optString("code");
                    saveSelectedBin();
                    value.dismiss();
                    modalOpen = false;
                    showScanner();
                })
                .setNegativeButton("Cancel", null)
                .create();
            dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
            dialog.show();
            return;
        }
        EditText input = input("Bin or location", false);
        input.setText(selectedBin);
        LinearLayout wrapper = Ui.column(this, 0);
        wrapper.setPadding(Ui.dp(this, 20), Ui.dp(this, 4), Ui.dp(this, 20), 0);
        wrapper.addView(input, Ui.matchWrap());
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Bin or location")
            .setMessage(binRequired() ? "This warehouse requires a valid configured bin." : "Enter the location saved with the next scan.")
            .setView(wrapper)
            .setPositiveButton("Use location", (value, which) -> {
                selectedBin = input.getText().toString().trim();
                saveSelectedBin();
                modalOpen = false;
                showScanner();
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
        dialog.show();
    }

    private void saveSelectedBin() {
        if (currentAudit != null) preferences.edit().putString("bin_" + currentAudit.optString("id"), selectedBin).apply();
    }

    private void showManualBarcodeDialog() {
        modalOpen = true;
        EditText input = input("SKU or UPC", false);
        input.setInputType(InputType.TYPE_CLASS_TEXT);
        LinearLayout wrapper = Ui.column(this, 0);
        wrapper.setPadding(Ui.dp(this, 20), Ui.dp(this, 4), Ui.dp(this, 20), 0);
        wrapper.addView(input, Ui.matchWrap());
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Type a barcode")
            .setView(wrapper)
            .setPositiveButton("Look up", (value, which) -> {
                String barcode = input.getText().toString().trim();
                modalOpen = false;
                if (!barcode.isEmpty()) lookupBarcode(barcode);
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
        dialog.setOnShowListener(value -> {
            input.requestFocus();
            dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        });
        dialog.show();
    }

    private void lookupBarcode(String rawBarcode) {
        String barcode = normalizedScannerValue(rawBarcode);
        if (barcode.isEmpty() || currentAudit == null || busy) return;
        if (!isOnline()) {
            scannerMessage("Offline — reconnect before scanning.", false);
            feedback(false);
            return;
        }
        if (binRequired() && selectedBin.isEmpty()) {
            scannerMessage("Choose a valid bin before scanning.", false);
            feedback(false);
            chooseBin();
            return;
        }
        busy = true;
        scannerMessage("Looking up " + barcode + "…", true);
        JSONObject body = new JSONObject();
        try { body.put("barcode", barcode).put("packagingAware", true); } catch (Exception ignored) {}
        api.post("/api/warehouse-audits/" + Uri.encode(currentAudit.optString("id")) + "/lookup", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                if (response.optBoolean("matched", false)) {
                    boolean linkedPurchaseOrder = "purchase_order_receipt".equalsIgnoreCase(currentAudit.optString("reason"));
                    if (linkedPurchaseOrder && !response.optBoolean("purchaseOrderLineMatched", false)) {
                        feedback(false);
                        showPurchaseOrderMismatch(barcode, response);
                    } else {
                        feedback(true);
                        showScanConfirmation(barcode, response);
                    }
                } else {
                    feedback(false);
                    showUnknownBarcode(barcode, response.optString("message", "Product not found."));
                }
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else {
                    scannerMessage(error.getMessage(), false);
                    feedback(false);
                    focusScanner();
                }
            }
        });
    }

    private void showPurchaseOrderMismatch(String barcode, JSONObject response) {
        modalOpen = true;
        Dialog dialog = bottomDialog();
        LinearLayout sheet = Ui.column(this, 0);
        sheet.setPadding(Ui.dp(this, 20), Ui.dp(this, 12), Ui.dp(this, 20), Ui.dp(this, 24));
        sheet.setBackground(Ui.rounded(Ui.SURFACE, 24, this));
        View handle = new View(this);
        handle.setBackground(Ui.rounded(0xFFD1D5DB, 99, this));
        LinearLayout.LayoutParams handleParams = new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 5));
        handleParams.gravity = Gravity.CENTER_HORIZONTAL;
        sheet.addView(handle, handleParams);
        String currentPo = currentAudit.optString("linkedPurchaseOrderNumber", "this PO");
        TextView title = Ui.text(this, "Not on " + currentPo, 20, Ui.TEXT, true);
        Ui.margin(title, 0, 17, 0, 5);
        sheet.addView(title);
        JSONObject product = response.optJSONObject("product");
        String sku = product == null ? barcode : product.optString("sku", barcode);
        String productTitle = product == null ? "Catalog item" : product.optString("title", "Catalog item");
        sheet.addView(Ui.text(this, sku + " · " + productTitle, 14, Ui.MUTED, false));
        TextView warning = Ui.text(this, "Nothing was received. This prevents a mixed delivery item from being posted to the wrong purchase order.", 13, Ui.WARNING, true);
        warning.setPadding(Ui.dp(this, 13), Ui.dp(this, 12), Ui.dp(this, 13), Ui.dp(this, 12));
        warning.setBackground(Ui.bordered(Ui.WARNING_SOFT, 0xFFFCD34D, 13, this));
        Ui.margin(warning, 0, 14, 0, 0);
        sheet.addView(warning);

        JSONArray candidates = response.optJSONArray("otherPurchaseOrders");
        if (candidates != null && candidates.length() > 0) {
            TextView found = Ui.text(this, "Open PO matches", 13, Ui.TEXT, true);
            Ui.margin(found, 0, 16, 0, 7);
            sheet.addView(found);
            int limit = Math.min(4, candidates.length());
            for (int index = 0; index < limit; index++) {
                JSONObject candidate = candidates.optJSONObject(index);
                if (candidate == null) continue;
                String number = candidate.optString("purchaseOrderNumber", candidate.optString("purchaseOrderId", "Open PO"));
                String detail = candidate.optString("supplier", "Supplier") + " · " + Math.max(0, candidate.optInt("remainingQty", 0)) + " open";
                JSONObject selected = candidate;
                LinearLayout option = receivingChoice("PO", number, detail, Ui.PRIMARY, 0xFFEFF6FF, () -> {
                    dialog.dismiss();
                    openReceivingPurchaseOrderForScan(selected, barcode);
                });
                if (index > 0) Ui.margin(option, 0, 7, 0, 0);
                sheet.addView(option);
            }
        } else {
            TextView help = Ui.text(this, "Open the correct PO from Receiving, or review this item as an extra in the full DataPlus workflow.", 13, Ui.MUTED, false);
            Ui.margin(help, 0, 14, 0, 0);
            sheet.addView(help);
        }

        LinearLayout actions = Ui.row(this);
        Button stay = Ui.button(this, "Stay on this PO", false);
        stay.setOnClickListener(view -> dialog.dismiss());
        actions.addView(stay, new LinearLayout.LayoutParams(0, Ui.dp(this, 50), 1));
        Button receiving = Ui.button(this, "All receiving", true);
        receiving.setOnClickListener(view -> {
            dialog.dismiss();
            showDashboard(SCREEN_RECEIVING, true);
        });
        LinearLayout.LayoutParams receivingParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 50), 1);
        receivingParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        actions.addView(receiving, receivingParams);
        Ui.margin(actions, 0, 16, 0, 0);
        sheet.addView(actions);
        dialog.setContentView(sheet);
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            busy = false;
            focusScanner();
        });
        dialog.show();
        sizeBottomDialog(dialog);
    }

    private void openReceivingPurchaseOrderForScan(JSONObject candidate, String barcode) {
        if (candidate == null || busy) return;
        String purchaseOrderId = candidate.optString("purchaseOrderId");
        if (purchaseOrderId.isEmpty()) return;
        busy = true;
        showLoading("Opening " + candidate.optString("purchaseOrderNumber", "purchase order") + "…");
        JSONObject body = new JSONObject();
        try {
            body.put("warehouseId", currentAudit == null ? "" : currentAudit.optString("warehouseId"));
            body.put("warehouseName", currentAudit == null ? "" : currentAudit.optString("warehouseName"));
            body.put("reason", "purchase_order_receipt");
            body.put("purchaseOrderId", purchaseOrderId);
            body.put("user", user == null ? "Warehouse" : user.optString("name", user.optString("username", "Warehouse")));
        } catch (Exception ignored) {}
        api.post("/api/warehouse-audits", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                JSONObject audit = response.optJSONObject("audit");
                if (audit == null || audit.optString("id").isEmpty()) {
                    showRetry("PO receiving unavailable", "DataPlus did not return the receiving session.", () -> openReceivingPurchaseOrderForScan(candidate, barcode));
                    return;
                }
                currentAudit = audit;
                scannerWorkspaceTab = "scan";
                dashboardMode = SCREEN_RECEIVING;
                showScanner();
                scannerSubmitHandler.postDelayed(() -> lookupBarcode(barcode), 180);
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to open purchase order", error.getMessage(), () -> openReceivingPurchaseOrderForScan(candidate, barcode));
            }
        });
    }

    private void showScanConfirmation(String barcode, JSONObject response) {
        JSONObject product = response.optJSONObject("product");
        if (product == null) {
            showUnknownBarcode(barcode, "Product details were not returned.");
            return;
        }
        modalOpen = true;
        Dialog dialog = bottomDialog();
        LinearLayout sheet = Ui.column(this, 0);
        sheet.setPadding(Ui.dp(this, 20), Ui.dp(this, 12), Ui.dp(this, 20), Ui.dp(this, 24));
        sheet.setBackground(Ui.rounded(Ui.SURFACE, 24, this));

        View handle = new View(this);
        handle.setBackground(Ui.rounded(0xFFD1D5DB, 99, this));
        LinearLayout.LayoutParams handleParams = new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 5));
        handleParams.gravity = Gravity.CENTER_HORIZONTAL;
        sheet.addView(handle, handleParams);

        TextView title = Ui.text(this, "Confirm scanned item", 20, Ui.TEXT, true);
        Ui.margin(title, 0, 17, 0, 4);
        sheet.addView(title);
        sheet.addView(Ui.text(this, response.optString("message", "Confirm the receiving quantity."), 14, Ui.MUTED, false));

        LinearLayout productCard = Ui.card(this);
        productCard.setBackground(Ui.bordered(0xFFF0FDF4, 0xFFA7F3D0, 16, this));
        LinearLayout productHeader = Ui.row(this);
        productHeader.addView(Ui.text(this, product.optString("sku", barcode), 18, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        productHeader.addView(Ui.chip(this, response.optBoolean("catalogResolved", true) ? "Matched" : "PO matched", Ui.SUCCESS, Ui.SUCCESS_SOFT));
        productCard.addView(productHeader);
        TextView productTitle = Ui.text(this, product.optString("title", "Catalog item"), 14, Ui.MUTED, false);
        Ui.margin(productTitle, 0, 7, 0, 8);
        productCard.addView(productTitle);
        if (!barcode.equals(product.optString("sku"))) productCard.addView(Ui.text(this, "Scanned " + barcode, 12, Ui.MUTED, false));
        LinearLayout.LayoutParams productParams = Ui.matchWrap();
        productParams.setMargins(0, Ui.dp(this, 16), 0, 0);
        sheet.addView(productCard, productParams);

        JSONArray unitOptions = response.optJSONArray("packagingUnits");
        JSONObject savedPack = response.optJSONObject("packBarcode");
        boolean packagingEnabled = unitOptions != null && unitOptions.length() > 0;
        String suggestedUom = savedPack == null ? product.optString("uom", "EA") : savedPack.optString("uom", "EA");
        String defaultUom = warehouseCountUomLabel(unitOptions, suggestedUom) == null ? "EA" : suggestedUom;
        int defaultPack = Math.max(1, savedPack == null ? product.optInt("casePack", 1) : savedPack.optInt("unitsPerPack", 1));
        TextView unitLabel = Ui.text(this, "Unit of measure", 14, Ui.TEXT, true);
        Ui.margin(unitLabel, 0, 10, 0, 4);
        sheet.addView(unitLabel);
        String defaultLabel = warehouseCountUomLabel(unitOptions, defaultUom);
        Button uom = Ui.button(this, (defaultLabel == null ? "Each (EA)" : defaultLabel) + " ▾", false);
        uom.setTag(defaultUom);
        uom.setEnabled(packagingEnabled);
        sheet.addView(uom);

        LinearLayout packFields = Ui.column(this, 0);
        EditText packSize = quickSkuField(packFields, "Pieces per unit", String.valueOf(defaultPack), InputType.TYPE_CLASS_NUMBER);
        Button addMasterBarcode = Ui.button(this, "Add master barcode", false);
        packFields.addView(addMasterBarcode);
        LinearLayout masterField = Ui.column(this, 0);
        EditText masterBarcode = quickSkuField(masterField, "Master UPC or GTIN (optional)", "", InputType.TYPE_CLASS_TEXT);
        masterBarcode.setSingleLine(true);
        masterBarcode.setOnEditorActionListener((view, action, event) -> true);
        masterField.setVisibility(View.GONE);
        packFields.addView(masterField);
        addMasterBarcode.setVisibility(savedPack != null || !response.optBoolean("catalogResolved", true) ? View.GONE : View.VISIBLE);
        addMasterBarcode.setOnClickListener(view -> {
            addMasterBarcode.setVisibility(View.GONE);
            masterField.setVisibility(View.VISIBLE);
            masterBarcode.requestFocus();
        });
        sheet.addView(packFields);
        TextView quantityLabel = Ui.text(this, isReceivingReason(currentAudit.optString("reason")) ? "Quantity to receive" : "Counted quantity", 16, Ui.TEXT, true);
        Ui.margin(quantityLabel, 0, 20, 0, 3);
        sheet.addView(quantityLabel);
        String binNote = selectedBin.isEmpty() ? "Confirm before this scan changes the audit." : "Bin " + selectedBin + " · confirm before saving.";
        sheet.addView(Ui.text(this, binNote, 12, Ui.MUTED, false));

        LinearLayout quantityRow = Ui.row(this);
        Button minus = Ui.button(this, "−", false);
        quantityRow.addView(minus, new LinearLayout.LayoutParams(Ui.dp(this, 54), Ui.dp(this, 54)));
        EditText quantity = input("1", false);
        quantity.setText("1");
        quantity.setGravity(Gravity.CENTER);
        quantity.setTextSize(19);
        quantity.setTypeface(Typeface.DEFAULT_BOLD);
        quantity.setInputType(InputType.TYPE_CLASS_NUMBER);
        LinearLayout.LayoutParams quantityParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 54), 1);
        quantityParams.setMargins(Ui.dp(this, 8), 0, Ui.dp(this, 8), 0);
        quantityRow.addView(quantity, quantityParams);
        Button plus = Ui.button(this, "+", false);
        quantityRow.addView(plus, new LinearLayout.LayoutParams(Ui.dp(this, 54), Ui.dp(this, 54)));
        Ui.margin(quantityRow, 0, 13, 0, 0);
        sheet.addView(quantityRow);
        minus.setOnClickListener(view -> quantity.setText(String.valueOf(Math.max(1, parseQuantity(quantity) - 1))));
        plus.setOnClickListener(view -> quantity.setText(String.valueOf(Math.min(100000, parseQuantity(quantity) + 1))));

        TextView total = Ui.text(this, "", 15, Ui.SUCCESS, true);
        total.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        Ui.margin(total, 0, 8, 0, 0);
        sheet.addView(total);
        Runnable updateTotal = () -> {
            boolean each = "EA".equals(uom.getTag());
            packFields.setVisibility(each ? View.GONE : View.VISIBLE);
            int count = quickSkuWholeNumber(quantity);
            int pack = each ? 1 : quickSkuWholeNumber(packSize);
            long pieces = (long) count * pack;
            total.setText(pieces > 0 ? (each ? "" : count + " × " + pack + " = ") + pieces + (pieces == 1 ? " piece" : " pieces") : "Enter quantity and pieces per unit.");
        };
        TextWatcher countWatcher = new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence value, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence value, int start, int before, int count) { updateTotal.run(); }
            @Override public void afterTextChanged(Editable value) {}
        };
        quantity.addTextChangedListener(countWatcher);
        packSize.addTextChangedListener(countWatcher);
        uom.setOnClickListener(view -> {
            PopupMenu options = new PopupMenu(this, uom);
            for (int index = 0; index < unitOptions.length(); index++) {
                JSONObject option = unitOptions.optJSONObject(index);
                if (option != null) options.getMenu().add(0, index + 1, index, option.optString("label") + " (" + option.optString("code") + ")");
            }
            options.setOnMenuItemClickListener(item -> {
                JSONObject option = unitOptions.optJSONObject(item.getItemId() - 1);
                if (option == null) return false;
                String code = option.optString("code");
                if (!code.equals(uom.getTag())) {
                    uom.setTag(code);
                    uom.setText(item.getTitle() + " ▾");
                    packSize.setText(code.equals(defaultUom) ? String.valueOf(defaultPack) : "");
                }
                updateTotal.run();
                return true;
            });
            options.show();
        });
        updateTotal.run();

        TextView errorText = Ui.text(this, "", 13, Ui.ERROR, true);
        errorText.setVisibility(View.GONE);
        Ui.margin(errorText, 0, 10, 0, 0);
        sheet.addView(errorText);

        LinearLayout actions = Ui.row(this);
        Button cancel = Ui.button(this, "Cancel", false);
        actions.addView(cancel, new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1));
        Button confirm = Ui.button(this, isReceivingReason(currentAudit.optString("reason")) ? "Receive quantity" : "Add count", true);
        LinearLayout.LayoutParams confirmParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1);
        confirmParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        actions.addView(confirm, confirmParams);
        Ui.margin(actions, 0, 18, 0, 0);
        cancel.setOnClickListener(view -> dialog.dismiss());
        String clientScanId = UUID.randomUUID().toString();
        confirm.setOnClickListener(view -> {
            String countUom = String.valueOf(uom.getTag());
            boolean each = "EA".equals(countUom);
            int count = quickSkuWholeNumber(quantity);
            int piecesPerUnit = each ? 1 : quickSkuWholeNumber(packSize);
            if (count < 1 || piecesPerUnit < 1 || (long) count * piecesPerUnit > 100000) {
                errorText.setText("Use whole numbers and a total of 1 to 100,000 pieces.");
                errorText.setVisibility(View.VISIBLE);
                return;
            }
            cancel.setEnabled(false);
            confirm.setEnabled(false);
            confirm.setText("Saving…");
            JSONObject body = new JSONObject();
            try {
                body.put("barcode", barcode).put("quantity", count).put("locationBin", selectedBin);
                if (packagingEnabled) body.put("packagingAware", true).put("clientScanId", clientScanId)
                    .put("confirmedSku", product.optString("sku")).put("countUom", countUom).put("unitsPerPack", piecesPerUnit)
                    .put("masterBarcode", each ? "" : masterBarcode.getText().toString().trim());
            } catch (Exception invalid) {
                cancel.setEnabled(true);
                confirm.setEnabled(true);
                confirm.setText(isReceivingReason(currentAudit.optString("reason")) ? "Receive quantity" : "Add count");
                errorText.setText("The scan details could not be prepared.");
                errorText.setVisibility(View.VISIBLE);
                return;
            }
            dialog.setCancelable(false);
            saveScan(body, dialog, errorText, cancel, confirm);
        });

        LinearLayout layout = Ui.column(this, 0);
        layout.setPadding(Ui.dp(this, 20), 0, Ui.dp(this, 20), Ui.dp(this, 18));
        layout.setBackground(Ui.rounded(Ui.SURFACE, 24, this));
        sheet.setPadding(0, Ui.dp(this, 12), 0, 0);
        sheet.setBackgroundColor(Color.TRANSPARENT);
        ScrollView content = new ScrollView(this);
        content.addView(sheet);
        layout.addView(content, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        layout.addView(actions);
        dialog.setContentView(layout);
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            busy = false;
            focusScanner();
        });
        dialog.show();
        sizeBottomDialog(dialog);
        dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }

    private String warehouseCountUomLabel(JSONArray options, String code) {
        if (options != null) for (int index = 0; index < options.length(); index++) {
            JSONObject option = options.optJSONObject(index);
            if (option != null && code.equals(option.optString("code"))) return option.optString("label") + " (" + code + ")";
        }
        return null;
    }

    private LinearLayout factCard(String label, String value) {
        LinearLayout card = Ui.column(this, 0);
        card.setPadding(Ui.dp(this, 12), Ui.dp(this, 11), Ui.dp(this, 12), Ui.dp(this, 11));
        card.setBackground(Ui.rounded(0xFFF8FAFC, 13, this));
        card.addView(Ui.text(this, label, 11, Ui.MUTED, false));
        TextView valueText = Ui.text(this, value, 15, Ui.TEXT, true);
        Ui.margin(valueText, 0, 4, 0, 0);
        card.addView(valueText);
        return card;
    }

    private int parseQuantity(EditText input) {
        try { return Math.max(1, Math.min(100000, Integer.parseInt(input.getText().toString().trim()))); }
        catch (Exception ignored) { return 1; }
    }

    private void saveScan(JSONObject body, Dialog dialog, TextView errorText, Button cancel, Button confirm) {
        busy = true;
        api.post("/api/warehouse-audits/" + Uri.encode(currentAudit.optString("id")) + "/scan", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                JSONObject audit = response.optJSONObject("audit");
                if (audit != null) currentAudit = audit;
                feedback(true);
                Toast.makeText(LauncherActivity.this, response.optString("message", "Scan saved."), Toast.LENGTH_SHORT).show();
                dialog.dismiss();
                showScanner();
                if (response.optBoolean("receivingPostReady")) reviewReceivedStock(true);
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) {
                    dialog.dismiss();
                    showLogin();
                    return;
                }
                feedback(false);
                errorText.setText(error.getMessage());
                errorText.setVisibility(View.VISIBLE);
                dialog.setCancelable(true);
                cancel.setEnabled(true);
                confirm.setEnabled(true);
                confirm.setText(isReceivingReason(currentAudit.optString("reason")) ? "Receive quantity" : "Add count");
            }
        });
    }

    private String receivedStockEndpoint() {
        return "/api/warehouse-audits/" + Uri.encode(currentAudit.optString("id")) + "/post-received-stock";
    }

    private boolean hasReceivedStock() {
        if (currentAudit == null || !isReceivingReason(currentAudit.optString("reason"))) return false;
        JSONArray lines = currentAudit.optJSONArray("lines");
        for (int index = 0; lines != null && index < lines.length(); index++) {
            JSONObject line = lines.optJSONObject(index);
            if (line != null && line.optInt("countedQty", 0) > 0) return true;
        }
        JSONArray unknown = currentAudit.optJSONArray("unknownBarcodes");
        return unknown != null && unknown.length() > 0;
    }

    private void leaveReceivingScanner() {
        if (busy || modalOpen) return;
        if (!hasReceivedStock()) {
            showDashboard(dashboardMode, false);
            return;
        }
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Received stock is still unposted")
            .setMessage("Review and post this delivery now, or keep it open to resume later.")
            .setNegativeButton("Resume later", (window, which) -> showDashboard(dashboardMode, false))
            .setPositiveButton("Review and post", (window, which) -> scannerSubmitHandler.post(() -> reviewReceivedStock(false)))
            .create();
        showReceivingPostingDialog(dialog);
    }

    private void showReceivingPostingDialog(AlertDialog dialog) {
        modalOpen = true;
        dialog.setOnDismissListener(window -> modalOpen = false);
        dialog.show();
    }

    private void reviewReceivedStock(boolean automatic) {
        if (currentAudit == null || busy || modalOpen || !SCREEN_SCANNER.equals(screen)) return;
        String endpoint = receivedStockEndpoint();
        busy = true;
        if (scannerStatus != null) scannerStatus.setText("Checking received stock…");
        api.get(endpoint, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                if (!SCREEN_SCANNER.equals(screen) || currentAudit == null || !endpoint.equals(receivedStockEndpoint())) return;
                if (scannerStatus != null) scannerStatus.setText("Scanner input active · press either G47 trigger");
                JSONObject preview = response.optJSONObject("preview");
                if (preview == null) return;
                String version = preview.optString("version");
                if (automatic && (!preview.optBoolean("complete") || version.equals(receivingPostPromptVersion))) return;
                if (!preview.optBoolean("eligible")) {
                    AlertDialog dialog = new AlertDialog.Builder(LauncherActivity.this)
                        .setTitle("Review receiving")
                        .setMessage(preview.optString("message", "Review this receipt before posting."))
                        .setNegativeButton("Close", null)
                        .setPositiveButton("Receipt tools", (window, which) ->
                            openWeb("/warehouse/mobile/audits/" + Uri.encode(currentAudit.optString("id"))))
                        .create();
                    showReceivingPostingDialog(dialog);
                    return;
                }
                receivingPostPromptVersion = version;
                int remaining = preview.optInt("remainingUnits");
                int pieces = preview.optInt("pieces");
                String message = pieces + (pieces == 1 ? " piece will" : " pieces will") + " become available in "
                    + currentAudit.optString("warehouseName", "the warehouse") + ".";
                if (remaining > 0) message += "\n\n" + remaining + " unreceived purchase "
                    + (remaining == 1 ? "unit will" : "units will") + " stay open on the PO.";
                boolean alreadyPosted = preview.optBoolean("alreadyPosted");
                if (alreadyPosted) message = preview.optString("message");
                AlertDialog dialog = new AlertDialog.Builder(LauncherActivity.this)
                    .setTitle(automatic ? "All expected items counted" : "Post received stock")
                    .setMessage(message)
                    .setNegativeButton("Keep scanning", null)
                    .setPositiveButton(alreadyPosted ? "Close audit" : "Post stock", (window, which) -> postReceivedStock(endpoint, version))
                    .create();
                showReceivingPostingDialog(dialog);
            }
            @Override public void onError(ApiClient.ApiException error) {
                receivingPostingError(error);
            }
        });
    }

    private void postReceivedStock(String endpoint, String version) {
        busy = true;
        if (scannerStatus != null) scannerStatus.setText("Posting received stock…");
        JSONObject input = new JSONObject();
        try { input.put("version", version); } catch (org.json.JSONException ignored) {}
        api.post(endpoint, input, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                feedback(true);
                JSONObject audit = response.optJSONObject("audit");
                JSONObject disposition = audit == null ? null : audit.optJSONObject("disposition");
                int remaining = disposition == null ? 0 : disposition.optInt("remainingQty", 0);
                String message = remaining > 0 ? "Stock posted. " + remaining + " purchase units remain open." : "Received stock posted.";
                Toast.makeText(LauncherActivity.this, message, Toast.LENGTH_LONG).show();
                currentAudit = null;
                showDashboard(SCREEN_RECEIVING, true);
            }
            @Override public void onError(ApiClient.ApiException error) {
                receivingPostingError(error);
            }
        });
    }

    private void receivingPostingError(ApiClient.ApiException error) {
        busy = false;
        if (error.isUnauthorized()) {
            showLogin();
            return;
        }
        if (scannerStatus != null) scannerStatus.setText(error.getMessage());
        Toast.makeText(this, error.getMessage(), Toast.LENGTH_LONG).show();
    }

    private void showUnpostedReceiving(int offset) {
        api.get("/api/warehouse-audits/unposted-receiving?limit=20&offset=" + offset, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                if (!SCREEN_RECEIVING.equals(screen)) return;
                JSONArray rows = response.optJSONArray("receipts");
                int size = rows == null ? 0 : rows.length();
                List<JSONObject> entries = new ArrayList<>();
                List<String> labels = new ArrayList<>();
                for (int index = 0; index < size; index++) {
                    JSONObject row = rows.optJSONObject(index);
                    if (row == null) continue;
                    entries.add(row);
                    String po = row.optString("purchaseOrderNumber", "");
                    labels.add(auditReference(row) + (po.isEmpty() ? "" : " · " + po)
                        + "\n" + row.optString("warehouseName") + " · " + row.optInt("pieces") + " pieces"
                        + (row.optBoolean("overdue") ? " · Overdue" : "")
                        + (row.optBoolean("needsReview") ? " · Needs review" : ""));
                }
                AlertDialog.Builder queue = new AlertDialog.Builder(LauncherActivity.this)
                    .setTitle("Unposted receiving (" + response.optInt("total") + ")")
                    .setNegativeButton("Close", null);
                if (entries.isEmpty()) queue.setMessage("All counted receipts have been posted.");
                else queue.setItems(labels.toArray(new String[0]), (window, which) -> openAudit(entries.get(which).optString("id")));
                if (offset + size < response.optInt("total")) queue.setPositiveButton("Next", (window, which) -> showUnpostedReceiving(offset + size));
                if (offset > 0) queue.setNeutralButton("Previous", (window, which) -> showUnpostedReceiving(Math.max(0, offset - 20)));
                showReceivingPostingDialog(queue.create());
            }
            @Override public void onError(ApiClient.ApiException error) {
                receivingPostingError(error);
            }
        });
    }

    private void showUnknownBarcode(String barcode, String message) {
        if (currentAudit == null) return;
        String auditId = currentAudit.optString("id");
        String locationBin = selectedBin;
        String clientActionId = UUID.randomUUID().toString();
        List<String> photos = new ArrayList<>();
        LinearLayout form = quickSkuForm(message, barcode);
        EditText quantity = quickSkuField(form, "Quantity", "1", InputType.TYPE_CLASS_NUMBER);
        String[] units = {"Each (EA)", "Case (CS)", "Pack (PK)", "Box (BX)", "Carton (CT)", "Bundle (BD)", "Bag (BG)", "Set (ST)", "Pair (PR)", "Roll (RL)", "Ream (RM)", "Kit (KT)", "Pallet (PL)"};
        TextView unitLabel = Ui.text(this, "Unit of measure", 14, Ui.TEXT, true);
        Ui.margin(unitLabel, 0, 10, 0, 4);
        form.addView(unitLabel);
        Spinner unit = new Spinner(this);
        unit.setId(View.generateViewId());
        unitLabel.setLabelFor(unit.getId());
        ArrayAdapter<String> options = new ArrayAdapter<>(this, android.R.layout.simple_spinner_item, units);
        options.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        unit.setAdapter(options);
        form.addView(unit, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, Ui.dp(this, 48)));
        EditText casePack = quickSkuField(form, "Case pack", "1", InputType.TYPE_CLASS_NUMBER);
        TextView note = Ui.text(this, (locationBin.isEmpty() ? "" : "Bin " + locationBin + " · ") + "Take at least one product photo.", 13, Ui.MUTED, false);
        Ui.margin(note, 0, 12, 0, 8);
        form.addView(note);
        Button takePhoto = Ui.button(this, "Take product photo", false);
        Button removePhoto = Ui.button(this, "Remove last photo", false);
        form.addView(takePhoto);
        form.addView(removePhoto);
        TextView error = quickSkuError(form);
        AlertDialog dialog = openQuickSkuDialog("Quick create SKU", form, "Skip");
        Button create = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
        Runnable updatePhotoButtons = () -> {
            takePhoto.setText(photos.isEmpty() ? "Take product photo" : "Add product photo (" + photos.size() + "/" + QUICK_SKU_MAX_PHOTOS + ")");
            takePhoto.setEnabled(photos.size() < QUICK_SKU_MAX_PHOTOS);
            removePhoto.setVisibility(photos.isEmpty() ? View.GONE : View.VISIBLE);
            create.setEnabled(!photos.isEmpty());
        };
        updatePhotoButtons.run();
        takePhoto.setOnClickListener(view -> {
            takePhoto.setEnabled(false);
            removePhoto.setEnabled(false);
            create.setEnabled(false);
            quickSkuPhotoCallback = (dataUrl, photoError) -> {
                if (!dialog.isShowing()) return;
                if (dataUrl != null) photos.add(dataUrl);
                if (photoError != null) error.setText(photoError);
                else error.setText("");
                removePhoto.setEnabled(true);
                updatePhotoButtons.run();
            };
            if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.CAMERA}, QUICK_SKU_CAMERA_PERMISSION_REQUEST);
            } else launchQuickSkuPhoto();
        });
        removePhoto.setOnClickListener(view -> {
            photos.remove(photos.size() - 1);
            updatePhotoButtons.run();
        });
        create.setOnClickListener(view -> {
            if (!isOnline()) { error.setText("Reconnect before creating the SKU."); return; }
            int count = quickSkuWholeNumber(quantity);
            int pack = quickSkuWholeNumber(casePack);
            if (count < 1 || pack < 1) { error.setText("Quantity and case pack must be whole numbers from 1 to 100,000."); return; }
            String selectedUnit = String.valueOf(unit.getSelectedItem());
            JSONObject body = new JSONObject();
            try {
                body.put("barcode", barcode).put("clientActionId", clientActionId).put("qty", count)
                    .put("locationBin", locationBin).put("uom", selectedUnit.substring(selectedUnit.indexOf('(') + 1, selectedUnit.length() - 1))
                    .put("casePack", pack).put("photoDataUrls", new JSONArray(photos));
            } catch (Exception invalid) { error.setText("The SKU details could not be prepared."); return; }
            takePhoto.setEnabled(false);
            removePhoto.setEnabled(false);
            saveQuickSku(dialog, error, "/api/warehouse-audits/" + Uri.encode(auditId) + "/quick-item", body, response -> {
                JSONObject audit = response.optJSONObject("audit");
                if (audit != null) currentAudit = audit;
                showScanner();
            }, () -> { removePhoto.setEnabled(true); updatePhotoButtons.run(); });
        });
    }

    private LinearLayout quickSkuForm(String message, String barcode) {
        LinearLayout form = Ui.column(this, 0);
        form.setPadding(Ui.dp(this, 20), Ui.dp(this, 8), Ui.dp(this, 20), Ui.dp(this, 8));
        form.addView(Ui.text(this, message, 14, Ui.MUTED, false));
        TextView code = Ui.text(this, barcode, 15, Ui.TEXT, true);
        code.setTypeface(Typeface.MONOSPACE);
        Ui.margin(code, 0, 7, 0, 0);
        form.addView(code);
        return form;
    }

    private EditText quickSkuField(LinearLayout form, String label, String initialValue, int type) {
        TextView caption = Ui.text(this, label, 14, Ui.TEXT, true);
        Ui.margin(caption, 0, 10, 0, 4);
        EditText field = input(label, false);
        field.setId(View.generateViewId());
        caption.setLabelFor(field.getId());
        field.setInputType(type);
        field.setText(initialValue);
        form.addView(caption);
        form.addView(field);
        return field;
    }

    private int quickSkuWholeNumber(EditText field) {
        try {
            int value = Integer.parseInt(field.getText().toString().trim());
            return value >= 1 && value <= 100000 ? value : 0;
        } catch (NumberFormatException invalid) { return 0; }
    }

    private TextView quickSkuError(LinearLayout form) {
        TextView error = Ui.text(this, "", 13, Ui.ERROR, true);
        error.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        form.addView(error);
        return error;
    }

    private AlertDialog openQuickSkuDialog(String title, LinearLayout form, String cancelLabel) {
        ScrollView scroll = new ScrollView(this);
        scroll.addView(form);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(title).setView(scroll)
            .setNegativeButton(cancelLabel, null).setPositiveButton("Create draft SKU", null).create();
        modalOpen = true;
        recordUserActivity();
        quickSkuDialog = dialog;
        dialog.setOnDismissListener(value -> {
            quickSkuDialog = null;
            quickSkuPhotoCallback = null;
            modalOpen = false;
            focusScanner();
        });
        dialog.show();
        dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        return dialog;
    }

    private interface QuickSkuSaved {
        void apply(JSONObject response);
    }

    private void saveQuickSku(AlertDialog dialog, TextView error, String path, JSONObject body, QuickSkuSaved saved, Runnable retry) {
        recordUserActivity();
        Button create = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
        Button cancel = dialog.getButton(AlertDialog.BUTTON_NEGATIVE);
        dialog.setCancelable(false);
        dialog.setCanceledOnTouchOutside(false);
        create.setEnabled(false);
        create.setText("Saving…");
        cancel.setEnabled(false);
        error.setText("");
        api.post(path, body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                if (!dialog.isShowing() || user == null) return;
                if (response.optBoolean("notFound") || response.optBoolean("trackingCandidate")) {
                    restore(response.optString("message", "Unable to create the SKU."));
                    return;
                }
                dialog.dismiss();
                saved.apply(response);
                feedback(true);
                Toast.makeText(LauncherActivity.this, response.optString("message", "Draft SKU saved."), Toast.LENGTH_SHORT).show();
            }
            @Override public void onError(ApiClient.ApiException failure) {
                if (!dialog.isShowing()) return;
                if (failure.isUnauthorized()) showLogin();
                else restore(failure.getMessage());
            }
            private void restore(String message) {
                feedback(false);
                error.setText(message);
                dialog.setCancelable(true);
                create.setText("Create draft SKU");
                create.setEnabled(true);
                cancel.setEnabled(true);
                retry.run();
            }
        });
    }

    private void launchQuickSkuPhoto() {
        if (quickSkuPhotoCallback != null) startActivityForResult(new Intent(this, PhotoCaptureActivity.class), QUICK_SKU_PHOTO_REQUEST);
    }

    private void handleQuickSkuPhoto(int resultCode, Intent data) {
        QuickSkuPhotoCallback callback = quickSkuPhotoCallback;
        quickSkuPhotoCallback = null;
        String path = data == null ? null : data.getStringExtra(PhotoCaptureActivity.EXTRA_PHOTO_PATH);
        File photo = path == null ? null : new File(path);
        if (callback == null) { if (photo != null) photo.delete(); return; }
        if (resultCode != RESULT_OK || photo == null || !photo.isFile()) {
            String error = data == null ? null : data.getStringExtra(PhotoCaptureActivity.EXTRA_ERROR);
            callback.complete(null, resultCode == RESULT_OK ? "No usable product photo was captured." : error);
            return;
        }
        new Thread(() -> {
            try {
                PhotoPayload payload = preparePhoto(photo, RETURN_PHOTO_MAX_BYTES);
                String dataUrl = "data:image/jpeg;base64," + Base64.encodeToString(payload.bytes, Base64.NO_WRAP);
                runOnUiThread(() -> callback.complete(dataUrl, null));
            } catch (Exception failure) {
                runOnUiThread(() -> callback.complete(null, "The product photo could not be prepared. Take it again."));
            } finally {
                photo.delete();
            }
        }, "DataPlusQuickSkuPhoto").start();
    }

    private void showReturnsDashboard(boolean refresh) {
        screen = SCREEN_RETURNS;
        activeReturnRecord = null;
        activeReturnOrder = null;
        activeReturnIsNew = false;
        modalOpen = false;
        busy = false;
        resetScanBuffer();
        bottomNav.setVisibility(View.VISIBLE);
        backButton.setVisibility(View.GONE);
        accountButton.setVisibility(View.VISIBLE);
        toolbarTitle.setText("Returns");
        updateNavSelection(SCREEN_RETURNS);
        if (refresh || recentReturnReceipts.length() == 0 || warehouses.length() == 0) loadReturnsDashboard();
        else renderReturnsDashboard();
    }

    private void loadReturnsDashboard() {
        if (!isOnline()) {
            renderReturnsDashboard();
            return;
        }
        showLoading("Loading recent returns…");
        api.get("/api/returns/workspace?receivedOnly=1&page=1&pageSize=10", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                recentReturnReceipts = response.optJSONArray("returns");
                if (recentReturnReceipts == null) recentReturnReceipts = new JSONArray();
                api.get("/api/app/references?include=warehouses", new ApiClient.Callback() {
                    @Override public void onSuccess(JSONObject referenceResponse) {
                        warehouses = referenceResponse.optJSONArray("warehouses");
                        if (warehouses == null) warehouses = new JSONArray();
                        renderReturnsDashboard();
                    }
                    @Override public void onError(ApiClient.ApiException error) { renderReturnsDashboard(); }
                });
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to load returns", error.getMessage(), LauncherActivity.this::loadReturnsDashboard);
            }
        });
    }

    private void renderReturnsDashboard() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout page = Ui.column(this, 0);
        page.setPadding(Ui.dp(this, 14), Ui.dp(this, 16), Ui.dp(this, 14), Ui.dp(this, 28));
        page.addView(Ui.text(this, "Receive customer returns", 24, Ui.TEXT, true));
        TextView subtitle = Ui.text(this, "Scan the carrier tracking label, confirm the returned items, take optional photos, and record the condition.", 14, Ui.MUTED, false);
        Ui.margin(subtitle, 0, 5, 0, 16);
        page.addView(subtitle);

        LinearLayout scannerCard = Ui.card(this);
        scannerCard.setBackground(Ui.bordered(Ui.SURFACE, 0xFFC4B5FD, 18, this));
        scannerCard.addView(Ui.text(this, "Return scanner ready", 18, Ui.TEXT, true));
        TextView scannerHelp = Ui.text(this, "Press either G47 trigger and scan the package tracking barcode.", 13, Ui.MUTED, false);
        Ui.margin(scannerHelp, 0, 4, 0, 0);
        scannerCard.addView(scannerHelp);
        scannerCapture = scannerCaptureField("Waiting for return tracking barcode");
        LinearLayout.LayoutParams captureParams = Ui.matchWrap();
        captureParams.height = Ui.dp(this, 52);
        captureParams.setMargins(0, Ui.dp(this, 14), 0, 0);
        scannerCard.addView(scannerCapture, captureParams);
        scannerStatus = Ui.text(this, "Scanner input active · press either G47 trigger", 12, Ui.SUCCESS, true);
        Ui.margin(scannerStatus, 0, 8, 0, 0);
        scannerCard.addView(scannerStatus);
        Button type = Ui.button(this, "Type tracking", false);
        type.setOnClickListener(view -> showReturnManualTrackingDialog());
        Ui.margin(type, 0, 12, 0, 0);
        scannerCard.addView(type, Ui.matchWrap());
        page.addView(scannerCard, Ui.matchWrap());

        LinearLayout recentHeading = Ui.row(this);
        TextView recentTitle = Ui.text(this, "Recently received", 20, Ui.TEXT, true);
        recentHeading.addView(recentTitle, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button refresh = Ui.button(this, "Refresh", false);
        refresh.setOnClickListener(view -> loadReturnsDashboard());
        recentHeading.addView(refresh, new LinearLayout.LayoutParams(Ui.dp(this, 104), Ui.dp(this, 46)));
        Ui.margin(recentHeading, 0, 20, 0, 8);
        page.addView(recentHeading);

        if (recentReturnReceipts.length() == 0) {
            LinearLayout empty = Ui.card(this);
            empty.addView(Ui.text(this, "No return receipts yet", 16, Ui.TEXT, true));
            TextView detail = Ui.text(this, "Completed return receipts will appear here with the operator, condition, disposition, and photo count.", 13, Ui.MUTED, false);
            Ui.margin(detail, 0, 5, 0, 0);
            empty.addView(detail);
            page.addView(empty, Ui.matchWrap());
        } else {
            for (int index = 0; index < recentReturnReceipts.length(); index++) {
                JSONObject record = recentReturnReceipts.optJSONObject(index);
                if (record == null) continue;
                LinearLayout card = recentReturnCard(record);
                LinearLayout.LayoutParams params = Ui.matchWrap();
                params.setMargins(0, index == 0 ? 0 : Ui.dp(this, 9), 0, 0);
                page.addView(card, params);
            }
        }
        scroll.addView(page);
        setScreen(scroll);
        focusScanner();
    }

    private LinearLayout recentReturnCard(JSONObject record) {
        LinearLayout card = Ui.card(this);
        LinearLayout heading = Ui.row(this);
        String reference = record.optString("returnNumber", record.optString("id", "Return"));
        heading.addView(Ui.text(this, reference, 16, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        heading.addView(Ui.chip(this, "Received", Ui.SUCCESS, Ui.SUCCESS_SOFT));
        card.addView(heading);
        String order = record.optString("orderNumber", record.optString("orderId"));
        TextView orderLabel = Ui.text(this, order.isEmpty() ? "Order not linked" : "Order " + order, 13, Ui.MUTED, false);
        Ui.margin(orderLabel, 0, 7, 0, 0);
        card.addView(orderLabel);
        String detail = record.optString("condition", "Unknown") + " · " + returnDispositionLabel(record.optString("disposition", "quarantine"));
        if (!record.optString("receivedBy").isEmpty()) detail += "\nReceived by " + record.optString("receivedBy");
        JSONArray attachments = record.optJSONArray("attachments");
        int photoCount = 0;
        if (attachments != null) {
            for (int index = 0; index < attachments.length(); index++) {
                JSONObject attachment = attachments.optJSONObject(index);
                if (attachment != null && attachment.optString("mimeType").startsWith("image/")) photoCount++;
            }
        }
        detail += "\nPhotos: " + photoCount;
        TextView details = Ui.text(this, detail, 12, Ui.MUTED, false);
        Ui.margin(details, 0, 6, 0, 0);
        card.addView(details);
        return card;
    }

    private void showReturnManualTrackingDialog() {
        modalOpen = true;
        EditText value = input("Carrier tracking number", false);
        value.setInputType(InputType.TYPE_CLASS_TEXT);
        LinearLayout wrapper = Ui.column(this, 0);
        wrapper.setPadding(Ui.dp(this, 20), Ui.dp(this, 4), Ui.dp(this, 20), 0);
        wrapper.addView(value, Ui.matchWrap());
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Type return tracking")
            .setView(wrapper)
            .setPositiveButton("Find order", (selected, which) -> {
                modalOpen = false;
                String tracking = value.getText().toString().trim();
                if (!tracking.isEmpty()) lookupReturnTracking(tracking, true);
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(selected -> { modalOpen = false; focusScanner(); });
        dialog.setOnShowListener(selected -> {
            value.requestFocus();
            dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        });
        dialog.show();
    }

    private void lookupReturnTracking(String rawTracking, boolean allowManualValue) {
        String tracking = normalizedScannerValue(rawTracking);
        if (tracking.isEmpty() || busy) return;
        if (!allowManualValue && !isLikelyOutboundTracking(tracking)) {
            rejectNonTrackingBarcode(tracking);
            return;
        }
        if (!isOnline()) {
            scannerMessage("Offline — reconnect before receiving this return.", false);
            feedback(false);
            return;
        }
        busy = true;
        activeReturnTracking = tracking;
        scannerMessage("Matching return " + tracking + "…", true);
        api.get("/api/orders/tracking-lookup?q=" + Uri.encode(tracking) + "&scope=all", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                JSONArray returns = response.optJSONArray("returns");
                JSONArray orders = response.optJSONArray("orders");
                if (returns == null) returns = new JSONArray();
                if (orders == null) orders = new JSONArray();
                if (returns.length() > 0) chooseReturnMatch(returns);
                else if (orders.length() > 0) chooseReturnOrderMatch(orders);
                else showReturnNoMatch(tracking);
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else {
                    scannerMessage(error.getMessage(), false);
                    feedback(false);
                    focusScanner();
                }
            }
        });
    }

    private void chooseReturnMatch(JSONArray matches) {
        if (matches.length() == 1) {
            JSONObject match = matches.optJSONObject(0);
            if (match != null) openReturnRecord(match.optString("id"));
            return;
        }
        List<JSONObject> choices = jsonObjects(matches);
        String[] labels = new String[choices.size()];
        for (int index = 0; index < choices.size(); index++) {
            JSONObject record = choices.get(index);
            labels[index] = record.optString("returnNumber", "Return") + " · Order " + record.optString("orderNumber", record.optString("orderId", "unknown"));
        }
        showReturnChoice("Choose the matching return", labels, which -> openReturnRecord(choices.get(which).optString("id")));
    }

    private void chooseReturnOrderMatch(JSONArray matches) {
        if (matches.length() == 1) {
            JSONObject match = matches.optJSONObject(0);
            if (match != null) openReturnOrder(match.optString("id"));
            return;
        }
        List<JSONObject> choices = jsonObjects(matches);
        String[] labels = new String[choices.size()];
        for (int index = 0; index < choices.size(); index++) {
            JSONObject order = choices.get(index);
            String label = "Order " + order.optString("orderNumber", order.optString("id"));
            if (!order.optString("buyer").isEmpty()) label += " · " + order.optString("buyer");
            labels[index] = label;
        }
        showReturnChoice("Choose the matching order", labels, which -> openReturnOrder(choices.get(which).optString("id")));
    }

    private interface ReturnChoice { void select(int which); }

    private void showReturnChoice(String title, String[] labels, ReturnChoice choice) {
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle(title)
            .setItems(labels, (value, which) -> {
                modalOpen = false;
                choice.select(which);
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
        dialog.show();
    }

    private List<JSONObject> jsonObjects(JSONArray values) {
        List<JSONObject> result = new ArrayList<>();
        for (int index = 0; index < values.length(); index++) {
            JSONObject value = values.optJSONObject(index);
            if (value != null) result.add(value);
        }
        return result;
    }

    private void showReturnNoMatch(String tracking) {
        scannerMessage("No order or return matched " + tracking, false);
        feedback(false);
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("No matching order")
            .setMessage("DataPlus did not find a saved return or shipped order for " + tracking + ". Nothing was received. Check that the carrier tracking barcode was scanned.")
            .setPositiveButton("Scan again", null)
            .create();
        dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
        dialog.show();
    }

    private void openReturnRecord(String id) {
        if (id == null || id.trim().isEmpty()) return;
        showLoading("Opening return receipt…");
        api.get("/api/returns/" + Uri.encode(id), new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                JSONObject record = response.optJSONObject("return");
                if (record == null) {
                    showRetry("Return not found", "DataPlus did not return this record.", () -> showReturnsDashboard(false));
                    return;
                }
                JSONArray returnedWarehouses = response.optJSONArray("warehouses");
                if (returnedWarehouses != null && returnedWarehouses.length() > 0) warehouses = returnedWarehouses;
                if (returnAlreadyReceived(record)) {
                    showAlreadyReceivedReturn(record);
                    return;
                }
                startReturnDraft(record, response.optJSONObject("order"), false);
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to open return", error.getMessage(), () -> openReturnRecord(id));
            }
        });
    }

    private void openReturnOrder(String id) {
        if (id == null || id.trim().isEmpty()) return;
        showLoading("Opening matching order…");
        api.get("/api/orders/" + Uri.encode(id), new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                JSONObject order = response.optJSONObject("order");
                if (order == null) {
                    showRetry("Order not found", "DataPlus did not return this order.", () -> showReturnsDashboard(false));
                    return;
                }
                JSONArray returnedWarehouses = response.optJSONArray("warehouses");
                if (returnedWarehouses != null && returnedWarehouses.length() > 0) warehouses = returnedWarehouses;
                startReturnDraft(null, order, true);
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to open order", error.getMessage(), () -> openReturnOrder(id));
            }
        });
    }

    private boolean returnAlreadyReceived(JSONObject record) {
        String status = record.optString("receivingStatus", record.optString("status")).toLowerCase(Locale.US);
        return !record.optString("receivedAt").isEmpty() || !record.optString("restockedAt").isEmpty() || "received".equals(status) || "done".equals(status) || "resolved".equals(status);
    }

    private void showAlreadyReceivedReturn(JSONObject record) {
        feedback(false);
        modalOpen = true;
        String reference = record.optString("returnNumber", record.optString("id", "This return"));
        String receivedBy = record.optString("receivedBy");
        String message = reference + " was already received" + (record.optString("receivedAt").isEmpty() ? "." : " on " + record.optString("receivedAt") + ".");
        if (!receivedBy.isEmpty()) message += " Recorded by " + receivedBy + ".";
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Return already received")
            .setMessage(message)
            .setPositiveButton("Next package", null)
            .create();
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            showReturnsDashboard(true);
        });
        dialog.show();
    }

    private void startReturnDraft(JSONObject record, JSONObject order, boolean unscheduled) {
        String scannedTracking = activeReturnTracking;
        clearReturnDraft(true);
        activeReturnTracking = scannedTracking;
        activeReturnRecord = record;
        activeReturnOrder = order;
        activeReturnIsNew = unscheduled;
        activeReturnCondition = record == null ? "Unknown" : record.optString("condition", "Unknown");
        activeReturnDisposition = record == null ? "quarantine" : normalizedReturnDisposition(record.optString("disposition"));
        activeReturnNotes = record == null ? "" : record.optString("inspectionNotes");
        activeReturnBin = record == null ? "" : record.optString("binLocation");
        activeReturnWarehouseId = record == null ? "" : record.optString("warehouseId");
        if (activeReturnWarehouseId.isEmpty()) activeReturnWarehouseId = defaultReturnWarehouseId();
        if (activeReturnBin.isEmpty()) activeReturnBin = defaultReturnBin(activeReturnWarehouseId);
        JSONArray sourceItems = record == null ? orderItems(order) : record.optJSONArray("items");
        if (sourceItems == null) sourceItems = new JSONArray();
        activeReturnItems = new JSONArray();
        for (int index = 0; index < sourceItems.length(); index++) {
            JSONObject source = sourceItems.optJSONObject(index);
            if (source == null) continue;
            JSONObject item = copyJson(source);
            int expected = Math.max(1, item.optInt("qty", item.optInt("qtySelected", 1)));
            int received = unscheduled ? (sourceItems.length() == 1 ? 1 : 0) : item.optInt("receivedQty", expected);
            try {
                item.put("qty", expected);
                item.put("draftReceivedQty", Math.max(0, Math.min(expected, received)));
                item.put("lineIndex", item.optInt("lineIndex", index));
            } catch (Exception ignored) {}
            activeReturnItems.put(item);
        }
        activeReturnError = "";
        showReturnReceipt();
    }

    private JSONArray orderItems(JSONObject order) {
        JSONArray items = order == null ? null : order.optJSONArray("items");
        if (items != null && items.length() > 0) return items;
        JSONArray fallback = new JSONArray();
        if (order != null && !order.optString("sku").isEmpty()) {
            JSONObject item = new JSONObject();
            try {
                item.put("sku", order.optString("sku"));
                item.put("title", order.optString("title", order.optString("sku")));
                item.put("qty", Math.max(1, order.optInt("qty", 1)));
                item.put("price", order.optDouble("total", 0));
                item.put("lineIndex", 0);
                fallback.put(item);
            } catch (Exception ignored) {}
        }
        return fallback;
    }

    private JSONObject copyJson(JSONObject source) {
        try { return new JSONObject(source.toString()); }
        catch (Exception ignored) { return new JSONObject(); }
    }

    private String defaultReturnWarehouseId() {
        List<JSONObject> physical = physicalWarehouses();
        for (JSONObject warehouse : physical) if (warehouse.optBoolean("isDefaultReturns")) return warehouse.optString("id");
        for (JSONObject warehouse : physical) if (warehouse.optBoolean("isDefaultReceiving")) return warehouse.optString("id");
        return physical.isEmpty() ? "" : physical.get(0).optString("id");
    }

    private void showReturnReceipt() {
        captureReturnDraftFields();
        screen = SCREEN_RETURN_RECEIPT;
        modalOpen = false;
        bottomNav.setVisibility(View.GONE);
        backButton.setVisibility(View.VISIBLE);
        accountButton.setVisibility(View.VISIBLE);
        toolbarTitle.setText(activeReturnIsNew ? "New return receipt" : "Receive return");

        ScrollView scroll = new ScrollView(this);
        LinearLayout page = Ui.column(this, 0);
        page.setPadding(Ui.dp(this, 14), Ui.dp(this, 14), Ui.dp(this, 14), Ui.dp(this, 30));

        LinearLayout summary = Ui.card(this);
        String reference = activeReturnIsNew ? "Unscheduled return" : activeReturnRecord.optString("returnNumber", "Return");
        summary.addView(Ui.text(this, reference, 20, Ui.TEXT, true));
        String orderNumber = activeReturnOrder == null ? activeReturnRecord.optString("orderNumber", activeReturnRecord.optString("orderId")) : activeReturnOrder.optString("orderNumber", activeReturnOrder.optString("id"));
        TextView order = Ui.text(this, "DataPlus order " + (orderNumber.isEmpty() ? "unknown" : orderNumber), 14, Ui.TEXT, true);
        Ui.margin(order, 0, 8, 0, 0);
        summary.addView(order);
        String tracking = activeReturnTracking.isEmpty() ? returnTrackingLabel(activeReturnRecord) : activeReturnTracking;
        if (!tracking.isEmpty()) {
            TextView code = Ui.text(this, tracking, 13, Ui.MUTED, false);
            code.setTypeface(Typeface.MONOSPACE);
            Ui.margin(code, 0, 4, 0, 0);
            summary.addView(code);
        }
        TextView safety = Ui.text(this, "Receipt only · stock stays unavailable until inspection and restock approval.", 12, Ui.WARNING, true);
        safety.setPadding(Ui.dp(this, 10), Ui.dp(this, 9), Ui.dp(this, 10), Ui.dp(this, 9));
        safety.setBackground(Ui.rounded(Ui.WARNING_SOFT, 11, this));
        Ui.margin(safety, 0, 12, 0, 0);
        summary.addView(safety);
        JSONObject eligibility = activeReturnRecord == null ? null : activeReturnRecord.optJSONObject("vendorReturnEligibility");
        if (eligibility != null && eligibility.optBoolean("qualifies")) {
            String message = eligibility.optString("message", "This order qualifies for vendor return review.");
            if (!eligibility.optString("supplier").isEmpty()) message += " Supplier: " + eligibility.optString("supplier") + ".";
            TextView vendor = Ui.text(this, "Vendor return eligible\n" + message, 12, Ui.SUCCESS, true);
            vendor.setPadding(Ui.dp(this, 10), Ui.dp(this, 9), Ui.dp(this, 10), Ui.dp(this, 9));
            vendor.setBackground(Ui.rounded(Ui.SUCCESS_SOFT, 11, this));
            Ui.margin(vendor, 0, 9, 0, 0);
            summary.addView(vendor);
        }
        page.addView(summary, Ui.matchWrap());

        if (!activeReturnError.isEmpty()) {
            TextView error = Ui.text(this, activeReturnError, 13, Ui.ERROR, true);
            error.setPadding(Ui.dp(this, 12), Ui.dp(this, 10), Ui.dp(this, 12), Ui.dp(this, 10));
            error.setBackground(Ui.bordered(0xFFFEF2F2, 0xFFFCA5A5, 12, this));
            LinearLayout.LayoutParams errorParams = Ui.matchWrap();
            errorParams.setMargins(0, Ui.dp(this, 10), 0, 0);
            page.addView(error, errorParams);
        }

        TextView itemsTitle = Ui.text(this, "Returned items", 18, Ui.TEXT, true);
        Ui.margin(itemsTitle, 0, 18, 0, 8);
        page.addView(itemsTitle);
        for (int index = 0; index < activeReturnItems.length(); index++) {
            JSONObject item = activeReturnItems.optJSONObject(index);
            if (item == null) continue;
            LinearLayout card = returnItemCard(item, index);
            LinearLayout.LayoutParams params = Ui.matchWrap();
            params.setMargins(0, index == 0 ? 0 : Ui.dp(this, 8), 0, 0);
            page.addView(card, params);
        }

        TextView detailsTitle = Ui.text(this, "Receipt details", 18, Ui.TEXT, true);
        Ui.margin(detailsTitle, 0, 18, 0, 8);
        page.addView(detailsTitle);
        LinearLayout details = Ui.card(this);
        details.addView(Ui.text(this, "Receiving warehouse", 12, Ui.MUTED, true));
        Button warehouse = Ui.button(this, selectedReturnWarehouseName(), false);
        warehouse.setOnClickListener(view -> chooseReturnWarehouse());
        Ui.margin(warehouse, 0, 6, 0, 12);
        details.addView(warehouse, Ui.matchWrap());
        LinearLayout selectors = Ui.row(this);
        Button condition = Ui.button(this, "Condition\n" + activeReturnCondition, false);
        condition.setOnClickListener(view -> chooseReturnCondition());
        selectors.addView(condition, new LinearLayout.LayoutParams(0, Ui.dp(this, 62), 1));
        Button disposition = Ui.button(this, "Disposition\n" + returnDispositionLabel(activeReturnDisposition), false);
        disposition.setOnClickListener(view -> chooseReturnDisposition());
        LinearLayout.LayoutParams dispositionParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 62), 1);
        dispositionParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        selectors.addView(disposition, dispositionParams);
        details.addView(selectors, Ui.matchWrap());
        returnBinInput = input(returnWarehouseRequiresBin() ? "Bin or receiving location (required)" : "Optional bin or receiving location", false);
        returnBinInput.setText(activeReturnBin);
        Ui.margin(returnBinInput, 0, 12, 0, 0);
        details.addView(returnBinInput, Ui.matchWrap());
        returnNotesInput = new EditText(this);
        returnNotesInput.setHint("Inspection notes (optional)");
        returnNotesInput.setText(activeReturnNotes);
        returnNotesInput.setTextSize(15);
        returnNotesInput.setTextColor(Ui.TEXT);
        returnNotesInput.setHintTextColor(Ui.MUTED);
        returnNotesInput.setGravity(Gravity.TOP | Gravity.START);
        returnNotesInput.setPadding(Ui.dp(this, 13), Ui.dp(this, 12), Ui.dp(this, 13), Ui.dp(this, 12));
        returnNotesInput.setBackground(Ui.bordered(Ui.SURFACE, Ui.BORDER, 12, this));
        returnNotesInput.setMinHeight(Ui.dp(this, 88));
        Ui.margin(returnNotesInput, 0, 10, 0, 0);
        details.addView(returnNotesInput, Ui.matchWrap());
        page.addView(details, Ui.matchWrap());

        LinearLayout photos = Ui.card(this);
        LinearLayout photoHeading = Ui.row(this);
        photoHeading.addView(Ui.text(this, "Receipt photos", 17, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        photoHeading.addView(Ui.chip(this, activeReturnPhotos.size() + "/3", activeReturnPhotos.isEmpty() ? Ui.MUTED : Ui.SUCCESS, activeReturnPhotos.isEmpty() ? 0xFFF3F4F6 : Ui.SUCCESS_SOFT));
        photos.addView(photoHeading);
        TextView photoHelp = Ui.text(this, "Optional unless a New item is proposed for restock. Photos stay in the native app and save with the receipt.", 12, Ui.MUTED, false);
        Ui.margin(photoHelp, 0, 5, 0, 10);
        photos.addView(photoHelp);
        Button photo = Ui.button(this, activeReturnPhotos.isEmpty() ? "Take optional photo" : "Take another photo", false);
        photo.setEnabled(activeReturnPhotos.size() < 3 && !busy);
        photo.setOnClickListener(view -> takeReturnPhoto());
        photos.addView(photo, Ui.matchWrap());
        if (!activeReturnPhotos.isEmpty()) {
            Button remove = Ui.button(this, "Remove last photo", false);
            remove.setTextColor(Ui.ERROR);
            remove.setOnClickListener(view -> removeLastReturnPhoto());
            Ui.margin(remove, 0, 8, 0, 0);
            photos.addView(remove, Ui.matchWrap());
        }
        LinearLayout.LayoutParams photoParams = Ui.matchWrap();
        photoParams.setMargins(0, Ui.dp(this, 12), 0, 0);
        page.addView(photos, photoParams);

        Button finish = Ui.button(this, "Finish return" + (activeReturnPhotos.isEmpty() ? "" : " + " + activeReturnPhotos.size() + " photo" + (activeReturnPhotos.size() == 1 ? "" : "s")), true);
        finish.setEnabled(!busy);
        finish.setOnClickListener(view -> finishReturnReceipt());
        LinearLayout.LayoutParams finishParams = Ui.matchWrap();
        finishParams.height = Ui.dp(this, 56);
        finishParams.setMargins(0, Ui.dp(this, 16), 0, 0);
        page.addView(finish, finishParams);
        scroll.addView(page);
        setScreen(scroll);
    }

    private LinearLayout returnItemCard(JSONObject item, int index) {
        LinearLayout card = Ui.card(this);
        TextView sku = Ui.text(this, item.optString("sku", "Unmatched item"), 15, Ui.TEXT, true);
        sku.setTypeface(Typeface.MONOSPACE);
        card.addView(sku);
        if (!item.optString("title").isEmpty()) card.addView(Ui.text(this, item.optString("title"), 12, Ui.MUTED, false));
        int expected = Math.max(1, item.optInt("qty", 1));
        int received = item.optInt("draftReceivedQty", 0);
        LinearLayout controls = Ui.row(this);
        TextView label = Ui.text(this, "Physically received", 13, Ui.MUTED, true);
        controls.addView(label, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button minus = Ui.button(this, "−", false);
        minus.setEnabled(received > 0);
        minus.setOnClickListener(view -> updateReturnItemQuantity(index, -1));
        controls.addView(minus, new LinearLayout.LayoutParams(Ui.dp(this, 48), Ui.dp(this, 46)));
        TextView quantity = Ui.text(this, received + " / " + expected, 16, Ui.TEXT, true);
        quantity.setGravity(Gravity.CENTER);
        controls.addView(quantity, new LinearLayout.LayoutParams(Ui.dp(this, 72), Ui.dp(this, 46)));
        Button plus = Ui.button(this, "+", false);
        plus.setEnabled(received < expected);
        plus.setOnClickListener(view -> updateReturnItemQuantity(index, 1));
        controls.addView(plus, new LinearLayout.LayoutParams(Ui.dp(this, 48), Ui.dp(this, 46)));
        Ui.margin(controls, 0, 10, 0, 0);
        card.addView(controls);
        return card;
    }

    private void updateReturnItemQuantity(int index, int change) {
        captureReturnDraftFields();
        JSONObject item = activeReturnItems.optJSONObject(index);
        if (item == null) return;
        int max = Math.max(1, item.optInt("qty", 1));
        int next = Math.max(0, Math.min(max, item.optInt("draftReceivedQty", 0) + change));
        try { item.put("draftReceivedQty", next); }
        catch (Exception ignored) {}
        showReturnReceipt();
    }

    private void captureReturnDraftFields() {
        if (returnNotesInput != null) activeReturnNotes = returnNotesInput.getText().toString().trim();
        if (returnBinInput != null) activeReturnBin = returnBinInput.getText().toString().trim();
        returnNotesInput = null;
        returnBinInput = null;
    }

    private String selectedReturnWarehouseName() {
        for (JSONObject warehouse : physicalWarehouses()) {
            if (activeReturnWarehouseId.equals(warehouse.optString("id"))) return warehouseName(warehouse);
        }
        return "Choose physical warehouse";
    }

    private JSONObject selectedReturnWarehouse() {
        for (JSONObject warehouse : physicalWarehouses()) if (activeReturnWarehouseId.equals(warehouse.optString("id"))) return warehouse;
        return null;
    }

    private boolean returnWarehouseRequiresBin() {
        JSONObject warehouse = selectedReturnWarehouse();
        return warehouse != null && warehouse.optBoolean("requireBinValidation");
    }

    private String defaultReturnBin(String warehouseId) {
        for (JSONObject warehouse : physicalWarehouses()) {
            if (!warehouseId.equals(warehouse.optString("id"))) continue;
            JSONArray bins = warehouse.optJSONArray("bins");
            if (bins == null) return "";
            String first = "";
            for (int index = 0; index < bins.length(); index++) {
                JSONObject bin = bins.optJSONObject(index);
                if (bin == null || !bin.optBoolean("active", true)) continue;
                String code = bin.optString("code", bin.optString("id"));
                if (code.isEmpty()) continue;
                if (first.isEmpty()) first = code;
                if (bin.optBoolean("isDefault")) return code;
            }
            return first;
        }
        return "";
    }

    private void chooseReturnWarehouse() {
        captureReturnDraftFields();
        List<JSONObject> physical = physicalWarehouses();
        if (physical.isEmpty()) {
            activeReturnError = "No active physical warehouse is configured for returns.";
            showReturnReceipt();
            return;
        }
        String[] labels = new String[physical.size()];
        for (int index = 0; index < physical.size(); index++) labels[index] = warehouseName(physical.get(index));
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Receiving warehouse")
            .setItems(labels, (value, which) -> {
                modalOpen = false;
                activeReturnWarehouseId = physical.get(which).optString("id");
                activeReturnBin = defaultReturnBin(activeReturnWarehouseId);
                showReturnReceipt();
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> { modalOpen = false; });
        dialog.show();
    }

    private void chooseReturnCondition() {
        captureReturnDraftFields();
        String[] values = new String[]{"Unknown", "New", "Opened", "Damaged"};
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Package condition")
            .setItems(values, (value, which) -> {
                modalOpen = false;
                activeReturnCondition = values[which];
                showReturnReceipt();
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> { modalOpen = false; });
        dialog.show();
    }

    private void chooseReturnDisposition() {
        captureReturnDraftFields();
        String[] labels = new String[]{"Quarantine", "Restock after inspection", "Damaged / dispose after inspection", "Return to vendor"};
        String[] values = new String[]{"quarantine", "restock", "dispose", "return_to_vendor"};
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Proposed disposition")
            .setItems(labels, (value, which) -> {
                modalOpen = false;
                activeReturnDisposition = values[which];
                showReturnReceipt();
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> { modalOpen = false; });
        dialog.show();
    }

    private String normalizedReturnDisposition(String value) {
        String normalized = value == null ? "" : value.trim().toLowerCase(Locale.US);
        return "restock".equals(normalized) || "dispose".equals(normalized) || "return_to_vendor".equals(normalized) ? normalized : "quarantine";
    }

    private String returnDispositionLabel(String value) {
        if ("restock".equals(value)) return "Restock after inspection";
        if ("dispose".equals(value)) return "Dispose after inspection";
        if ("return_to_vendor".equals(value)) return "Return to vendor";
        return "Quarantine";
    }

    private String returnTrackingLabel(JSONObject record) {
        if (record == null) return "";
        JSONArray values = record.optJSONArray("returnTracking");
        if (values != null && values.length() > 0) {
            JSONObject first = values.optJSONObject(0);
            if (first != null) {
                String tracking = first.optString("trackingNumber", first.optString("trackingNo", first.optString("trackingCode")));
                if (!tracking.isEmpty()) return tracking;
            }
        }
        return record.optString("trackingNumber");
    }

    private void takeReturnPhoto() {
        captureReturnDraftFields();
        if (activeReturnPhotos.size() >= 3 || busy) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, RETURN_CAMERA_PERMISSION_REQUEST);
            return;
        }
        launchReturnPhotoCapture();
    }

    private void launchReturnPhotoCapture() {
        Intent intent = new Intent(this, PhotoCaptureActivity.class);
        startActivityForResult(intent, RETURN_PHOTO_REQUEST);
    }

    private void handleReturnPhotoResult(int resultCode, Intent data) {
        if (resultCode != RESULT_OK || data == null) {
            String error = data == null ? "" : data.getStringExtra(PhotoCaptureActivity.EXTRA_ERROR);
            if (error != null && !error.trim().isEmpty()) {
                activeReturnError = error;
                feedback(false);
            }
            showReturnReceipt();
            return;
        }
        String path = data.getStringExtra(PhotoCaptureActivity.EXTRA_PHOTO_PATH);
        File photo = path == null ? null : new File(path);
        if (photo == null || !photo.isFile() || photo.length() <= 0) {
            activeReturnError = "The camera did not return a usable receipt photo.";
            feedback(false);
            showReturnReceipt();
            return;
        }
        busy = true;
        showLoading("Preparing return photo…");
        new Thread(() -> {
            try {
                PhotoPayload payload = prepareReturnPhoto(photo);
                JSONObject saved = persistReturnPhoto(photo, payload);
                runOnUiThread(() -> {
                    busy = false;
                    activeReturnPhotos.add(saved);
                    activeReturnError = "";
                    feedback(true);
                    showReturnReceipt();
                    Toast.makeText(LauncherActivity.this, "Return photo ready to save.", Toast.LENGTH_SHORT).show();
                });
            } catch (Exception error) {
                if (photo.exists()) photo.delete();
                runOnUiThread(() -> {
                    busy = false;
                    activeReturnError = error.getMessage() == null ? "Unable to prepare the return photo." : error.getMessage();
                    feedback(false);
                    showReturnReceipt();
                });
            }
        }, "DataPlusReturnPhotoPrepare").start();
    }

    private JSONObject persistReturnPhoto(File sourcePhoto, PhotoPayload payload) throws Exception {
        String id = UUID.randomUUID().toString();
        File directory = new File(getFilesDir(), "return-receipt-drafts");
        if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("The app could not create its return photo folder.");
        File saved = new File(directory, id + ".jpg");
        try (FileOutputStream output = new FileOutputStream(saved)) { output.write(payload.bytes); }
        if (sourcePhoto.exists()) sourcePhoto.delete();
        JSONObject result = new JSONObject();
        result.put("id", id);
        result.put("path", saved.getAbsolutePath());
        result.put("byteSize", payload.bytes.length);
        result.put("width", payload.width);
        result.put("height", payload.height);
        return result;
    }

    private void removeLastReturnPhoto() {
        captureReturnDraftFields();
        if (activeReturnPhotos.isEmpty()) return;
        JSONObject removed = activeReturnPhotos.remove(activeReturnPhotos.size() - 1);
        File file = new File(removed.optString("path"));
        if (file.isFile()) file.delete();
        showReturnReceipt();
    }

    private void finishReturnReceipt() {
        if (busy) return;
        captureReturnDraftFields();
        activeReturnError = "";
        if (activeReturnWarehouseId.isEmpty()) {
            activeReturnError = "Choose the physical warehouse receiving this package.";
            showReturnReceipt();
            return;
        }
        if (returnWarehouseRequiresBin() && activeReturnBin.isEmpty()) {
            activeReturnError = "This warehouse requires a configured bin or receiving location.";
            showReturnReceipt();
            return;
        }
        int selectedCount = 0;
        for (int index = 0; index < activeReturnItems.length(); index++) {
            JSONObject item = activeReturnItems.optJSONObject(index);
            if (item != null) selectedCount += Math.max(0, item.optInt("draftReceivedQty", 0));
        }
        if (selectedCount <= 0) {
            activeReturnError = "Enter the quantities physically received.";
            showReturnReceipt();
            return;
        }
        if ("New".equals(activeReturnCondition) && "restock".equals(activeReturnDisposition) && activeReturnPhotos.isEmpty()) {
            activeReturnError = "Take one photo before receiving a New item for restock.";
            showReturnReceipt();
            return;
        }
        busy = true;
        showLoading("Saving return receipt…");
        new Thread(() -> {
            try {
                JSONArray attachments = buildReturnAttachments();
                JSONArray items = buildReturnReceiptItems(activeReturnIsNew);
                runOnUiThread(() -> submitReturnReceipt(items, attachments));
            } catch (Exception error) {
                runOnUiThread(() -> returnSaveFailed(error.getMessage()));
            }
        }, "DataPlusReturnSavePrepare").start();
    }

    private JSONArray buildReturnAttachments() throws Exception {
        JSONArray attachments = new JSONArray();
        for (int index = 0; index < activeReturnPhotos.size(); index++) {
            JSONObject saved = activeReturnPhotos.get(index);
            File file = new File(saved.optString("path"));
            byte[] bytes = readQueuedPhoto(file);
            if (bytes.length > RETURN_PHOTO_MAX_BYTES) throw new IllegalStateException("Return photo " + (index + 1) + " is too large. Remove it and take it again.");
            JSONObject attachment = new JSONObject();
            attachment.put("id", saved.optString("id", UUID.randomUUID().toString()));
            attachment.put("name", "return-receipt-" + (index + 1) + ".jpg");
            attachment.put("size", bytes.length);
            attachment.put("mimeType", "image/jpeg");
            attachment.put("dataUrl", "data:image/jpeg;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP));
            attachment.put("stage", "received");
            attachments.put(attachment);
        }
        return attachments;
    }

    private JSONArray buildReturnReceiptItems(boolean selectedOnly) {
        JSONArray items = new JSONArray();
        for (int index = 0; index < activeReturnItems.length(); index++) {
            JSONObject source = activeReturnItems.optJSONObject(index);
            if (source == null) continue;
            int received = Math.max(0, source.optInt("draftReceivedQty", 0));
            if (selectedOnly && received <= 0) continue;
            JSONObject item = copyJson(source);
            try {
                item.remove("draftReceivedQty");
                item.put("qty", selectedOnly ? received : Math.max(1, source.optInt("qty", 1)));
                item.put("receivedQty", received);
                item.put("lineIndex", source.optInt("lineIndex", index));
            } catch (Exception ignored) {}
            items.put(item);
        }
        return items;
    }

    private void submitReturnReceipt(JSONArray items, JSONArray attachments) {
        if (!activeReturnIsNew) {
            patchReturnReceipt(activeReturnRecord, items, attachments);
            return;
        }
        if (activeReturnOrder == null || activeReturnOrder.optString("id").isEmpty()) {
            returnSaveFailed("The matching order is no longer available.");
            return;
        }
        JSONObject body = new JSONObject();
        try {
            body.put("warehouseId", activeReturnWarehouseId);
            body.put("items", items);
            body.put("condition", activeReturnCondition);
            body.put("reason", "Unscheduled warehouse return matched from carrier tracking.");
            body.put("note", activeReturnNotes);
            body.put("attachments", attachments);
            body.put("returnLabelPolicy", "customer_provided");
        } catch (Exception ignored) {}
        api.post("/api/orders/" + Uri.encode(activeReturnOrder.optString("id")) + "/returns", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                JSONObject created = response.optJSONObject("return");
                if (created == null) {
                    returnSaveFailed("DataPlus created the return but did not return its receipt record. Refresh Returns before scanning again.");
                    return;
                }
                activeReturnRecord = created;
                activeReturnIsNew = false;
                patchReturnReceipt(created, items, attachments);
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else returnSaveFailed(error.getMessage());
            }
        });
    }

    private void patchReturnReceipt(JSONObject record, JSONArray items, JSONArray attachments) {
        if (record == null || record.optString("id").isEmpty()) {
            returnSaveFailed("The return record is missing. Refresh Returns and try again.");
            return;
        }
        JSONObject body = new JSONObject();
        try {
            body.put("status", "received");
            body.put("inspectionStatus", "pending");
            body.put("receiptOnly", true);
            body.put("expectedUpdatedAt", record.optString("updatedAt"));
            body.put("warehouseId", activeReturnWarehouseId);
            body.put("binLocation", activeReturnBin);
            body.put("condition", activeReturnCondition);
            body.put("disposition", activeReturnDisposition);
            body.put("inspectionNotes", activeReturnNotes);
            body.put("items", items);
            body.put("attachments", attachments);
        } catch (Exception ignored) {}
        api.patch("/api/returns/" + Uri.encode(record.optString("id")), body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                JSONObject saved = response.optJSONObject("return");
                if (!returnPhotosSaved(saved, attachments)) {
                    returnSaveFailed("The receipt was recorded, but one or more photos were not confirmed as saved. Reopen this return before continuing.");
                    return;
                }
                busy = false;
                int photoCount = attachments.length();
                cleanupReturnPhotoFiles();
                clearReturnDraft(false);
                feedback(true);
                Toast.makeText(LauncherActivity.this, "Return received" + (photoCount > 0 ? " with " + photoCount + " photo" + (photoCount == 1 ? "" : "s") : "") + ". Stock is pending inspection.", Toast.LENGTH_LONG).show();
                showReturnsDashboard(true);
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else returnSaveFailed(error.getMessage());
            }
        });
    }

    private boolean returnPhotosSaved(JSONObject saved, JSONArray submitted) {
        if (submitted.length() == 0) return true;
        if (saved == null) return false;
        JSONArray attachments = saved.optJSONArray("attachments");
        if (attachments == null) return false;
        Set<String> ids = new HashSet<>();
        for (int index = 0; index < attachments.length(); index++) {
            JSONObject attachment = attachments.optJSONObject(index);
            if (attachment != null) ids.add(attachment.optString("id"));
        }
        for (int index = 0; index < submitted.length(); index++) {
            JSONObject attachment = submitted.optJSONObject(index);
            if (attachment != null && !ids.contains(attachment.optString("id"))) return false;
        }
        return true;
    }

    private void returnSaveFailed(String message) {
        busy = false;
        activeReturnError = message == null || message.trim().isEmpty() ? "Unable to save this return receipt." : message;
        feedback(false);
        showReturnReceipt();
        Toast.makeText(this, activeReturnError, Toast.LENGTH_LONG).show();
    }

    private void cleanupReturnPhotoFiles() {
        for (JSONObject photo : activeReturnPhotos) {
            File file = new File(photo.optString("path"));
            if (file.isFile()) file.delete();
        }
    }

    private void clearReturnDraft(boolean deletePhotos) {
        captureReturnDraftFields();
        if (deletePhotos) cleanupReturnPhotoFiles();
        activeReturnRecord = null;
        activeReturnOrder = null;
        activeReturnItems = new JSONArray();
        activeReturnPhotos.clear();
        activeReturnIsNew = false;
        activeReturnTracking = "";
        activeReturnWarehouseId = "";
        activeReturnCondition = "Unknown";
        activeReturnDisposition = "quarantine";
        activeReturnNotes = "";
        activeReturnBin = "";
        activeReturnError = "";
    }

    private void showOutboundDashboard(boolean refresh) {
        screen = SCREEN_OUTBOUND;
        dashboardMode = SCREEN_OUTBOUND;
        currentAudit = null;
        currentOutboundSession = null;
        outboundScans = new JSONArray();
        activeOutboundPackage = null;
        pendingOutboundBarcode = "";
        modalOpen = false;
        resetScanBuffer();
        bottomNav.setVisibility(View.VISIBLE);
        backButton.setVisibility(View.GONE);
        accountButton.setVisibility(View.VISIBLE);
        toolbarTitle.setText("Outbound");
        updateNavSelection(SCREEN_OUTBOUND);
        if (refresh || outboundAudits.length() == 0) loadOutboundDashboard();
        else renderOutboundDashboard();
    }

    private void loadOutboundDashboard() {
        if (!isOnline()) {
            renderOutboundDashboard();
            return;
        }
        showLoading("Loading outbound handoffs…");
        api.get("/api/fulfillment/outbound-audits?limit=100", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                outboundAudits = response.optJSONArray("audits");
                if (outboundAudits == null) outboundAudits = new JSONArray();
                if (warehouses.length() > 0) {
                    renderOutboundDashboard();
                    return;
                }
                api.get("/api/app/references?include=warehouses", new ApiClient.Callback() {
                    @Override public void onSuccess(JSONObject referenceResponse) {
                        warehouses = referenceResponse.optJSONArray("warehouses");
                        if (warehouses == null) warehouses = new JSONArray();
                        renderOutboundDashboard();
                    }
                    @Override public void onError(ApiClient.ApiException error) { renderOutboundDashboard(); }
                });
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to load outbound handoffs", error.getMessage(), LauncherActivity.this::loadOutboundDashboard);
            }
        });
    }

    private void renderOutboundDashboard() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout page = Ui.column(this, 0);
        page.setPadding(Ui.dp(this, 14), Ui.dp(this, 16), Ui.dp(this, 14), Ui.dp(this, 28));

        page.addView(Ui.text(this, "Outbound handoffs", 24, Ui.TEXT, true));
        TextView subtitle = Ui.text(this, "Scan every shipping label with the G47 before the packages leave the warehouse.", 14, Ui.MUTED, false);
        Ui.margin(subtitle, 0, 5, 0, 16);
        page.addView(subtitle);

        LinearLayout scannerCard = Ui.card(this);
        scannerCard.setBackground(Ui.bordered(Ui.SURFACE, 0xFFBFDBFE, 18, this));
        scannerCard.addView(Ui.text(this, "Scan to open a handoff", 17, Ui.TEXT, true));
        TextView scannerHelp = Ui.text(this, "Press either G47 trigger. The app will open the available outbound audit and process the label.", 13, Ui.MUTED, false);
        Ui.margin(scannerHelp, 0, 4, 0, 0);
        scannerCard.addView(scannerHelp);
        scannerCapture = scannerCaptureField("Waiting for tracking barcode");
        LinearLayout.LayoutParams dashboardPreviewParams = Ui.matchWrap();
        dashboardPreviewParams.height = Ui.dp(this, 52);
        dashboardPreviewParams.setMargins(0, Ui.dp(this, 14), 0, 0);
        scannerCard.addView(scannerCapture, dashboardPreviewParams);
        scannerStatus = Ui.text(this, "Scanner input active · press either G47 trigger", 12, Ui.SUCCESS, true);
        Ui.margin(scannerStatus, 0, 8, 0, 0);
        scannerCard.addView(scannerStatus);
        LinearLayout.LayoutParams dashboardScannerParams = Ui.matchWrap();
        dashboardScannerParams.setMargins(0, 0, 0, Ui.dp(this, 14));
        page.addView(scannerCard, dashboardScannerParams);

        LinearLayout actions = Ui.row(this);
        Button start = Ui.button(this, "Use current audit", true);
        start.setOnClickListener(view -> showStartOutboundDialog());
        actions.addView(start, new LinearLayout.LayoutParams(0, Ui.dp(this, 50), 1));
        Button refresh = Ui.button(this, "Refresh", false);
        refresh.setOnClickListener(view -> loadOutboundDashboard());
        LinearLayout.LayoutParams refreshParams = new LinearLayout.LayoutParams(Ui.dp(this, 110), Ui.dp(this, 50));
        refreshParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        actions.addView(refresh, refreshParams);
        page.addView(actions, Ui.matchWrap());

        int shown = 0;
        for (int index = 0; index < outboundAudits.length() && shown < 12; index++) {
            JSONObject audit = outboundAudits.optJSONObject(index);
            if (audit == null) continue;
            LinearLayout card = outboundAuditCard(audit);
            LinearLayout.LayoutParams params = Ui.matchWrap();
            params.setMargins(0, Ui.dp(this, shown == 0 ? 18 : 10), 0, 0);
            page.addView(card, params);
            shown++;
        }
        if (shown == 0) {
            LinearLayout empty = Ui.card(this);
            TextView icon = Ui.text(this, "⇥", 32, Ui.MUTED, false);
            icon.setGravity(Gravity.CENTER);
            empty.addView(icon, Ui.matchWrap());
            TextView title = Ui.text(this, "No outbound audits yet", 17, Ui.TEXT, true);
            title.setGravity(Gravity.CENTER);
            Ui.margin(title, 0, 8, 0, 4);
            empty.addView(title);
            TextView detail = Ui.text(this, "Start the current operating session, then scan package tracking labels natively.", 13, Ui.MUTED, false);
            detail.setGravity(Gravity.CENTER);
            empty.addView(detail);
            LinearLayout.LayoutParams params = Ui.matchWrap();
            params.setMargins(0, Ui.dp(this, 18), 0, 0);
            page.addView(empty, params);
        }
        scroll.addView(page);
        setScreen(scroll);
        page.requestFocus();
        focusScanner();
    }

    private List<JSONObject> openOutboundAudits() {
        List<JSONObject> open = new ArrayList<>();
        for (int index = 0; index < outboundAudits.length(); index++) {
            JSONObject audit = outboundAudits.optJSONObject(index);
            if (audit != null && "open".equalsIgnoreCase(audit.optString("status"))) open.add(audit);
        }
        return open;
    }

    private List<JSONObject> physicalWarehouses() {
        List<JSONObject> physical = new ArrayList<>();
        for (int index = 0; index < warehouses.length(); index++) {
            JSONObject warehouse = warehouses.optJSONObject(index);
            if (warehouse != null && isPhysicalWarehouse(warehouse)) physical.add(warehouse);
        }
        return physical;
    }

    private void routeOutboundDashboardScan(String rawBarcode) {
        routeOutboundDashboardScan(rawBarcode, false);
    }

    private void routeOutboundDashboardScan(String rawBarcode, boolean allowUnrecognizedTracking) {
        String barcode = normalizedScannerValue(rawBarcode);
        if (barcode.isEmpty() || busy) return;
        if (!allowUnrecognizedTracking && !isLikelyOutboundTracking(barcode)) {
            rejectNonTrackingBarcode(barcode);
            return;
        }
        if (!isOnline()) {
            scannerMessage("Offline — reconnect before scanning.", false);
            feedback(false);
            return;
        }
        pendingOutboundBarcode = barcode;
        scannerMessage("Opening handoff for " + barcode + "…", true);
        List<JSONObject> open = openOutboundAudits();
        if (open.size() == 1) {
            openOutboundAudit(open.get(0).optString("id"));
            return;
        }
        if (open.size() > 1) {
            chooseOutboundAuditForPendingScan(open);
            return;
        }
        List<JSONObject> physical = physicalWarehouses();
        if (physical.size() == 1) {
            startOutboundAudit(physical.get(0));
            return;
        }
        showStartOutboundDialog();
    }

    private void chooseOutboundAuditForPendingScan(List<JSONObject> open) {
        String[] labels = new String[open.size()];
        for (int index = 0; index < open.size(); index++) {
            JSONObject audit = open.get(index);
            labels[index] = outboundAuditReference(audit) + " · " + audit.optString("warehouseName", "Warehouse");
        }
        boolean[] selected = new boolean[]{false};
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Choose the outbound handoff")
            .setMessage("The label is ready. Choose which open handoff should receive it.")
            .setItems(labels, (value, which) -> {
                selected[0] = true;
                modalOpen = false;
                openOutboundAudit(open.get(which).optString("id"));
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            if (!selected[0]) {
                pendingOutboundBarcode = "";
                resetScanBuffer();
                focusScanner();
            }
        });
        dialog.show();
    }

    private LinearLayout outboundAuditCard(JSONObject audit) {
        boolean open = "open".equalsIgnoreCase(audit.optString("status"));
        LinearLayout card = Ui.card(this);
        card.setClickable(true);
        card.setFocusable(true);
        card.setOnClickListener(view -> {
            if (open) openOutboundAudit(audit.optString("id"));
            else openWeb("/warehouse/outbound");
        });
        LinearLayout heading = Ui.row(this);
        heading.addView(Ui.text(this, outboundAuditReference(audit), 18, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        heading.addView(Ui.chip(this, open ? "Open" : "Closed", open ? Ui.WARNING : Ui.SUCCESS, open ? Ui.WARNING_SOFT : Ui.SUCCESS_SOFT));
        card.addView(heading);
        TextView sessionDate = Ui.text(this, (audit.optBoolean("isCurrentOperatingSession") ? "Current · " : "Operating date · ") + outboundSessionDate(audit), 12, open ? Ui.PRIMARY : Ui.MUTED, true);
        Ui.margin(sessionDate, 0, 7, 0, 0);
        card.addView(sessionDate);
        TextView warehouse = Ui.text(this, audit.optString("warehouseName", "Warehouse"), 14, Ui.TEXT, true);
        Ui.margin(warehouse, 0, 9, 0, 3);
        card.addView(warehouse);
        card.addView(Ui.text(this, "Operating mixed-carrier session", 13, Ui.MUTED, false));
        String counts = audit.optInt("packageCount") + " package" + (audit.optInt("packageCount") == 1 ? "" : "s")
            + " · " + audit.optInt("matchedCount") + " matched";
        if (audit.optInt("pendingMatchCount") > 0) counts += " · " + audit.optInt("pendingMatchCount") + " matching";
        if (audit.optInt("unmatchedCount") > 0) counts += " · " + audit.optInt("unmatchedCount") + " unmatched";
        TextView progress = Ui.text(this, counts, 12, audit.optInt("unmatchedCount") > 0 ? Ui.WARNING : Ui.MUTED, false);
        Ui.margin(progress, 0, 12, 0, 0);
        card.addView(progress);
        return card;
    }

    private void showStartOutboundDialog() {
        List<JSONObject> physical = physicalWarehouses();
        if (physical.isEmpty()) {
            Toast.makeText(this, "No active physical warehouse is available.", Toast.LENGTH_LONG).show();
            return;
        }
        String[] names = new String[physical.size()];
        for (int index = 0; index < physical.size(); index++) names[index] = warehouseName(physical.get(index));
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle(pendingOutboundBarcode.isEmpty() ? "Use current outbound audit" : "Choose warehouse for scanned package")
            .setItems(names, (value, which) -> startOutboundAudit(physical.get(which)))
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            if (SCREEN_OUTBOUND.equals(screen) && !busy) {
                pendingOutboundBarcode = "";
                resetScanBuffer();
                focusScanner();
            }
        });
        dialog.show();
    }

    private void startOutboundAudit(JSONObject warehouse) {
        if (busy || !isOnline()) return;
        busy = true;
        showLoading("Opening current outbound audit…");
        JSONObject body = new JSONObject();
        try {
            body.put("warehouseId", warehouse.optString("id"));
            body.put("warehouseName", warehouseName(warehouse));
            body.put("carrier", "");
            body.put("notes", "Started from the Warehouse Android app");
        } catch (Exception ignored) {}
        api.post("/api/fulfillment/outbound-audits", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                JSONObject audit = response.optJSONObject("audit");
                if (audit == null || audit.optString("id").isEmpty()) {
                    showRetry("Outbound audit unavailable", "DataPlus did not return an audit.", LauncherActivity.this::loadOutboundDashboard);
                    return;
                }
                Toast.makeText(LauncherActivity.this, response.optString("message", "Outbound audit ready."), Toast.LENGTH_SHORT).show();
                openOutboundAudit(audit.optString("id"));
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to start outbound audit", error.getMessage(), LauncherActivity.this::loadOutboundDashboard);
            }
        });
    }

    private void openOutboundAudit(String auditId) {
        if (auditId == null || auditId.trim().isEmpty()) return;
        showLoading("Opening outbound scanner…");
        api.get("/api/fulfillment/outbound-audits/" + Uri.encode(auditId), new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                currentOutboundSession = response.optJSONObject("session");
                outboundScans = response.optJSONArray("scans");
                if (outboundScans == null) outboundScans = new JSONArray();
                activeOutboundPackage = null;
                if (currentOutboundSession == null) {
                    showRetry("Outbound audit not found", "DataPlus did not return this handoff.", () -> showOutboundDashboard(true));
                    return;
                }
                showOutboundScanner();
                if (!pendingOutboundBarcode.isEmpty()) {
                    String barcode = pendingOutboundBarcode;
                    pendingOutboundBarcode = "";
                    recordOutboundPackage(barcode);
                }
            }
            @Override public void onError(ApiClient.ApiException error) {
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to open outbound scanner", error.getMessage(), () -> openOutboundAudit(auditId));
            }
        });
    }

    private JSONObject firstIncompleteRequiredPackage() {
        return null;
    }

    private void showOutboundScanner() {
        if (currentOutboundSession == null) return;
        screen = SCREEN_OUTBOUND_SCANNER;
        modalOpen = false;
        busy = false;
        bottomNav.setVisibility(View.GONE);
        backButton.setVisibility(View.VISIBLE);
        accountButton.setVisibility(View.VISIBLE);
        toolbarTitle.setText(activeOutboundPackage == null ? "Scan outbound" : "Scan package items");

        ScrollView scroll = new ScrollView(this);
        LinearLayout page = Ui.column(this, 0);
        page.setFocusableInTouchMode(true);
        page.setPadding(Ui.dp(this, 13), Ui.dp(this, 14), Ui.dp(this, 13), Ui.dp(this, 30));

        LinearLayout auditCard = Ui.card(this);
        LinearLayout heading = Ui.row(this);
        heading.addView(Ui.text(this, outboundAuditReference(currentOutboundSession), 18, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        heading.addView(Ui.chip(this, currentOutboundSession.optString("status", "open"), Ui.SUCCESS, Ui.SUCCESS_SOFT));
        auditCard.addView(heading);
        TextView warehouse = Ui.text(this, currentOutboundSession.optString("warehouseName", "Warehouse"), 14, Ui.TEXT, true);
        Ui.margin(warehouse, 0, 9, 0, 3);
        auditCard.addView(warehouse);
        auditCard.addView(Ui.text(this, "Operating mixed-carrier session · " + outboundSessionDate(currentOutboundSession), 13, Ui.MUTED, false));
        String summary = currentOutboundSession.optInt("packageCount") + " packages · " + currentOutboundSession.optInt("matchedCount") + " matched";
        if (currentOutboundSession.optInt("pendingMatchCount") > 0) summary += " · " + currentOutboundSession.optInt("pendingMatchCount") + " matching";
        if (currentOutboundSession.optInt("unmatchedCount") > 0) summary += " · " + currentOutboundSession.optInt("unmatchedCount") + " unmatched";
        TextView counts = Ui.text(this, summary, 13, currentOutboundSession.optInt("unmatchedCount") > 0 ? Ui.WARNING : Ui.MUTED, true);
        Ui.margin(counts, 0, 12, 0, 0);
        auditCard.addView(counts);
        TextView carrierBreakdown = Ui.text(this, outboundCarrierBreakdownLabel(currentOutboundSession), 12, Ui.MUTED, false);
        Ui.margin(carrierBreakdown, 0, 7, 0, 0);
        auditCard.addView(carrierBreakdown);
        page.addView(auditCard, Ui.matchWrap());

        if (activeOutboundPackage != null) addActiveOutboundPackage(page);

        LinearLayout scannerCard = Ui.card(this);
        scannerCard.setBackground(Ui.bordered(Ui.SURFACE, activeOutboundPackage == null ? 0xFFBFDBFE : 0xFFFCD34D, 18, this));
        LinearLayout scannerHeading = Ui.row(this);
        TextView scannerIcon = Ui.text(this, activeOutboundPackage == null ? "⇥" : "▣", 24, Color.WHITE, true);
        scannerIcon.setGravity(Gravity.CENTER);
        scannerIcon.setBackground(Ui.rounded(activeOutboundPackage == null ? Ui.PRIMARY : Ui.WARNING, 15, this));
        scannerHeading.addView(scannerIcon, new LinearLayout.LayoutParams(Ui.dp(this, 52), Ui.dp(this, 52)));
        LinearLayout scannerTitle = Ui.column(this, 0);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        titleParams.setMargins(Ui.dp(this, 12), 0, 0, 0);
        scannerHeading.addView(scannerTitle, titleParams);
        scannerTitle.addView(Ui.text(this, activeOutboundPackage == null ? "Tracking scanner ready" : "Item scanner ready", 17, Ui.TEXT, true));
        TextView instruction = Ui.text(this, activeOutboundPackage == null
            ? "Scan the shipping label. DataPlus saves it immediately and matches the order in the background."
            : "Scan product UPCs continuously, then tap Finish scanning when the final package is ready for its photo.", 13, Ui.MUTED, false);
        Ui.margin(instruction, 0, 3, 0, 0);
        scannerTitle.addView(instruction);
        scannerCard.addView(scannerHeading);

        scannerCapture = scannerCaptureField(activeOutboundPackage == null ? "Waiting for tracking barcode" : "Waiting for item UPC");
        LinearLayout.LayoutParams previewParams = Ui.matchWrap();
        previewParams.height = Ui.dp(this, 54);
        previewParams.setMargins(0, Ui.dp(this, 16), 0, 0);
        scannerCard.addView(scannerCapture, previewParams);

        scannerStatus = Ui.text(this, "Scanner input active · press either G47 trigger", 12, Ui.SUCCESS, true);
        Ui.margin(scannerStatus, 0, 8, 0, 0);
        scannerCard.addView(scannerStatus);

        LinearLayout fallbackRow = Ui.row(this);
        Button typeButton = Ui.button(this, activeOutboundPackage == null ? "Type tracking" : "Type item UPC", false);
        typeButton.setOnClickListener(view -> showOutboundManualBarcodeDialog());
        fallbackRow.addView(typeButton, new LinearLayout.LayoutParams(0, Ui.dp(this, 50), 1));
        Button webButton = Ui.button(this, pendingOutboundPhotoCount() > 0 ? "Photo uploads " + pendingOutboundPhotoCount() : "Photo uploads", false);
        webButton.setOnClickListener(view -> {
            retryPendingOutboundPhotos();
            Toast.makeText(this, pendingOutboundPhotoCount() > 0 ? "Pending photos are uploading in the background." : "No package photos are waiting to upload.", Toast.LENGTH_SHORT).show();
        });
        LinearLayout.LayoutParams webParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 50), 1);
        webParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        fallbackRow.addView(webButton, webParams);
        LinearLayout.LayoutParams fallbackParams = Ui.matchWrap();
        fallbackParams.setMargins(0, Ui.dp(this, 12), 0, 0);
        scannerCard.addView(fallbackRow, fallbackParams);
        LinearLayout.LayoutParams scannerParams = Ui.matchWrap();
        scannerParams.setMargins(0, Ui.dp(this, 12), 0, 0);
        page.addView(scannerCard, scannerParams);

        TextView recentTitle = Ui.text(this, "Scanned packages", 17, Ui.TEXT, true);
        Ui.margin(recentTitle, 2, 20, 0, 8);
        page.addView(recentTitle);
        LinearLayout packageList = Ui.column(this, 0);
        addOutboundPackageFilters(page, packageList);
        addRecentOutboundPackages(packageList);
        page.addView(packageList, Ui.matchWrap());

        LinearLayout actionCard = Ui.card(this);
        Button reconcile = Ui.button(this, "Recheck unmatched packages", false);
        reconcile.setEnabled(currentOutboundSession.optInt("unmatchedCount") > 0);
        reconcile.setOnClickListener(view -> reconcileOutboundAudit());
        actionCard.addView(reconcile, Ui.matchWrap());
        Button close = Ui.button(this, "Close handoff audit", false);
        close.setTextColor(Ui.ERROR);
        close.setOnClickListener(view -> showCloseOutboundDialog());
        Ui.margin(close, 0, 9, 0, 0);
        actionCard.addView(close, Ui.matchWrap());
        LinearLayout.LayoutParams actionParams = Ui.matchWrap();
        actionParams.setMargins(0, Ui.dp(this, 18), 0, 0);
        page.addView(actionCard, actionParams);

        scroll.addView(page);
        setScreen(scroll);
        page.requestFocus();
        focusScanner();
    }

    private void addActiveOutboundPackage(LinearLayout page) {
        LinearLayout card = Ui.card(this);
        card.setBackground(Ui.bordered(Ui.WARNING_SOFT, 0xFFFCD34D, 16, this));
        LinearLayout heading = Ui.row(this);
        heading.addView(Ui.text(this, "Step 2 · Optional product UPC", 16, Ui.TEXT, true), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        heading.addView(Ui.chip(this, outboundItemProgress(activeOutboundPackage), Ui.WARNING, 0xFFFFFBEB));
        card.addView(heading);
        TextView tracking = Ui.text(this, activeOutboundPackage.optString("trackingNumber", "Package"), 14, Ui.TEXT, true);
        tracking.setTypeface(Typeface.MONOSPACE);
        Ui.margin(tracking, 0, 9, 0, 3);
        card.addView(tracking);
        card.addView(Ui.text(this, outboundOrderLabel(activeOutboundPackage), 13, Ui.MUTED, false));
        Button skip = Ui.button(this, "Finish scanning", true);
        skip.setOnClickListener(view -> {
            JSONObject scan = activeOutboundPackage;
            activeOutboundPackage = null;
            showOutboundPhotoChoice(scan, false);
        });
        Ui.margin(skip, 0, 12, 0, 0);
        card.addView(skip, Ui.matchWrap());
        LinearLayout.LayoutParams params = Ui.matchWrap();
        params.setMargins(0, Ui.dp(this, 12), 0, 0);
        page.addView(card, params);
    }

    private void addRecentOutboundPackages(LinearLayout page) {
        if (outboundScans.length() == 0) {
            LinearLayout empty = Ui.card(this);
            TextView text = Ui.text(this, "Scan the first tracking label to begin.", 14, Ui.MUTED, false);
            text.setGravity(Gravity.CENTER);
            empty.addView(text, Ui.matchWrap());
            page.addView(empty, Ui.matchWrap());
            return;
        }
        int shown = 0;
        for (int index = 0; index < outboundScans.length(); index++) {
            JSONObject scan = outboundScans.optJSONObject(index);
            if (scan == null) continue;
            boolean unmatched = "unmatched".equalsIgnoreCase(scan.optString("matchStatus"));
            boolean matching = "pending".equalsIgnoreCase(scan.optString("matchStatus"));
            if ("matched".equals(outboundPackageFilter) && (unmatched || matching)) continue;
            if ("unmatched".equals(outboundPackageFilter) && !unmatched) continue;
            LinearLayout card = Ui.card(this);
            card.setClickable(true);
            card.setFocusable(true);
            card.setOnClickListener(view -> showOutboundPackageDetails(scan));
            LinearLayout first = Ui.row(this);
            TextView tracking = Ui.text(this, scan.optString("trackingNumber", "Package"), 14, Ui.TEXT, true);
            tracking.setTypeface(Typeface.MONOSPACE);
            first.addView(tracking, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            first.addView(Ui.chip(this, matching ? "Matching" : unmatched ? "Unmatched" : "Matched", matching ? Ui.PRIMARY : unmatched ? Ui.WARNING : Ui.SUCCESS, matching ? 0xFFEFF6FF : unmatched ? Ui.WARNING_SOFT : Ui.SUCCESS_SOFT));
            card.addView(first);
            TextView order = Ui.text(this, outboundOrderLabel(scan), 13, Ui.MUTED, false);
            Ui.margin(order, 0, 7, 0, 0);
            card.addView(order);
            if (scan.optInt("liveItemExpectedCount") > 0 || scan.optInt("liveItemScannedCount") > 0) {
                TextView items = Ui.text(this, outboundItemVerificationLabel(scan), 12, "complete".equalsIgnoreCase(scan.optString("liveItemStatus")) ? Ui.SUCCESS : Ui.WARNING, true);
                Ui.margin(items, 0, 6, 0, 0);
                card.addView(items);
            }
            TextView hint = Ui.text(this, "Tap to view package details", 11, Ui.PRIMARY, true);
            Ui.margin(hint, 0, 8, 0, 0);
            card.addView(hint);
            LinearLayout.LayoutParams params = Ui.matchWrap();
            params.setMargins(0, shown == 0 ? 0 : Ui.dp(this, 8), 0, 0);
            page.addView(card, params);
            shown++;
        }
        if (shown == 0) {
            LinearLayout empty = Ui.card(this);
            TextView text = Ui.text(this, "No " + outboundPackageFilter + " packages in this handoff.", 13, Ui.MUTED, false);
            text.setGravity(Gravity.CENTER);
            empty.addView(text, Ui.matchWrap());
            page.addView(empty, Ui.matchWrap());
        }
    }

    private void addOutboundPackageFilters(LinearLayout page, LinearLayout packageList) {
        LinearLayout filters = Ui.row(this);
        Button all = Ui.button(this, "All " + currentOutboundSession.optInt("packageCount"), false);
        Button matched = Ui.button(this, "Matched " + currentOutboundSession.optInt("matchedCount"), false);
        Button unmatched = Ui.button(this, "Unmatched " + currentOutboundSession.optInt("unmatchedCount"), false);
        Button[] buttons = new Button[]{all, matched, unmatched};
        String[] values = new String[]{"all", "matched", "unmatched"};
        for (int index = 0; index < buttons.length; index++) {
            final int selected = index;
            LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, Ui.dp(this, 44), 1);
            if (index > 0) params.setMargins(Ui.dp(this, 6), 0, 0, 0);
            filters.addView(buttons[index], params);
            buttons[index].setOnClickListener(view -> {
                outboundPackageFilter = values[selected];
                styleOutboundFilterButtons(buttons, values);
                packageList.removeAllViews();
                addRecentOutboundPackages(packageList);
            });
        }
        styleOutboundFilterButtons(buttons, values);
        LinearLayout.LayoutParams filterParams = Ui.matchWrap();
        filterParams.setMargins(0, 0, 0, Ui.dp(this, 8));
        page.addView(filters, filterParams);
    }

    private void styleOutboundFilterButtons(Button[] buttons, String[] values) {
        for (int index = 0; index < buttons.length; index++) {
            boolean selected = values[index].equals(outboundPackageFilter);
            buttons[index].setTextColor(selected ? Color.WHITE : Ui.TEXT);
            buttons[index].setBackground(Ui.rounded(selected ? Ui.PRIMARY : 0xFFF8FAFC, 12, this));
        }
    }

    private void showOutboundPackageDetails(JSONObject scan) {
        boolean unmatched = "unmatched".equalsIgnoreCase(scan.optString("matchStatus"));
        boolean matching = "pending".equalsIgnoreCase(scan.optString("matchStatus"));
        boolean canScanItems = true;
        StringBuilder detail = new StringBuilder();
        detail.append(matching ? "Order matching in background" : unmatched ? "No order match" : outboundOrderLabel(scan));
        if (scan.optInt("liveItemExpectedCount") > 0 || scan.optInt("liveItemScannedCount") > 0) {
            detail.append("\n\n").append(outboundItemVerificationLabel(scan));
        }
        if (!scan.optString("carrier").isEmpty()) detail.append("\nCarrier: ").append(scan.optString("carrier"));
        if (!scan.optString("scannedByName").isEmpty()) detail.append("\nScanned by: ").append(scan.optString("scannedByName"));
        detail.append("\nPhotos: ").append(scan.optInt("evidenceCount") > 0 ? scan.optInt("evidenceCount") + " saved" : "optional · missing");
        AlertDialog.Builder builder = new AlertDialog.Builder(this)
            .setTitle(scan.optString("trackingNumber", "Package"))
            .setMessage(detail.toString())
            .setPositiveButton("Close", null)
            .setNeutralButton(scan.optInt("evidenceCount") > 0 ? "Another photo" : "Optional photo", (value, which) -> takeOutboundPhoto(scan));
        if (canScanItems) {
            builder.setNegativeButton("Scan package items", (value, which) -> {
                activeOutboundPackage = scan;
                showOutboundScanner();
            });
        }
        modalOpen = true;
        AlertDialog dialog = builder.create();
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            focusScanner();
        });
        dialog.show();
    }

    private void handleHardwareScan(String barcode) {
        if (SCREEN_OUTBOUND.equals(screen)) {
            routeOutboundDashboardScan(barcode);
        } else if (SCREEN_RETURNS.equals(screen)) {
            lookupReturnTracking(barcode, false);
        } else if (SCREEN_OUTBOUND_SCANNER.equals(screen)) {
            if (activeOutboundPackage == null) recordOutboundPackage(barcode);
            else recordOutboundItem(barcode);
        } else if (SCREEN_SCANNER.equals(screen) && "items".equals(scannerWorkspaceTab)) {
            scannerWorkspaceTab = "scan";
            showScanner();
            scannerSubmitHandler.postDelayed(() -> lookupBarcode(barcode), 120);
        } else {
            lookupBarcode(barcode);
        }
    }

    private void recordOutboundPackage(String rawTracking) {
        recordOutboundPackage(rawTracking, false);
    }

    private void recordOutboundPackage(String rawTracking, boolean allowUnrecognizedTracking) {
        String tracking = normalizedScannerValue(rawTracking);
        if (tracking.isEmpty() || currentOutboundSession == null || busy) return;
        if (!allowUnrecognizedTracking && !isLikelyOutboundTracking(tracking)) {
            rejectNonTrackingBarcode(tracking);
            return;
        }
        if (!isOnline()) {
            scannerMessage("Offline — reconnect before scanning.", false);
            feedback(false);
            return;
        }
        JSONObject existing = findOutboundPackage(tracking);
        if (existing != null) {
            scannerMessage("Scanned before: " + tracking, false);
            feedbackDuplicate();
            showOutboundPackageResultV2(existing, true, "This package was already scanned in this handoff.");
            return;
        }
        busy = true;
        scannerMessage("Saving " + tracking + "…", true);
        JSONObject body = new JSONObject();
        try {
            body.put("trackingNumber", tracking)
                .put("clientScanId", UUID.randomUUID().toString())
                .put("deferOrderMatch", true);
        } catch (Exception ignored) {}
        String path = "/api/fulfillment/outbound-audits/" + Uri.encode(currentOutboundSession.optString("id")) + "/scan";
        api.post(path, body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                JSONObject session = response.optJSONObject("session");
                JSONObject scan = response.optJSONObject("scan");
                String previousSessionId = currentOutboundSession == null ? "" : currentOutboundSession.optString("id");
                boolean operatingRollover = session != null && !previousSessionId.isEmpty() && !previousSessionId.equals(session.optString("id"));
                if (operatingRollover) {
                    outboundScans = new JSONArray();
                    activeOutboundPackage = null;
                }
                if (session != null) currentOutboundSession = session;
                if (scan == null) {
                    scannerMessage("Package details were not returned.", false);
                    feedback(false);
                    return;
                }
                updateOutboundScan(scan);
                activeOutboundPackage = scan;
                boolean duplicate = response.optBoolean("duplicate");
                if (duplicate) feedbackDuplicate();
                else feedback(true);
                showOutboundPackageResultV2(scan, duplicate, response.optString("message", duplicate ? "This package was already scanned in this handoff." : "Package recorded."));
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else {
                    scannerMessage(error.getMessage(), false);
                    feedback(false);
                    focusScanner();
                }
            }
        });
    }

    private JSONObject findOutboundPackage(String tracking) {
        String target = tracking.replaceAll("[^0-9A-Za-z]", "").toUpperCase(Locale.US);
        for (int index = 0; index < outboundScans.length(); index++) {
            JSONObject scan = outboundScans.optJSONObject(index);
            if (scan == null) continue;
            String saved = scan.optString("trackingNumber").replaceAll("[^0-9A-Za-z]", "").toUpperCase(Locale.US);
            if (!target.isEmpty() && target.equals(saved)) return scan;
        }
        return null;
    }

    private void showOutboundPackageResultV2(JSONObject scan, boolean duplicate, String message) {
        if (scan == null) return;
        if (duplicate && scan.optInt("evidenceCount") > 0) {
            activeOutboundPackage = null;
            showOutboundPhotoChoice(scan, true);
            return;
        }
        activeOutboundPackage = scan;
        Toast.makeText(this, duplicate ? "Already scanned. Scan a product UPC, or continue to its missing photo." : "Label saved. Press the scanner trigger again on a product UPC.", Toast.LENGTH_LONG).show();
        showOutboundScanner();
        return;
        /* Kept below as a compatibility layout for older embedded flows. */
        /*
        modalOpen = true;
        Dialog dialog = bottomDialog();
        LinearLayout sheet = Ui.column(this, 0);
        sheet.setPadding(Ui.dp(this, 20), Ui.dp(this, 12), Ui.dp(this, 20), Ui.dp(this, 24));
        sheet.setBackground(Ui.rounded(Ui.SURFACE, 24, this));
        TextView title = Ui.text(this, duplicate ? "Package scanned before" : "Step 2 · Scan product UPC", 20, duplicate ? Ui.WARNING : Ui.TEXT, true);
        Ui.margin(title, 0, 8, 0, 5);
        sheet.addView(title);
        sheet.addView(Ui.text(this, duplicate
            ? "This package is already in today's audit. You can verify a product UPC and add its missing photo."
            : message, 13, Ui.MUTED, false));

        LinearLayout packageCard = Ui.card(this);
        TextView tracking = Ui.text(this, scan.optString("trackingNumber", "Package"), 16, Ui.TEXT, true);
        tracking.setTypeface(Typeface.MONOSPACE);
        packageCard.addView(tracking);
        TextView order = Ui.text(this, outboundOrderLabel(scan), 13, Ui.MUTED, false);
        Ui.margin(order, 0, 8, 0, 0);
        packageCard.addView(order);
        TextView progress = Ui.text(this, "Optional UPC verification · " + outboundItemProgress(scan), 13, Ui.PRIMARY, true);
        Ui.margin(progress, 0, 8, 0, 0);
        packageCard.addView(progress);
        LinearLayout.LayoutParams packageParams = Ui.matchWrap();
        packageParams.setMargins(0, Ui.dp(this, 16), 0, 0);
        sheet.addView(packageCard, packageParams);

        sheet.addView(Ui.text(this, "Scan one or more product barcodes to compare them with the matched order. This step is optional and never blocks shipment.", 13, Ui.MUTED, false));
        LinearLayout actions = Ui.row(this);
        Button skipAll = Ui.button(this, "Skip UPC & photo", false);
        actions.addView(skipAll, new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1));
        Button continuePhoto = Ui.button(this, "Continue to photo", true);
        LinearLayout.LayoutParams photoParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1);
        photoParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        actions.addView(continuePhoto, photoParams);
        Ui.margin(actions, 0, 18, 0, 0);
        sheet.addView(actions);
        Button scanItems = Ui.button(this, "Scan product UPC", false);
        Ui.margin(scanItems, 0, 8, 0, 0);
        sheet.addView(scanItems, Ui.matchWrap());

        skipAll.setOnClickListener(view -> {
            activeOutboundPackage = null;
            dialog.dismiss();
        });
        continuePhoto.setOnClickListener(view -> {
            activeOutboundPackage = null;
            dialog.dismiss();
            showOutboundPhotoChoice(scan, duplicate);
        });
        scanItems.setOnClickListener(view -> dialog.dismiss());
        dialog.setContentView(sheet);
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            showOutboundScanner();
        });
        dialog.show();
        sizeBottomDialog(dialog);
        */
    }

    private void showOutboundPhotoChoice(JSONObject scan, boolean duplicate) {
        if (scan == null) return;
        int evidenceCount = scan.optInt("evidenceCount");
        boolean photoSaved = evidenceCount > 0;
        boolean photoUploading = !photoSaved && hasPendingOutboundPhoto(scan.optString("id"));
        modalOpen = true;
        Dialog dialog = bottomDialog();
        LinearLayout sheet = Ui.column(this, 0);
        sheet.setPadding(Ui.dp(this, 20), Ui.dp(this, 12), Ui.dp(this, 20), Ui.dp(this, 24));
        sheet.setBackground(Ui.rounded(Ui.SURFACE, 24, this));
        String titleLabel = duplicate && photoSaved ? "This order has been scanned" : "Step 3 · Optional package photo";
        sheet.addView(Ui.text(this, titleLabel, 20, duplicate && photoSaved ? Ui.SUCCESS : Ui.TEXT, true));
        TextView tracking = Ui.text(this, scan.optString("trackingNumber", "Package"), 14, Ui.MUTED, true);
        tracking.setTypeface(Typeface.MONOSPACE);
        Ui.margin(tracking, 0, 8, 0, 0);
        sheet.addView(tracking);
        String status = photoSaved
            ? "Photo saved · " + evidenceCount + ". You can take another if needed."
            : photoUploading ? "Photo uploading in the background." : "No image saved. Take one now or skip; photos are optional.";
        TextView statusView = Ui.text(this, status, 14, photoSaved ? Ui.SUCCESS : photoUploading ? Ui.PRIMARY : Ui.ERROR, true);
        Ui.margin(statusView, 0, 16, 0, 0);
        sheet.addView(statusView);
        LinearLayout actions = Ui.row(this);
        Button skip = Ui.button(this, photoSaved || photoUploading ? "Done" : "Skip photo", false);
        actions.addView(skip, new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1));
        Button take = Ui.button(this, photoSaved || photoUploading ? "Take another" : "Take photo", true);
        LinearLayout.LayoutParams takeParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1);
        takeParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        actions.addView(take, takeParams);
        Ui.margin(actions, 0, 18, 0, 0);
        sheet.addView(actions);
        skip.setOnClickListener(view -> dialog.dismiss());
        take.setOnClickListener(view -> {
            dialog.dismiss();
            takeOutboundPhoto(scan);
        });
        dialog.setContentView(sheet);
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            showOutboundScanner();
        });
        dialog.show();
        sizeBottomDialog(dialog);
    }

    private void showOutboundPackageResult(JSONObject scan, boolean duplicate, String message) {
        int evidenceCount = scan.optInt("evidenceCount");
        boolean photoSaved = evidenceCount > 0;
        boolean photoUploading = !photoSaved && hasPendingOutboundPhoto(scan.optString("id"));
        boolean photoMissing = !photoSaved && !photoUploading;
        boolean canScanItems = scan.optInt("liveItemExpectedCount") > 0 && !"complete".equalsIgnoreCase(scan.optString("liveItemStatus"));
        modalOpen = true;
        Dialog dialog = bottomDialog();
        LinearLayout sheet = Ui.column(this, 0);
        sheet.setPadding(Ui.dp(this, 20), Ui.dp(this, 12), Ui.dp(this, 20), Ui.dp(this, 24));
        sheet.setBackground(Ui.rounded(Ui.SURFACE, 24, this));
        View handle = new View(this);
        handle.setBackground(Ui.rounded(0xFFD1D5DB, 99, this));
        LinearLayout.LayoutParams handleParams = new LinearLayout.LayoutParams(Ui.dp(this, 44), Ui.dp(this, 5));
        handleParams.gravity = Gravity.CENTER_HORIZONTAL;
        sheet.addView(handle, handleParams);
        String titleLabel = duplicate
            ? photoSaved ? "This order has been scanned" : "Package scanned before"
            : "Package scanned";
        TextView title = Ui.text(this, titleLabel, 20, duplicate ? (photoSaved ? Ui.SUCCESS : Ui.WARNING) : Ui.TEXT, true);
        Ui.margin(title, 0, 17, 0, 5);
        sheet.addView(title);
        String resultMessage = duplicate
            ? photoSaved
                ? "This package was already scanned and already has a saved photo."
                : "This package was already scanned. No new outbound record was created."
            : message;
        sheet.addView(Ui.text(this, resultMessage, 14, Ui.MUTED, false));

        LinearLayout packageCard = Ui.card(this);
        boolean unmatched = "unmatched".equalsIgnoreCase(scan.optString("matchStatus"));
        boolean matching = "pending".equalsIgnoreCase(scan.optString("matchStatus"));
        int packageFill = duplicate ? (photoSaved ? Ui.SUCCESS_SOFT : Ui.WARNING_SOFT) : matching ? 0xFFEFF6FF : unmatched ? Ui.WARNING_SOFT : Ui.SUCCESS_SOFT;
        int packageStroke = duplicate ? (photoSaved ? 0xFFA7F3D0 : 0xFFFCD34D) : matching ? 0xFF93C5FD : unmatched ? 0xFFFCD34D : 0xFFA7F3D0;
        packageCard.setBackground(Ui.bordered(packageFill, packageStroke, 16, this));
        LinearLayout packageHeading = Ui.row(this);
        TextView tracking = Ui.text(this, scan.optString("trackingNumber", "Package"), 16, Ui.TEXT, true);
        tracking.setTypeface(Typeface.MONOSPACE);
        packageHeading.addView(tracking, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        packageHeading.addView(Ui.chip(this, matching ? "Matching in background" : unmatched ? "No order match" : "Order matched", matching ? Ui.PRIMARY : unmatched ? Ui.WARNING : Ui.SUCCESS, Ui.SURFACE));
        packageCard.addView(packageHeading);
        TextView order = Ui.text(this, outboundOrderLabel(scan), 13, Ui.MUTED, false);
        Ui.margin(order, 0, 9, 0, 0);
        packageCard.addView(order);
        if (scan.optInt("liveItemExpectedCount") > 0) {
            TextView items = Ui.text(this, "Optional item scans " + outboundItemProgress(scan), 13, Ui.WARNING, true);
            Ui.margin(items, 0, 8, 0, 0);
            packageCard.addView(items);
        }
        LinearLayout.LayoutParams packageParams = Ui.matchWrap();
        packageParams.setMargins(0, Ui.dp(this, 16), 0, 0);
        sheet.addView(packageCard, packageParams);

        LinearLayout photoStatus = Ui.card(this);
        photoStatus.setBackground(Ui.bordered(
            photoSaved ? Ui.SUCCESS_SOFT : photoUploading ? 0xFFEFF6FF : Ui.ERROR_SOFT,
            photoSaved ? 0xFFA7F3D0 : photoUploading ? 0xFF93C5FD : 0xFFFCA5A5,
            16,
            this
        ));
        String photoStatusLabel = photoSaved
            ? "Photo saved · " + evidenceCount
            : photoUploading ? "Photo uploading" : "Missing image";
        int photoStatusColor = photoSaved ? Ui.SUCCESS : photoUploading ? Ui.PRIMARY : Ui.ERROR;
        photoStatus.addView(Ui.text(this, photoStatusLabel, 15, photoStatusColor, true));
        String photoHelp = photoSaved
            ? "The package already has image evidence. You can take another photo if needed."
            : photoUploading
                ? "The image is queued and will finish uploading in the background."
                : duplicate
                    ? "This package was scanned before without an image. Take one now or skip it."
                    : "Photo is optional. Take one now or skip and continue scanning.";
        TextView photoHelpView = Ui.text(this, photoHelp, 13, photoMissing ? Ui.ERROR : Ui.MUTED, photoMissing);
        Ui.margin(photoHelpView, 0, 5, 0, 0);
        photoStatus.addView(photoHelpView);
        LinearLayout.LayoutParams photoStatusParams = Ui.matchWrap();
        photoStatusParams.setMargins(0, Ui.dp(this, 12), 0, 0);
        sheet.addView(photoStatus, photoStatusParams);

        LinearLayout actions = Ui.row(this);
        Button skipPhoto = Ui.button(this, photoSaved || photoUploading ? "Done" : "Skip photo", false);
        actions.addView(skipPhoto, new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1));
        Button takePhoto = Ui.button(this, photoSaved || photoUploading ? "Take another photo" : "Take photo", true);
        LinearLayout.LayoutParams primaryParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1);
        primaryParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        actions.addView(takePhoto, primaryParams);
        Ui.margin(actions, 0, 18, 0, 0);
        sheet.addView(actions);
        skipPhoto.setOnClickListener(view -> {
            activeOutboundPackage = canScanItems ? scan : null;
            dialog.dismiss();
        });
        takePhoto.setOnClickListener(view -> {
            dialog.dismiss();
            takeOutboundPhoto(scan);
        });
        if (canScanItems) {
            Button scanItems = Ui.button(this, "Scan optional package items", false);
            scanItems.setOnClickListener(view -> {
                activeOutboundPackage = scan;
                dialog.dismiss();
            });
            Ui.margin(scanItems, 0, 8, 0, 0);
            sheet.addView(scanItems, Ui.matchWrap());
        }
        dialog.setContentView(sheet);
        dialog.setOnDismissListener(value -> {
            modalOpen = false;
            showOutboundScanner();
        });
        dialog.show();
        sizeBottomDialog(dialog);
    }

    private void takeOutboundPhoto(JSONObject scan) {
        if (scan == null || currentOutboundSession == null || busy) return;
        pendingPhotoAuditId = currentOutboundSession.optString("id");
        pendingPhotoScanId = scan.optString("id");
        pendingPhotoTracking = scan.optString("trackingNumber", "package");
        if (pendingPhotoAuditId.isEmpty() || pendingPhotoScanId.isEmpty()) {
            scannerMessage("This package is not available for a photo.", false);
            feedback(false);
            clearPendingPhoto();
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, OUTBOUND_CAMERA_PERMISSION_REQUEST);
            return;
        }
        launchNativePhotoCapture();
    }

    private void launchNativePhotoCapture() {
        Intent intent = new Intent(this, PhotoCaptureActivity.class);
        startActivityForResult(intent, OUTBOUND_PHOTO_REQUEST);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == QUICK_SKU_PHOTO_REQUEST) {
            handleQuickSkuPhoto(resultCode, data);
            return;
        }
        if (requestCode == RETURN_PHOTO_REQUEST) {
            handleReturnPhotoResult(resultCode, data);
            return;
        }
        if (requestCode != OUTBOUND_PHOTO_REQUEST) return;
        if (resultCode != RESULT_OK || data == null) {
            String error = data == null ? "" : data.getStringExtra(PhotoCaptureActivity.EXTRA_ERROR);
            if (error == null || error.trim().isEmpty()) scannerMessage("Photo canceled. The package remains recorded.", true);
            else {
                scannerMessage(error, false);
                feedback(false);
            }
            clearPendingPhoto();
            focusScanner();
            return;
        }
        String path = data.getStringExtra(PhotoCaptureActivity.EXTRA_PHOTO_PATH);
        File photo = path == null ? null : new File(path);
        if (photo == null || !photo.isFile() || photo.length() <= 0) {
            scannerMessage("The camera did not return a usable package photo.", false);
            feedback(false);
            clearPendingPhoto();
            focusScanner();
            return;
        }
        String auditId = pendingPhotoAuditId;
        String scanId = pendingPhotoScanId;
        String tracking = pendingPhotoTracking;
        busy = true;
        scannerMessage("Preparing package photo…", true);
        new Thread(() -> {
            try {
                PhotoPayload payload = prepareOutboundPhoto(photo);
                JSONObject queued = persistOutboundPhoto(photo, payload, auditId, scanId, tracking);
                runOnUiThread(() -> {
                    busy = false;
                    clearPendingPhoto();
                    activeOutboundPackage = null;
                    showOutboundScanner();
                    scannerMessage("Photo queued for " + tracking + ". Keep scanning while it uploads.", true);
                    Toast.makeText(LauncherActivity.this, "Photo queued. Upload continues in the background.", Toast.LENGTH_SHORT).show();
                    uploadQueuedOutboundPhoto(queued);
                    focusScanner();
                });
            } catch (Exception error) {
                runOnUiThread(() -> finishPhotoQueueError(photo, error.getMessage()));
            }
        }, "DataPlusPhotoPrepare").start();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == QUICK_SKU_CAMERA_PERMISSION_REQUEST) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) launchQuickSkuPhoto();
            else if (quickSkuPhotoCallback != null) {
                QuickSkuPhotoCallback callback = quickSkuPhotoCallback;
                quickSkuPhotoCallback = null;
                callback.complete(null, "Camera permission is required to take a product photo.");
            }
            return;
        }
        if (requestCode == RETURN_CAMERA_PERMISSION_REQUEST) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) launchReturnPhotoCapture();
            else {
                activeReturnError = "Camera permission is required to take a return receipt photo.";
                feedback(false);
                showReturnReceipt();
            }
            return;
        }
        if (requestCode != OUTBOUND_CAMERA_PERMISSION_REQUEST) return;
        if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) launchNativePhotoCapture();
        else {
            scannerMessage("Camera permission is required to take an optional package photo.", false);
            feedback(false);
            clearPendingPhoto();
        }
    }

    private synchronized JSONObject persistOutboundPhoto(File sourcePhoto, PhotoPayload payload, String auditId, String scanId, String tracking) throws Exception {
        String evidenceId = UUID.randomUUID().toString();
        File directory = new File(getFilesDir(), "outbound-photo-queue");
        if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("The app could not create its background photo queue.");
        File queuedFile = new File(directory, evidenceId + ".jpg");
        try (FileOutputStream output = new FileOutputStream(queuedFile)) {
            output.write(payload.bytes);
        }
        if (sourcePhoto != null && sourcePhoto.exists()) sourcePhoto.delete();
        JSONObject queued = new JSONObject();
        queued.put("id", evidenceId);
        queued.put("auditId", auditId);
        queued.put("scanId", scanId);
        queued.put("tracking", tracking);
        queued.put("path", queuedFile.getAbsolutePath());
        queued.put("byteSize", payload.bytes.length);
        queued.put("width", payload.width);
        queued.put("height", payload.height);
        queued.put("capturedAt", utcTimestamp());
        JSONArray pending = pendingOutboundPhotos();
        pending.put(queued);
        preferences.edit().putString(PENDING_OUTBOUND_PHOTOS, pending.toString()).apply();
        return queued;
    }

    private synchronized JSONArray pendingOutboundPhotos() {
        try { return new JSONArray(preferences.getString(PENDING_OUTBOUND_PHOTOS, "[]")); }
        catch (Exception ignored) { return new JSONArray(); }
    }

    private int pendingOutboundPhotoCount() {
        return pendingOutboundPhotos().length();
    }

    private boolean hasPendingOutboundPhoto(String scanId) {
        if (scanId == null || scanId.trim().isEmpty()) return false;
        JSONArray pending = pendingOutboundPhotos();
        for (int index = 0; index < pending.length(); index++) {
            JSONObject item = pending.optJSONObject(index);
            if (item != null && scanId.equals(item.optString("scanId"))) return true;
        }
        return false;
    }

    private synchronized void removePendingOutboundPhoto(String evidenceId) {
        JSONArray current = pendingOutboundPhotos();
        JSONArray next = new JSONArray();
        for (int index = 0; index < current.length(); index++) {
            JSONObject item = current.optJSONObject(index);
            if (item != null && !evidenceId.equals(item.optString("id"))) next.put(item);
        }
        preferences.edit().putString(PENDING_OUTBOUND_PHOTOS, next.toString()).apply();
    }

    private void retryPendingOutboundPhotos() {
        if (preferences == null || !isOnline()) return;
        JSONArray pending = pendingOutboundPhotos();
        for (int index = 0; index < pending.length(); index++) {
            JSONObject item = pending.optJSONObject(index);
            if (item != null) uploadQueuedOutboundPhoto(item);
        }
    }

    private void uploadQueuedOutboundPhoto(JSONObject queued) {
        if (queued == null || !isOnline()) return;
        String evidenceId = queued.optString("id");
        String auditId = queued.optString("auditId");
        String scanId = queued.optString("scanId");
        File photo = new File(queued.optString("path"));
        if (evidenceId.isEmpty() || auditId.isEmpty() || scanId.isEmpty() || !photo.isFile()) {
            removePendingOutboundPhoto(evidenceId);
            return;
        }
        if (activePhotoUploads.contains(evidenceId)) return;
        activePhotoUploads.add(evidenceId);
        JSONObject body = new JSONObject();
        try {
            body.put("clientEvidenceId", evidenceId);
            body.put("contentType", "image/jpeg");
            body.put("byteSize", queued.optInt("byteSize", (int) photo.length()));
            body.put("width", queued.optInt("width"));
            body.put("height", queued.optInt("height"));
            body.put("capturedAt", queued.optString("capturedAt", utcTimestamp()));
        } catch (Exception ignored) {}
        String path = "/api/fulfillment/outbound-audits/" + Uri.encode(auditId)
            + "/scans/" + Uri.encode(scanId) + "/evidence";
        photoApi.post(path, body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                String uploadUrl = response.optString("uploadUrl");
                if (uploadUrl.isEmpty()) {
                    finishBackgroundPhotoUpload(evidenceId, false, "DataPlus did not return a package photo upload address.", scanId, queued.optString("tracking"), photo);
                    return;
                }
                byte[] bytes;
                try {
                    bytes = readQueuedPhoto(photo);
                } catch (Exception error) {
                    finishBackgroundPhotoUpload(evidenceId, false, error.getMessage(), scanId, queued.optString("tracking"), photo);
                    return;
                }
                photoApi.putBytes(uploadUrl, bytes, "image/jpeg", new ApiClient.Callback() {
                    @Override public void onSuccess(JSONObject uploadResponse) {
                        finishBackgroundPhotoUpload(evidenceId, true, uploadResponse.optString("message", "Package photo saved."), scanId, queued.optString("tracking"), photo);
                    }
                    @Override public void onError(ApiClient.ApiException error) {
                        finishBackgroundPhotoUpload(evidenceId, false, error.getMessage(), scanId, queued.optString("tracking"), photo);
                    }
                });
            }
            @Override public void onError(ApiClient.ApiException error) {
                finishBackgroundPhotoUpload(evidenceId, false, error.getMessage(), scanId, queued.optString("tracking"), photo);
            }
        });
    }

    private void finishBackgroundPhotoUpload(String evidenceId, boolean success, String message, String scanId, String tracking, File photo) {
        activePhotoUploads.remove(evidenceId);
        if (!success) {
            if (SCREEN_OUTBOUND_SCANNER.equals(screen)) scannerMessage("Photo pending upload. Package scans can continue.", true);
            return;
        }
        removePendingOutboundPhoto(evidenceId);
        if (photo != null && photo.exists()) photo.delete();
        incrementOutboundEvidenceCount(scanId);
        if (SCREEN_OUTBOUND_SCANNER.equals(screen)) scannerMessage("Photo saved for " + tracking + ".", true);
    }

    private void finishPhotoQueueError(File photo, String message) {
        busy = false;
        if (photo != null && photo.exists()) photo.delete();
        clearPendingPhoto();
        scannerMessage(message == null || message.trim().isEmpty() ? "Unable to save the package photo." : message, false);
        feedback(false);
        Toast.makeText(this, message == null ? "Unable to save the package photo." : message, Toast.LENGTH_LONG).show();
        focusScanner();
    }

    private static byte[] readQueuedPhoto(File file) throws Exception {
        ByteArrayOutputStream output = new ByteArrayOutputStream((int) Math.min(file.length(), OUTBOUND_PHOTO_MAX_BYTES));
        byte[] buffer = new byte[16_384];
        try (FileInputStream input = new FileInputStream(file)) {
            int read;
            while ((read = input.read(buffer)) >= 0) output.write(buffer, 0, read);
        }
        return output.toByteArray();
    }

    private void incrementOutboundEvidenceCount(String scanId) {
        for (int index = 0; index < outboundScans.length(); index++) {
            JSONObject scan = outboundScans.optJSONObject(index);
            if (scan == null || !scanId.equals(scan.optString("id"))) continue;
            try {
                scan.put("evidenceCount", scan.optInt("evidenceCount") + 1);
                scan.put("evidenceStatus", "complete");
            } catch (Exception ignored) {}
            if (activeOutboundPackage != null && scanId.equals(activeOutboundPackage.optString("id"))) activeOutboundPackage = scan;
            return;
        }
    }

    private void clearPendingPhoto() {
        pendingPhotoAuditId = "";
        pendingPhotoScanId = "";
        pendingPhotoTracking = "";
    }

    private static PhotoPayload prepareOutboundPhoto(File file) throws Exception {
        return preparePhoto(file, OUTBOUND_PHOTO_MAX_BYTES);
    }

    private static PhotoPayload prepareReturnPhoto(File file) throws Exception {
        return preparePhoto(file, RETURN_PHOTO_MAX_BYTES);
    }

    private static PhotoPayload preparePhoto(File file, int maxBytes) throws Exception {
        Bitmap bitmap = BitmapFactory.decodeFile(file.getAbsolutePath());
        if (bitmap == null) throw new IllegalStateException("The package photo could not be decoded.");
        Bitmap working = orientPhoto(bitmap, file);
        int longest = Math.max(working.getWidth(), working.getHeight());
        if (longest > 1920) {
            float scale = 1920f / longest;
            Bitmap scaled = Bitmap.createScaledBitmap(working, Math.round(working.getWidth() * scale), Math.round(working.getHeight() * scale), true);
            if (scaled != working) working.recycle();
            working = scaled;
        }
        int quality = 86;
        byte[] bytes = compressJpeg(working, quality);
        while (bytes.length > maxBytes && quality > 46) {
            quality -= 10;
            bytes = compressJpeg(working, quality);
        }
        while (bytes.length > maxBytes && Math.max(working.getWidth(), working.getHeight()) > 900) {
            Bitmap scaled = Bitmap.createScaledBitmap(working, Math.round(working.getWidth() * 0.8f), Math.round(working.getHeight() * 0.8f), true);
            if (scaled != working) working.recycle();
            working = scaled;
            bytes = compressJpeg(working, 70);
        }
        if (bytes.length > maxBytes) {
            working.recycle();
            throw new IllegalStateException("The package photo is too large. Move closer and take it again.");
        }
        PhotoPayload result = new PhotoPayload(bytes, working.getWidth(), working.getHeight());
        working.recycle();
        return result;
    }

    private static Bitmap orientPhoto(Bitmap bitmap, File file) {
        try {
            ExifInterface exif = new ExifInterface(file.getAbsolutePath());
            int orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
            Matrix matrix = new Matrix();
            if (orientation == ExifInterface.ORIENTATION_ROTATE_90) matrix.postRotate(90);
            else if (orientation == ExifInterface.ORIENTATION_ROTATE_180) matrix.postRotate(180);
            else if (orientation == ExifInterface.ORIENTATION_ROTATE_270) matrix.postRotate(270);
            else if (orientation == ExifInterface.ORIENTATION_FLIP_HORIZONTAL) matrix.preScale(-1, 1);
            else if (orientation == ExifInterface.ORIENTATION_FLIP_VERTICAL) matrix.preScale(1, -1);
            else return bitmap;
            Bitmap oriented = Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), matrix, true);
            if (oriented != bitmap) bitmap.recycle();
            return oriented;
        } catch (Exception ignored) {
            return bitmap;
        }
    }

    private static byte[] compressJpeg(Bitmap bitmap, int quality) {
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output);
        return output.toByteArray();
    }

    private static String utcTimestamp() {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date());
    }

    private static final class PhotoPayload {
        final byte[] bytes;
        final int width;
        final int height;

        PhotoPayload(byte[] bytes, int width, int height) {
            this.bytes = bytes;
            this.width = width;
            this.height = height;
        }
    }

    private void recordOutboundItem(String rawBarcode) {
        recordOutboundItem(rawBarcode, UUID.randomUUID().toString(), false);
    }

    private void recordOutboundItem(String rawBarcode, String clientScanId, boolean forceItem) {
        String barcode = normalizedScannerValue(rawBarcode);
        if (barcode.isEmpty() || activeOutboundPackage == null || currentOutboundSession == null || busy) return;
        if (!isOnline()) {
            scannerMessage("Offline — reconnect before scanning.", false);
            feedback(false);
            return;
        }
        busy = true;
        scannerMessage("Checking item " + barcode + "…", true);
        JSONObject body = new JSONObject();
        try {
            body.put("scanId", activeOutboundPackage.optString("id"));
            body.put("barcode", barcode);
            body.put("clientScanId", clientScanId);
            body.put("forceItem", forceItem);
        } catch (Exception ignored) {}
        String path = "/api/fulfillment/outbound-audits/" + Uri.encode(currentOutboundSession.optString("id")) + "/item-scan";
        api.post(path, body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                if (response.optBoolean("trackingCandidate")) {
                    feedback(false);
                    AlertDialog choice = new AlertDialog.Builder(LauncherActivity.this)
                        .setTitle("FedEx tracking or item UPC?")
                        .setMessage(response.optString("message", "Confirm this came from the product before recording it as an item."))
                        .setNegativeButton("Cancel", null)
                        .setPositiveButton("Use as item UPC", (dialog, which) -> {
                            dialog.dismiss();
                            recordOutboundItem(barcode, clientScanId, true);
                        }).create();
                    modalOpen = true;
                    choice.setOnDismissListener(dialog -> { modalOpen = false; focusScanner(); });
                    choice.show();
                    return;
                }
                if (response.optBoolean("notFound")) {
                    feedback(false);
                    if (response.optBoolean("allowQuickCreate", false)) showOutboundQuickSku(barcode, clientScanId, response);
                    else showOutboundItemWarning("Item not found", response.optString("message", "This item could not be matched."));
                    return;
                }
                JSONObject scan = response.optJSONObject("scan");
                if (scan == null) {
                    scannerMessage("Item details were not returned.", false);
                    feedback(false);
                    return;
                }
                updateOutboundScan(scan);
                activeOutboundPackage = scan;
                feedback(!response.optBoolean("duplicate"));
                Toast.makeText(LauncherActivity.this, response.optString("message", response.optBoolean("duplicate") ? "Item already scanned." : "Item recorded."), Toast.LENGTH_SHORT).show();
                showOutboundScanner();
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else {
                    scannerMessage(error.getMessage(), false);
                    feedback(false);
                    focusScanner();
                }
            }
        });
    }

    private void showOutboundQuickSku(String barcode, String clientScanId, JSONObject lookup) {
        String path = "/api/fulfillment/outbound-audits/" + Uri.encode(currentOutboundSession.optString("id")) + "/quick-item";
        String scanId = activeOutboundPackage.optString("id");
        LinearLayout form = quickSkuForm("Create a draft SKU for this shipment, then continue scanning items.", barcode);
        JSONObject target = lookup.optJSONObject("target");
        if (target != null) form.addView(Ui.text(this, (target.optString("orderNumber") + " " + target.optString("listingTitle")).trim(), 13, Ui.MUTED, false));
        EditText title = quickSkuField(form, "Product title", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        EditText cost = quickSkuField(form, "Unit cost", "", InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        TextView error = quickSkuError(form);
        AlertDialog dialog = openQuickSkuDialog("Quick create SKU", form, "Scan another UPC");
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
            if (!isOnline()) { error.setText("Reconnect before creating the SKU."); return; }
            String productTitle = title.getText().toString().trim();
            if (productTitle.isEmpty()) { error.setText("Enter a product title."); return; }
            double unitCost;
            try { unitCost = Double.parseDouble(cost.getText().toString().trim().replace(',', '.')); }
            catch (NumberFormatException invalid) { unitCost = -1; }
            if (unitCost < 0 || Double.isNaN(unitCost) || Double.isInfinite(unitCost)) { error.setText("Enter a unit cost of zero or more."); return; }
            JSONObject body = new JSONObject();
            try {
                body.put("scanId", scanId).put("barcode", barcode).put("clientScanId", clientScanId)
                    .put("title", productTitle).put("cost", unitCost).put("forceItem", true);
            } catch (Exception invalid) { error.setText("The SKU details could not be prepared."); return; }
            saveQuickSku(dialog, error, path, body, response -> {
                JSONObject scan = response.optJSONObject("scan");
                if (scan != null) {
                    updateOutboundScan(scan);
                    activeOutboundPackage = scan;
                }
                showOutboundScanner();
            }, () -> {});
        });
    }

    private void showOutboundItemWarning(String title, String message) {
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle(title)
            .setMessage(message)
            .setPositiveButton("Continue scanning items", null)
            .setNeutralButton("Open full tools", (value, which) -> openWeb("/warehouse/outbound"))
            .create();
        dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
        dialog.show();
    }

    private void showOutboundManualBarcodeDialog() {
        modalOpen = true;
        EditText value = input(activeOutboundPackage == null ? "Tracking number" : "Item SKU or UPC", false);
        value.setInputType(InputType.TYPE_CLASS_TEXT);
        LinearLayout wrapper = Ui.column(this, 0);
        wrapper.setPadding(Ui.dp(this, 20), Ui.dp(this, 4), Ui.dp(this, 20), 0);
        wrapper.addView(value, Ui.matchWrap());
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle(activeOutboundPackage == null ? "Type tracking label" : "Type package item")
            .setView(wrapper)
            .setPositiveButton("Continue", (selected, which) -> {
                String barcode = value.getText().toString().trim();
                modalOpen = false;
                if (barcode.isEmpty()) return;
                if (activeOutboundPackage != null) recordOutboundItem(barcode);
                else if (SCREEN_OUTBOUND.equals(screen)) routeOutboundDashboardScan(barcode, true);
                else recordOutboundPackage(barcode, true);
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(selected -> { modalOpen = false; focusScanner(); });
        dialog.setOnShowListener(selected -> {
            value.requestFocus();
            dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        });
        dialog.show();
    }

    private void reconcileOutboundAudit() {
        if (currentOutboundSession == null || busy || !isOnline()) return;
        busy = true;
        scannerMessage("Rechecking unmatched packages…", true);
        String path = "/api/fulfillment/outbound-audits/" + Uri.encode(currentOutboundSession.optString("id")) + "/reconcile";
        api.post(path, new JSONObject(), new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                JSONObject session = response.optJSONObject("session");
                JSONArray scans = response.optJSONArray("scans");
                if (session != null) currentOutboundSession = session;
                if (scans != null) outboundScans = scans;
                activeOutboundPackage = null;
                feedback(true);
                Toast.makeText(LauncherActivity.this, response.optString("message", "Unmatched packages checked."), Toast.LENGTH_SHORT).show();
                showOutboundScanner();
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else {
                    scannerMessage(error.getMessage(), false);
                    feedback(false);
                }
            }
        });
    }

    private void showCloseOutboundDialog() {
        if (currentOutboundSession == null) return;
        modalOpen = true;
        Dialog dialog = bottomDialog();
        LinearLayout sheet = Ui.column(this, 0);
        sheet.setPadding(Ui.dp(this, 20), Ui.dp(this, 12), Ui.dp(this, 20), Ui.dp(this, 24));
        sheet.setBackground(Ui.rounded(Ui.SURFACE, 24, this));
        TextView title = Ui.text(this, "Close outbound handoff", 20, Ui.TEXT, true);
        Ui.margin(title, 0, 8, 0, 5);
        sheet.addView(title);
        sheet.addView(Ui.text(this, "Confirm who received the packages. Product UPC verification and photos are optional.", 13, Ui.MUTED, false));
        TextView driverLabel = Ui.text(this, "Driver / receiving party", 13, Ui.TEXT, true);
        Ui.margin(driverLabel, 0, 18, 0, 6);
        sheet.addView(driverLabel);
        EditText driver = input("Name", false);
        sheet.addView(driver, Ui.matchWrap());
        TextView confirmationLabel = Ui.text(this, "Pickup confirmation", 13, Ui.TEXT, true);
        Ui.margin(confirmationLabel, 0, 14, 0, 6);
        sheet.addView(confirmationLabel);
        EditText confirmation = input("Reference or confirmation", false);
        sheet.addView(confirmation, Ui.matchWrap());
        TextView error = Ui.text(this, "", 13, Ui.ERROR, true);
        error.setVisibility(View.GONE);
        Ui.margin(error, 0, 12, 0, 0);
        sheet.addView(error);
        LinearLayout actions = Ui.row(this);
        Button cancel = Ui.button(this, "Cancel", false);
        actions.addView(cancel, new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1));
        Button close = Ui.button(this, "Close audit", true);
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(0, Ui.dp(this, 52), 1);
        closeParams.setMargins(Ui.dp(this, 8), 0, 0, 0);
        actions.addView(close, closeParams);
        Ui.margin(actions, 0, 18, 0, 0);
        sheet.addView(actions);
        cancel.setOnClickListener(view -> dialog.dismiss());
        close.setOnClickListener(view -> closeOutboundAudit(dialog, error, cancel, close, driver.getText().toString().trim(), confirmation.getText().toString().trim()));
        dialog.setContentView(sheet);
        dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
        dialog.show();
        sizeBottomDialog(dialog);
    }

    private void closeOutboundAudit(Dialog dialog, TextView error, Button cancel, Button close, String driver, String confirmation) {
        if (currentOutboundSession == null || busy) return;
        if (!isOnline()) {
            error.setText("Reconnect before closing the audit.");
            error.setVisibility(View.VISIBLE);
            return;
        }
        busy = true;
        cancel.setEnabled(false);
        close.setEnabled(false);
        close.setText("Closing…");
        JSONObject body = new JSONObject();
        try {
            body.put("handoffMethod", "pickup");
            body.put("driverName", driver);
            body.put("pickupConfirmation", confirmation);
        } catch (Exception ignored) {}
        String path = "/api/fulfillment/outbound-audits/" + Uri.encode(currentOutboundSession.optString("id")) + "/close";
        api.post(path, body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                feedback(true);
                Toast.makeText(LauncherActivity.this, response.optString("message", "Outbound handoff closed."), Toast.LENGTH_SHORT).show();
                dialog.dismiss();
                showOutboundDashboard(true);
            }
            @Override public void onError(ApiClient.ApiException exception) {
                busy = false;
                if (exception.isUnauthorized()) {
                    dialog.dismiss();
                    showLogin();
                    return;
                }
                feedback(false);
                error.setText(exception.getMessage());
                error.setVisibility(View.VISIBLE);
                cancel.setEnabled(true);
                close.setEnabled(true);
                close.setText("Close audit");
            }
        });
    }

    private void updateOutboundScan(JSONObject updated) {
        JSONArray next = new JSONArray();
        next.put(updated);
        String id = updated.optString("id");
        for (int index = 0; index < outboundScans.length(); index++) {
            JSONObject scan = outboundScans.optJSONObject(index);
            if (scan != null && !id.equals(scan.optString("id"))) next.put(scan);
        }
        outboundScans = next;
    }

    private boolean isPhysicalWarehouse(JSONObject warehouse) {
        if (!warehouse.optBoolean("active", true)) return false;
        String type = warehouse.optString("type", warehouse.optString("warehouseType")).toLowerCase(Locale.US);
        return !type.contains("virtual") && !type.contains("supplier_feed") && !type.contains("supplier feed");
    }

    private String warehouseName(JSONObject warehouse) {
        String name = warehouse.optString("name");
        if (name.isEmpty()) name = warehouse.optString("code");
        return name.isEmpty() ? warehouse.optString("id", "Warehouse") : name;
    }

    private String outboundAuditReference(JSONObject audit) {
        String number = audit == null ? "" : audit.optString("auditNumber");
        return number.isEmpty() ? "Outbound audit" : number;
    }

    private String outboundSessionDate(JSONObject audit) {
        String operatingDate = audit == null ? "" : audit.optString("operatingDate");
        if (!operatingDate.isEmpty()) return operatingDate;
        String raw = audit == null ? "" : audit.optString("startedAt");
        if (raw.isEmpty()) return "Unknown date";
        try {
            SimpleDateFormat parser = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSX", Locale.US);
            Date value = parser.parse(raw);
            SimpleDateFormat formatter = new SimpleDateFormat("EEE, MMM d, yyyy", Locale.US);
            formatter.setTimeZone(TimeZone.getTimeZone("America/New_York"));
            return value == null ? raw : formatter.format(value);
        } catch (Exception ignored) {
            return raw.length() >= 10 ? raw.substring(0, 10) : raw;
        }
    }

    private String outboundCarrierBreakdownLabel(JSONObject audit) {
        JSONArray rows = audit == null ? null : audit.optJSONArray("carrierBreakdown");
        if (rows == null || rows.length() == 0) return "Carrier breakdown · no packages scanned yet";
        StringBuilder label = new StringBuilder("Carrier breakdown");
        for (int index = 0; index < rows.length(); index++) {
            JSONObject row = rows.optJSONObject(index);
            if (row == null || row.optInt("count") <= 0) continue;
            label.append(" · ").append(row.optString("carrier", "Other")).append(" ").append(row.optInt("count"));
        }
        return label.toString();
    }

    private String outboundItemProgress(JSONObject scan) {
        int scanned = scan == null ? 0 : scan.optInt("liveItemScannedCount");
        int expected = scan == null ? 0 : scan.optInt("liveItemExpectedCount");
        return expected > 0 ? scanned + "/" + expected : scanned + " scanned";
    }

    private String outboundItemVerificationLabel(JSONObject scan) {
        int scanned = scan == null ? 0 : scan.optInt("liveItemScannedCount");
        int expected = scan == null ? 0 : scan.optInt("liveItemExpectedCount");
        return "Optional item verification: " + scanned + (expected > 0 ? " of " + expected : "") + " scanned";
    }

    private String outboundOrderLabel(JSONObject scan) {
        if (scan != null && "pending".equalsIgnoreCase(scan.optString("matchStatus"))) return "Order matching in background";
        JSONArray matches = scan == null ? null : scan.optJSONArray("matches");
        if (matches == null || matches.length() == 0) return "Tracking retained without an order match";
        List<String> numbers = new ArrayList<>();
        for (int index = 0; index < matches.length(); index++) {
            JSONObject match = matches.optJSONObject(index);
            if (match == null) continue;
            String number = match.optString("orderNumber", match.optString("orderId"));
            if (!number.isEmpty()) numbers.add(number);
        }
        if (numbers.isEmpty()) return matches.length() + " order match" + (matches.length() == 1 ? "" : "es");
        return "DataPlus order" + (numbers.size() == 1 ? " " : "s ") + String.join(", ", numbers);
    }

    private Dialog bottomDialog() {
        Dialog dialog = new Dialog(this, R.style.Theme_DataPlusWarehouse_BottomDialog);
        Window window = dialog.getWindow();
        if (window != null) {
            window.setGravity(Gravity.BOTTOM);
            window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            WindowManager.LayoutParams params = window.getAttributes();
            params.dimAmount = 0.45f;
            window.setAttributes(params);
        }
        return dialog;
    }

    private void sizeBottomDialog(Dialog dialog) {
        Window window = dialog.getWindow();
        if (window != null) {
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            window.setGravity(Gravity.BOTTOM);
        }
    }

    private void showMore() {
        screen = SCREEN_MORE;
        bottomNav.setVisibility(View.VISIBLE);
        backButton.setVisibility(View.GONE);
        toolbarTitle.setText("More");
        updateNavSelection(SCREEN_MORE);
        ScrollView scroll = new ScrollView(this);
        LinearLayout page = Ui.column(this, 0);
        page.setPadding(Ui.dp(this, 14), Ui.dp(this, 18), Ui.dp(this, 14), Ui.dp(this, 30));
        page.addView(Ui.text(this, "Warehouse app", 24, Ui.TEXT, true));
        TextView subtitle = Ui.text(this, "Native scanner with DataPlus web tools available when needed.", 14, Ui.MUTED, false);
        Ui.margin(subtitle, 0, 5, 0, 18);
        page.addView(subtitle);

        LinearLayout card = Ui.card(this);
        card.addView(Ui.text(this, "DataPlus Warehouse 2.4.19", 17, Ui.TEXT, true));
        TextView device = Ui.text(this, "Optimized for G47 · Android " + Build.VERSION.RELEASE, 13, Ui.MUTED, false);
        Ui.margin(device, 0, 5, 0, 15);
        card.addView(device);
        TextView company = Ui.text(this, "Company · " + activeCompanyName(), 13, Ui.TEXT, true);
        Ui.margin(company, 0, 0, 0, 12);
        card.addView(company);
        Button switchCompany = Ui.button(this, "Switch company", false);
        switchCompany.setOnClickListener(view -> showCompanySwitcher());
        card.addView(switchCompany, Ui.matchWrap());
        Button full = Ui.button(this, "Open all warehouse tools", false);
        full.setOnClickListener(view -> openWeb("/warehouse/mobile"));
        Ui.margin(full, 0, 9, 0, 0);
        card.addView(full, Ui.matchWrap());
        Button signOut = Ui.button(this, "Sign out", false);
        signOut.setTextColor(Ui.ERROR);
        signOut.setOnClickListener(view -> signOut());
        Ui.margin(signOut, 0, 9, 0, 0);
        card.addView(signOut, Ui.matchWrap());
        page.addView(card, Ui.matchWrap());
        scroll.addView(page);
        setScreen(scroll);
    }

    private void showAccountMenu(View anchor) {
        if (user == null) return;
        if (SCREEN_RETURN_RECEIPT.equals(screen)) captureReturnDraftFields();
        PopupMenu menu = new PopupMenu(this, anchor);
        menu.getMenu().add("Refresh");
        menu.getMenu().add("Switch company · " + activeCompanyName());
        if (!user.optBoolean("warehousePinConfigured")) menu.getMenu().add("Create sign-in PIN");
        menu.getMenu().add("Switch operator");
        menu.getMenu().add("Open full DataPlus");
        menu.getMenu().add("Sign out");
        menu.setOnMenuItemClickListener(item -> {
            String title = item.getTitle().toString();
            if ("Refresh".equals(title)) {
                if (SCREEN_OUTBOUND_SCANNER.equals(screen) && currentOutboundSession != null) openOutboundAudit(currentOutboundSession.optString("id"));
                else if (SCREEN_OUTBOUND.equals(screen)) showOutboundDashboard(true);
                else if (SCREEN_RETURN_RECEIPT.equals(screen)) showReturnReceipt();
                else if (SCREEN_RETURNS.equals(screen)) showReturnsDashboard(true);
                else if (SCREEN_SCANNER.equals(screen) && currentAudit != null) openAudit(currentAudit.optString("id"));
                else showDashboard(dashboardMode, true);
            } else if (title.startsWith("Switch company · ")) showCompanySwitcher();
            else if ("Create sign-in PIN".equals(title)) showPinSetupDialog();
            else if ("Switch operator".equals(title)) showOperatorSwitcher();
            else if ("Open full DataPlus".equals(title)) openWeb("/warehouse/mobile");
            else if ("Sign out".equals(title)) signOut();
            return true;
        });
        menu.show();
    }

    private void showCompanySwitcher() {
        if (busy) return;
        busy = true;
        api.get("/api/organization", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                companies = response.optJSONArray("companies");
                if (companies == null) companies = new JSONArray();
                List<JSONObject> choices = new ArrayList<>();
                for (JSONObject company : jsonObjects(companies)) if (warehouseCompanySupported(company)) choices.add(company);
                if (choices.isEmpty()) {
                    Toast.makeText(LauncherActivity.this, "No accessible companies are available.", Toast.LENGTH_LONG).show();
                    return;
                }
                String[] labels = new String[choices.size()];
                for (int index = 0; index < choices.size(); index++) {
                    JSONObject company = choices.get(index);
                    labels[index] = company.optString("name", company.optString("id"));
                    if (activeCompany != null && company.optString("id").equals(activeCompany.optString("id")) && company.optString("tenant_id").equals(activeCompany.optString("tenant_id"))) labels[index] += "  (current)";
                }
                new AlertDialog.Builder(LauncherActivity.this)
                    .setTitle("Switch company")
                    .setItems(labels, (dialog, which) -> switchCompany(choices.get(which)))
                    .setNegativeButton("Cancel", null)
                    .show();
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else Toast.makeText(LauncherActivity.this, error.getMessage(), Toast.LENGTH_LONG).show();
            }
        });
    }

    private void switchCompany(JSONObject company) {
        if (company == null || busy) return;
        if (activeCompany != null && company.optString("id").equals(activeCompany.optString("id")) && company.optString("tenant_id").equals(activeCompany.optString("tenant_id"))) return;
        busy = true;
        showLoading("Switching to " + company.optString("name", "company") + "…");
        JSONObject body = new JSONObject();
        try { body.put("tenantId", company.optString("tenant_id")).put("companyId", company.optString("id")); }
        catch (Exception ignored) {}
        api.post("/api/organization/select", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                activeCompany = company;
                currentAudit = null;
                audits = new JSONArray();
                warehouses = new JSONArray();
                receivingVendors = new JSONArray();
                outboundAudits = new JSONArray();
                currentOutboundSession = null;
                outboundScans = new JSONArray();
                activeOutboundPackage = null;
                recentReturnReceipts = new JSONArray();
                Toast.makeText(LauncherActivity.this, "Now using " + activeCompanyName() + ".", Toast.LENGTH_SHORT).show();
                updateAccountLabel();
                showDashboard(SCREEN_RECEIVING, true);
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else showRetry("Unable to switch company", error.getMessage(), LauncherActivity.this::showCompanySwitcher);
            }
        });
    }

    private void showOperatorSwitcher() {
        if (busy) return;
        busy = true;
        Toast.makeText(this, "Loading warehouse operators…", Toast.LENGTH_SHORT).show();
        api.get("/api/auth/warehouse-operators", new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                JSONArray operators = response.optJSONArray("operators");
                if (operators == null || operators.length() == 0) {
                    Toast.makeText(LauncherActivity.this, "No warehouse operators are available.", Toast.LENGTH_LONG).show();
                    return;
                }
                showOperatorList(operators);
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                if (error.isUnauthorized()) showLogin();
                else Toast.makeText(LauncherActivity.this, error.getMessage(), Toast.LENGTH_LONG).show();
            }
        });
    }

    private void showOperatorList(JSONArray values) {
        List<JSONObject> operators = jsonObjects(values);
        String[] labels = new String[operators.size()];
        for (int index = 0; index < operators.size(); index++) {
            JSONObject operator = operators.get(index);
            String label = operator.optString("name", operator.optString("username")) + "  ·  " + operator.optString("username");
            if (operator.optBoolean("current")) label += "  (current)";
            else if (!operator.optBoolean("pinConfigured")) label += "  (PIN not set)";
            labels[index] = label;
        }
        modalOpen = true;
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Switch warehouse operator")
            .setItems(labels, (value, which) -> {
                modalOpen = false;
                JSONObject operator = operators.get(which);
                if (operator.optBoolean("current")) {
                    Toast.makeText(this, operator.optString("name") + " is already signed in.", Toast.LENGTH_SHORT).show();
                } else if (!operator.optBoolean("pinConfigured")) {
                    new AlertDialog.Builder(this)
                        .setTitle("Warehouse PIN not set")
                        .setMessage(operator.optString("name", operator.optString("username")) + " needs a warehouse PIN in System Settings before using fast switch.")
                        .setPositiveButton("Close", null)
                        .show();
                } else showOperatorPinDialog(operator);
            })
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
        dialog.show();
    }

    private void showOperatorPinDialog(JSONObject operator) {
        modalOpen = true;
        EditText pin = input("4 to 8 digit warehouse PIN", true);
        pin.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        LinearLayout wrapper = Ui.column(this, 0);
        wrapper.setPadding(Ui.dp(this, 20), Ui.dp(this, 4), Ui.dp(this, 20), 0);
        wrapper.addView(Ui.text(this, "Username: " + operator.optString("username"), 13, Ui.MUTED, false));
        Ui.margin(pin, 0, 10, 0, 0);
        wrapper.addView(pin, Ui.matchWrap());
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Switch to " + operator.optString("name", operator.optString("username")))
            .setMessage("Enter the same warehouse PIN used at the desktop packing station.")
            .setView(wrapper)
            .setPositiveButton("Switch", null)
            .setNegativeButton("Cancel", null)
            .create();
        dialog.setOnShowListener(value -> {
            Button confirm = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
            confirm.setOnClickListener(view -> {
                String credential = pin.getText().toString();
                if (!credential.matches("\\d{4,8}")) {
                    pin.setError("Enter the 4 to 8 digit warehouse PIN.");
                    return;
                }
                confirm.setEnabled(false);
                confirm.setText("Switching…");
                hideKeyboard(pin);
                switchWarehouseOperator(operator, credential, pin, dialog, confirm);
            });
            pin.requestFocus();
            dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        });
        dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
        dialog.show();
    }

    private void switchWarehouseOperator(JSONObject operator, String credential, EditText pinInput, AlertDialog dialog, Button confirm) {
        busy = true;
        JSONObject body = new JSONObject();
        try {
            body.put("username", operator.optString("username"));
            body.put("credentialType", "pin");
            body.put("warehouseLogin", true);
            body.put("pin", credential);
        } catch (Exception ignored) {}
        api.post("/api/auth/login", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) {
                busy = false;
                JSONObject nextUser = response.optJSONObject("user");
                if (nextUser != null) user = nextUser;
                startInactivityTimer();
                updateAccountLabel();
                dialog.dismiss();
                Toast.makeText(LauncherActivity.this, "Switched to " + operator.optString("name", operator.optString("username")) + ".", Toast.LENGTH_SHORT).show();
                refreshAfterOperatorSwitch();
            }
            @Override public void onError(ApiClient.ApiException error) {
                busy = false;
                confirm.setEnabled(true);
                confirm.setText("Switch");
                pinInput.setError(error.getMessage());
                feedback(false);
            }
        });
    }

    private void refreshAfterOperatorSwitch() {
        if (SCREEN_RETURN_RECEIPT.equals(screen)) showReturnReceipt();
        else if (SCREEN_RETURNS.equals(screen)) showReturnsDashboard(false);
        else if (SCREEN_OUTBOUND_SCANNER.equals(screen)) showOutboundScanner();
        else if (SCREEN_OUTBOUND.equals(screen)) showOutboundDashboard(false);
        else if (SCREEN_SCANNER.equals(screen) && currentAudit != null) showScanner();
        else if (SCREEN_AUDITS.equals(screen) || SCREEN_RECEIVING.equals(screen)) showDashboard(screen, false);
        else showMore();
    }

    private void signOut() {
        inactivityHandler.removeCallbacks(inactivityLogout);
        showLoading("Signing out…");
        api.post("/api/auth/logout", new JSONObject(), new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) { clearSession(); }
            @Override public void onError(ApiClient.ApiException error) { clearSession(); }
        });
    }

    private void clearSession() {
        api.clearCookies(() -> {
            user = null;
            companies = new JSONArray();
            activeCompany = null;
            currentAudit = null;
            audits = new JSONArray();
            warehouses = new JSONArray();
            outboundAudits = new JSONArray();
            currentOutboundSession = null;
            outboundScans = new JSONArray();
            activeOutboundPackage = null;
            clearReturnDraft(true);
            recentReturnReceipts = new JSONArray();
            lastUserActivityAt = 0L;
            preferences.edit().remove(LAST_USER_ACTIVITY_AT).apply();
            showLogin();
        });
    }

    private void startInactivityTimer() {
        lastUserActivityAt = System.currentTimeMillis();
        scheduleInactivityLogout();
    }

    private void recordUserActivity() {
        if (user == null || "login".equals(screen)) return;
        lastUserActivityAt = System.currentTimeMillis();
        preferences.edit().putLong(LAST_USER_ACTIVITY_AT, lastUserActivityAt).apply();
        scheduleInactivityLogout();
    }

    private boolean resumeInactivityTimer() {
        if (user == null || "login".equals(screen)) return true;
        long sharedActivityAt = preferences.getLong(LAST_USER_ACTIVITY_AT, lastUserActivityAt);
        if (sharedActivityAt > lastUserActivityAt) lastUserActivityAt = sharedActivityAt;
        if (lastUserActivityAt <= 0L) lastUserActivityAt = System.currentTimeMillis();
        if (System.currentTimeMillis() - lastUserActivityAt >= INACTIVITY_TIMEOUT_MS) {
            lockForInactivity();
            return false;
        }
        scheduleInactivityLogout();
        return true;
    }

    private void scheduleInactivityLogout() {
        inactivityHandler.removeCallbacks(inactivityLogout);
        if (user == null || "login".equals(screen)) return;
        long remaining = INACTIVITY_TIMEOUT_MS - (System.currentTimeMillis() - lastUserActivityAt);
        inactivityHandler.postDelayed(inactivityLogout, Math.max(1L, remaining));
    }

    private void lockForInactivity() {
        if (user == null || "login".equals(screen)) return;
        long sharedActivityAt = preferences.getLong(LAST_USER_ACTIVITY_AT, lastUserActivityAt);
        if (sharedActivityAt > lastUserActivityAt) lastUserActivityAt = sharedActivityAt;
        if (System.currentTimeMillis() - lastUserActivityAt < INACTIVITY_TIMEOUT_MS) {
            scheduleInactivityLogout();
            return;
        }
        inactivityHandler.removeCallbacks(inactivityLogout);
        user = null;
        showLoading("Locked after 5 minutes of inactivity…");
        api.post("/api/auth/logout", new JSONObject(), new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject response) { clearSession(); }
            @Override public void onError(ApiClient.ApiException error) { clearSession(); }
        });
    }

    private void openWeb(String path) {
        Intent intent = new Intent(this, WebFallbackActivity.class);
        intent.putExtra(WebFallbackActivity.EXTRA_PATH, path);
        startActivity(intent);
    }

    private void showRetry(String title, String message, Runnable retry) {
        LinearLayout page = Ui.column(this, 0);
        page.setGravity(Gravity.CENTER);
        page.setPadding(Ui.dp(this, 24), Ui.dp(this, 32), Ui.dp(this, 24), Ui.dp(this, 32));
        LinearLayout card = Ui.card(this);
        TextView icon = Ui.text(this, "!", 28, Ui.ERROR, true);
        icon.setGravity(Gravity.CENTER);
        card.addView(icon, Ui.matchWrap());
        TextView heading = Ui.text(this, title, 19, Ui.TEXT, true);
        heading.setGravity(Gravity.CENTER);
        Ui.margin(heading, 0, 8, 0, 5);
        card.addView(heading);
        TextView detail = Ui.text(this, message == null ? "Try again." : message, 13, Ui.MUTED, false);
        detail.setGravity(Gravity.CENTER);
        Ui.margin(detail, 0, 0, 0, 16);
        card.addView(detail);
        Button button = Ui.button(this, "Try again", true);
        button.setOnClickListener(view -> retry.run());
        card.addView(button, Ui.matchWrap());
        page.addView(card, Ui.matchWrap());
        setScreen(page);
    }

    private void updateAccountLabel() {
        if (user == null) {
            accountButton.setText("Sign in");
            refreshPinSetupBanner();
            return;
        }
        String name = user.optString("firstName");
        if (name.isEmpty()) name = user.optString("name", user.optString("username", "Account"));
        accountButton.setText(name + "  ▾");
        accountButton.setVisibility(View.VISIBLE);
        refreshPinSetupBanner();
    }

    private void refreshPinSetupBanner() {
        if (pinSetupBanner == null) return;
        pinSetupBanner.setVisibility(user != null && !user.optBoolean("warehousePinConfigured") ? View.VISIBLE : View.GONE);
    }

    private void showPinSetupDialog() {
        if (user == null || user.optBoolean("warehousePinConfigured") || modalOpen) return;
        modalOpen = true;
        EditText pin = input("4 to 8 digit PIN", true);
        pin.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        EditText confirm = input("Confirm PIN", true);
        confirm.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_VARIATION_PASSWORD);
        LinearLayout wrapper = Ui.column(this, 0);
        wrapper.setPadding(Ui.dp(this, 20), Ui.dp(this, 4), Ui.dp(this, 20), 0);
        wrapper.addView(Ui.text(this, "A PIN is required before you can continue. Use it with your username on desktop and warehouse devices.", 13, Ui.MUTED, false));
        Ui.margin(pin, 0, 12, 0, 0);
        wrapper.addView(pin, Ui.matchWrap());
        Ui.margin(confirm, 0, 10, 0, 0);
        wrapper.addView(confirm, Ui.matchWrap());
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle("Create your sign-in PIN to continue")
            .setView(wrapper)
            .setPositiveButton("Save PIN", null)
            .create();
        dialog.setCancelable(false);
        dialog.setCanceledOnTouchOutside(false);
        dialog.setOnShowListener(value -> {
            Button save = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
            save.setOnClickListener(view -> {
                String valuePin = pin.getText().toString();
                if (!valuePin.matches("\\d{4,8}")) {
                    pin.setError("PIN must contain 4 to 8 digits.");
                    return;
                }
                if (!valuePin.equals(confirm.getText().toString())) {
                    confirm.setError("PIN entries do not match.");
                    return;
                }
                save.setEnabled(false);
                save.setText("Saving…");
                hideKeyboard(confirm);
                JSONObject body = new JSONObject();
                try { body.put("pin", valuePin); } catch (Exception ignored) {}
                api.post("/api/users/" + Uri.encode(user.optString("id")) + "/warehouse-credentials", body, new ApiClient.Callback() {
                    @Override public void onSuccess(JSONObject response) {
                        try { user.put("warehousePinConfigured", true); } catch (Exception ignored) {}
                        refreshPinSetupBanner();
                        dialog.dismiss();
                        Toast.makeText(LauncherActivity.this, "PIN created. You can now use fast login.", Toast.LENGTH_LONG).show();
                    }
                    @Override public void onError(ApiClient.ApiException error) {
                        save.setEnabled(true);
                        save.setText("Save PIN");
                        pin.setError(error.getMessage());
                        feedback(false);
                    }
                });
            });
            pin.requestFocus();
            dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        });
        dialog.setOnDismissListener(value -> { modalOpen = false; focusScanner(); });
        dialog.show();
    }

    private void updateNavSelection(String active) {
        for (int index = 0; index < bottomNav.getChildCount(); index++) {
            View child = bottomNav.getChildAt(index);
            if (!(child instanceof TextView)) continue;
            boolean selected = active.equals(child.getTag());
            ((TextView) child).setTextColor(selected ? Ui.PRIMARY : Ui.MUTED);
            child.setBackground(selected ? Ui.rounded(0xFFEFF6FF, 14, this) : null);
        }
    }

    private void updateNetworkState() {
        boolean online = isOnline();
        offlineBanner.setVisibility(online ? View.GONE : View.VISIBLE);
        if (scannerStatus != null && isHardwareScannerScreen() && !online) {
            scannerStatus.setText("Offline — scanning is paused");
            scannerStatus.setTextColor(Ui.ERROR);
        }
        if (online) retryPendingOutboundPhotos();
    }

    private void watchNetworkState() {
        connectivityManager = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (connectivityManager == null) return;
        networkCallback = new ConnectivityManager.NetworkCallback() {
            @Override public void onAvailable(Network network) { runOnUiThread(LauncherActivity.this::updateNetworkState); }
            @Override public void onLost(Network network) { runOnUiThread(LauncherActivity.this::updateNetworkState); }
            @Override public void onCapabilitiesChanged(Network network, NetworkCapabilities capabilities) {
                runOnUiThread(LauncherActivity.this::updateNetworkState);
            }
        };
        try { connectivityManager.registerDefaultNetworkCallback(networkCallback); }
        catch (Exception ignored) {}
    }

    private boolean isOnline() {
        ConnectivityManager manager = connectivityManager != null
            ? connectivityManager
            : (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (manager == null) return false;
        Network network = manager.getActiveNetwork();
        if (network == null) return false;
        NetworkCapabilities capabilities = manager.getNetworkCapabilities(network);
        return capabilities != null && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    private void scannerMessage(String message, boolean pending) {
        if (scannerCapture != null) scannerCapture.setHint(message);
        if (scannerStatus != null) {
            scannerStatus.setText(pending ? "Checking DataPlus…" : message);
            scannerStatus.setTextColor(pending ? Ui.PRIMARY : Ui.ERROR);
        }
    }

    private void resetScanBuffer() {
        if (pendingScannerSubmit != null) scannerSubmitHandler.removeCallbacks(pendingScannerSubmit);
        pendingScannerSubmit = null;
        scanBuffer.setLength(0);
        lastScanKeyAt = 0;
        setScannerCaptureText("");
        if (scannerCapture != null && isHardwareScannerScreen()) scannerCapture.setHint(SCREEN_RETURNS.equals(screen) ? "Waiting for return tracking barcode" : SCREEN_OUTBOUND.equals(screen) || (SCREEN_OUTBOUND_SCANNER.equals(screen) && activeOutboundPackage == null) ? "Waiting for tracking barcode" : "Waiting for barcode");
        if (scannerStatus != null && isHardwareScannerScreen()) {
            scannerStatus.setText("Scanner input active · press either G47 trigger");
            scannerStatus.setTextColor(Ui.SUCCESS);
        }
    }

    private EditText scannerCaptureField(String hint) {
        if (pendingScannerSubmit != null) scannerSubmitHandler.removeCallbacks(pendingScannerSubmit);
        pendingScannerSubmit = null;
        EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setTextSize(16);
        input.setTextColor(Ui.TEXT);
        input.setHintTextColor(Ui.MUTED);
        input.setHint(hint);
        input.setTypeface(Typeface.MONOSPACE);
        input.setGravity(Gravity.CENTER_VERTICAL);
        input.setPadding(Ui.dp(this, 14), 0, Ui.dp(this, 14), 0);
        input.setBackground(Ui.bordered(0xFFF8FAFC, Ui.BORDER, 13, this));
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        input.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) input.setShowSoftInputOnFocus(false);
        input.setOnFocusChangeListener((view, hasFocus) -> { if (hasFocus) hideKeyboard(view); });
        input.setOnEditorActionListener((view, actionId, event) -> {
            boolean enter = event != null && (event.getKeyCode() == KeyEvent.KEYCODE_ENTER || event.getKeyCode() == KeyEvent.KEYCODE_NUMPAD_ENTER);
            if (actionId == EditorInfo.IME_ACTION_DONE || enter) {
                completeScannerCapture();
                return true;
            }
            return false;
        });
        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence value, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence value, int start, int before, int count) {
                if (updatingScannerCapture || scannerCapture != input) return;
                String raw = String.valueOf(value);
                if (raw.contains("\n") || raw.contains("\r") || raw.contains("\t")) completeScannerCapture();
                else if (normalizedScannerValue(raw).length() >= 3) scheduleScannerSubmit();
            }
            @Override public void afterTextChanged(Editable value) {}
        });
        return input;
    }

    private void setScannerCaptureText(String value) {
        if (scannerCapture == null) return;
        updatingScannerCapture = true;
        scannerCapture.setText(value == null ? "" : value);
        scannerCapture.setSelection(scannerCapture.length());
        updatingScannerCapture = false;
    }

    private void appendScannerCharacters(String characters) {
        boolean terminator = false;
        for (int index = 0; index < characters.length(); index++) {
            char value = characters.charAt(index);
            if (value == '\r' || value == '\n' || value == '\t') {
                terminator = true;
            } else if (Character.isLetterOrDigit(value) || "-]|:/#.".indexOf(value) >= 0) {
                scanBuffer.append(value);
            }
        }
        lastScanKeyAt = System.currentTimeMillis();
        setScannerCaptureText(scanBuffer.toString());
        if (terminator) completeScannerCapture();
        else scheduleScannerSubmit();
    }

    private void scheduleScannerSubmit() {
        if (pendingScannerSubmit != null) scannerSubmitHandler.removeCallbacks(pendingScannerSubmit);
        pendingScannerSubmit = () -> {
            pendingScannerSubmit = null;
            completeScannerCapture();
        };
        scannerSubmitHandler.postDelayed(pendingScannerSubmit, 120);
    }

    private void completeScannerCapture() {
        if (pendingScannerSubmit != null) scannerSubmitHandler.removeCallbacks(pendingScannerSubmit);
        pendingScannerSubmit = null;
        String barcode = scanBuffer.length() >= 3
            ? scanBuffer.toString()
            : scannerCapture == null ? "" : scannerCapture.getText().toString();
        barcode = normalizedScannerValue(barcode);
        resetScanBuffer();
        if (barcode.length() < 3) {
            if (System.currentTimeMillis() - lastCompletedScanAt < 1200) return;
            scannerMessage("No barcode received. Keep this field focused and scan again.", false);
            feedback(false);
            focusScanner();
            return;
        }
        if (busy) {
            scannerMessage("Still checking the previous scan. Try this package again.", false);
            feedback(false);
            focusScanner();
            return;
        }
        lastCompletedScanAt = System.currentTimeMillis();
        scannerMessage("Barcode received: " + barcode, true);
        handleHardwareScan(barcode);
    }

    private String normalizedScannerValue(String rawValue) {
        String value = rawValue == null ? "" : rawValue.trim();
        // Hardware imagers can prepend an AIM symbology identifier such as
        // ]C1 for Code 128 or ]Q3 for QR. It is not part of the identifier.
        value = value.replaceFirst("^\\][A-Za-z0-9]{2}", "");
        Matcher veho = VEHO_TRACKING_LINK.matcher(value);
        if (veho.matches() && VEHO_TRACKING.matcher(veho.group(1)).matches()) return veho.group(1).toUpperCase(Locale.US);
        if (VEHO_TRACKING.matcher(value).matches()) return value.toUpperCase(Locale.US);
        // OnTrac Ground Data Matrix places tracking before the first pipe.
        int separator = value.indexOf('|');
        if (separator > 0) {
            String firstField = value.substring(0, separator).toUpperCase(Locale.US);
            if (firstField.matches("1LS[0-9A-Z]{8,24}")) return firstField;
        }
        return value.replaceAll("[^0-9A-Za-z-]", "").trim();
    }

    private boolean isLikelyOutboundTracking(String rawValue) {
        String value = normalizedScannerValue(rawValue).replaceAll("[^0-9A-Za-z]", "").toUpperCase(Locale.US);
        if (value.isEmpty() || value.length() > 80) return false;
        if (value.matches("1Z[0-9A-Z]{16}")) return true;
        if (value.matches("[A-Z]{2}\\d{9}[A-Z]{2}")) return true;
        // OnTrac documents C, D, 1LS, LS, LX, and BN tracking prefixes.
        if (value.matches("(?:T\\d{10}|[CD]\\d{10,20}|(?:1LS|LS|LX|BN)[0-9A-Z]{8,30}|TB[AMCD][0-9A-Z]{8,})")) return true;
        if (value.matches("(?:GM|JVGL|JJD|JD)[0-9A-Z]{8,}")) return true;
        if (value.matches("(?:SPX|SPD)[0-9A-Z]{8,}")) return true;
        if (value.matches("(?:GFUS[0-9A-Z]{10,}|GF[0-9A-Z]{10,}|GOFO[0-9A-Z]{6,})")) return true;
        if (value.matches("(?:SWX[0-9A-Z]{12,}|SWIFTX[0-9A-Z]{6,})")) return true;
        if (value.matches("UUS[0-9A-Z]{12,30}")) return true;
        if (VEHO_TRACKING.matcher(value).matches()) return true;
        if (isValidProductGtin(value)) return false;
        if (value.matches("\\d{10,40}")) return true;
        return value.matches("[A-Z]{2,6}[0-9A-Z]{10,}");
    }

    private boolean isValidProductGtin(String rawValue) {
        String value = normalizedScannerValue(rawValue).replaceAll("[^0-9A-Za-z]", "");
        if (!value.matches("(?:\\d{8}|\\d{12}|\\d{13}|\\d{14})")) return false;
        int sum = 0;
        boolean weightThree = true;
        for (int index = value.length() - 2; index >= 0; index--) {
            int digit = value.charAt(index) - '0';
            sum += digit * (weightThree ? 3 : 1);
            weightThree = !weightThree;
        }
        int expectedCheckDigit = (10 - (sum % 10)) % 10;
        return expectedCheckDigit == value.charAt(value.length() - 1) - '0';
    }

    private void rejectNonTrackingBarcode(String barcode) {
        String preview = barcode.length() > 14 ? barcode.substring(0, 14) + "…" : barcode;
        boolean productBarcode = isValidProductGtin(barcode);
        scannerMessage(productBarcode
            ? "Product UPC detected: " + preview + ". Scan the carrier tracking barcode first."
            : "Ignored non-tracking barcode " + preview + ". Scan the carrier tracking barcode.", false);
        Toast.makeText(this, productBarcode
            ? "Product UPC detected. Scan the shipping label tracking barcode first."
            : "Not a tracking barcode. Aim at the long barcode under the tracking number.", Toast.LENGTH_LONG).show();
        feedback(false);
        focusScanner();
    }

    private void focusScanner() {
        if (!isHardwareScannerScreen() || modalOpen) return;
        if (scannerCapture != null) {
            scannerCapture.setFocusableInTouchMode(true);
            scannerCapture.requestFocus();
            scannerCapture.setSelection(scannerCapture.length());
            hideKeyboard(scannerCapture);
        } else {
            contentHost.setFocusableInTouchMode(true);
            contentHost.requestFocus();
        }
    }

    private boolean isHardwareScannerScreen() {
        return SCREEN_SCANNER.equals(screen) || SCREEN_OUTBOUND.equals(screen) || SCREEN_OUTBOUND_SCANNER.equals(screen) || SCREEN_RETURNS.equals(screen);
    }

    private void feedback(boolean success) {
        try {
            tones.startTone(success ? ToneGenerator.TONE_PROP_ACK : ToneGenerator.TONE_PROP_NACK, success ? 90 : 160);
            Vibrator vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = success ? new long[]{0, 35} : new long[]{0, 80, 50, 80};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1));
                else vibrator.vibrate(pattern, -1);
            }
        } catch (Exception ignored) {}
    }

    private void feedbackDuplicate() {
        try {
            tones.startTone(ToneGenerator.TONE_PROP_BEEP, 90);
            Vibrator vibrator = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = new long[]{0, 55};
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) vibrator.vibrate(VibrationEffect.createWaveform(pattern, -1));
                else vibrator.vibrate(pattern, -1);
            }
        } catch (Exception ignored) {}
    }

    private void hideKeyboard(View view) {
        InputMethodManager manager = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (manager != null) manager.hideSoftInputFromWindow(view.getWindowToken(), 0);
    }

    private boolean isReceivingReason(String reason) {
        return "purchase_order_receipt".equals(reason) || "external_po_receipt".equals(reason) || "receiving_inventory".equals(reason);
    }

    private String reasonLabel(String reason) {
        switch (reason) {
            case "purchase_order_receipt": return "PO receiving";
            case "external_po_receipt": return "External PO receipt";
            case "receiving_inventory": return "Inbound receiving";
            case "cycle_count": return "Cycle count";
            case "new_inventory_onboarding": return "New inventory";
            case "extra_stock": return "Extra stock";
            default:
                if (reason == null || reason.trim().isEmpty()) return "Warehouse audit";
                return reason.replace('_', ' ');
        }
    }

    private String auditReference(JSONObject audit) {
        String number = audit.optString("auditNumber");
        if (number.isEmpty()) return "Warehouse audit";
        if (number.toUpperCase(Locale.US).startsWith("A-")) return number.toUpperCase(Locale.US);
        return "A-" + number;
    }

    private String auditProgressLabel(JSONObject audit) {
        JSONArray lines = audit.optJSONArray("lines");
        JSONArray unknowns = audit.optJSONArray("unknownBarcodes");
        int skuCount = lines == null ? 0 : lines.length();
        int units = 0;
        if (lines != null) {
            for (int index = 0; index < lines.length(); index++) {
                JSONObject line = lines.optJSONObject(index);
                if (line != null) units += Math.max(0, line.optInt("countedQty", line.optInt("count", 0)));
            }
        }
        return skuCount + " catalog SKU" + (skuCount == 1 ? "" : "s") + " · " + units + " unit" + (units == 1 ? "" : "s")
            + (unknowns != null && unknowns.length() > 0 ? " · " + unknowns.length() + " unknown" : "");
    }
}
