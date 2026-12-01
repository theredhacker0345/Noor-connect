package com.noorconnect.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Settings;

/**
 * The system broadcasts this when the user changes the "Alarms & reminders"
 * permission. Without it, alarms scheduled inexactly while permission was
 * denied stay delayed until the next app launch.
 */
public class ExactAlarmPermissionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null
                && Settings.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(intent.getAction())) {
            NativeAdhanScheduler.rescheduleAlarms(context.getApplicationContext());
        }
    }
}
