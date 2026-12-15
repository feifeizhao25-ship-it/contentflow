import java.io.FileInputStream
import java.util.Properties

plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "com.contentflow.global.contentflow_mobile"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "com.contentflow.global.contentflow_mobile"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    val keystoreProperties = Properties()
    val keystorePropertiesFile = rootProject.file("key.properties")
    val isReleaseBuild = gradle.startParameter.taskNames.any {
        it.lowercase().contains("release")
    }
    val allowDebugReleaseSigning = System.getenv("ALLOW_DEBUG_RELEASE_SIGNING") == "true"
    // Release signing from environment variables / CI secrets (values are filled by the owner,
    // never committed): CF_ANDROID_KEYSTORE_PATH, CF_ANDROID_KEYSTORE_PASSWORD,
    // CF_ANDROID_KEY_ALIAS, CF_ANDROID_KEY_PASSWORD.
    val signingEnvNames = listOf(
        "CF_ANDROID_KEYSTORE_PATH",
        "CF_ANDROID_KEYSTORE_PASSWORD",
        "CF_ANDROID_KEY_ALIAS",
        "CF_ANDROID_KEY_PASSWORD",
    )
    val signingEnv = signingEnvNames.associateWith { System.getenv(it).orEmpty() }
    val hasEnvSigning = signingEnv.values.all { it.isNotEmpty() }
    if (keystorePropertiesFile.exists()) {
        keystoreProperties.load(FileInputStream(keystorePropertiesFile))
    } else if (hasEnvSigning) {
        keystoreProperties.setProperty("storeFile", signingEnv.getValue("CF_ANDROID_KEYSTORE_PATH"))
        keystoreProperties.setProperty("storePassword", signingEnv.getValue("CF_ANDROID_KEYSTORE_PASSWORD"))
        keystoreProperties.setProperty("keyAlias", signingEnv.getValue("CF_ANDROID_KEY_ALIAS"))
        keystoreProperties.setProperty("keyPassword", signingEnv.getValue("CF_ANDROID_KEY_PASSWORD"))
    } else if (isReleaseBuild && !allowDebugReleaseSigning) {
        val missing = signingEnv.filterValues { it.isEmpty() }.keys.joinToString(", ")
        throw GradleException(
            "Release keystore is required. Add android/key.properties or set " +
                "the signing environment variables (missing: $missing). " +
                "ALLOW_DEBUG_RELEASE_SIGNING=true is for CI smoke builds only.",
        )
    }
    val hasReleaseSigning = keystorePropertiesFile.exists() || hasEnvSigning

    signingConfigs {
        create("release") {
            if (hasReleaseSigning) {
                storeFile = file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            signingConfig = if (hasReleaseSigning) {
                signingConfigs.getByName("release")
            } else if (allowDebugReleaseSigning) {
                signingConfigs.getByName("debug")
            } else {
                null
            }
        }
    }
}

flutter {
    source = "../.."
}
