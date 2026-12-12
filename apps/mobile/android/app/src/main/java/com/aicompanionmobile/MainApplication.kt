package com.aicompanionmobile

import android.app.Application
import android.content.Context
import android.content.res.Configuration
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  /** React Native sizes text from the app's context: cap the system font size there (see MainActivity). */
  override fun attachBaseContext(base: Context) {
    super.attachBaseContext(capFontScale(base))
  }

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // Packages that cannot be autolinked yet can be added manually here, for example:
          // add(MyReactNativePackage())
          add(AppVersionPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}

/** Text grows with the phone's font setting up to 1.3x, so layouts keep their shape on "largest font" phones. */
internal fun capFontScale(base: Context): Context {
  val config = Configuration(base.resources.configuration)
  if (config.fontScale <= MAX_FONT_SCALE) return base
  config.fontScale = MAX_FONT_SCALE
  return base.createConfigurationContext(config)
}

internal const val MAX_FONT_SCALE = 1.3f
