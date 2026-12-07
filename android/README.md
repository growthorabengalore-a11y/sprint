# Growthora Android call-sync companion

This Android application wraps the existing CRM and reads the device call log only after the user grants `READ_CALL_LOG`. The CRM login remains required; users who decline or cannot grant permission can still call and record the disposition manually.

The wrapper saves each pending call session to the authenticated CRM backend before launching `ACTION_DIAL`. When the app returns to the foreground, it looks for an outgoing entry matching the Indian mobile number and initiation time, then sends the native log ID, actual duration, timestamp, and available phone-account ID to the existing call record.

## Permission and distribution

`READ_CALL_LOG` is a restricted Google Play permission. A CRM or enterprise use case does not guarantee Play approval. Before Play distribution, the publisher must verify the current permitted-use requirements, complete the Play Console declaration and review, and ensure the app's corporate login and managed-business use meet the exception conditions. Do not publish or request the permission if the use case is not approved. Permission denial must continue to offer manual call entry.

## Validation status

The Android source has not yet been compiled or run on a device in this workspace. Before treating call-log synchronization as production-ready, build with a current Android Studio/Gradle toolchain and test on supported physical Android phones, including Airtel calls, answered and unanswered calls, denied permission, app background/reopen, dual SIM, repeated calls, and saved results in MongoDB. Android-specific build and device validation are still required.
