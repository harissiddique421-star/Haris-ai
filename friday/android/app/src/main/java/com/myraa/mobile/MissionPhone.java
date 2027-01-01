package com.myraa.mobile;

import android.content.Context;
import android.content.Intent;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/**
 * The Android half of missions on the phone (src/mobile/mission.ts): one structured Gemini call for an agent, a Google
 * search with its real sources, and saving finished files in Downloads/FRIDAY. What the agents do and what counts as
 * finished is decided by Mission Control, not here. Nothing is run and no other app is used.
 */
final class MissionPhone {
  interface Out { void emit(JSONObject event); }
  interface Key { String read() throws Exception; }
  private static final ExecutorService WORK=Executors.newFixedThreadPool(2);
  private static final Map<String,Future<?>> running=new ConcurrentHashMap<>();
  private MissionPhone(){}

  static void call(String id,String raw,String model,Key key,Out out){
    if(id==null||!id.matches("mission-[a-z0-9-]{1,60}"))return;
    FutureTask<Void> job=new FutureTask<Void>(()->{
      JSONObject v;
      try{
        String k=key.read();if(k==null||k.isEmpty())throw new GeminiAccess.Failure("KEY_MISSING",0,"Add your Google key in Settings first.");
        v=answer(Research.call(k,model,request(new JSONObject(raw))));v.put("ok",true);
      }catch(InterruptedException e){return null;}
      catch(Exception e){v=problem(e);}
      if(!Thread.currentThread().isInterrupted())out.emit(v.put("type","mission").put("id",id));
      return null;
    }){@Override protected void done(){running.remove(id);}};
    running.put(id,job);WORK.execute(job);
  }
  static void cancel(String id){Future<?> f=id==null?null:running.remove(id);if(f!=null)f.cancel(true);}

  static JSONObject request(JSONObject in) throws JSONException {
    JSONObject config=new JSONObject(),r=new JSONObject().put("contents",new JSONArray().put(new JSONObject().put("role","user").put("parts",new JSONArray().put(new JSONObject().put("text",in.getString("prompt"))))));
    if(!in.optString("system").isEmpty())r.put("systemInstruction",new JSONObject().put("parts",new JSONArray().put(new JSONObject().put("text",in.getString("system")))));
    if(in.optBoolean("search"))r.put("tools",new JSONArray().put(new JSONObject().put("google_search",new JSONObject())));
    else config.put("responseMimeType","application/json").put("responseJsonSchema",in.getJSONObject("schema"));
    return r.put("generationConfig",config.put("maxOutputTokens",32768));
  }
  static JSONObject answer(JSONObject result) throws Exception {
    JSONObject c=result.getJSONArray("candidates").getJSONObject(0),content=c.optJSONObject("content");JSONArray parts=content==null?null:content.optJSONArray("parts"),sources=new JSONArray();StringBuilder b=new StringBuilder();
    for(int i=0;parts!=null&&i<parts.length();i++)if(!parts.getJSONObject(i).optBoolean("thought"))b.append(parts.getJSONObject(i).optString("text"));
    if("MAX_TOKENS".equals(c.optString("finishReason")))throw new java.io.IOException("The answer was too long and was cut off. Make smaller files.");
    if(b.toString().trim().isEmpty())throw new java.io.IOException("The model gave no answer.");
    JSONObject meta=c.optJSONObject("groundingMetadata");JSONArray chunks=meta==null?null:meta.optJSONArray("groundingChunks");
    for(int i=0;chunks!=null&&i<chunks.length()&&sources.length()<12;i++){JSONObject o=chunks.optJSONObject(i),w=o==null?null:o.optJSONObject("web");if(w!=null&&w.optString("uri").startsWith("https://"))sources.put(new JSONObject().put("title",w.optString("title","Web source")).put("url",w.optString("uri")));}
    return new JSONObject().put("text",b.toString()).put("sources",sources);
  }
  /** `fatal`: another try cannot help (key, quota, no internet). */
  static JSONObject problem(Exception e) throws JSONException {
    boolean known=e instanceof GeminiAccess.Failure,net=e instanceof java.net.UnknownHostException;String code=known?((GeminiAccess.Failure)e).code:"";
    boolean fatal=net||known&&!"EMPTY".equals(code)&&!"PROVIDER_UNAVAILABLE".equals(code);
    ControlLog.i("mission: a step failed ("+(known?code:e.getClass().getSimpleName())+")");
    return new JSONObject().put("ok",false).put("fatal",fatal).put("message",net?"No internet connection.":known||e.getClass()==java.io.IOException.class?String.valueOf(e.getMessage()):"The model could not be reached.");
  }

  /** Saves every file and opens the first page or text. Returns what to tell the person. */
  static String save(Context c,String raw){
    try{
      JSONObject in=new JSONObject(raw);JSONArray files=in.getJSONArray("files");if(files.length()==0||files.length()>40)return "There is nothing to save.";
      Documents.Saved show=null;int saved=0;
      for(int i=0;i<files.length();i++){
        JSONObject f=files.getJSONObject(i);String name=f.getString("name"),ext=ext(name);if(ext.isEmpty())continue;byte[] body=f.getString("text").getBytes(StandardCharsets.UTF_8);
        String base=name.substring(name.lastIndexOf('/')+1);base=base.substring(0,base.length()-ext.length());
        Documents.Saved s=Documents.saveFile(c,in.optString("title","Mission")+" "+base,ext,mime(ext),o->o.write(body));saved++;
        if(show==null||".html".equals(ext)&&!s.mime.equals(show.mime))show=s;
      }
      if(show==null)return "These files cannot be saved on the phone.";
      boolean opened;try{c.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(show.uri,show.mime).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_ACTIVITY_NEW_TASK));opened=true;}catch(RuntimeException e){opened=false;}
      return (saved==1?"Saved ":"Saved "+saved+" files, with ")+show.name+", in Downloads/FRIDAY"+(opened?".":". No app here opens this kind of file.");
    }catch(Exception e){ControlLog.i("mission: not saved ("+e.getClass().getSimpleName()+")");return e instanceof IllegalArgumentException?e.getMessage():"The files could not be saved.";}
  }
  private static final List<String> TYPES=Arrays.asList(".html",".htm",".md",".txt",".css",".js",".json",".csv",".svg",".xml",".py");
  static String ext(String name){int at=name.lastIndexOf('.');String e=at<0?"":name.substring(at).toLowerCase(Locale.ROOT);return !TYPES.contains(e)?"":name.substring(at);}
  private static String mime(String ext){switch(ext.toLowerCase(Locale.ROOT)){case ".html":case ".htm":return "text/html";case ".css":return "text/css";case ".csv":return "text/csv";case ".json":return "application/json";case ".svg":return "image/svg+xml";default:return "text/plain";}}
}
