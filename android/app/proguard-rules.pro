# Quran & Azan ProGuard rules

# Keep the app's own native code
-keep class com.quranandazan.app.** { *; }

# Keep all of Capacitor — the bridge is reflection-heavy
-keep class com.getcapacitor.** { *; }
-keepclassmembers class com.getcapacitor.** { *; }

# Capacitor plugin annotations
-keep @com.getcapacitor.annotation.CapacitorPlugin public class * { *; }
-keepclassmembers class * {
  @com.getcapacitor.annotation.PluginMethod public *;
  @com.getcapacitor.annotation.PermissionCallback <methods>;
  @com.getcapacitor.annotation.ActivityCallback <methods>;
  @com.getcapacitor.annotation.NativePlugin <methods>;
}

# Keep plugin classes found by Capacitor's auto-discovery
-keep class * extends com.getcapacitor.Plugin { *; }

# WebView / JS bridge
-keepclassmembers class * {
  @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface

# Cordova compatibility layer Capacitor ships
-keep class org.apache.cordova.** { *; }

# Annotations and debugging
-keepattributes *Annotation*
-keepattributes SourceFile,LineNumberTable
-keepattributes Signature
-keepattributes Exceptions

# JSON (used by plugin bridge)
-keep class org.json.** { *; }
