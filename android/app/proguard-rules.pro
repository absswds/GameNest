# Our own classes: called from native-lib.cpp and from the page (GameNestNative)
-keep class com.gamenest.app.** { *; }

# Keep nodejs-mobile classes
-keep class com.janeasystems.rn_nodejs_mobile.** { *; }

# Standard Kotlin
-keepattributes Signature
-keepattributes *Annotation*
