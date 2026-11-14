# Quran & Azan ProGuard rules
# Keep the app's own native code (package is com.quranandazan.app — the AzanNative
# Capacitor plugin, adhan alarm services, receivers and widget live here).
-keep class com.quranandazan.app.** { *; }
-keep class com.getcapacitor.** { *; }

# Capacitor plugin bridge invokes these by reflection from JS — keep them.
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * { *; }
-keepclassmembers class * {
  @com.getcapacitor.annotation.PluginMethod public *;
  @com.getcapacitor.annotation.PermissionCallback <methods>;
  @com.getcapacitor.annotation.ActivityCallback <methods>;
}

-keepattributes *Annotation*
-keepattributes SourceFile,LineNumberTable

# Let R8 optimise harder on the (non-kept) bundled libraries: allow it to widen
# access where that helps inlining, and flatten the remaining classes into one
# package ("Repackage Classes" in Play's R8 report). The app package and all of
# Capacitor are kept above, so the JS bridge and native services are untouched.
-allowaccessmodification
-repackageclasses ''
