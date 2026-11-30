# DataPlus Warehouse for Android

DataPlus Warehouse 2 is a native Android scanner for receiving, warehouse audits, outbound handoffs, and customer returns. It uses the existing DataPlus APIs and shares the authenticated session with a restricted in-app DataPlus web fallback for complex workflows. The normal G47 barcode path is native and does not open the camera.

## Native application contract

- App name: DataPlus Warehouse
- Package name: `com.dataplus.warehouse`
- Version: `2.4.5` (`versionCode 16`)
- Minimum Android version: Android 7 / API 24
- Target: Android API 36; the warehouse G47 runs Android 14
- Server: `https://dataplusapp.duckdns.org`
- Scanner: keyboard-wedge/HID/IME output with Enter/CR suffix
- Network: required for lookups and writes; the app never claims an offline scan was saved
- Orientation: portrait

Version 2.4.2 starts a replacement signing identity after the original generated password was not recoverable. The package name is unchanged, but Android cannot update an installation signed with the legacy certificate. Uninstall an older Warehouse app once before installing 2.4.2. Future releases must keep the replacement keystore and protected password stored under `%USERPROFILE%\.codex\secrets\dataplus-warehouse-android`.

## Native workflow

The native app owns sign-in, receiving-session creation, active receiving/audit selection, warehouse bin selection, hardware-key capture, product lookup, SKU/title/UOM/case-pack review, quantity confirmation, saving, recent counts, and sound/haptic feedback. **Start receiving** stays inside the app: the operator can search and receive an existing DataPlus PO or choose a supplier, optional external reference, and physical warehouse for a manual shipment. A barcode lookup never changes inventory. The app calls the scan mutation only after the operator confirms the quantity.

Outbound is also native: the operator can start or reopen the current operating-day warehouse handoff, scan mixed-carrier tracking labels, review matched DataPlus orders, complete required or optional package-item scans, add optional native photos, recheck unmatched packages, and close the handoff. Every package scan immediately asks the operator to **Skip photo** or **Take photo**. A repeat scan is yellow when the photo is missing, with the missing-image warning in red; a repeat scan with saved image evidence is green.

Returns are native: scan carrier tracking, prefer an existing saved return, or create an unscheduled return when only the order matches. The operator selects item quantities, receiving warehouse/bin, condition, proposed disposition, notes, and up to three native-camera photos. Finishing records a receipt only; stock remains unavailable until inspection and restock approval. A previously received return is rejected immediately as already received.

The account menu includes **Switch operator**. It lists active warehouse users and authenticates the selected employee with the same warehouse PIN used by desktop packing stations. The new authenticated user is then attributed to subsequent scans and receipts.

Unknown barcodes are not received automatically. The operator may skip them or open the full DataPlus workflow to research or create the product. Starting a general warehouse audit, camera scanning, and administrative tools use the explicit web fallback. That WebView permits navigation only inside the DataPlus HTTPS origin; other links open in an external app. Camera permission is requested only if the operator chooses the web camera scanner.

The React mobile website remains an independent fallback. Native APK changes do not require changes under `web/src/`.

## Build and sign

The build uses JDK 17 and Android SDK API 36. The helper finds the existing Bubblewrap-managed JDK/SDK when `JAVA_HOME` and `ANDROID_HOME` are not already set.

```powershell
npm run android:build
```

Without signing variables, this creates:

`android/warehouse/app/build/outputs/apk/release/app-release-unsigned.apk`

To produce the update-ready signed APK, set the signing variables in the current shell. Do not save passwords in the repository.

```powershell
$env:WAREHOUSE_ANDROID_KEYSTORE_PASSWORD = "<keystore password>"
$env:WAREHOUSE_ANDROID_KEY_PASSWORD = "<key password, only if different>"
$env:WAREHOUSE_ANDROID_KEY_ALIAS = "datapluswarehouse"
npm run android:build
```

The signed output is `android/warehouse/app-release-signed.apk`. The build aligns, signs, and verifies the APK. `WAREHOUSE_ANDROID_KEYSTORE` may point to a securely stored keystore outside the repository.

On the approved Windows release computer, use the persisted DPAPI-protected signing identity. The password is decrypted only for the build process and is never written to the repository or command output.

```powershell
npm run android:build:signed
```

## Publish the direct download

```powershell
npm run android:publish -- android/warehouse/app-release-signed.apk 2.4.5
```

Publishing validates the APK container, copies it to `release-assets/warehouse/dataplus-warehouse.apk`, and records its SHA-256 checksum. Authenticated warehouse users download it from the existing **Install Warehouse APK** option in the name menu. `GET /api/mobile/warehouse-apk/status` reports availability and `GET /api/mobile/warehouse-apk` serves the installer with the Android APK MIME type.

Production can instead use `WAREHOUSE_APK_FILE` and `WAREHOUSE_APK_VERSION`. Register the package and signing certificate in the Android Developer Console before developer-verification rules require it for these warehouse devices.

## Verification

Run the source and distribution checks before publishing:

```powershell
npm run test:warehouse-native
npm run test:warehouse-apk
git diff --check
```

On the G47:

1. If the installed version predates the replacement-signed 2.4.2 release, uninstall it once. Install 2.4.5; devices already on 2.4.2 or newer can update normally.
2. Sign in, close the app, reopen it, and confirm the session persists.
3. Open a test receipt and choose a bin.
4. Scan with both physical triggers. Confirm one trigger press opens one native confirmation sheet.
5. Verify SKU, title, UOM, case pack, bin, and quantity before tapping **Receive quantity**.
6. Confirm cancel makes no server change and confirm makes exactly one server change.
7. Disable Wi-Fi and confirm the red offline banner blocks the scan write.
8. Use **Camera & tools** and verify camera permission is requested only there.
9. Verify the saved count in the full React warehouse workspace.
10. Open **Outbound**, start or reopen today's audit, and scan a package tracking label with the G47 trigger.
11. Verify the native result sheet immediately offers **Skip photo** and **Take photo**. Take one photo and confirm the upload continues in the background.
12. Scan the same package without a photo and confirm the repeat warning is yellow with red missing-image text. Scan a package with a saved photo and confirm the repeat result is green.
13. Verify matched and unmatched packages are clearly identified, then complete any required package-item UPC scans.
14. Close the handoff only after all required Live item scans are complete; confirm the same audit in the React outbound workspace.
