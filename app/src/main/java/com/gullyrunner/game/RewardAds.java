package com.gullyrunner.game;

import android.app.Activity;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.annotation.NonNull;

import com.google.android.gms.ads.AdError;
import com.google.android.gms.ads.AdRequest;
import com.google.android.gms.ads.FullScreenContentCallback;
import com.google.android.gms.ads.LoadAdError;
import com.google.android.gms.ads.MobileAds;
import com.google.android.gms.ads.RequestConfiguration;
import com.google.android.gms.ads.rewarded.RewardedAd;
import com.google.android.gms.ads.rewarded.RewardedAdLoadCallback;

/** Lets the game page show a rewarded ad: Ads.ready(), Ads.show(), then window.adDone(earned). */
class RewardAds {
    private final Activity activity;
    private final WebView web;
    private RewardedAd ad;
    private boolean loading, earned;
    private volatile boolean ready;

    RewardAds(Activity activity, WebView web) {
        this.activity = activity;
        this.web = web;
        MobileAds.setRequestConfiguration(new RequestConfiguration.Builder()
            .setTagForChildDirectedTreatment(RequestConfiguration.TAG_FOR_CHILD_DIRECTED_TREATMENT_TRUE)
            .setMaxAdContentRating(RequestConfiguration.MAX_AD_CONTENT_RATING_G)
            .build());
        MobileAds.initialize(activity, status -> activity.runOnUiThread(this::load));
    }

    private void load() {
        if (loading || ad != null || activity.isDestroyed()) return;
        loading = true;
        RewardedAd.load(activity, activity.getString(R.string.admob_rewarded_id), new AdRequest.Builder().build(),
            new RewardedAdLoadCallback() {
                @Override public void onAdLoaded(@NonNull RewardedAd loaded) { loading = false; ad = loaded; ready = true; }
                @Override public void onAdFailedToLoad(@NonNull LoadAdError error) { loading = false; }
            });
    }

    @JavascriptInterface public boolean ready() {
        if (!ready) activity.runOnUiThread(this::load); // try again for the next time
        return ready;
    }

    @JavascriptInterface public void show() { activity.runOnUiThread(this::showNow); }

    private void showNow() {
        if (ad == null) { finish(false); return; }
        RewardedAd current = ad;
        ad = null;
        ready = false;
        earned = false;
        current.setFullScreenContentCallback(new FullScreenContentCallback() {
            @Override public void onAdDismissedFullScreenContent() { finish(earned); }
            @Override public void onAdFailedToShowFullScreenContent(@NonNull AdError error) { finish(false); }
        });
        current.show(activity, reward -> earned = true);
    }

    private void finish(boolean ok) {
        if (activity.isDestroyed()) return;
        web.evaluateJavascript("window.adDone&&adDone(" + ok + ")", null);
        load();
    }
}
