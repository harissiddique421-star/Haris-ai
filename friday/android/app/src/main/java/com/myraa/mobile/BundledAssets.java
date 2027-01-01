package com.myraa.mobile;

import android.content.Context;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Serves FRIDAY's bundled web pages (the main screen and the floating 3D companion) from the APK's
 * assets at https://appassets.androidplatform.net/assets/..., and nothing else: any other host,
 * scheme or path outside /assets/ is refused. Every page gets the same strict Content-Security-Policy.
 * blob: is allowed for connect-src because the 3D model loader decodes the model's embedded textures
 * through blob URLs (fetch), which the policy would otherwise refuse.
 */
final class BundledAssets {
  private BundledAssets() {}

  static final String HOST = "appassets.androidplatform.net";
  static final String CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: wss://generativelanguage.googleapis.com; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";

  static WebResourceResponse serve(Context context, WebResourceRequest request) {
    Uri uri = request.getUrl();
    if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost())) return blocked();
    String file = uri.getPath();
    if (file == null || !file.startsWith("/assets/") || file.contains("..") || file.contains("\\")) return blocked();
    file = file.substring(8);
    try {
      Map<String,String> headers = new HashMap<>();
      headers.put("X-Content-Type-Options", "nosniff");
      headers.put("Content-Security-Policy", CSP);
      return new WebResourceResponse(mime(file), "UTF-8", 200, "OK", headers, context.getAssets().open(file));
    } catch (Exception ignored) { return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(new byte[0])); }
  }

  static String mime(String file) {
    String ext = file.substring(file.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT);
    switch (ext) {
      case "html": return "text/html";
      case "js": return "text/javascript";
      case "css": return "text/css";
      case "json": return "application/json";
      case "png": return "image/png";
      case "jpg": case "jpeg": return "image/jpeg";
      case "bmp": return "image/bmp";
      case "vrm": case "glb": return "model/gltf-binary";
      default: return "application/octet-stream";
    }
  }

  static WebResourceResponse blocked() { return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", null, new ByteArrayInputStream(new byte[0])); }
}
