# Closed-app order alerts: setup

Do these in order. Everything stays on the free Spark plan.

## 0. Back up first
In the current app: Settings > Backup & Restore > Export data.
The GitHub debug APK is signed with a new key on each build, so Android may require
uninstalling the old app, which erases its orders and settings.

## 1. Firebase console (project order-counter-a669b)
1. Project settings > General > Add app > Android, package name `com.personal.ordercounter`.
2. Download `google-services.json` into the ROOT of the Order-Counter repo.
3. Project settings > Service accounts > Generate new private key. Keep this file private. Never upload it to GitHub.
4. Realtime Database > Rules: add this inside "rules", with your admin UID, then Publish:

    "admin_tokens": {
      "$uid": { ".read": "auth != null && auth.uid === $uid && auth.uid === 'PASTE_YOUR_ADMIN_UID'", ".write": "auth != null && auth.uid === $uid && auth.uid === 'PASTE_YOUR_ADMIN_UID'" }
    },

## 2. Apps Script (script.google.com)
1. New project, paste `apps-script/Code.gs`.
2. Project Settings > Script properties: name `SERVICE_ACCOUNT`, value = whole contents of the private key file.
3. Run `testSetup` once and allow the permissions.
4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone. Copy the URL ending in /exec.
   After editing the code later: Deploy > Manage deployments > Edit > Version: New version.

## 3. GitHub
1. Order-Counter: upload the files from its ZIP, and DELETE these two files in plugins/counter-native/android/src/main/java/com/personal/counternative/:
   `OrderListenerService.java` and `BootReceiver.java`
2. Order-Menu and Dine-In-Menu: upload `app.js` and `push.js`.

If you paste database.rules.json over your live rules, replace every PASTE_YOUR_ADMIN_UID first.

## 4. Phone
1. Install the new APK, import your backup, sign in, allow notifications.
2. Choose the printer again and turn Auto-print KOT on.
3. Settings > Apps Script Web App > Edit, paste the /exec URL into Push Script URL, then Confirm.
4. Run `testSetup` again. It should report 1 registered phone.
5. On Xiaomi, Oppo, Vivo, Realme: allow Autostart and set battery to No restrictions.

## 5. Test
Swipe the app away (do not use Force stop), place a test order from the customer page, and time it.
Also test with the screen off for 30 minutes, with the printer off, and with an Additional dine-in order.
