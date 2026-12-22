# Gully Runner (Android)

Game antha `app/src/main/assets/index.html` lo undi. Internet lekunda aadutundi.

## Computer lo APK build (Android Studio)
1. Zip extract chesi, Android Studio lo **Open** > `GullyRunner` folder.
2. Sync ayyaka phone ni USB tho connect chesi **Run** nokku.
3. APK file kavali ante: **Build > Build APK(s)**.

## GitHub lo APK build (Android Studio avasaram ledu)
1. Kotha GitHub repository lo ee folder loni files anni push cheyyi (`.github` folder kuda).
2. **Actions > Build APK** run ayyaka, kinda **GullyRunner-apk** download cheyyi.

Idi test APK. Play Store ki signed release bundle (.aab) kavali: Android Studio lo
**Build > Generate Signed App Bundle**. Signing key file, password jagrattha ga daachuko.
Prathi update ki `app/build.gradle` lo `versionCode` penchali.
