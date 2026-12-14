package com.myraa.mobile;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Color;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.Locale;

/**
 * FRIDAY's floating companion as a live 3D character: a small see-through WebView that runs the
 * bundled companion3d page (the same VRM anime girl as the main screen, framed on her head and
 * shoulders). The page asks this class about 15 times a second for the Live call's state, tone and
 * voice level, the same three values the picture companion (CompanionView) shows, and acts them out:
 * listening, thinking, talking with lip sync, happy, muted.
 *
 * It falls back to the picture companion on its own when the phone cannot run it: the WebView
 * cannot be created, WebGL or the model fails, or the page is not ready in 12 seconds. It renders only
 * while it is on screen (paused while FRIDAY's own screen is open), at 24 frames a second.
 */
final class Companion3D {
  private Companion3D() {}

  static final String PAGE = "https://" + BundledAssets.HOST + "/assets/companion3d.html";

  /** Builds the 3D companion, or returns null when the phone cannot. `onFail` runs on the main thread if it fails later. */
  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
  static WebView create(Context context, Runnable onFail) {
    final WebView web;
    try { web = new WebView(context); } catch (RuntimeException e) { ControlLog.i("companion 3D: WebView unavailable ("+e.getClass().getSimpleName()+")"); return null; }
    final Handler main = new Handler(Looper.getMainLooper());
    final boolean[] ready = {false}, done = {false};
    final Runnable fail = () -> { if (done[0]) return; done[0] = true; ControlLog.i("companion 3D: falling back to pictures"); onFail.run(); };
    web.setBackgroundColor(Color.TRANSPARENT);
    web.setLayerType(View.LAYER_TYPE_HARDWARE, null);
    web.setVerticalScrollBarEnabled(false); web.setHorizontalScrollBarEnabled(false);
    web.setOverScrollMode(View.OVER_SCROLL_NEVER);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    s.setSupportMultipleWindows(false);
    s.setMediaPlaybackRequiresUserGesture(true);
    web.addJavascriptInterface(new Object() {
      /** "state|emotion|level", read by the page every frame it draws. */
      @JavascriptInterface public String state() {
        return LiveVoiceService.companionState + "|" + LiveVoiceService.companionEmotion + "|" + String.format(Locale.ROOT, "%.3f", LiveVoiceService.companionLevel);
      }
      @JavascriptInterface public void ready() { main.post(() -> { if (!ready[0]) { ready[0] = true; ControlLog.i("companion 3D: ready"); } }); }
      @JavascriptInterface public void failed(String why) { ControlLog.i("companion 3D: " + String.valueOf(why).replaceAll("[\\r\\n]+", " ")); main.post(fail); }
    }, "FridayCompanion");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) { return BundledAssets.serve(view.getContext(), request); }
      @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return true; }
      @Override public boolean onRenderProcessGone(WebView view, android.webkit.RenderProcessGoneDetail detail) { main.post(fail); return true; }
    });
    main.postDelayed(() -> { if (!ready[0]) fail.run(); }, 12000);
    web.loadUrl(PAGE);
    return web;
  }
}
